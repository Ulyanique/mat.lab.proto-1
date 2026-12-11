import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import type { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { DEFAULT_BLOOM_STRENGTH, normalizeBloomStrength, SceneBloom } from "../sceneBloom";

describe("ореол сцены", () => {
  it("ограничивает сохранённую силу и подставляет безопасный default", () => {
    expect(normalizeBloomStrength(undefined)).toBe(DEFAULT_BLOOM_STRENGTH);
    expect(normalizeBloomStrength(null)).toBe(DEFAULT_BLOOM_STRENGTH);
    expect(normalizeBloomStrength(NaN)).toBe(DEFAULT_BLOOM_STRENGTH);
    expect(normalizeBloomStrength(-1)).toBe(0);
    expect(normalizeBloomStrength(5)).toBe(2);
    expect(normalizeBloomStrength(0.75)).toBe(0.75);
  });

  it("передаёт размер и силу, освобождает все GPU-ресурсы", () => {
    const renderer = {
      getPixelRatio: () => 1,
      getSize: (target: THREE.Vector2) => target.set(320, 200),
    } as unknown as THREE.WebGLRenderer;
    const effect = new SceneBloom(renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
    const { composer, bloom, output } = effect as unknown as { composer: EffectComposer; bloom: UnrealBloomPass; output: OutputPass };
    effect.setStrength(1.25);
    expect(bloom.strength).toBe(1.25);
    effect.setStrength(100);
    expect(bloom.strength).toBe(2);
    effect.setSize(400, 250);
    expect(composer.renderTarget1.width).toBe(400);
    expect(composer.renderTarget1.height).toBe(250);
    const highPassDispose = vi.spyOn(bloom.materialHighPassFilter, "dispose");
    const bloomDispose = vi.spyOn(bloom, "dispose");
    const outputDispose = vi.spyOn(output, "dispose");
    const composerDispose = vi.spyOn(composer, "dispose");
    effect.dispose();
    expect(highPassDispose).toHaveBeenCalledOnce();
    expect(bloomDispose).toHaveBeenCalledOnce();
    expect(outputDispose).toHaveBeenCalledOnce();
    expect(composerDispose).toHaveBeenCalledOnce();
  });
});
