import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import type { PlanetId } from "./planet-data";

export type GestureMode = "idle" | "rotate" | "zoom" | "point" | "exit";
export type DelegatePreference = "auto" | "GPU" | "CPU";

export interface CameraOption {
  deviceId: string;
  label: string;
}

export interface HandControllerStartOptions {
  delegate?: DelegatePreference;
  deviceId?: string;
}

export interface GestureCallbacks {
  onRotate: (deltaX: number, deltaY: number) => void;
  onZoom: (delta: number) => void;
  onPoint: (x: number, y: number, progress: number) => PlanetId | null;
  onSelect: (planet: PlanetId) => void;
  onExit: () => void;
  onMode: (mode: GestureMode, hands: number, note: string) => void;
  onSystemStatus: (message: string, kind: "ok" | "working" | "error") => void;
  onCameraDevices: (devices: CameraOption[], activeDeviceId: string) => void;
  onDelegate: (delegate: "GPU" | "CPU", automatic: boolean) => void;
}

interface Point2 {
  x: number;
  y: number;
}

interface HandPose {
  landmarks: NormalizedLandmark[];
  center: Point2;
  open: boolean;
  fist: boolean;
  pointing: boolean;
  pointer: Point2;
}

const VIDEO_WIDTH = 640;
const VIDEO_HEIGHT = 360;
const INFERENCE_INTERVAL = 33;
const MODE_LOCK_MS = 140;
const TWO_HAND_EXIT_BUFFER_MS = 420;
const SELECT_DWELL_MS = 950;
const FIST_DWELL_MS = 700;
const ACTION_COOLDOWN_MS = 900;
const MOVE_DEAD_ZONE = 0.0045;
const EMPTY_RESULT_NOTICE_FRAMES = 180;

const CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

function distance(a: NormalizedLandmark | Point2, b: NormalizedLandmark | Point2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function average(points: NormalizedLandmark[]): Point2 {
  return points.reduce(
    (sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }),
    { x: 0, y: 0 },
  );
}

function isFingerExtended(landmarks: NormalizedLandmark[], tip: number, pip: number, mcp: number): boolean {
  const wrist = landmarks[0];
  const palmScale = Math.max(distance(wrist, landmarks[9]), 0.04);
  return (
    distance(landmarks[tip], wrist) > distance(landmarks[pip], wrist) + palmScale * 0.2 &&
    distance(landmarks[tip], landmarks[mcp]) > distance(landmarks[pip], landmarks[mcp]) * 1.18
  );
}

function classifyHand(landmarks: NormalizedLandmark[]): HandPose {
  const extended = [
    isFingerExtended(landmarks, 8, 6, 5),
    isFingerExtended(landmarks, 12, 10, 9),
    isFingerExtended(landmarks, 16, 14, 13),
    isFingerExtended(landmarks, 20, 18, 17),
  ];
  const extendedCount = extended.filter(Boolean).length;
  const palmCenter = average([landmarks[0], landmarks[5], landmarks[9], landmarks[13], landmarks[17]]);
  const palmSpan = Math.max(distance(landmarks[5], landmarks[17]), 0.045);
  const tipsNearPalm = [8, 12, 16, 20].filter(
    (index) => distance(landmarks[index], palmCenter) < palmSpan * 1.28,
  ).length;

  return {
    landmarks,
    center: { x: 1 - palmCenter.x, y: palmCenter.y },
    open: extendedCount >= 3,
    fist: extendedCount === 0 && tipsNearPalm >= 3,
    pointing: extended[0] && !extended[1] && !extended[2] && !extended[3],
    pointer: { x: 1 - landmarks[8].x, y: landmarks[8].y },
  };
}

function modeNote(mode: GestureMode): string {
  switch (mode) {
    case "rotate": return "单手导航 / 移动手掌旋转";
    case "zoom": return "双手测距 / 改变间距缩放";
    case "point": return "目标指示 / 保持以锁定";
    case "exit": return "返回指令 / 保持握拳";
    default: return "等待手势 / 鼠标备用可用";
  }
}

export class HandController {
  readonly video: HTMLVideoElement;
  readonly overlay: HTMLCanvasElement;
  private readonly callbacks: GestureCallbacks;
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private animationFrame = 0;
  private lastInference = 0;
  private active = false;
  private mode: GestureMode = "idle";
  private candidateMode: GestureMode = "idle";
  private candidateSince = 0;
  private twoHandLastSeen = 0;
  private lastPalm: Point2 | null = null;
  private lastHandsDistance: number | null = null;
  private smoothPalm: Point2 | null = null;
  private smoothDistance: number | null = null;
  private pointTarget: PlanetId | null = null;
  private pointSince = 0;
  private fistSince = 0;
  private cooldownUntil = 0;
  private activeDelegate: "GPU" | "CPU" = "CPU";
  private emptyResultFrames = 0;
  private hasDetectedHand = false;

  constructor(video: HTMLVideoElement, overlay: HTMLCanvasElement, callbacks: GestureCallbacks) {
    this.video = video;
    this.overlay = overlay;
    this.callbacks = callbacks;
    this.overlay.width = VIDEO_WIDTH;
    this.overlay.height = VIDEO_HEIGHT;
  }

  async start(options: HandControllerStartOptions = {}): Promise<void> {
    if (this.active) return;
    this.callbacks.onSystemStatus("正在请求摄像头权限…", "working");
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("当前浏览器不支持摄像头访问。请使用最新版 Chrome、Edge 或 Safari，并通过 localhost/HTTPS 打开。");
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: VIDEO_WIDTH },
          height: { ideal: VIDEO_HEIGHT },
          ...(options.deviceId
            ? { deviceId: { exact: options.deviceId } }
            : { facingMode: "user" }),
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      await this.reportCameraDevices();
    } catch (error) {
      throw new Error(this.describeCameraError(error));
    }

    const automatic = !options.delegate || options.delegate === "auto";
    const preferredDelegate = automatic && this.isEdge() ? "CPU" : options.delegate === "CPU" ? "CPU" : "GPU";
    const fallbackDelegate = preferredDelegate === "GPU" ? "CPU" : "GPU";

    this.callbacks.onSystemStatus(
      automatic && this.isEdge() ? "检测到 Edge，正在启用稳定 CPU 推理…" : `正在加载手部追踪 / ${preferredDelegate}…`,
      "working",
    );
    const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
    try {
      this.landmarker = await this.createLandmarker(fileset, preferredDelegate);
      this.activeDelegate = preferredDelegate;
      this.callbacks.onDelegate(preferredDelegate, automatic);
      this.callbacks.onSystemStatus(`手势链路在线 / ${preferredDelegate}${automatic ? " 自动" : ""}`, "ok");
    } catch (preferredError) {
      console.warn(`MediaPipe ${preferredDelegate} 初始化失败，尝试 ${fallbackDelegate}。`, preferredError);
      this.callbacks.onSystemStatus(`${preferredDelegate} 不可用，正在切换 ${fallbackDelegate}…`, "working");
      try {
        this.landmarker = await this.createLandmarker(fileset, fallbackDelegate);
        this.activeDelegate = fallbackDelegate;
        this.callbacks.onDelegate(fallbackDelegate, automatic);
        this.callbacks.onSystemStatus(`手势链路在线 / ${fallbackDelegate} 回退`, "ok");
      } catch (fallbackError) {
        this.stopStream();
        console.error("MediaPipe GPU 与 CPU 初始化均失败。", fallbackError);
        throw new Error("手部追踪初始化失败（GPU 与 CPU 均不可用）。仍可使用鼠标拖动、滚轮和点击操作。");
      }
    }

    this.active = true;
    this.emptyResultFrames = 0;
    this.hasDetectedHand = false;
    this.animationFrame = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.active = false;
    cancelAnimationFrame(this.animationFrame);
    this.landmarker?.close();
    this.landmarker = null;
    this.stopStream();
    this.clearOverlay();
  }

  private async createLandmarker(
    fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
    delegate: "GPU" | "CPU",
  ): Promise<HandLandmarker> {
    return HandLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: "/models/hand_landmarker.task",
        delegate,
      },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  private loop = (timestamp: number): void => {
    if (!this.active || !this.landmarker) return;
    if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && timestamp - this.lastInference >= INFERENCE_INTERVAL) {
      this.lastInference = timestamp;
      try {
        const result = this.landmarker.detectForVideo(this.video, timestamp);
        this.processResult(result, timestamp);
        this.drawLandmarks(result);
      } catch (error) {
        console.error("手势帧处理失败", error);
        this.callbacks.onSystemStatus("手势帧处理暂停 / 鼠标仍可用", "error");
      }
    }
    this.animationFrame = requestAnimationFrame(this.loop);
  };

  private processResult(result: HandLandmarkerResult, now: number): void {
    const hands = result.landmarks.map(classifyHand);
    if (hands.length > 0) {
      if (!this.hasDetectedHand) {
        this.callbacks.onSystemStatus(`已识别手部 / ${this.activeDelegate} 推理正常`, "ok");
      }
      this.hasDetectedHand = true;
      this.emptyResultFrames = 0;
    } else if (!this.hasDetectedHand) {
      this.emptyResultFrames += 1;
      if (this.emptyResultFrames === EMPTY_RESULT_NOTICE_FRAMES) {
        this.callbacks.onSystemStatus("摄像头画面在线，但尚未识别到手 / 请让完整手掌进入画面", "working");
      }
    }
    let requested: GestureMode = "idle";

    if (hands.length >= 2 && hands[0].open && hands[1].open) {
      requested = "zoom";
      this.twoHandLastSeen = now;
    } else if (this.mode === "zoom" && now - this.twoHandLastSeen < TWO_HAND_EXIT_BUFFER_MS) {
      requested = "zoom";
    } else if (hands.some((hand) => hand.fist)) {
      requested = "exit";
    } else if (hands.some((hand) => hand.pointing)) {
      requested = "point";
    } else if (hands.some((hand) => hand.open)) {
      requested = "rotate";
    }

    this.lockMode(requested, now);
    this.callbacks.onMode(this.mode, hands.length, modeNote(this.mode));

    if (this.mode === "zoom") this.processZoom(hands);
    else if (this.mode === "rotate") this.processRotate(hands);
    else if (this.mode === "point") this.processPoint(hands, now);
    else if (this.mode === "exit") this.processFist(now);
    else this.resetTransientState();
  }

  private lockMode(requested: GestureMode, now: number): void {
    if (requested === this.mode) {
      this.candidateMode = requested;
      this.candidateSince = now;
      return;
    }
    if (requested !== this.candidateMode) {
      this.candidateMode = requested;
      this.candidateSince = now;
      return;
    }
    if (now - this.candidateSince >= MODE_LOCK_MS) {
      this.mode = requested;
      this.lastPalm = null;
      this.lastHandsDistance = null;
      if (requested !== "point") {
        this.pointTarget = null;
        this.pointSince = 0;
        this.callbacks.onPoint(-1, -1, 0);
      }
      if (requested !== "exit") this.fistSince = 0;
    }
  }

  private processRotate(hands: HandPose[]): void {
    const hand = hands.find((candidate) => candidate.open);
    if (!hand) return;
    this.smoothPalm = this.smoothPoint(this.smoothPalm, hand.center, 0.32);
    if (this.lastPalm) {
      const deltaX = this.smoothPalm.x - this.lastPalm.x;
      const deltaY = this.smoothPalm.y - this.lastPalm.y;
      if (Math.abs(deltaX) > MOVE_DEAD_ZONE || Math.abs(deltaY) > MOVE_DEAD_ZONE) {
        this.callbacks.onRotate(deltaX * 2.7, deltaY * 2.7);
      }
    }
    this.lastPalm = { ...this.smoothPalm };
  }

  private processZoom(hands: HandPose[]): void {
    if (hands.length < 2 || !hands[0].open || !hands[1].open) return;
    const rawDistance = distance(hands[0].center, hands[1].center);
    this.smoothDistance = this.smoothDistance === null
      ? rawDistance
      : this.smoothDistance + (rawDistance - this.smoothDistance) * 0.28;
    if (this.lastHandsDistance !== null) {
      const delta = this.smoothDistance - this.lastHandsDistance;
      if (Math.abs(delta) > 0.0035) this.callbacks.onZoom(delta);
    }
    this.lastHandsDistance = this.smoothDistance;
  }

  private processPoint(hands: HandPose[], now: number): void {
    const hand = hands.find((candidate) => candidate.pointing);
    if (!hand) return;
    const point = this.smoothPoint(this.smoothPalm, hand.pointer, 0.42);
    this.smoothPalm = point;
    const preliminaryTarget = this.callbacks.onPoint(point.x, point.y, 0);
    if (preliminaryTarget !== this.pointTarget) {
      this.pointTarget = preliminaryTarget;
      this.pointSince = now;
    }
    const progress = this.pointTarget ? Math.min((now - this.pointSince) / SELECT_DWELL_MS, 1) : 0;
    const confirmedTarget = this.callbacks.onPoint(point.x, point.y, progress);
    if (confirmedTarget && progress >= 1 && now >= this.cooldownUntil) {
      this.callbacks.onSelect(confirmedTarget);
      this.cooldownUntil = now + ACTION_COOLDOWN_MS;
      this.pointSince = now;
    }
  }

  private processFist(now: number): void {
    if (!this.fistSince) this.fistSince = now;
    if (now - this.fistSince >= FIST_DWELL_MS && now >= this.cooldownUntil) {
      this.callbacks.onExit();
      this.cooldownUntil = now + ACTION_COOLDOWN_MS;
      this.fistSince = now;
    }
  }

  private resetTransientState(): void {
    this.lastPalm = null;
    this.lastHandsDistance = null;
    this.pointTarget = null;
    this.pointSince = 0;
    this.fistSince = 0;
    this.callbacks.onPoint(-1, -1, 0);
  }

  private smoothPoint(current: Point2 | null, target: Point2, amount: number): Point2 {
    if (!current) return { ...target };
    return {
      x: current.x + (target.x - current.x) * amount,
      y: current.y + (target.y - current.y) * amount,
    };
  }

  private drawLandmarks(result: HandLandmarkerResult): void {
    const context = this.overlay.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, this.overlay.width, this.overlay.height);
    context.lineCap = "round";
    for (const landmarks of result.landmarks) {
      context.strokeStyle = "rgba(116, 216, 255, 0.7)";
      context.lineWidth = 2;
      for (const [from, to] of CONNECTIONS) {
        context.beginPath();
        context.moveTo(landmarks[from].x * VIDEO_WIDTH, landmarks[from].y * VIDEO_HEIGHT);
        context.lineTo(landmarks[to].x * VIDEO_WIDTH, landmarks[to].y * VIDEO_HEIGHT);
        context.stroke();
      }
      for (const landmark of landmarks) {
        context.fillStyle = "rgba(229, 169, 79, 0.92)";
        context.beginPath();
        context.arc(landmark.x * VIDEO_WIDTH, landmark.y * VIDEO_HEIGHT, 3, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  private clearOverlay(): void {
    this.overlay.getContext("2d")?.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }

  private stopStream(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  private async reportCameraDevices(): Promise<void> {
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices())
        .filter((device) => device.kind === "videoinput")
        .map((device, index) => ({
          deviceId: device.deviceId,
          label: device.label || `摄像头 ${index + 1}`,
        }));
      const activeDeviceId = this.stream?.getVideoTracks()[0]?.getSettings().deviceId ?? "";
      this.callbacks.onCameraDevices(devices, activeDeviceId);
    } catch (error) {
      console.warn("无法读取摄像头列表。", error);
    }
  }

  private isEdge(): boolean {
    return /Edg\//.test(navigator.userAgent);
  }

  private describeCameraError(error: unknown): string {
    const name = error instanceof DOMException ? error.name : "UnknownError";
    if (name === "NotAllowedError") return "摄像头权限被拒绝。请在浏览器地址栏允许摄像头，然后重试；鼠标操作仍然可用。";
    if (name === "NotFoundError") return "没有检测到可用摄像头。请连接摄像头，或改用鼠标操作。";
    if (name === "NotReadableError") return "摄像头正被其他应用占用。关闭占用程序后重试，或改用鼠标操作。";
    return "摄像头启动失败。请确认页面通过 localhost 或 HTTPS 打开；鼠标操作仍然可用。";
  }
}
