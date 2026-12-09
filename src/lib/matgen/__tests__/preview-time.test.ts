import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { MaterialBaker } from "../baker";
import { getPreset } from "../presets";

describe("время предпросмотра ноды", () => {
  it("передаёт время для анимированной ветки и переиспользует RT и шейдер", () => {
    let target: THREE.WebGLRenderTarget | null = null;
    const original = new THREE.WebGLRenderTarget(8, 8);
    const shaderHandler = vi.fn();
    const renderer = {
      debug: { onShaderError: shaderHandler },
      getRenderTarget: () => target,
      setRenderTarget: (rt: THREE.WebGLRenderTarget | null) => { target = rt; },
      render: vi.fn(),
    };
    renderer.setRenderTarget(original);
    const baker = new MaterialBaker(renderer as unknown as THREE.WebGLRenderer);
    const preview = baker.previewNode.bind(baker);
    const internal = baker as unknown as { prevMat: THREE.RawShaderMaterial; previewAnimated: boolean };
    const lava = getPreset("fire_lava")!;
    try {
      const first = preview(lava, "plates", "edge", 2.5);
      expect(first).not.toBeNull();
      expect(internal.previewAnimated).toBe(true);
      expect(internal.prevMat.uniforms.uTime.value).toBe(2.5);
      const mat = internal.prevMat;
      const draws = renderer.render.mock.calls.length;
      baker.advancePreview(3);
      expect(renderer.render).toHaveBeenCalledTimes(draws + 1);
      expect(internal.prevMat).toBe(mat);
      expect(mat.uniforms.uTime.value).toBe(3);
      expect(preview(lava, "plates", "edge", 3)).toBe(first);
      expect(renderer.getRenderTarget()).toBe(original);
      expect(renderer.debug.onShaderError).toBe(shaderHandler);
      renderer.render.mockImplementationOnce(() => { throw new Error("render failed"); });
      expect(() => baker.advancePreview(3.5)).toThrow("render failed");
      expect(renderer.getRenderTarget()).toBe(original);
      expect(renderer.debug.onShaderError).toBe(shaderHandler);
      preview(lava, "warp", "uv", 4);
      expect(internal.previewAnimated).toBe(false);
      expect(internal.prevMat.uniforms.uTime).toBeUndefined();
      const staticDraws = renderer.render.mock.calls.length;
      baker.advancePreview(5);
      expect(renderer.render).toHaveBeenCalledTimes(staticDraws);
      expect(preview({ ...lava, nodes: lava.nodes.filter((n) => n.type !== "output") }, "plates", "edge", 6)).toBeNull();
      baker.advancePreview(7);
      expect(renderer.render).toHaveBeenCalledTimes(staticDraws);
    } finally { baker.dispose(); original.dispose(); }
  });
});
