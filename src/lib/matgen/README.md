# PROCMAT — процедурные PBR-материалы

Самодостаточная библиотека (зависит только от `three`). Папка `src/lib/matgen` копируется в любой проект целиком.
69 готовых материалов лежат в `/materials/*.json` (+ `index.json`) — это обычный JSON, схема `procmat/1`.

## Как это работает

Материал = **граф нод** + **физические параметры**. Граф компилируется в один GLSL-шейдер (MRT) и запекается на GPU в
тайлящиеся карты: `baseColor`, `ORM` (R=AO, G=roughness, B=metalness), `normal` (OpenGL, Y+), `height`, `emissive`,
`transmission/thickness` (R/G). Все шумы периодические — текстуры бесшовные. Параметры нод — uniform'ы, поэтому
правка слайдера не пересобирает шейдер.

## Использование в three.js

```ts
import { MaterialBaker, createMaterial, normalizeDoc, normalizeDocWithReport } from "./matgen";

const baker = new MaterialBaker(renderer); // тот же WebGLRenderer, что и для сцены
baker.setResolution(2048);

const doc = normalizeDoc(await (await fetch("/materials/wood_oak.json")).json());
const maps = baker.bake(doc);                       // BakedMaps (RT-текстуры, остаются на GPU)
const material = createMaterial(doc, maps, [2, 1]); // MeshPhysicalMaterial (repeat — под UV геометрии)
mesh.material = material;

// PNG-карты (8 bit): [{ name: "basecolor.png", blob }, ...]
const files = await baker.exportMaps(doc, 2048, ({ completed, total, name }) => {
  console.log(`Готово ${completed} из ${total}: ${name}`);
});
```

Экспорт запекает отдельный набор временных GPU-таргетов при `t=0`, не меняя карты и
разрешение живого `baker`. Параллельные экспорты изолированы; состояние renderer возвращается
до каждого асинхронного ожидания. Временные ресурсы освобождаются и при ошибке. Для больших
разрешений необходима дополнительная GPU-память; используйте меньшее разрешение при нехватке.
Необязательный callback вызывается после кодирования каждой карты: `completed` растёт от 1
до `total`, `name` — имя готового PNG. Это не процент прошедшего времени и не включает
упаковку ZIP. Ошибка callback прерывает экспорт; ресурсы при этом освобождаются.

Нужен WebGL2 + `EXT_color_buffer_float` (есть почти везде). Пересборка при изменении `doc`: снова `baker.bake(doc)` и
`applyMaterial(material, doc, maps, repeat)`.

Для вида ноды вызывайте `previewNode(doc, id, out, time)` при выборе ноды и изменении графа:
возвращается текстура 512², время по умолчанию равно нулю. Для следующих кадров того же
графа и ноды вызывайте `advancePreview(time)` с тем же временем, что передано в `bake`;
метод переиспользует шейдер и RT и ничего не делает, если выбранная ветка не зависит от
`time` или превью не удалось скомпилировать. На паузе время не продвигается. Экспорт карт
по-прежнему независим от предпросмотра и всегда использует `t=0`.

### Проверка импорта

`normalizeDocWithReport(raw)` возвращает нормализованный `doc`, первые 100 сообщений
`warnings` и общий `warningCount`. Сообщения описывают распознанные исправления
(неизвестные ноды/поля, связи, типы и диапазоны); отсутствующие необязательные поля
заполняются по умолчанию без предупреждения. Циклы и невалидная структура вызывают ошибку.
Отчёт не является полной проверкой совместимости и не конвертирует другие диалекты
`procmat/1`; его следует показывать до применения данных.

### Вариации

```ts
import { varyDoc, makeRng } from "./matgen";
const variant = varyDoc(doc, makeRng(12345), 1); // детерминированно по seed
```

`varyDoc` меняет seed'ы, слегка двигает числовые параметры и цвета. Диапазоны можно задать в самом материале:
`"vary": { "rings.freqX": [8, 16], "phys.attenuationColor": ["#4fb2d8", "#8cd6c4"] }`.

## Формат JSON

```jsonc
{
  "schema": "procmat/1", "id": "wood_oak", "name": "Дуб", "category": "Дерево",
  "phys": { "relief": 0.025, "ior": 1.5, "transmission": 0, "clearcoat": 0.12, ... },
  "nodes": [
    { "id": "noise1", "type": "noise", "x": 30, "y": 20,
      "params": { "scaleX": 4, "scaleY": 4, "octaves": 5, "seed": 12 },
      "inputs": { "uv": { "node": "warp", "out": "uv" } } },   // связь
    { "id": "out", "type": "output", "params": {},
      "inputs": { "color": { "node": "ramp1" }, "roughness": 0.5 } } // число/hex — значение по умолчанию сокета
  ]
}
```

* Вход: `number` (float), `"#rrggbb"` (цвет, sRGB) или `{node, out?}` (связь, `out` по умолчанию — первый выход).
* Ровно одна нода `output` с входами: `color, roughness, metalness, height, ao, emission, transmission, thickness`.
* `phys` — параметры `MeshPhysicalMaterial` (ior, transmission, thickness, attenuation*, clearcoat, sheen, iridescence, anisotropy, dispersion…),
  `relief` — сила карты нормалей, `autoAO` — окклюзия впадин из карты высот.
* Целочисленные масштабы (`scaleX/Y`, `freq*`, `cols/rows`) гарантируют бесшовность.

## Ноды

Вход: `coords, value, color` · Генераторы: `noise (fBm/ridged/billow), voronoi (F1, граница, ячейка, грани), waves, stripes, rings, bricks, weave, scratches, grain` ·
UV: `warp, uvOffset, transform` · Цвет: `ramp, mix, levels, math, colorAdjust, invert, combine, separate` · `output`.

Новая нода — это запись в `nodes.ts`: входы/выходы/параметры + `emit()` с GLSL-фрагментом. Новый материал — функция на DSL
`Mat` (`builder.ts`) или просто JSON-файл.
