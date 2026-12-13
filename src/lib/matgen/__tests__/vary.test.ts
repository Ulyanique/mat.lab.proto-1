import { describe, expect, it } from "vitest";
import { getPresets } from "../presets";
import { makeRng, varyDoc } from "../vary";
import { DEFAULT_PHYS, SCHEMA, type MaterialDoc, type NodeInstance } from "../types";

function doc(nodes: NodeInstance[], over: Partial<MaterialDoc> = {}): MaterialDoc {
  return { schema: SCHEMA, id: "t", name: "T", category: "Тест", phys: { ...DEFAULT_PHYS }, nodes, ...over };
}
const out = (inputs: NodeInstance["inputs"] = {}): NodeInstance => ({ id: "out", type: "output", params: {}, inputs });
const noise = (): NodeInstance => ({
  id: "n1",
  type: "noise",
  params: { scaleX: 4, scaleY: 4, octaves: 5, lacunarity: 2, gain: 0.5, mode: 0, seed: 1 },
  inputs: {},
});

describe("makeRng", () => {
  it("детерминирован по seed", () => {
    const a = makeRng(42);
    const b = makeRng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });
  it("gauss и int в допустимых диапазонах", () => {
    const r = makeRng(7);
    for (let i = 0; i < 50; i++) {
      const g = r.gauss();
      expect(Number.isFinite(g)).toBe(true);
      const n = r.int(3, 5);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(5);
    }
  });
});

describe("varyDoc", () => {
  it("одинаковый seed → идентичный результат", () => {
    const base = doc([noise(), out({ color: { node: "n1" } })]);
    const a = varyDoc(base, makeRng(1), 1);
    const b = varyDoc(base, makeRng(1), 1);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("разный seed → разные значения (но структура та же)", () => {
    const base = doc([noise(), out({ color: { node: "n1" } })]);
    const a = varyDoc(base, makeRng(1), 1);
    const b = varyDoc(base, makeRng(2), 1);
    expect(a.nodes[0].params.seed).not.toBe(b.nodes[0].params.seed);
    expect(a.nodes.map((n) => n.id)).toEqual(b.nodes.map((n) => n.id));
    expect(base.nodes[0].params.seed).toBe(1); // исходник не мутирован
  });

  it("соблюдаются явные диапазоны doc.vary", () => {
    const base = doc([noise(), out()], { vary: { "n1.scaleX": [10, 12], "phys.ior": [1.8, 2.0] } });
    for (let seed = 1; seed <= 20; seed++) {
      const v = varyDoc(base, makeRng(seed), 1);
      expect(v.nodes[0].params.scaleX as number).toBeGreaterThanOrEqual(10);
      expect(v.nodes[0].params.scaleX as number).toBeLessThanOrEqual(12);
      expect(v.phys.ior).toBeGreaterThanOrEqual(1.8);
      expect(v.phys.ior).toBeLessThanOrEqual(2.0);
    }
  });

  it("цвета остаются валидными hex", () => {
    const base = doc(
      [{ id: "c", type: "color", params: { color: "#a1b2c3" }, inputs: {} }, out({ color: { node: "c" } })],
      { vary: { "c.color": ["#ff0000", "#00ff00"] } },
    );
    for (let seed = 1; seed <= 10; seed++) {
      const v = varyDoc(base, makeRng(seed), 1);
      expect(v.nodes[0].params.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("работает на реальном пресете и не мутирует оригинал", () => {
    const oak = getPresets().find((p) => p.id === "wood_oak")!;
    const before = JSON.stringify(oak);
    const v = varyDoc(oak, makeRng(99), 1);
    expect(JSON.stringify(oak)).toBe(before);
    expect(v.nodes.length).toBe(oak.nodes.length);
    expect(JSON.stringify(v)).not.toBe(before); // что-то точно изменилось
  });
});
