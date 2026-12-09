import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MaterialBaker } from "../baker";
import { getPreset } from "../presets";

function fakeRenderer() {
  let target: THREE.WebGLRenderTarget | null = null;
  const marker = new THREE.WebGLRenderTarget(8, 8);
  const handler = vi.fn();
  const renderer = {
    capabilities: { getMaxAnisotropy: () => 1 },
    debug: { onShaderError: handler },
    shadowMap: { autoUpdate: true },
    autoClear: false,
    getRenderTarget: () => target,
    setRenderTarget: (rt: THREE.WebGLRenderTarget | null) => { target = rt; },
    render: vi.fn(),
    readRenderTargetPixelsAsync: vi.fn(async () => {}),
  };
  renderer.setRenderTarget(marker);
  const ctx = {
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: vi.fn(),
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob: (cb: (blob: Blob | null) => void) => cb(new Blob(["png"])) };
  vi.stubGlobal("document", { createElement: () => canvas });
  return { renderer, marker, handler, canvas, baker: new MaterialBaker(renderer as unknown as THREE.WebGLRenderer) };
}

afterEach(() => vi.unstubAllGlobals());

describe("изолированный экспорт карт", () => {
  it("не меняет live RT, разрешение и состояние renderer во время ожидания", async () => {
    const { baker, renderer, marker, handler } = fakeRenderer();
    const doc = getPreset("fire_lava")!;
    baker.setResolution(8);
    baker.bake(doc, 0.3);
    const maps = baker.maps, revision = baker.revision;
    let resume!: () => void;
    const wait = new Promise<void>((resolve) => { resume = resolve; });
    renderer.readRenderTargetPixelsAsync.mockImplementationOnce(() => wait);
    const progress = vi.fn();
    const exportPromise = baker.exportMaps(doc, 4, progress);
    expect(renderer.getRenderTarget()).toBe(marker);
    expect(renderer.debug.onShaderError).toBe(handler);
    expect(baker.maps).toBe(maps);
    expect(baker.revision).toBe(revision);
    expect(baker.resolution).toBe(8);
    baker.setResolution(16);
    baker.bake(doc, 1);
    const updated = baker.maps;
    resume();
    const files = await exportPromise;
    expect(files.map((f) => f.name)).toEqual(["basecolor.png", "normal.png", "roughness.png", "metallic.png", "ao.png", "height.png", "emission.png", "transmission.png", "orm.png"]);
    expect(progress.mock.calls.map(([value]) => value)).toEqual(files.map((f, i) => ({ completed: i + 1, total: 9, name: f.name })));
    expect(baker.maps).toBe(updated);
    expect(baker.resolution).toBe(16);
    expect(renderer.getRenderTarget()).toBe(marker);
    expect(renderer.debug.onShaderError).toBe(handler);
    baker.dispose(); marker.dispose();
  });

  it("восстанавливает target и освобождает ресурсы при ошибке readback", async () => {
    const { baker, renderer, marker, handler } = fakeRenderer();
    const rtDispose = vi.spyOn(THREE.WebGLRenderTarget.prototype, "dispose");
    const geometryDispose = vi.spyOn(THREE.BufferGeometry.prototype, "dispose");
    renderer.readRenderTargetPixelsAsync.mockRejectedValueOnce(new Error("read failure"));
    try {
      await expect(baker.exportMaps(getPreset("fire_lava")!, 4)).rejects.toThrow("read failure");
      expect(renderer.getRenderTarget()).toBe(marker);
      expect(renderer.debug.onShaderError).toBe(handler);
      expect(rtDispose.mock.calls.length).toBeGreaterThanOrEqual(3);
      expect(geometryDispose).toHaveBeenCalled();
      expect(await baker.exportMaps(getPreset("fire_lava")!, 4)).toHaveLength(9);
    } finally {
      rtDispose.mockRestore(); geometryDispose.mockRestore(); baker.dispose(); marker.dispose();
    }
  });

  it("не сообщает о готовности неуспешных карт и освобождает ресурсы при ошибке колбэка", async () => {
    const { baker, renderer, marker } = fakeRenderer();
    const geometryDispose = vi.spyOn(THREE.BufferGeometry.prototype, "dispose");
    const progress = vi.fn(() => { throw new Error("callback failure"); });
    try {
      await expect(baker.exportMaps(getPreset("fire_lava")!, 4, progress)).rejects.toThrow("callback failure");
      expect(progress).toHaveBeenCalledOnce();
      expect(progress).toHaveBeenCalledWith({ completed: 1, total: 9, name: "basecolor.png" });
      expect(renderer.getRenderTarget()).toBe(marker);
      expect(geometryDispose).toHaveBeenCalled();
    } finally { geometryDispose.mockRestore(); baker.dispose(); marker.dispose(); }
  });

  it("восстанавливает renderer и освобождает ресурсы при ошибке запекания", async () => {
    const { baker, renderer, marker, handler } = fakeRenderer();
    const geometryDispose = vi.spyOn(THREE.BufferGeometry.prototype, "dispose");
    renderer.render.mockImplementationOnce(() => { throw new Error("draw failure"); });
    try {
      await expect(baker.exportMaps(getPreset("fire_lava")!, 4)).rejects.toThrow("draw failure");
      expect(renderer.getRenderTarget()).toBe(marker);
      expect(renderer.debug.onShaderError).toBe(handler);
      expect(renderer.autoClear).toBe(false);
      expect(renderer.shadowMap.autoUpdate).toBe(true);
      expect(geometryDispose).toHaveBeenCalled();
    } finally { geometryDispose.mockRestore(); baker.dispose(); marker.dispose(); }
  });

  it("сообщает об ошибке кодирования PNG и возвращает renderer", async () => {
    const { baker, renderer, marker, canvas } = fakeRenderer();
    canvas.toBlob = (cb) => cb(null);
    const progress = vi.fn();
    await expect(baker.exportMaps(getPreset("fire_lava")!, 4, progress)).rejects.toThrow("Не удалось закодировать basecolor.png");
    expect(progress).not.toHaveBeenCalled();
    expect(renderer.getRenderTarget()).toBe(marker);
    baker.dispose(); marker.dispose();
  });
});
