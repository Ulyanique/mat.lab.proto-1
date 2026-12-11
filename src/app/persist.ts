/**
 * Безопасная работа с localStorage: любая ошибка (квота, приватный режим,
 * повреждённый JSON) не должна ронять приложение.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | undefined {
  try {
    return (globalThis as { localStorage?: StorageLike }).localStorage;
  } catch {
    return undefined;
  }
}

/** Прочитать исходную строку, если хранилище доступно. */
export function loadText(key: string, storage?: StorageLike): string | null {
  try {
    return (storage ?? defaultStorage())?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Прочитать JSON из хранилища; при любой ошибке вернуть `fallback`. */
export function loadJSON<T>(key: string, fallback: T, storage?: StorageLike): T {
  try {
    const s = (storage ?? defaultStorage())?.getItem(key);
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Записать JSON в хранилище. false — не записалось (например, переполнена квота). */
export function saveJSON(key: string, value: unknown, storage?: StorageLike): boolean {
  try {
    const st = storage ?? defaultStorage();
    if (!st) return false;
    st.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Удалить ключ из хранилища (ошибки игнорируются). */
export function removeKey(key: string, storage?: StorageLike): void {
  try {
    (storage ?? defaultStorage())?.removeItem(key);
  } catch {
    /* ignore */
  }
}
