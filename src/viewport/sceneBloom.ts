import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export const BLOOM_STRENGTH_RANGE = [0, 2] as const;
export const DEFAULT_BLOOM_STRENGTH = 0.12;

export function normalizeBloomStrength(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(BLOOM_STRENGTH_RANGE[0], Math.min(BLOOM_STRENGTH_RANGE[1], value))
    : DEFAULT_BLOOM_STRENGTH;
}

/** Постобработка только итогового вида, не граф материала и не запечённые карты. */
export class SceneBloom {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly output: OutputPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    // HDR-яркость до тонмаппинга; внутренние буферы bloom уже в половинном разрешении.
    this.bloom = new UnrealBloomPass(renderer.getSize(new THREE.Vector2()), DEFAULT_BLOOM_STRENGTH, 0.35, 0.3);
    this.composer.addPass(this.bloom);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
  }

  setStrength(strength: number): void {
    this.bloom.strength = normalizeBloomStrength(strength);
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height);
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    // three r187 не освобождает high-pass material в UnrealBloomPass.dispose().
    this.bloom.materialHighPassFilter.dispose();
    this.bloom.dispose();
    this.output.dispose();
    this.composer.dispose();
  }
}
