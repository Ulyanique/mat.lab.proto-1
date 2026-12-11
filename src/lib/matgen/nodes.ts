import type { InputDef, MaterialDoc, NodeDef, OutputDef, ParamDef, ParamValue } from "./types";

// ---------- helpers ----------
const F = (name: string, label: string, def: number, min: number, max: number, step = 0.01, vary = 0.06): ParamDef => ({
  name, label, type: "float", def, min, max, step, vary,
});
const I = (name: string, label: string, def: number, min: number, max: number, vary = 0): ParamDef => ({
  name, label, type: "int", def, min, max, step: 1, vary,
});
const E = (name: string, label: string, options: string[], def = 0): ParamDef => ({
  name, label, type: "enum", def, options, vary: 0,
});
const B = (name: string, label: string, def = false): ParamDef => ({ name, label, type: "bool", def, vary: 0 });
const SEED: ParamDef = { name: "seed", label: "Seed", type: "seed", def: 1, vary: 1 };

const uvIn: InputDef = { name: "uv", label: "UV", kind: "uv" };
const fIn = (name: string, label: string, def = 0): InputDef => ({ name, label, kind: "float", def });
const cIn = (name: string, label: string, def = "#808080"): InputDef => ({ name, label, kind: "color", def });
const fOut = (name: string, label: string): OutputDef => ({ name, label, kind: "float" });
const cOut = (name: string, label: string): OutputDef => ({ name, label, kind: "color" });
const uvOut: OutputDef = { name: "uv", label: "UV", kind: "uv" };

const sd = (id: string) => `uint(${id}+0.5)`;
const PER = (c: { p: Record<string, string> }) => `periodOf(${c.p.scaleX}, ${c.p.scaleY})`;

const DEFS: NodeDef[] = [
  // ================= ВХОД =================
  {
    type: "coords", label: "Координаты", category: "Вход",
    inputs: [uvIn],
    outputs: [uvOut, fOut("u", "U"), fOut("v", "V"), fOut("radial", "Радиус"), fOut("angle", "Угол")],
    params: [],
    emit: (c) => `
      vec2 q = ${c.i.uv}.xy; vec2 d = q - 0.5;
      ${c.o.uv} = vec3(q, 0.0); ${c.o.u} = vec3(q.x); ${c.o.v} = vec3(q.y);
      ${c.o.radial} = vec3(length(d) * 2.0); ${c.o.angle} = vec3(atan(d.y, d.x) / TAU + 0.5);`,
  },
  {
    type: "value", label: "Значение", category: "Вход",
    inputs: [], outputs: [fOut("value", "Значение")],
    params: [F("value", "Значение", 0.5, -4, 4, 0.01, 0.1)],
    emit: (c) => `${c.o.value} = vec3(${c.p.value});`,
  },
  {
    type: "color", label: "Цвет", category: "Вход",
    inputs: [], outputs: [cOut("color", "Цвет")],
    params: [{ name: "color", label: "Цвет", type: "color", def: "#808080", vary: 1 }],
    emit: (c) => `${c.o.color} = ${c.p.color};`,
  },
  {
    // Анимация: сигнал течёт в граф как обычный float (см. инвариант в AGENTS §2).
    // uTime объявляет компилятор только при наличии этой ноды в графе; на t=0 даёт 0.
    type: "time", label: "Время", category: "Вход",
    inputs: [], outputs: [fOut("t", "Время (с)")],
    params: [F("speed", "Скорость", 1, 0, 4, 0.01, 0)],
    emit: (c) => `${c.o.t} = vec3(uTime * ${c.p.speed});`,
  },

  // ================= ГЕНЕРАТОРЫ =================
  {
    type: "noise", label: "Шум (fBm)", category: "Генераторы",
    inputs: [uvIn], outputs: [fOut("value", "Значение")],
    params: [
      I("scaleX", "Масштаб X", 4, 1, 512, 0.12), I("scaleY", "Масштаб Y", 4, 1, 512, 0.12),
      I("octaves", "Октавы", 5, 1, 12), I("lacunarity", "Лакунарность", 2, 2, 4),
      F("gain", "Gain", 0.5, 0.1, 0.95), E("mode", "Тип", ["fBm", "Ridged", "Billow"]), SEED,
    ],
    emit: (c) => `${c.o.value} = vec3(fbm(${c.i.uv}.xy, ${PER(c)}, int(${c.p.octaves} + 0.5), ${c.p.lacunarity}, ${c.p.gain}, int(${c.p.mode} + 0.5), ${sd(c.p.seed)}));`,
  },
  {
    type: "voronoi", label: "Вороной", category: "Генераторы",
    inputs: [uvIn],
    outputs: [fOut("f1", "Дистанция"), fOut("edge", "Граница"), fOut("cell", "Ячейка"), cOut("color", "Цвет ячейки"), fOut("facet", "Грань")],
    params: [
      I("scaleX", "Масштаб X", 8, 1, 256, 0.12), I("scaleY", "Масштаб Y", 8, 1, 256, 0.12),
      F("jitter", "Хаос", 1, 0, 1, 0.01, 0.1), E("metric", "Метрика", ["Евклид", "Манхэттен", "Чебышёв"]),
      F("facet", "Наклон граней", 0.6, 0, 3, 0.01, 0.1), SEED,
    ],
    emit: (c) => `
      float f1, e; ivec2 cid; vec2 dv; uint s = ${sd(c.p.seed)};
      voronoi(${c.i.uv}.xy, ${PER(c)}, ${c.p.jitter}, int(${c.p.metric} + 0.5), s, f1, e, cid, dv);
      ${c.o.f1} = vec3(clamp(f1, 0.0, 1.0)); ${c.o.edge} = vec3(clamp(e * 2.0, 0.0, 1.0));
      ${c.o.cell} = vec3(rnd(cid, s + 13u)); ${c.o.color} = rnd3(cid, s + 29u);
      vec2 sl = (rnd2(cid, s + 7u) - 0.5) * 2.0;
      ${c.o.facet} = vec3(clamp(0.5 - dot(sl, dv) * ${c.p.facet}, 0.0, 1.0));`,
  },
  {
    type: "waves", label: "Волны", category: "Генераторы",
    inputs: [uvIn], outputs: [fOut("value", "Высота")],
    params: [
      I("count", "Кол-во", 8, 1, 12), I("freq", "Макс. частота", 24, 2, 256, 0.15),
      F("gain", "Gain", 0.72, 0.3, 1), F("sharp", "Острота гребня", 0.3, 0, 1, 0.01, 0.2), SEED,
    ],
    emit: (c) => `
      float sum = 0.0, norm = 0.0; int cnt = int(${c.p.count} + 0.5); uint s = ${sd(c.p.seed)};
      for (int i = 0; i < 12; i++){
        if (i >= cnt) break;
        vec2 r = rnd2(ivec2(i, 7), s);
        float t = float(i) / float(max(cnt - 1, 1));
        float rad = max(${c.p.freq} * mix(0.15, 1.0, t), 1.0);
        float ang = r.x * TAU;
        vec2 k = floor(vec2(cos(ang), sin(ang)) * rad + 0.5);
        if (k.x == 0.0 && k.y == 0.0) k = vec2(1.0, 0.0);
        float ph = dot(k, ${c.i.uv}.xy) + r.y;
        float a = pow(${c.p.gain}, float(i));
        float sm = 0.5 + 0.5 * sin(TAU * ph);
        float sh = pow(1.0 - abs(sin(PI * ph)), 3.0);
        sum += mix(sm, sh, ${c.p.sharp}) * a; norm += a;
      }
      ${c.o.value} = vec3(sum / max(norm, 1e-4));`,
  },
  {
    type: "stripes", label: "Полосы", category: "Генераторы",
    inputs: [uvIn, fIn("offset", "Сдвиг", 0)], outputs: [fOut("value", "Значение")],
    params: [
      I("freqX", "Частота X", 8, -256, 256, 0.1), I("freqY", "Частота Y", 0, -256, 256),
      E("profile", "Профиль", ["Синус", "Пила", "Треугольник", "Меандр", "Гребень"]),
      F("warp", "Сдвиг ×", 1, 0, 40, 0.01, 0.1), F("phase", "Фаза", 0, 0, 1),
    ],
    emit: (c) => `
      float ph = floor(${c.p.freqX} + 0.5) * ${c.i.uv}.x + floor(${c.p.freqY} + 0.5) * ${c.i.uv}.y + ${c.p.phase} + ${c.f("offset")} * ${c.p.warp};
      ${c.o.value} = vec3(profile(ph, int(${c.p.profile} + 0.5)));`,
  },
  {
    type: "rings", label: "Кольца", category: "Генераторы",
    inputs: [uvIn, fIn("offset", "Сдвиг", 0)], outputs: [fOut("value", "Значение"), fOut("radius", "Радиус")],
    params: [
      F("cx", "Центр X", 0.5, -1, 2), F("cy", "Центр Y", 0.5, -1, 2), F("freq", "Частота", 12, 1, 120, 0.1, 0.1),
      F("squash", "Сжатие Y", 1, 0.2, 4), E("profile", "Профиль", ["Синус", "Пила", "Треугольник", "Меандр", "Гребень"], 1),
      F("warp", "Сдвиг ×", 1, 0, 40, 0.01, 0.1),
    ],
    emit: (c) => `
      vec2 d = ${c.i.uv}.xy - vec2(${c.p.cx}, ${c.p.cy}); d.y *= ${c.p.squash};
      float r = length(d);
      ${c.o.value} = vec3(profile(r * ${c.p.freq} + ${c.f("offset")} * ${c.p.warp}, int(${c.p.profile} + 0.5)));
      ${c.o.radius} = vec3(r * 2.0);`,
  },
  {
    type: "bricks", label: "Кирпичи / плитка", category: "Генераторы",
    inputs: [uvIn],
    outputs: [fOut("mask", "Маска"), fOut("edge", "Фаска"), fOut("id", "ID"), cOut("color", "Цвет ID"), uvOut],
    params: [
      I("cols", "Столбцы", 6, 1, 64), I("rows", "Ряды", 12, 2, 128),
      F("mortar", "Шов", 0.012, 0, 0.1, 0.0005, 0.1), F("soft", "Мягкость", 0.002, 0.0001, 0.05, 0.0001, 0),
      F("bevel", "Фаска ш.", 0.01, 0.0005, 0.1, 0.0005, 0.1), F("stagger", "Смещение", 1, 0, 1, 0.01, 0.1), SEED,
    ],
    emit: (c) => `
      float cols = max(floor(${c.p.cols} + 0.5), 1.0);
      float rows = max(2.0 * floor(${c.p.rows} * 0.5 + 0.5), 2.0);
      float rowI = floor(${c.i.uv}.y * rows);
      float par = mod(rowI, 2.0);
      vec2 q = vec2(${c.i.uv}.x * cols + par * ${c.p.stagger} * 0.5, ${c.i.uv}.y * rows);
      vec2 cell = floor(q); vec2 f = q - cell;
      float e = min(min(f.x, 1.0 - f.x) / cols, min(f.y, 1.0 - f.y) / rows);
      float mw = ${c.p.mortar} * 0.5;
      ${c.o.mask} = vec3(smoothstep(mw, mw + ${c.p.soft}, e));
      ${c.o.edge} = vec3(clamp((e - mw) / ${c.p.bevel}, 0.0, 1.0));
      ivec2 id = ivec2(imod(int(cell.x), int(cols)), imod(int(cell.y), int(rows)));
      uint s = ${sd(c.p.seed)};
      ${c.o.id} = vec3(rnd(id, s)); ${c.o.color} = rnd3(id, s + 3u); ${c.o.uv} = vec3(f, 0.0);`,
  },
  {
    type: "weave", label: "Плетение", category: "Генераторы",
    inputs: [uvIn],
    outputs: [fOut("height", "Высота"), fOut("top", "Верхняя нить"), fOut("thread", "ID нити"), fOut("ao", "AO")],
    params: [I("n", "Нитей", 32, 4, 256, 0.1), E("pattern", "Переплетение", ["Полотно", "Саржа 2/2"]), F("round", "Округлость", 0.75, 0.3, 1), SEED],
    emit: (c) => `
      float N = max(4.0 * floor(${c.p.n} * 0.25 + 0.5), 4.0);
      vec2 q = ${c.i.uv}.xy * N; vec2 cc = floor(q); vec2 f = q - cc;
      int ix = int(cc.x), iy = int(cc.y);
      bool wTop = (int(${c.p.pattern} + 0.5) == 0) ? (imod(ix + iy, 2) == 0) : (imod(ix + iy, 4) < 2);
      float px = sin(PI * f.x), py = sin(PI * f.y);
      float rd = ${c.p.round};
      float top = wTop ? pow(py, rd) * (0.72 + 0.28 * px) : pow(px, rd) * (0.72 + 0.28 * py);
      float under = wTop ? px * (0.5 + 0.5 * py) : py * (0.5 + 0.5 * px);
      float h = max(top, under * 0.55);
      int n = int(N);
      ${c.o.height} = vec3(h); ${c.o.top} = vec3(wTop ? 1.0 : 0.0);
      ${c.o.thread} = vec3(rnd(ivec2(imod(wTop ? iy : ix, n), wTop ? 1 : 2), ${sd(c.p.seed)}));
      ${c.o.ao} = vec3(smoothstep(0.0, 0.6, h));`,
  },
  {
    type: "scratches", label: "Царапины", category: "Генераторы",
    inputs: [uvIn], outputs: [fOut("value", "Значение")],
    params: [
      I("density", "Плотность", 16, 1, 128, 0.15), I("lines", "Линий/ячейку", 2, 1, 4),
      F("length", "Длина", 0.7, 0.05, 1), F("width", "Ширина", 0.015, 0.001, 0.12, 0.001, 0.1),
      F("angle", "Угол°", 0, -180, 180, 1, 0.3), F("spread", "Разброс°", 360, 0, 360, 1, 0.1), SEED,
    ],
    emit: (c) => `
      float D = max(floor(${c.p.density} + 0.5), 1.0);
      vec2 p = ${c.i.uv}.xy * D; ivec2 per = ivec2(int(D)); vec2 fl = floor(p);
      ivec2 i0 = ivec2(fl); vec2 f = p - fl; float acc = 0.0; int nl = int(${c.p.lines} + 0.5);
      uint s = ${sd(c.p.seed)};
      for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++){
        ivec2 g = ivec2(i, j); ivec2 cc = imod2(i0 + g, per);
        for (int k = 0; k < 4; k++){
          if (k >= nl) break;
          uint sk = s + uint(k) * 17u;
          vec3 r = rnd3(cc, sk);
          vec2 d = f - (vec2(g) + r.xy);
          float ang = radians(${c.p.angle}) + (r.z - 0.5) * radians(${c.p.spread});
          vec2 dir = vec2(cos(ang), sin(ang));
          float along = dot(d, dir), across = dot(d, vec2(-dir.y, dir.x));
          float hl = ${c.p.length} * (0.3 + 0.7 * rnd(cc, sk + 5u));
          float w = ${c.p.width} * (0.5 + rnd(cc, sk + 9u));
          float a = (1.0 - smoothstep(0.0, w, abs(across))) * (1.0 - smoothstep(hl * 0.6, hl, abs(along)));
          acc = max(acc, a * (0.4 + 0.6 * rnd(cc, sk + 11u)));
        }
      }
      ${c.o.value} = vec3(acc);`,
  },
  {
    type: "grain", label: "Зерно (white noise)", category: "Генераторы",
    inputs: [uvIn], outputs: [fOut("value", "Значение"), cOut("color", "Цвет")],
    params: [I("res", "Разрешение", 512, 8, 2048), SEED],
    emit: (c) => `
      float R = max(floor(${c.p.res} + 0.5), 1.0);
      ivec2 p = imod2(ivec2(floor(${c.i.uv}.xy * R)), ivec2(int(R)));
      ${c.o.value} = vec3(rnd(p, ${sd(c.p.seed)})); ${c.o.color} = rnd3(p, ${sd(c.p.seed)} + 1u);`,
  },

  // ================= UV =================
  {
    type: "warp", label: "Искажение (warp)", category: "UV",
    inputs: [uvIn], outputs: [uvOut],
    params: [I("scaleX", "Масштаб X", 3, 1, 64, 0.12), I("scaleY", "Масштаб Y", 3, 1, 64, 0.12), I("octaves", "Октавы", 4, 1, 8), F("strength", "Сила", 0.05, 0, 0.5, 0.001, 0.1), SEED],
    emit: (c) => `
      ivec2 per = ${PER(c)}; int oc = int(${c.p.octaves} + 0.5); uint s = ${sd(c.p.seed)};
      float dx = fbm(${c.i.uv}.xy, per, oc, 2.0, 0.5, 0, s) - 0.5;
      float dy = fbm(${c.i.uv}.xy, per, oc, 2.0, 0.5, 0, s + 31u) - 0.5;
      ${c.o.uv} = vec3(${c.i.uv}.xy + vec2(dx, dy) * 2.0 * ${c.p.strength}, 0.0);`,
  },
  {
    type: "uvOffset", label: "Сдвиг UV по значению", category: "UV",
    inputs: [uvIn, fIn("value", "Значение", 0)], outputs: [uvOut],
    params: [F("ax", "Сила X", 0, -64, 64, 0.001, 0.1), F("ay", "Сила Y", 0.5, -64, 64, 0.001, 0.1), F("bias", "Смещение", 0, 0, 1)],
    emit: (c) => `${c.o.uv} = vec3(${c.i.uv}.xy + (${c.f("value")} - ${c.p.bias}) * vec2(${c.p.ax}, ${c.p.ay}), 0.0);`,
  },
  {
    type: "transform", label: "Трансформ UV", category: "UV",
    inputs: [uvIn], outputs: [uvOut],
    params: [I("sx", "Тайлов X", 1, -64, 64), I("sy", "Тайлов Y", 1, -64, 64), F("ox", "Сдвиг X", 0, -1, 1, 0.001, 0.2), F("oy", "Сдвиг Y", 0, -1, 1, 0.001, 0.2), B("swap", "Поменять X/Y")],
    emit: (c) => `
      vec2 q = ${c.i.uv}.xy; if (${c.p.swap} > 0.5) q = q.yx;
      ${c.o.uv} = vec3(q * vec2(floor(${c.p.sx} + 0.5), floor(${c.p.sy} + 0.5)) + vec2(${c.p.ox}, ${c.p.oy}), 0.0);`,
  },

  // ================= ЦВЕТ / МАТЕМАТИКА =================
  {
    type: "ramp", label: "Цветовая рампа", category: "Цвет",
    inputs: [fIn("t", "Значение", 0.5)], outputs: [cOut("color", "Цвет")],
    params: [
      E("interp", "Интерполяция", ["Линейная", "Плавная", "Ступени"]),
      {
        name: "stops", label: "Рампа", type: "ramp", vary: 1,
        def: [{ pos: 0, color: "#000000" }, { pos: 1, color: "#ffffff" }],
      },
    ],
    emit: (c) => `${c.o.color} = rampEval(${c.p.stops}, ${c.p.stops}_n, ${c.f("t")}, int(${c.p.interp} + 0.5));`,
  },
  {
    type: "mix", label: "Смешать", category: "Цвет",
    inputs: [cIn("a", "A", "#808080"), cIn("b", "B", "#ffffff"), fIn("fac", "Фактор", 0.5)],
    outputs: [cOut("color", "Результат")],
    params: [E("mode", "Режим", ["Mix", "Multiply", "Screen", "Overlay", "Add", "Subtract", "Difference", "Darken", "Lighten", "Soft light"]), B("clamp", "Clamp", true)],
    emit: (c) => `
      vec3 r = mix(${c.i.a}, blendMode(${c.i.a}, ${c.i.b}, int(${c.p.mode} + 0.5)), clamp(${c.f("fac")}, 0.0, 1.0));
      ${c.o.color} = ${c.p.clamp} > 0.5 ? clamp(r, 0.0, 1.0) : r;`,
  },
  {
    type: "levels", label: "Уровни", category: "Цвет",
    inputs: [cIn("v", "Вход", "#808080")], outputs: [cOut("out", "Выход")],
    params: [F("inMin", "Вход мин", 0, -1, 2, 0.001, 0.05), F("inMax", "Вход макс", 1, -1, 2, 0.001, 0.05), F("gamma", "Гамма", 1, 0.1, 4, 0.01, 0.08), F("outMin", "Выход мин", 0, -1, 2, 0.001, 0), F("outMax", "Выход макс", 1, -1, 2, 0.001, 0), B("clamp", "Clamp", true)],
    emit: (c) => `
      vec3 t = (${c.i.v} - ${c.p.inMin}) / (${c.p.inMax} - ${c.p.inMin} + 1e-6);
      if (${c.p.clamp} > 0.5) t = clamp(t, 0.0, 1.0);
      t = pow(max(t, 0.0), vec3(1.0 / ${c.p.gamma}));
      ${c.o.out} = mix(vec3(${c.p.outMin}), vec3(${c.p.outMax}), t);`,
  },
  {
    type: "math", label: "Математика", category: "Цвет",
    inputs: [fIn("a", "A", 0.5), fIn("b", "B", 0.5)], outputs: [fOut("value", "Значение")],
    params: [
      E("op", "Операция", ["A + B", "A − B", "A × B", "A ÷ B", "A ^ B", "min", "max", "A > B", "A < B", "|A − B|", "fract(A·B)", "√A", "dome(A/B)", "1 − A", "sin(A·B)"], 2),
      B("clamp", "Clamp"),
    ],
    emit: (c) => `
      float a = ${c.f("a")}, b = ${c.f("b")}; int op = int(${c.p.op} + 0.5); float r = a;
      if (op == 0) r = a + b; else if (op == 1) r = a - b; else if (op == 2) r = a * b;
      else if (op == 3) r = a / (abs(b) < 1e-5 ? 1e-5 : b); else if (op == 4) r = pow(max(a, 0.0), b);
      else if (op == 5) r = min(a, b); else if (op == 6) r = max(a, b);
      else if (op == 7) r = a > b ? 1.0 : 0.0; else if (op == 8) r = a < b ? 1.0 : 0.0;
      else if (op == 9) r = abs(a - b); else if (op == 10) r = fract(a * b);
      else if (op == 11) r = sqrt(max(a, 0.0)); else if (op == 12){ float k = a / max(b, 1e-5); r = sqrt(max(1.0 - k * k, 0.0)); }
      else if (op == 13) r = 1.0 - a; else if (op == 14) r = 0.5 + 0.5 * sin(a * b * TAU);
      if (${c.p.clamp} > 0.5) r = clamp(r, 0.0, 1.0);
      ${c.o.value} = vec3(r);`,
  },
  {
    type: "colorAdjust", label: "Коррекция цвета", category: "Цвет",
    inputs: [cIn("color", "Цвет", "#808080")], outputs: [cOut("out", "Цвет")],
    params: [F("hue", "Тон", 0, -0.5, 0.5, 0.001, 0.05), F("sat", "Насыщ.", 1, 0, 2, 0.01, 0.1), F("val", "Яркость", 1, 0, 3, 0.01, 0.1), F("contrast", "Контраст", 1, 0, 3, 0.01, 0.1)],
    emit: (c) => `
      vec3 h = rgb2hsv(max(${c.i.color}, 0.0)); h.x = fract(h.x + ${c.p.hue}); h.y = clamp(h.y * ${c.p.sat}, 0.0, 1.0);
      vec3 r = hsv2rgb(h) * ${c.p.val};
      ${c.o.out} = max((r - 0.18) * ${c.p.contrast} + 0.18, 0.0);`,
  },
  {
    type: "invert", label: "Инверсия", category: "Цвет",
    inputs: [cIn("color", "Цвет", "#808080")], outputs: [cOut("out", "Цвет")], params: [],
    emit: (c) => `${c.o.out} = 1.0 - ${c.i.color};`,
  },
  {
    type: "combine", label: "Собрать RGB", category: "Цвет",
    inputs: [fIn("r", "R", 0), fIn("g", "G", 0), fIn("b", "B", 0)], outputs: [cOut("color", "Цвет")], params: [],
    emit: (c) => `${c.o.color} = vec3(${c.f("r")}, ${c.f("g")}, ${c.f("b")});`,
  },
  {
    type: "separate", label: "Разделить RGB", category: "Цвет",
    inputs: [cIn("color", "Цвет", "#808080")], outputs: [fOut("r", "R"), fOut("g", "G"), fOut("b", "B")], params: [],
    emit: (c) => `${c.o.r} = vec3(${c.i.color}.r); ${c.o.g} = vec3(${c.i.color}.g); ${c.o.b} = vec3(${c.i.color}.b);`,
  },

  // ================= ВЫХОД =================
  {
    type: "output", label: "Выход материала", category: "Выход", width: 190,
    inputs: [
      cIn("color", "Base color", "#cccccc"), fIn("roughness", "Roughness", 0.5), fIn("metalness", "Metalness", 0),
      fIn("height", "Height", 0.5), fIn("ao", "AO", 1), cIn("emission", "Emission", "#000000"),
      fIn("transmission", "Transmission ×", 1), fIn("thickness", "Thickness ×", 1),
    ],
    outputs: [], params: [], emit: () => "",
  },
];

export const NODE_LIST: NodeDef[] = DEFS;
export const NODE_DEFS: Record<string, NodeDef> = Object.fromEntries(DEFS.map((d) => [d.type, d]));
export const NODE_CATEGORIES = ["Вход", "Генераторы", "UV", "Цвет"];

/** Анимированный материал: граф содержит ноду time → компилятор объявляет uniform uTime. */
export function isAnimated(doc: MaterialDoc): boolean {
  return doc.nodes.some((n) => n.type === "time");
}

export function defaultParams(type: string): Record<string, ParamValue> {
  const d = NODE_DEFS[type];
  const out: Record<string, ParamValue> = {};
  for (const p of d.params) out[p.name] = Array.isArray(p.def) ? p.def.map((s) => ({ ...s })) : p.def;
  return out;
}
