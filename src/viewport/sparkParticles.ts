import * as THREE from "three";

/** Фиксированный бюджет: частицы — только эффект предпросмотра, не часть материала. */
export const SPARK_COUNT = 120;
const TAU = Math.PI * 2;

type SparkSeed = { angle: number; radius: number; phase: number; duration: number; sway: number; brightness: number };

/** Стабильная последовательность: результат не зависит от FPS и предыдущих кадров. */
export function makeSparkSeeds(count = SPARK_COUNT, seed = 0x5a17): SparkSeed[] {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, () => ({
    angle: random() * TAU,
    radius: 1.05 + random() * 0.55,
    phase: random(),
    duration: 2.2 + random() * 2.3,
    sway: random() * TAU,
    brightness: 0.55 + random() * 0.45,
  }));
}

/** Записывает позиции и яркость в переиспользуемые буферы; t=0 детерминирован. */
export function sampleSparks(seeds: SparkSeed[], time: number, positions: Float32Array, colors: Float32Array): void {
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    const cycle = time / s.duration + s.phase;
    const age = cycle - Math.floor(cycle);
    const angle = s.angle + Math.sin(age * TAU + s.sway) * 0.13;
    const radius = s.radius + age * 0.12;
    const k = i * 3;
    positions[k] = Math.cos(angle) * radius;
    positions[k + 1] = -0.85 + age * 2.8;
    positions[k + 2] = Math.sin(angle) * radius;
    // Плавно появляется и исчезает при перезапуске жизненного цикла.
    const fade = Math.min(1, age * 7, (1 - age) * 5) * s.brightness;
    colors[k] = fade;
    colors[k + 1] = fade * 0.22;
    colors[k + 2] = fade * 0.025;
  }
}

/** Небольшой эмиттер сцены; CPU обновляет только два компактных буфера. */
export class SparkParticles {
  readonly points: THREE.Points;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.PointsMaterial;
  private readonly texture: THREE.CanvasTexture;
  private readonly seeds = makeSparkSeeds();
  private readonly positions = new Float32Array(SPARK_COUNT * 3);
  private readonly colors = new Float32Array(SPARK_COUNT * 3);

  constructor() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext("2d")!;
    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.22, "rgba(255,255,255,0.95)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 32);
    this.texture = new THREE.CanvasTexture(canvas);
    this.material = new THREE.PointsMaterial({
      size: 0.085, map: this.texture, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    });
    const position = new THREE.BufferAttribute(this.positions, 3);
    const color = new THREE.BufferAttribute(this.colors, 3);
    position.setUsage(THREE.DynamicDrawUsage);
    color.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", position);
    this.geometry.setAttribute("color", color);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.update(0);
  }

  update(time: number): void {
    sampleSparks(this.seeds, time, this.positions, this.colors);
    this.geometry.getAttribute("position").needsUpdate = true;
    this.geometry.getAttribute("color").needsUpdate = true;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
