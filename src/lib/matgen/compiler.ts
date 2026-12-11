import { GLSL_LIB } from "./glsl";
import { NODE_DEFS } from "./nodes";
import type { InputValue, Link, MaterialDoc, NodeInstance, RampStop, SocketKind } from "./types";

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}
export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function hexToLinear(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}
export function rgbToHex(r: number, g: number, b: number): string {
  const t = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0");
  return "#" + t(r) + t(g) + t(b);
}

export const RAMP_MAX = 8;

export interface UniformSpec {
  name: string;
  nodeId: string;
  scope: "param" | "input";
  key: string;
  kind: "float" | "vec3" | "ramp";
}
export interface CompileResult {
  fragment: string;
  specs: UniformSpec[];
  /** граф содержит ноду time → в fragment объявлен uniform uTime */
  animated: boolean;
  error?: string;
}
export interface CompileOptions {
  preview?: { node: string; out: string };
}

const sid = (id: string) => "n_" + id.replace(/[^a-zA-Z0-9_]/g, "_");
const isLink = (v: InputValue | undefined): v is Link => typeof v === "object" && v !== null && "node" in v;

export function compile(doc: MaterialDoc, opts: CompileOptions = {}): CompileResult {
  const map = new Map<string, NodeInstance>();
  doc.nodes.forEach((n) => map.set(n.id, n));
  const outNode = doc.nodes.find((n) => n.type === "output");
  if (!outNode) return { fragment: "", specs: [], animated: false, error: "Нет ноды Output" };

  const order: NodeInstance[] = [];
  const state = new Map<string, number>();
  const specs: UniformSpec[] = [];
  const decls: string[] = [];
  const body: string[] = [];

  const outKind = (nodeId: string, out?: string): SocketKind => {
    const n = map.get(nodeId);
    const d = n && NODE_DEFS[n.type];
    if (!d) return "float";
    const o = d.outputs.find((x) => x.name === (out ?? d.outputs[0]?.name));
    return o ? o.kind : "float";
  };
  const resolveLink = (v: InputValue | undefined): Link | null => {
    if (!isLink(v)) return null;
    const n = map.get(v.node);
    const d = n && NODE_DEFS[n.type];
    if (!n || !d || d.outputs.length === 0) return null;
    const out = v.out && d.outputs.some((o) => o.name === v.out) ? v.out : d.outputs[0].name;
    return { node: n.id, out };
  };

  const visit = (n: NodeInstance) => {
    if (state.get(n.id)) return;
    state.set(n.id, 1);
    const d = NODE_DEFS[n.type];
    if (d) {
      for (const inp of d.inputs) {
        const l = resolveLink(n.inputs[inp.name]);
        if (l && state.get(l.node) !== 1) {
          const t = map.get(l.node);
          if (t) visit(t);
        } else if (l && state.get(l.node) === 1 && !order.includes(map.get(l.node)!)) {
          // цикл — игнорируем связь
        }
      }
      order.push(n);
    }
    state.set(n.id, 2);
  };

  // корни
  if (opts.preview) {
    const pn = map.get(opts.preview.node);
    if (pn) visit(pn);
  } else {
    visit(outNode);
  }
  const inOrder = new Set(order.map((n) => n.id));

  // защита от циклов: в корректном топологическом порядке источник всегда раньше потребителя
  const pos = new Map(order.map((n, i) => [n.id, i]));
  for (const n of order) {
    const d = NODE_DEFS[n.type];
    for (const inp of d.inputs) {
      const l = resolveLink(n.inputs[inp.name]);
      if (l && pos.has(l.node) && pos.get(l.node)! >= pos.get(n.id)!) {
        return { fragment: "", specs: [], animated: false, error: `Цикл в графе: ${n.id} ← ${l.node}` };
      }
    }
  }

  const exprOf = (n: NodeInstance, name: string): { expr: string; kind: SocketKind } => {
    const d = NODE_DEFS[n.type];
    const inp = d.inputs.find((i) => i.name === name)!;
    const l = resolveLink(n.inputs[name]);
    if (l && inOrder.has(l.node) && (state.get(l.node) === 2)) {
      return { expr: `v_${sid(l.node)}_${l.out}`, kind: outKind(l.node, l.out) };
    }
    if (inp.kind === "uv") return { expr: "uv", kind: "uv" };
    const u = `u_${sid(n.id)}_i_${name}`;
    decls.push(`uniform vec3 ${u};`);
    specs.push({ name: u, nodeId: n.id, scope: "input", key: name, kind: "vec3" });
    return { expr: u, kind: inp.kind };
  };
  const asFloat = (e: { expr: string; kind: SocketKind }) => (e.kind === "color" ? `lum(${e.expr})` : `${e.expr}.x`);
  let animated = false;

  for (const n of order) {
    const d = NODE_DEFS[n.type];
    if (n.type === "output") continue;
    if (n.type === "time") animated = true;
    const s = sid(n.id);
    const i: Record<string, string> = {};
    const fmap: Record<string, string> = {};
    for (const inp of d.inputs) {
      // безопасность от циклов: связь допустима только если источник уже вычислен
      const e = exprOf(n, inp.name);
      i[inp.name] = e.expr;
      fmap[inp.name] = asFloat(e);
    }
    const p: Record<string, string> = {};
    for (const pd of d.params) {
      const name = `u_${s}_${pd.name}`;
      p[pd.name] = name;
      if (pd.type === "color") {
        decls.push(`uniform vec3 ${name};`);
        specs.push({ name, nodeId: n.id, scope: "param", key: pd.name, kind: "vec3" });
      } else if (pd.type === "ramp") {
        decls.push(`uniform vec4 ${name}[${RAMP_MAX}];`, `uniform float ${name}_n;`);
        specs.push({ name, nodeId: n.id, scope: "param", key: pd.name, kind: "ramp" });
      } else {
        decls.push(`uniform float ${name};`);
        specs.push({ name, nodeId: n.id, scope: "param", key: pd.name, kind: "float" });
      }
    }
    const o: Record<string, string> = {};
    for (const od of d.outputs) {
      o[od.name] = `v_${s}_${od.name}`;
      body.push(`vec3 ${o[od.name]} = vec3(0.0);`);
    }
    const code = d.emit({ id: n.id, i, p, o, f: (name) => fmap[name], seed: p.seed ? `uint(${p.seed}+0.5)` : "0u" });
    body.push(`// ${n.type} ${n.id}\n{${code}\n}`);
  }

  const header = `precision highp float;\nprecision highp int;\nin vec2 vUv;\n`;
  // uniform времени — только для анимированных графов: статичные шейдеры не меняются.
  if (animated) decls.push(`uniform float uTime;`);
  let outputs: string;
  let tail: string;
  if (opts.preview) {
    const pn = map.get(opts.preview.node);
    const pd = pn && NODE_DEFS[pn.type];
    let ex = "vec3(0.0)";
    if (pn && pd && pd.outputs.length) {
      const out = pd.outputs.find((x) => x.name === opts.preview!.out) ?? pd.outputs[0];
      ex = `v_${sid(pn.id)}_${out.name}`;
    }
    outputs = `layout(location = 0) out vec4 oColor;\n`;
    tail = `oColor = vec4(${ex}, 1.0);`;
  } else {
    outputs =
      `layout(location = 0) out vec4 oColor;\nlayout(location = 1) out vec4 oORM;\nlayout(location = 2) out vec4 oTrans;\nlayout(location = 3) out vec4 oEmit;\nlayout(location = 4) out vec4 oHeight;\n`;
    const g = (name: string) => exprOf(outNode, name);
    const c = g("color"), r = g("roughness"), m = g("metalness"), h = g("height"), a = g("ao"), e = g("emission"), t = g("transmission"), th = g("thickness");
    tail = `
      oColor = vec4(max(${c.expr}, 0.0), 1.0);
      oORM = vec4(clamp(${asFloat(a)}, 0.0, 1.0), clamp(${asFloat(r)}, 0.02, 1.0), clamp(${asFloat(m)}, 0.0, 1.0), 1.0);
      oTrans = vec4(clamp(${asFloat(t)}, 0.0, 1.0), max(${asFloat(th)}, 0.0), 0.0, 1.0);
      oEmit = vec4(max(${e.expr}, 0.0), 1.0);
      oHeight = vec4(${asFloat(h)}, 0.0, 0.0, 1.0);`;
  }

  const fragment = `${header}${outputs}${GLSL_LIB}\n${decls.join("\n")}\nvoid main(){\n  vec3 uv = vec3(vUv, 0.0);\n${body.join("\n")}\n${tail}\n}\n`;
  return { fragment, specs, animated, error: undefined };
}

// ---------- значения uniform ----------
export type UniformValue = number | [number, number, number] | { data: number[]; n: number };

export function readUniform(spec: UniformSpec, node: NodeInstance | undefined): UniformValue {
  const d = node && NODE_DEFS[node.type];
  if (!node || !d) return spec.kind === "float" ? 0 : spec.kind === "vec3" ? [0, 0, 0] : { data: new Array(RAMP_MAX * 4).fill(0), n: 1 };
  if (spec.scope === "input") {
    const def = d.inputs.find((x) => x.name === spec.key);
    let v: InputValue | undefined = node.inputs[spec.key];
    if (isLink(v) || v === undefined) v = def?.def ?? 0;
    if (typeof v === "number") return [v, v, v];
    if (typeof v === "string") return hexToLinear(v);
    return [0, 0, 0];
  }
  const pd = d.params.find((x) => x.name === spec.key)!;
  const raw = node.params[spec.key] ?? pd.def;
  if (spec.kind === "float") return typeof raw === "boolean" ? (raw ? 1 : 0) : typeof raw === "number" ? raw : 0;
  if (spec.kind === "vec3") return typeof raw === "string" ? hexToLinear(raw) : [0, 0, 0];
  const stops = (Array.isArray(raw) ? (raw as RampStop[]) : (pd.def as RampStop[])).slice().sort((a, b) => a.pos - b.pos).slice(0, RAMP_MAX);
  const data = new Array(RAMP_MAX * 4).fill(0);
  stops.forEach((s, i) => {
    const [r, g, b] = hexToLinear(s.color);
    data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = s.pos;
  });
  for (let i = stops.length; i < RAMP_MAX; i++) data[i * 4 + 3] = 2;
  return { data, n: Math.max(stops.length, 1) };
}
