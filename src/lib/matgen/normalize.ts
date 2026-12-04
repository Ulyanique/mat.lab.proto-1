import { autoLayout } from "./layout";
import { NODE_DEFS, defaultParams } from "./nodes";
import { DEFAULT_PHYS, SCHEMA } from "./types";
import type { MaterialDoc, NodeInstance } from "./types";

/** Привести произвольный JSON к валидному документу (добавить дефолты, убрать неизвестные ноды). */
export function normalizeDoc(raw: unknown): MaterialDoc {
  const r = raw as Partial<MaterialDoc> | null;
  if (!r || typeof r !== "object" || !Array.isArray(r.nodes)) throw new Error("Некорректный формат материала");
  const nodes: NodeInstance[] = [];
  const ids = new Set<string>();
  for (const n of r.nodes) {
    if (!n || typeof n.id !== "string" || !NODE_DEFS[n.type] || ids.has(n.id)) continue;
    ids.add(n.id);
    nodes.push({ id: n.id, type: n.type, x: n.x, y: n.y, params: { ...defaultParams(n.type), ...(n.params ?? {}) }, inputs: { ...(n.inputs ?? {}) } });
  }
  for (const n of nodes) {
    for (const [k, v] of Object.entries(n.inputs)) {
      if (typeof v === "object" && v && !ids.has(v.node)) delete n.inputs[k];
    }
  }
  if (!nodes.some((n) => n.type === "output")) nodes.push({ id: "out", type: "output", params: {}, inputs: {} });
  const doc: MaterialDoc = {
    schema: SCHEMA,
    id: r.id || "material",
    name: r.name || "Материал",
    category: r.category || "Мои",
    tags: r.tags,
    phys: { ...DEFAULT_PHYS, ...(r.phys ?? {}) },
    nodes,
    vary: r.vary,
  };
  if (nodes.some((n) => typeof n.x !== "number" || typeof n.y !== "number")) autoLayout(doc);
  return doc;
}
