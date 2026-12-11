import { describe, expect, it } from "vitest";
import { coerceParam, findCycle, kindCompatible, normalizeDoc, sanitizeId } from "../normalize";
import { NODE_DEFS } from "../nodes";
import { DEFAULT_PHYS, SCHEMA, type NodeInstance } from "../types";

const out = (inputs: NodeInstance["inputs"] = {}): NodeInstance => ({ id: "out", type: "output", params: {}, inputs });
const noise = (over: Partial<NodeInstance> = {}): NodeInstance => ({
  id: "n1",
  type: "noise",
  params: { scaleX: 4, scaleY: 4, octaves: 5, lacunarity: 2, gain: 0.5, mode: 0, seed: 1 },
  inputs: {},
  ...over,
});

describe("sanitizeId", () => {
  it("заменяет не-ASCII/спецсимволы на подчёркивание", () => {
    expect(sanitizeId("a-b")).toBe("a_b");
    expect(sanitizeId("wood.oak")).toBe("wood_oak");
    expect(sanitizeId("нода")).toBe("____");
    expect(sanitizeId("")).toBe("node");
  });
  it("конфликтующие после санитизации id получают суффиксы", () => {
    const doc = normalizeDoc({
      schema: SCHEMA,
      id: "t",
      name: "T",
      category: "Тест",
      nodes: [noise({ id: "a-b" }), noise({ id: "a_b" }), out({ color: { node: "a_b" } })],
    });
    const ids = doc.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("a_b");
    expect(ids).toContain("a_b_2");
    // ссылка переписана на выжившую ноду
    const colorLink = doc.nodes.find((n) => n.type === "output")!.inputs.color as { node: string };
    expect(ids).toContain(colorLink.node);
  });
});

describe("kindCompatible", () => {
  it("float ↔ color разрешены, uv — только к uv", () => {
    expect(kindCompatible("float", "float")).toBe(true);
    expect(kindCompatible("float", "color")).toBe(true);
    expect(kindCompatible("color", "float")).toBe(true);
    expect(kindCompatible("uv", "uv")).toBe(true);
    expect(kindCompatible("uv", "float")).toBe(false);
    expect(kindCompatible("color", "uv")).toBe(false);
  });
});

describe("coerceParam", () => {
  const def = (name: string) => NODE_DEFS.noise.params.find((p) => p.name === name)!;
  it("числа приводятся и зажимаются в диапазон", () => {
    expect(coerceParam(def("scaleX"), 10)).toBe(10);
    expect(coerceParam(def("scaleX"), 9999)).toBe(512);
    expect(coerceParam(def("scaleX"), "8")).toBe(8);
    expect(coerceParam(def("scaleX"), "мусор")).toBe(4);
    expect(coerceParam(def("scaleX"), Number.NaN)).toBe(4);
  });
  it("octaves — целое в [1,12]", () => {
    expect(coerceParam(def("octaves"), 3.6)).toBe(4);
    expect(coerceParam(def("octaves"), 0)).toBe(1);
  });
  it("цвет: невалидный hex → default", () => {
    const cdef = NODE_DEFS.color.params[0];
    expect(coerceParam(cdef, "#a1b2c3")).toBe("#a1b2c3");
    expect(coerceParam(cdef, "red")).toBe("#808080");
    expect(coerceParam(cdef, 42)).toBe("#808080");
  });
  it("рампа: отбрасывает битые стопы, <2 стопов → default", () => {
    const rdef = NODE_DEFS.ramp.params.find((p) => p.type === "ramp")!;
    const ok = coerceParam(rdef, [
      { pos: 0, color: "#000000" },
      { pos: "x", color: "#fff" },
      { pos: 1, color: "#ffffff" },
    ]);
    expect(ok).toHaveLength(2);
    expect(coerceParam(rdef, [{ pos: 0, color: "#000" }])).toEqual(rdef.def);
  });
  it("enum: индекс вне options → default", () => {
    const edef = NODE_DEFS.mix.params.find((p) => p.type === "enum")!;
    expect(coerceParam(edef, 2)).toBe(2);
    expect(coerceParam(edef, 99)).toBe(0);
  });
});

describe("findCycle", () => {
  it("находит цикл и возвращает путь", () => {
    const nodes: NodeInstance[] = [
      { id: "a", type: "value", params: {}, inputs: { } },
      { id: "b", type: "value", params: {}, inputs: {} },
    ];
    // value не имеет входов — соберём цикл через math
    const cyc: NodeInstance[] = [
      { id: "a", type: "math", params: {}, inputs: { a: { node: "b" } } },
      { id: "b", type: "math", params: {}, inputs: { a: { node: "a" } } },
    ];
    expect(findCycle(nodes)).toBeNull();
    const path = findCycle(cyc);
    expect(path).not.toBeNull();
    expect(path![0]).toBe(path![path!.length - 1]);
    expect(path).toContain("a");
    expect(path).toContain("b");
  });
});

describe("normalizeDoc", () => {
  it("минимальный документ получает дефолты", () => {
    const doc = normalizeDoc({ nodes: [noise(), out({ color: { node: "n1" } })] });
    expect(doc.schema).toBe(SCHEMA);
    expect(doc.id).toBe("material");
    expect(doc.phys).toEqual(DEFAULT_PHYS);
    expect(doc.nodes).toHaveLength(2);
    expect(typeof doc.nodes[0].x).toBe("number");
  });

  it("выброс: неизвестные типы, дубликаты id, висячие ссылки, лишние входы", () => {
    const doc = normalizeDoc({
      nodes: [
        noise({ id: "n1" }),
        noise({ id: "n1" }), // дубликат
        { id: "evil", type: "hack", params: {}, inputs: {} }, // неизвестный тип
        out({ color: { node: "n1" }, roughness: { node: "ghost" }, metalness: { node: "n1", out: "нет" } }),
      ],
    });
    expect(doc.nodes.map((n) => n.id).sort()).toEqual(["n1", "out"]);
    const o = doc.nodes.find((n) => n.type === "output")!;
    expect(o.inputs.color).toEqual({ node: "n1" });
    expect(o.inputs.roughness).toBeUndefined(); // висячая
    expect(o.inputs.metalness).toEqual({ node: "n1" }); // битый out снят
  });

  it("phys: мусор → дефолт, выход за диапазон → зажат", () => {
    const doc = normalizeDoc({
      nodes: [out()],
      phys: { relief: "high", ior: 99, transmission: -5, attenuationColor: "красный" },
    });
    expect(doc.phys.relief).toBe(DEFAULT_PHYS.relief);
    expect(doc.phys.ior).toBe(2.6);
    expect(doc.phys.transmission).toBe(0);
    expect(doc.phys.attenuationColor).toBe(DEFAULT_PHYS.attenuationColor);
  });

  it("цикл — понятная ошибка импорта", () => {
    expect(() =>
      normalizeDoc({
        nodes: [
          { id: "a", type: "math", params: {}, inputs: { a: { node: "b" } } },
          { id: "b", type: "math", params: {}, inputs: { a: { node: "a" } } },
          out({ color: { node: "a" } }),
        ],
      }),
    ).toThrow(/Цикл в графе/);
  });

  it("ровно одна нода output (первый выигрывает)", () => {
    const doc = normalizeDoc({
      nodes: [out(), { id: "out2", type: "output", params: {}, inputs: {} }],
    });
    expect(doc.nodes.filter((n) => n.type === "output")).toHaveLength(1);
    expect(doc.nodes.find((n) => n.type === "output")!.id).toBe("out");
  });

  it("uv-сокет не связывается с не-uv", () => {
    const doc = normalizeDoc({
      nodes: [noise({ id: "n1" }), { id: "w", type: "warp", params: {}, inputs: { uv: { node: "n1", out: "value" } } }, out()],
    });
    expect(doc.nodes.find((n) => n.id === "w")!.inputs.uv).toBeUndefined();
  });

  it("нечисловые значения входов-чисел отбрасываются", () => {
    const doc = normalizeDoc({ nodes: [noise({ id: "n1", inputs: { uv: "высокий" as unknown as number } }), out()] });
    expect(doc.nodes[0].inputs.uv).toBeUndefined();
  });

  it("битый JSON структурно — исключение", () => {
    expect(() => normalizeDoc(null)).toThrow();
    expect(() => normalizeDoc({})).toThrow();
    expect(() => normalizeDoc({ nodes: "нет" })).toThrow();
  });
});
