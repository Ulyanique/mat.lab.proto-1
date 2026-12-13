import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyMaterial, createMaterial } from "../material";
import { DEFAULT_PHYS, SCHEMA, type BakedMaps, type MaterialDoc } from "..";

function fakeMaps(): BakedMaps {
  const t = () => new THREE.Texture();
  return { color: t(), orm: t(), transmission: t(), emissive: t(), normal: t(), height: t() };
}

function doc(phys: Partial<MaterialDoc["phys"]> = {}): MaterialDoc {
  return {
    schema: SCHEMA,
    id: "t",
    name: "T",
    category: "Тест",
    phys: { ...DEFAULT_PHYS, ...phys },
    nodes: [{ id: "out", type: "output", params: {}, inputs: {} }],
  };
}

describe("applyMaterial", () => {
  it("применяет карты и базовые каналы", () => {
    const m = new THREE.MeshPhysicalMaterial();
    const maps = fakeMaps();
    applyMaterial(m, doc(), maps, [2, 1]);
    expect(m.map).toBe(maps.color);
    expect(m.roughnessMap).toBe(maps.orm);
    expect(m.metalnessMap).toBe(maps.orm);
    expect(m.normalMap).toBe(maps.normal);
    expect(m.emissiveMap).toBe(maps.emissive);
    expect(m.roughness).toBe(1);
    expect(m.metalness).toBe(1);
  });

  it("tiling умножается на repeat геометрии", () => {
    const m = new THREE.MeshPhysicalMaterial();
    const maps = fakeMaps();
    applyMaterial(m, doc({ tiling: 2 }), maps, [3, 1]);
    expect(m.map!.repeat.x).toBe(6);
    expect(m.map!.repeat.y).toBe(2);
    expect(m.map!.wrapS).toBe(THREE.RepeatWrapping);
  });

  it("needsUpdate только при смене «сигнатуры» (структура физики)", () => {
    const m = new THREE.MeshPhysicalMaterial();
    const maps = fakeMaps();
    applyMaterial(m, doc(), maps);
    expect(m.userData.sig).toBeDefined();
    // то же «дерево» физики (ior не входит в сигнатуру) — пересборки программы не требуется
    const changed1 = applyMaterial(m, doc({ ior: 1.9 }), maps);
    expect(changed1).toBe(false);
    // включили transmission — структура изменилась
    const changed2 = applyMaterial(m, doc({ transmission: 1 }), maps);
    expect(changed2).toBe(true);
  });

  it("transmission: карта ставится только при transmission > 0", () => {
    const m = new THREE.MeshPhysicalMaterial();
    const maps = fakeMaps();
    applyMaterial(m, doc({ transmission: 0 }), maps);
    expect(m.transmissionMap).toBeNull();
    applyMaterial(m, doc({ transmission: 0.5, thickness: 2 }), maps);
    expect(m.transmissionMap).toBe(maps.transmission);
    expect(m.thicknessMap).toBe(maps.transmission);
    expect(m.transmission).toBe(0.5);
  });

  it("цвета физики конвертируются из hex в линейное пространство", () => {
    const m = new THREE.MeshPhysicalMaterial();
    applyMaterial(m, doc({ sheenColor: "#ffffff", attenuationColor: "#ff0000" }), fakeMaps());
    expect(m.sheenColor.r).toBeCloseTo(1, 3);
    expect(m.attenuationColor.r).toBeCloseTo(1, 3);
    expect(m.attenuationColor.g).toBeCloseTo(0, 3);
  });

  it("attenuationDistance 0 = бесконечность", () => {
    const m = new THREE.MeshPhysicalMaterial();
    applyMaterial(m, doc({ attenuationDistance: 0 }), fakeMaps());
    expect(m.attenuationDistance).toBe(Infinity);
    applyMaterial(m, doc({ attenuationDistance: 3 }), fakeMaps());
    expect(m.attenuationDistance).toBe(3);
  });

  it("displacement включается только при > 0", () => {
    const m = new THREE.MeshPhysicalMaterial();
    const maps = fakeMaps();
    applyMaterial(m, doc({ displacement: 0 }), fakeMaps());
    expect(m.displacementMap).toBeNull();
    applyMaterial(m, doc({ displacement: 0.1 }), maps);
    expect(m.displacementMap).toBe(maps.height);
    expect(m.displacementScale).toBe(0.1);
    expect(m.displacementBias).toBeCloseTo(-0.05, 6);
  });
});

describe("createMaterial", () => {
  it("возвращает настроенный MeshPhysicalMaterial", () => {
    const m = createMaterial(doc({ ior: 1.7 }), fakeMaps(), [1, 1]);
    expect(m).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(m.ior).toBe(1.7);
  });
});
