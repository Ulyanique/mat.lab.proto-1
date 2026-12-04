import { autoLayout } from "./layout";
import { defaultParams } from "./nodes";
import { DEFAULT_PHYS, SCHEMA } from "./types";
import type { InputValue, MaterialDoc, NodeInstance, ParamValue, PhysicalSettings } from "./types";

export class Ref {
  constructor(public id: string, public out?: string) {}
  o(out: string) {
    return new Ref(this.id, out);
  }
}
type In = Ref | number | string;
const toIn = (v: In): InputValue => (v instanceof Ref ? { node: v.id, ...(v.out ? { out: v.out } : {}) } : v);

/** Удобный DSL для описания материалов (на выходе — обычный JSON-документ). */
export class Mat {
  private nodes: NodeInstance[] = [];
  private counter = 0;
  private physical: Partial<PhysicalSettings> = {};
  private varyMap: NonNullable<MaterialDoc["vary"]> = {};
  tags: string[] = [];

  constructor(public id: string, public name: string, public category: string) {}

  n(type: string, params: Record<string, ParamValue> = {}, inputs: Record<string, In> = {}, id?: string): Ref {
    const nid = id ?? `${type}${++this.counter}`;
    const ins: Record<string, InputValue> = {};
    for (const [k, v] of Object.entries(inputs)) ins[k] = toIn(v);
    this.nodes.push({ id: nid, type, params: { ...defaultParams(type), ...params }, inputs: ins });
    return new Ref(nid);
  }

  /** ramp: stops = [[pos, '#hex'], ...] */
  ramp(t: In, stops: [number, string][], interp = 0, id?: string): Ref {
    return this.n("ramp", { interp, stops: stops.map(([pos, color]) => ({ pos, color })) }, { t }, id);
  }
  levels(v: In, inMin: number, inMax: number, gamma = 1, id?: string, extra: Record<string, ParamValue> = {}): Ref {
    return this.n("levels", { inMin, inMax, gamma, ...extra }, { v }, id);
  }
  math(op: number, a: In, b: In, clamp = false, id?: string): Ref {
    return this.n("math", { op, clamp }, { a, b }, id);
  }
  mix(a: In, b: In, fac: In, mode = 0, id?: string): Ref {
    return this.n("mix", { mode }, { a, b, fac }, id);
  }

  phys(p: Partial<PhysicalSettings>) {
    Object.assign(this.physical, p);
    return this;
  }
  vary(v: NonNullable<MaterialDoc["vary"]>) {
    Object.assign(this.varyMap, v);
    return this;
  }

  out(o: Partial<Record<"color" | "roughness" | "metalness" | "height" | "ao" | "emission" | "transmission" | "thickness", In>>): MaterialDoc {
    const inputs: Record<string, InputValue> = {};
    for (const [k, v] of Object.entries(o)) inputs[k] = toIn(v as In);
    this.nodes.push({ id: "out", type: "output", params: {}, inputs });
    const doc: MaterialDoc = {
      schema: SCHEMA,
      id: this.id,
      name: this.name,
      category: this.category,
      tags: this.tags.length ? this.tags : undefined,
      phys: { ...DEFAULT_PHYS, ...this.physical },
      nodes: this.nodes,
      vary: Object.keys(this.varyMap).length ? this.varyMap : undefined,
    };
    autoLayout(doc);
    return doc;
  }
}
