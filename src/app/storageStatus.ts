/** У каждого раздела localStorage свой результат: успешный повтор одного не скрывает ошибку другого. */
export type SaveArea = "document" | "library" | "view";
export type SaveFailures = Record<SaveArea, boolean>;

export const EMPTY_SAVE_FAILURES: Readonly<SaveFailures> = { document: false, library: false, view: false };

export function recordSaveResult(previous: SaveFailures, area: SaveArea, succeeded: boolean): SaveFailures {
  const failed = !succeeded;
  return previous[area] === failed ? previous : { ...previous, [area]: failed };
}

export function saveFailureLabels(failures: SaveFailures): string[] {
  const labels: string[] = [];
  if (failures.document) labels.push("текущий материал");
  if (failures.library) labels.push("библиотека «Мои»");
  if (failures.view) labels.push("настройки вида");
  return labels;
}
