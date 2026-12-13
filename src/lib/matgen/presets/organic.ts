import { Mat } from "../builder";
import type { MaterialDoc } from "../types";

const lava = (): MaterialDoc => {
  const g = new Mat("fire_lava", "Лава", "Огонь и уголь");
  // Анимация (Фаза 1): time → сдвиг UV (корка ползёт) + фазовый пульс heat (свечение дышит).
  // На t=0 сдвиг = 0, а множитель пульса = 1 → кадр совпадает со статичной лавой (численно до 1e-7).
  const t = g.n("time", { speed: 0.3 }, {}, "time");
  const wp = g.n("warp", { scaleX: 3, scaleY: 3, octaves: 5, strength: 0.08, seed: 4 }, {}, "warp");
  const flow = g.n("uvOffset", { ax: 0, ay: 0.1 }, { uv: wp, value: t.o("t") }, "flow");
  const vor = g.n("voronoi", { scaleX: 5, scaleY: 5, jitter: 1, seed: 21 }, { uv: flow }, "plates");
  const n = g.n("noise", { scaleX: 8, scaleY: 8, octaves: 5, seed: 6 }, { uv: flow }, "noise");
  const fine = g.n("noise", { scaleX: 90, scaleY: 90, octaves: 4, seed: 2 }, {}, "fine");
  const crack = g.levels(vor.o("edge"), 0.22, 0.0, 1, "crackmask");
  const heat = g.math(2, crack, g.levels(n, 0.25, 0.75, 1, "heatnoise", { outMin: 0.45, outMax: 1 }), false, "heat");
  const phase = g.math(0, t.o("t"), 1, false, "phase"); // четверть периода: на t=0 sin = 1
  const pulse = g.math(14, phase, 0.25, false, "pulse"); // 0.5 + 0.5·sin(2π·(t+1)·0.25), период 4 с
  const pk = g.math(2, pulse, 0.25, false, "pulseK"); // ×0.25 → амплитуда дыхания ±25 %
  const pf = g.math(0, pk, 0.75, false, "pulseF"); // +0.75 → множитель [0.75 … 1], на t=0 ровно 1
  const heatP = g.math(2, heat, pf, false, "heatPulse");
  const emission = g.ramp(heatP, [[0, "#000000"], [0.1, "#2b0300"], [0.4, "#b02a00"], [0.7, "#ff6a00"], [0.9, "#ffc23a"], [1, "#fff0b0"]], 0, "glow");
  const crust = g.ramp(g.mix(g.mix(n, vor.o("cell"), 0.3, 0, "t1"), fine, 0.25, 0, "tone"), [[0, "#0d0b0a"], [0.5, "#1e1a18"], [1, "#3a322d"]], 1, "crust");
  const color = g.mix(crust, "#140300", crack, 0, "color");
  const rough = g.levels(heatP, 0, 1, 1, "rough", { outMin: 0.92, outMax: 0.45 });
  const height = g.mix(g.levels(vor.o("edge"), 0, 0.5, 0.6, "plateh"), n, 0.3, 0, "height");
  g.phys({ relief: 0.16, autoAO: 1.2, emissiveIntensity: 5 });
  g.vary({ "plates.scaleX": [3, 8], "plates.scaleY": [3, 8], "phys.emissiveIntensity": [2.5, 8], "time.speed": [0.15, 0.5] });
  return g.out({ color, roughness: rough, height, emission });
};

const coal = (): MaterialDoc => {
  const g = new Mat("fire_coal", "Уголь", "Огонь и уголь");
  const vor = g.n("voronoi", { scaleX: 5, scaleY: 5, jitter: 0.9, facet: 1.4, seed: 4 }, {}, "chunks");
  const fine = g.n("noise", { scaleX: 90, scaleY: 90, octaves: 4, seed: 7 }, {}, "fine");
  const big = g.n("noise", { scaleX: 6, scaleY: 6, octaves: 5, seed: 3 }, {}, "big");
  const lightK = g.levels(vor.o("facet"), 0.25, 0.75, 1, "facetlight");
  const t = g.mix(g.mix(fine, lightK, 0.45, 0, "t1"), big, 0.2, 0, "tone");
  const base = g.ramp(t, [[0, "#030303"], [0.5, "#09090a"], [0.8, "#1a1a1c"], [1, "#3b3b3f"]], 1, "coal");
  const color = g.mix(base, "#000000", g.levels(vor.o("edge"), 0.1, 0, 1, "gaps"), 0, "color");
  const rough = g.mix(g.levels(vor.o("facet"), 0, 1, 1, "r0", { outMin: 0.2, outMax: 0.62 }), fine, 0.2, 0, "rough");
  const height = g.mix(vor.o("facet"), fine, 0.22, 0, "height");
  g.phys({ relief: 0.26, autoAO: 1.6, clearcoat: 0.12, clearcoatRoughness: 0.4 });
  g.vary({ "chunks.scaleX": [3, 9], "chunks.scaleY": [3, 9] });
  return g.out({ color, roughness: rough, height });
};

const embers = (): MaterialDoc => {
  const g = new Mat("fire_embers", "Тлеющие угли", "Огонь и уголь");
  const wp = g.n("warp", { scaleX: 4, scaleY: 4, strength: 0.03, seed: 5 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 6, scaleY: 6, jitter: 0.9, facet: 1.2, seed: 12 }, { uv: wp }, "chunks");
  const fine = g.n("noise", { scaleX: 100, scaleY: 100, octaves: 4, seed: 8 }, {}, "fine");
  const heatN = g.n("noise", { scaleX: 10, scaleY: 10, octaves: 5, seed: 9 }, { uv: wp }, "heatnoise");
  const ashN = g.n("noise", { scaleX: 18, scaleY: 18, octaves: 5, seed: 1 }, { uv: wp }, "ashnoise");
  const ash = g.levels(ashN, 0.56, 0.7, 1, "ash");
  const crack = g.levels(vor.o("edge"), 0.14, 0.0, 1, "cracks");
  const hotSpot = g.levels(vor.o("cell"), 0.8, 0.84, 1, "hotspots", { outMax: 0.4 });
  const heat0 = g.math(0, g.math(2, crack, g.levels(heatN, 0.25, 0.7, 1, "hn", { outMin: 0.3, outMax: 1 }), false, "h0"), hotSpot, true, "h1");
  const heat = g.math(2, heat0, g.levels(ash, 0, 1, 1, "noash", { outMin: 1, outMax: 0.1 }), false, "heat");
  // Локальное дыхание без смены цвета/рельефа угля. Разность синусов равна 0
  // при t=0 для любой фазы шума — экспорт сохраняет прежний статичный кадр.
  const time = g.n("time", { speed: 0.12 }, {}, "time");
  // Общая единица сохраняет совпадение фаз при «Вариации»: числовые входы
  // двух math-нод иначе варьировались бы независимо друг от друга.
  const one = g.n("value", { value: 1 }, {}, "pulseOne");
  const phase = g.math(0, heatN, time.o("t"), false, "pulsePhase");
  const pulse = g.math(14, phase, one, false, "pulse");
  const baseline = g.math(14, heatN, one, false, "pulseBase");
  const delta = g.math(1, pulse, baseline, false, "pulseDelta");
  const strength = g.math(2, delta, 0.22, false, "pulseStrength");
  const factor = g.math(0, strength, one, false, "pulseFactor");
  const heatAnimated = g.math(2, heat, factor, false, "heatAnimated");
  const emission = g.ramp(heatAnimated, [[0, "#000000"], [0.12, "#3a0500"], [0.4, "#c23200"], [0.7, "#ff7a10"], [0.9, "#ffcf55"], [1, "#fff2c0"]], 0, "glow");
  const coalC = g.ramp(g.mix(fine, g.levels(vor.o("facet"), 0.25, 0.75, 1, "fl"), 0.4, 0, "t"), [[0, "#040404"], [0.6, "#0e0e0f"], [1, "#2a2a2d"]], 1, "coal");
  const color = g.mix(coalC, "#9b968f", g.math(2, ash, 0.6), 0, "ashcolor");
  const rough = g.levels(ash, 0, 1, 1, "rough", { outMin: 0.45, outMax: 0.98 });
  const height = g.mix(vor.o("facet"), fine, 0.2, 0, "height");
  g.phys({ relief: 0.22, autoAO: 1.6, emissiveIntensity: 4 });
  g.vary({ "phys.emissiveIntensity": [2, 7], "time.speed": [0.08, 0.2], "pulseOne.value": [1, 1] });
  return g.out({ color, roughness: rough, height, emission });
};

const leather = (): MaterialDoc => {
  const g = new Mat("organic_leather", "Кожа", "Органика");
  const wp = g.n("warp", { scaleX: 6, scaleY: 6, strength: 0.02, seed: 3 }, {}, "warp");
  const vor = g.n("voronoi", { scaleX: 36, scaleY: 36, jitter: 1, seed: 9 }, { uv: wp }, "grainpattern");
  const big = g.n("noise", { scaleX: 5, scaleY: 5, octaves: 4, seed: 4 }, {}, "blotches");
  const folds = g.n("noise", { scaleX: 4, scaleY: 4, octaves: 5, mode: 1, seed: 6 }, {}, "folds");
  const fine = g.n("noise", { scaleX: 170, scaleY: 170, octaves: 3, seed: 2 }, {}, "fine");
  const puffy = g.levels(vor.o("edge"), 0, 0.35, 0.6, "puffy");
  const base = g.ramp(g.mix(big, fine, 0.2, 0, "tone"), [[0.2, "#3a2216"], [0.55, "#4d2e1c"], [0.85, "#63402a"]], 1, "leather");
  const lit = g.levels(puffy, 0, 1, 1, "lit", { outMin: 0.6, outMax: 1.08 });
  const color = g.mix(base, lit, 1, 1, "color");
  const rough = g.levels(g.mix(fine, puffy, 0.4, 0, "rm"), 0.2, 0.8, 1, "rough", { outMin: 0.62, outMax: 0.38 });
  const height = g.mix(puffy, folds, 0.25, 0, "height");
  g.phys({ relief: 0.1, autoAO: 1, clearcoat: 0.12, clearcoatRoughness: 0.45, sheen: 0.25, sheenColor: "#c8a58a", sheenRoughness: 0.5 });
  g.vary({ "grainpattern.scaleX": [24, 56], "grainpattern.scaleY": [24, 56] });
  return g.out({ color, roughness: rough, height });
};

const cork = (): MaterialDoc => {
  const g = new Mat("organic_cork", "Пробка", "Органика");
  const cells = g.n("voronoi", { scaleX: 64, scaleY: 64, jitter: 1, seed: 3 }, {}, "granules");
  const holeV = g.n("voronoi", { scaleX: 26, scaleY: 26, jitter: 1, seed: 7 }, {}, "holecells");
  const fine = g.n("noise", { scaleX: 150, scaleY: 150, octaves: 3, seed: 2 }, {}, "fine");
  const holes = g.math(2, g.levels(holeV.o("f1"), 0.24, 0.07, 1, "holeshape"), g.levels(holeV.o("cell"), 0.45, 0.5, 1, "holesel"), false, "holes");
  const cellc = g.ramp(cells.o("cell"), [[0, "#7a5230"], [0.5, "#b98a56"], [1, "#d9b27c"]], 1, "cork");
  const soft = g.mix(cellc, fine, 0.3, 9, "soft");
  const color = g.mix(soft, "#352211", g.math(2, holes, 0.9), 0, "color");
  const height = g.mix(g.mix(cells.o("f1"), fine, 0.3, 0, "h0"), holes, 0.8, 5, "height");
  g.phys({ relief: 0.12, autoAO: 1.4 });
  return g.out({ color, roughness: g.levels(fine, 0.2, 0.8, 1, "rough", { outMin: 0.8, outMax: 0.98 }), height });
};

const bark = (): MaterialDoc => {
  const g = new Mat("organic_bark", "Кора дерева", "Органика");
  const wp = g.n("warp", { scaleX: 3, scaleY: 5, octaves: 4, strength: 0.05, seed: 2 }, {}, "warp");
  const ridges = g.n("noise", { scaleX: 7, scaleY: 2, octaves: 6, mode: 1, gain: 0.55, seed: 5 }, { uv: wp }, "ridges");
  const fine = g.n("noise", { scaleX: 70, scaleY: 16, octaves: 4, seed: 8 }, { uv: wp }, "fine");
  const t = g.mix(ridges, fine, 0.25, 0, "tone");
  const color = g.ramp(t, [[0.1, "#120b06"], [0.4, "#2e2016"], [0.7, "#4d3a2a"], [1, "#7a634c"]], 1, "bark");
  const height = g.mix(ridges, fine, 0.2, 0, "height");
  g.phys({ relief: 0.32, autoAO: 2.2 });
  g.vary({ "ridges.scaleX": [4, 11], "ridges.scaleY": [1, 3] });
  return g.out({ color, roughness: g.levels(fine, 0.2, 0.8, 1, "rough", { outMin: 0.85, outMax: 1 }), height });
};

const moss = (): MaterialDoc => {
  const g = new Mat("organic_moss", "Мох", "Органика");
  const clump = g.n("voronoi", { scaleX: 40, scaleY: 40, jitter: 1, seed: 6 }, {}, "tufts");
  const n1 = g.n("noise", { scaleX: 24, scaleY: 24, octaves: 5, seed: 3 }, {}, "clumps");
  const fine = g.n("noise", { scaleX: 250, scaleY: 250, octaves: 3, seed: 4 }, {}, "fine");
  const t = g.mix(g.mix(n1, g.levels(clump.o("f1"), 0.7, 0.1, 1, "tuft"), 0.5, 0, "t1"), fine, 0.2, 0, "tone");
  const color = g.ramp(t, [[0.1, "#142b0c"], [0.4, "#2c5518"], [0.7, "#4c8626"], [1, "#8db646"]], 1, "moss");
  const height = g.mix(t, fine, 0.2, 0, "height");
  g.phys({ relief: 0.2, autoAO: 2, sheen: 1, sheenColor: "#9fcf6a", sheenRoughness: 0.55 });
  return g.out({ color, roughness: 1, height });
};

const soil = (): MaterialDoc => {
  const g = new Mat("organic_soil", "Почва", "Органика");
  const n = g.n("noise", { scaleX: 8, scaleY: 8, octaves: 6, seed: 4 }, {}, "noise");
  const grain = g.n("grain", { res: 1024, seed: 2 }, {}, "grain");
  const clods = g.n("voronoi", { scaleX: 18, scaleY: 18, jitter: 1, seed: 5 }, {}, "clods");
  const pebV = g.n("voronoi", { scaleX: 22, scaleY: 22, jitter: 1, seed: 11 }, {}, "pebbles");
  const radius = g.levels(pebV.o("cell"), 0, 1, 1, "radius", { outMin: 0.12, outMax: 0.34 });
  const sel = g.levels(pebV.o("cell"), 0.82, 0.84, 1, "pebsel");
  const peb = g.math(2, g.math(12, pebV.o("f1"), radius, false, "pdome"), sel, false, "pebh");
  const t = g.mix(g.mix(n, clods.o("f1"), 0.3, 0, "t0"), grain, 0.3, 0, "tone");
  const soilC = g.ramp(t, [[0.1, "#150e08"], [0.4, "#2b1d13"], [0.7, "#463122"], [1, "#5e4632"]], 1, "soil");
  const color = g.mix(soilC, "#7b756b", g.levels(peb, 0, 0.3, 1, "pebmask"), 0, "color");
  const height = g.mix(g.mix(n, grain, 0.2, 0, "h0"), peb, 0.5, 0, "height");
  g.phys({ relief: 0.2, autoAO: 1.8 });
  return g.out({ color, roughness: 1, height });
};

const snow = (): MaterialDoc => {
  const g = new Mat("organic_snow", "Снег", "Органика");
  const lumps = g.n("noise", { scaleX: 10, scaleY: 10, octaves: 6, seed: 2 }, {}, "lumps");
  const grain = g.n("grain", { res: 1024, seed: 3 }, {}, "grain");
  const sp = g.levels(grain, 0.985, 1, 1, "sparkle");
  const color = g.ramp(lumps, [[0.2, "#d8e2ef"], [0.6, "#eef4fb"], [0.9, "#fbfdff"]], 1, "snow");
  const height = g.mix(lumps, grain, 0.1, 0, "height");
  g.phys({ relief: 0.1, autoAO: 1.5, sheen: 0.7, sheenColor: "#cfe4ff", sheenRoughness: 0.4 });
  return g.out({ color, roughness: g.levels(sp, 0, 1, 1, "rough", { outMin: 0.88, outMax: 0.1 }), height });
};

// ---------- Пламя (Фаза 2): один механизм time→uvOffset, разные палитры/турбулентность ----------
// Газ — ламинарный (слабый warp, быстрый поток, белое ядро); красное — турбулентное
// с дыханием (тот же фазовый пульс, что у лавы). На t=0 кадр статичен.

type FlameOpts = { speed: number; warp: number; bodyScale: number; seed: number };

const gasFlame = (id: string, name: string, palette: [number, string][], o: FlameOpts): MaterialDoc => {
  const g = new Mat(id, name, "Огонь и уголь");
  const t = g.n("time", { speed: o.speed }, {}, "time");
  const wp = g.n("warp", { scaleX: 4, scaleY: 4, octaves: 4, strength: o.warp, seed: o.seed }, {}, "warp");
  const flow = g.n("uvOffset", { ax: 0, ay: -0.1 }, { uv: wp, value: t.o("t") }, "flow");
  const body = g.n("noise", { scaleX: o.bodyScale, scaleY: o.bodyScale, octaves: 5, seed: o.seed + 1 }, { uv: flow }, "body");
  const flick = g.n("noise", { scaleX: 16, scaleY: 16, octaves: 4, seed: o.seed + 2 }, { uv: flow }, "flick");
  const shape = g.levels(body, 0.3, 0.72, 1, "shape");
  const flickK = g.levels(flick, 0.2, 0.8, 1, "flickK", { outMin: 0.45, outMax: 1 });
  const heat = g.math(2, shape, flickK, false, "heat");
  const glow = g.ramp(heat, palette, 1, "glow");
  const rough = g.levels(heat, 0, 1, 1, "rough", { outMin: 0.85, outMax: 0.3 });
  const height = g.levels(heat, 0, 1, 1, "height", { outMax: 0.7 });
  g.phys({ relief: 0.08, autoAO: 0.8, emissiveIntensity: 8 });
  g.vary({ "time.speed": [o.speed * 0.6, o.speed * 1.5], "warp.strength": [0.01, o.warp * 2] });
  return g.out({ color: glow, roughness: rough, height, emission: glow });
};

const flameBlue = (): MaterialDoc =>
  gasFlame("fire_gas_blue", "Газ голубой", [
    [0, "#02030a"], [0.25, "#0a1f5c"], [0.5, "#1a5cff"], [0.75, "#7ac4ff"], [1, "#eafcff"],
  ], { speed: 0.9, warp: 0.03, bodyScale: 4, seed: 11 });

const flameGreen = (): MaterialDoc =>
  gasFlame("fire_gas_green", "Газ зелёный", [
    [0, "#020a04"], [0.25, "#0a4d1f"], [0.5, "#1fd44a"], [0.75, "#9dffb8"], [1, "#eafff2"],
  ], { speed: 0.85, warp: 0.03, bodyScale: 4, seed: 23 });

const flamePurple = (): MaterialDoc =>
  gasFlame("fire_gas_purple", "Газ фиолетовый", [
    [0, "#08030f"], [0.25, "#3a0f6e"], [0.5, "#8a2bff"], [0.75, "#cf9bff"], [1, "#f6eaff"],
  ], { speed: 0.85, warp: 0.035, bodyScale: 5, seed: 37 });

const flameRed = (): MaterialDoc => {
  const g = new Mat("fire_flame_red", "Пламя красное", "Огонь и уголь");
  const t = g.n("time", { speed: 0.45 }, {}, "time");
  const wp = g.n("warp", { scaleX: 4, scaleY: 4, octaves: 5, strength: 0.09, seed: 41 }, {}, "warp");
  const flow = g.n("uvOffset", { ax: 0, ay: -0.08 }, { uv: wp, value: t.o("t") }, "flow");
  const body = g.n("noise", { scaleX: 5, scaleY: 5, octaves: 6, seed: 42 }, { uv: flow }, "body");
  const flick = g.n("noise", { scaleX: 14, scaleY: 14, octaves: 4, seed: 43 }, { uv: flow }, "flick");
  const shape = g.levels(body, 0.3, 0.7, 1, "shape");
  const flickK = g.levels(flick, 0.2, 0.8, 1, "flickK", { outMin: 0.4, outMax: 1 });
  const heat0 = g.math(2, shape, flickK, false, "heat");
  // дыхание: тот же фазовый пульс, что у лавы (период 4 с, на t=0 множитель = 1)
  const phase = g.math(0, t.o("t"), 1, false, "phase");
  const pulse = g.math(14, phase, 0.25, false, "pulse");
  const pk = g.math(2, pulse, 0.3, false, "pulseK");
  const pf = g.math(0, pk, 0.7, false, "pulseF");
  const heat = g.math(2, heat0, pf, false, "heatPulse");
  const glow = g.ramp(heat, [
    [0, "#0b0503"], [0.3, "#5c0d00"], [0.55, "#cc2400"], [0.8, "#ff6a1a"], [1, "#ffd27a"],
  ], 1, "glow");
  const rough = g.levels(heat, 0, 1, 1, "rough", { outMin: 0.9, outMax: 0.35 });
  const height = g.levels(heat, 0, 1, 1, "height", { outMax: 0.75 });
  g.phys({ relief: 0.1, autoAO: 1, emissiveIntensity: 7 });
  g.vary({ "time.speed": [0.25, 0.7], "warp.strength": [0.05, 0.15] });
  return g.out({ color: glow, roughness: rough, height, emission: glow });
};

// Дым — матовый узор на поверхности, не объём и не прозрачная дымовая оболочка.
const smoke = (): MaterialDoc => {
  const g = new Mat("fire_smoke", "Дым и сажа", "Огонь и уголь");
  const t = g.n("time", { speed: 0.35 }, {}, "time");
  const wp = g.n("warp", { scaleX: 3, scaleY: 3, octaves: 4, strength: 0.07, seed: 52 }, {}, "warp");
  const flow = g.n("uvOffset", { ax: 0.015, ay: -0.08 }, { uv: wp, value: t.o("t") }, "flow");
  const wisps = g.n("noise", { scaleX: 4, scaleY: 6, octaves: 5, seed: 53 }, { uv: flow }, "wisps");
  const detail = g.n("noise", { scaleX: 12, scaleY: 15, octaves: 4, seed: 54 }, { uv: flow }, "detail");
  const density = g.mix(wisps, detail, 0.25, 0, "density");
  const color = g.ramp(density, [[0, "#17191c"], [0.35, "#34383d"], [0.65, "#6c7073"], [1, "#b7b8b5"]], 1, "smoke");
  const rough = g.levels(density, 0, 1, 1, "rough", { outMin: 0.88, outMax: 1 });
  g.phys({ relief: 0.025, autoAO: 0.3 });
  g.vary({ "time.speed": [0.15, 0.55], "warp.strength": [0.035, 0.12] });
  return g.out({ color, roughness: rough, height: density });
};

// Искры — движущиеся светящиеся точки на поверхности, а не частицы в сцене.
const sparks = (): MaterialDoc => {
  const g = new Mat("fire_surface_sparks", "Искры на поверхности", "Огонь и уголь");
  const t = g.n("time", { speed: 0.8 }, {}, "time");
  const flow = g.n("uvOffset", { ax: 0.015, ay: -0.08 }, { value: t.o("t") }, "flow");
  // Периодический Voronoi даёт отдельные центры и стабильную случайную фазу каждой ячейке.
  const cells = g.n("voronoi", { scaleX: 16, scaleY: 16, jitter: 1, seed: 67 }, { uv: flow }, "sparks");
  const dot = g.levels(cells.o("f1"), 0.18, 0.02, 1, "dot");
  const selection = g.levels(cells.o("cell"), 0.28, 0.36, 1, "selection");
  const phase = g.math(0, cells.o("cell"), t.o("t"), false, "phase");
  const twinkle = g.math(14, phase, 1, false, "twinkle");
  const flicker = g.levels(twinkle, 0, 1, 1, "flicker", { outMin: 0.35, outMax: 1 });
  const heat = g.math(2, g.math(2, dot, selection, false, "visible"), flicker, false, "heat");
  const glow = g.ramp(heat, [[0, "#000000"], [0.15, "#491000"], [0.4, "#ca3600"], [0.7, "#ff9c25"], [1, "#fff2bc"]], 1, "glow");
  const soot = g.n("noise", { scaleX: 7, scaleY: 7, octaves: 4, seed: 68 }, {}, "soot");
  const background = g.ramp(soot, [[0, "#070707"], [1, "#27221e"]], 1, "background");
  const color = g.mix(background, glow, heat, 0, "color");
  g.phys({ relief: 0.02, autoAO: 0.3, emissiveIntensity: 6 });
  g.vary({ "time.speed": [0.45, 1.2], "phys.emissiveIntensity": [3, 9] });
  return g.out({ color, roughness: 0.88, height: soot, emission: glow });
};

export const organicPresets: (() => MaterialDoc)[] = [
  lava, coal, embers, flameBlue, flameGreen, flamePurple, flameRed, smoke, sparks, leather, cork, bark, moss, soil, snow,
];
