// Загружается браузером через Vite: проверяет реальные PNG, а не только граф.
import * as THREE from "three";
import { getPreset, MaterialBaker } from "../../src/lib/matgen/index.ts";

export async function compareEmberExports(oldDoc) {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  const baker = new MaterialBaker(renderer);
  try {
    const oldFiles = await baker.exportMaps(oldDoc, 64);
    const current = getPreset("fire_embers");
    baker.bake(current, 3); // отдельный экспорт обязан запечь t=0 после живого кадра
    const newFiles = await baker.exportMaps(current, 64);
    if (baker.error) throw new Error(baker.error);
    if (oldFiles.length !== newFiles.length) throw new Error("разное количество карт");
    const differences = [];
    for (let i = 0; i < oldFiles.length; i++) {
      const a = oldFiles[i], b = newFiles[i];
      const x = new Uint8Array(await a.blob.arrayBuffer());
      const y = new Uint8Array(await b.blob.arrayBuffer());
      if (a.name !== b.name || x.length !== y.length || !x.every((value, index) => value === y[index])) differences.push(a.name);
    }
    return { count: oldFiles.length, differences };
  } finally {
    baker.dispose();
    renderer.dispose();
  }
}
