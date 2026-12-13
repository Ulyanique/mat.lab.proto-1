// Запускается в браузере: сравниваем содержимое архивов, не метаданные ZIP.
import JSZip from "jszip";

export async function compareZips(before, after) {
  const a = await JSZip.loadAsync(await before.arrayBuffer());
  const b = await JSZip.loadAsync(await after.arrayBuffer());
  const names = Object.keys(a.files).sort();
  if (names.join("\n") !== Object.keys(b.files).sort().join("\n")) return ["список файлов"];
  const differences = [];
  for (const name of names) {
    if (a.files[name].dir) continue;
    const x = await a.files[name].async("uint8array");
    const y = await b.files[name].async("uint8array");
    if (x.length !== y.length || !x.every((value, index) => value === y[index])) differences.push(name);
  }
  return differences;
}
