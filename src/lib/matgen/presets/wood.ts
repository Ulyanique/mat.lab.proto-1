import { Mat, type Ref } from "../builder";
import type { MaterialDoc } from "../types";

interface WoodOpts {
  id: string;
  name: string;
  ring: number;
  ringWarp: number;
  warp?: number;
  fiberSx: number;
  colors: [number, string][];
  pore: string;
  poreAmt: number;
  rough: [number, number];
  coat?: number;
  ringMix?: number;
  seed?: number;
}

function woodNodes(g: Mat, o: WoodOpts, uv?: Ref) {
  const inp: Record<string, Ref> = uv ? { uv } : {};
  const w = g.n("warp", { scaleX: 2, scaleY: 3, octaves: 3, strength: o.warp ?? 0.05, seed: o.seed ?? 7 }, inp, "warp");
  const low = g.n("noise", { scaleX: 2, scaleY: 3, octaves: 3, seed: (o.seed ?? 7) + 5 }, { uv: w }, "lowfreq");
  const rings = g.n("stripes", { freqX: o.ring * 2, freqY: 0, profile: 1, warp: o.ringWarp * 0.5 }, { uv: w, offset: low }, "rings");
  const fib = g.n("noise", { scaleX: o.fiberSx, scaleY: 2, octaves: 4, gain: 0.6, seed: (o.seed ?? 7) + 9 }, { uv: w }, "fibers");
  const pores = g.n("noise", { scaleX: Math.round(o.fiberSx * 1.6), scaleY: 44, octaves: 2, seed: (o.seed ?? 7) + 13 }, { uv: w }, "pores");
  const poreM = g.levels(pores, 0.58, 0.78, 1, "poremask", { outMax: o.poreAmt * 0.7 });
  const t = g.mix(rings, fib, o.ringMix ?? 0.18, 0, "tone");
  const base = g.ramp(t, o.colors, 0, "woodramp");
  const color = g.mix(base, o.pore, poreM, 0, "colorpores");
  const rough = g.levels(fib, 0.3, 0.7, 1, "rough", { outMin: o.rough[0], outMax: o.rough[1] });
  const h0 = g.math(2, t, 0.6);
  const height = g.mix(h0, poreM, 0.6, 5, "height");
  const ao = g.levels(pores, 0.5, 0.9, 1, "ao", { outMin: 1, outMax: 0.55 });
  return { color, rough, height, ao };
}

function wood(o: WoodOpts): MaterialDoc {
  const g = new Mat(o.id, o.name, "Дерево");
  const w = woodNodes(g, o);
  g.phys({ relief: 0.025, autoAO: 0.6, clearcoat: o.coat ?? 0.12, clearcoatRoughness: 0.35, specular: 0.7 });
  g.vary({ "rings.freqX": [Math.max(6, o.ring * 2 - 5), o.ring * 2 + 8], "rings.warp": [o.ringWarp * 0.6, o.ringWarp * 1.5] });
  return g.out({ color: w.color, roughness: w.rough, height: w.height, ao: w.ao });
}

const oak = () =>
  wood({
    id: "wood_oak", name: "Дуб", ring: 9, ringWarp: 3, fiberSx: 90,
    colors: [[0, "#b88a56"], [0.55, "#a67a47"], [0.9, "#7a512a"], [1, "#5a3a20"]],
    pore: "#3b2412", poreAmt: 0.55, rough: [0.45, 0.7],
  });
const walnut = () =>
  wood({
    id: "wood_walnut", name: "Орех", ring: 7, ringWarp: 4, fiberSx: 110, seed: 21,
    colors: [[0, "#5b3b26"], [0.5, "#4a2e1d"], [0.9, "#2e1a10"], [1, "#1f110a"]],
    pore: "#150a05", poreAmt: 0.6, rough: [0.35, 0.6], coat: 0.3,
  });
const pine = () =>
  wood({
    id: "wood_pine", name: "Сосна", ring: 5, ringWarp: 5, warp: 0.08, fiberSx: 70, seed: 33,
    colors: [[0, "#efd29b"], [0.6, "#e3be80"], [0.88, "#c28f4c"], [1, "#a8702f"]],
    pore: "#a77a42", poreAmt: 0.35, rough: [0.55, 0.8], coat: 0, ringMix: 0.2,
  });
const mahogany = () =>
  wood({
    id: "wood_mahogany", name: "Красное дерево", ring: 6, ringWarp: 2.5, fiberSx: 130, seed: 44,
    colors: [[0, "#9a4a2c"], [0.5, "#843a20"], [0.9, "#5a2412"], [1, "#43180c"]],
    pore: "#2a0e06", poreAmt: 0.5, rough: [0.3, 0.55], coat: 0.5,
  });
const ebony = () =>
  wood({
    id: "wood_ebony", name: "Эбен", ring: 10, ringWarp: 1.5, fiberSx: 140, seed: 55,
    colors: [[0, "#2b2421"], [0.6, "#1d1816"], [1, "#0e0b0a"]],
    pore: "#050403", poreAmt: 0.5, rough: [0.25, 0.45], coat: 0.6,
  });
const birch = () =>
  wood({
    id: "wood_birch", name: "Берёза", ring: 14, ringWarp: 2, fiberSx: 100, seed: 66,
    colors: [[0, "#efe0c0"], [0.7, "#e3cfa6"], [1, "#c9ae7e"]],
    pore: "#b99965", poreAmt: 0.4, rough: [0.5, 0.75], coat: 0.05, ringMix: 0.25,
  });

const parquet = (): MaterialDoc => {
  const g = new Mat("wood_planks", "Дубовый паркет", "Дерево");
  const boards = g.n("bricks", { cols: 4, rows: 2, mortar: 0.003, soft: 0.0015, bevel: 0.006, stagger: 1, seed: 11 }, {}, "boards");
  // глобальный UV, случайно сдвинутый для каждой доски
  const shifted = g.n("uvOffset", { ax: 7.3, ay: 4.1, bias: 0 }, { value: boards.o("id") }, "boardshift");
  const w = woodNodes(
    g,
    {
      id: "", name: "", ring: 4, ringWarp: 3, fiberSx: 60,
      colors: [[0, "#c8a06b"], [0.55, "#b78a54"], [0.9, "#8b5d32"], [1, "#6a4425"]],
      pore: "#3b2412", poreAmt: 0.6, rough: [0.4, 0.65],
    },
    shifted,
  );
  const brightness = g.levels(boards.o("id"), 0, 1, 1, "boardbright", { outMin: 0.78, outMax: 1.15 });
  const tinted = g.mix(w.color, brightness, 1, 1, "boardmul");
  const color = g.mix("#120c07", tinted, boards.o("mask"), 0, "gapcolor");
  const bev = g.levels(boards.o("edge"), 0, 1, 0.6, "bevel");
  const height = g.mix(w.height, bev, 0.55, 0, "hmix");
  const ao = g.mix("#303030", w.ao, boards.o("mask"), 0, "gapao");
  g.phys({ relief: 0.02, autoAO: 0.8, clearcoat: 0.25, clearcoatRoughness: 0.3 });
  g.vary({ "boards.cols": [3, 6] });
  return g.out({ color, roughness: w.rough, height, ao });
};

const charred = (): MaterialDoc => {
  const g = new Mat("wood_charred", "Обугленное дерево", "Дерево");
  const warp = g.n("warp", { scaleX: 3, scaleY: 6, strength: 0.03 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 9, scaleY: 22, jitter: 0.85, seed: 5 }, { uv: warp }, "blocks");
  const n = g.n("noise", { scaleX: 40, scaleY: 90, octaves: 5, mode: 1, seed: 9 }, { uv: warp }, "grainy");
  const crack = g.levels(vor.o("edge"), 0.16, 0.0, 1, "cracks");
  const glowN = g.n("noise", { scaleX: 5, scaleY: 8, octaves: 4, seed: 3 }, { uv: warp }, "glownoise");
  const glow = g.math(2, crack, g.levels(glowN, 0.35, 0.7, 1, "glowshape"), false, "glowmask");
  const emission = g.ramp(glow, [[0, "#000000"], [0.15, "#3a0600"], [0.5, "#d33a00"], [0.85, "#ff9a1a"], [1, "#ffe08a"]], 0, "ember");
  const sheen = g.levels(vor.o("facet"), 0.2, 0.8, 1, "facetlight");
  const mixT = g.mix(n, sheen, 0.4, 0, "tone");
  const base = g.ramp(mixT, [[0, "#050505"], [0.5, "#0f0d0c"], [0.85, "#27231f"], [1, "#4a4540"]], 0, "charcolor");
  const color = g.mix(base, "#000000", crack, 0, "crackdark");
  const rough = g.levels(n, 0.2, 0.8, 1, "rough", { outMin: 0.55, outMax: 0.95 });
  const height = g.mix(g.levels(vor.o("edge"), 0, 0.5, 0.7, "blockh"), n, 0.25, 0, "hmix");
  g.phys({ relief: 0.16, autoAO: 1.6, emissiveIntensity: 2.2 });
  g.vary({ "phys.emissiveIntensity": [0.8, 4] });
  return g.out({ color, roughness: rough, height, emission });
};

export const woodPresets: (() => MaterialDoc)[] = [oak, walnut, pine, mahogany, ebony, birch, parquet, charred];
