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
 * для углей и сравнения t=0 со старым пресетом: npm run test:anim -- --embers;
 * для ореола: npm run test:anim -- --bloom;
 * для дыма сцены: npm run test:anim -- --scene-smoke;
 * для изолированного экспорта: npm run test:anim -- --export-live;
 * для тонмаппинга: npm run test:anim -- --tone-mapping;
 * для повтора вида: npm run test:anim -- --view-tiling;
 * для проверки импорта: npm run test:anim -- --import-review;
 * для времени предпросмотра нод: npm run test:anim -- --node-preview;
 * для пределов импорта: npm run test:anim -- --import-limits;
 * для восстановления сохранений: npm run test:anim -- --restore-state;
 * для восстановления текущего материала: npm run test:anim -- --restore-doc;
 * для отказов localStorage: npm run test:anim -- --storage-failures;
 * для отложенного сохранения: npm run test:anim -- --pending-save;
 * для отказов чтения: npm run test:anim -- --read-failures;
 * для одновременных вкладок: npm run test:anim -- --storage-conflicts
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
const bloom = process.argv.includes("--bloom");
const sceneSmoke = process.argv.includes("--scene-smoke");
const exportLive = process.argv.includes("--export-live");
const toneMapping = process.argv.includes("--tone-mapping");
const viewTiling = process.argv.includes("--view-tiling");
const importReview = process.argv.includes("--import-review");
const nodePreview = process.argv.includes("--node-preview");
const importLimits = process.argv.includes("--import-limits");
const restoreState = process.argv.includes("--restore-state");
const restoreDoc = process.argv.includes("--restore-doc");
const storageFailures = process.argv.includes("--storage-failures");
const pendingSave = process.argv.includes("--pending-save");
const readFailures = process.argv.includes("--read-failures");
const storageConflicts = process.argv.includes("--storage-conflicts");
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
  if (actual === null || Math.abs(Number(actual) - Number(value)) > 1e-8) fail(`не удалось установить «${label}»: ${actual} вместо ${value}`);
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

async function countHaloPixels(page, offUrl, bloomUrl) {
  return race(page.evaluate(async (urls) => {
      const load = async (url) => {
        const img = document.createElement("img");
        img.src = url;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width; canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("2D canvas недоступен");
        ctx.drawImage(img, 0, 0);
        return { pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height };
      };
      const a = await load(urls[0]), b = await load(urls[1]);
      let count = 0;
      for (let y = 0; y < a.height * 0.4; y++) for (let x = 0; x < a.width; x++) {
        const dx = x - a.width * 0.5, dy = y - a.height * 0.5;
        if (dx * dx + dy * dy < (a.height * 0.35) ** 2) continue;
        const i = (y * a.width + x) * 4;
        if (a.pixels[i] < 40 && a.pixels[i + 1] < 40 && b.pixels[i] > a.pixels[i] + 3 && b.pixels[i] > b.pixels[i + 1] + 5) count++;
      }
      return count;
  }, [offUrl, bloomUrl]), 15_000, "проверка ореола за границей объекта");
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
  const staticEmbers = embers || bloom || sceneSmoke || toneMapping || viewTiling ? JSON.parse(await readFile(path.join(root, "tests/visual/fixtures/embers-static.json"), "utf8")) : null;
  const recoveryMaterial = restoreState || restoreDoc || storageFailures || pendingSave || readFailures ? { ...JSON.parse(await readFile(path.join(root, "materials/wood_oak.json"), "utf8")), id: "recovered", name: "Восстановленный материал", category: "Мои" } : null;
  const recoveryRaw = restoreState || restoreDoc || storageFailures || pendingSave || readFailures ? JSON.stringify([recoveryMaterial, null, { nope: true }]) : null;
  const documentRaw = restoreDoc || storageFailures || pendingSave || readFailures ? '{"данные": [некорректно' : null;
  const initScript = await page.evaluateOnNewDocument((sceneTest, oldDoc, captureDownload, recovery, damagedDocument, denyReads) => {
    try {
      localStorage.setItem("procmat.view.v1", JSON.stringify(sceneTest || oldDoc ? { resolution: 256, playing: false, sceneSparks: false, sceneBloom: false, sceneSmoke: false } : { resolution: 256, playing: false }));
      if (oldDoc) localStorage.setItem("procmat.doc.v1", JSON.stringify(oldDoc));
      if (damagedDocument !== null) localStorage.setItem("procmat.doc.v1", damagedDocument);
      if (recovery !== null) {
        localStorage.setItem("procmat.user.v1", recovery);
        localStorage.setItem("procmat.view.v1", JSON.stringify({ resolution: 256, playing: false, shape: "__proto__", env: "constructor", stage: "bad", backdrop: "bad", exposure: 900, envIntensity: -20, autoRotate: "bad", view: "node" }));
      }
      if (denyReads) {
        const get = window.Storage.prototype.getItem;
        const set = window.Storage.prototype.setItem;
        window.__rawGet = (key) => get.call(localStorage, key);
        window.__blockedReads = ["procmat.doc.v1", "procmat.user.v1"];
        window.__writeKeys = [];
        window.Storage.prototype.getItem = function (key) {
          if (window.__blockedReads.includes(key)) throw new Error("read denied");
          return get.call(this, key);
        };
        window.Storage.prototype.setItem = function (key, value) {
          window.__writeKeys.push(key);
          return set.call(this, key, value);
        };
      }
      if (captureDownload) {
        const original = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (blob) => {
          window.__lastDownloadBlob = blob;
          return original(blob);
        };
      }
    } catch {
      /* приватный режим и т.п. */
    }
  }, particles || exportLive, staticEmbers, bloom || sceneSmoke || exportLive || toneMapping || viewTiling || restoreState || restoreDoc || storageFailures || readFailures || storageConflicts, recoveryRaw, documentRaw, readFailures);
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

  if (storageConflicts) {
    const second = await browser.newPage();
    second.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await second.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await second.waitForSelector("canvas");
    await sleep(1000);
    await page.evaluate(() => {
      const timer = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms, ...args) => timer(fn, ms === 500 ? 60_000 : ms, ...args);
    });
    const changeName = async (p, oldValue, value) => {
      const ok = await p.evaluate((oldName) => {
        const input = [...document.querySelectorAll("input")].find((el) => el.value === oldName);
        if (!input) return false;
        input.focus(); return true;
      }, oldValue);
      if (!ok) fail(`не найдено имя «${oldValue}»`);
      await p.keyboard.down("Control"); await p.keyboard.press("KeyA"); await p.keyboard.up("Control");
      await p.keyboard.type(value);
    };
    await changeName(page, "Дуб", "Правка первой вкладки");
    await changeName(second, "Дуб", "Материал второй вкладки");
    await second.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.doc.v1"))?.name === "Материал второй вкладки");
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("изменились в другой вкладке") && e.textContent.includes("текущий материал")));
    await clickSeg(second, "В «Мои»");
    await second.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.user.v1"))?.some((d) => d.name === "Материал второй вкладки"));
    await second.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.doc.v1"))?.id?.startsWith("user_"));
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("изменились в другой вкладке") && e.textContent.includes("библиотека «Мои»")));
    const storedBefore = await page.evaluate(() => [localStorage.getItem("procmat.doc.v1"), localStorage.getItem("procmat.user.v1")]);
    await clickSeg(page, "В «Мои»");
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил") && e.textContent.includes("текущий материал") && e.textContent.includes("библиотека «Мои»")));
    await clickSeg(page, "Повторить сохранение");
    const storedAfter = await page.evaluate(() => [localStorage.getItem("procmat.doc.v1"), localStorage.getItem("procmat.user.v1")]);
    if (JSON.stringify(storedBefore) !== JSON.stringify(storedAfter)) fail("заблокированный раздел перезаписал чужую версию");
    await clickSeg(page, "Куб");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.view.v1"))?.shape === "cube");
    await second.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("изменились в другой вкладке") && e.textContent.includes("настройки вида")));
    const copies = await page.evaluate(async () => {
      const alert = [...document.querySelectorAll('[role="alert"]')].find((e) => e.textContent.includes("изменились в другой вкладке"));
      const docLine = [...alert.querySelectorAll("li")].find((e) => e.textContent.includes("текущий материал"));
      docLine.querySelector("button").click();
      const stored = await window.__lastDownloadBlob.text();
      [...alert.querySelectorAll("button")].find((e) => e.textContent === "Скачать текущий материал").click();
      const current = await window.__lastDownloadBlob.text();
      return { stored, current };
    });
    if (copies.stored !== storedBefore[0] || JSON.parse(copies.current).name !== "Правка первой вкладки") fail("копии сохранённого и текущего материала неверны");
    const confirm = await page.evaluate(() => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
    if (!confirm) fail("нет предупреждения об уходе с ожидающим документом");
    await race(page.screenshot({ path: path.join(artifacts, "storage-conflicts.png") }), 15_000, "снимок конфликта");
    // Третья вкладка открыта после записей: удаление и clear должны быть замечены независимо.
    const third = await browser.newPage();
    third.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await third.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await third.waitForSelector("canvas");
    // В той же странице нет storage-события: проверка непосредственно перед записью всё равно видит изменение.
    const direct = await third.evaluate(() => {
      const input = [...document.querySelectorAll("input")].find((el) => el.value === "Материал второй вкладки");
      if (!input) return null;
      localStorage.setItem("procmat.doc.v1", "внешняя запись без события");
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, "Ещё одна правка");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      window.dispatchEvent(new Event("pagehide"));
      return localStorage.getItem("procmat.doc.v1");
    });
    if (direct !== "внешняя запись без события") fail("сравнение перед записью не защитило внешнее изменение");
    await third.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("изменились в другой вкладке") && e.textContent.includes("текущий материал")));
    await second.evaluate(() => localStorage.removeItem("procmat.user.v1"));
    await third.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("изменились в другой вкладке") && e.textContent.includes("библиотека «Мои»")));
    await second.evaluate(() => localStorage.clear());
    await third.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("изменились в другой вкладке") && e.textContent.includes("текущий материал") && e.textContent.includes("настройки вида")));
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close(); vite.kill("SIGTERM");
    console.log("✓ storage-conflicts: две вкладки, независимые ключи, копии, удаление и clear");
    process.exit(0);
  }

  if (readFailures) {
    const locked = () => page.evaluate(() => ({
      doc: window.__rawGet("procmat.doc.v1"), library: window.__rawGet("procmat.user.v1"), writes: window.__writeKeys,
    }));
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Не удалось прочитать при запуске") && e.textContent.includes("текущий материал") && e.textContent.includes("библиотека «Мои»")));
    const initial = await locked();
    if (initial.doc !== documentRaw || initial.library !== recoveryRaw || initial.writes.includes("procmat.doc.v1") || initial.writes.includes("procmat.user.v1")) fail("ошибка чтения перезаписала данные при запуске");
    await clickSeg(page, "Куб");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.view.v1"))?.shape === "cube");
    const focused = await page.evaluate(() => {
      const input = [...document.querySelectorAll("input")].find((el) => el.value === "Дуб");
      if (!input) return false;
      input.focus(); return true;
    });
    if (!focused) fail("временный документ не найден");
    await page.keyboard.down("Control"); await page.keyboard.press("KeyA"); await page.keyboard.up("Control");
    await page.keyboard.type("Временная правка");
    await clickSeg(page, "В «Мои»");
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил") && e.textContent.includes("текущий материал") && e.textContent.includes("библиотека «Мои»")));
    await page.evaluate(() => { window.__blockedReads = ["procmat.user.v1"]; });
    await clickSeg(page, "Проверить доступ к данным");
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Скачать исходные данные") && e.textContent.includes("доступа нет")));
    await clickSeg(page, "Скачать исходные данные");
    if (await page.evaluate(() => window.__lastDownloadBlob.text()) !== documentRaw) fail("скачивание исходного документа неточно");
    await page.evaluate(() => { window.__blockedReads = []; });
    await clickSeg(page, "Проверить доступ к данным");
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Не удалось прочитать при запуске") && e.querySelectorAll("li button").length === 2));
    await clickSeg(page, "Повторить сохранение");
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    const after = await locked();
    if (after.doc !== documentRaw || after.library !== recoveryRaw || after.writes.includes("procmat.doc.v1") || after.writes.includes("procmat.user.v1")) fail("восстановление доступа сняло защиту исходников в текущей вкладке");
    await clickSeg(page, "Скачать текущие «Мои»");
    const copy = await page.evaluate(async () => JSON.parse(await window.__lastDownloadBlob.text()));
    if (!copy.some((d) => d.name === "Временная правка")) fail("копия не содержит временные изменения библиотеки");
    await race(page.screenshot({ path: path.join(artifacts, "read-failures.png") }), 15_000, "снимок ошибки чтения");
    const blocked = await page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    if (!blocked) fail("не запрошено предупреждение об уходе с несохранённым документом");
    await page.removeScriptToEvaluateOnNewDocument(initScript.identifier);
    page.on("dialog", (dialog) => dialog.accept());
    await page.reload({ waitUntil: "networkidle0", timeout: 60_000 });
    await page.waitForSelector('button[aria-label="Закрыть предупреждение о материале"]');
    if (!await page.$('button[aria-label="Закрыть предупреждение о библиотеке"]')) fail("после перезагрузки исходная библиотека не восстановлена");
    const viewPage = await browser.newPage();
    await viewPage.evaluateOnNewDocument(() => {
      const get = window.Storage.prototype.getItem;
      const set = window.Storage.prototype.setItem;
      window.__rawGet = (key) => get.call(localStorage, key);
      window.__writeKeys = [];
      window.Storage.prototype.getItem = function (key) {
        if (key === "procmat.view.v1") throw new Error("view read denied");
        return get.call(this, key);
      };
      window.Storage.prototype.setItem = function (key, value) {
        window.__writeKeys.push(key); return set.call(this, key, value);
      };
    });
    const originalView = await page.evaluate(() => localStorage.getItem("procmat.view.v1"));
    await viewPage.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await viewPage.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Не удалось прочитать при запуске") && e.textContent.includes("настройки вида")));
    await clickSeg(viewPage, "Куб");
    await viewPage.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил") && e.textContent.includes("настройки вида")));
    const viewCheck = await viewPage.evaluate(() => ({ value: window.__rawGet("procmat.view.v1"), writes: window.__writeKeys }));
    if (viewCheck.value !== originalView || viewCheck.writes.includes("procmat.view.v1")) fail("ошибка чтения настроек позволила перезаписать исходник");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close(); vite.kill("SIGTERM");
    console.log("✓ read-failures: независимая блокировка, проверка доступа, копии, правки и перезапуск");
    process.exit(0);
  }

  if (pendingSave) {
    await page.waitForSelector('button[aria-label="Закрыть предупреждение о материале"]');
    await page.evaluate(() => {
      const setTimer = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms, ...args) => setTimer(fn, ms === 500 ? 60_000 : ms, ...args);
      const setItem = window.Storage.prototype.setItem;
      window.__docWrites = 0;
      window.__blockDoc = false;
      window.Storage.prototype.setItem = function (key, value) {
        if (key === "procmat.doc.v1") {
          window.__docWrites++;
          if (window.__blockDoc) throw new Error("storage denied");
        }
        return setItem.call(this, key, value);
      };
    });
    const raw = () => page.evaluate(() => [localStorage.getItem("procmat.doc.v1"), localStorage.getItem("procmat.user.v1")]);
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    if (JSON.stringify(await raw()) !== JSON.stringify([documentRaw, recoveryRaw]) || await page.evaluate(() => window.__docWrites) !== 0) fail("pagehide без правки изменил исходные данные");
    const name = async (oldValue, newValue) => {
      const focused = await page.evaluate((value) => {
        const input = [...document.querySelectorAll("input")].find((el) => el.value === value);
        if (!input) return false;
        input.focus(); return true;
      }, oldValue);
      if (!focused) fail(`поле имени «${oldValue}» не найдено`);
      await page.keyboard.down("Control"); await page.keyboard.press("KeyA"); await page.keyboard.up("Control");
      await page.keyboard.type(newValue);
      await sleep(250);
    };
    const immediate = await page.evaluate(() => {
      const input = [...document.querySelectorAll("input")].find((el) => el.value === "Дуб");
      if (!input) return null;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(input, "Мгновенный уход");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      window.dispatchEvent(new Event("pagehide"));
      try { return JSON.parse(localStorage.getItem("procmat.doc.v1"))?.name; } catch { return null; }
    });
    if (immediate !== "Мгновенный уход") fail("событие ухода до React effect не сохранило последнюю правку");
    await sleep(250);
    await name("Мгновенный уход", "Сохранить при скрытии");
    if (JSON.parse((await raw())[0]).name !== "Мгновенный уход") fail("таймер не удержан или данные перезаписаны до события");
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    const afterHide = JSON.parse((await raw())[0]);
    if (afterHide.name !== "Сохранить при скрытии" || (await raw())[1] !== recoveryRaw) fail("pagehide не сохранил документ или затронул библиотеку");
    await name("Сохранить при скрытии", "Несохранённая правка");
    await page.evaluate(() => {
      window.__blockDoc = true;
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.visibilityState;
    });
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил") && e.textContent.includes("текущий материал")));
    if (JSON.parse((await raw())[0]).name !== "Сохранить при скрытии") fail("ошибка записи изменила сохранённую версию");
    const blocked = await page.evaluate(() => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });
    if (!blocked) fail("перед уходом не запрошено предупреждение о несохранённом документе");
    await page.evaluate(() => { window.__blockDoc = false; });
    await clickSeg(page, "Повторить сохранение");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.doc.v1"))?.name === "Несохранённая правка");
    const beforeNoOp = await page.evaluate(() => window.__docWrites);
    const blockedAfterRetry = await page.evaluate(() => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e); window.dispatchEvent(new Event("pagehide"));
      return e.defaultPrevented;
    });
    if (blockedAfterRetry || await page.evaluate(() => window.__docWrites) !== beforeNoOp) fail("успешный повтор не очистил ожидающее сохранение");
    await name("Несохранённая правка", "Быстрый перезапуск");
    if (JSON.parse((await raw())[0]).name !== "Несохранённая правка") fail("документ записан раньше проверки перезапуска");
    await page.removeScriptToEvaluateOnNewDocument(initScript.identifier);
    await page.reload({ waitUntil: "networkidle0", timeout: 60_000 });
    await page.waitForSelector("canvas");
    const afterReload = await page.evaluate(() => ({ name: JSON.parse(localStorage.getItem("procmat.doc.v1"))?.name, visible: [...document.querySelectorAll("input")].some((e) => e.value === "Быстрый перезапуск"), library: localStorage.getItem("procmat.user.v1") }));
    if (afterReload.name !== "Быстрый перезапуск" || !afterReload.visible || afterReload.library !== recoveryRaw) fail("быстрый перезапуск не сохранил последнюю правку или изменил библиотеку");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ pending-save: pagehide, visibility, ошибка, beforeunload, повтор и быстрый перезапуск");
    process.exit(0);
  }

  if (storageFailures) {
    await page.waitForSelector('button[aria-label="Закрыть предупреждение о материале"]');
    await page.evaluate(() => {
      const original = window.Storage.prototype.setItem;
      window.__blockedStorage = ["procmat.view.v1"];
      window.Storage.prototype.setItem = function (key, value) {
        if (window.__blockedStorage.includes(key)) throw new Error("simulated quota failure");
        return original.call(this, key, value);
      };
    });
    const saveWarning = () => page.evaluate(() => [...document.querySelectorAll('[role="alert"]')].map((e) => e.textContent).find((t) => t.includes("Браузер не сохранил")) || "");
    const waitWarning = (part) => page.waitForFunction((text) => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил") && e.textContent.includes(text)), {}, part);
    const savedRaw = () => page.evaluate(() => [localStorage.getItem("procmat.doc.v1"), localStorage.getItem("procmat.user.v1")]);
    await clickSeg(page, "Куб");
    await waitWarning("настройки вида");
    await page.evaluate(() => { window.__blockedStorage = []; });
    await clickSeg(page, "Повторить сохранение");
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил")));
    if (JSON.stringify(await savedRaw()) !== JSON.stringify([documentRaw, recoveryRaw])) fail("повтор настроек изменил исходные документ или библиотеку");
    await page.evaluate(() => { window.__blockedStorage = ["procmat.doc.v1", "procmat.user.v1", "procmat.view.v1"]; });
    const focused = await page.evaluate(() => {
      const input = [...document.querySelectorAll("input")].find((el) => el.value === "Дуб");
      if (!input) return false;
      input.focus();
      return true;
    });
    if (!focused) fail("поле имени материала не найдено");
    await page.keyboard.down("Control"); await page.keyboard.press("KeyA"); await page.keyboard.up("Control");
    await page.keyboard.type("Материал без сохранения");
    await clickSeg(page, "В «Мои»");
    await clickSeg(page, "Шар");
    await waitWarning("текущий материал");
    await waitWarning("библиотека «Мои»");
    await waitWarning("настройки вида");
    if (JSON.stringify(await savedRaw()) !== JSON.stringify([documentRaw, recoveryRaw])) fail("неудачная запись изменила сохранённые исходники");
    await race(page.screenshot({ path: path.join(artifacts, "storage-failures.png") }), 15_000, "снимок ошибки сохранения на паузе");
    await clickSeg(page, "Скачать текущий материал");
    const downloadedDoc = await page.evaluate(async () => JSON.parse(await window.__lastDownloadBlob.text()));
    if (downloadedDoc.name !== "Материал без сохранения") fail("копия не содержит текущий материал");
    await clickSeg(page, "Скачать «Мои»");
    const downloadedLibrary = await page.evaluate(async () => JSON.parse(await window.__lastDownloadBlob.text()));
    if (downloadedLibrary.length !== 2 || !downloadedLibrary.some((d) => d.name === downloadedDoc.name) || !downloadedLibrary.some((d) => d.id === "recovered")) fail("копия библиотеки не содержит актуальные материалы");
    await page.evaluate(() => { window.__blockedStorage = ["procmat.user.v1", "procmat.view.v1"]; });
    await clickSeg(page, "Повторить сохранение");
    await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem("procmat.doc.v1"))?.name === "Материал без сохранения"; } catch { return false; } });
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил") && !e.textContent.includes("текущий материал") && e.textContent.includes("библиотека «Мои»") && e.textContent.includes("настройки вида")));
    if (!(await saveWarning()).includes("библиотека «Мои»")) fail("успешная запись документа скрыла остальные ошибки");
    await page.evaluate(() => { window.__blockedStorage = []; });
    await clickSeg(page, "Повторить сохранение");
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил")));
    const saved = await page.evaluate(() => ({ doc: JSON.parse(localStorage.getItem("procmat.doc.v1")), user: JSON.parse(localStorage.getItem("procmat.user.v1")), view: JSON.parse(localStorage.getItem("procmat.view.v1")) }));
    if (saved.doc.name !== downloadedDoc.name || saved.user.length !== 2 || saved.view.shape !== "sphere") fail("повтор не сохранил актуальные данные");
    await page.close();
    const second = await browser.newPage();
    second.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await second.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await second.waitForSelector("canvas");
    const restored = await second.evaluate(() => ({ name: [...document.querySelectorAll("input")].some((e) => e.value === "Материал без сохранения"), body: document.body.innerText }));
    if (!restored.name || !restored.body.includes("Восстановленный материал")) fail("после перезапуска данные не восстановились");
    await second.close();
    const denied = await browser.newPage();
    denied.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await denied.evaluateOnNewDocument(() => {
      window.Storage.prototype.setItem = function () { throw new Error("storage denied"); };
    });
    await denied.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await denied.waitForSelector("canvas");
    await denied.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((e) => e.textContent.includes("Браузер не сохранил") && e.textContent.includes("настройки вида") && !e.textContent.includes("текущий материал")));
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ storage-failures: ошибки, копии, частичный повтор и восстановление после перезапуска");
    process.exit(0);
  }

  if (restoreDoc) {
    await page.waitForSelector('button[aria-label="Закрыть предупреждение о материале"]');
    if ((await page.$$('[role="alert"]')).length !== 2) fail("при повреждении материала и библиотеки должны показываться оба предупреждения");
    await sleep(900);
    const snapshot = () => page.evaluate(() => [localStorage.getItem("procmat.doc.v1"), localStorage.getItem("procmat.user.v1")]);
    if (JSON.stringify(await snapshot()) !== JSON.stringify([documentRaw, recoveryRaw])) fail("запуск перезаписал повреждённые данные");
    await race(page.screenshot({ path: path.join(artifacts, "restore-doc.png") }), 15_000, "снимок восстановления материала на паузе");
    await clickSeg(page, "Скачать исходный материал");
    if (await page.evaluate(async () => window.__lastDownloadBlob?.text()) !== documentRaw) fail("копия материала отличается от исходной строки");
    await clickSeg(page, "Скачать исходные данные");
    if (await page.evaluate(async () => window.__lastDownloadBlob?.text()) !== recoveryRaw) fail("копия библиотеки отличается от исходной строки");
    await page.$eval('button[aria-label="Закрыть предупреждение о материале"]', (el) => el.click());
    await sleep(800);
    if (JSON.stringify(await snapshot()) !== JSON.stringify([documentRaw, recoveryRaw])) fail("закрытие предупреждения перезаписало данные");
    await pick(page, "орех", "Орех", 600);
    await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem("procmat.doc.v1"))?.id === "wood_walnut"; } catch { return false; } });
    if ((await snapshot())[1] !== recoveryRaw) fail("смена материала изменила библиотеку");
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.doc.v1"))?.id === "wood_oak");
    const repairedRaw = JSON.stringify({ ...recoveryMaterial, obsolete: "неизвестное поле" });
    await page.evaluate((raw) => { localStorage.setItem("procmat.doc.v1", raw); localStorage.setItem("procmat.user.v1", "[]"); }, repairedRaw);
    await page.close();
    const second = await browser.newPage();
    second.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await second.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await second.waitForSelector('button[aria-label="Закрыть предупреждение о материале"]');
    await sleep(900);
    const restored = await second.evaluate(() => ({ raw: localStorage.getItem("procmat.doc.v1"), hasName: [...document.querySelectorAll("input")].some((el) => el.value === "Восстановленный материал") }));
    if (restored.raw !== repairedRaw || !restored.hasName) fail("исправляемый материал не восстановлен без перезаписи");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ restore-doc: сохранение оригинала, два предупреждения, правка, undo и исправляемый документ");
    process.exit(0);
  }

  if (restoreState) {
    await page.waitForSelector('[role="alert"]');
    const saved = await page.evaluate(() => ({ view: JSON.parse(localStorage.getItem("procmat.view.v1")), user: localStorage.getItem("procmat.user.v1"), text: document.body.innerText }));
    if (saved.user !== recoveryRaw) fail("при запуске исходная библиотека была перезаписана");
    if (!saved.text.includes("Восстановленный материал")) fail("хорошая запись библиотеки не восстановлена");
    if (saved.view.shape !== "sphere" || saved.view.env !== "studio" || saved.view.stage !== "checker" || saved.view.backdrop !== "dark" || saved.view.view !== "final" || saved.view.exposure !== 4 || saved.view.envIntensity !== 0 || saved.view.playing !== false || saved.view.autoRotate !== false || saved.view.resolution !== 256) fail(`неправильное восстановление настроек: ${JSON.stringify(saved.view)}`);
    await race(page.screenshot({ path: path.join(artifacts, "restore-state.png") }), 15_000, "снимок восстановления на паузе");
    await clickSeg(page, "Скачать исходные данные");
    const recoveryText = await page.evaluate(async () => window.__lastDownloadBlob?.text());
    if (recoveryText !== recoveryRaw) fail("скачанная копия не совпадает с исходной библиотекой");
    await clickSeg(page, "В «Мои»");
    await page.waitForFunction(() => {
      const user = JSON.parse(localStorage.getItem("procmat.user.v1"));
      return user.length === 2 && user.some((d) => d.id === "recovered");
    });
    // Повреждённый корневой тип не должен падать или молча перезаписываться.
    const wrongRoot = '{"unexpected":true}';
    await page.evaluate((raw) => localStorage.setItem("procmat.user.v1", raw), wrongRoot);
    await page.close();
    const second = await browser.newPage();
    second.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await second.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await second.waitForSelector("canvas");
    await second.waitForSelector('[role="alert"]');
    await sleep(800);
    if (await second.evaluate(() => localStorage.getItem("procmat.user.v1")) !== wrongRoot) fail("неверный контейнер перезаписан при запуске");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ restore-state: настройки, частичная библиотека, исходная копия и неверный контейнер");
    process.exit(0);
  }

  if (importLimits) {
    const file = path.join(artifacts, "import-limit-fixture.json");
    const input = await page.$('input[type="file"]');
    if (!input) fail("поле импорта не найдено");
    const statusText = () => page.$eval('[role="status"]', (el) => el.textContent);
    const waitError = (part) => page.waitForFunction((s) => [...document.querySelectorAll('[role="status"]')].some((e) => e.textContent.includes(s)), {}, part);
    const snapshot = () => page.evaluate(() => [localStorage.getItem("procmat.doc.v1"), localStorage.getItem("procmat.user.v1")]);
    await sleep(700);
    const before = await snapshot();
    await page.evaluate(() => {
      const original = window.File.prototype.text;
      window.File.prototype.text = function () { window.__fileRead = true; return original.call(this); };
      window.__fileRead = false;
    });
    await writeFile(file, " ".repeat(5_000_001));
    await input.uploadFile(file);
    await waitError("5 МБ");
    if (await page.evaluate(() => window.__fileRead)) fail("слишком большой файл был прочитан");
    if (await page.$eval('input[type="file"]', (el) => el.value)) fail("после ошибки поле файла не сброшено");
    if (JSON.stringify(await snapshot()) !== JSON.stringify(before)) fail("слишком большой файл изменил материал или библиотеку");
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some((e) => e.textContent.includes("5 МБ")));
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => "я".repeat(2_500_001) } });
    });
    await clickSeg(page, "Из буфера");
    await waitError("5 МБ");
    await sleep(300);
    if (JSON.stringify(await snapshot()) !== JSON.stringify(before)) fail("слишком большой буфер изменил данные");
    const original = JSON.parse(await readFile(path.join(root, "materials", "wood_oak.json"), "utf8"));
    await writeFile(file, JSON.stringify([original, { nodes: Array(257).fill(null) }]));
    await input.uploadFile(file);
    await waitError("Материал #2: не более 256 нод");
    if (JSON.stringify(await snapshot()) !== JSON.stringify(before)) fail("превышение лимита изменило часть библиотеки");
    await writeFile(file, JSON.stringify({ ...original, id: "after_limit" }));
    await input.uploadFile(file);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.doc.v1") || "null")?.id === "after_limit");
    if (await page.$("dialog[open]")) fail("корректный импорт после ошибки вызвал диалог");
    log(`пределы импорта: ${await statusText()}`);
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ import-limits: файл до чтения, буфер, атомарная библиотека, повторный импорт");
    process.exit(0);
  }

  if (nodePreview) {
    await pick(page, "лав", "Лава", 500);
    const selectNode = async (label) => {
      const found = await page.evaluate((name) => {
        const button = [...document.querySelectorAll('button[title="Просмотр ноды (карта в режиме «Нода»)"]')]
          .find((b) => b.closest("div.relative")?.querySelector("span")?.textContent === name);
        if (!button) return false;
        button.click();
        return true;
      }, label);
      if (!found) fail(`нода «${label}» не найдена`);
      await sleep(400);
    };
    const frame = async () => dataUrlBuf(await shot(page));
    const equal = (a, b) => Buffer.compare(a, b) === 0;
    const playBriefly = async () => {
      await clickGroup(page, "Анимация", "▶");
      await sleep(150);
      await clickGroup(page, "Анимация", "Пауза");
      await sleep(400);
    };
    await selectNode("Время");
    const initial = await frame();
    await clickSeg(page, "Итог");
    await sleep(300);
    await playBriefly();
    await clickSeg(page, "Нода");
    await sleep(400);
    const afterFinal = await frame();
    if (equal(initial, afterFinal)) fail("при входе в режим ноды не учтено прошедшее время материала");
    await playBriefly();
    const afterNodePlay = await frame();
    if (equal(afterFinal, afterNodePlay)) fail("превью анимированной ноды не обновляется при воспроизведении");
    await sleep(400);
    if (!equal(afterNodePlay, await frame())) fail("превью ноды меняется на паузе");
    await clickSeg(page, "Итог");
    await sleep(250);
    await clickSeg(page, "Нода");
    await sleep(400);
    if (!equal(afterNodePlay, await frame())) fail("время превью не совпадает со временем материала после смены режима");
    await selectNode("Искажение (warp)");
    const staticA = await frame();
    await playBriefly();
    if (!equal(staticA, await frame())) fail("статичная ветка изменилась при воспроизведении материала");
    await selectNode("Время");
    if (equal(afterNodePlay, await frame())) fail("переключение ноды не учло прошедшее время");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ node-preview: общее время, переключение нод и режимов, движение и пауза");
    process.exit(0);
  }

  if (importReview) {
    const file = path.join(artifacts, "import-review-fixture.json");
    const upload = async (content) => {
      await writeFile(file, JSON.stringify(content));
      const input = await page.$('input[type="file"]');
      if (!input) fail("поле импорта не найдено");
      await input.uploadFile(file);
    };
    const storedDoc = () => page.evaluate(() => JSON.parse(localStorage.getItem("procmat.doc.v1") || "null"));
    const storedUsers = () => page.evaluate(() => JSON.parse(localStorage.getItem("procmat.user.v1") || "[]"));
    const waitDoc = (id) => page.waitForFunction((value) => JSON.parse(localStorage.getItem("procmat.doc.v1") || "null")?.id === value, { timeout: 15_000 }, id);
    const waitToast = (text) => page.waitForFunction((value) => [...document.querySelectorAll('[role="status"]')].some((e) => e.textContent.includes(value)), { timeout: 15_000 }, text);
    const original = JSON.parse(await readFile(path.join(root, "materials", "wood_oak.json"), "utf8"));
    await upload(original);
    await waitToast("Материал загружен");
    await waitDoc("wood_oak");
    if (await page.$("dialog[open]")) fail("корректный материал вызвал предупреждения");
    const damaged = { id: "repair_test", name: "Проверка импорта", schema: "procmat/1", nodes: [
      { id: "bad", type: "alien", params: {}, inputs: {} },
      { id: "out", type: "output", params: {}, inputs: { color: { node: "ghost" } } },
    ] };
    await upload(damaged);
    await page.waitForSelector("dialog[open]");
    const dialogText = await page.$eval("dialog", (el) => el.innerText);
    if (!dialogText.includes("alien") || !dialogText.includes("ghost") || !dialogText.includes("Документ ещё не изменён")) fail(`нет необходимых предупреждений: ${dialogText}`);
    await race(page.screenshot({ path: path.join(artifacts, "import-review.png") }), 15_000, "снимок диалога импорта на паузе");
    await sleep(700);
    if ((await storedDoc()).id !== "wood_oak") fail("импорт изменил документ до подтверждения");
    const focus = await page.evaluate(() => document.activeElement?.textContent.trim());
    if (focus !== "Отмена") fail(`начальный фокус не на отмене: ${focus}`);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog[open]"));
    if ((await storedDoc()).id !== "wood_oak") fail("отмена изменила документ");
    await page.evaluate((value) => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => JSON.stringify(value) } });
    }, damaged);
    await clickSeg(page, "Из буфера");
    await page.waitForSelector("dialog[open]");
    await clickSeg(page, "Импортировать с изменениями");
    await waitDoc("repair_test");
    if (await page.$("dialog[open]")) fail("диалог не закрылся после подтверждения");
    const repaired = await storedDoc();
    if (repaired.nodes.length !== 1 || repaired.nodes[0].inputs.color) fail("исправления не соответствуют отчёту");
    const usersBefore = await storedUsers();
    const cycle = { id: "cycle", nodes: [
      { id: "a", type: "math", params: {}, inputs: { a: { node: "b" } } },
      { id: "b", type: "math", params: {}, inputs: { a: { node: "a" } } },
      { id: "out", type: "output", params: {}, inputs: {} },
    ] };
    const valid = { ...original, id: "custom_first", name: "Первый" };
    await upload([valid, cycle]);
    await waitToast("Материал #2: Цикл в графе");
    await sleep(700);
    if ((await storedDoc()).id !== "repair_test" || JSON.stringify(await storedUsers()) !== JSON.stringify(usersBefore)) fail("ошибка библиотеки применила часть импорта");
    await upload([valid, { ...valid, name: "Второй" }]);
    await page.waitForSelector("dialog[open]");
    const duplicate = await page.$eval("dialog", (el) => el.innerText);
    if (!duplicate.includes("дубликат id")) fail("не показан конфликт id в библиотеке");
    await clickSeg(page, "Импортировать с изменениями");
    await waitDoc("custom_first");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("procmat.user.v1") || "[]").some((d) => d.id === "custom_first"), { timeout: 15_000 });
    const users = await storedUsers();
    const added = users.filter((d) => d.id === "custom_first");
    if (added.length !== 1 || added[0].name !== "Первый") fail("импорт дубликатов создал несколько записей или сохранил не первую");
    await sleep(500);
    assertNotEmpty(dataUrlBuf(await shot(page)), "вид после импорта");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ import-review: корректный импорт, отчёт, отмена, подтверждение, цикл и дубликаты");
    process.exit(0);
  }

  if (viewTiling) {
    const label = "Повтор текстуры в виде";
    const field = `[role="spinbutton"][aria-label="${label}"]`;
    const spinValue = () => page.$eval(field, (el) => Number(el.getAttribute("aria-valuenow")));
    if (await spinValue() !== 1) fail("старые настройки должны сохранять прежний повтор вида");
    const off = dataUrlBuf(await shot(page));
    const initialStatus = await status();
    const exportButton = "Карты PNG (zip)";
    const selected = await page.evaluate((text) => {
      const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
      const options = button?.parentElement?.parentElement?.querySelectorAll("button");
      const size = [...(options ?? [])].find((b) => b.textContent.trim() === "512");
      if (!size) return false;
      size.click(); return true;
    }, exportButton);
    if (!selected) fail("не найден размер экспорта 512");
    await sleep(300);
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    await page.evaluate(() => { window.__zipBefore = window.__lastDownloadBlob; window.__lastDownloadBlob = null; });
    await setNumber(page, label, 2);
    const twice = dataUrlBuf(await shot(page));
    if (Buffer.compare(off, twice) === 0) fail("множитель вида не изменил текстуру объекта");
    await writeFile(path.join(artifacts, "view-tiling-2.png"), twice);
    if (await status() !== initialStatus) fail("изменение повтора инициировало bake");
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, "Рендер PNG");
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 15_000 });
    const png = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await window.__lastDownloadBlob.arrayBuffer()))));
    if (Buffer.compare(twice, png) !== 0) fail("PNG не совпадает с предпросмотром повтора");
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    const differences = await race(page.evaluate(async () => {
      const { compareZips } = await import("/tests/visual/compare-zips.mjs");
      return compareZips(window.__zipBefore, window.__lastDownloadBlob);
    }), 30_000, "сравнение экспортов");
    if (differences.length) fail(`повтор вида изменил экспорт: ${differences.join(", ")}`);
    await clickSeg(page, "Цвет");
    await sleep(300);
    const debug = dataUrlBuf(await shot(page));
    await setNumber(page, label, 1);
    if (Buffer.compare(debug, dataUrlBuf(await shot(page))) !== 0) fail("повтор вида изменил представление карты");
    await clickSeg(page, "Итог");
    await sleep(300);
    if (Buffer.compare(off, dataUrlBuf(await shot(page))) !== 0) fail("единичный множитель не вернул исходный вид");
    await clickSeg(page, "Куб");
    await sleep(500);
    const cube = dataUrlBuf(await shot(page));
    await setNumber(page, label, 2);
    if (Buffer.compare(cube, dataUrlBuf(await shot(page))) === 0) fail("множитель не работает после смены формы");
    await setNumber(page, label, 1);
    if (Buffer.compare(cube, dataUrlBuf(await shot(page))) !== 0) fail("сброс множителя на кубе не восстановил кадр");
    await setNumber(page, label, 2);
    await pick(page, "лав", "Лава", 500);
    await clickGroup(page, "Анимация", "▶");
    await sleep(150);
    await clickGroup(page, "Анимация", "Пауза");
    await sleep(300);
    const animatedTwice = dataUrlBuf(await shot(page));
    await setNumber(page, label, 1);
    const animatedOnce = dataUrlBuf(await shot(page));
    if (Buffer.compare(animatedTwice, animatedOnce) === 0) fail("множитель не работает после анимационного bake");
    await setNumber(page, label, 2);
    if (Buffer.compare(animatedTwice, dataUrlBuf(await shot(page))) !== 0) fail("анимационный bake изменил множитель вида");
    await sleep(300);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("procmat.view.v1") || "{}"));
    if (saved.viewTiling !== 2) fail("множитель не сохранён в настройках вида");
    const restored = await browser.newPage();
    await restored.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await restored.waitForSelector(field);
    if (await restored.$eval(field, (el) => Number(el.getAttribute("aria-valuenow"))) !== 2) fail("сохранённый множитель не восстановился");
    await restored.close();
    const corrupt = await browser.newPage();
    await corrupt.evaluateOnNewDocument(() => localStorage.setItem("procmat.view.v1", JSON.stringify({ resolution: 256, playing: false, viewTiling: "invalid" })));
    await corrupt.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await corrupt.waitForSelector(field);
    if (await corrupt.$eval(field, (el) => Number(el.getAttribute("aria-valuenow"))) !== 1) fail("повреждённый множитель не нормализован");
    await corrupt.close();
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ view-tiling: повтор без bake, форма, PNG, карты и сохранение настроек");
    process.exit(0);
  }

  if (toneMapping) {
    const select = 'select[aria-label="Тонмаппинг"]';
    await page.waitForSelector(select);
    if (await page.$eval(select, (el) => el.value) !== "aces") fail("старые настройки не используют ACES");
    const off = dataUrlBuf(await shot(page));
    const exportButton = "Карты PNG (zip)";
    const selected = await page.evaluate((label) => {
      const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === label);
      const options = button?.parentElement?.parentElement?.querySelectorAll("button");
      const size = [...(options ?? [])].find((b) => b.textContent.trim() === "512");
      if (!size) return false;
      size.click(); return true;
    }, exportButton);
    if (!selected) fail("не найден размер экспорта 512");
    await sleep(300);
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    await page.evaluate(() => { window.__zipBefore = window.__lastDownloadBlob; window.__lastDownloadBlob = null; });
    const frames = new Map([["aces", off]]);
    for (const mode of ["agx", "neutral", "none"]) {
      await page.select(select, mode);
      await sleep(500);
      const image = dataUrlBuf(await shot(page));
      assertNotEmpty(image, `тонмаппинг ${mode}`);
      for (const [other, prior] of frames) if (Buffer.compare(image, prior) === 0) fail(`режимы ${mode} и ${other} совпадают`);
      frames.set(mode, image);
      await writeFile(path.join(artifacts, `tone-${mode}.png`), image);
    }
    const hint = await page.evaluate(() => document.body.innerText.includes("Без тонмаппинга экспозиция не применяется"));
    if (!hint) fail("нет предупреждения об экспозиции при выключенном тонмаппинге");
    await setNumber(page, "Экспозиция", 1.5);
    if (Buffer.compare(frames.get("none"), dataUrlBuf(await shot(page))) !== 0) fail("экспозиция меняет режим без тонмаппинга");
    await setNumber(page, "Экспозиция", 0.85);
    await page.select(select, "agx");
    await sleep(300);
    await setNumber(page, "Экспозиция", 1.5);
    if (Buffer.compare(frames.get("agx"), dataUrlBuf(await shot(page))) === 0) fail("экспозиция не меняет вид AgX");
    await setNumber(page, "Экспозиция", 0.85);
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, "Рендер PNG");
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 15_000 });
    const rendered = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await window.__lastDownloadBlob.arrayBuffer()))));
    if (Buffer.compare(frames.get("agx"), rendered) !== 0) fail("PNG не совпадает с предпросмотром AgX");
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    const differences = await race(page.evaluate(async () => {
      const { compareZips } = await import("/tests/visual/compare-zips.mjs");
      return compareZips(window.__zipBefore, window.__lastDownloadBlob);
    }), 30_000, "сравнение экспортов");
    if (differences.length) fail(`тонмаппинг изменил экспорт карт: ${differences.join(", ")}`);
    await clickSeg(page, "Цвет");
    await sleep(300);
    const debug = dataUrlBuf(await shot(page));
    await page.select(select, "neutral");
    await sleep(300);
    if (Buffer.compare(debug, dataUrlBuf(await shot(page))) !== 0) fail("тонмаппинг изменил просмотр карты");
    await clickSeg(page, "Итог");
    await clickGroup(page, "Ореол", "Вкл");
    await sleep(500);
    const neutralBloom = dataUrlBuf(await shot(page));
    await page.select(select, "agx");
    await sleep(500);
    const agxBloom = dataUrlBuf(await shot(page));
    if (Buffer.compare(neutralBloom, agxBloom) === 0) fail("тонмаппинг не меняет рендер с ореолом");
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, "Рендер PNG");
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 15_000 });
    const bloomPng = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await window.__lastDownloadBlob.arrayBuffer()))));
    if (Buffer.compare(agxBloom, bloomPng) !== 0) fail("PNG с ореолом не совпадает с предпросмотром AgX");
    await page.select(select, "none");
    await sleep(300);
    const noToneBloom = dataUrlBuf(await shot(page));
    await setNumber(page, "Экспозиция", 1.5);
    if (Buffer.compare(noToneBloom, dataUrlBuf(await shot(page))) !== 0) fail("экспозиция меняет режим без тонмаппинга с ореолом");
    await setNumber(page, "Экспозиция", 0.85);
    await page.select(select, "agx");
    await sleep(300);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("procmat.view.v1") || "{}"));
    if (saved.toneMapping !== "agx") fail("тонмаппинг не сохранился в настройках вида");
    const persisted = await browser.newPage();
    await persisted.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await persisted.waitForSelector(select);
    if (await persisted.$eval(select, (el) => el.value) !== "agx") fail("сохранённый тонмаппинг не восстановился");
    await persisted.close();
    const corrupt = await browser.newPage();
    await corrupt.evaluateOnNewDocument(() => localStorage.setItem("procmat.view.v1", JSON.stringify({ resolution: 256, playing: false, toneMapping: "invalid" })));
    await corrupt.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
    await corrupt.waitForSelector(select);
    if (await corrupt.$eval(select, (el) => el.value) !== "aces") fail("повреждённый тонмаппинг не нормализован");
    await corrupt.close();
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ tone-mapping: 4 режима, экспозиция, ореол, PNG, карты и сохранение настроек");
    process.exit(0);
  }

  if (exportLive) {
    const result = await race(page.evaluate(async () => {
      const { testConcurrentExport } = await import("/tests/visual/export-concurrency.mjs");
      return testConcurrentExport();
    }), 60_000, "проверка конкурентного WebGL-экспорта");
    log(`экспорт: ${result.maps} карт, ${result.frames} живых кадров, ресурсы после ошибки освобождены`);
    await pick(page, "лав", "Лава", 600);
    const exportButton = "Карты PNG (zip)";
    const selected = await page.evaluate((label) => {
      const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === label);
      const options = button?.parentElement?.parentElement?.querySelectorAll("button");
      const size = [...(options ?? [])].find((b) => b.textContent.trim() === "512");
      if (!size) return false;
      size.click(); return true;
    }, exportButton);
    if (!selected) fail("не найден размер экспорта 512");
    await sleep(300);
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    await page.evaluate(() => {
      window.__zipBefore = window.__lastDownloadBlob;
      window.__lastDownloadBlob = null;
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
        return original.call(this, (blob) => setTimeout(() => callback(blob), 150), ...args);
      };
      window.__restoreToBlob = () => { HTMLCanvasElement.prototype.toBlob = original; };
      window.__exportStates = [];
      const record = () => {
        const group = document.querySelector('[aria-label="Экспорт карт"]');
        const status = group?.querySelector('[role="status"]')?.textContent;
        const bar = group?.querySelector('progress');
        if (status) window.__exportStates.push({ status, value: bar?.value ?? null, max: bar?.max ?? null });
      };
      window.__exportObserver = new MutationObserver(record);
      window.__exportObserver.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    });
    await clickGroup(page, "Анимация", "▶");
    await sleep(120);
    await clickSeg(page, exportButton);
    await page.waitForFunction((label) => [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === label && b.disabled), {}, exportButton);
    await sleep(100);
    await clickGroup(page, "Анимация", "Пауза");
    await pick(page, "дуб", "Дуб", 300);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    await page.evaluate(() => window.__restoreToBlob());
    const differences = await race(page.evaluate(async () => {
      const { compareZips } = await import("/tests/visual/compare-zips.mjs");
      return compareZips(window.__zipBefore, window.__lastDownloadBlob);
    }), 30_000, "сравнение ZIP при смене материала");
    if (differences.length) fail(`живой экспорт не совпадает со снимком до смены материала: ${differences.join(", ")}`);
    const states = await page.evaluate(() => {
      window.__exportObserver.disconnect();
      return window.__exportStates;
    });
    if (!states.some((s) => s.status === "Подготовка карт…") || !states.some((s) => s.status === "Готово карт: 9 из 9 · Упаковка ZIP…")) fail(`не видны этапы экспорта: ${JSON.stringify(states)}`);
    const steps = states.filter((s) => s.value !== null);
    if (!steps.length || steps.some((s) => s.max !== 9 || s.value < 1 || s.value > 9)) fail(`неверный индикатор карт: ${JSON.stringify(steps)}`);
    await page.waitForFunction((label) => [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === label && !b.disabled), {}, exportButton);
    await page.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some((el) => el.textContent.includes("Экспорт ZIP завершён")));
    // Сбой кодирования не должен оставлять блокировку или сообщение о завершении.
    await page.evaluate(() => {
      window.__lastDownloadBlob = null;
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback) { callback(null); };
      window.__restoreToBlob = () => { HTMLCanvasElement.prototype.toBlob = original; };
    });
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some((el) => el.textContent.includes("Ошибка экспорта: Не удалось закодировать")), { timeout: 30_000 });
    await page.waitForFunction((label) => [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === label && !b.disabled), {}, exportButton);
    const failedUi = await page.evaluate(() => {
      window.__restoreToBlob();
      return { progress: !!document.querySelector('[aria-label="Экспорт карт"] [role="status"]')?.textContent || !!document.querySelector('[aria-label="Готовность карт PNG"]'), download: !!window.__lastDownloadBlob };
    });
    if (failedUi.progress || failedUi.download) fail("UI или скачивание не восстановлены после ошибки экспорта");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ export-live: изоляция карт, прогресс, ошибки, снимок материала и JSON");
    process.exit(0);
  }

  if (sceneSmoke) {
    // Статичные угли: проверяем частицы независимо от анимации материала.
    const off = dataUrlBuf(await shot(page));
    const exportButton = "Карты PNG (zip)";
    const selected = await page.evaluate((label) => {
      const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === label);
      const options = button?.parentElement?.parentElement?.querySelectorAll("button");
      const size = [...(options ?? [])].find((b) => b.textContent.trim() === "512");
      if (!size) return false;
      size.click(); return true;
    }, exportButton);
    if (!selected) fail("не найден размер экспорта 512");
    await sleep(300);
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    await page.evaluate(() => { window.__zipBefore = window.__lastDownloadBlob; window.__lastDownloadBlob = null; });
    await clickGroup(page, "Дым сцены", "Вкл");
    await sleep(500);
    const on = dataUrlBuf(await shot(page));
    assertNotEmpty(on, "кадр с дымом сцены");
    await writeFile(path.join(artifacts, "scene-smoke.png"), on);
    await writeFile(path.join(artifacts, "scene-smoke-off.png"), off);
    if (Buffer.compare(off, on) === 0) fail("дым сцены не появился");
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    const zipDifferences = await race(page.evaluate(async () => {
      const { compareZips } = await import("/tests/visual/compare-zips.mjs");
      return compareZips(window.__zipBefore, window.__lastDownloadBlob);
    }), 30_000, "сравнение архивов карт");
    if (zipDifferences.length) fail(`дым изменил экспорт: ${zipDifferences.join(", ")}`);
    log("дым: карты и JSON в ZIP совпадают с экспортом без эффекта");
    await setNumber(page, "Плотность дыма", 0);
    if (Buffer.compare(off, dataUrlBuf(await shot(page))) !== 0) fail("дым виден при нулевой плотности");
    await setNumber(page, "Плотность дыма", 1);
    if (Buffer.compare(on, dataUrlBuf(await shot(page))) === 0) fail("плотность дыма не влияет на кадр");
    await setNumber(page, "Плотность дыма", 0.65);
    if (Buffer.compare(on, dataUrlBuf(await shot(page))) !== 0) fail("на паузе дым не восстановился после настройки плотности");
    await setNumber(page, "Скорость дыма", 0);
    if (Buffer.compare(on, dataUrlBuf(await shot(page))) !== 0) fail("смена скорости скачком изменила дым");
    await clickGroup(page, "Анимация", "▶");
    await sleep(250);
    await clickGroup(page, "Анимация", "Пауза");
    await sleep(300);
    if (Buffer.compare(on, dataUrlBuf(await shot(page))) !== 0) fail("дым движется при нулевой скорости");
    await setNumber(page, "Скорость дыма", 0.7);
    await clickGroup(page, "Анимация", "▶");
    await sleep(300);
    await clickGroup(page, "Анимация", "Пауза");
    await sleep(300);
    const played = dataUrlBuf(await shot(page));
    if (Buffer.compare(on, played) === 0) fail("дым не движется при воспроизведении");
    await sleep(300);
    if (Buffer.compare(played, dataUrlBuf(await shot(page))) !== 0) fail("дым движется на паузе");
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, "Рендер PNG");
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 15_000 });
    const downloaded = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await window.__lastDownloadBlob.arrayBuffer()))));
    if (Buffer.compare(played, downloaded) !== 0) fail("рендер PNG не совпадает с дымом в предпросмотре");
    await clickSeg(page, "Цвет");
    await sleep(300);
    const debugOn = dataUrlBuf(await shot(page));
    await clickGroup(page, "Дым сцены", "Выкл");
    await sleep(300);
    const debugOff = dataUrlBuf(await shot(page));
    if (Buffer.compare(debugOn, debugOff) !== 0) fail("дым попал в просмотр карты");
    await clickSeg(page, "Итог");
    await sleep(300);
    if (Buffer.compare(off, dataUrlBuf(await shot(page))) !== 0) fail("после выключения дыма исходный вид не восстановился");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ scene-smoke: плотность, скорость, пауза, рендер PNG и отсутствие в картах");
    process.exit(0);
  }

  if (bloom) {
    // Статичные угли: сравниваем на паузе, не активируя тяжёлый перебейк.
    log("ореол: исходный кадр");
    const offUrl = await shot(page);
    const off = dataUrlBuf(offUrl);
    // Экспорт карт до и после включения эффекта: сравниваем содержимое ZIP,
    // а не только режим просмотра карты.
    const exportButton = "Карты PNG (zip)";
    const selected = await page.evaluate((label) => {
      const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === label);
      const options = button?.parentElement?.parentElement?.querySelectorAll("button");
      const size = [...(options ?? [])].find((b) => b.textContent.trim() === "512");
      if (!size) return false;
      size.click(); return true;
    }, exportButton);
    if (!selected) fail("не найден размер экспорта 512");
    await sleep(300);
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    await page.evaluate(() => { window.__zipBefore = window.__lastDownloadBlob; window.__lastDownloadBlob = null; });
    log("ореол: карты без эффекта экспортированы");
    await clickGroup(page, "Ореол", "Вкл");
    await sleep(800);
    const bloomUrl = await shot(page);
    const withBloom = dataUrlBuf(bloomUrl);
    assertNotEmpty(withBloom, "кадр с ореолом");
    await writeFile(path.join(artifacts, "bloom-on.png"), withBloom);
    await writeFile(path.join(artifacts, "bloom-off.png"), off);
    if (Buffer.compare(off, withBloom) === 0) fail("ореол не изменил итоговый вид");
    const haloPixels = await countHaloPixels(page, offUrl, bloomUrl);
    log(`подсвеченных пикселей фона: ${haloPixels}`);
    if (haloPixels < 20) fail("не обнаружен ореол за границей объекта");
    await clickSeg(page, exportButton);
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 60_000 });
    const zipDifferences = await race(page.evaluate(async () => {
      const { compareZips } = await import("/tests/visual/compare-zips.mjs");
      return compareZips(window.__zipBefore, window.__lastDownloadBlob);
    }), 30_000, "сравнение архивов карт");
    if (zipDifferences.length) fail(`ореол изменил экспорт: ${zipDifferences.join(", ")}`);
    log("ореол: карты и JSON в ZIP совпадают с экспортом без эффекта");
    log("ореол: проверяем настройку силы");
    await setNumber(page, "Сила ореола", 0);
    const zero = dataUrlBuf(await shot(page));
    if (Buffer.compare(off, zero) !== 0) fail("нулевая сила ореола должна возвращать исходный вид");
    await setNumber(page, "Сила ореола", 1.2);
    const strong = dataUrlBuf(await shot(page));
    if (Buffer.compare(zero, strong) === 0) fail("сила ореола не меняет изображение");
    // Рендер PNG должен использовать тот же путь постобработки, что и превью.
    await page.evaluate(() => { window.__lastDownloadBlob = null; });
    await clickSeg(page, "Рендер PNG");
    await page.waitForFunction(() => !!window.__lastDownloadBlob, { timeout: 15_000 });
    const downloaded = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await window.__lastDownloadBlob.arrayBuffer()))));
    if (Buffer.compare(strong, downloaded) !== 0) fail("рендер PNG не совпадает с предпросмотром ореола");
    log("ореол: PNG совпадает с предпросмотром");
    await clickSeg(page, "Цвет");
    await sleep(300);
    const debugOn = dataUrlBuf(await shot(page));
    await clickGroup(page, "Ореол", "Выкл");
    await sleep(300);
    const debugOff = dataUrlBuf(await shot(page));
    if (Buffer.compare(debugOn, debugOff) !== 0) fail("ореол попал в режим просмотра карты");
    await clickSeg(page, "Итог");
    await sleep(300);
    const offAgain = dataUrlBuf(await shot(page));
    if (Buffer.compare(off, offAgain) !== 0) fail("после выключения ореола исходный вид не восстановился");
    // На статичном неэмиссионном Дубе проверяем отдельный вклад искр сцены.
    await pick(page, "дуб", "Дуб");
    const oakOff = await shot(page);
    await clickGroup(page, "Ореол", "Вкл");
    await setNumber(page, "Сила ореола", 0.12);
    await sleep(300);
    const oakBloom = await shot(page);
    await clickGroup(page, "Ореол", "Выкл");
    await clickGroup(page, "Искры сцены", "Вкл");
    await sleep(300);
    const sparkOff = await shot(page);
    await clickGroup(page, "Ореол", "Вкл");
    await sleep(500);
    const sparkOn = await shot(page);
    await writeFile(path.join(artifacts, "bloom-sparks.png"), dataUrlBuf(sparkOn));
    const sparkHalo = await race(page.evaluate(async (urls) => {
      const load = async (url) => {
        const img = document.createElement("img"); img.src = url; await img.decode();
        const canvas = document.createElement("canvas"); canvas.width = img.width; canvas.height = img.height;
        const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("2D canvas недоступен");
        ctx.drawImage(img, 0, 0);
        return { pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height };
      };
      const [off, on, sparkOff, sparkOn] = await Promise.all(urls.map(load));
      let count = 0;
      for (let y = 0; y < off.height * 0.4; y++) for (let x = 0; x < off.width; x++) {
        const dx = x - off.width * 0.5, dy = y - off.height * 0.5;
        if (dx * dx + dy * dy < (off.height * 0.35) ** 2) continue;
        const i = (y * off.width + x) * 4;
        if (Math.abs(sparkOff.pixels[i] - off.pixels[i]) <= 1 && sparkOn.pixels[i] > on.pixels[i] + 2 && sparkOn.pixels[i] > sparkOn.pixels[i + 1] + 5) count++;
      }
      return count;
    }, [oakOff, oakBloom, sparkOff, sparkOn]), 15_000, "проверка ореола вокруг искр");
    log(`ореол искр: подсвеченных пикселей фона ${sparkHalo}`);
    if (sparkHalo < 20) fail("ореол не обнаружен вокруг искр сцены");
    const dimensions = () => page.$eval("canvas", (c) => [c.width, c.height]);
    const beforeResize = await dimensions();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await sleep(500);
    const afterResize = await dimensions();
    if (beforeResize[0] === afterResize[0] && beforeResize[1] === afterResize[1]) fail("canvas не изменил размер");
    assertNotEmpty(dataUrlBuf(await shot(page)), "ореол после изменения размера");
    await clickGroup(page, "Искры сцены", "Выкл");
    await pick(page, "тлеющ", "Тлеющие угли", 500);
    const liveStatus = await race(status(), 10_000, "статус углей с ореолом");
    if (!liveStatus.includes("31 нод")) fail(`не выбран анимированный пресет углей: ${liveStatus}`);
    const liveA = dataUrlBuf(await shot(page));
    await clickGroup(page, "Анимация", "▶");
    await sleep(250);
    await clickGroup(page, "Анимация", "Пауза");
    await sleep(300);
    const liveB = dataUrlBuf(await shot(page));
    if (Buffer.compare(liveA, liveB) === 0) fail("анимация углей с ореолом не работает");
    log("ореол: работает с анимированными углями");
    if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));
    clearTimeout(watchdog);
    await browser.close();
    vite.kill("SIGTERM");
    console.log("✓ bloom: вкл/выкл, сила, рендер PNG и отсутствие в режиме карт");
    process.exit(0);
  }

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
    await sleep(180);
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
  await sleep(150);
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
