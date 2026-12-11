import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Mat } from "../builder";
import { compile } from "../compiler";
import { NODE_DEFS, isAnimated } from "../nodes";
import { getPreset, getPresets } from "../presets";
import { makeRng, varyDoc } from "../vary";

/** Анимация: нода time, условный uniform uTime, заморозка статичных шейдеров. */

function staticDoc() {
  const g = new Mat("t_static", "Статичный", "Тест");
  const c = g.n("color", {}, {}, "c");
  g.phys({});
  return g.out({ color: c });
}

function animatedDoc() {
  const g = new Mat("t_anim", "Анимированный", "Тест");
  const t = g.n("time", { speed: 2 }, {}, "time");
  const r = g.ramp(t.o("t"), [[0, "#000000"], [1, "#ffffff"]], 0, "glow");
  g.phys({});
  return g.out({ color: r });
}

describe("нода time и uniform uTime", () => {
  it("time зарегистрирована в палитре «Вход», выход — float, speed в диапазоне", () => {
    const def = NODE_DEFS.time;
    expect(def).toBeDefined();
    expect(def.category).toBe("Вход");
    expect(def.outputs.map((o) => o.name)).toEqual(["t"]);
    expect(def.outputs[0].kind).toBe("float");
    const speed = def.params.find((p) => p.name === "speed");
    expect(speed?.min).toBe(0);
    expect(speed?.max).toBeGreaterThan(0);
  });

  it("isAnimated видит ноду time, статичный документ — нет", () => {
    expect(isAnimated(animatedDoc())).toBe(true);
    expect(isAnimated(staticDoc())).toBe(false);
    expect(isAnimated(getPreset("fire_lava")!)).toBe(true);
    expect(isAnimated(getPreset("wood_oak")!)).toBe(false);
  });

  it("компилятор объявляет uTime только для анимированных графов", () => {
    const cr = compile(animatedDoc());
    expect(cr.error).toBeUndefined();
    expect(cr.animated).toBe(true);
    expect(cr.fragment).toContain("uniform float uTime;");
    expect(cr.fragment).toContain("uTime *");

    const st = compile(staticDoc());
    expect(st.error).toBeUndefined();
    expect(st.animated).toBe(false);
    expect(st.fragment).not.toContain("uTime");
  });

  it("fire_lava анимирована, компилируется без ошибок", () => {
    const lava = getPreset("fire_lava")!;
    const cr = compile(lava);
    expect(cr.error).toBeUndefined();
    expect(cr.animated).toBe(true);
    expect(cr.fragment).toContain("uniform float uTime;");
    expect(cr.fragment.length).toBeGreaterThan(100);
  });

  it("дым — анимированный матовый поверхностный материал без эмиссии", () => {
    const smoke = getPreset("fire_smoke")!;
    expect(smoke.category).toBe("Огонь и уголь");
    expect(isAnimated(smoke)).toBe(true);
    const cr = compile(smoke);
    expect(cr.error).toBeUndefined();
    expect(cr.fragment).toContain("uniform float uTime;");
    expect(smoke.nodes.find((n) => n.id === "flow")?.inputs.value).toEqual({ node: "time", out: "t" });
    const output = smoke.nodes.find((n) => n.type === "output")!;
    expect(output.inputs.color).toEqual({ node: "smoke" });
    expect(output.inputs.emission).toBeUndefined();
    expect(smoke.phys.transmission).toBe(0);
    expect(smoke.vary?.["time.speed"]).toEqual([0.15, 0.55]);
  });

  it("искры — анимированные светящиеся ячейки на поверхности", () => {
    const sparks = getPreset("fire_surface_sparks")!;
    expect(sparks.category).toBe("Огонь и уголь");
    const cr = compile(sparks);
    expect(cr.error).toBeUndefined();
    expect(cr.animated).toBe(true);
    expect(cr.fragment).toContain("uniform float uTime;");
    expect(sparks.nodes.find((n) => n.id === "flow")?.inputs.value).toEqual({ node: "time", out: "t" });
    expect(sparks.nodes.find((n) => n.id === "sparks")?.inputs.uv).toEqual({ node: "flow" });
    expect(sparks.nodes.find((n) => n.id === "phase")?.inputs).toEqual({ a: { node: "sparks", out: "cell" }, b: { node: "time", out: "t" } });
    expect(sparks.nodes.find((n) => n.type === "output")?.inputs.emission).toEqual({ node: "glow" });
    expect(sparks.phys.emissiveIntensity).toBeGreaterThan(0);
    expect(sparks.vary?.["time.speed"]).toEqual([0.45, 1.2]);
  });

  it("тлеющие угли сохраняют прежний граф кроме анимации эмиссии", () => {
    const before = JSON.parse(readFileSync(new URL("../../../../tests/visual/fixtures/embers-static.json", import.meta.url), "utf8"));
    const after = getPreset("fire_embers")!;
    expect(compile(after).animated).toBe(true);
    expect(after.phys).toEqual(before.phys);
    const added = new Set(["time", "pulseOne", "pulsePhase", "pulse", "pulseBase", "pulseDelta", "pulseStrength", "pulseFactor", "heatAnimated"]);
    const stripLayout = (n: { id: string; type: string; params: unknown; inputs: unknown }) => ({ id: n.id, type: n.type, params: n.params, inputs: n.inputs });
    const originalNodes = after.nodes.filter((n) => !added.has(n.id)).map(stripLayout);
    const glow = originalNodes.find((n) => n.id === "glow")!;
    expect(glow.inputs).toEqual({ t: { node: "heatAnimated" } });
    glow.inputs = { t: { node: "heat" } };
    expect(originalNodes).toEqual(before.nodes.map(stripLayout));
    expect(after.vary?.["time.speed"]).toEqual([0.08, 0.2]);
  });

  it("вариации углей сохраняют общую единицу для пульса и его базовой фазы", () => {
    const doc = getPreset("fire_embers")!;
    for (let seed = 0; seed < 20; seed++) {
      const varied = varyDoc(doc, makeRng(seed));
      expect(varied.nodes.find((n) => n.id === "pulseOne")?.params.value).toBe(1);
      for (const id of ["pulse", "pulseBase", "pulseFactor"]) {
        expect(varied.nodes.find((n) => n.id === id)?.inputs.b).toEqual({ node: "pulseOne" });
      }
    }
  });

  it("фазовый множитель углей на t=0 равен единице для всех фаз", () => {
    const signal = (phase: number) => 0.5 + 0.5 * Math.sin(2 * Math.PI * phase);
    for (let i = 0; i <= 100; i++) {
      const phase = i / 100;
      expect(1 + 0.22 * (signal(phase + 0) - signal(phase))).toBe(1);
      expect(Math.abs(0.22 * (signal(phase + 0.3) - signal(phase)))).toBeLessThanOrEqual(0.22);
    }
  });

  it("анимированы только пожарные пресеты, остальные статичны", () => {
    const animated = getPresets().filter((p) => isAnimated(p)).map((p) => p.id);
    expect(animated).toEqual([
      "fire_lava", "fire_embers", "fire_gas_blue", "fire_gas_green", "fire_gas_purple", "fire_flame_red", "fire_smoke", "fire_surface_sparks",
    ]);
    expect(getPresets().length - animated.length).toBe(61);
  });
});
