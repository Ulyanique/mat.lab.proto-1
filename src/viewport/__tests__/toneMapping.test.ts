import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { DEFAULT_TONE_MAPPING, normalizeToneMapping, threeToneMapping, TONE_MAPPINGS } from "../toneMapping";

describe("тонмаппинг предпросмотра", () => {
  it("сохраняет каждый поддерживаемый режим и переводит его в three.js", () => {
    expect(TONE_MAPPINGS).toEqual(["aces", "agx", "neutral", "none"]);
    expect(TONE_MAPPINGS.map(normalizeToneMapping)).toEqual(TONE_MAPPINGS);
    expect(TONE_MAPPINGS.map(threeToneMapping)).toEqual([
      THREE.ACESFilmicToneMapping, THREE.AgXToneMapping, THREE.NeutralToneMapping, THREE.NoToneMapping,
    ]);
  });

  it("для старых и повреждённых настроек использует прежний ACES", () => {
    for (const value of [undefined, null, "", "ACES", "constructor", {}, 0, NaN, false]) {
      expect(normalizeToneMapping(value)).toBe(DEFAULT_TONE_MAPPING);
    }
    expect(DEFAULT_TONE_MAPPING).toBe("aces");
  });
});
