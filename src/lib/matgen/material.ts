import * as THREE from "three";
import { hexToLinear } from "./compiler";
import type { BakedMaps } from "./baker";
import type { MaterialDoc } from "./types";

/**
 * Применить запечённые карты и физические параметры к MeshPhysicalMaterial.
 * Возвращает true, если потребовалась перекомпиляция программы three.
 */
export function applyMaterial(mat: THREE.MeshPhysicalMaterial, doc: MaterialDoc, maps: BakedMaps, repeat: [number, number] = [1, 1]) {
  const p = doc.phys;
  const rx = repeat[0] * p.tiling;
  const ry = repeat[1] * p.tiling;
  for (const t of Object.values(maps)) {
    t.repeat.set(rx, ry);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  const sig = [
    maps.color.uuid, maps.normal.uuid, p.transmission > 0, p.clearcoat > 0, p.sheen > 0, p.iridescence > 0, p.anisotropy > 0,
    p.dispersion > 0, p.displacement > 0, p.attenuationDistance > 0,
  ].join("|");
  const changed = (mat.userData.sig as string | undefined) !== sig;
  mat.userData.sig = sig;

  mat.map = maps.color;
  mat.roughnessMap = maps.orm;
  mat.metalnessMap = maps.orm;
  mat.aoMap = maps.orm;
  mat.normalMap = maps.normal;
  mat.normalScale.set(1, 1);
  mat.roughness = 1;
  mat.metalness = 1;
  mat.aoMapIntensity = 1;
  mat.emissive.setRGB(1, 1, 1);
  mat.emissiveMap = maps.emissive;
  mat.emissiveIntensity = p.emissiveIntensity;
  mat.ior = p.ior;
  mat.specularIntensity = p.specular;
  mat.clearcoat = p.clearcoat;
  mat.clearcoatRoughness = p.clearcoatRoughness;
  mat.sheen = p.sheen;
  mat.sheenRoughness = p.sheenRoughness;
  const sc = hexToLinear(p.sheenColor);
  mat.sheenColor.setRGB(sc[0], sc[1], sc[2]);
  mat.iridescence = p.iridescence;
  mat.iridescenceIOR = p.iridescenceIOR;
  mat.iridescenceThicknessMinimum = 100;
  mat.iridescenceThicknessMaximum = p.iridescenceThicknessMax;
  mat.anisotropy = p.anisotropy;
  mat.anisotropyRotation = p.anisotropyRotation;
  mat.dispersion = p.dispersion;
  mat.transmission = p.transmission;
  mat.transmissionMap = p.transmission > 0 ? maps.transmission : null;
  mat.thickness = p.thickness;
  mat.thicknessMap = p.transmission > 0 ? maps.transmission : null;
  const ac = hexToLinear(p.attenuationColor);
  mat.attenuationColor.setRGB(ac[0], ac[1], ac[2]);
  mat.attenuationDistance = p.attenuationDistance > 0 ? p.attenuationDistance : Infinity;
  mat.displacementMap = p.displacement > 0 ? maps.height : null;
  mat.displacementScale = p.displacement;
  mat.displacementBias = -p.displacement * 0.5;
  if (changed) mat.needsUpdate = true;
  return changed;
}

export function createMaterial(doc: MaterialDoc, maps: BakedMaps, repeat?: [number, number]) {
  const m = new THREE.MeshPhysicalMaterial();
  applyMaterial(m, doc, maps, repeat);
  return m;
}
