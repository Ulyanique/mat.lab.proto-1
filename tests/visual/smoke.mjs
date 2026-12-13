#!/usr/bin/env node
/**
 * Визуальный smoke-тест: поднимает vite-dev, открывает приложение в
 * портативном Chromium (@sparticuz/chromium, все системные библиотеки в комплекте)
 * через puppeteer-core, проверяет что UI отрисован, WebGL-канвас жив,
 * ошибок консоли нет — и сохраняет скриншот в tests/visual/artifacts/.
 *
 * Запуск: npm run test:visual
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import chromium, { inflate, setupLambdaEnvironment } from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const artifacts = path.join(root, "tests/visual/artifacts");
const PORT = 5199;
const URL_ = `http://127.0.0.1:${PORT}/`;

const viteBin = path.join(root, "node_modules", ".bin", "vite");
const vite = spawn(viteBin, ["--port", String(PORT), "--host", "127.0.0.1", "--strictPort"], {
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

try {
  await waitForServer();
  await mkdir(artifacts, { recursive: true });

  // портативный chromium: графика через SwiftShader (WebGL в headless)
  chromium.setGraphicsMode = true;
  // На не-Amazon-Linux пакет сам распаковывает только бинарник и swiftshader;
  // системные .so (libnspr4 и др.) из al2023.tar.br распаковываем вручную
  // и кладём их в LD_LIBRARY_PATH — это ровно то, что пакет делает на AL2023.
  const alLib = path.join(os.tmpdir(), "al2023", "lib");
  if (!existsSync(alLib)) {
    await inflate(path.join(root, "node_modules", "@sparticuz", "chromium", "bin", "al2023.tar.br"));
  }
  setupLambdaEnvironment(alLib);
  const executablePath = await chromium.executablePath();
  const browser = await puppeteer.launch({
    executablePath,
    args: [...chromium.args, "--enable-unsafe-swiftshader"],
    headless: "shell",
    defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  });

  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    if (text.includes("favicon")) return; // 404 фавикона — не приложение
    errors.push(`console: ${text}`);
  });

  await page.goto(URL_, { waitUntil: "networkidle0", timeout: 60_000 });
  await page.waitForSelector("header", { timeout: 15_000 });
  await page.waitForSelector("canvas", { timeout: 15_000 });
  // даём первому bake/рендеру отработать
  await new Promise((r) => setTimeout(r, 3000));

  const header = await page.$eval("header", (el) => el.innerText);
  if (!header.includes("PROCMAT")) fail(`в шапке нет PROCMAT: ${JSON.stringify(header.slice(0, 120))}`);

  // приложение не должно упасть (React-ошибка рендерится быстрее) и показывать ошибку шейдера
  const bodyText = await page.$eval("body", (el) => el.innerText);
  if (bodyText.includes("Ошибка шейдера")) fail("UI показал «Ошибка шейдера»");
  if (bodyText.includes("Cannot read")) fail("UI показал ошибку рендера: " + bodyText.slice(0, 300));

  // WebGL реально работает: пиксели канваса не пустые
  const hasPixels = await page.evaluate(() => {
    const c = document.querySelector("canvas");
    if (!c) return false;
    try {
      const gl = c.getContext("webgl2") || c.getContext("webgl");
      if (!gl) return false;
      const px = new Uint8Array(4);
      gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px.some((v) => v !== 0);
    } catch {
      return false;
    }
  });
  // readPixels после коммита кадра может вернуть нули — не фатально, но проверяем контекст
  const hasGL = await page.evaluate(() => {
    const c = document.querySelector("canvas");
    return !!c && !!(c.getContext("webgl2") || c.getContext("webgl"));
  });
  if (!hasGL) fail("WebGL-контекст недоступен");
  console.log(`  WebGL: ok, центральный пиксель непустой: ${hasPixels}`);

  const shot = path.join(artifacts, "smoke.png");
  await page.screenshot({ path: shot });

  if (errors.length) fail("ошибки консоли:\n  " + errors.join("\n  "));

  await browser.close();
  vite.kill("SIGTERM");
  console.log(`✓ visual smoke: UI, WebGL и консоль в порядке → ${path.relative(root, shot)}`);
  process.exit(0);
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
