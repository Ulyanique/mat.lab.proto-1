import { describe, expect, it } from "vitest";
import { getPreset } from "@/lib/matgen";
import { prepareImport } from "../importMaterial";

describe("подготовка импорта", () => {
  it("принимает готовый материал и библиотеку без предупреждений", () => {
    const preset = getPreset("wood_oak")!;
    const single = prepareImport(JSON.stringify(preset));
    expect(single.isLibrary).toBe(false);
    expect(single.warningCount).toBe(0);
    expect(single.docs).toEqual([preset]);
    const library = prepareImport(JSON.stringify([preset]));
    expect(library.isLibrary).toBe(true);
    expect(library.docs).toHaveLength(1);
    expect(library.warningCount).toBe(0);
  });

  it("собирает и ограничивает предупреждения для всей библиотеки", () => {
    const broken = { nodes: Array.from({ length: 80 }, (_, i) => ({ id: `x${i}`, type: "unknown" })) };
    const result = prepareImport(JSON.stringify([broken, broken]));
    expect(result.warningCount).toBe(163);
    expect(result.warnings).toHaveLength(100);
    expect(result.warnings[0]).toContain("Материал #1");
    expect(result.warnings[81]).toContain("Материал #2");
    expect(result.docs).toHaveLength(2);
  });

  it("предупреждает о конфликте встроенного id и дублировании в библиотеке", () => {
    const a = { ...getPreset("wood_oak")!, id: "mine" };
    const result = prepareImport(JSON.stringify([getPreset("wood_oak"), a, a]), new Set(["wood_oak"]));
    expect(result.warningCount).toBe(2);
    expect(result.warnings[0]).toContain("встроенным");
    expect(result.warnings[1]).toContain("первое вхождение");
  });

  it("предупреждает перед заменой материала в «Мои»", () => {
    const a = { ...getPreset("wood_oak")!, id: "mine" };
    const result = prepareImport(JSON.stringify([a]), new Set(), new Set(["mine"]));
    expect(result.warningCount).toBe(1);
    expect(result.warnings[0]).toContain("будет заменён");
  });

  it("отклоняет синтаксически битый JSON и всю библиотеку при ошибке второго документа", () => {
    expect(() => prepareImport("{bad")).toThrow();
    expect(() => prepareImport(JSON.stringify([getPreset("wood_oak"), {}]))).toThrow(/Материал #2.*Некорректный формат/);
  });
});
