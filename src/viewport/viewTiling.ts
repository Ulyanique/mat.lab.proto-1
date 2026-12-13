/** Множитель вида не изменяет сохранённый тайлинг материала и экспортируемые карты. */
export const VIEW_TILING_RANGE = [0.25, 4] as const;
export const DEFAULT_VIEW_TILING = 1;

export function normalizeViewTiling(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(VIEW_TILING_RANGE[1], Math.max(VIEW_TILING_RANGE[0], value))
    : DEFAULT_VIEW_TILING;
}

/** Повтор геометрии масштабируется отдельно от doc.phys.tiling в applyMaterial. */
export function previewRepeat(shapeRepeat: readonly [number, number], viewTiling: number): [number, number] {
  const factor = normalizeViewTiling(viewTiling);
  return [shapeRepeat[0] * factor, shapeRepeat[1] * factor];
}
