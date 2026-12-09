import type { MapExportProgress } from "@/lib/matgen";

/** Подготовка и упаковка не имеют достоверного процента выполнения. */
export type ExportProgress =
  | { stage: "baking" }
  | { stage: "maps"; completed: number; total: number }
  | { stage: "zip"; total: number };

export function mapProgress(progress: MapExportProgress): ExportProgress {
  return { stage: "maps", completed: progress.completed, total: progress.total };
}

export function exportProgressText(progress: ExportProgress): string {
  switch (progress.stage) {
    case "baking": return "Подготовка карт…";
    case "maps": return `Готово карт: ${progress.completed} из ${progress.total}`;
    case "zip": return `Готово карт: ${progress.total} из ${progress.total} · Упаковка ZIP…`;
  }
}
