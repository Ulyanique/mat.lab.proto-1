import { describe, expect, it } from "vitest";
import { exportProgressText, mapProgress } from "../exportProgress";

describe("прогресс экспорта", () => {
  it("различает подготовку, готовые карты и упаковку", () => {
    expect(exportProgressText({ stage: "baking" })).toBe("Подготовка карт…");
    expect(exportProgressText(mapProgress({ completed: 3, total: 9, name: "roughness.png" }))).toBe("Готово карт: 3 из 9");
    expect(exportProgressText({ stage: "zip", total: 9 })).toBe("Готово карт: 9 из 9 · Упаковка ZIP…");
  });
});
