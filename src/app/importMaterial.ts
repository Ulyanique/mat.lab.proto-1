import { MAX_IMPORT_WARNINGS, normalizeDocWithReport, type MaterialDoc } from "@/lib/matgen";
import { checkImportComplexity, checkImportText } from "./importLimits";

class ImportError extends Error {
  readonly cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
  }
}

export interface PreparedImport {
  docs: MaterialDoc[];
  isLibrary: boolean;
  warnings: string[];
  warningCount: number;
}

/** Подготовка без изменения приложения: библиотека обрабатывается целиком или отклоняется. */
export function prepareImport(text: string, builtinIds: ReadonlySet<string> = new Set(), userIds: ReadonlySet<string> = new Set()): PreparedImport {
  checkImportText(text);
  const raw: unknown = JSON.parse(text);
  checkImportComplexity(raw);
  const isLibrary = Array.isArray(raw);
  const inputs: unknown[] = isLibrary ? raw : [raw];
  const docs: MaterialDoc[] = [], warnings: string[] = [];
  let warningCount = 0;
  const seenIds = new Set<string>();
  const addWarning = (message: string) => {
    warningCount++;
    if (warnings.length < MAX_IMPORT_WARNINGS) warnings.push(message);
  };
  for (const [index, entry] of inputs.entries()) {
    let result;
    try {
      result = normalizeDocWithReport(entry);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      throw new ImportError(isLibrary ? `Материал #${index + 1}: ${detail}` : detail, e);
    }
    docs.push(result.doc);
    warningCount += result.warningCount;
    for (const warning of result.warnings) {
      if (warnings.length >= MAX_IMPORT_WARNINGS) break;
      warnings.push(isLibrary ? `Материал #${index + 1}: ${warning}` : warning);
    }
    if (isLibrary) {
      if (builtinIds.has(result.doc.id)) addWarning(`Материал #${index + 1}: id «${result.doc.id}» совпадает со встроенным материалом; он не будет добавлен в «Мои».`);
      else if (seenIds.has(result.doc.id)) addWarning(`Материал #${index + 1}: дубликат id «${result.doc.id}»; в библиотеке сохранится первое вхождение.`);
      else if (userIds.has(result.doc.id)) addWarning(`Материал #${index + 1}: материал «${result.doc.id}» уже есть в «Мои» и будет заменён.`);
      seenIds.add(result.doc.id);
    }
  }
  return { docs, isLibrary, warnings, warningCount };
}
