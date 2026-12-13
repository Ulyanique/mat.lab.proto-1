import { describe, expect, it, vi } from "vitest";
import { PendingSave } from "../pendingSave";

describe("ожидающее сохранение", () => {
  it("не записывает без изменений и уведомляет только о смене состояния", () => {
    const pending = new PendingSave<number>();
    const states: boolean[] = [];
    const unsubscribe = pending.subscribe((state) => states.push(state));
    const save = vi.fn(() => true);
    expect(pending.flush(save)).toBe(true);
    expect(save).not.toHaveBeenCalled();
    pending.stage(1);
    pending.stage(2);
    expect(pending.flush(save)).toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith(2);
    expect(states).toEqual([false, true, false]);
    unsubscribe();
    pending.stage(3);
    expect(states).toEqual([false, true, false]);
  });

  it("сохраняет ожидающие данные при отказе и очищает только при успехе", () => {
    const pending = new PendingSave<object>();
    const value = {};
    pending.stage(value);
    expect(pending.flush(() => false)).toBe(false);
    pending.markSaved({});
    expect(pending.flush((next) => next === value)).toBe(true);
    const save = vi.fn(() => true);
    expect(pending.flush(save)).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it("не теряет более свежую запись, добавленную во время сохранения", () => {
    const pending = new PendingSave<number>();
    pending.stage(1);
    expect(pending.flush(() => { pending.stage(2); return true; })).toBe(false);
    const save = vi.fn(() => true);
    expect(pending.flush(save)).toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith(2);
  });
});
