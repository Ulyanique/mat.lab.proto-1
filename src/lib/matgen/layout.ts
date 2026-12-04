import { NODE_DEFS } from "./nodes";
import type { MaterialDoc, NodeInstance } from "./types";

/** Геометрия ноды в редакторе (детерминированная — сокеты считаются математически). */
export const NODE_W = 196;
export const HEADER_H = 26;
export const ROW_H = 22;
export const RAMP_H = 62;
export const PAD = 6;

export function paramRowH(type: string): number {
  return type === "ramp" ? RAMP_H : ROW_H;
}

export function nodeHeight(n: NodeInstance): number {
  const d = NODE_DEFS[n.type];
  if (!d) return 60;
  let h = HEADER_H + PAD;
  h += d.outputs.length * ROW_H + d.inputs.length * ROW_H;
  for (const p of d.params) h += paramRowH(p.type);
  return h + PAD;
}
export function nodeWidth(n: NodeInstance): number {
  return NODE_DEFS[n.type]?.width ?? NODE_W;
}

/** y центра сокета относительно верха ноды */
export function outputY(_n: NodeInstance, index: number): number {
  return HEADER_H + PAD + index * ROW_H + ROW_H / 2;
}
export function inputY(n: NodeInstance, index: number): number {
  const d = NODE_DEFS[n.type];
  return HEADER_H + PAD + (d.outputs.length + index) * ROW_H + ROW_H / 2;
}

/** Послойная раскладка слева направо */
export function autoLayout(doc: MaterialDoc): void {
  const map = new Map(doc.nodes.map((n) => [n.id, n]));
  const col = new Map<string, number>();
  const visiting = new Set<string>();
  const colOf = (n: NodeInstance): number => {
    if (col.has(n.id)) return col.get(n.id)!;
    if (visiting.has(n.id)) return 0;
    visiting.add(n.id);
    let c = 0;
    for (const v of Object.values(n.inputs)) {
      if (typeof v === "object" && v && "node" in v) {
        const t = map.get(v.node);
        if (t) c = Math.max(c, colOf(t) + 1);
      }
    }
    visiting.delete(n.id);
    col.set(n.id, c);
    return c;
  };
  doc.nodes.forEach(colOf);
  const outN = doc.nodes.find((n) => n.type === "output");
  if (outN) {
    let mx = 0;
    doc.nodes.forEach((n) => {
      if (n !== outN) mx = Math.max(mx, col.get(n.id) ?? 0);
    });
    col.set(outN.id, mx + 1);
  }
  const cols = new Map<number, NodeInstance[]>();
  doc.nodes.forEach((n) => {
    const c = col.get(n.id) ?? 0;
    if (!cols.has(c)) cols.set(c, []);
    cols.get(c)!.push(n);
  });
  for (const [c, list] of cols) {
    let y = 20;
    for (const n of list) {
      n.x = 30 + c * (NODE_W + 70);
      n.y = y;
      y += nodeHeight(n) + 24;
    }
  }
}
