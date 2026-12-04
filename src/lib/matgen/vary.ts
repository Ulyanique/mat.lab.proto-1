import { hexToRgb, rgbToHex } from "./compiler";
import { NODE_DEFS } from "./nodes";
import type { MaterialDoc, ParamValue, PhysicalSettings, RampStop } from "./types";

/** Детерминированный PRNG (mulberry32). */
export function makeRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => {
    const u = Math.max(next(), 1e-9), v = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return { next, gauss, int: (a: number, b: number) => Math.floor(a + next() * (b - a + 1)) };
}
export type Rng = ReturnType<typeof makeRng>;

function rgb2hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = ((g - b) / d + 6) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, mx === 0 ? 0 : d / mx, mx];
}
function hsv2rgb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function jitterColor(hex: string, rng: Rng, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  let [h, s, v] = rgb2hsv(r, g, b);
  h = (h + rng.gauss() * 0.012 * amount + 1) % 1;
  s = clamp(s * (1 + rng.gauss() * 0.08 * amount), 0, 1);
  v = clamp(v * (1 + rng.gauss() * 0.1 * amount), 0, 1);
  const o = hsv2rgb(h, s, v);
  return rgbToHex(o[0], o[1], o[2]);
}
export function lerpColor(a: string, b: string, t: number): string {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}

export function cloneDoc<T>(d: T): T {
  return JSON.parse(JSON.stringify(d));
}

function sampleRange(r: [number | string, number | string], rng: Rng): number | string {
  if (typeof r[0] === "string" && typeof r[1] === "string") return lerpColor(r[0], r[1], rng.next());
  const a = Number(r[0]), b = Number(r[1]);
  return a + (b - a) * rng.next();
}

/** Случайная вариация материала: новые seed'ы + небольшие отклонения параметров. */
export function varyDoc(src: MaterialDoc, rng: Rng, amount = 1): MaterialDoc {
  const doc = cloneDoc(src);
  const vr = doc.vary ?? {};
  for (const n of doc.nodes) {
    const def = NODE_DEFS[n.type];
    if (!def || n.type === "output") continue;
    for (const pd of def.params) {
      const key = `${n.id}.${pd.name}`;
      const cur = n.params[pd.name] as ParamValue;
      if (vr[key]) {
        const v = sampleRange(vr[key], rng);
        n.params[pd.name] = pd.type === "int" ? Math.round(Number(v)) : (v as ParamValue);
        continue;
      }
      if (pd.type === "seed") {
        n.params[pd.name] = rng.int(1, 99999);
      } else if (pd.type === "float" && pd.vary && typeof cur === "number") {
        const range = (pd.max ?? 1) - (pd.min ?? 0);
        n.params[pd.name] = clamp(cur + rng.gauss() * range * pd.vary * amount * 0.5, pd.min ?? -1e9, pd.max ?? 1e9);
      } else if (pd.type === "int" && pd.vary && typeof cur === "number") {
        n.params[pd.name] = clamp(Math.round(cur * (1 + rng.gauss() * pd.vary * amount)), pd.min ?? 1, pd.max ?? 1e9);
      } else if (pd.type === "color" && pd.vary && typeof cur === "string") {
        n.params[pd.name] = jitterColor(cur, rng, amount);
      } else if (pd.type === "ramp" && Array.isArray(cur)) {
        const last = cur.length - 1;
        n.params[pd.name] = (cur as RampStop[]).map((s, i) => ({
          pos: i === 0 || i === last ? s.pos : clamp(s.pos + rng.gauss() * 0.025 * amount, 0.001, 0.999),
          color: jitterColor(s.color, rng, amount),
        }));
      }
    }
    for (const [k, v] of Object.entries(n.inputs)) {
      const key = `${n.id}.${k}`;
      if (vr[key]) {
        n.inputs[k] = sampleRange(vr[key], rng) as number | string;
      } else if (typeof v === "number" && v !== 0) n.inputs[k] = v * (1 + rng.gauss() * 0.07 * amount);
      else if (typeof v === "string") n.inputs[k] = jitterColor(v, rng, amount * 0.6);
    }
  }
  for (const [k, r] of Object.entries(vr)) {
    if (!k.startsWith("phys.")) continue;
    const pk = k.slice(5) as keyof PhysicalSettings;
    (doc.phys as unknown as Record<string, number | string>)[pk] = sampleRange(r, rng);
  }
  return doc;
}
