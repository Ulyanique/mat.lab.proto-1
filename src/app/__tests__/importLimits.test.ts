import { describe, expect, it, vi } from "vitest";
import { checkImportComplexity, checkImportSize, checkImportText, IMPORT_LIMITS, readImportFile } from "../importLimits";
import { prepareImport } from "../importMaterial";
import { getPreset, getPresets } from "@/lib/matgen";

describe("пределы импорта", () => {
  it("не мешает импортировать текущую библиотеку встроенных пресетов", () => {
    const presets = getPresets();
    expect(prepareImport(JSON.stringify(presets)).docs).toHaveLength(presets.length);
  });

  it("проверяет размер до чтения файла и использует байты UTF-8 для буфера", async () => {
    const read = vi.fn(async () => "{}");
    await expect(readImportFile({ size: IMPORT_LIMITS.bytes + 1, text: read })).rejects.toThrow(/5 МБ/);
    expect(read).not.toHaveBeenCalled();
    await expect(readImportFile({ size: IMPORT_LIMITS.bytes, text: read })).resolves.toBe("{}");
    expect(read).toHaveBeenCalledOnce();
    expect(() => checkImportSize(IMPORT_LIMITS.bytes)).not.toThrow();
    expect(() => checkImportText("a".repeat(IMPORT_LIMITS.bytes))).not.toThrow();
    expect(() => checkImportText("я".repeat(IMPORT_LIMITS.bytes / 2 + 1))).toThrow(/5 МБ/);
    expect(() => prepareImport(" ".repeat(IMPORT_LIMITS.bytes + 1))).toThrow(/5 МБ/);
  });

  it("ограничивает количество материалов и нод до нормализации, считая даже отброшенные ноды", () => {
    expect(() => checkImportComplexity(Array(IMPORT_LIMITS.materials).fill(null))).not.toThrow();
    expect(() => checkImportComplexity(Array(IMPORT_LIMITS.materials + 1).fill(null))).toThrow(/256 материалов/);
    const nodes = Array(IMPORT_LIMITS.nodesPerMaterial).fill(null);
    expect(() => checkImportComplexity({ nodes })).not.toThrow();
    expect(() => checkImportComplexity([{ nodes: [] }, { nodes: [...nodes, null] }])).toThrow(/Материал #2.*256 нод/);
    const library = Array(16).fill({ nodes });
    expect(() => checkImportComplexity(library)).not.toThrow();
    expect(() => checkImportComplexity([...library, { nodes: [null] }])).toThrow(/4096 нод суммарно/);
    const valid = getPreset("wood_oak")!;
    expect(() => prepareImport(JSON.stringify([valid, { nodes: [...nodes, null] }]))).toThrow(/Материал #2/);
  });

  it("ограничивает глубину, общее число значений, строки и имена полей", () => {
    let nested: unknown = 0;
    for (let i = 0; i < IMPORT_LIMITS.depth; i++) nested = [nested];
    expect(() => checkImportComplexity(nested)).not.toThrow();
    expect(() => checkImportComplexity([nested])).toThrow(/глубокий JSON/);
    expect(() => checkImportComplexity({ a: Array(IMPORT_LIMITS.values - 2).fill(0) })).not.toThrow();
    expect(() => checkImportComplexity({ a: Array(IMPORT_LIMITS.values - 1).fill(0) })).toThrow(/сложный JSON/);
    expect(() => checkImportComplexity({ a: "a".repeat(IMPORT_LIMITS.stringLength) })).not.toThrow();
    expect(() => checkImportComplexity({ a: "a".repeat(IMPORT_LIMITS.stringLength + 1) })).toThrow(/длинная строка/);
    expect(() => checkImportComplexity({ ["a".repeat(IMPORT_LIMITS.stringLength + 1)]: 1 })).toThrow(/длинное имя поля/);
  });

  it("передаёт ошибку чтения файла без скрытия", async () => {
    await expect(readImportFile({ size: 1, text: async () => { throw new Error("read failed"); } })).rejects.toThrow("read failed");
  });
});
