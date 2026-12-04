import { Mat } from "../builder";
import type { MaterialDoc } from "../types";

interface MetalOpts {
  brushed?: boolean;
  rough: [number, number];
  coat?: number;
  irid?: number;
  tone?: [string, string];
}

function metal(id: string, name: string, color: string, o: MetalOpts): MaterialDoc {
  const g = new Mat(id, name, "Металл");
  const micro = g.n("noise", { scaleX: 220, scaleY: 220, octaves: 3, seed: 3 }, {}, "micro");
  const smudge = g.n("noise", { scaleX: 4, scaleY: 4, octaves: 5, seed: 8 }, {}, "smudge");
  let rough, height, tint;
  if (o.brushed) {
    const brush = g.n("noise", { scaleX: 2, scaleY: 480, octaves: 3, gain: 0.6, seed: 5 }, {}, "brush");
    const brush2 = g.n("noise", { scaleX: 3, scaleY: 190, octaves: 2, seed: 12 }, {}, "brush2");
    const sc = g.n("scratches", { density: 14, lines: 2, length: 0.9, width: 0.004, angle: 0, spread: 24, seed: 4 }, {}, "scratches");
    const b = g.mix(brush, brush2, 0.4, 0, "brushmix");
    tint = g.levels(b, 0.3, 0.7, 1, "tint", { outMin: 0.82, outMax: 1.06 });
    const r0 = g.levels(b, 0.3, 0.7, 1, "r0", { outMin: o.rough[0], outMax: o.rough[1] });
    rough = g.mix(r0, sc, 0.18, 4, "rough");
    height = g.mix(b, sc, 0.5, 5, "height");
    g.phys({ anisotropy: 0.85, anisotropyRotation: 0, relief: 0.003 });
  } else {
    tint = g.levels(smudge, 0.3, 0.7, 1, "tint", { outMin: 0.94, outMax: 1.03 });
    const r0 = g.levels(smudge, 0.3, 0.7, 1, "r0", { outMin: o.rough[0], outMax: o.rough[1] });
    rough = g.mix(r0, micro, 0.1, 4, "rough");
    height = g.mix(smudge, micro, 0.3, 0, "height");
    g.phys({ relief: 0.0007 });
  }
  const base = o.tone ? g.ramp(tint, [[0.8, o.tone[0]], [1.06, o.tone[1]]], 1, "tone") : g.mix(color, tint, 1, 1, "tonemul");
  g.phys({ clearcoat: o.coat ?? 0, iridescence: o.irid ?? 0, iridescenceIOR: 2, iridescenceThicknessMax: 650 });
  return g.out({ color: base, roughness: rough, metalness: 1, height });
}

const hammered = (): MaterialDoc => {
  const g = new Mat("metal_hammered_copper", "Медь чеканная", "Металл");
  const wp = g.n("warp", { scaleX: 5, scaleY: 5, strength: 0.012, seed: 4 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 13, scaleY: 13, jitter: 0.9, facet: 0.7, seed: 9 }, { uv: wp }, "dimples");
  const dimple = g.math(12, vor.o("f1"), 0.75, false, "dimple");
  const height = g.mix(dimple, vor.o("facet"), 0.5, 0, "height");
  const tone = g.levels(vor.o("cell"), 0, 1, 1, "cellTone", { outMin: 0.78, outMax: 1.05 });
  const ox = g.n("noise", { scaleX: 5, scaleY: 5, octaves: 5, seed: 31 }, { uv: wp }, "patina");
  const copper = g.mix("#f0a07a", tone, 1, 1, "copper");
  const color = g.mix(copper, "#5a9c8a", g.levels(ox, 0.6, 0.8, 1, "patinamask", { outMax: 0.55 }), 0, "oxide");
  const rough = g.levels(vor.o("f1"), 0, 0.7, 1, "rough", { outMin: 0.2, outMax: 0.38 });
  g.phys({ relief: 0.05, autoAO: 0.8 });
  g.vary({ "dimples.scaleX": [6, 13], "dimples.scaleY": [6, 13], "patina.seed": [1, 999] });
  return g.out({ color, roughness: rough, metalness: g.levels(g.levels(ox, 0.6, 0.8, 1, "pm2"), 0, 1, 1, "metalness", { outMin: 1, outMax: 0.3 }), height });
};

const rust = (): MaterialDoc => {
  const g = new Mat("metal_rust", "Ржавая сталь", "Металл");
  const big = g.n("noise", { scaleX: 4, scaleY: 4, octaves: 6, gain: 0.55, seed: 2 }, {}, "big");
  const mid = g.n("noise", { scaleX: 14, scaleY: 14, octaves: 5, seed: 6 }, {}, "mid");
  const fine = g.n("noise", { scaleX: 130, scaleY: 130, octaves: 4, seed: 8 }, {}, "fine");
  const pv = g.n("voronoi", { scaleX: 44, scaleY: 44, jitter: 1, seed: 11 }, {}, "pitcells");
  const rm = g.levels(g.mix(big, fine, 0.12, 0, "rmix"), 0.45, 0.62, 1, "rustmask");
  const pits = g.math(2, g.levels(pv.o("f1"), 0.28, 0.08, 1, "pitshape"), rm, false, "pits");
  const steel = g.ramp(fine, [[0.25, "#5b5d60"], [0.7, "#8a8c8f"]], 1, "steel");
  const rustC = g.ramp(g.mix(fine, mid, 0.5, 0, "rt"), [[0.15, "#2d1308"], [0.4, "#7a3412"], [0.65, "#a94c1b"], [0.9, "#cf6e2d"]], 1, "rustcolor");
  const color = g.mix(steel, rustC, rm, 0, "colormix");
  const metalness = g.levels(rm, 0, 1, 1, "metalness", { outMin: 1, outMax: 0.1 });
  const rough = g.mix(g.levels(rm, 0, 1, 1, "r0", { outMin: 0.38, outMax: 0.92 }), fine, 0.15, 0, "rough");
  const height = g.mix(g.mix(fine, rm, 0.6, 0, "h0"), pits, 0.5, 5, "height");
  g.phys({ relief: 0.08, autoAO: 1.5 });
  return g.out({ color, roughness: rough, metalness, height, ao: g.levels(pits, 0, 1, 1, "ao", { outMin: 1, outMax: 0.4 }) });
};

const castIron = (): MaterialDoc => {
  const g = new Mat("metal_cast_iron", "Чугун", "Металл");
  const mid = g.n("noise", { scaleX: 20, scaleY: 20, octaves: 5, seed: 3 }, {}, "mid");
  const fine = g.n("noise", { scaleX: 190, scaleY: 190, octaves: 3, seed: 5 }, {}, "fine");
  // id "pores" занят математической нодой ниже — дубликат id ломал ссылки (цикл в GLSL)
  const pv = g.n("voronoi", { scaleX: 60, scaleY: 60, jitter: 1, seed: 6 }, {}, "poresv");
  const pores = g.math(2, g.levels(pv.o("f1"), 0.25, 0.1, 1, "poreshape"), g.levels(g.n("noise", { scaleX: 9, scaleY: 9, seed: 7 }, {}, "poresel"), 0.5, 0.6, 1, "sel"), false, "pores");
  const t = g.mix(mid, fine, 0.4, 0, "tone");
  const color = g.ramp(t, [[0.2, "#2f3032"], [0.5, "#3f4144"], [0.8, "#55575b"]], 1, "iron");
  const height = g.mix(g.mix(mid, fine, 0.5, 0, "h"), pores, 0.4, 5, "height");
  const rough = g.levels(fine, 0.3, 0.7, 1, "rough", { outMin: 0.5, outMax: 0.72 });
  g.phys({ relief: 0.05, autoAO: 1 });
  return g.out({ color, roughness: rough, metalness: 1, height });
};

const carbon = (): MaterialDoc => {
  const g = new Mat("metal_carbon", "Карбон (саржа)", "Металл");
  const wv = g.n("weave", { n: 40, pattern: 1, round: 0.7, seed: 3 }, {}, "twill");
  const fib = g.n("noise", { scaleX: 200, scaleY: 40, octaves: 3, seed: 5 }, {}, "fibers");
  const t = g.mix(g.mix(wv.o("thread"), wv.o("ao"), 0.6, 0, "t1"), fib, 0.25, 0, "tone");
  const base = g.ramp(t, [[0, "#040405"], [0.55, "#101012"], [1, "#35353b"]], 1, "carbon");
  const lightK = g.levels(wv.o("top"), 0, 1, 1, "toplight", { outMin: 0.7, outMax: 1.25 });
  const color = g.mix(base, lightK, 1, 1, "lit");
  const ao = g.levels(wv.o("ao"), 0, 1, 1, "ao", { outMin: 0.4, outMax: 1 });
  g.phys({ relief: 0.02, clearcoat: 0.6, clearcoatRoughness: 0.05 });
  g.vary({ "twill.n": [28, 64] });
  return g.out({ color, roughness: 0.32, metalness: 0, height: wv.o("height"), ao });
};

export const metalPresets: (() => MaterialDoc)[] = [
  () => metal("metal_chrome", "Хром", "#f1f1f4", { rough: [0.03, 0.1] }),
  () => metal("metal_steel_brushed", "Сталь шлифованная", "#a9acb0", { brushed: true, rough: [0.26, 0.42] }),
  () => metal("metal_aluminum", "Алюминий шлифованный", "#c4c7ca", { brushed: true, rough: [0.22, 0.36] }),
  () => metal("metal_gold", "Золото полированное", "#ffd98a", { rough: [0.06, 0.16] }),
  () => metal("metal_gold_satin", "Золото сатин", "#f5cd7b", { brushed: true, rough: [0.28, 0.42] }),
  () => metal("metal_brass", "Латунь шлифованная", "#e7c777", { brushed: true, rough: [0.25, 0.4] }),
  () => metal("metal_copper", "Медь полированная", "#f0a07a", { rough: [0.08, 0.2] }),
  () => metal("metal_titanium", "Титан (побежалость)", "#b9b5ae", { brushed: true, rough: [0.22, 0.36], irid: 0.55 }),
  hammered, rust, castIron, carbon,
];
