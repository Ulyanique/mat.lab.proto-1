#!/usr/bin/env node
/**
 * Проверка анимации материалов (нода time → uniform uTime → перебейк на кадр):
 *  1) «Лава», «Дым и сажа» или «Искры на поверхности»: кадры на паузе обязаны отличаться;
 *  2) «Дуб»: два кадра обязаны совпадать — статичные материалы не плывут;
 *  3) UI показывает строку «Анимация», статус bake обновился, ошибок нет.
 *
 * Под SwiftShader перебейк на 1024² убивает поставку кадров headless-браузером,
 * поэтому тест грузит приложение с разрешением бейка 256² (localStorage procmat.view.v1),
 * а скриншоты снимает только на паузе.
 *
 * Запуск: npm run test:anim; для дыма: npm run test:anim -- --smoke;
 * для искр: npm run test:anim -- --sparks; для эффекта сцены: npm run test:anim -- --particles;
 * для углей и сравнения t=0 со старым пресетом: npm run test:anim -- --embers
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import chromium, { inflate, setupLambdaEnvironment } from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const artifacts = path.join(root, "tests", "visual", "artifacts");
const smoke = process.argv.includes("--smoke");
const sparks = process.argv.includes("--sparks");
const particles = process.argv.includes("--particles");
const embers = process.argv.includes("--embers");
const target = sparks ? { query: "искры", name: "Искры на поверхности", nodes: 15 }
  : smoke ? { query: "дым", name: "Дым и сажа", nodes: 9 }
    : embers ? { query: "тлеющ", name: "Тлеющие угли", nodes: 31 }
      : { query: "лав", name: "Лава", nodes: 23 };
const PORT = 5198;
const URL_ = `http://127.0.0.1:${PORT}/`;

const vite = spawn(path.join(root, "node_modules", ".bin", "vite"), ["--port", String(PORT), "--host", "127.0.0.1", "--strictPort"], {
  cwd: root,
  stdio: ["ignore", "pipe", "pipe"],
});
let viteLog = "";
vite.stdout.on("data", (d) => (viteLog += d));
vite.stderr.on("data", (d) => (viteLog += d));

function fail(msg) {
  console.error(`✗ ${msg}`);
  if (viteLog) console.error("--- vite log ---\n" + viteLog.slice(-2000));
  vite.kill("SIGTERM");
  process.exit(1);
}

async function waitForServer(timeoutMs = 30_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(URL_);
      if (r.ok) return;
    } catch {
      /* ещё не поднялся */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("vite dev не поднялся за " + timeoutMs + " мс");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(`[anim] ${m}`);

async function race(p, ms, what) {
  const r = await Promise.race([
    p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e: String(e) })),
    sleep(ms).then(() => ({ ok: false, e: "timeout " + ms + " мс" })),
  ]);
  if (!r.ok) fail(`${what}: ${r.e}`);
  return r.v;
}

async function clickSeg(page, label) {
  const ok = await page.evaluate((l) => {
    const els = [...document.querySelectorAll("button, div, span")];
    const el = els.reverse().find(
      (e) => e.textContent.trim() === l && (e.tagName === "BUTTON" || String(e.className).includes("cursor-pointer")),
    );
    if (el) {
      el.click();
      return true;
    }
    return false;
  }, label);
  if (!ok) fail(`не нашёл сегмент «${label}»`);
}

async function clickGroup(page, group, label) {
  const ok = await page.evaluate((g, l) => {
    const container = document.querySelector(`[role="group"][aria-label="${g}"]`);
    const button = [...(container?.querySelectorAll("button") ?? [])].find((b) => b.textContent.trim() === l);
    if (!button) return false;
    button.click();
    return true;
  }, group, label);
  if (!ok) fail(`не найдена кнопка «${label}» в группе «${group}»`);
}

async function setNumber(page, label, value) {
  const selector = `[role="spinbutton"][aria-label="${label}"]`;
  await page.focus(selector);
  await page.keyboard.press("Enter");
  const input = `input[aria-label="${label}"]`;
  await page.waitForSelector(input);
  await page.focus(input);
  await page.keyboard.down("Control");
  await page.keyboard.press("KeyA");
  await page.keyboard.up("Control");
  await page.keyboard.type(String(value));
  await page.keyboard.press("Enter");
  await sleep(300);
  const actual = await page.$eval(selector, (el) => el.getAttribute("aria-valuenow"));
  log(`${label}: ${actual}`);
  if (Number(actual) !== Number(value)) fail(`не удалось установить «${label}»: ${actual} вместо ${value}`);
}

async function pick(page, query, rowName, waitMs = 1500) {
  await page.$eval('input[placeholder^="Поиск"]', (el) => {
    el.value = "";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.type('input[placeholder^="Поиск"]', query);
  await sleep(300);
  const clicked = await page.evaluate((name) => {
    const rows = [...document.querySelectorAll("div")];
    const row = rows.find((d) => d.textContent.trim() === name && d.className.includes("cursor-pointer"));
    if (row) {
      row.click();
      return true;
    }
    return false;
  }, rowName);
  if (!clicked) fail(`не нашёл строку библиотеки для «${rowName}»`);
  await sleep(waitMs); // bake + первый кадр
}

async function shot(page) {
  return race(
    page.evaluate(() => {
      const c = document.querySelector("canvas");
      if (!c) throw new Error("канвас не найден");
      return c.toDataURL("image/png");
    }),
    15_000,
    "захват кадра",
  );
}

const dataUrlBuf = (u) => Buffer.from(u.slice(u.indexOf(",") + 1), "base64");
function assertNotEmpty(buf, what) {
  if (buf.length < 5_000) fail(`${what}: кадр подозрительно пустой (${buf.length} байт)`);
}

try {
  const watchdog = setTimeout(() => fail("watchdog: скрипт не завершился за 150 с"), 150_000);
  log("ждём vite");
  await waitForServer();
  await mkdir(artifacts, { recursive: true });

  chromium.setGraphicsMode = true;
  const alLib = path.join(os.tmpdir(), "al2023", "lib");
  if (!existsSync(alLib)) {
    await inflate(path.join(root, "node_modules", "@sparticuz", "chromium", "bin", "al2023.tar.br"));
  }
  setupLambdaEnvironment(alLib);
  const browser = await puppeteer.launch({
    executablePath: await chromium.executablePath(),
    args: [...chromium.args, "--enable-unsafe-swiftshader"],
    headless: "shell",
    defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  });
  log("браузер запущен");

  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  // малое разрешение бейка: под SwiftShader перебейк на кадр должен быть дешёвым
  const staticEmbers = embers ? JSON.parse(await readFile(path.join(root, "tests/visual/fixtures/embers-static.json"), "utf8")) : null;
  await page.evaluateOnNewDocument((sceneTest, oldDoc) => {
    try {
      localStorage.setItem("procmat.view.v1", JSON.stringify(sceneTest || oldDoc ? { resolution: 256, playing: false, sceneSparks: false } : { resolution: 256 }));
      if (oldDoc) localStorage.setItem("procmat.doc.v1", JSON.stringify(oldDoc));
    } catch {
      /* приватный режим и т.п. */
    }
  }, particles, staticEmbers);
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    if (text.includes("favicon")) return;
    errors.push(`console: ${text}`);
  });

  await page.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
  await page.waitForSelector("canvas", { timeout: 15_000 });
  await sleep(2500);
  log("страница загружена");

  const status = () =>
    page.evaluate(() => {
      const m = document.body.innerText.match(/bake [^\n]*/);
      return m ? m[0] : "";
    });
  const st0 = await race(status(), 10_000, "статус до выбора");
  log(`статус до: ${st0}`);
  if (!st0.includes("256²")) fail(`LS-разрешение не применилось: ${st0}`);

  if (particles) {
    // Статичный Дуб: эффект по умолчанию выключен и не требует ноды time.
    log("частицы: исходный кадр");
    const off = dataUrlBuf(await shot(page));
    await clickGroup(page, "Искры сцены", "Вкл");
    await sleep(500);
    const pausedA = dataUrlBuf(await shot(page));
    assertNotEmpty(pausedA, "кадр с искрами сцены");
    await writeFile(path.join(artifacts, "scene-sparks.png"), pausedA);
    if (Buffer.compare(off, pausedA) === 0) fail("искры сцены не появились при включении");
    await setNumber(page, "Количество искр", 0);
    if (Buffer.compare(off, dataUrlBuf(await shot(page))) !== 0) fail("при нулевом количестве искры не исчезли");
    await setNumber(page, "Количество искр", 120);
    await setNumber(page, "Размер искр", 2);
    if (Buffer.compare(pausedA, dataUrlBuf(await shot(page))) === 0) fail("размер искр не влияет на кадр");
    await setNumber(page, "Размер искр", 1);
    if (Buffer.compare(pausedA, dataUrlBuf(await shot(page))) !== 0) fail("восстановление настроек изменило кадр на паузе");
    await sleep(400);
    const pausedB = dataUrlBuf(await shot(page));
    if (Buffer.compare(pausedA, pausedB) !== 0) fail("искры сцены движутся на паузе");
    log("частицы: пауза проверена, запускаем");
    await clickGroup(page, "Анимация", "▶");
    await sleep(350);
    await clickGroup(page, "Анимация", "Пауза");
    log("частицы: снова на паузе");
    await sleep(300);
    const played = dataUrlBuf(await shot(page));
    if (Buffer.compare(pausedA, played) === 0) fail("искры сцены не движутся при воспроизведении");
    await setNumber(page, "Скорость искр", 0);
    if (Buffer.compare(played, dataUrlBuf(await shot(page))) !== 0) fail("смена скорости скачком переставила искры");
    await clickGroup(page, "Анимация", "▶");
    await sleep(250);
    await clickGroup(page, "Анимация", "Пауза");
    await sleep(300);
    if (Buffer.compare(played, dataUrlBuf(await shot(page))) !== 0) fail("искры движутся при нулевой скорости");
    // В отладочном представлении карт частицы не должны отображаться.
    log("частицы: движение проверено, проверяем карту");
    await clickSeg(page, "Цвет");
    await sleep(500);
    const debugOn = dataUrlBuf(await shot(page));
    await clickGroup(page, "Искры сцены", "Выкл");
    await sleep(300);
    const debugOff = dataUrlBuf(await shot(page));
    if (Buffer.compare(debugOn, debugOff) !== 0) fail("искры сцены попали в представление карты");
    await clickSeg(page, "Итог");
    await sleep(300);
    const offAgain = dataUrlBuf(await shot(page));
    if (Buffer.compare(off, offAgain) !== 0) fail("после выключения искр сцена не вернулась к исходному виду");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ anim: искры сцены включаются, движутся, ставятся на паузу и не попадают в вид карты");
    process.exit(0);
  }

  // Исходный старый пресет углей отрисовывается на паузе при t=0.
  const oldEmbersShot = embers ? dataUrlBuf(await shot(page)) : null;
  // 1) Анимированный материал: пауза СРАЗУ после выбора (окно здоровья SwiftShader ограничено),
  //    затем проверки, кадр A; короткий прокрут; кадр B; A ≠ B
  await pick(page, target.query, target.name, 500);
  await race(clickSeg(page, "Пауза"), 10_000, "клик «Пауза»");
  log(`${target.name} выбран, на паузе`);
  const st1 = await race(status(), 10_000, "статус после выбора");
  log(`статус после: ${st1}`);
  if (!st1.includes(`${target.nodes} нод`)) fail(`bake не пересобрался с новым графом (ожидалось ${target.nodes} нод): ${st1}`);
  const body = await race(page.evaluate(() => document.body.innerText), 10_000, "чтение body");
  if (body.includes("Ошибка шейдера")) fail(`«Ошибка шейдера» после выбора ${target.name}`);
  if (!body.includes("Анимация")) fail("в панели ВИД нет строки «Анимация» у анимированного материала");

  await sleep(300);
  const shotAUrl = await shot(page);
  const shotA = dataUrlBuf(shotAUrl);
  assertNotEmpty(shotA, "кадр A");
  if (oldEmbersShot) {
    if (Buffer.compare(oldEmbersShot, shotA) !== 0) fail("угли на t=0 отличаются от прежнего статичного пресета");
    log("угли на t=0 совпадают с прежним пресетом");
    await writeFile(path.join(artifacts, "embers.png"), shotA);
  }
  if (sparks) {
    await writeFile(path.join(artifacts, "sparks.png"), shotA);
    // Проверяем, что в центральной области кадра есть тёплые светящиеся точки,
    // а не только движение тёмного фона. Снимок сделан на паузе.
    const warmPixels = await race(page.evaluate(async (url) => {
      const img = document.createElement("img");
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2D canvas недоступен");
      ctx.drawImage(img, 0, 0);
      const x = Math.floor(canvas.width * 0.3), y = Math.floor(canvas.height * 0.15);
      const pixels = ctx.getImageData(x, y, Math.floor(canvas.width * 0.4), Math.floor(canvas.height * 0.7)).data;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 130 && pixels[i] > pixels[i + 1] + 40 && pixels[i + 1] > pixels[i + 2] + 10) count++;
      }
      return count;
    }, shotAUrl), 15_000, "проверка видимых искр");
    log(`тёплых пикселей: ${warmPixels}`);
    if (warmPixels < 20) fail("на поверхности не найдены видимые светящиеся искры");
  }
  log(`кадр A: ${shotA.length} байт`);
  await race(clickSeg(page, "▶"), 10_000, "клик «▶»");
  await sleep(300);
  await race(clickSeg(page, "Пауза"), 10_000, "клик «Пауза» (2)");
  await sleep(300);
  const shotB = dataUrlBuf(await shot(page));
  assertNotEmpty(shotB, "кадр B");
  const differs = Buffer.compare(shotA, shotB) !== 0;
  log(`кадр B: ${shotB.length} байт, diff=${differs}`);
  if (!differs) fail(`кадры «${target.name}» на паузе в два момента совпали — анимация не идёт`);

  // 2) Дуб: статичный материал обязан давать одинаковые кадры (контроль)
  await pick(page, "дуб", "Дуб");
  log("Дуб выбран");
  const oakA = dataUrlBuf(await shot(page));
  await sleep(600);
  const oakB = dataUrlBuf(await shot(page));
  if (Buffer.compare(oakA, oakB) !== 0) fail("кадры Дуба различаются — статичный материал плывёт");

  if (embers) {
    const exportResult = await race(page.evaluate(async (oldDoc) => {
      const module = await import("/tests/visual/embers-export.mjs");
      return module.compareEmberExports(oldDoc);
    }, staticEmbers), 45_000, "сравнение PNG-карт углей");
    if (exportResult.count !== 9 || exportResult.differences.length) fail(`карты t=0 отличаются: ${exportResult.differences.join(", ")}`);
    log("все 9 PNG-карт углей на t=0 совпадают со старым пресетом");
  }
  if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));

  clearTimeout(watchdog);
  await browser.close();
  vite.kill("SIGTERM");
  console.log(`✓ anim: ${target.name} движется, Дуб статичен, UI и консоль в порядке`);
  process.exit(0);
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
