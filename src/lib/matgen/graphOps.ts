import { NODE_DEFS, defaultParams } from "./nodes";
import type { MaterialDoc, NodeInstance, ParamValue } from "./types";

export function nextId(doc: MaterialDoc, type: string): string {
  let i = 1;
  while (doc.nodes.some((n) => n.id === `${type}${i}`)) i++;
  return `${type}${i}`;
}

export function addNode(doc: MaterialDoc, type: string, x: number, y: number): string {
  const id = nextId(doc, type);
  const params = defaultParams(type);
  if ("seed" in params) params.seed = Math.floor(Math.random() * 99999) + 1;
  doc.nodes.push({ id, type, x, y, params, inputs: {} });
  return id;
}

export function removeNode(doc: MaterialDoc, id: string) {
  const n = doc.nodes.find((x) => x.id === id);
  if (!n || n.type === "output") return;
  doc.nodes = doc.nodes.filter((x) => x.id !== id);
  for (const o of doc.nodes) {
    for (const [k, v] of Object.entries(o.inputs)) if (typeof v === "object" && v.node === id) delete o.inputs[k];
  }
}

export function duplicateNode(doc: MaterialDoc, id: string): string | null {
  const n = doc.nodes.find((x) => x.id === id);
  if (!n || n.type === "output") return null;
  const nid = nextId(doc, n.type);
  doc.nodes.push({ ...JSON.parse(JSON.stringify(n)), id: nid, x: (n.x ?? 0) + 30, y: (n.y ?? 0) + 30 });
  return nid;
}

/** достижима ли `target` из `from` по входным связям (для защиты от циклов) */
export function dependsOn(doc: MaterialDoc, node: string, target: string, seen = new Set<string>()): boolean {
  if (node === target) return true;
  if (seen.has(node)) return false;
  seen.add(node);
  const n = doc.nodes.find((x) => x.id === node);
  if (!n) return false;
  for (const v of Object.values(n.inputs)) if (typeof v === "object" && dependsOn(doc, v.node, target, seen)) return true;
  return false;
}

export function connect(doc: MaterialDoc, from: { node: string; out: string }, to: { node: string; input: string }): boolean {
  if (from.node === to.node) return false;
  const tn = doc.nodes.find((x) => x.id === to.node);
  const fn = doc.nodes.find((x) => x.id === from.node);
  if (!tn || !fn || !NODE_DEFS[fn.type].outputs.length) return false;
  if (dependsOn(doc, from.node, to.node)) return false;
  tn.inputs[to.input] = { node: from.node, out: from.out };
  return true;
}

export function disconnect(doc: MaterialDoc, to: { node: string; input: string }) {
  const tn = doc.nodes.find((x) => x.id === to.node);
  if (tn) delete tn.inputs[to.input];
}

export function setParam(n: NodeInstance, name: string, v: ParamValue) {
  n.params[name] = v;
}
