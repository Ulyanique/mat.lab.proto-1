import { describe, expect, it } from "vitest";
import { cn } from "../cn";

describe("cn", () => {
  it("склеивает классы и отбрасывает falsy", () => {
    expect(cn("a", "b")).toBe("a b");
    expect(cn("a", undefined, null, "", "c")).toBe("a c");
  });
  it("tailwind-merge убирает конфликты", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
  });
});
