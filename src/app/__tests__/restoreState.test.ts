import { describe, expect, it } from "vitest";
import { getPreset } from "@/lib/matgen";
import { DEFAULT_VIEW } from "@/viewport/Viewport";
import { restoreCurrentDocument, restoreUserLibrary, restoreViewSettings } from "../restoreState";

describe("восстановление настроек вида", () => {
  it("безопасно обрабатывает неправильные типы и пустое хранилище", () => {
    for (const raw of [null, 7, "settings", [], false]) {
      expect(restoreViewSettings(raw, DEFAULT_VIEW)).toEqual({ ...DEFAULT_VIEW, view: "final" });
    }
  });

  it("проверяет перечисления, числа и булевы поля независимо друг от друга", () => {
    const result = restoreViewSettings({
      shape: "__proto__", env: "missing", resolution: 999999, stage: "missing", backdrop: {},
      exposure: 900, envIntensity: -8, playing: "false", autoRotate: 1, sceneSparks: "true",
      sceneSmoke: true, smokeDensity: 0.3, toneMapping: "agx", viewTiling: 2, view: "node",
    }, DEFAULT_VIEW);
    expect(result).toEqual({ ...DEFAULT_VIEW, view: "final", exposure: 4, envIntensity: 0, sceneSmoke: true, smokeDensity: 0.3, toneMapping: "agx", viewTiling: 2 });
  });

  it("сохраняет допустимые настройки и паузу, не перенося лишние поля", () => {
    const saved = { ...DEFAULT_VIEW, shape: "cube", env: "daylight", resolution: 256, autoRotate: true,
      playing: false, stage: "none", backdrop: "env", exposure: 1.3, envIntensity: 2, view: "final", extra: 4 };
    const { extra: _extra, ...expected } = saved;
    expect(restoreViewSettings(saved, DEFAULT_VIEW)).toEqual(expected);
    const invalidNumbers = restoreViewSettings({ resolution: null, exposure: NaN, envIntensity: Infinity }, DEFAULT_VIEW);
    expect(invalidNumbers.resolution).toBe(DEFAULT_VIEW.resolution);
    expect(invalidNumbers.exposure).toBe(DEFAULT_VIEW.exposure);
    expect(invalidNumbers.envIntensity).toBe(DEFAULT_VIEW.envIntensity);
  });
});

describe("восстановление текущего материала", () => {
  const fallback = getPreset("wood_oak")!;
  it("различает отсутствие записи и повреждённое сохранение", () => {
    expect(restoreCurrentDocument(null, fallback)).toEqual({ doc: fallback, recovery: null });
    for (const text of ["", "null", "4", "{}", "{broken"]) {
      expect(restoreCurrentDocument(text, fallback)).toEqual({ doc: fallback, recovery: text });
    }
  });
  it("сохраняет оригинал при исправлениях и не изменяет правильные материалы", () => {
    const correct = getPreset("fire_lava")!;
    expect(restoreCurrentDocument(JSON.stringify(correct), fallback)).toEqual({ doc: correct, recovery: null });
    const text = JSON.stringify({ ...correct, obsolete: "data" });
    expect(restoreCurrentDocument(text, fallback)).toEqual({ doc: correct, recovery: text });
    const cycle = { nodes: [
      { id: "a", type: "math", inputs: { a: { node: "a" } } },
      { id: "out", type: "output", inputs: {} },
    ] };
    expect(restoreCurrentDocument(JSON.stringify(cycle), fallback)).toEqual({ doc: fallback, recovery: JSON.stringify(cycle) });
  });
});

describe("восстановление библиотеки", () => {
  it("не падает при неверной форме сохранения и пропускает повреждённые записи по одной", () => {
    expect(restoreUserLibrary(null)).toEqual({ docs: [], recovery: null });
    for (const text of ["null", "4", "{}", "bad"]) expect(restoreUserLibrary(text)).toEqual({ docs: [], recovery: text });
    const good = getPreset("wood_oak")!;
    const cycle = { nodes: [
      { id: "a", type: "math", inputs: { a: { node: "a" } } },
      { id: "out", type: "output", inputs: {} },
    ] };
    const text = JSON.stringify([null, good, {}, cycle]);
    expect(restoreUserLibrary(text)).toEqual({ docs: [good], recovery: text });
    expect(restoreUserLibrary(JSON.stringify([good]))).toEqual({ docs: [good], recovery: null });
    const repaired = JSON.stringify([{ ...good, nodes: [...good.nodes, { id: "bad", type: "unknown" }] }]);
    const restored = restoreUserLibrary(repaired);
    expect(restored.docs).toHaveLength(1);
    expect(restored.recovery).toBe(repaired);
  });
});
