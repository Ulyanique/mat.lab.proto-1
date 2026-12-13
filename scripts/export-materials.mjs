#!/usr/bin/env node
/**
 * Единый источник правды — TS-пресеты в src/lib/matgen/presets/.
 * Скрипт генерирует из них materials/*.json (+ index.json).
 *
 * Запуск: npm run export:materials
 * Проверка синхронизации: тест src/lib/matgen/__tests__/presets.test.ts
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const materialsDir = path.join(root, "materials");
const workDir = path.join(root, "node_modules", ".cache", "matgen-export");
mkdirSync(workDir, { recursive: true });

const entry = path.join(workDir, "entry.mjs");
writeFileSync(
  entry,
  `import { getPresets } from ${JSON.stringify(path.join(root, "src/lib/matgen/presets/index.ts"))};
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const dir = ${JSON.stringify(workDir)};
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "presets.json"), JSON.stringify(getPresets()));
`,
);

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: path.join(workDir, "bundle.mjs"),
  logLevel: "error",
});
await import(path.join(workDir, "bundle.mjs"));

const presets = JSON.parse(readFileSync(path.join(workDir, "presets.json"), "utf8"));
const existing = new Set(readdirSync(materialsDir).filter((f) => f.endsWith(".json") && f !== "index.json"));
let written = 0;
let changed = 0;

for (const doc of presets) {
  const file = `${doc.id}.json`;
  existing.delete(file);
  const text = JSON.stringify(doc, null, 2);
  const full = path.join(materialsDir, file);
  let prev = null;
  try {
    prev = readFileSync(full, "utf8");
  } catch {
    /* нового файла ещё нет */
  }
  if (prev !== text) {
    writeFileSync(full, text);
    changed++;
  }
  written++;
}

// устаревшие файлы (material удалён из TS) — не трогаем автоматически, только предупреждаем
const index = presets.map(({ id, name, category }) => ({ id, name, category }));
const indexText = JSON.stringify(index, null, 2);
const indexFull = path.join(materialsDir, "index.json");
const prevIndex = readFileSync(indexFull, "utf8");
if (prevIndex !== indexText) {
  writeFileSync(indexFull, indexText);
  changed++;
}

console.log(`materials: записано ${written}, изменено ${changed}`);
if (existing.size) {
  console.warn(`внимание: файлы без TS-пресета: ${[...existing].join(", ")}`);
  process.exitCode = 1;
}
