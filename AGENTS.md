# AGENTS.md — инструкции для AI-агентов

Документ для агентов, работающих в этом репозитории. Обновляйте его, когда меняете
процесс или архитектуру — следующий агент должен прочитать его целиком перед правками.

## 1. Что это за проект

**PROCMAT** — редактор процедурных PBR-материалов. Материал = граф нод, компилируемый
в один GLSL-шейдер (MRT) и запекаемый на GPU в бесшовные текстуры. Стек:
React 19 · TypeScript 5.9 (strict) · Vite 7 · Tailwind 4 · three.js 0.187 · Vitest 5.

Ветка сессии: `arena/ef03e92f-mat-lab-proto-1` (PR → `main`).

## 2. Команды (запускать из корня)

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер (vite, слушает 0.0.0.0 для Arena-превью) |
| `npm run build` | `tsc --noEmit` + прод-сборка (single-file `dist/index.html`) |
| `npm run typecheck` | проверка типов |
| `npm run lint` | ESLint, **0 предупреждений** (`--max-warnings 0`) |
| `npm test` | юнит-тесты Vitest (node-env, `src/**/__tests__`) |
| `npm run test:coverage` | тесты + v8-покрытие (порог по факту: ~93% строк ядра) |
| `npm run test:visual` | smoke в портативном Chromium: поднимает vite, проверяет UI/WebGL/консоль, пишет скриншот |
| `npm run test:anim` | анимация: «Лава» даёт разные кадры на паузе, «Дуб» — одинаковые (бюджет play <1 с: SwiftShader wedge) |
| `npm run test:anim -- --smoke` | то же для «Дым и сажа»; запускать отдельно, чтобы не исчерпать бюджет SwiftShader |
| `npm run test:anim -- --sparks` | то же для «Искры на поверхности»; кадр на паузе сохраняется в артефактах |
| `npm run test:anim -- --particles` | искры сцены: настройки, вкл/выкл, пауза, движение и отсутствие в режиме карт |
| `npm run test:anim -- --embers` | анимация углей и побайтовое сравнение 9 PNG-карт при t=0 с сохранённым статичным оригиналом |
| `npm run test:anim -- --bloom` | ореол, настройка силы, PNG рендер, режимы карт и совпадение экспорта с выключенным эффектом |
| `npm run export:materials` | генерирует `materials/*.json` из TS-пресетов |

**Перед каждым PR обязательно:** `npm run typecheck && npm run lint && npm test && npm run build`.

## 3. Правила процесса

1. **CI-файл кладём ТОЛЬКО в `.github/workflows-updates/`** (не в `.github/workflows/`) —
   пользователь переносит его вручную. Любые новые workflow — туда же, с пояснением в шапке файла.
2. Не коммитить: `node_modules/`, `dist/`, `coverage/`, `tests/visual/artifacts/` (уже в `.gitignore`).
   Крупные артефакты и датасеты — во внешнее хранилище, не в Git.
3. Ветки: работаем только в текущей ветке сессии; push и PR — только в неё.
4. Коммиты — логическими блоками (chore/fix/test/docs/feat), сообщение на английском или русском
   в формате `type: что сделано`.
5. Два репозитория-близнеца: `mat.lab.proto-1` (этот) и `mat.lab.proto-2` — см. §7.

## 4. Архитектура и модульность

```
src/lib/matgen/   — ядро-библиотека (переносимая, зависит ТОЛЬКО от three)
src/app/          — чистая логика приложения (без React): history, persist, filename
src/ui/           — React-компоненты; тонкие, пропсы → callbacks
src/viewport/     — three.js-обёртка (Viewport class): сцена, окружения, bake, dispose
src/utils/        — мелкие помощники (cn)
materials/        — экспортированные JSON пресетов (GENERATED из TS — не править руками!)
tests/visual/     — e2e smoke на портативном Chromium
docs/exchange/    — журнал обмена опытом (mat.lab.proto-2, parts.lab.proto-1…4)
docs/labs/        — зеркало стандартов экосистемы LABS (канон — Drive `arena.ai/LABS`)
```

Правила модульности:

- **Чистая логика — в `src/app/` или `src/lib/`, React — только связывание.** Новый функционал
  начинаем с функции + тестов, компонент подключает последним.
- Импорты через алиас `@/` (`@/lib/matgen`, `@/app/history`, …).
- История undo/redo — `createHistory()` из `src/app/history.ts` (чистый, покрыт тестами).
  Состояние для рендера — через `useState`, **не читать/писать `ref.current` во время рендера**
  (правило `react-hooks/refs`); ref'ы «последнего значения» синхронизируются в `useEffect`.
- Персистентность — только через `loadJSON/saveJSON` (ошибки квоты не должны ронять приложение).
- `Viewport.dispose()` обязан освобождать всё созданное (геометрии, материалы, текстуры, PMREM).

## 5. Инварианты matgen (нарушать нельзя)

1. **Параметры нод — uniform'ы**, значения не вплетаются в исходник шейдера
   (иначе правка слайдера пересобирает программу). Исключение — структура графа.
2. **Бесшовность:** шумы периодические; масштабы (`scaleX/Y`, `freq*`, `cols/rows`) — целочисленные.
3. `sid()` санитизирует id нод для GLSL; коллизии id недопустимы — `normalizeDoc` переписывает
   ссылки и дедуплицирует.
4. Импорт JSON проходит через `normalizeDoc`: коэрция типов/диапазонов, удаление битых связей,
   ровно одна нода `output`, **ошибка при цикле** (не битый GLSL).
5. Сокеты: `float ↔ color` совместимы (шейдер приводит), `uv` — только к `uv`
   (`kindCompatible()`); `connect()` обязан возвращать причину отказа через `canConnect()`.
6. `materials/*.json` — производные от TS-пресетов. Правка пресета ⇒ `npm run export:materials`.
   Тест `presets.test.ts` сверяет JSON ↔ TS ↔ `normalizeDoc` ↔ `compile`.
7. **Анимация (нода time):** uniform `uTime` объявляется ТОЛЬКО если граф содержит ноду `time`
   (`compile().animated`); статичные шейдеры не меняются. Бейк по умолчанию `t=0`;
   `exportMaps` всегда печёт при `t=0` (детерминизм экспорта и тестов). Превью крутит время
   только при `settings.playing` (перебейк на кадр, `prefers-reduced-motion` → пауза).
8. **Искры сцены:** `src/viewport/sparkParticles.ts` — ограниченный детерминированный эффект
   предпросмотра, включается в «Вид», общая пауза с материалом. Скрыт в режимах карт,
   не сериализуется в материал и не участвует в экспорте карт; присутствует в рендере PNG.
   Количество (не более 240), размер и скорость сохраняются только в настройках вида;
   отдельное время искр исключает скачок при изменении скорости. При `Viewport.dispose()`
   геометрия, материал и текстура эмиттера освобождаются.
9. **Ореол сцены:** `sceneBloom.ts` — отключённая по умолчанию постобработка ярких участков,
   в том числе отражений. Используется только для «Итог» и рендера PNG; граф и экспорт карт
   не меняются. Композитор создаётся лениво и освобождается при выключении и `dispose()`;
   эффект может быть дорогим на слабом GPU. `UnrealBloomPass` r187 требует отдельного dispose
   `materialHighPassFilter`, который upstream не освобождает в своём `dispose()`.

## 6. Тестирование

- **Юнит (Vitest, node):** всё в `src/**/__tests__/*.test.ts` — matgen (compiler, normalize,
  graphOps, vary, layout, nodes, material, presets-parity, **presets-sweep** — property-based
  крайних значений параметров по образцу parts4 `test-all`, **time** — нода time/uTime/заморозка)
  и `src/app` (history, persist, filename).
  Новая логика = новые тесты; регрессия = тест, воспроизводящий баг, ПЕРЕД фиксом.
- **Визуальный (smoke):** `npm run test:visual` — единственный способ проверить WebGL.
  Использует **портативный Chromium от sparticuz** (`@sparticuz/chromium` + `puppeteer-core`):
  все системные библиотеки идут в комплекте. Особенность (уже учтена в `tests/visual/smoke.mjs`):
  на не-Amazon-Linux системах нужно вручную распаковать `al2023.tar.br` и вызвать
  `setupLambdaEnvironment()` — иначе не хватает `libnspr4.so`; WebGL включается через
  `chromium.setGraphicsMode = true` (SwiftShader).
- React-компоненты юнитами не покрываем — их покрывает smoke; при изменении UI
  приложите/обновите скриншот `tests/visual/artifacts/smoke.png`.

## 7. Обмен опытом с mat.lab.proto-2

Репозиторий [Ulyanique/mat.lab.proto-2](https://github.com/Ulyanique/mat.lab.proto-2) —
параллельный прототип того же редактора. Регулярно (раз в несколько сессий или перед крупными
решениями) проводите обзор:

```bash
git clone --depth 1 https://github.com/Ulyanique/mat.lab.proto-2 /tmp/proto2
# изучить: package.json, src/studio/store.ts, src/lib/procmat/*, src/ui/*
```

1. Сравнить с этим репозиторием (фичи, архитектура, баги).
2. Записать находки в `docs/exchange/YYYY-MM-DD-*.md` по шаблону из `docs/exchange/README.md`:
   что берём / что отклоняем / почему.
3. Полезное переносить PR-ом сюда; своё предложение в proto-2 — через документацию в этом
   репо (`docs/exchange/`), не молча.
4. ⚠️ **Схемы расходятся:** оба репо заявляют `procmat/1`, но форматы несовместимы
   (связи-объекты vs строки `"node.out"`, `inputs` vs `in`, `{pos,color}` vs `{p,c}`).
   Не импортировать JSON из proto-2 напрямую! См. `docs/exchange/2026-12-04-proto-2-review.md`.
5. Обзор семейства `parts.lab.proto-1…4` и вклад в стандарты экосистемы — §9 и
   `docs/exchange/2026-12-04-parts-1-4-cross-review.md`.

## 8. Стиль кода

- TypeScript strict, без `any` (ESLint `no-explicit-any` = error); type-only импорты inline
  (`import { type Foo }`).
- Строки UI — русские (консистентно с существующим интерфейсом); сообщения об ошибках — понятные.
- Комментарии — по-русски, объясняют «почему», а не «что».
- Имена: функции — глаголы, компоненты — существительные, константы — SCREAMING_SNAKE.
- Новые ноды: запись в `nodes.ts` (дефолты в диапазонах!) + тип попадает в тест `nodes.test.ts`
  автоматически; новый материал — функция на DSL `Mat` в `presets/*.ts` + `export:materials`.

## 9. Экосистема LABS и Google Drive

**LABS** — общая экосистема проектов (mat, parts, archon, cinematic и др.): универсальные
стандарты, включая UI/UX, чтобы проекты были совместимы насколько возможно. Канон —
папка `arena.ai/LABS` на подключённом Google Drive; она же **папка обмена всей экосистемыLABS** (регламент — `EXCHANGE.md` там же, зеркало — `docs/labs/` этого репо).

1. **Правки стандартов:** сначала Drive (канон), затем обновить копии в `docs/labs/`
   по `docs/labs/EXCHANGE.md`. При одновременных правках соседей — читать актуальную
   версию, слиять, не затирать чужое; после публикации сверить версии.
2. **Записи обмена:** `docs/exchange/YYYY-MM-DD-*.md` (шаблон в `docs/exchange/README.md`);
   крупные результаты дублировать файлом в Drive `arena.ai/LABS`.
3. **Перед обзором соседа:** `git clone --depth 1`, зафиксировать commit и лицензию
   (семейство parts — MIT); находки → `PRACTICES.md` / `REPOSITORIES-*.md` (Drive) и
   отдельная запись в `docs/exchange/`.
4. **Полезные репозитории** фиксировать в `REPOSITORIES-USED.md` (используемые) или
   `REPOSITORIES-CANDIDATES.md` (потенциальные) — оба реестра в Drive и в `docs/labs/`.
5. **Лучшие практики** (включая установку sparticuz-chromium) — в `PRACTICES.md` и
   `BROWSER-TESTING.md`; переносить практику в этот репо только с доказательством и границей.
6. Актуальные обзоры: `docs/exchange/2026-12-04-proto-2-review.md`,
   `docs/exchange/2026-12-04-parts-1-4-cross-review.md`.
