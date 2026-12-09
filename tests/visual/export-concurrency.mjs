// Реальный WebGL: экспортные RT изолированы даже при смене кадров/разрешения.
import * as THREE from "three";
import { MaterialBaker, getPreset } from "../../src/lib/matgen/index.ts";

async function compare(a, b) {
  if (a.length !== b.length) return ["количество карт"];
  const differences = [];
  for (let i = 0; i < a.length; i++) {
    const x = new Uint8Array(await a[i].blob.arrayBuffer());
    const y = new Uint8Array(await b[i].blob.arrayBuffer());
    if (a[i].name !== b[i].name || x.length !== y.length || !x.every((v, j) => v === y[j])) differences.push(a[i].name);
  }
  return differences;
}

export async function testConcurrentExport() {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  const baker = new MaterialBaker(renderer);
  const marker = new THREE.WebGLRenderTarget(64, 64);
  const doc = getPreset("fire_lava");
  const read = renderer.readRenderTargetPixelsAsync.bind(renderer);
  const originalHandler = () => {};
  renderer.debug.onShaderError = originalHandler;
  let interval;
  try {
    baker.setResolution(128);
    baker.bake(doc, 0.25);
    const preview = baker.previewNode(doc, "time", "t", 0.25);
    if (!preview || !baker.previewAnimated) throw new Error("анимированное превью не подготовлено");
    const initialMaps = baker.maps;
    const initialRevision = baker.revision;
    renderer.setRenderTarget(marker);
    const baseline = await baker.exportMaps(doc, 64);
    if (baseline.length !== 9) throw new Error("ожидалось 9 карт");
    if (baker.resolution !== 128 || baker.maps !== initialMaps || baker.revision !== initialRevision) throw new Error("экспорт изменил живые RT");
    if (renderer.getRenderTarget() !== marker || renderer.debug.onShaderError !== originalHandler) throw new Error("экспорт изменил состояние renderer");

    // Гарантируем наличие интервала ожидания GPU, чтобы кадры и второй экспорт
    // пересеклись с первым, а не завершились до него по случайности.
    let reads = 0;
    renderer.readRenderTargetPixelsAsync = async (...args) => {
      const result = await read(...args);
      reads++;
      await new Promise((resolve) => setTimeout(resolve, 15));
      return result;
    };
    let frames = 0;
    interval = setInterval(() => {
      frames++;
      if (frames === 2) baker.setResolution(64);
      baker.bake(doc, frames * 0.17);
      baker.advancePreview(frames * 0.17);
    }, 8);
    const progressA = [], progressB = [];
    const a = baker.exportMaps(doc, 64, (p) => progressA.push(p));
    const b = baker.exportMaps(doc, 64, (p) => progressB.push(p));
    if (renderer.getRenderTarget() !== marker) throw new Error("target не возвращён до ожидания readback");
    const [first, second] = await Promise.all([a, b]);
    clearInterval(interval); interval = undefined;
    if (frames < 2 || reads !== 18 || baker.resolution !== 64) throw new Error(`нет пересечения с живыми кадрами: ${frames}, ${reads}`);
    for (const progress of [progressA, progressB]) {
      if (progress.length !== 9 || progress.some((p, i) => p.completed !== i + 1 || p.total !== 9 || p.name !== baseline[i].name)) throw new Error("некорректный прогресс параллельного экспорта");
    }
    const differences = [...await compare(baseline, first), ...await compare(baseline, second)];
    if (differences.length) throw new Error(`экспорт изменился при живых кадрах: ${differences.join(", ")}`);
    if (renderer.getRenderTarget() !== marker || renderer.debug.onShaderError !== originalHandler) throw new Error("после параллельного экспорта renderer не восстановлен");

    // Невозможность прочитать или кодировать карту не должна оставить target
    // и временные GPU-ресурсы и не должна мешать следующему экспорту.
    let disposedTargets = 0, disposedGeometry = 0;
    const rtDispose = THREE.WebGLRenderTarget.prototype.dispose;
    const geometryDispose = THREE.BufferGeometry.prototype.dispose;
    THREE.WebGLRenderTarget.prototype.dispose = function () { disposedTargets++; return rtDispose.call(this); };
    THREE.BufferGeometry.prototype.dispose = function () { disposedGeometry++; return geometryDispose.call(this); };
    try {
      renderer.readRenderTargetPixelsAsync = async () => { throw new Error("injected readback failure"); };
      let error;
      try { await baker.exportMaps(doc, 64); } catch (e) { error = e; }
      if (!String(error).includes("injected readback failure")) throw new Error("ошибка readback не передана");
      if (disposedTargets < 3 || disposedGeometry < 1) throw new Error("GPU-ресурсы не освобождены после ошибки readback");
      if (renderer.getRenderTarget() !== marker) throw new Error("target не восстановлен после ошибки readback");
      renderer.readRenderTargetPixelsAsync = read;
      const originalToBlob = HTMLCanvasElement.prototype.toBlob;
      try {
        HTMLCanvasElement.prototype.toBlob = function (callback) { callback(null); };
        error = undefined;
        try { await baker.exportMaps(doc, 64); } catch (e) { error = e; }
        if (!String(error).includes("Не удалось закодировать")) throw new Error("ошибка PNG не передана");
      } finally { HTMLCanvasElement.prototype.toBlob = originalToBlob; }
      if (renderer.getRenderTarget() !== marker || renderer.debug.onShaderError !== originalHandler) throw new Error("состояние renderer после ошибки PNG");
    } finally {
      THREE.WebGLRenderTarget.prototype.dispose = rtDispose;
      THREE.BufferGeometry.prototype.dispose = geometryDispose;
      renderer.readRenderTargetPixelsAsync = read;
    }
    const recovery = await baker.exportMaps(doc, 64);
    const afterFailure = await compare(baseline, recovery);
    if (afterFailure.length) throw new Error(`экспорт после ошибки отличается: ${afterFailure.join(", ")}`);
    return { frames, maps: baseline.length, disposedTargets, disposedGeometry };
  } finally {
    clearInterval(interval);
    renderer.setRenderTarget(null);
    marker.dispose();
    baker.dispose();
    renderer.dispose();
  }
}
