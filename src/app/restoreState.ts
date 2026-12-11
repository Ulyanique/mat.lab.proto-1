import { normalizeDocWithReport, type MaterialDoc } from "@/lib/matgen";
import type { ViewSettings } from "@/viewport/Viewport";
import { normalizeSparkSettings } from "@/viewport/sparkParticles";
import { normalizeSmokeSettings } from "@/viewport/smokeParticles";
import { normalizeBloomStrength } from "@/viewport/sceneBloom";
import { normalizeToneMapping } from "@/viewport/toneMapping";
import { normalizeViewTiling } from "@/viewport/viewTiling";

function choice<T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback;
}
function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}
function bounded(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** Значения localStorage — недоверенные данные, даже при совпадении версии ключа. */
export function restoreViewSettings(raw: unknown, defaults: ViewSettings): ViewSettings {
  const value: Record<string, unknown> = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const settings = { ...defaults, ...value };
  return {
    shape: choice(value.shape, ["sphere", "cube", "cylinder", "torus", "knot", "plane"], defaults.shape),
    env: choice(value.env, ["studio", "softbox", "daylight", "sunset", "overcast"], defaults.env),
    // 256 сохранён для старых настроек и портативных WebGL-тестов.
    resolution: choice(value.resolution, [256, 512, 1024, 2048], defaults.resolution),
    stage: choice(value.stage, ["none", "floor", "checker"], defaults.stage),
    backdrop: choice(value.backdrop, ["dark", "gray", "env"], defaults.backdrop),
    autoRotate: flag(value.autoRotate, defaults.autoRotate),
    playing: flag(value.playing, defaults.playing),
    sceneSparks: flag(value.sceneSparks, defaults.sceneSparks),
    sceneSmoke: flag(value.sceneSmoke, defaults.sceneSmoke),
    sceneBloom: flag(value.sceneBloom, defaults.sceneBloom),
    exposure: bounded(value.exposure, defaults.exposure, 0.2, 4),
    envIntensity: bounded(value.envIntensity, defaults.envIntensity, 0, 4),
    ...normalizeSparkSettings(settings),
    ...normalizeSmokeSettings(settings),
    bloomStrength: normalizeBloomStrength(settings.bloomStrength),
    toneMapping: normalizeToneMapping(settings.toneMapping),
    viewTiling: normalizeViewTiling(settings.viewTiling),
    // Выбранная нода не сохраняется; отладочный режим нельзя восстановить корректно.
    view: "final",
  };
}

/** Неизменённое сохранение не требует копии; невалидное или исправленное сохраняется для скачивания. */
export function restoreCurrentDocument(text: string | null, fallback: MaterialDoc): { doc: MaterialDoc; recovery: string | null } {
  if (text === null) return { doc: fallback, recovery: null };
  try {
    const result = normalizeDocWithReport(JSON.parse(text) as unknown);
    return { doc: result.doc, recovery: result.warningCount ? text : null };
  } catch {
    return { doc: fallback, recovery: text };
  }
}

/** Доступные материалы восстанавливаются по одному; исходную строку с ошибками можно скачать. */
export function restoreUserLibrary(text: string | null): { docs: MaterialDoc[]; recovery: string | null } {
  if (text === null) return { docs: [], recovery: null };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { docs: [], recovery: text };
  }
  if (!Array.isArray(raw)) return { docs: [], recovery: text };
  const docs: MaterialDoc[] = [];
  let rejected = false;
  for (const entry of raw as unknown[]) {
    try {
      const result = normalizeDocWithReport(entry);
      docs.push(result.doc);
      if (result.warningCount) rejected = true;
    } catch {
      rejected = true;
    }
  }
  return { docs, recovery: rejected ? text : null };
}
