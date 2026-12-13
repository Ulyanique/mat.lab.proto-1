import { describe, expect, it } from "vitest";
import { autoLayout, nodeHeight, nodeWidth, paramRowH } from "../layout";
import { DEFAULT_PHYS, SCHEMA, type MaterialDoc, type NodeInstance } from "../types";

function doc(nodes: NodeInstance[]): MaterialDoc {
  return { schema: SCHEMA, id: "t", name: "T", category: "Тест", phys: { ...DEFAULT_PHYS }, nodes };
}
const out = (inputs: NodeInstance["inputs"] = {}): NodeInstance => ({ id: "out", type: "output", params: {}, inputs });
const noise = (id: string): NodeInstance => ({ id, type: "noise", params: {}, inputs: {} });

describe("layout", () => {
  it("nodeHeight складывается из шапки, сокетов и параметров", () => {
    const n: NodeInstance = { id: "n", type: "noise", params: {}, inputs: {} };
    // шапка + pad*2 + сокеты(1 вход + 1 выход) + параметры (7 у noise)
    expect(nodeHeight(n)).toBe(26 + 6 + 2 * 22 + 7 * 22 + 6);
    expect(paramRowH("ramp")).toBe(62);
    expect(paramRowH("float")).toBe(22);
    expect(nodeWidth(n)).toBe(196);
  });

  it("autoLayout: координаты у всех, output — в правой колонке", () => {
    const d = doc([noise("a"), noise("b"), out({ color: { node: "b" } })]);
    autoLayout(d);
    for (const n of d.nodes) {
      expect(typeof n.x).toBe("number");
      expect(typeof n.y).toBe("number");
    }
    const outNode = d.nodes.find((n) => n.id === "out")!;
    const others = d.nodes.filter((n) => n.id !== "out");
    for (const n of others) expect(outNode.x!).toBeGreaterThan(n.x!);
  });

  it("autoLayout не создаёт пересечений в одной колонке", () => {
    const d = doc([noise("a"), noise("b"), noise("c"), out({ color: { node: "a" } })]);
    autoLayout(d);
    const byCol = new Map<number, NodeInstance[]>();
    for (const n of d.nodes) {
      const col = n.x!;
      byCol.set(col, [...(byCol.get(col) ?? []), n]);
    }
    for (const list of byCol.values()) {
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1];
        const cur = list[i];
        expect(cur.y!).toBeGreaterThanOrEqual((prev.y ?? 0) + nodeHeight(prev));
      }
    }
  });
});
