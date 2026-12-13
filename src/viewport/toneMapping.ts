import * as THREE from "three";

/** Тонмаппинг — настройка вида, не часть материала. */
export const TONE_MAPPINGS = ["aces", "agx", "neutral", "none"] as const;
export type ToneMapping = (typeof TONE_MAPPINGS)[number];
export const DEFAULT_TONE_MAPPING: ToneMapping = "aces";

export function normalizeToneMapping(value: unknown): ToneMapping {
  return typeof value === "string" && (TONE_MAPPINGS as readonly string[]).includes(value)
    ? value as ToneMapping
    : DEFAULT_TONE_MAPPING;
}

export function threeToneMapping(value: ToneMapping): THREE.ToneMapping {
  switch (value) {
    case "aces": return THREE.ACESFilmicToneMapping;
    case "agx": return THREE.AgXToneMapping;
    case "neutral": return THREE.NeutralToneMapping;
    case "none": return THREE.NoToneMapping;
  }
}
