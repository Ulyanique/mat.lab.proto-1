import { describe, expect, it } from "vitest";
import { GROUP_MS, createHistory } from "../history";

describe("createHistory", () => {
  it("базовый цикл push → undo → redo", () => {
    const h = createHistory<string>();
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(false);

    h.push("A");
    h.push("B");
    expect(h.canUndo()).toBe(true);

    expect(h.undo("C")).toBe("B");
    expect(h.undo("B")).toBe("A");
    expect(h.undo("A")).toBeNull();

    expect(h.redo("A")).toBe("B");
    expect(h.redo("B")).toBe("C");
    expect(h.redo("C")).toBeNull();
    // оба шага повторены — future пуст, past снова полный
    expect(h.sizes()).toEqual({ past: 2, future: 0 });
  });

  it("одинаковый ключ в пределах GROUP_MS группируется в один шаг", () => {
    const h = createHistory<number>();
    const t0 = 1_000_000;
    h.push(1, "n1.x", t0);
    h.push(2, "n1.x", t0 + 100);
    h.push(3, "n1.x", t0 + 600);
    expect(h.sizes().past).toBe(1); // всё ещё один шаг

    h.push(4, "n1.x", t0 + 600 + GROUP_MS + 1); // окно истекло — новый шаг
    expect(h.sizes().past).toBe(2);
  });

  it("новый ключ сразу создаёт новый шаг", () => {
    const h = createHistory<number>();
    const t0 = 5_000;
    h.push(1, "a", t0);
    h.push(2, "b", t0 + 10);
    expect(h.sizes().past).toBe(2);
  });

  it("push без ключа — всегда новый шаг", () => {
    const h = createHistory<number>();
    h.push(1, undefined, 1000);
    h.push(2, undefined, 1010);
    expect(h.sizes().past).toBe(2);
  });

  it("новый push стирает future", () => {
    const h = createHistory<string>();
    // сценарий: A →изменение→ B →изменение→ C
    h.push("A"); // past: [A]
    h.push("B"); // past: [A, B]
    expect(h.undo("C")).toBe("B"); // состояние B, future: [C]
    expect(h.canRedo()).toBe(true);
    h.push("B"); // новая ветка из B — future стирается
    expect(h.canRedo()).toBe(false);
    expect(h.undo("D")).toBe("B");
  });

  it("undo сбрасывает группировку", () => {
    const h = createHistory<number>();
    const t0 = 10_000;
    h.push(1, "k", t0);
    h.undo(2);
    h.push(3, "k", t0 + 10); // после undo не должен склеиться со старым шагом
    expect(h.sizes().past).toBe(1);
  });

  it("лимит глубины: старые шаги вытесняются", () => {
    const h = createHistory<number>(3);
    for (let i = 0; i < 10; i++) h.push(i);
    expect(h.sizes().past).toBe(3); // остались только 7,8,9
    expect(h.undo(99)).toBe(9);
    expect(h.undo(9)).toBe(8);
    expect(h.undo(8)).toBe(7);
    expect(h.undo(7)).toBeNull();
  });

  it("clear очищает всё", () => {
    const h = createHistory<string>();
    h.push("A");
    h.undo("B");
    h.clear();
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(false);
  });

  it("невалидный limit — ошибка", () => {
    expect(() => createHistory(0)).toThrow();
    expect(() => createHistory(1.5)).toThrow();
  });
});
