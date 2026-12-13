import { describe, expect, it } from "vitest";
import { compile, hexToLinear, linearToSrgb, readUniform, srgbToLinear, type CompileResult } from "../compiler";
import { DEFAULT_PHYS, type MaterialDoc, type NodeInstance } from "../types";

function makeDoc(nodes: NodeInstance[]): MaterialDoc {
  return { schema: "procmat/1", id: "test", name: "Тест", category: "Тест", phys: { ...DEFAULT_PHYS }, nodes };
}

const outNode = (inputs: NodeInstance["inputs"]): NodeInstance => ({ id: "out", type: "output", params: {}, inputs });

describe("цветовые преобразования", () => {
  it("srgb ↔ linear взаимно обратны", () => {
    for (const c of [0, 0.002, 0.04, 0.5, 0.9, 1]) {
      expect(srgbToLinear(linearToSrgb(c))).toBeCloseTo(c, 5);
      expect(linearToSrgb(srgbToLinear(c))).toBeCloseTo(c, 5);
    }
  });
  it("hexToLinear: #ffffff → 1, #000000 → 0", () => {
    expect(hexToLinear("#ffffff")).toEqual([1, 1, 1]);
    expect(hexToLinear("#000000")).toEqual([0, 0, 0]);
    expect(hexToLinear("#fff")).toEqual([1, 1, 1]);
  });
});

describe("compile", () => {
  it("собирает фрагмент с uniform-ами для параметров", () => {
    const doc = makeDoc([
      { id: "n1", type: "noise", params: { scaleX: 4, scaleY: 4, octaves: 5, lacunarity: 2, gain: 0.5, mode: 0, seed: 7 }, inputs: {} },
      outNode({ color: { node: "n1", out: "value" }, roughness: 0.5 }),
    ]);
    const cr: CompileResult = compile(doc);
    expect(cr.error).toBeUndefined();
    expect(cr.fragment).toContain("void main()");
    expect(cr.specs.some((s) => s.nodeId === "n1" && s.key === "scaleX")).toBe(true);
    // все пять MRT-выходов
    expect(cr.fragment).toContain("layout(location = 4)");
  });

  it("без ноды output — ошибка", () => {
    const cr = compile(makeDoc([{ id: "n1", type: "value", params: {}, inputs: {} }]));
    expect(cr.error).toContain("Output");
  });

  it("цикл в графе — дружелюбная ошибка, а не битый GLSL", () => {
    const doc = makeDoc([
      { id: "a", type: "math", params: { op: 2, clamp: false }, inputs: { a: { node: "b" }, b: 0.5 } },
      { id: "b", type: "math", params: { op: 2, clamp: false }, inputs: { a: { node: "a" }, b: 0.5 } },
      outNode({ color: { node: "a", out: "value" } }),
    ]);
    const cr = compile(doc);
    expect(cr.error).toBeDefined();
    expect(cr.error).toContain("Цикл");
    expect(cr.fragment).toBe("");
  });

  it("превью ноды — один выход", () => {
    const doc = makeDoc([
      { id: "n1", type: "value", params: { value: 0.3 }, inputs: {} },
      outNode({ color: { node: "n1" } }),
    ]);
    const cr = compile(doc, { preview: { node: "n1", out: "value" } });
    expect(cr.error).toBeUndefined();
    expect(cr.fragment).toContain("location = 0) out vec4 oColor");
    expect(cr.fragment).not.toContain("location = 1");
  });

  it("битая ссылка (несуществующая нода) превращается в значение по умолчанию", () => {
    const doc = makeDoc([
      { id: "n1", type: "value", params: { value: 0.7 }, inputs: {} },
      outNode({ color: { node: "ghost" }, roughness: 0.4 }),
    ]);
    const cr = compile(doc);
    expect(cr.error).toBeUndefined();
    expect(cr.specs.some((s) => s.scope === "input" && s.key === "color")).toBe(true);
  });
});

describe("readUniform", () => {
  it("числовой вход → vec3", () => {
    const doc = makeDoc([outNode({ roughness: 0.42 })]);
    const cr = compile(doc);
    const spec = cr.specs.find((s) => s.scope === "input" && s.key === "roughness")!;
    expect(readUniform(spec, doc.nodes[0])).toEqual([0.42, 0.42, 0.42]);
  });

  it("hex-вход → линейный RGB", () => {
    const doc = makeDoc([outNode({ color: "#ff0000" })]);
    const cr = compile(doc);
    const spec = cr.specs.find((s) => s.scope === "input" && s.key === "color")!;
    const v = readUniform(spec, doc.nodes[0]) as [number, number, number];
    expect(v[0]).toBeCloseTo(1, 5);
    expect(v[1]).toBeCloseTo(0, 5);
  });
});
