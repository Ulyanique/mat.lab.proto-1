/** Последнее значение для синхронной отложенной записи. Ошибка не снимает флаг ожидания. */
export class PendingSave<T> {
  private pending: { value: T } | null = null;
  private listeners = new Set<(pending: boolean) => void>();

  subscribe(listener: (pending: boolean) => void): () => void {
    this.listeners.add(listener);
    listener(this.pending !== null);
    return () => { this.listeners.delete(listener); };
  }

  stage(value: T): void {
    const alreadyPending = this.pending !== null;
    this.pending = { value };
    if (!alreadyPending) this.notify(true);
  }

  /** Внешний успешный повтор очищает ожидание только для совпадающего снимка. */
  markSaved(value: T): void {
    if (this.pending && this.pending.value === value) {
      this.pending = null;
      this.notify(false);
    }
  }

  /** false означает, что запись не удалась или за время записи появился новый снимок. */
  flush(write: (value: T) => boolean): boolean {
    const snapshot = this.pending;
    if (!snapshot) return true;
    if (!write(snapshot.value)) return false;
    if (this.pending === snapshot) {
      this.pending = null;
      this.notify(false);
    }
    return this.pending === null;
  }

  private notify(state: boolean): void {
    for (const listener of this.listeners) listener(state);
  }
}
