import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { makeSparkSeeds, sampleSparks, normalizeSparkSettings, SparkParticles, SPARK_COUNT, MAX_SPARK_COUNT } from "../sparkParticles";

function frame(time: number) {
  const seeds = makeSparkSeeds();
  const positions = new Float32Array(seeds.length * 3);
  const colors = new Float32Array(seeds.length * 3);
  sampleSparks(seeds, time, positions, colors);
  return { positions, colors };
}

describe("процедурные искры сцены", () => {
  it("имеют фиксированный бюджет и детерминированный seed", () => {
    expect(makeSparkSeeds()).toHaveLength(SPARK_COUNT);
    expect(makeSparkSeeds(12, 42)).toEqual(makeSparkSeeds(12, 42));
    expect(makeSparkSeeds(12, 42)).not.toEqual(makeSparkSeeds(12, 43));
  });

  it("кадр зависит только от времени, а не частоты кадров", () => {
    const a = frame(1.25);
    expect(frame(1.25)).toEqual(a);
    expect(frame(2.25)).not.toEqual(a);
    expect(frame(0)).toEqual(frame(0));
  });

  it("даже при большом времени позиции и цвета остаются ограниченными", () => {
    for (const time of [0, 1, 100, 1e8]) {
      const { positions, colors } = frame(time);
      for (let i = 0; i < SPARK_COUNT; i++) {
        const [x, y, z] = positions.slice(i * 3, i * 3 + 3);
        expect(Math.hypot(x, z)).toBeLessThanOrEqual(1.341);
        expect(y).toBeGreaterThanOrEqual(-0.851);
        expect(y).toBeLessThanOrEqual(1.551);
      }
      expect([...colors].every((c) => Number.isFinite(c) && c >= 0 && c <= 1)).toBe(true);
    }
  });

  it("ограничивает некорректные сохранённые настройки и бюджет", () => {
    expect(normalizeSparkSettings({})).toEqual({ sparkCount: 120, sparkSize: 1, sparkSpeed: 1 });
    expect(normalizeSparkSettings({ sparkCount: 1e6, sparkSize: -1, sparkSpeed: 100 })).toEqual({ sparkCount: MAX_SPARK_COUNT, sparkSize: 0.5, sparkSpeed: 2.5 });
    expect(normalizeSparkSettings({ sparkCount: NaN, sparkSize: null, sparkSpeed: "2" })).toEqual({ sparkCount: 120, sparkSize: 1, sparkSpeed: 1 });
    const sizes = makeSparkSeeds(MAX_SPARK_COUNT).map((s) => s.size);
    expect(sizes.some((s) => s > 1.3)).toBe(true);
    expect(sizes.some((s) => s < 1)).toBe(true);
  });

  it("освобождает геометрию, материал и текстуру при удалении", () => {
    const gradient = { addColorStop: vi.fn() };
    const context = { createRadialGradient: () => gradient, fillStyle: "", fillRect: vi.fn() };
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
    try {
      const sparks = new SparkParticles();
      const scene = new THREE.Scene();
      scene.add(sparks.points);
      const material = sparks.points.material as THREE.PointsMaterial;
      expect(sparks.points.geometry.drawRange.count).toBe(SPARK_COUNT);
      sparks.configure(50, 1.5);
      expect(sparks.points.geometry.drawRange.count).toBe(50);
      expect(material.size).toBeCloseTo(0.15);
      sparks.configure(99999, NaN);
      expect(sparks.points.geometry.drawRange.count).toBe(MAX_SPARK_COUNT);
      expect(material.size).toBeCloseTo(0.1);
      const geometryDispose = vi.spyOn(sparks.points.geometry, "dispose");
      const materialDispose = vi.spyOn(material, "dispose");
      const textureDispose = vi.spyOn(material.map!, "dispose");
      sparks.dispose();
      expect(sparks.points.parent).toBeNull();
      expect(geometryDispose).toHaveBeenCalledOnce();
      expect(materialDispose).toHaveBeenCalledOnce();
      expect(textureDispose).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("плавно гасит частицу на границе её жизненного цикла", () => {
    const seed = [{ angle: 0, radius: 1.1, phase: 0, duration: 2, sway: 0, brightness: 1, size: 1 }];
    const positions = new Float32Array(3), colors = new Float32Array(3);
    sampleSparks(seed, 0, positions, colors);
    expect(colors[0]).toBe(0);
    sampleSparks(seed, 1, positions, colors);
    expect(colors[0]).toBe(1);
    sampleSparks(seed, 1.9999, positions, colors);
    expect(colors[0]).toBeLessThan(0.001);
    sampleSparks(seed, 2, positions, colors);
    expect(colors[0]).toBe(0);
  });
});
