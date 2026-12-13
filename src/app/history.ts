/**
 * Чистая история undo/redo без зависимостей от React.
 *
 * Текущее значение хранится снаружи (вне истории): история — это только
 * стеки `past`/`future` + группировка быстрых правок одного слайдера в один шаг.
 */

/** Окно группировки (мс): правки одного параметра подряд склеиваются в один undo-шаг. */
export const GROUP_MS = 700;

export interface History<T> {
  /** Положить текущее состояние в историю перед изменением. */
  push(current: T, key?: string, now?: number): void;
  /** Вернуть предыдущее состояние (текущее уходит в future). null — отменять нечего. */
  undo(current: T): T | null;
  /** Вернуть следующее состояние (текущее уходит в past). null — повторять нечего. */
  redo(current: T): T | null;
  canUndo(): boolean;
  canRedo(): boolean;
  clear(): void;
  sizes(): { past: number; future: number };
}

export function createHistory<T>(limit = 120): History<T> {
  if (!Number.isInteger(limit) || limit < 1) throw new Error("limit должен быть положительным целым");
  let past: T[] = [];
  let future: T[] = [];
  let lastKey: string | undefined;
  let lastT = 0;

  const resetGroup = () => {
    lastKey = undefined;
    lastT = 0;
  };

  return {
    push(current, key, now = Date.now()) {
      // та же клавиша в течение GROUP_MS → не создаём отдельный шаг
      if (!(key !== undefined && lastKey === key && now - lastT < GROUP_MS)) {
        past.push(current);
        if (past.length > limit) past.shift();
      }
      lastKey = key;
      lastT = now;
      future = [];
    },
    undo(current) {
      const prev = past.pop();
      if (prev === undefined) return null;
      future.push(current);
      resetGroup();
      return prev;
    },
    redo(current) {
      const next = future.pop();
      if (next === undefined) return null;
      past.push(current);
      resetGroup();
      return next;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    clear: () => {
      past = [];
      future = [];
      resetGroup();
    },
    sizes: () => ({ past: past.length, future: future.length }),
  };
}
