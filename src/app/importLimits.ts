/** Ограничения внешнего JSON до нормализации и построения графа. Размер — байты UTF-8. */
export const IMPORT_LIMITS = {
  bytes: 5_000_000,
  materials: 256,
  nodesPerMaterial: 256,
  totalNodes: 4096,
  depth: 32,
  values: 100_000,
  stringLength: 4096,
} as const;

export function checkImportSize(bytes: number): void {
  if (bytes > IMPORT_LIMITS.bytes) throw new Error("JSON больше 5 МБ (5 000 000 байт); выберите данные меньшего размера.");
}

/** Проверка перед чтением файла, чтобы не загружать заведомо слишком большой файл в память. */
export async function readImportFile(file: Pick<File, "size" | "text">): Promise<string> {
  checkImportSize(file.size);
  return file.text();
}

export function checkImportText(text: string): void {
  // UTF-8 содержит не меньше байтов, чем UTF-16-кодовых единиц; быстрая отсечка без дополнительного буфера.
  checkImportSize(text.length);
  checkImportSize(new TextEncoder().encode(text).byteLength);
}

/** Итеративная проверка дерева JSON без рекурсии; отбрасываются и неизвестные поля. */
export function checkImportComplexity(raw: unknown): void {
  const materials = Array.isArray(raw) ? raw : [raw];
  if (materials.length > IMPORT_LIMITS.materials) throw new Error(`Не более ${IMPORT_LIMITS.materials} материалов в одном импорте.`);
  let totalNodes = 0;
  for (const [index, material] of materials.entries()) {
    if (material && typeof material === "object" && !Array.isArray(material)) {
      const nodes = (material as { nodes?: unknown }).nodes;
      if (Array.isArray(nodes)) {
        if (nodes.length > IMPORT_LIMITS.nodesPerMaterial) throw new Error(`Материал #${index + 1}: не более ${IMPORT_LIMITS.nodesPerMaterial} нод.`);
        totalNodes += nodes.length;
      }
    }
  }
  if (totalNodes > IMPORT_LIMITS.totalNodes) throw new Error(`В одном импорте допускается не более ${IMPORT_LIMITS.totalNodes} нод суммарно.`);

  const stack: { value: unknown; depth: number }[] = [{ value: raw, depth: 0 }];
  let values = 1;
  while (stack.length) {
    const { value, depth } = stack.pop()!;
    if (depth > IMPORT_LIMITS.depth) throw new Error(`Слишком глубокий JSON: максимум ${IMPORT_LIMITS.depth} уровней вложенности.`);
    if (typeof value === "string" && value.length > IMPORT_LIMITS.stringLength) throw new Error(`Слишком длинная строка в JSON: максимум ${IMPORT_LIMITS.stringLength} символов UTF-16.`);
    if (!value || typeof value !== "object") continue;
    const entries = Object.entries(value);
    values += entries.length;
    if (values > IMPORT_LIMITS.values) throw new Error(`Слишком сложный JSON: максимум ${IMPORT_LIMITS.values} значений.`);
    for (const [key, child] of entries) {
      if (key.length > IMPORT_LIMITS.stringLength) throw new Error(`Слишком длинное имя поля в JSON: максимум ${IMPORT_LIMITS.stringLength} символов UTF-16.`);
      stack.push({ value: child, depth: depth + 1 });
    }
  }
}
