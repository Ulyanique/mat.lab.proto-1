import { Mat } from "../builder";
import type { MaterialDoc } from "../types";

const bricks = (): MaterialDoc => {
  const g = new Mat("build_bricks", "Кирпичная кладка", "Строительные");
  const b = g.n("bricks", { cols: 5, rows: 14, mortar: 0.016, soft: 0.003, bevel: 0.014, stagger: 1, seed: 4 }, {}, "bricks");
  const n = g.n("noise", { scaleX: 30, scaleY: 30, octaves: 5, seed: 6 }, {}, "noise");
  const fine = g.n("noise", { scaleX: 150, scaleY: 150, octaves: 4, seed: 8 }, {}, "fine");
  const pv = g.n("voronoi", { scaleX: 40, scaleY: 40, jitter: 1, seed: 15 }, {}, "pits");
  const pits = g.math(2, g.levels(pv.o("f1"), 0.25, 0.08, 1, "pitshape"), g.levels(g.n("noise", { scaleX: 12, scaleY: 12, seed: 3 }, {}, "pitsel"), 0.5, 0.6, 1, "psel"), false, "pitmask");
  const brickC = g.ramp(b.o("id"), [[0, "#7c2f1e"], [0.4, "#9b4630"], [0.7, "#b4573d"], [1, "#6e2a1b"]], 1, "brickcolor");
  const m1 = g.mix(brickC, n, 0.4, 9, "soft1");
  const m2 = g.mix(m1, fine, 0.3, 9, "soft2");
  const m3 = g.mix(m2, "#2a1209", g.math(2, pits, 0.7), 0, "pitdark");
  const mortar = g.ramp(fine, [[0.2, "#77746c"], [0.8, "#a8a499"]], 1, "mortarcolor");
  const color = g.mix(mortar, m3, b.o("mask"), 0, "color");
  const bevel = g.levels(b.o("edge"), 0, 1, 0.5, "bevel");
  const hb = g.mix(g.mix(n, fine, 0.4, 0, "h0"), bevel, 0.35, 0, "h1");
  const height = g.mix(g.math(2, hb, 0.4), g.math(0, g.math(2, hb, 0.5), 0.5), b.o("mask"), 0, "height");
  g.phys({ relief: 0.1, autoAO: 1.6 });
  g.vary({ "bricks.cols": [4, 8], "bricks.rows": [10, 20] });
  return g.out({ color, roughness: g.levels(fine, 0.2, 0.8, 1, "rough", { outMin: 0.82, outMax: 1 }), height });
};

const tiles = (): MaterialDoc => {
  const g = new Mat("build_ceramic_tiles", "Керамическая плитка", "Строительные");
  const t = g.n("bricks", { cols: 4, rows: 4, mortar: 0.014, soft: 0.0015, bevel: 0.012, stagger: 0, seed: 3 }, {}, "tiles");
  const n = g.n("noise", { scaleX: 6, scaleY: 6, octaves: 4, seed: 4 }, {}, "cloud");
  const fine = g.n("noise", { scaleX: 140, scaleY: 140, octaves: 3, seed: 5 }, {}, "fine");
  const variation = g.levels(t.o("id"), 0, 1, 1, "tilevar", { outMin: 0.96, outMax: 1.03 });
  const glaze = g.mix(g.mix("#f1efe8", variation, 1, 1, "mulvar"), "#d8d4c8", g.levels(n, 0.4, 0.8, 1, "cloudmask", { outMax: 0.5 }), 0, "glaze");
  const grout = g.ramp(fine, [[0.2, "#85827b"], [0.8, "#a39f97"]], 1, "grout");
  const color = g.mix(grout, glaze, t.o("mask"), 0, "color");
  const rough = g.mix(0.9, g.levels(fine, 0.3, 0.7, 1, "tr", { outMin: 0.05, outMax: 0.12 }), t.o("mask"), 0, "rough");
  const height = g.mix(0.05, g.math(0, g.math(2, g.levels(t.o("edge"), 0, 1, 0.5, "bevel"), 0.3), 0.7), t.o("mask"), 0, "height");
  g.phys({ relief: 0.06, autoAO: 1.2, clearcoat: 1, clearcoatRoughness: 0.04 });
  g.vary({ "tiles.cols": [3, 8], "tiles.rows": [3, 8] });
  return g.out({ color, roughness: rough, height });
};

const linen = (): MaterialDoc => {
  const g = new Mat("fabric_linen", "Лён", "Ткани");
  const w = g.n("weave", { n: 56, pattern: 0, round: 0.7, seed: 4 }, {}, "weave");
  const slubA = g.n("noise", { scaleX: 4, scaleY: 150, octaves: 3, seed: 3 }, {}, "slubs1");
  const slubB = g.n("noise", { scaleX: 150, scaleY: 4, octaves: 3, seed: 6 }, {}, "slubs2");
  const slub = g.mix(slubA, slubB, 0.5, 0, "slub");
  const t = g.mix(g.mix(w.o("thread"), w.o("height"), 0.55, 0, "t0"), slub, 0.35, 0, "tone");
  const color = g.ramp(t, [[0, "#a89a7e"], [0.5, "#cfc2a4"], [1, "#e9dfc8"]], 1, "linen");
  g.phys({ relief: 0.14, autoAO: 1, sheen: 0.6, sheenColor: "#fff3dc", sheenRoughness: 0.6 });
  g.vary({ "weave.n": [36, 80] });
  return g.out({ color, roughness: g.levels(slub, 0.2, 0.8, 1, "rough", { outMin: 0.85, outMax: 1 }), height: g.mix(w.o("height"), slub, 0.25, 0, "height"), ao: g.levels(w.o("ao"), 0, 1, 1, "ao", { outMin: 0.55, outMax: 1 }) });
};

const denim = (): MaterialDoc => {
  const g = new Mat("fabric_denim", "Джинса", "Ткани");
  const w = g.n("weave", { n: 64, pattern: 1, round: 0.7, seed: 8 }, {}, "twill");
  const fib = g.n("noise", { scaleX: 200, scaleY: 200, octaves: 3, seed: 2 }, {}, "fibers");
  const fade = g.n("noise", { scaleX: 5, scaleY: 5, octaves: 5, seed: 9 }, {}, "wear");
  const blend = g.levels(w.o("top"), 0, 1, 1, "weftamount", { outMin: 0, outMax: 0.45 });
  const base = g.mix("#1b3868", "#a3b6d2", blend, 0, "warpweft");
  const th = g.levels(w.o("thread"), 0, 1, 1, "threadvar", { outMin: 0.85, outMax: 1.12 });
  const faded = g.mix(g.mix(base, th, 1, 1, "multhread"), "#6f8bb6", g.levels(fade, 0.45, 0.75, 1, "wearmask", { outMax: 0.45 }), 0, "faded");
  const color = g.mix(faded, fib, 0.15, 9, "fibermix");
  g.phys({ relief: 0.18, autoAO: 1, sheen: 0.35, sheenColor: "#8aa0c8", sheenRoughness: 0.6 });
  return g.out({ color, roughness: 1, height: w.o("height"), ao: g.levels(w.o("ao"), 0, 1, 1, "ao", { outMin: 0.5, outMax: 1 }) });
};

const velvet = (): MaterialDoc => {
  const g = new Mat("fabric_velvet", "Бархат", "Ткани");
  const fine = g.n("noise", { scaleX: 220, scaleY: 220, octaves: 3, seed: 2 }, {}, "pile");
  const patch = g.n("noise", { scaleX: 8, scaleY: 8, octaves: 4, seed: 5 }, {}, "patches");
  const color = g.ramp(g.mix(patch, fine, 0.3, 0, "tone"), [[0, "#3a0610"], [0.5, "#6a0d1c"], [1, "#8f1a2c"]], 1, "velvet");
  g.phys({ relief: 0.02, sheen: 1, sheenColor: "#ff7080", sheenRoughness: 0.35 });
  return g.out({ color, roughness: 0.9, height: fine });
};

const rubber = (): MaterialDoc => {
  const g = new Mat("synthetic_rubber", "Резина", "Синтетика");
  const grain = g.n("grain", { res: 1024, seed: 3 }, {}, "grain");
  const n = g.n("noise", { scaleX: 40, scaleY: 40, octaves: 5, seed: 4 }, {}, "noise");
  const sc = g.n("scratches", { density: 10, lines: 2, length: 0.6, width: 0.004, seed: 3 }, {}, "scuffs");
  const color = g.ramp(g.mix(n, grain, 0.3, 0, "tone"), [[0, "#0b0b0c"], [1, "#222224"]], 1, "rubber");
  const rough = g.mix(g.levels(n, 0.3, 0.7, 1, "r0", { outMin: 0.72, outMax: 0.92 }), sc, 0.2, 5, "rough");
  g.phys({ relief: 0.05, autoAO: 0.8 });
  return g.out({ color, roughness: rough, height: g.mix(n, grain, 0.3, 0, "height") });
};

const plasticGloss = (): MaterialDoc => {
  const g = new Mat("synthetic_plastic_glossy", "Пластик глянцевый", "Синтетика");
  const peel = g.n("noise", { scaleX: 70, scaleY: 70, octaves: 3, seed: 3 }, {}, "orangepeel");
  const col = g.n("color", { color: "#d11d2a" }, {}, "basecolor");
  const sc = g.n("scratches", { density: 12, lines: 2, length: 0.5, width: 0.003, seed: 5 }, {}, "micro");
  g.phys({ relief: 0.006, clearcoat: 0.6, clearcoatRoughness: 0.05 });
  g.vary({ "basecolor.color": ["#c81d1d", "#1f5fd1"] });
  return g.out({ color: col, roughness: g.mix(0.12, sc, 0.15, 4, "rough"), height: peel });
};

const plasticMatte = (): MaterialDoc => {
  const g = new Mat("synthetic_plastic_matte", "Пластик матовый", "Синтетика");
  const grain = g.n("grain", { res: 1024, seed: 5 }, {}, "grain");
  const n = g.n("noise", { scaleX: 90, scaleY: 90, octaves: 3, seed: 2 }, {}, "noise");
  const col = g.n("color", { color: "#e6e4de" }, {}, "basecolor");
  g.phys({ relief: 0.035 });
  g.vary({ "basecolor.color": ["#d9d6cd", "#2f6f9a"] });
  return g.out({ color: col, roughness: g.levels(n, 0.3, 0.7, 1, "rough", { outMin: 0.5, outMax: 0.66 }), height: g.mix(n, grain, 0.35, 0, "height") });
};

const pearl = (): MaterialDoc => {
  const g = new Mat("synthetic_pearl", "Жемчуг", "Синтетика");
  const sw = g.n("warp", { scaleX: 2, scaleY: 2, strength: 0.2, octaves: 4, seed: 4 }, {}, "swirlwarp");
  const flow = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 5, seed: 8 }, { uv: sw }, "flow");
  const color = g.ramp(flow, [[0.2, "#f7efe6"], [0.5, "#f0e4ec"], [0.8, "#e6eef2"]], 1, "pearl");
  g.phys({ relief: 0.01, clearcoat: 0.8, clearcoatRoughness: 0.05, iridescence: 1, iridescenceIOR: 1.5, iridescenceThicknessMax: 520 });
  return g.out({ color, roughness: g.levels(flow, 0.3, 0.7, 1, "rough", { outMin: 0.14, outMax: 0.28 }), height: flow });
};

export const manmadePresets: (() => MaterialDoc)[] = [bricks, tiles, linen, denim, velvet, rubber, plasticGloss, plasticMatte, pearl];
