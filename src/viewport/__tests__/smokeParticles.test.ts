import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SMOKE_DENSITY, DEFAULT_SMOKE_SPEED, makeSmokeSeeds, makeSmokeTextureData,
  normalizeSmokeSettings, sampleSmoke, SmokeParticles, SMOKE_COUNT,
} from "../smokeParticles";

function frame(time: number, density = DEFAULT_SMOKE_DENSITY) {
  const seeds = makeSmokeSeeds();
  const positions = new Float32Array(seeds.length * 3);
  const colors = new Float32Array(seeds.length * 4);
  const sizes = new Float32Array(seeds.length);
  const rotations = new Float32Array(seeds.length);
  sampleSmoke(seeds, time, density, positions, colors, sizes, rotations);
  return { positions, colors, sizes, rotations };
}

describe("дым сцены", () => {
  it("фиксирован, детерминирован и ограничен", () => {
    expect(makeSmokeSeeds()).toHaveLength(SMOKE_COUNT);
    expect(makeSmokeSeeds(8, 1)).toEqual(makeSmokeSeeds(8, 1));
    expect(makeSmokeSeeds(8, 1)).not.toEqual(makeSmokeSeeds(8, 2));
    expect(frame(1)).toEqual(frame(1));
    expect(frame(1)).not.toEqual(frame(2));
    for (const time of [0, 100, 1e8]) {
      const { positions, colors, sizes } = frame(time, 1);
      expect([...positions].every(Number.isFinite)).toBe(true);
      for (let i = 0; i < SMOKE_COUNT; i++) {
        expect(positions[i * 3 + 1]).toBeGreaterThanOrEqual(0.639);
        expect(positions[i * 3 + 1]).toBeLessThanOrEqual(1.591);
        expect(colors[i * 4 + 3]).toBeGreaterThanOrEqual(0);
        expect(colors[i * 4 + 3]).toBeLessThanOrEqual(0.26);
      }
      expect([...sizes].every((s) => Number.isFinite(s) && s > 0)).toBe(true);
    }
  });

  it("плотность ноль скрывает все частицы без изменения их позиций", () => {
    const hidden = frame(1.5, 0), shown = frame(1.5, 1);
    expect(hidden.positions).toEqual(shown.positions);
    expect(hidden.sizes).toEqual(shown.sizes);
    for (let i = 0; i < SMOKE_COUNT; i++) expect(hidden.colors[i * 4 + 3]).toBe(0);
    expect([...shown.colors].some((v, i) => i % 4 === 3 && v > 0)).toBe(true);
  });

  it("плавно гасит частицы на границе жизненного цикла", () => {
    const seeds = [{ angle: 0, radius: 0.2, phase: 0, duration: 2, sway: 0, size: 1, opacity: 1 }];
    const positions = new Float32Array(3), colors = new Float32Array(4), sizes = new Float32Array(1), rotations = new Float32Array(1);
    sampleSmoke(seeds, 0, 1, positions, colors, sizes, rotations);
    expect(colors[3]).toBe(0);
    sampleSmoke(seeds, 1, 1, positions, colors, sizes, rotations);
    expect(colors[3]).toBeCloseTo(0.26);
    sampleSmoke(seeds, 1.9999, 1, positions, colors, sizes, rotations);
    expect(colors[3]).toBeLessThan(0.001);
    sampleSmoke(seeds, 2, 1, positions, colors, sizes, rotations);
    expect(colors[3]).toBe(0);
  });

  it("создаёт шумовую текстуру с прозрачными краями", () => {
    const size = 32, pixels = makeSmokeTextureData(size);
    expect(pixels).toEqual(makeSmokeTextureData(size));
    expect(pixels.length).toBe(size * size * 4);
    expect(pixels[3]).toBe(0);
    expect(pixels[(16 * size + 16) * 4 + 3]).toBeGreaterThan(0);
    expect(new Set(Array.from(pixels).filter((_, i) => i % 4 === 3)).size).toBeGreaterThan(20);
  });

  it("нормализует старые и некорректные настройки", () => {
    expect(normalizeSmokeSettings({})).toEqual({ smokeDensity: DEFAULT_SMOKE_DENSITY, smokeSpeed: DEFAULT_SMOKE_SPEED });
    expect(normalizeSmokeSettings({ smokeDensity: 4, smokeSpeed: -5 })).toEqual({ smokeDensity: 1, smokeSpeed: 0 });
    expect(normalizeSmokeSettings({ smokeDensity: null, smokeSpeed: NaN })).toEqual({ smokeDensity: DEFAULT_SMOKE_DENSITY, smokeSpeed: DEFAULT_SMOKE_SPEED });
  });

  it("освобождает ресурсы и удаляет частицы из сцены", () => {
    const smoke = new SmokeParticles();
    const scene = new THREE.Scene(); scene.add(smoke.points);
    const material = smoke.points.material as THREE.PointsMaterial;
    const geometryDispose = vi.spyOn(smoke.points.geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    const textureDispose = vi.spyOn(material.map!, "dispose");
    smoke.dispose();
    expect(smoke.points.parent).toBeNull();
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
    expect(textureDispose).toHaveBeenCalledOnce();
  });
});
