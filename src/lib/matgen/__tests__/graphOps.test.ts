import { describe, expect, it } from "vitest";
import { addNode, canConnect, connect, dependsOn, disconnect, duplicateNode, nextId, removeNode } from "../graphOps";
import { DEFAULT_PHYS, SCHEMA, type MaterialDoc, type NodeInstance } from "../types";

function doc(nodes: NodeInstance[]): MaterialDoc {
  return { schema: SCHEMA, id: "t", name: "T", category: "Тест", phys: { ...DEFAULT_PHYS }, nodes };
}
const out = (inputs: NodeInstance["inputs"] = {}): NodeInstance => ({ id: "out", type: "output", params: {}, inputs });
const value = (id: string): NodeInstance => ({ id, type: "value", params: { value: 0.5 }, inputs: {} });
const math = (id: string, a?: string): NodeInstance => ({ id, type: "math", params: { op: 2, clamp: false }, inputs: a ? { a: { node: a } } : {} });

describe("graphOps", () => {
  it("nextId не конфликтует с существующими", () => {
    const d = doc([value("value1"), value("value2"), out()]);
    expect(nextId(d, "value")).toBe("value3");
    expect(nextId(d, "noise")).toBe("noise1");
  });

  it("addNode: свежий id, случайный seed, позиция из аргументов", () => {
    const d = doc([out()]);
    const id = addNode(d, "noise", 100, 200);
    const n = d.nodes.find((x) => x.id === id)!;
    expect(n.type).toBe("noise");
    expect(n.x).toBe(100);
    expect(n.y).toBe(200);
    expect(n.params.seed).toBeGreaterThan(0);
  });

  it("removeNode: удаляет и отсоединяет потребителей", () => {
    const d = doc([value("v1"), math("m1", "v1"), out({ color: { node: "m1" } })]);
    removeNode(d, "m1");
    expect(d.nodes.some((n) => n.id === "m1")).toBe(false);
    expect(d.nodes.find((n) => n.id === "out")!.inputs.color).toBeUndefined();
  });

  it("removeNode не удаляет output", () => {
    const d = doc([out()]);
    removeNode(d, "out");
    expect(d.nodes).toHaveLength(1);
  });

  it("duplicateNode: копия со смещением и новым id", () => {
    const d = doc([value("v1"), out()]);
    const id = duplicateNode(d, "v1")!;
    expect(id).toBe("value1");
    const c = d.nodes.find((n) => n.id === id)!;
    expect(c.params).toEqual({ value: 0.5 });
    expect(c.x).toBe((d.nodes[0].x ?? 0) + 30);
  });

  it("dependsOn транзитивен", () => {
    const d = doc([value("v1"), math("m1", "v1"), math("m2", "m1"), out()]);
    expect(dependsOn(d, "m2", "v1")).toBe(true);
    expect(dependsOn(d, "v1", "m2")).toBe(false);
    expect(dependsOn(d, "v1", "v1")).toBe(true);
  });
});

describe("canConnect / connect", () => {
  const base = () => doc([value("v1"), math("m1"), out()]);

  it("успешная связь", () => {
    const d = base();
    expect(canConnect(d, { node: "v1", out: "value" }, { node: "m1", input: "a" })).toBeNull();
    expect(connect(d, { node: "v1", out: "value" }, { node: "m1", input: "a" })).toBe(true);
    expect(d.nodes.find((n) => n.id === "m1")!.inputs.a).toEqual({ node: "v1", out: "value" });
  });

  it("цикл запрещён с объяснением", () => {
    const d = doc([math("a", "b"), math("b", "a"), out({ color: { node: "a" } })]);
    const err = canConnect(d, { node: "a", out: "value" }, { node: "b", input: "a" });
    expect(err).toContain("цикл");
    expect(connect(d, { node: "a", out: "value" }, { node: "b", input: "a" })).toBe(false);
  });

  it("самосвязь запрещена", () => {
    const d = base();
    expect(canConnect(d, { node: "m1", out: "value" }, { node: "m1", input: "a" })).toContain("самой");
  });

  it("несуществующие ноды/сокеты — отказ с причиной", () => {
    const d = base();
    expect(canConnect(d, { node: "ghost", out: "value" }, { node: "m1", input: "a" })).toContain("не найдена");
    expect(canConnect(d, { node: "v1", out: "нет" }, { node: "m1", input: "a" })).toContain("выхода");
    expect(canConnect(d, { node: "v1", out: "value" }, { node: "m1", input: "нет" })).toContain("входа");
  });

  it("uv ↔ не-uv несовместимы", () => {
    const d = doc([value("v1"), { id: "w", type: "warp", params: {}, inputs: {} }, out()]);
    expect(canConnect(d, { node: "v1", out: "value" }, { node: "w", input: "uv" })).toContain("Несовместимые");
    expect(connect(d, { node: "v1", out: "value" }, { node: "w", input: "uv" })).toBe(false);
  });

  it("disconnect удаляет связь", () => {
    const d = base();
    connect(d, { node: "v1", out: "value" }, { node: "m1", input: "a" });
    disconnect(d, { node: "m1", input: "a" });
    expect(d.nodes.find((n) => n.id === "m1")!.inputs.a).toBeUndefined();
  });
});
