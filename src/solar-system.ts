import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { PLANETS, type PlanetId, type PlanetRecord } from "./planet-data";
import { createPlanetTexture, createSunTexture } from "./textures";

interface PlanetNode {
  data: PlanetRecord;
  pivot: THREE.Group;
  axial: THREE.Group;
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  labelAnchor: THREE.Object3D;
}

interface SolarSystemCallbacks {
  onSelect: (id: PlanetId) => void;
  onHover: (id: PlanetId | null, screenX: number, screenY: number) => void;
  onRendererError: (message: string) => void;
}

const DEFAULT_CAMERA = new THREE.Vector3(0, 27, 54);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);

function createGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法创建光晕纹理。");
  const gradient = context.createRadialGradient(128, 128, 4, 128, 128, 128);
  gradient.addColorStop(0, "rgba(255, 246, 183, 1)");
  gradient.addColorStop(0.14, "rgba(255, 193, 64, .82)");
  gradient.addColorStop(0.42, "rgba(236, 100, 19, .24)");
  gradient.addColorStop(1, "rgba(236, 100, 19, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createOrbit(radius: number, opacity: number): THREE.LineLoop {
  const points: THREE.Vector3[] = [];
  for (let index = 0; index < 192; index += 1) {
    const angle = (index / 192) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({
    color: 0x4cb9df,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.LineLoop(geometry, material);
}

function createStarField(count: number, minRadius: number, maxRadius: number, size: number): THREE.Points {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color();
  for (let index = 0; index < count; index += 1) {
    const radius = THREE.MathUtils.lerp(minRadius, maxRadius, Math.pow(Math.random(), 0.45));
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.randFloatSpread(2));
    positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[index * 3 + 1] = radius * Math.cos(phi) * 0.72;
    positions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    color.set(Math.random() > 0.84 ? 0xd8efff : 0x758991);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  return new THREE.Points(geometry, material);
}

function createObservationArc(radius: number, start: number, length: number): THREE.Line {
  const curve = new THREE.EllipseCurve(0, 0, radius, radius, start, start + length, false, 0);
  const points = curve.getPoints(90).map((point) => new THREE.Vector3(point.x, 0.04, point.y));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineDashedMaterial({
    color: 0xe5a94f,
    transparent: true,
    opacity: 0.38,
    dashSize: 0.6,
    gapSize: 0.38,
  });
  const line = new THREE.Line(geometry, material);
  line.computeLineDistances();
  return line;
}

export class SolarSystem {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: SolarSystemCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly clock = new THREE.Clock();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly planets = new Map<PlanetId, PlanetNode>();
  private readonly pickables: THREE.Object3D[] = [];
  private selectedId: PlanetId | null = null;
  private hoveredId: PlanetId | null = null;
  private focusOffset = new THREE.Vector3();
  private returningHome = false;
  private running = true;
  private reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private pointerDown: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: SolarSystemCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 500);
    this.camera.position.copy(DEFAULT_CAMERA);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 100;
    this.controls.target.copy(DEFAULT_TARGET);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.72,
      0.65,
      0.83,
    );
    this.composer.addPass(bloom);

    this.buildScene();
    this.bindEvents();
    this.animate();
  }

  rotate(deltaX: number, deltaY: number): void {
    if (this.selectedId) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta -= deltaX;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi + deltaY, 0.18, Math.PI - 0.18);
    offset.setFromSpherical(spherical);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);
  }

  zoom(delta: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const currentDistance = offset.length();
    const minDistance = this.selectedId ? 3.2 : this.controls.minDistance;
    const maxDistance = this.selectedId ? 24 : this.controls.maxDistance;
    const nextDistance = THREE.MathUtils.clamp(currentDistance - delta * 58, minDistance, maxDistance);
    this.camera.position.copy(this.controls.target).add(offset.normalize().multiplyScalar(nextDistance));
  }

  pointAt(normalizedX: number, normalizedY: number): PlanetId | null {
    if (normalizedX < 0 || normalizedY < 0) {
      this.setHovered(null);
      return null;
    }
    this.pointer.set(normalizedX * 2 - 1, -(normalizedY * 2 - 1));
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
    const id = (hit?.object.userData.planetId as PlanetId | undefined) ?? null;
    this.setHovered(id);
    return id;
  }

  select(id: PlanetId): void {
    const node = this.planets.get(id);
    if (!node) return;
    this.selectedId = id;
    this.returningHome = false;
    this.controls.enabled = false;
    const planetPosition = new THREE.Vector3();
    node.mesh.getWorldPosition(planetPosition);
    const direction = this.camera.position.clone().sub(planetPosition).normalize();
    if (direction.lengthSq() < 0.5) direction.set(0.4, 0.3, 1);
    this.focusOffset.copy(direction.multiplyScalar(Math.max(node.data.size * 4.4, 5.1)));
    this.callbacks.onSelect(id);
  }

  exitDetail(): void {
    if (!this.selectedId) return;
    this.selectedId = null;
    this.returningHome = true;
    this.controls.enabled = false;
    this.setHovered(null);
  }

  getSelected(): PlanetId | null {
    return this.selectedId;
  }

  dispose(): void {
    this.running = false;
    this.renderer.dispose();
    this.composer.dispose();
    this.controls.dispose();
  }

  private buildScene(): void {
    this.scene.background = new THREE.Color(0x020307);
    this.scene.fog = new THREE.FogExp2(0x020307, 0.006);
    this.scene.add(new THREE.HemisphereLight(0x203748, 0x020307, 0.28));
    const sunLight = new THREE.PointLight(0xffd089, 440, 150, 1.35);
    sunLight.position.set(0, 0, 0);
    this.scene.add(sunLight);

    this.scene.add(createStarField(2600, 56, 210, 0.2));
    const farStars = createStarField(1200, 170, 300, 0.34);
    farStars.rotation.x = 0.22;
    this.scene.add(farStars);

    const ecliptic = new THREE.Mesh(
      new THREE.RingGeometry(7.75, 45.25, 160),
      new THREE.MeshBasicMaterial({
        color: 0x0e6680,
        transparent: true,
        opacity: 0.018,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ecliptic.rotation.x = -Math.PI / 2;
    this.scene.add(ecliptic);
    this.scene.add(createObservationArc(27.6, 0.35, Math.PI * 0.52));
    this.scene.add(createObservationArc(47.5, 3.4, Math.PI * 0.3));

    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(3.1, 64, 64),
      new THREE.MeshBasicMaterial({ map: createSunTexture(), color: 0xffca58 }),
    );
    sun.name = "太阳";
    this.scene.add(sun);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture(),
        color: 0xffa63a,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.scale.setScalar(14.5);
    this.scene.add(glow);

    PLANETS.forEach((planet, index) => this.addPlanet(planet, index));
  }

  private addPlanet(data: PlanetRecord, index: number): void {
    const orbit = createOrbit(data.distance, 0.16 + index * 0.009);
    orbit.rotation.y = index * 0.027;
    this.scene.add(orbit);

    const pivot = new THREE.Group();
    pivot.rotation.y = index * 0.77 + 0.4;
    this.scene.add(pivot);
    const axial = new THREE.Group();
    axial.position.x = data.distance;
    axial.rotation.z = data.axialTilt;
    pivot.add(axial);

    const material = new THREE.MeshStandardMaterial({
      map: createPlanetTexture(data),
      color: 0xffffff,
      roughness: data.id === "earth" ? 0.72 : 0.92,
      metalness: 0,
      emissive: new THREE.Color(data.base).multiplyScalar(0.055),
      emissiveIntensity: 0.32,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(data.size, 48, 48), material);
    mesh.userData.planetId = data.id;
    mesh.name = data.name;
    axial.add(mesh);
    this.pickables.push(mesh);

    if (data.ring) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(data.ring.inner, data.ring.outer, 128),
        new THREE.MeshStandardMaterial({
          color: data.ring.color,
          transparent: true,
          opacity: data.id === "saturn" ? 0.72 : 0.36,
          side: THREE.DoubleSide,
          roughness: 0.86,
          depthWrite: false,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      axial.add(ring);
    }

    const labelAnchor = new THREE.Object3D();
    labelAnchor.position.set(0, data.size + 0.7, 0);
    axial.add(labelAnchor);
    this.planets.set(data.id, { data, pivot, axial, mesh, labelAnchor });
  }

  private bindEvents(): void {
    window.addEventListener("resize", this.onResize);
    this.canvas.addEventListener("pointerdown", (event) => {
      this.pointerDown = { x: event.clientX, y: event.clientY };
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (event.pointerType === "mouse" && !event.buttons) {
        const id = this.raycastClient(event.clientX, event.clientY);
        this.callbacks.onHover(id, event.clientX, event.clientY);
      }
    });
    this.canvas.addEventListener("pointerleave", () => this.setHovered(null));
    this.canvas.addEventListener("pointerup", (event) => {
      if (!this.pointerDown) return;
      const moved = Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y);
      this.pointerDown = null;
      if (moved > 7) return;
      const id = this.raycastClient(event.clientX, event.clientY);
      if (id) this.select(id);
    });
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.callbacks.onRendererError("GPU 图形上下文已中断。请刷新页面；手势与鼠标输入不会上传任何画面。");
    });
  }

  private onResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
  };

  private raycastClient(clientX: number, clientY: number): PlanetId | null {
    const rect = this.canvas.getBoundingClientRect();
    return this.pointAt((clientX - rect.left) / rect.width, (clientY - rect.top) / rect.height);
  }

  private setHovered(id: PlanetId | null): void {
    if (this.hoveredId === id) return;
    if (this.hoveredId) {
      const previous = this.planets.get(this.hoveredId);
      if (previous) {
        previous.mesh.material.emissiveIntensity = 0.32;
        previous.mesh.scale.setScalar(1);
      }
    }
    this.hoveredId = id;
    if (id) {
      const next = this.planets.get(id);
      if (next) {
        next.mesh.material.emissiveIntensity = 1.45;
        next.mesh.scale.setScalar(1.12);
      }
    }
  }

  private updateCamera(): void {
    if (this.selectedId) {
      const node = this.planets.get(this.selectedId);
      if (!node) return;
      const world = new THREE.Vector3();
      node.mesh.getWorldPosition(world);
      this.controls.target.lerp(world, 0.085);
      this.camera.position.lerp(world.clone().add(this.focusOffset), 0.075);
      this.camera.lookAt(this.controls.target);
    } else if (this.returningHome) {
      this.controls.target.lerp(DEFAULT_TARGET, 0.055);
      this.camera.position.lerp(DEFAULT_CAMERA, 0.045);
      if (this.camera.position.distanceTo(DEFAULT_CAMERA) < 0.12) {
        this.camera.position.copy(DEFAULT_CAMERA);
        this.controls.target.copy(DEFAULT_TARGET);
        this.returningHome = false;
        this.controls.enabled = true;
      }
    }
  }

  private animate = (): void => {
    if (!this.running) return;
    requestAnimationFrame(this.animate);
    const delta = Math.min(this.clock.getDelta(), 0.05);
    const motionScale = this.reducedMotion ? 0.22 : 1;
    const elapsed = this.clock.elapsedTime;

    for (const node of this.planets.values()) {
      node.pivot.rotation.y += delta * node.data.orbitSpeed * 0.17 * motionScale;
      node.mesh.rotation.y += delta * node.data.rotationSpeed * motionScale;
      node.mesh.position.y = Math.sin(elapsed * 0.42 + node.data.distance) * 0.035;
    }

    this.updateCamera();
    if (!this.selectedId && !this.returningHome) this.controls.update();
    this.composer.render();
  };
}
