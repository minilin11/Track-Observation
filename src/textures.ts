import * as THREE from "three";
import type { PlanetRecord } from "./planet-data";

type TextureContext = CanvasRenderingContext2D;

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function fillBase(ctx: TextureContext, size: number, base: string): void {
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, new THREE.Color(base).offsetHSL(0, 0.04, 0.12).getStyle());
  gradient.addColorStop(0.5, base);
  gradient.addColorStop(1, new THREE.Color(base).offsetHSL(0, -0.05, -0.1).getStyle());
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
}

function drawBands(ctx: TextureContext, size: number, planet: PlanetRecord, random: () => number): void {
  for (let y = 0; y < size; y += 6 + Math.floor(random() * 14)) {
    const light = (random() - 0.5) * 0.22;
    ctx.fillStyle = new THREE.Color(random() > 0.5 ? planet.accent : planet.base)
      .offsetHSL((random() - 0.5) * 0.035, 0, light)
      .getStyle();
    const height = 5 + random() * 17;
    ctx.globalAlpha = 0.45 + random() * 0.35;
    ctx.fillRect(0, y, size, height);
    ctx.globalAlpha = 1;
  }

  if (planet.id === "jupiter") {
    ctx.fillStyle = "rgba(156, 66, 39, 0.8)";
    ctx.beginPath();
    ctx.ellipse(size * 0.69, size * 0.62, size * 0.105, size * 0.035, -0.05, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawNoise(ctx: TextureContext, size: number, planet: PlanetRecord, random: () => number): void {
  for (let i = 0; i < 850; i += 1) {
    const radius = 1 + random() * 8;
    ctx.fillStyle = new THREE.Color(random() > 0.45 ? planet.accent : planet.base)
      .offsetHSL((random() - 0.5) * 0.05, (random() - 0.5) * 0.12, (random() - 0.5) * 0.18)
      .getStyle();
    ctx.globalAlpha = 0.12 + random() * 0.26;
    ctx.beginPath();
    ctx.arc(random() * size, random() * size, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCraters(ctx: TextureContext, size: number, random: () => number): void {
  for (let i = 0; i < 90; i += 1) {
    const radius = 2 + random() * 12;
    const x = random() * size;
    const y = random() * size;
    const crater = ctx.createRadialGradient(x - radius * 0.25, y - radius * 0.25, 0, x, y, radius);
    crater.addColorStop(0, "rgba(255,255,255,.22)");
    crater.addColorStop(0.62, "rgba(38,30,26,.15)");
    crater.addColorStop(1, "rgba(5,6,7,.42)");
    ctx.fillStyle = crater;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEarth(ctx: TextureContext, size: number, random: () => number): void {
  ctx.fillStyle = "#0b3152";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#527a4d";
  for (let i = 0; i < 34; i += 1) {
    const x = random() * size;
    const y = random() * size;
    ctx.beginPath();
    ctx.ellipse(x, y, 12 + random() * 38, 5 + random() * 20, random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(230, 241, 240, .52)";
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 18; i += 1) {
    const y = random() * size;
    ctx.beginPath();
    ctx.moveTo(-20, y);
    ctx.bezierCurveTo(size * 0.25, y - 18, size * 0.7, y + 22, size + 20, y - 4);
    ctx.stroke();
  }
}

export function createPlanetTexture(planet: PlanetRecord): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建纹理画布。请检查浏览器 Canvas 支持。");
  const random = seeded(planet.id.split("").reduce((sum, letter) => sum + letter.charCodeAt(0), 0));

  fillBase(ctx, size, planet.base);
  if (planet.texture === "bands") drawBands(ctx, size, planet, random);
  if (planet.texture === "earth") drawEarth(ctx, size, random);
  if (planet.texture === "craters") drawCraters(ctx, size, random);
  if (planet.texture === "clouds") {
    drawBands(ctx, size, planet, random);
    drawNoise(ctx, size, planet, random);
  }
  if (planet.texture === "rust" || planet.texture === "ice") drawNoise(ctx, size, planet, random);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function createSunTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建太阳纹理画布。");
  const random = seeded(1977);
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, "#fff3ad");
  gradient.addColorStop(0.38, "#f6b73c");
  gradient.addColorStop(1, "#bd430f");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < 620; i += 1) {
    const radius = 2 + random() * 15;
    ctx.fillStyle = random() > 0.5 ? "rgba(255,245,165,.18)" : "rgba(255,100,24,.16)";
    ctx.beginPath();
    ctx.arc(random() * size, random() * size, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
