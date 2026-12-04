import { Mat } from "../builder";
import type { MaterialDoc } from "../types";

const granite = (): MaterialDoc => {
  const g = new Mat("stone_granite", "Гранит полированный", "Камень");
  const vor = g.n("voronoi", { scaleX: 110, scaleY: 110, jitter: 1, seed: 3 }, {}, "grains");
  const low = g.n("noise", { scaleX: 6, scaleY: 6, octaves: 5, seed: 8 }, {}, "lowfreq");
  const fine = g.n("noise", { scaleX: 128, scaleY: 128, octaves: 3, seed: 4 }, {}, "fine");
  const t = g.mix(vor.o("cell"), low, 0.25, 0, "tone");
  const base = g.ramp(
    t,
    [[0, "#b7afa6"], [0.3, "#cdc4b8"], [0.5, "#d4a597"], [0.62, "#e4cbbf"], [0.74, "#2d2b2c"], [0.84, "#0f0f11"], [0.93, "#242426"]],
    2, "mineral",
  );
  const color = g.mix(base, fine, 0.35, 9, "speckle");
  const rough = g.levels(fine, 0.3, 0.7, 1, "rough", { outMin: 0.18, outMax: 0.34 });
  const height = g.mix(fine, vor.o("edge"), 0.3, 0, "height");
  g.phys({ relief: 0.008, clearcoat: 0.35, clearcoatRoughness: 0.12 });
  return g.out({ color, roughness: rough, height });
};

function marble(id: string, name: string, bg: string, cloud: string, vein: string, seed: number, veinStrength = 0.9): MaterialDoc {
  const g = new Mat(id, name, "Камень");
  const wp = g.n("warp", { scaleX: 2, scaleY: 2, octaves: 5, strength: 0.12, seed }, {}, "warp");
  const low = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 6, seed: seed + 1 }, {}, "lowfreq");
  const v1 = g.n("stripes", { freqX: 2, freqY: 1, profile: 4, warp: 5 }, { uv: wp, offset: low }, "veins1");
  const low2 = g.n("noise", { scaleX: 5, scaleY: 5, octaves: 5, seed: seed + 2 }, { uv: wp }, "lowfreq2");
  const v2 = g.n("stripes", { freqX: 3, freqY: -2, profile: 4, warp: 7 }, { uv: wp, offset: low2 }, "veins2");
  const clouds = g.n("noise", { scaleX: 4, scaleY: 4, octaves: 6, gain: 0.55, seed: seed + 3 }, { uv: wp }, "clouds");
  const m1 = g.levels(v1, 0.25, 1, 1.2, "vein1mask", { outMax: veinStrength });
  const m2 = g.levels(v2, 0.55, 1, 1, "vein2mask", { outMax: veinStrength * 0.45 });
  const shade = g.ramp(clouds, [[0.2, bg], [0.75, cloud]], 1, "cloudramp");
  const c1 = g.mix(shade, vein, m1, 0, "veincolor1");
  const color = g.mix(c1, vein, m2, 0, "veincolor2");
  const rough = g.levels(clouds, 0.3, 0.7, 1, "rough", { outMin: 0.08, outMax: 0.22 });
  const height = g.mix(clouds, m1, 0.2, 5, "height");
  g.phys({ relief: 0.004, clearcoat: 0.5, clearcoatRoughness: 0.05, specular: 0.8 });
  g.vary({ "veins1.freqX": [1, 4], "veins2.freqX": [2, 5] });
  return g.out({ color, roughness: rough, height });
}

const slate = (): MaterialDoc => {
  const g = new Mat("stone_slate", "Сланец", "Камень");
  const wp = g.n("warp", { scaleX: 3, scaleY: 3, strength: 0.02 }, {}, "warp");
  const layers = g.n("noise", { scaleX: 3, scaleY: 44, octaves: 5, mode: 1, seed: 4 }, { uv: wp }, "layers");
  const fine = g.n("noise", { scaleX: 100, scaleY: 100, octaves: 3, seed: 7 }, { uv: wp }, "fine");
  const plates = g.n("voronoi", { scaleX: 3, scaleY: 3, jitter: 0.9, seed: 12 }, { uv: wp }, "plates");
  const t = g.mix(layers, fine, 0.35, 0, "tone");
  const base = g.ramp(t, [[0.15, "#22262b"], [0.45, "#343a42"], [0.7, "#4b535e"], [0.95, "#69727e"]], 1, "slate");
  const color = g.mix(base, "#14161a", g.levels(plates.o("edge"), 0.1, 0, 1, "gaps"), 0, "gapcolor");
  const rough = g.levels(fine, 0.3, 0.7, 1, "rough", { outMin: 0.5, outMax: 0.8 });
  const height = g.mix(layers, g.levels(plates.o("edge"), 0, 0.4, 0.8, "plateh"), 0.45, 0, "height");
  g.phys({ relief: 0.12, autoAO: 1 });
  return g.out({ color, roughness: rough, height });
};

const sandstone = (): MaterialDoc => {
  const g = new Mat("stone_sandstone", "Песчаник", "Камень");
  const low = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 4, seed: 6 }, {}, "wobble");
  const layers = g.n("stripes", { freqX: 0, freqY: 14, profile: 0, warp: 1.4 }, { offset: low }, "layers");
  const grain = g.n("grain", { res: 1024, seed: 2 }, {}, "grain");
  const fine = g.n("noise", { scaleX: 80, scaleY: 60, octaves: 4, seed: 9 }, {}, "fine");
  const t = g.mix(layers, fine, 0.45, 0, "tone");
  const base = g.ramp(t, [[0, "#b8895a"], [0.3, "#cfa273"], [0.55, "#dcb88a"], [0.8, "#c79868"], [1, "#e2c49a"]], 1, "sand");
  const color = g.mix(base, grain, 0.2, 9, "grainmix");
  const height = g.mix(g.mix(layers, fine, 0.6, 0, "h1"), grain, 0.25, 0, "height");
  const rough = g.levels(fine, 0.2, 0.8, 1, "rough", { outMin: 0.82, outMax: 1 });
  g.phys({ relief: 0.07, autoAO: 1.2 });
  g.vary({ "layers.freqY": [8, 22] });
  return g.out({ color, roughness: rough, height });
};

const concrete = (): MaterialDoc => {
  const g = new Mat("stone_concrete", "Бетон", "Камень");
  const big = g.n("noise", { scaleX: 3, scaleY: 3, octaves: 5, seed: 1 }, {}, "stains");
  const mid = g.n("noise", { scaleX: 24, scaleY: 24, octaves: 5, seed: 2 }, {}, "mid");
  const fine = g.n("noise", { scaleX: 160, scaleY: 160, octaves: 3, seed: 3 }, {}, "fine");
  const pitsV = g.n("voronoi", { scaleX: 46, scaleY: 46, jitter: 1, seed: 5 }, {}, "pitcells");
  const pitShape = g.levels(pitsV.o("f1"), 0.2, 0.07, 1, "pitshape");
  const pitSel = g.levels(g.n("noise", { scaleX: 10, scaleY: 10, octaves: 3, seed: 6 }, {}, "pitnoise"), 0.5, 0.58, 1, "pitselect");
  const pits = g.math(2, pitShape, pitSel, false, "pits");
  const t = g.mix(g.mix(mid, fine, 0.3, 0, "mf"), big, 0.35, 0, "tone");
  const base = g.ramp(t, [[0.25, "#6f6e6b"], [0.5, "#8a8984"], [0.75, "#a29f98"]], 1, "gray");
  const color = g.mix(base, "#2a2927", g.math(2, pits, 0.8), 0, "pitdark");
  const height = g.mix(g.mix(mid, fine, 0.4, 0, "hh"), pits, 0.6, 5, "height");
  const rough = g.levels(fine, 0.3, 0.7, 1, "rough", { outMin: 0.78, outMax: 0.95 });
  const ao = g.levels(pits, 0, 1, 1, "ao", { outMin: 1, outMax: 0.3 });
  g.phys({ relief: 0.05, autoAO: 1 });
  return g.out({ color, roughness: rough, height, ao });
};

const cobble = (): MaterialDoc => {
  const g = new Mat("stone_cobble", "Булыжник", "Камень");
  const wp = g.n("warp", { scaleX: 4, scaleY: 4, strength: 0.025, seed: 3 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 9, scaleY: 9, jitter: 0.8, seed: 14 }, { uv: wp }, "stones");
  const detail = g.n("noise", { scaleX: 36, scaleY: 36, octaves: 5, seed: 5 }, { uv: wp }, "detail");
  const fine = g.n("noise", { scaleX: 140, scaleY: 140, octaves: 3, seed: 6 }, { uv: wp }, "fine");
  const stoneTone = g.ramp(vor.o("cell"), [[0, "#34312f"], [0.35, "#4f4b45"], [0.65, "#5c564d"], [1, "#3d3a36"]], 1, "stonecolor");
  const mod = g.mix(stoneTone, detail, 0.35, 9, "detailmix");
  const mod2 = g.mix(mod, fine, 0.25, 9, "finemix");
  const inside = g.levels(vor.o("edge"), 0.015, 0.07, 1, "inside");
  const color = g.mix("#231f1a", mod2, inside, 0, "dirt");
  const dome = g.levels(vor.o("edge"), 0, 0.5, 0.55, "dome");
  const height = g.mix(dome, detail, 0.18, 0, "height");
  const rough = g.levels(fine, 0.3, 0.7, 1, "rough", { outMin: 0.7, outMax: 0.95 });
  g.phys({ relief: 0.14, autoAO: 1.6 });
  g.vary({ "stones.scaleX": [6, 13], "stones.scaleY": [6, 13] });
  return g.out({ color, roughness: rough, height });
};

const crackedEarth = (): MaterialDoc => {
  const g = new Mat("stone_dry_earth", "Сухая земля", "Камень");
  const wp = g.n("warp", { scaleX: 5, scaleY: 5, strength: 0.03, seed: 9 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 7, scaleY: 7, jitter: 1, seed: 22 }, { uv: wp }, "plates");
  const dust = g.n("noise", { scaleX: 30, scaleY: 30, octaves: 5, seed: 4 }, { uv: wp }, "dust");
  const grain = g.n("grain", { res: 1024, seed: 8 }, {}, "grain");
  const cell = g.ramp(vor.o("cell"), [[0, "#8a6a49"], [0.5, "#a98863"], [1, "#c1a07a"]], 1, "cellcolor");
  const dusty = g.mix(cell, dust, 0.4, 9, "dustmix");
  const crack = g.levels(vor.o("edge"), 0.1, 0.02, 1, "crackmask");
  const color = g.mix(g.mix(dusty, grain, 0.15, 9, "grainmix"), "#2a1d12", crack, 0, "crackcolor");
  const height = g.mix(g.levels(vor.o("edge"), 0, 0.5, 0.45, "dome"), dust, 0.2, 0, "height");
  g.phys({ relief: 0.3, autoAO: 2 });
  g.vary({ "plates.scaleX": [5, 10], "plates.scaleY": [5, 10] });
  return g.out({ color, roughness: 1, height });
};

const sand = (): MaterialDoc => {
  const g = new Mat("stone_sand", "Песок", "Камень");
  const waves = g.n("waves", { count: 6, freq: 16, gain: 0.6, sharp: 0.55, seed: 5 }, {}, "dunes");
  const wob = g.n("noise", { scaleX: 6, scaleY: 6, octaves: 4, seed: 3 }, {}, "wobble");
  const grain = g.n("grain", { res: 1024, seed: 1 }, {}, "grain");
  const grain2 = g.n("grain", { res: 512, seed: 2 }, {}, "grain2");
  const t = g.mix(g.mix(wob, grain, 0.35, 0, "a"), grain2, 0.2, 0, "tone");
  const color = g.ramp(t, [[0.2, "#b79456"], [0.5, "#cdaa6d"], [0.8, "#dfc08a"]], 1, "sand");
  const height = g.mix(g.mix(waves, wob, 0.5, 0, "h1"), grain, 0.12, 0, "height");
  g.phys({ relief: 0.05, autoAO: 0.6, sheen: 0.2, sheenColor: "#ffe9b8" });
  return g.out({ color, roughness: 1, height });
};

const asphalt = (): MaterialDoc => {
  const g = new Mat("stone_asphalt", "Асфальт", "Камень");
  const blot = g.n("noise", { scaleX: 10, scaleY: 10, octaves: 5, seed: 4 }, {}, "blotches");
  const grain = g.n("grain", { res: 1024, seed: 6 }, {}, "grain");
  const agg = g.n("voronoi", { scaleX: 96, scaleY: 96, jitter: 1, seed: 8 }, {}, "aggregate");
  const aggMask = g.math(2, g.levels(agg.o("cell"), 0.7, 0.72, 1, "aggsel"), g.levels(agg.o("f1"), 0.4, 0.2, 1, "aggshape"), false, "aggmask");
  const aggColor = g.ramp(agg.o("cell"), [[0, "#6b6a68"], [1, "#a9a69f"]], 0, "aggcolor");
  const t = g.mix(g.mix(blot, grain, 0.4, 0, "bg"), blot, 0.2, 0, "tone");
  const base = g.ramp(t, [[0.2, "#1a1a1b"], [0.5, "#272728"], [0.8, "#38383a"]], 1, "tar");
  const color = g.mix(base, aggColor, aggMask, 0, "withagg");
  const height = g.mix(g.mix(grain, blot, 0.4, 0, "h1"), aggMask, 0.5, 0, "height");
  g.phys({ relief: 0.1, autoAO: 1 });
  return g.out({ color, roughness: g.levels(grain, 0, 1, 1, "rough", { outMin: 0.8, outMax: 1 }), height });
};

export const stonePresets: (() => MaterialDoc)[] = [
  granite,
  () => marble("stone_marble_white", "Мрамор белый (Каррара)", "#f3f1ec", "#cfccc6", "#6e6c69", 7),
  () => marble("stone_marble_black", "Мрамор чёрный (Неро)", "#0b0b0c", "#232325", "#e9e6df", 17, 1),
  () => marble("stone_marble_green", "Мрамор зелёный", "#1f3a2d", "#4a7a5f", "#d9e8d8", 27, 0.7),
  slate, sandstone, concrete, cobble, crackedEarth, sand, asphalt,
];
