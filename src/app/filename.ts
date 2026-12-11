/** Имена файлов и скачивание (чистые функции + тонкая обёртка над DOM). */

/** Имя файла из названия материала: «Дубовый паркет» → "dubovyj_parket"-подобный slug. */
export function slug(s: string): string {
  const base = s
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, "_")
    .replace(/^_|_$/g, "");
  return base || "material";
}

/** Скачать blob как файл (браузер). */
export function download(blob: Blob, name: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
