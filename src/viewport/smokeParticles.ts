import * as THREE from "three";
import { makeRng } from "@/lib/matgen/vary";

/** Дым — ограниченный эффект сцены из мягких частиц, не физическая симуляция объёма. */
export const SMOKE_COUNT = 48;
export const SMOKE_DENSITY_RANGE = [0, 1] as const;
export const SMOKE_SPEED_RANGE = [0, 2] as const;
export const DEFAULT_SMOKE_DENSITY = 0.65;
export const DEFAULT_SMOKE_SPEED = 0.7;
const TAU = Math.PI * 2;

function bound(value: unknown, fallback: number, [min, max]: readonly [number, number]): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function normalizeSmokeSettings(settings: { smokeDensity?: unknown; smokeSpeed?: unknown }) {
  return {
    smokeDensity: bound(settings.smokeDensity, DEFAULT_SMOKE_DENSITY, SMOKE_DENSITY_RANGE),
    smokeSpeed: bound(settings.smokeSpeed, DEFAULT_SMOKE_SPEED, SMOKE_SPEED_RANGE),
  };
}

type SmokeSeed = { angle: number; radius: number; phase: number; duration: number; sway: number; size: number; opacity: number };

export function makeSmokeSeeds(count = SMOKE_COUNT, seed = 0x51a9): SmokeSeed[] {
  const rng = makeRng(seed);
  return Array.from({ length: count }, () => ({
    angle: rng.next() * TAU,
    radius: 0.35 + rng.next() * 0.55,
    phase: rng.next(),
    duration: 4 + rng.next() * 3,
    sway: rng.next() * TAU,
    size: 0.75 + rng.next() * 0.5,
    opacity: 0.6 + rng.next() * 0.4,
  }));
}

/** Аналитическое движение не зависит от FPS; буферы переиспользуются между кадрами. */
export function sampleSmoke(seeds: SmokeSeed[], time: number, density: number, positions: Float32Array, colors: Float32Array, sizes: Float32Array, rotations: Float32Array): void {
  const amount = bound(density, DEFAULT_SMOKE_DENSITY, SMOKE_DENSITY_RANGE);
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    const cycle = time / s.duration + s.phase;
    const age = cycle - Math.floor(cycle);
    const angle = s.angle + Math.sin(s.sway + age * TAU) * 0.25;
    const radius = s.radius + age * 0.18;
    const p = i * 3, c = i * 4;
    positions[p] = Math.cos(angle) * radius + Math.sin(s.sway + age * 3) * 0.12 * age;
    positions[p + 1] = 0.64 + age * 0.95;
    positions[p + 2] = Math.sin(angle) * radius;
    const fade = Math.min(1, age * 5, (1 - age) * 3);
    colors[c] = colors[c + 1] = colors[c + 2] = 1;
    colors[c + 3] = fade * s.opacity * amount * 0.26;
    sizes[i] = s.size * (0.55 + age * 0.75);
    rotations[i] = s.sway + age * 0.8;
  }
}

/** Мягкий шумовой спрайт с прозрачными краями, детерминированный без внешних текстур. */
export function makeSmokeTextureData(size = 96): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4);
  const hash = (x: number, y: number) => {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const noise = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy) * (1 - fx) + hash(ix + 1, iy) * fx;
    const b = hash(ix, iy + 1) * (1 - fx) + hash(ix + 1, iy + 1) * fx;
    return a * (1 - fy) + b * fy;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size * 2 - 1, v = (y + 0.5) / size * 2 - 1;
    const falloff = Math.pow(Math.max(0, 1 - u * u - v * v), 1.4);
    const texture = 0.65 * noise(u * 1.8 + 7, v * 1.8 + 9) + 0.35 * noise(u * 3.5 + 18, v * 3.5 + 15);
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = Math.round(255 * falloff * Math.min(1, Math.max(0, (texture - 0.12) * 1.5)));
  }
  return data;
}

export class SmokeParticles {
  readonly points: THREE.Points;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.PointsMaterial;
  private readonly texture: THREE.DataTexture;
  private readonly seeds = makeSmokeSeeds();
  private readonly positions = new Float32Array(SMOKE_COUNT * 3);
  private readonly colors = new Float32Array(SMOKE_COUNT * 4);
  private readonly sizes = new Float32Array(SMOKE_COUNT);
  private readonly rotations = new Float32Array(SMOKE_COUNT);

  constructor() {
    const size = 96;
    this.texture = new THREE.DataTexture(makeSmokeTextureData(size), size, size, THREE.RGBAFormat);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
    this.material = new THREE.PointsMaterial({
      size: 1.25, map: this.texture, color: "#c6c7c6", vertexColors: true, transparent: true,
      depthWrite: false, sizeAttenuation: true, blending: THREE.NormalBlending,
    });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("uniform float size;", "attribute float smokeSize;\nattribute float smokeRotation;\nvarying float vSmokeRotation;\nuniform float size;")
        .replace("gl_PointSize = size;", "vSmokeRotation = smokeRotation;\ngl_PointSize = size * smokeSize;");
      // Индивидуально вращаем спрайты, чтобы один и тот же шум не выглядел штампом.
      shader.fragmentShader = shader.fragmentShader
        .replace("uniform vec3 diffuse;", "varying float vSmokeRotation;\nuniform vec3 diffuse;")
        .replace("#include <map_particle_fragment>", `
          #ifdef USE_MAP
            vec2 p = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) - 0.5;
            float c = cos(vSmokeRotation), s = sin(vSmokeRotation);
            vec2 uv = mat2(c, -s, s, c) * p + 0.5;
            diffuseColor *= texture2D(map, uv);
          #endif
        `);
    };
    const position = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    const color = new THREE.BufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage);
    const sizes = new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage);
    const rotations = new THREE.BufferAttribute(this.rotations, 1).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", position);
    this.geometry.setAttribute("color", color);
    this.geometry.setAttribute("smokeSize", sizes);
    this.geometry.setAttribute("smokeRotation", rotations);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.update(0, DEFAULT_SMOKE_DENSITY);
  }

  update(time: number, density: number): void {
    sampleSmoke(this.seeds, time, density, this.positions, this.colors, this.sizes, this.rotations);
    this.geometry.getAttribute("position").needsUpdate = true;
    this.geometry.getAttribute("color").needsUpdate = true;
    this.geometry.getAttribute("smokeSize").needsUpdate = true;
    this.geometry.getAttribute("smokeRotation").needsUpdate = true;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
