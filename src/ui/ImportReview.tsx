import { useEffect, useRef } from "react";
import type { PreparedImport } from "@/app/importMaterial";

/** Нативный modal dialog удерживает фокус и возвращает его после закрытия. */
export default function ImportReview({ report, onCancel, onConfirm }: { report: PreparedImport; onCancel: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => { if (el.open) el.close(); };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="import-review-title"
      aria-describedby="import-review-description"
      onCancel={(e) => { e.preventDefault(); onCancel(); }}
      className="m-auto w-[min(36rem,calc(100%-2rem))] rounded border border-[#55555c] bg-[#18181c] p-4 text-[#f2f2f3] shadow-xl backdrop:bg-black/70"
    >
      <h2 id="import-review-title" className="text-sm font-semibold">Импорт требует проверки</h2>
      <p id="import-review-description" className="mt-2 text-xs leading-5 text-[#c4c4c8]">
        Найдено изменений или конфликтов: {report.warningCount}. Документ ещё не изменён.
        Проверьте список: совместимость форматов не гарантируется.
      </p>
      <ul className="mt-3 max-h-[40vh] list-disc space-y-1 overflow-y-auto break-words pl-5 text-xs leading-5 text-[#e2d7c0]">
        {report.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
      </ul>
      {report.warningCount > report.warnings.length && (
        <p className="mt-2 text-xs text-[#c4c4c8]">Показаны первые {report.warnings.length} из {report.warningCount} замечаний.</p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn" autoFocus onClick={onCancel}>Отмена</button>
        <button className="btn primary" onClick={onConfirm}>Импортировать с изменениями</button>
      </div>
    </dialog>
  );
}
