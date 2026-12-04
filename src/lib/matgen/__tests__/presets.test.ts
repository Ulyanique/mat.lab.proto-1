import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getCategories, getPreset, getPresets } from "../presets";
import { normalizeDoc } from "../normalize";
import { compile } from "../compiler";
import type { MaterialDoc } from "../types";

const MATERIALS_DIR = path.resolve(fileURLToPath(new URL("../../../../materials", import.meta.url)));

function loadMaterialFiles(): { file: string; doc: MaterialDoc }[] {
  return readdirSync(MATERIALS_DIR)
    .filter((f) => f.endsWith(".json") && f !== "index.json")
    .sort()
    .map((f) => ({ file: f, doc: JSON.parse(readFileSync(path.join(MATERIALS_DIR, f), "utf8")) as MaterialDoc }));
}

describe("пресеты", () => {
  it("69 материалов, id уникальны", () => {
    const all = getPresets();
    expect(all.length).toBe(69);
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
  });

  it("категории непустые, getPreset находит по id", () => {
    expect(getCategories().length).toBeGreaterThan(5);
    expect(getPreset("wood_oak")?.name).toBe("Дуб");
    expect(getPreset("нет_такого")).toBeUndefined();
  });

  it("каждый пресет выдерживает normalizeDoc без изменений (round-trip)", () => {
    for (const p of getPresets()) {
      const n = normalizeDoc(JSON.parse(JSON.stringify(p)));
      expect(n, `round-trip сломался у ${p.id}`).toEqual(p);
    }
  });

  it("каждый пресет компилируется в GLSL без ошибок", () => {
    for (const p of getPresets()) {
      const cr = compile(p);
      expect(cr.error, `compile у ${p.id}`).toBeUndefined();
      expect(cr.fragment.length, `compile у ${p.id}`).toBeGreaterThan(100);
    }
  });
});

describe("materials/*.json ↔ TS-пресеты (рассинхрон = ошибка)", () => {
  const files = loadMaterialFiles();

  it("69 файлов JSON", () => {
    expect(files.length).toBe(69);
  });

  it("index.json перечисляет ровно те id, что лежат в файлах", () => {
    const index = JSON.parse(readFileSync(path.join(MATERIALS_DIR, "index.json"), "utf8")) as { id: string }[];
    const fileIds = new Set(files.map((f) => f.doc.id));
    expect(new Set(index.map((i) => i.id))).toEqual(fileIds);
    expect(index.length).toBe(fileIds.size);
  });

  it("JSON-файлы структурно совпадают с TS-пресетами", () => {
    const byId = new Map(getPresets().map((p) => [p.id, p]));
    for (const { file, doc } of files) {
      const ts = byId.get(doc.id);
      expect(ts, `${file}: нет TS-пресета с id ${doc.id}`).toBeDefined();
      expect(doc, `${file} ≠ TS-пресет`).toEqual(ts);
    }
  });

  it("JSON-файлы проходят normalizeDoc без изменений", () => {
    for (const { file, doc } of files) {
      expect(normalizeDoc(JSON.parse(JSON.stringify(doc))), file).toEqual(doc);
    }
  });
});
