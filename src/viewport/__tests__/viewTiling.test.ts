import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyMaterial, DEFAULT_PHYS, SCHEMA, type BakedMaps, type MaterialDoc } from "@/lib/matgen";
import { DEFAULT_VIEW_TILING, normalizeViewTiling, previewRepeat } from "../viewTiling";

describe("повтор текстуры вида", () => {
  it("нормализует старые, повреждённые и крайние настройки", () => {
    for (const value of [undefined, null, {}, "2", NaN, Infinity, -Infinity]) expect(normalizeViewTiling(value)).toBe(DEFAULT_VIEW_TILING);
    expect(normalizeViewTiling(-1)).toBe(0.25);
    expect(normalizeViewTiling(100)).toBe(4);
    expect(normalizeViewTiling(1.75)).toBe(1.75);
  });

  it("по умолчанию сохраняет повтор геометрии, масштабирует обе оси", () => {
    expect(previewRepeat([2, 1], DEFAULT_VIEW_TILING)).toEqual([2, 1]);
    expect(previewRepeat([3, 1], 2)).toEqual([6, 2]);
    expect(previewRepeat([8, 1], 0.25)).toEqual([2, 0.25]);
  });

  it("умножает тайлинг материала без его изменения для всех карт", () => {
    const t = () => new THREE.Texture();
    const maps: BakedMaps = { color: t(), orm: t(), transmission: t(), emissive: t(), normal: t(), height: t() };
    const doc: MaterialDoc = {
      schema: SCHEMA, id: "test", name: "test", category: "test",
      phys: { ...DEFAULT_PHYS, tiling: 2 }, nodes: [{ id: "out", type: "output", params: {}, inputs: {} }],
    };
    const material = new THREE.MeshPhysicalMaterial();
    applyMaterial(material, doc, maps, previewRepeat([3, 1], 1.5));
    for (const map of Object.values(maps)) expect(map.repeat.toArray()).toEqual([9, 3]);
    expect(doc.phys.tiling).toBe(2);
    expect(applyMaterial(material, doc, maps, previewRepeat([3, 1], 1))).toBe(false);
    for (const map of Object.values(maps)) expect(map.repeat.toArray()).toEqual([6, 2]);
    material.dispose(); Object.values(maps).forEach((map) => map.dispose());
  });
});
