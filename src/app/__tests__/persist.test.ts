import { describe, expect, it } from "vitest";
import { loadJSON, loadText, readText, removeKey, saveJSON, type StorageLike } from "../persist";

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe("persist", () => {
  it("save → loadround-trip", () => {
    const st = fakeStorage();
    expect(saveJSON("k", { a: 1, b: "x" }, st)).toBe(true);
    expect(loadJSON("k", null, st)).toEqual({ a: 1, b: "x" });
  });

  it("отсутствующий ключ → fallback", () => {
    const st = fakeStorage();
    expect(loadJSON("нет", "дефолт", st)).toBe("дефолт");
  });

  it("возвращает исходную строку для восстановления и переносит ошибку доступа", () => {
    const st = fakeStorage();
    st.data.set("bad", "{не json");
    expect(loadText("bad", st)).toBe("{не json");
    expect(loadText("нет", st)).toBeNull();
    expect(loadText("bad", { ...st, getItem: () => { throw new Error("blocked"); } })).toBeNull();
  });

  it("различает отсутствующий ключ, пустую строку и ошибку чтения", () => {
    const st = fakeStorage();
    expect(readText("k", st)).toEqual({ ok: true, value: null });
    st.data.set("k", "");
    expect(readText("k", st)).toEqual({ ok: true, value: "" });
    expect(readText("k", { ...st, getItem: () => { throw new Error("blocked"); } })).toEqual({ ok: false });
  });

  it("повреждённый JSON → fallback, не исключение", () => {
    const st = fakeStorage();
    st.data.set("bad", "{не json");
    expect(loadJSON("bad", 42, st)).toBe(42);
  });

  it("переполненная квота → saveJSON false, без исключения", () => {
    const st: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => undefined,
    };
    expect(saveJSON("k", { big: true }, st)).toBe(false);
    expect(loadJSON("k", "fallback", st)).toBe("fallback");
  });

  it("removeKey удаляет ключ", () => {
    const st = fakeStorage();
    saveJSON("k", 1, st);
    removeKey("k", st);
    expect(loadJSON("k", null, st)).toBeNull();
  });

  it("removeKey не бросает при ошибке", () => {
    const st: StorageLike = {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => {
        throw new Error("boom");
      },
    };
    expect(() => removeKey("k", st)).not.toThrow();
  });
});
