# PROCMAT — процедурные PBR-материалы

Редактор процедурных PBR-материалов: **граф нод → один GLSL-шейдер (MRT) → GPU-запекание бесшовных карт**
(`baseColor`, `ORM`, `normal`, `height`, `emissive`, `transmission/thickness`) → `MeshPhysicalMaterial` в three.js.

![PROCMAT](docs/media/screenshot.png)

- 69 готовых материалов (дерево, камень, металл, стекло, огонь и пламя, органика, синтетика) + библиотека «Мои»
- Нодовый редактор с drag-and-drop связями, защитой от циклов и подсветкой совместимых сокетов
- Вариации материалов (детерминированный PRNG), экспорт карт PNG (zip) до 2K, JSON-формат `procmat/1`. Экспорт сохраняет снимок документа в момент нажатия и карты при `t=0`, даже если анимация или редактирование продолжаются. Показываются подготовка, число готовых карт и упаковка ZIP; это не оценка оставшегося времени. Изолированное запекание требует дополнительной GPU-памяти, особенно при 2K.
- «Вид → Искры сцены»: необязательные движущиеся частицы вокруг объекта; количество (0–240), размер и скорость настраиваются там же, пауза общая с анимацией материала. Числовое поле можно перетаскивать или нажать для ввода.
  Это эффект предпросмотра: он виден в «Рендер PNG», но не входит в карты, JSON материала или режимы просмотра карт.
- «Вид → Дым сцены»: отключённые по умолчанию мягкие частицы над объектом с регулировкой плотности и скорости. Дым — эффект предпросмотра, а не объёмная симуляция: общая пауза с материалом, виден в «Рендер PNG», не входит в карты и JSON материала.
- «Вид → Ореол»: отключённый по умолчанию мягкий bloom для ярких участков сцены (включая отражения), с регулируемой силой. Он виден в «Рендер PNG», но не влияет на карты и JSON; постобработка увеличивает нагрузку на GPU.
- «Вид → Тонмаппинг»: ACES (по умолчанию), AgX, Neutral или без тонмаппинга. Выбор влияет на итоговый вид и «Рендер PNG», но не на карты или JSON. В режиме без тонмаппинга экспозиция не применяется, а яркие участки могут обрезаться.
- Горячие клавиши: `Ctrl+Z / Ctrl+Shift+Z` — undo/redo, `V` — вариация, `R` — случайный материал,
  `Del` — удалить ноду, `Ctrl+D` — дублировать, `F` — вписать граф, `ПКМ` — добавить ноду

## Быстрый старт

```bash
npm ci
npm run dev        # http://localhost:5173
npm run build      # tsc + vite → dist/index.html (single-file)
```

## Проверки

```bash
npm run typecheck      # tsc --noEmit
npm run lint           # eslint --max-warnings 0
npm test               # vitest (node)
npm run test:coverage  # покрытие ядра
npm run test:visual    # smoke в портативном Chromium (@sparticuz/chromium): UI + WebGL + скриншот
npm run test:anim      # анимация лавы и статичный контроль
npm run test:anim -- --smoke      # анимация дыма
npm run test:anim -- --sparks     # искры на поверхности
npm run test:anim -- --particles  # искры сцены: настройки, пауза и режим карт
npm run test:anim -- --embers     # угли: анимация и совпадение экспорта с исходным t=0
npm run test:anim -- --bloom      # ореол: кадр, рендер PNG и неизменность экспорта карт
npm run test:anim -- --scene-smoke # дым сцены: настройки, пауза, PNG и неизменность экспорта
npm run test:anim -- --export-live # экспорт при изменении кадров/материала, прогресс и обработка ошибок
npm run test:anim -- --tone-mapping # тонмаппинг, экспозиция, ореол, PNG и карты
```

CI-конфиг лежит в [`.github/workflows-updates/ci.yml`](.github/workflows-updates/ci.yml)
(GitHub Actions запускает workflow только из `.github/workflows/` — перенесите файл вручную, когда будете включать CI).

## Архитектура

```
materials/*.json ──(экспорт)──► src/lib/matgen/presets/*.ts   ← единый источник правды
                                      │
src/lib/matgen/   ядро (переносимое, зависит только от three)
  nodes.ts        определения нод: сокеты, параметры, emit() → GLSL
  compiler.ts     граф → один фрагмент-шейдер; параметры = uniform'ы
  baker.ts        запекание MRT → карты + пост-проход (нормали, авто-AO) + экспорт PNG
  material.ts     карты → MeshPhysicalMaterial
  normalize.ts    импорт: коэрция типов, санитизация id, анти-циклы
  vary.ts         детерминированные вариации (mulberry32)
  graphOps.ts     операции с графом + canConnect() с причиной отказа
src/app/          чистая логика приложения: undo/redo-история, персистентность, имена файлов
src/ui/           React-компоненты (GraphEditor, Inspector, Library, контролы)
src/viewport/     three.js-сцена: окружения, свет, режимы просмотра, dispose
tests/visual/     smoke-тест в портативном Chromium
```

Ключевые инварианты ядра (подробнее — в [`src/lib/matgen/README.md`](src/lib/matgen/README.md)):

- правка слайдера обновляет **uniform'ы**, шейдер не пересобирается;
- все шумы периодические → текстуры бесшовные; целочисленные масштабы гарантируют тайлинг;
- импорт любого JSON безопасен: невалидные значения отбраковываются, циклы дают понятную ошибку.

## Формат материала

Схема `procmat/1`: `phys` (параметры MeshPhysicalMaterial) + `nodes[]` (граф).
Полное описание — в [`src/lib/matgen/README.md`](src/lib/matgen/README.md).
Пресеты в `materials/*.json` генерируются из TS: `npm run export:materials`
(рассинхрон ловит тест `presets.test.ts`).

## Связанные репозитории

Этот проект — часть экосистемы **LABS**: универсальные стандарты (включая UI/UX),
реестры практик и репозиториев — в папке `arena.ai/LABS` Google Drive
(«папка обмена экосистемы LABS»), зеркало — [`docs/labs/`](docs/labs/README.md).

Обмен опытом через [`docs/exchange/`](docs/exchange/README.md):
[mat.lab.proto-2](https://github.com/Ulyanique/mat.lab.proto-2),
[parts.lab.proto-1…4](https://github.com/Ulyanique/parts.lab.proto-1)
(записи: [proto-2](docs/exchange/2026-12-04-proto-2-review.md),
[parts-1…4](docs/exchange/2026-12-04-parts-1-4-cross-review.md)).
Правила для AI-агентов — в [`AGENTS.md`](AGENTS.md).

## Лицензия

MIT © Ulyanique
