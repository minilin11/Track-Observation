import "./styles.css";
import {
  HandController,
  type CameraOption,
  type DelegatePreference,
  type GestureMode,
} from "./hand-controller";
import { PLANET_BY_ID, type PlanetId } from "./planet-data";
import { SolarSystem } from "./solar-system";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("应用挂载点不存在。");

app.innerHTML = `
  <main class="station" aria-label="赫利俄斯轨道观测站">
    <canvas id="space" aria-label="可交互的三维太阳系"></canvas>
    <div class="optical-overlay" aria-hidden="true"></div>
    <div class="scan-line" aria-hidden="true"></div>

    <header class="station-header hud-layer">
      <div class="station-mark">
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <circle cx="21" cy="21" r="5"></circle>
          <ellipse cx="21" cy="21" rx="19" ry="8" transform="rotate(-24 21 21)"></ellipse>
          <path d="M21 2v6M21 34v6M2 21h6M34 21h6"></path>
        </svg>
        <div>
          <strong>赫利俄斯轨道观测站</strong>
          <span>Helios orbital survey / HOS-07</span>
        </div>
      </div>
      <div class="mission-clock" aria-label="观测站状态">
        <span id="clock">00:00:00 CST</span>
        <span class="signal"><i></i> 深空遥测在线</span>
      </div>
    </header>

    <section class="intro hud-layer" id="intro" aria-labelledby="intro-title">
      <div class="intro-coordinate" aria-hidden="true">RA 17h 45m 40.0s&nbsp;&nbsp; DEC −29° 00′ 28″</div>
      <h1 id="intro-title">用双手<br />重演一次发现</h1>
      <p>从一条偏离的轨道出发，寻找太阳系边缘那颗尚未被看见的行星。手势识别仅在本机完成。</p>
      <div class="intro-actions">
        <button class="primary-action" id="enable-gestures" type="button">
          <span class="action-pulse"></span>
          启动手势并进入实验
        </button>
        <button class="text-action" id="mouse-only" type="button">用鼠标进入实验</button>
      </div>
      <div class="privacy-note">摄像画面不会离开设备</div>
    </section>

    <section class="telemetry hud-layer" aria-label="输入遥测">
      <div class="telemetry-head">
        <span>输入链路</span>
        <span id="hand-count">0 HANDS</span>
      </div>
      <div class="gesture-state">
        <i id="gesture-dot"></i>
        <div>
          <strong id="gesture-mode">等待接入</strong>
          <span id="gesture-note">鼠标备用通道已就绪</span>
        </div>
      </div>
      <div class="camera-feed" id="camera-feed" aria-label="本地摄像头手势预览">
        <video id="camera" muted playsinline></video>
        <canvas id="hand-overlay"></canvas>
        <div class="camera-frame"><span>OPTICAL / LOCAL</span><b>REC</b></div>
      </div>
      <div class="input-controls" id="input-controls" hidden>
        <label>
          <span>摄像头</span>
          <select id="camera-select" aria-label="选择摄像头"></select>
        </label>
        <label>
          <span>推理</span>
          <select id="delegate-select" aria-label="选择手势推理方式">
            <option value="auto">自动（Edge 优先 CPU）</option>
            <option value="CPU">CPU 稳定模式</option>
            <option value="GPU">GPU 加速模式</option>
          </select>
        </label>
        <span class="delegate-readout" id="delegate-readout">待机</span>
      </div>
      <button class="retry-button" id="retry-camera" type="button" hidden>重试摄像头</button>
    </section>

    <div class="system-message hud-layer" id="system-message" role="status" aria-live="polite">
      <i></i><span>鼠标导航已就绪</span>
    </div>

    <section class="mission-panel hud-layer" id="mission-panel" aria-labelledby="mission-title" hidden>
      <div class="mission-rail" aria-hidden="true">
        <i class="is-active"></i><i></i><i></i>
      </div>
      <div class="mission-content">
        <div class="mission-meta">
          <span id="mission-code">发现实验 / 阶段 01</span>
          <button id="leave-mission" type="button">自由观测</button>
        </div>
        <h2 id="mission-title">是谁拉偏了<br />天王星的轨道？</h2>
        <p id="mission-copy">历史观测与计算轨道无法重合。旋转模型，先锁定天王星读取异常记录。</p>
        <div class="mission-readout">
          <span id="mission-signal">目标：天王星 / URA</span>
          <b id="mission-state">等待锁定</b>
        </div>
      </div>
    </section>

    <div class="point-reticle hud-layer" id="point-reticle" aria-hidden="true">
      <div class="reticle-progress"></div>
      <span></span>
    </div>
    <div class="hover-tag hud-layer" id="hover-tag" aria-hidden="true"></div>

    <aside class="detail-panel hud-layer" id="detail-panel" aria-labelledby="detail-name" aria-hidden="true">
      <button class="close-detail" id="close-detail" type="button" aria-label="返回太阳系全景">
        <span></span> 返回全景
      </button>
      <div class="planet-code" id="detail-code">TER / 03</div>
      <h2 id="detail-name">地球</h2>
      <p class="planet-subtitle" id="detail-subtitle"></p>
      <div class="planet-divider"><i></i><span id="detail-distance">轨道目标已锁定</span></div>
      <p class="planet-description" id="detail-description"></p>
      <div class="mission-insight" id="mission-insight" hidden>
        <span id="insight-label"></span>
        <p id="insight-copy"></p>
      </div>
      <dl class="planet-metrics">
        <div><dt>直径</dt><dd id="metric-diameter"></dd></div>
        <div><dt>公转周期</dt><dd id="metric-year"></dd></div>
        <div><dt>自转周期</dt><dd id="metric-day"></dd></div>
        <div><dt>卫星</dt><dd id="metric-moons"></dd></div>
        <div><dt>温度</dt><dd id="metric-temperature"></dd></div>
      </dl>
      <div class="detail-exit-hint"><span class="fist-icon">●</span> 握拳保持 0.7 秒返回</div>
    </aside>

    <footer class="control-legend hud-layer">
      <div><i class="hand-open"></i><span>单手移动</span><b>旋转视角</b></div>
      <div><i class="hands-two"></i><span>双手开合</span><b>缩放镜头</b></div>
      <div><i class="finger-point"></i><span>食指停留</span><b>锁定行星</b></div>
      <div><i class="mouse-icon"></i><span>拖动 / 滚轮 / 点击</span><b>备用控制</b></div>
    </footer>

    <div class="scale-notice hud-layer">观测可视化 / 行星大小与轨道距离经艺术化调整，并非科学比例模型</div>
  </main>
`;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`界面元素缺失：${id}`);
  return element as T;
}

const intro = byId<HTMLElement>("intro");
const enableButton = byId<HTMLButtonElement>("enable-gestures");
const mouseOnlyButton = byId<HTMLButtonElement>("mouse-only");
const retryButton = byId<HTMLButtonElement>("retry-camera");
const cameraFeed = byId<HTMLElement>("camera-feed");
const inputControls = byId<HTMLElement>("input-controls");
const cameraSelect = byId<HTMLSelectElement>("camera-select");
const delegateSelect = byId<HTMLSelectElement>("delegate-select");
const delegateReadout = byId<HTMLElement>("delegate-readout");
const systemMessage = byId<HTMLElement>("system-message");
const gestureMode = byId<HTMLElement>("gesture-mode");
const gestureNote = byId<HTMLElement>("gesture-note");
const gestureDot = byId<HTMLElement>("gesture-dot");
const handCount = byId<HTMLElement>("hand-count");
const detailPanel = byId<HTMLElement>("detail-panel");
const pointReticle = byId<HTMLElement>("point-reticle");
const reticleLabel = pointReticle.querySelector<HTMLElement>("span");
const hoverTag = byId<HTMLElement>("hover-tag");
const canvas = byId<HTMLCanvasElement>("space");

let solar: SolarSystem | null = null;
let handController: HandController | null = null;
let cameraStarting = false;
let selectedDeviceId = "";
let delegatePreference: DelegatePreference = "auto";
type MissionStage = "uranus" | "neptune" | "complete" | "free";
let missionStage: MissionStage = "uranus";
let missionFeedbackTimer = 0;

const missionPanel = byId<HTMLElement>("mission-panel");
const missionTitle = byId<HTMLElement>("mission-title");
const missionCopy = byId<HTMLElement>("mission-copy");
const missionCode = byId<HTMLElement>("mission-code");
const missionSignal = byId<HTMLElement>("mission-signal");
const missionState = byId<HTMLElement>("mission-state");
const missionRail = missionPanel.querySelectorAll<HTMLElement>(".mission-rail i");
const missionInsight = byId<HTMLElement>("mission-insight");
const insightLabel = byId<HTMLElement>("insight-label");
const insightCopy = byId<HTMLElement>("insight-copy");

function setSystemStatus(message: string, kind: "ok" | "working" | "error"): void {
  systemMessage.className = `system-message hud-layer ${kind}`;
  const label = systemMessage.querySelector("span");
  if (label) label.textContent = message;
  systemMessage.hidden = false;
  if (kind === "error") retryButton.hidden = false;
}

function openDetail(id: PlanetId): void {
  const planet = PLANET_BY_ID.get(id);
  if (!planet) return;
  byId("detail-code").textContent = `${planet.code} / ${String([...PLANET_BY_ID.keys()].indexOf(id) + 1).padStart(2, "0")}`;
  byId("detail-name").textContent = planet.name;
  byId("detail-subtitle").textContent = planet.subtitle;
  byId("detail-description").textContent = planet.description;
  byId("detail-distance").textContent = `模拟轨道半径 ${planet.distance.toFixed(1)} OU-VIS`;
  byId("metric-diameter").textContent = planet.diameter;
  byId("metric-year").textContent = planet.year;
  byId("metric-day").textContent = planet.day;
  byId("metric-moons").textContent = planet.moons;
  byId("metric-temperature").textContent = planet.temperature;
  updateMission(id);
  detailPanel.setAttribute("aria-hidden", "false");
  detailPanel.classList.add("is-open");
}

function activateMission(): void {
  if (missionStage === "free") return;
  missionPanel.hidden = false;
  requestAnimationFrame(() => missionPanel.classList.add("is-visible"));
  renderMission();
}

function setMissionRail(activeIndex: number): void {
  missionRail.forEach((node, index) => {
    node.classList.toggle("is-active", index === activeIndex);
    node.classList.toggle("is-complete", index < activeIndex);
  });
}

function renderMission(): void {
  window.clearTimeout(missionFeedbackTimer);
  missionPanel.classList.remove("is-alert", "is-complete");
  missionInsight.hidden = true;
  if (missionStage === "uranus") {
    missionCode.textContent = "发现实验 / 阶段 01";
    missionTitle.innerHTML = "是谁拉偏了<br />天王星的轨道？";
    missionCopy.textContent = "历史观测与计算轨道无法重合。旋转模型，先锁定天王星读取异常记录。";
    missionSignal.textContent = "目标：天王星 / URA";
    missionState.textContent = "等待锁定";
    setMissionRail(0);
  } else if (missionStage === "neptune") {
    missionCode.textContent = "发现实验 / 阶段 02";
    missionTitle.innerHTML = "外侧还有一颗<br />看不见的行星";
    missionCopy.textContent = "异常方向指向第八轨道。继续向太阳系边缘搜索，锁定扰动源。";
    missionSignal.textContent = "目标：未知引力源 / ???";
    missionState.textContent = "解算进行中";
    setMissionRail(1);
  } else if (missionStage === "complete") {
    missionPanel.classList.add("is-complete");
    missionCode.textContent = "发现实验 / 解算完成";
    missionTitle.innerHTML = "坐标收敛<br />海王星已确认";
    missionCopy.textContent = "1846 年，数学预测与望远镜观测在同一片天空相遇。你重演了海王星的发现路径。";
    missionSignal.textContent = "目标确认：海王星 / NEP";
    missionState.textContent = "任务完成";
    setMissionRail(2);
  }
}

function showMissionMismatch(id: PlanetId): void {
  const planet = PLANET_BY_ID.get(id);
  if (!planet) return;
  window.clearTimeout(missionFeedbackTimer);
  missionPanel.classList.add("is-alert");
  missionState.textContent = "特征不匹配";
  missionCopy.textContent = `${planet.name}不在当前异常向量上。返回全景，继续检查目标轨道。`;
  missionFeedbackTimer = window.setTimeout(renderMission, 2400);
}

function updateMission(id: PlanetId): void {
  missionInsight.hidden = true;
  if (missionStage === "free" || missionStage === "complete") return;

  if (missionStage === "uranus" && id === "uranus") {
    missionStage = "neptune";
    renderMission();
    missionInsight.hidden = false;
    insightLabel.textContent = "轨道异常已确认";
    insightCopy.textContent = "已知行星的引力仍不足以解释偏差；扰动源位于天王星轨道之外。";
    return;
  }

  if (missionStage === "neptune" && id === "neptune") {
    missionStage = "complete";
    renderMission();
    missionInsight.hidden = false;
    insightLabel.textContent = "数学预测 → 观测确认";
    insightCopy.textContent = "勒威耶与亚当斯分别完成位置预测；伽勒于 1846 年在预测区域确认了海王星。";
    return;
  }

  showMissionMismatch(id);
  missionInsight.hidden = false;
  insightLabel.textContent = "当前目标不匹配";
  insightCopy.textContent = "该行星不能解释任务中的外轨道扰动。握拳或点击返回全景后继续搜索。";
}

function closeDetail(): void {
  solar?.exitDetail();
  detailPanel.setAttribute("aria-hidden", "true");
  detailPanel.classList.remove("is-open");
}

function setGestureMode(mode: GestureMode, hands: number, note: string): void {
  const names: Record<GestureMode, string> = {
    idle: "等待手势",
    rotate: "视角旋转",
    zoom: "双手缩放",
    point: "目标锁定",
    exit: "返回全景",
  };
  gestureMode.textContent = names[mode];
  gestureNote.textContent = note;
  handCount.textContent = `${hands} HAND${hands === 1 ? "" : "S"}`;
  gestureDot.className = mode === "idle" ? "" : "active";
}

function updateCameraOptions(devices: CameraOption[], activeDeviceId: string): void {
  cameraSelect.replaceChildren(...devices.map((device) => {
    const option = document.createElement("option");
    option.value = device.deviceId;
    option.textContent = device.label;
    return option;
  }));
  selectedDeviceId = activeDeviceId || devices[0]?.deviceId || "";
  cameraSelect.value = selectedDeviceId;
  cameraSelect.disabled = devices.length < 2;
  inputControls.hidden = false;
}

function updateReticle(x: number, y: number, progress: number): PlanetId | null {
  if (x < 0 || y < 0 || !solar) {
    pointReticle.classList.remove("visible");
    return null;
  }
  const target = solar.pointAt(x, y);
  pointReticle.style.left = `${x * 100}%`;
  pointReticle.style.top = `${y * 100}%`;
  pointReticle.style.setProperty("--lock-progress", `${progress * 360}deg`);
  pointReticle.classList.add("visible");
  pointReticle.classList.toggle("targeting", Boolean(target));
  if (reticleLabel) reticleLabel.textContent = target ? `${PLANET_BY_ID.get(target)?.name ?? "目标"} / 锁定` : "搜索目标";
  return target;
}

function showMouseHover(id: PlanetId | null, x: number, y: number): void {
  if (!id) {
    hoverTag.classList.remove("visible");
    return;
  }
  const planet = PLANET_BY_ID.get(id);
  if (!planet) return;
  hoverTag.textContent = `${planet.code}  ${planet.name}`;
  hoverTag.style.left = `${x + 18}px`;
  hoverTag.style.top = `${y + 18}px`;
  hoverTag.classList.add("visible");
}

try {
  solar = new SolarSystem(canvas, {
    onSelect: openDetail,
    onHover: showMouseHover,
    onRendererError: (message) => setSystemStatus(message, "error"),
  });
} catch (error) {
  const message = error instanceof Error ? error.message : "未知图形错误";
  setSystemStatus(`3D 场景初始化失败：${message}。请开启浏览器硬件加速并刷新页面。`, "error");
  enableButton.disabled = true;
}

async function startGestures(): Promise<void> {
  if (cameraStarting || !solar) return;
  cameraStarting = true;
  enableButton.disabled = true;
  retryButton.hidden = true;
  intro.classList.add("is-leaving");

  if (!handController) {
    handController = new HandController(
      byId<HTMLVideoElement>("camera"),
      byId<HTMLCanvasElement>("hand-overlay"),
      {
        onRotate: (x, y) => solar?.rotate(x, y),
        onZoom: (delta) => solar?.zoom(delta),
        onPoint: updateReticle,
        onSelect: (id) => solar?.select(id),
        onExit: closeDetail,
        onMode: setGestureMode,
        onSystemStatus: setSystemStatus,
        onCameraDevices: updateCameraOptions,
        onDelegate: (delegate, automatic) => {
          delegateReadout.textContent = automatic ? `AUTO → ${delegate}` : delegate;
        },
      },
    );
  }

  try {
    await handController.start({
      delegate: delegatePreference,
      deviceId: selectedDeviceId || undefined,
    });
    cameraFeed.classList.add("is-active");
    intro.classList.add("is-hidden");
    activateMission();
  } catch (error) {
    const message = error instanceof Error ? error.message : "手势链路启动失败。";
    setSystemStatus(message, "error");
    cameraFeed.classList.remove("is-active");
    intro.classList.add("is-hidden");
    activateMission();
  } finally {
    cameraStarting = false;
    enableButton.disabled = false;
  }
}


async function restartGestureLink(): Promise<void> {
  if (cameraStarting || !handController) return;
  cameraStarting = true;
  cameraSelect.disabled = true;
  delegateSelect.disabled = true;
  retryButton.hidden = true;
  handController.stop();
  setGestureMode("idle", 0, "正在重新建立输入链路");
  try {
    await handController.start({
      delegate: delegatePreference,
      deviceId: selectedDeviceId || undefined,
    });
    cameraFeed.classList.add("is-active");
  } catch (error) {
    const message = error instanceof Error ? error.message : "手势链路重启失败。";
    setSystemStatus(message, "error");
  } finally {
    cameraStarting = false;
    cameraSelect.disabled = cameraSelect.options.length < 2;
    delegateSelect.disabled = false;
  }
}

enableButton.addEventListener("click", () => void startGestures());
retryButton.addEventListener("click", () => void startGestures());
cameraSelect.addEventListener("change", () => {
  selectedDeviceId = cameraSelect.value;
  void restartGestureLink();
});
delegateSelect.addEventListener("change", () => {
  delegatePreference = delegateSelect.value as DelegatePreference;
  void restartGestureLink();
});
mouseOnlyButton.addEventListener("click", () => {
  intro.classList.add("is-leaving");
  window.setTimeout(() => intro.classList.add("is-hidden"), 450);
  setSystemStatus("鼠标通道在线 / 拖动 · 滚轮 · 点击", "ok");
  activateMission();
});
byId<HTMLButtonElement>("leave-mission").addEventListener("click", () => {
  missionStage = "free";
  missionPanel.classList.remove("is-visible");
  window.setTimeout(() => { missionPanel.hidden = true; }, 360);
  missionInsight.hidden = true;
  setSystemStatus("自由观测模式 / 可锁定任意行星", "ok");
});
byId<HTMLButtonElement>("close-detail").addEventListener("click", closeDetail);
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeDetail();
});

function updateClock(): void {
  const now = new Date();
  byId("clock").textContent = `${now.toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Shanghai",
  })} CST`;
}
updateClock();
window.setInterval(updateClock, 1000);
window.addEventListener("beforeunload", () => {
  handController?.stop();
  solar?.dispose();
});
