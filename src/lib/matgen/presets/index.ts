import type { MaterialDoc } from "../types";
import { glassPresets } from "./glass";
import { manmadePresets } from "./manmade";
import { metalPresets } from "./metal";
import { organicPresets } from "./organic";
import { stonePresets } from "./stone";
import { woodPresets } from "./wood";

let cache: MaterialDoc[] | null = null;

/** Все встроенные материалы (генерируются лениво, это обычные JSON-объекты). */
export function getPresets(): MaterialDoc[] {
  if (!cache) {
    cache = [...woodPresets, ...stonePresets, ...metalPresets, ...glassPresets, ...organicPresets, ...manmadePresets].map((f) => f());
  }
  return cache;
}

export function getPreset(id: string): MaterialDoc | undefined {
  return getPresets().find((p) => p.id === id);
}

export function getCategories(): string[] {
  return Array.from(new Set(getPresets().map((p) => p.category)));
}
