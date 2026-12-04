import { Mat } from "../builder";
import type { MaterialDoc } from "../types";

const clearGlass = (): MaterialDoc => {
  const g = new Mat("glass_clear", "Стекло прозрачное", "Стекло и жидкости");
  const wob = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 3, seed: 4 }, {}, "wobble");
  const fine = g.n("noise", { scaleX: 120, scaleY: 120, octaves: 2, seed: 5 }, {}, "fine");
  const smudge = g.levels(g.n("noise", { scaleX: 5, scaleY: 5, octaves: 4, seed: 9 }, {}, "smudgenoise"), 0.45, 0.7, 1, "smudge", { outMin: 0.0, outMax: 0.08 });
  g.phys({ transmission: 1, ior: 1.52, thickness: 1.2, attenuationColor: "#d8f0e6", attenuationDistance: 3, dispersion: 0.35, relief: 0.0015 });
  g.vary({ "phys.attenuationDistance": [1.5, 6], "phys.attenuationColor": ["#e6f5ee", "#c9ebe0"] });
  return g.out({ color: "#ffffff", roughness: smudge, height: g.mix(wob, fine, 0.1, 0, "height") });
};

const frosted = (): MaterialDoc => {
  const g = new Mat("glass_frosted", "Стекло матовое", "Стекло и жидкости");
  const fine = g.n("noise", { scaleX: 200, scaleY: 200, octaves: 3, seed: 3 }, {}, "fine");
  const blot = g.n("noise", { scaleX: 6, scaleY: 6, octaves: 4, seed: 5 }, {}, "blotches");
  const grain = g.n("grain", { res: 1024, seed: 7 }, {}, "grain");
  const rough = g.levels(g.mix(blot, fine, 0.4, 0, "rmix"), 0.25, 0.75, 1, "rough", { outMin: 0.32, outMax: 0.52 });
  g.phys({ transmission: 1, ior: 1.5, thickness: 1.2, attenuationColor: "#e9f4f0", attenuationDistance: 3, relief: 0.02 });
  g.vary({ "phys.thickness": [0.8, 1.6] });
  return g.out({ color: "#ffffff", roughness: rough, height: g.mix(fine, grain, 0.3, 0, "height") });
};

const bottle = (): MaterialDoc => {
  const g = new Mat("glass_bottle_green", "Стекло бутылочное", "Стекло и жидкости");
  const wob = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 4, seed: 11 }, {}, "wobble");
  const bub = g.n("voronoi", { scaleX: 22, scaleY: 22, jitter: 1, seed: 6 }, {}, "bubbles");
  const radius = g.levels(bub.o("cell"), 0, 1, 1, "radius", { outMin: 0.08, outMax: 0.3 });
  const sel = g.levels(bub.o("cell"), 0.8, 0.82, 1, "sparse");
  const dome = g.math(2, g.math(12, bub.o("f1"), radius, false, "dome"), sel, false, "bubbleh");
  g.phys({ transmission: 1, ior: 1.52, thickness: 1.4, attenuationColor: "#2f9a45", attenuationDistance: 0.5, relief: 0.02, dispersion: 0.2 });
  g.vary({ "phys.attenuationColor": ["#1f7a3a", "#5aa84a"], "phys.attenuationDistance": [0.25, 0.9] });
  return g.out({ color: "#f0fff2", roughness: 0.02, height: g.mix(wob, dome, 0.5, 0, "height") });
};

const reeded = (): MaterialDoc => {
  const g = new Mat("glass_reeded", "Стекло рифлёное", "Стекло и жидкости");
  const st = g.n("stripes", { freqX: 18, freqY: 0, profile: 0, warp: 0 }, {}, "flutes");
  const wob = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 3, seed: 2 }, {}, "wobble");
  g.phys({ transmission: 1, ior: 1.5, thickness: 1.0, attenuationColor: "#dff0ea", attenuationDistance: 3, relief: 0.35 });
  g.vary({ "flutes.freqX": [10, 30] });
  return g.out({ color: "#ffffff", roughness: 0.03, height: g.mix(st, wob, 0.05, 0, "height") });
};

const hammeredGlass = (): MaterialDoc => {
  const g = new Mat("glass_hammered", "Стекло узорчатое", "Стекло и жидкости");
  const wp = g.n("warp", { scaleX: 4, scaleY: 4, strength: 0.01, seed: 2 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 7, scaleY: 7, jitter: 0.85, facet: 0.8, seed: 8 }, { uv: wp }, "cells");
  const dome = g.math(12, vor.o("f1"), 0.8, false, "dome");
  g.phys({ transmission: 1, ior: 1.5, thickness: 1.2, attenuationColor: "#e6f2ee", attenuationDistance: 3, relief: 0.28 });
  g.vary({ "cells.scaleX": [5, 12], "cells.scaleY": [5, 12] });
  return g.out({ color: "#ffffff", roughness: 0.04, height: g.mix(dome, vor.o("facet"), 0.35, 0, "height") });
};

const crystal = (): MaterialDoc => {
  const g = new Mat("glass_crystal", "Хрусталь", "Стекло и жидкости");
  const vor = g.n("voronoi", { scaleX: 4, scaleY: 4, jitter: 0.85, facet: 1.6, seed: 5 }, {}, "facets");
  g.phys({ transmission: 1, ior: 2.0, thickness: 1.6, attenuationColor: "#ffffff", attenuationDistance: 0, dispersion: 5, relief: 0.6, specular: 1 });
  g.vary({ "facets.scaleX": [3, 7], "facets.scaleY": [3, 7] });
  return g.out({ color: "#ffffff", roughness: 0.0, height: vor.o("facet") });
};

const bubble = (): MaterialDoc => {
  const g = new Mat("glass_soap_bubble", "Мыльный пузырь", "Стекло и жидкости");
  const sw = g.n("warp", { scaleX: 2, scaleY: 2, strength: 0.25, octaves: 4, seed: 4 }, {}, "swirlwarp");
  const flow = g.n("stripes", { freqX: 1, freqY: 2, profile: 0, warp: 3 }, { uv: sw, offset: g.n("noise", { scaleX: 3, scaleY: 3, octaves: 4, seed: 9 }, { uv: sw }, "flownoise") }, "flow");
  const tint = g.ramp(flow, [[0, "#ffe4f2"], [0.35, "#e4fff6"], [0.65, "#e6eaff"], [1, "#fff6dc"]], 1, "pastel");
  g.phys({ transmission: 1, ior: 1.05, thickness: 0.06, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessMax: 900, relief: 0.01, specular: 1 });
  return g.out({ color: tint, roughness: 0.0, height: flow });
};

const water = (): MaterialDoc => {
  const g = new Mat("liquid_water", "Вода (рябь)", "Стекло и жидкости");
  const w = g.n("waves", { count: 10, freq: 34, gain: 0.74, sharp: 0.25, seed: 3 }, {}, "waves");
  const r = g.n("noise", { scaleX: 24, scaleY: 24, octaves: 4, seed: 6 }, {}, "ripples");
  g.phys({ transmission: 1, ior: 1.333, thickness: 1.4, attenuationColor: "#6cc3de", attenuationDistance: 1.6, relief: 0.014, dispersion: 0.1 });
  g.vary({ "waves.freq": [18, 60], "waves.count": [6, 12], "phys.attenuationDistance": [0.7, 3], "phys.attenuationColor": ["#4fb2d8", "#8cd6c4"] });
  return g.out({ color: "#f2fcff", roughness: 0.02, height: g.mix(w, r, 0.3, 0, "height") });
};

const ocean = (): MaterialDoc => {
  const g = new Mat("liquid_ocean", "Океан с пеной", "Стекло и жидкости");
  const big = g.n("waves", { count: 12, freq: 10, gain: 0.8, sharp: 0.65, seed: 2 }, {}, "swell");
  const small = g.n("waves", { count: 8, freq: 70, gain: 0.7, sharp: 0.3, seed: 9 }, {}, "chop");
  const lump = g.n("noise", { scaleX: 40, scaleY: 40, octaves: 5, seed: 4 }, {}, "foamnoise");
  const h = g.mix(big, small, 0.32, 0, "hsum");
  const foam = g.math(2, g.levels(big, 0.72, 0.95, 1.2, "crest"), g.levels(lump, 0.4, 0.62, 1, "foamsel"), false, "foam");
  const color = g.mix("#c4e8f0", "#ffffff", foam, 0, "foamcolor");
  const trans = g.levels(foam, 0, 1, 1, "transmission", { outMin: 1, outMax: 0.05 });
  const rough = g.levels(foam, 0, 1, 1, "rough", { outMin: 0.03, outMax: 0.85 });
  g.phys({ transmission: 1, ior: 1.333, thickness: 1.8, attenuationColor: "#0a6a82", attenuationDistance: 0.4, relief: 0.03 });
  g.vary({ "swell.freq": [6, 16], "phys.attenuationColor": ["#07566e", "#0f8a86"] });
  return g.out({ color, roughness: rough, height: h, transmission: trans });
};

const droplets = (): MaterialDoc => {
  const g = new Mat("liquid_droplets", "Капли на стекле", "Стекло и жидкости");
  const wp = g.n("warp", { scaleX: 5, scaleY: 5, strength: 0.012, seed: 2 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 9, scaleY: 9, jitter: 1, seed: 8 }, { uv: wp }, "drops");
  const radius = g.levels(vor.o("cell"), 0, 1, 1, "radius", { outMin: 0.1, outMax: 0.42 });
  const dome = g.math(12, vor.o("f1"), radius, false, "dome");
  const mask = g.levels(dome, 0, 0.25, 1, "dropmask");
  const fog = g.n("noise", { scaleX: 60, scaleY: 60, octaves: 4, seed: 5 }, {}, "fog");
  const rough = g.mix(g.levels(fog, 0.3, 0.7, 1, "fogr", { outMin: 0.28, outMax: 0.5 }), 0.0, mask, 0, "rough");
  const height = g.mix(g.levels(fog, 0.3, 0.7, 1, "fogh", { outMin: 0.0, outMax: 0.1 }), dome, mask, 0, "height");
  g.phys({ transmission: 1, ior: 1.4, thickness: 1.0, attenuationColor: "#e8f4f8", attenuationDistance: 2, relief: 0.16 });
  g.vary({ "drops.scaleX": [6, 14], "drops.scaleY": [6, 14] });
  return g.out({ color: "#ffffff", roughness: rough, height });
};

const ice = (): MaterialDoc => {
  const g = new Mat("ice_clear", "Лёд с трещинами", "Стекло и жидкости");
  const wp = g.n("warp", { scaleX: 3, scaleY: 3, octaves: 5, strength: 0.07, seed: 3 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 4, scaleY: 4, jitter: 0.95, seed: 17 }, { uv: wp }, "fractures");
  const vor2 = g.n("voronoi", { scaleX: 9, scaleY: 9, jitter: 1, seed: 5 }, { uv: wp }, "fine");
  const frost = g.n("noise", { scaleX: 7, scaleY: 7, octaves: 5, seed: 8 }, { uv: wp }, "frost");
  const bumps = g.n("noise", { scaleX: 14, scaleY: 14, octaves: 5, seed: 10 }, {}, "bumps");
  const crack = g.math(0, g.levels(vor.o("edge"), 0.1, 0.0, 1.5, "crack1"), g.levels(vor2.o("edge"), 0.05, 0.0, 1.5, "crack2", { outMax: 0.5 }), true, "cracks");
  const frostMask = g.levels(frost, 0.5, 0.75, 1, "frostmask");
  const white = g.math(0, crack, g.math(2, frostMask, 0.6), true, "whiteness");
  const color = g.mix("#e6f5ff", "#ffffff", white, 0, "color");
  const trans = g.levels(white, 0, 1, 1, "transmission", { outMin: 1, outMax: 0.35 });
  const rough = g.mix(g.levels(frostMask, 0, 1, 1, "fr", { outMin: 0.03, outMax: 0.4 }), 0.5, crack, 0, "rough");
  const height = g.mix(bumps, crack, 0.35, 5, "height");
  g.phys({ transmission: 1, ior: 1.31, thickness: 1.6, attenuationColor: "#b7ddf2", attenuationDistance: 1.8, relief: 0.07 });
  g.vary({ "fractures.scaleX": [3, 6], "fractures.scaleY": [3, 6] });
  return g.out({ color, roughness: rough, height, transmission: trans });
};

const amber = (): MaterialDoc => {
  const g = new Mat("glass_amber", "Янтарь", "Стекло и жидкости");
  const flow = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 5, seed: 12 }, {}, "flow");
  const col = g.ramp(flow, [[0.2, "#ffe3ad"], [0.6, "#ffc16b"], [0.9, "#f09a38"]], 1, "tint");
  const inc = g.math(2, g.levels(g.n("voronoi", { scaleX: 30, scaleY: 30, seed: 4 }, {}, "incl").o("f1"), 0.16, 0.05, 1, "incshape"), g.levels(g.n("noise", { scaleX: 6, scaleY: 6, seed: 2 }, {}, "inclsel"), 0.58, 0.68, 1, "inclselect"), false, "inclusions");
  g.phys({ transmission: 1, ior: 1.55, thickness: 1.5, attenuationColor: "#e07a00", attenuationDistance: 0.4, relief: 0.012 });
  g.vary({ "phys.attenuationColor": ["#d96a00", "#f09a10"], "phys.attenuationDistance": [0.2, 0.7] });
  return g.out({ color: g.mix(col, "#3a2205", inc, 0, "color"), roughness: 0.04, height: flow, transmission: g.levels(inc, 0, 1, 1, "transmission", { outMin: 1, outMax: 0.3 }) });
};

const wine = (): MaterialDoc => {
  const g = new Mat("liquid_wine", "Красное вино", "Стекло и жидкости");
  const w = g.n("waves", { count: 6, freq: 16, gain: 0.6, sharp: 0.1, seed: 5 }, {}, "waves");
  g.phys({ transmission: 1, ior: 1.36, thickness: 1.5, attenuationColor: "#7a0a22", attenuationDistance: 0.3, relief: 0.012 });
  g.vary({ "phys.attenuationColor": ["#5c0618", "#a01530"] });
  return g.out({ color: "#ffe8ea", roughness: 0.02, height: w });
};

const oil = (): MaterialDoc => {
  const g = new Mat("liquid_oil", "Нефть с радужной плёнкой", "Стекло и жидкости");
  const sw = g.n("warp", { scaleX: 2, scaleY: 2, strength: 0.2, octaves: 4, seed: 7 }, {}, "swirlwarp");
  const flow = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 5, seed: 3 }, { uv: sw }, "flow");
  g.phys({ clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMax: 800, relief: 0.01, specular: 1 });
  return g.out({ color: "#050506", roughness: 0.05, metalness: 0, height: flow });
};

export const glassPresets: (() => MaterialDoc)[] = [
  clearGlass, frosted, bottle, reeded, hammeredGlass, crystal, bubble, water, ocean, droplets, ice, amber, wine, oil,
];
