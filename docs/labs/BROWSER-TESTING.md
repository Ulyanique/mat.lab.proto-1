# LABS — Chromium для браузерных и визуальных проверок

Три проверенных варианта: `playwright-core` (parts.lab.proto-1), `puppeteer-core` (parts.lab.proto-3) и программная
распаковка `puppeteer-core` (mat.lab.proto-1, ниже). Общие правила для любого проекта — в конце файла.

**Рабочая инструкция, проверено 2026-12-03:** Debian 12, Linux x86_64, Node 22.22.3, `@sparticuz/chromium` 158.0.0 (Chromium 158.0.8127.0), `playwright-core` 1.65.2 из lockfile parts.lab.proto-1. Эта комбинация прошла указанные ниже smoke-тесты, а не полную визуальную регрессию или проверку совместимости всех браузеров.

## Изолированная установка для parts.lab.proto-1

Из корня репозитория в одной оболочке (требуется npm registry, свободное место в `/tmp` и Node, подходящий пакету; версия 158.0.0 требует Node `^22.17.0 || ^24.0.0 || >=26.0.0`):

```bash
npm ci
export LABS_BROWSER_HOME="$(mktemp -d /tmp/labs-browser.XXXXXX)"
export TMPDIR="$LABS_BROWSER_HOME/tmp"
mkdir -p "$TMPDIR"
npm install --prefix "$LABS_BROWSER_HOME" --no-save --no-package-lock @sparticuz/chromium@158.0.0
export AWS_LAMBDA_JS_RUNTIME=nodejs22.x
node --input-type=module -e 'const { default: chromium } = await import(`file://${process.env.LABS_BROWSER_HOME}/node_modules/@sparticuz/chromium/build/index.js`); console.log(await chromium.executablePath());'
export BROWSER_PATH="$TMPDIR/chromium"
export LD_LIBRARY_PATH="$TMPDIR/al2023/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
"$BROWSER_PATH" --version
npm run test:worker:browser
```

Для `test:visual` запустите во второй оболочке из корня `npm run dev -- --host 0.0.0.0 --port 5184 --strictPort`, затем в первой:

```bash
export VISUAL_BASE_URL=http://127.0.0.1:5184
export VISUAL_DIR="$LABS_BROWSER_HOME/screenshots" # необязательно
npm run test:visual
```

`VISUAL_BASE_URL` здесь используется локальным Node-процессом теста, а не кодом в браузере пользователя. Остановите сервер после теста. Пути и переменные действуют только в этой оболочке; `/tmp` может очищаться. Чтобы убрать только созданные этой инструкцией временные файлы, после остановки тестов выполните `rm -rf -- "$LABS_BROWSER_HOME"` при условии, что переменная по-прежнему содержит выданный `mktemp` путь.

Пакет содержит `al2023.tar.br`: при установленном **до импорта** `AWS_LAMBDA_JS_RUNTIME=nodejs22.x` он распаковывает библиотеки в `$TMPDIR/al2023/lib` и Chromium в `$TMPDIR/chromium`. Принудительная настройка окружения применялась только для этой Debian-песочницы и не объявляет её Lambda. Установка `LD_LIBRARY_PATH` в оболочке нужна, чтобы его наследовали тесты и бинарник. Изолированный `TMPDIR` важен: `executablePath()` возвращает уже существующий `$TMPDIR/chromium`, не проверяя его версию, и может пропустить распаковку библиотек. Не удаляйте чужой `/tmp/chromium`.

Для других проектов используйте их lockfile и команды, проверяйте совместимость конкретной версии Playwright и браузера; данная комбинация не гарантирует все функции протокола. Пакет поставляет Linux headless shell, не полноценный GUI; macOS/Windows и другие архитектуры требуют другого способа установки (например, браузера Playwright) и отдельной проверки. См. [репозиторий и документацию Sparticuz](https://github.com/Sparticuz/chromium/tree/v158.0.0) и [Playwright](https://github.com/microsoft/playwright).

## Вариант puppeteer-core (parts.lab.proto-3)

**Проверено 2026-12-04:** Linux x86_64, Node 22.22.3, `@sparticuz/chromium` 158.0.0 (HeadlessChrome 158.0.8127.0),
`puppeteer-core` 26.0.0. Установка с нуля в пустом каталоге: 26 пакетов, 107 МБ, около 6 с; WebGL 2.0
(SwiftShader) доступен. В proto-3 оба пакета — `devDependencies`, команда `npm run visual` (`scripts/visual.ts`).

**В проекте** (пакеты уже в lockfile):

```bash
npm ci
npm run build && npm run visual        # скриншоты в .visual/ (в Git не коммитятся)
```

**Проверить браузер отдельно** — пустой временный каталог, ничего не остаётся в проекте:

```bash
export LABS_BROWSER_HOME="$(mktemp -d /tmp/labs-browser.XXXXXX)"
export TMPDIR="$LABS_BROWSER_HOME/tmp"; mkdir -p "$TMPDIR"
cd "$LABS_BROWSER_HOME" && npm init -y >/dev/null
npm install --no-audit --no-fund @sparticuz/chromium@158.0.0 puppeteer-core@26.0.0
cat > smoke.mjs <<'JS'
process.env.AWS_LAMBDA_JS_RUNTIME ??= "nodejs22.x";   // до импорта пакета, иначе нет libnspr4.so
const { default: chromium } = await import("@sparticuz/chromium");
const { default: puppeteer } = await import("puppeteer-core");
const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
const page = await browser.newPage();
await page.setContent("<canvas id=c></canvas>");
console.log(await browser.version(), await page.evaluate("!!document.getElementById('c').getContext('webgl2')"));
await browser.close();
JS
node smoke.mjs                          # HeadlessChrome/158.0.8127.0 true
cd - && rm -rf -- "$LABS_BROWSER_HOME"
```

**Подводные камни, найденные в proto-3:**
- `AWS_LAMBDA_JS_RUNTIME` задаётся **до** `import("@sparticuz/chromium")` (динамический импорт после присваивания);
  без неё пакет вне Lambda не распаковывает библиотеки, и запуск падает на `libnspr4.so`. `LD_LIBRARY_PATH` вручную
  в этом варианте не понадобился: процесс получает его от пакета.
- Скрипт на **tsx** (esbuild с `keepNames`) оборачивает функции в `__name(...)`; в странице такой функции нет, и
  `page.evaluate(fn)` падает «__name is not defined». Решение: `page.evaluateOnNewDocument("globalThis.__name = (fn) => fn")`
  или передавать в `evaluate` строку.
- `page.keyboard.press("?")` отправляет `key: "?"`, `code: "Slash"` **без** `shiftKey`: обработчики клавиш
  сопоставляют сначала `event.key`, потом `event.code` (LABS UI-41).
- В шрифтах портативного Chromium нет глифов ◐ ● ○ △: значки в интерфейсе — SVG или слова, иначе на скриншоте «тофу».
- Сервер для проверки — `vite preview` из того же Node-процесса (`import { preview } from "vite"`): порт берётся
  из `server.resolvedUrls`, отдельная оболочка не нужна.
- Проверка «модель видна» по отличию от цвета угла бесполезна на градиентном фоне; работает доля пикселей центра
  с локальным перепадом яркости (proto-3: телефон ≈ 60 %, 1440 px ≈ 28 %; порог 1 %).

## Программная распаковка для puppeteer-core (mat.lab.proto-1)

Варианты выше задают `AWS_LAMBDA_JS_RUNTIME` до импорта пакета — этого достаточно, когда переменная доступна скрипту.
Если распаковкой управляет сам тест, используйте экспорты `inflate` и `setupLambdaEnvironment`; проверено в
mat.lab.proto-1 2026-12-04 (`npm run test:visual`, puppeteer-core 26.1.1, Debian 12):

```ts
import chromium, { inflate, setupLambdaEnvironment } from "@sparticuz/chromium";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const projectRoot = /* корень проекта: fileURLToPath(new URL("../..", import.meta.url)) или process.cwd() */;
const alLib = join(tmpdir(), "al2023", "lib");
if (!existsSync(alLib)) {
  await inflate(join(projectRoot, "node_modules/@sparticuz/chromium/bin/al2023.tar.br"));
}
setupLambdaEnvironment(alLib); // LD_LIBRARY_PATH → распакованные libnspr4/libnss3 и др.
chromium.setGraphicsMode = true; // программный SwiftShader — строго до executablePath()
const executablePath = await chromium.executablePath(); // Chromium распаковывается при необходимости
```

Дальше `chromium.launch({ executablePath, args: chromium.args })` в puppeteer-core (флаги `--no-sandbox` — по общим
правилам ниже). `setGraphicsMode = true` включает программный рендеринг: без него WebGL-контекст в headless может
остаться пустым, и проверка «сцена отрисовывается» даст ложный результат. Способ с переменной окружения и программный
взаимозаменяемы — выберите один и распаковывайте библиотеки только в изолированный каталог этой инструкции.

## Общие правила для любого проекта LABS

1. Браузер для проверок — `@sparticuz/chromium` (Linux x86_64 headless) с `puppeteer-core` или `playwright-core`;
   оба пакета только в `devDependencies`, версии закреплены lockfile и записаны в этом файле с датой проверки.
2. Обязательный минимум на каждом экране (LABS QA-02): нет ошибок страницы и `console.error`, нет горизонтальной
   прокрутки, кнопки на сенсорных экранах ≥ 44 px, сцена отрисована и модель видна, тема та, что ожидалась.
3. Экраны (QA-03): 360 × 780, 780 × 360, 768 × 1024, 1024 × 768, 1440 × 900, 1920 × 1080; светлая тема — минимум
   на узком и широком. Скриншоты просматриваются глазами (пересечения, z-fighting, обрезанный текст) и в Git не попадают.
4. Если версия браузера или пакета меняется, smoke выше повторяется и результат записывается сюда.

## Что проверять и чего не утверждать

В данном запуске `test:visual` прошёл для 1440×900 и 360×800: изменение изображения при AO, сечение, подписи и единицы полей, PNG и GLB (загрузка Three.js). `test:worker:browser` проверил production single-file: обычный Worker, реальную ошибку компиляции, fallback и JSON, некорректные параметры и разрыв сетки. Это smoke-тесты: нет эталонного pixel-diff, проверки всех разрешений, реальных GPU, доступности или других браузеров. Для полноценной регрессии отдельно фиксируйте базовые изображения, версию браузера и ОС, шрифты, GPU/рендерер, viewport/DPR, данные, допуски и процедуру ревью; проверяйте стабильность повторных запусков.

Тестовые сценарии этого проекта используют `--no-sandbox` и программный SwiftShader. Отключение sandbox снижает безопасность: запускайте только доверенный код в изолированной среде, не рассматривайте эти флаги как настройку production-браузера и не проверяйте ими недоверенный контент. Визуальный результат со SwiftShader может отличаться от реального GPU. Зависимости, лицензии и обновления оцениваются заново; в этом проекте Chromium временный, а не production-зависимость.
