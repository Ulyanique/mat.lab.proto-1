import { describe, expect, it } from "vitest";
import { NODE_LIST, defaultParams } from "../nodes";
import { compile } from "../compiler";
import { coerceParam, normalizeDoc } from "../normalize";
import { DEFAULT_PHYS, SCHEMA, type MaterialDoc, type NodeInstance } from "../types";

/**
 * Каждый тип ноды должен:
 *  1) иметь дефолты, проходящие собственную коэрцию (баг-инъекция не портит документ);
 *  2) собираться компилятором (emit() даёт валидный GLSL-фрагмент).
 */

function baseDoc(nodes: NodeInstance[]): MaterialDoc {
  return { schema: SCHEMA, id: "t", name: "T", category: "Тест", phys: { ...DEFAULT_PHYS }, nodes };
}

describe("NODE_DEFS", () => {
  it("каждый тип имеет категорию, входы/выходы и корректные дефолты", () => {
    expect(NODE_LIST.length).toBeGreaterThanOrEqual(24);
    for (const def of NODE_LIST) {
      expect(def.type, "пустой type").toBeTruthy();
      expect(def.label, `${def.type}: нет label`).toBeTruthy();
      expect(def.category, `${def.type}: нет category`).toBeTruthy();
      if (def.type !== "output") expect(def.outputs.length, `${def.type}: нет выходов`).toBeGreaterThan(0);
      const seen = new Set<string>();
      for (const p of def.params) {
        expect(seen.has(p.name), `${def.type}: дубль параметра ${p.name}`).toBe(false);
        seen.add(p.name);
        if (p.type === "enum") expect(p.options?.length, `${def.type}.${p.name}: пустой enum`).toBeGreaterThan(0);
        if (p.type === "float" || p.type === "int") {
          if (p.min !== undefined && p.max !== undefined) expect(p.min, `${def.type}.${p.name}`).toBeLessThan(p.max);
          const d = p.def;
          if (typeof d === "number") {
            if (p.min !== undefined) expect(d, `${def.type}.${p.name} def < min`).toBeGreaterThanOrEqual(p.min);
            if (p.max !== undefined) expect(d, `${def.type}.${p.name} def > max`).toBeLessThanOrEqual(p.max);
          }
        }
        if (p.type === "ramp") expect(Array.isArray(p.def) && (p.def as unknown[]).length >= 2, `${def.type}.${p.name}`).toBe(true);
      }
      for (const i of def.inputs) expect(seen.has(`in:${i.name}`), `${def.type}: дубль входа ${i.name}`).toBe(false);
    }
  });

  it("дефолты каждого типа выдерживают normalizeDoc (round-trip)", () => {
    for (const def of NODE_LIST) {
      const doc = baseDoc([
        { id: "n", type: def.type, params: defaultParams(def.type), inputs: {} },
        { id: "out", type: "output", params: {}, inputs: {} },
      ]);
      const norm = normalizeDoc(JSON.parse(JSON.stringify(doc)));
      expect(norm.nodes[0].params, `${def.type}: normalize изменил дефолты`).toEqual(defaultParams(def.type));
    }
  });

  it("coerceParam возвращает default для мусора у каждого типа параметра", () => {
    for (const def of NODE_LIST) {
      for (const p of def.params) {
        const v = coerceParam(p, { junk: true });
        expect(typeof v === "number" || typeof v === "boolean" || typeof v === "string" || Array.isArray(v), `${def.type}.${p.name}`).toBe(true);
        // float/int всегда числа в диапазоне
        if (p.type === "float" || p.type === "int") {
          expect(v as number, `${def.type}.${p.name}`).toBeGreaterThanOrEqual(p.min ?? -Infinity);
          expect(v as number, `${def.type}.${p.name}`).toBeLessThanOrEqual(p.max ?? Infinity);
        }
      }
    }
  });
});

describe("compile: каждый тип ноды", () => {
  it("emit() собирается для всех типов (превью-путь)", () => {
    for (const def of NODE_LIST) {
      if (!def.outputs.length) continue; // output не имеет своих выходов
      const node: NodeInstance = { id: "n", type: def.type, params: defaultParams(def.type), inputs: {} };
      const doc = baseDoc([node, { id: "out", type: "output", params: {}, inputs: {} }]);
      const outName = def.outputs[0].name;
      const cr = compile(doc, { preview: { node: "n", out: outName } });
      expect(cr.error, `${def.type}: ${cr.error}`).toBeUndefined();
      expect(cr.fragment.length, `${def.type}: пустой фрагмент`).toBeGreaterThan(80);
      expect(cr.fragment, `${def.type}: нет void main`).toContain("void main()");
      // uniform-ы параметров объявлены и специфицированы
      const floatSpec = cr.specs.find((s) => s.kind === "float");
      if (floatSpec) expect(cr.fragment, `${def.type}: нет объявления ${floatSpec.name}`).toContain(`uniform float ${floatSpec.name}`);
    }
  });

  it("нода с дефолтными входами собирается и в основном (MRT) пути", () => {
    for (const def of NODE_LIST) {
      if (def.type === "output") continue;
      const node: NodeInstance = { id: "n", type: def.type, params: defaultParams(def.type), inputs: {} };
      const firstNonUv = def.outputs.find((o) => o.kind !== "uv");
      const doc = baseDoc([
        node,
        { id: "out", type: "output", params: {}, inputs: firstNonUv ? { color: { node: "n", out: firstNonUv.name } } : {} },
      ]);
      const cr = compile(doc);
      expect(cr.error, `${def.type}: ${cr.error}`).toBeUndefined();
      expect(cr.fragment, `${def.type}`).toContain("layout(location = 4)");
    }
  });
});
