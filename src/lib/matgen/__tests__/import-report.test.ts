import { describe, expect, it } from "vitest";
import { getPresets } from "../presets";
import { normalizeDoc, normalizeDocWithReport } from "../normalize";

const node = (id: string, type: string, params = {}, inputs = {}) => ({ id, type, params, inputs });

describe("отчёт нормализации импорта", () => {
  it("не сообщает о правках корректных пресетов и не меняет результат", () => {
    for (const preset of getPresets()) {
      const raw = JSON.parse(JSON.stringify(preset));
      const result = normalizeDocWithReport(raw);
      expect(result.warningCount, preset.id).toBe(0);
      expect(result.doc, preset.id).toEqual(normalizeDoc(raw));
    }
  });

  it("сообщает о потерянных нодах, переименовании, параметрах и связях", () => {
    const raw = { schema: "foreign/2", nodes: [
      node("bad-id", "noise", { scaleX: 9999, alien: 3 }),
      node("bad-id", "noise"), node("evil", "not-a-node"),
      node("out", "output", {}, { color: { node: "ghost" }, roughness: { node: "bad-id", out: "bad" }, unknown: 3 }),
      node("out2", "output"),
    ], phys: { ior: 99 } };
    const { doc, warnings, warningCount } = normalizeDocWithReport(raw);
    expect(doc).toEqual(normalizeDoc(raw));
    expect(warningCount).toBe(warnings.length);
    for (const term of ["схем", "bad-id", "дубликат", "not-a-node", "scaleX", "alien", "ghost", "bad", "unknown", "output", "ior"]) {
      expect(warnings.join(" ").toLowerCase()).toContain(term.toLowerCase());
    }
  });

  it("предупреждает о диалекте со строковыми связями и параметрами in/pos", () => {
    const raw = { schema: "procmat/1", nodes: [ { id: "n", type: "value", params: {}, in: { value: "x.y" }, pos: [0, 0] }, node("out", "output") ] };
    const report = normalizeDocWithReport(raw);
    expect(report.warnings.join(" ")).toContain("in");
    expect(report.warnings.join(" ")).toContain("pos");
  });

  it("не теряет связь при добавлении отсутствующей output, если id out уже занят", () => {
    const raw = { nodes: [node("out", "value"), node("n", "math", {}, { a: { node: "out" } })] };
    const { doc, warnings } = normalizeDocWithReport(raw);
    expect(doc.nodes.find((n) => n.id === "n")?.inputs.a).toEqual({ node: "out" });
    expect(new Set(doc.nodes.map((n) => n.id)).size).toBe(3);
    expect(warnings.join(" ")).toContain("output");
  });

  it("сообщает о несовместимой связи, неверных входах и данных вариаций", () => {
    const raw = { nodes: [node("n", "noise"), node("w", "warp", {}, { uv: { node: "n", out: "value" } }), node("out", "output", {}, { color: "bad" })], vary: { wrong: [1, "bad"] } };
    const report = normalizeDocWithReport(raw);
    expect(report.warnings.join(" ")).toMatch(/несовместимая связь/);
    expect(report.warnings.join(" ")).toMatch(/некорректное значение/);
    expect(report.warnings.join(" ")).toMatch(/wrong/);
  });

  it("отбрасывает унаследованные типы, ограничивает отчёт и по-прежнему отклоняет циклы", () => {
    const raw = { nodes: [node("a", "constructor"), ...Array.from({ length: 130 }, (_, i) => node(`bad${i}`, "not-a-node")), node("out", "output")] };
    const report = normalizeDocWithReport(raw);
    expect(report.warningCount).toBe(131);
    expect(report.warnings.length).toBeLessThan(report.warningCount);
    expect(report.doc.nodes.map((n) => n.id)).toEqual(["out"]);
    expect(() => normalizeDocWithReport({ nodes: [node("a", "math", {}, { a: { node: "b" } }), node("b", "math", {}, { a: { node: "a" } }), node("out", "output")] })).toThrow(/Цикл/);
  });
});
