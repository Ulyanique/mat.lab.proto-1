import { describe, expect, it } from "vitest";
import { slug } from "../filename";

describe("slug", () => {
  it("базовые случаи", () => {
    expect(slug("Дуб")).toBe("дуб");
    expect(slug("Oak Wood!")).toBe("oak_wood");
    expect(slug("  ---  ")).toBe("material");
    expect(slug("")).toBe("material");
    expect(slug("metal_gold_satin")).toBe("metal_gold_satin");
  });

  it("результат безопасен для имени файла", () => {
    const s = slug('My <Material>: "тест" / 42');
    expect(s).toMatch(/^[a-zа-яё0-9_]+$/i);
    expect(s.startsWith("_")).toBe(false);
    expect(s.endsWith("_")).toBe(false);
  });
});
