import { readText, saveText, type StorageLike, type StorageRead } from "./persist";

export type StorageLock = "read" | "conflict";

/** Защита одного ключа: замеченный конфликт/ошибка чтения блокирует его до перезагрузки. */
export class StorageGuard {
  private baseline: string | null;
  private lock: StorageLock | null;

  constructor(private readonly key: string, initial: StorageRead, private readonly storage?: StorageLike) {
    this.baseline = initial.ok ? initial.value : null;
    this.lock = initial.ok ? null : "read";
  }

  get reason(): StorageLock | null { return this.lock; }

  /** Событие storage приходит от другого контекста; не подменяем данные текущей вкладки. */
  observe(value: string | null): StorageLock | null {
    if (!this.lock && value !== this.baseline) this.lock = "conflict";
    return this.lock;
  }

  save(value: unknown): boolean {
    if (this.lock) return false;
    const current = readText(this.key, this.storage);
    if (!current.ok) { this.lock = "read"; return false; }
    if (current.value !== this.baseline) { this.lock = "conflict"; return false; }
    try {
      const serialized = JSON.stringify(value);
      if (serialized === undefined || !saveText(this.key, serialized, this.storage)) return false;
      this.baseline = serialized;
      return true;
    } catch {
      return false;
    }
  }
}
