import { describe, expect, it } from "vitest";
import { getPresets } from "../presets";
import { normalizeDoc } from "../normalize";
import { compile } from "../compiler";
import { NODE_DEFS } from "../nodes";
import type { MaterialDoc } from "../types";

/**
 * Property-based свип крайних значений параметров — идея parts.lab.proto-4
 * (`scripts/test-all.ts`, см. docs/exchange/2026-12-04-parts-1-4-cross-review.md
 * и LABS PRACTICES).
 *
 * В mat значения параметров — uniform'ы (инвариант matgen #1), исходник шейдера
 * от них не зависит, поэтому свип проверяет не изменение GLSL, а устойчивость
 * коэрции/нормализации на границах диапазонов: normalizeDoc не падает и не
 * «уводит» значения, результат идемпотентен, compile остаётся без ошибок.
 */

interface EdgeCase {
  label: string;
  apply: (doc: MaterialDoc) => void;
}

function edgeCases(preset: MaterialDoc): EdgeCase[] {
  const cases: EdgeCase[] = [];
  for (const node of preset.nodes) {
    const def = NODE_DEFS[node.type];
    if (!def) continue;
    for (const pd of def.params) {
      const write = (value: number | boolean) => (doc: MaterialDoc): void => {
        const target = doc.nodes.find((n) => n.id === node.id);
        if (target) target.params[pd.name] = value;
      };
      if ((pd.type === "float" || pd.type === "int") && pd.min !== undefined && pd.max !== undefined) {
        for (const [edge, value] of [
          ["min", pd.min],
          ["max", pd.max],
        ] as const) {
          cases.push({ label: `${preset.id}: ${node.id}.${pd.name}=${edge}(${value})`, apply: write(value) });
        }
      } else if (pd.type === "enum" && pd.options) {
        pd.options.forEach((opt, i) => {
          cases.push({ label: `${preset.id}: ${node.id}.${pd.name}=enum[${i}]=${opt}`, apply: write(i) });
        });
      } else if (pd.type === "bool") {
        for (const value of [true, false]) {
          cases.push({ label: `${preset.id}: ${node.id}.${pd.name}=${value}`, apply: write(value) });
        }
      }
    }
  }
  return cases;
}

describe("property-based свип пресетов (крайние значения параметров)", () => {
  const sweep = getPresets().map((preset) => ({ preset, cases: edgeCases(preset) }));

  it("свип непустой: не меньше 500 крайних случаев", () => {
    const total = sweep.reduce((sum, s) => sum + s.cases.length, 0);
    expect(total, "проверь NODE_DEFS/пресеты — свип не набрал случаев").toBeGreaterThan(500);
  });

  for (const { preset, cases } of sweep) {
    it(`${preset.id} — ${cases.length} крайних случаев`, () => {
      const failures: string[] = [];
      for (const c of cases) {
        const doc = JSON.parse(JSON.stringify(preset)) as MaterialDoc;
        c.apply(doc);
        try {
          const normalized = normalizeDoc(doc);
          const again = normalizeDoc(JSON.parse(JSON.stringify(normalized)) as MaterialDoc);
          if (JSON.stringify(again) !== JSON.stringify(normalized)) {
            failures.push(`${c.label}: normalizeDoc не идемпотентен`);
          }
          const cr = compile(normalized);
          if (cr.error) failures.push(`${c.label}: ${cr.error}`);
          else if (cr.fragment.length <= 100) failures.push(`${c.label}: пустой фрагмент`);
        } catch (e) {
          failures.push(`${c.label}: ${(e as Error).message}`);
        }
      }
      expect(
        failures.length ? `${failures.length} ошибок:\n${failures.slice(0, 10).join("\n")}` : "",
        `${preset.id}: свип крайних значений`,
      ).toBe("");
    });
  }
});
