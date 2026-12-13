import { describe, expect, it } from "vitest";
import { StorageGuard } from "../storageGuard";
import { readText, type StorageLike } from "../persist";

function store(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
}

describe("защита локальной записи", () => {
  it("обновляет исходное значение только после успешной записи", () => {
    const storage = store();
    const guard = new StorageGuard("k", readText("k", storage), storage);
    expect(guard.save({ x: 1 })).toBe(true);
    expect(guard.observe('{"x":1}')).toBeNull();
    expect(guard.save({ x: 2 })).toBe(true);
    expect(storage.data.get("k")).toBe('{"x":2}');
  });

  it("замечает внешнюю запись до получения события и блокирует дальнейшие записи", () => {
    const storage = store();
    storage.data.set("k", "old");
    const guard = new StorageGuard("k", readText("k", storage), storage);
    storage.data.set("k", "remote");
    expect(guard.save({ local: true })).toBe(false);
    expect(guard.reason).toBe("conflict");
    storage.data.set("k", "old");
    expect(guard.save({ local: true })).toBe(false);
    expect(storage.data.get("k")).toBe("old");
  });

  it("наблюдает удаление и не разблокируется при возврате прежнего значения", () => {
    const storage = store();
    storage.data.set("k", "old");
    const guard = new StorageGuard("k", readText("k", storage), storage);
    expect(guard.observe(null)).toBe("conflict");
    expect(guard.observe("old")).toBe("conflict");
    expect(guard.save({ local: true })).toBe(false);
  });

  it("недоступное чтение в начале или при записи блокирует ключ, не пытаясь писать", () => {
    const storage = store();
    let denied = false;
    const restricted = { ...storage, getItem: (k: string) => { if (denied) throw Error("denied"); return storage.getItem(k); } };
    const guard = new StorageGuard("k", readText("k", restricted), restricted);
    denied = true;
    expect(guard.save({ x: 1 })).toBe(false);
    expect(guard.reason).toBe("read");
    const initialFailure = new StorageGuard("k", readText("k", restricted), restricted);
    denied = false;
    expect(guard.save({ x: 1 })).toBe(false);
    expect(initialFailure.save({ x: 1 })).toBe(false);
    expect(storage.data.has("k")).toBe(false);
  });

  it("ошибка записи не блокирует повтор, ключи независимы", () => {
    const storage = store();
    let denied = true;
    const restricted = { ...storage, setItem: (k: string, v: string) => { if (denied) throw Error("quota"); storage.setItem(k, v); } };
    const a = new StorageGuard("a", readText("a", restricted), restricted);
    const b = new StorageGuard("b", readText("b", restricted), restricted);
    expect(a.save({ x: 1 })).toBe(false);
    expect(a.reason).toBeNull();
    denied = false;
    expect(a.save({ x: 1 })).toBe(true);
    a.observe("remote");
    expect(b.save({ x: 2 })).toBe(true);
  });
});
