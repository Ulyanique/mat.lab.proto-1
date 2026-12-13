import { RAMP_MAX } from "./compiler";
import { autoLayout } from "./layout";
import { NODE_DEFS } from "./nodes";
import { DEFAULT_PHYS, PHYS_DEFS, SCHEMA, type ParamDef } from "./types";
import type { InputValue, MaterialDoc, NodeInstance, ParamValue, PhysicalSettings, RampStop } from "./types";

const ID_BAD = /[^a-zA-Z0-9_]/g;
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);
const isFiniteNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function clamp(v: number, min?: number, max?: number): number {
  let n = v;
  if (min !== undefined) n = Math.max(min, n);
  if (max !== undefined) n = Math.min(max, n);
  return n;
}

const copyRamp = (r: RampStop[]): RampStop[] => r.map((s) => ({ ...s }));

function sameParam(raw: unknown, normalized: ParamValue): boolean {
  if (!Array.isArray(normalized)) return Object.is(raw, normalized);
  return Array.isArray(raw) && raw.length === normalized.length && normalized.every((stop, i) => {
    const original = raw[i] as { pos?: unknown; color?: unknown } | null;
    return !!original && typeof original === "object" && original.pos === stop.pos && original.color === stop.color;
  });
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Привести id к виду, безопасному для GLSL-идентификаторов (см. sid() в compiler.ts). */
export function sanitizeId(raw: string): string {
  return raw.replace(ID_BAD, "_") || "node";
}

/** Коэрция значения параметра по его определению. Невалидное → default. */
export function coerceParam(def: ParamDef, raw: unknown): ParamValue {
  const d = def.def;
  switch (def.type) {
    case "float": {
      let n: number;
      if (isFiniteNum(raw)) n = raw;
      else if (typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw))) n = Number(raw);
      else if (typeof raw === "boolean") n = raw ? 1 : 0;
      else n = typeof d === "number" ? d : 0;
      return clamp(n, def.min, def.max);
    }
    case "int": {
      let n: number;
      if (isFiniteNum(raw)) n = Math.round(raw);
      else if (typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw))) n = Math.round(Number(raw));
      else if (typeof raw === "boolean") n = raw ? 1 : 0;
      else n = typeof d === "number" ? d : 0;
      return clamp(n, def.min, def.max);
    }
    case "seed": {
      const n = isFiniteNum(raw) ? Math.round(raw) : typeof d === "number" ? d : 1;
      return clamp(n, 0, 99999);
    }
    case "enum": {
      const opts = def.options ?? [];
      const n = isFiniteNum(raw) ? Math.round(raw) : typeof d === "number" ? d : 0;
      if (n >= 0 && n < opts.length) return n;
      return typeof d === "number" && d >= 0 && d < opts.length ? d : 0;
    }
    case "bool":
      return typeof raw === "boolean" ? raw : typeof d === "boolean" ? d : false;
    case "color":
      return isHex(raw) ? raw : typeof d === "string" && HEX.test(d) ? d : "#808080";
    case "ramp": {
      if (Array.isArray(raw)) {
        const stops: RampStop[] = [];
        for (const s of raw) {
          if (!s || typeof s !== "object") continue;
          const { pos, color } = s as RampStop;
          if (!isFiniteNum(pos) || !isHex(color)) continue;
          stops.push({ pos: clamp(pos, 0, 1), color });
          if (stops.length >= RAMP_MAX) break;
        }
        if (stops.length >= 2) return stops;
      }
      return Array.isArray(d) ? copyRamp(d as RampStop[]) : [];
    }
  }
}

/** Коэрция одного входа: число | "#hex" | {node,out}. Невалидное → undefined (удалить). */
function coerceInput(raw: unknown): InputValue | undefined {
  if (isFiniteNum(raw)) return raw;
  if (isHex(raw)) return raw;
  if (raw && typeof raw === "object" && typeof (raw as { node?: unknown }).node === "string") {
    const out = (raw as { out?: unknown }).out;
    return { node: (raw as { node: string }).node, out: typeof out === "string" ? out : undefined };
  }
  return undefined;
}

/** Совместимость сокетов при связи: float↔color допустимы (шейдер приводит), uv — только к uv. */
export function kindCompatible(from: string, to: string): boolean {
  if (from === to) return true;
  if (from === "uv" || to === "uv") return false;
  return true;
}

function physValue<K extends keyof PhysicalSettings>(key: K, raw: unknown): PhysicalSettings[K] {
  const defVal: unknown = DEFAULT_PHYS[key];
  if (typeof defVal === "string") return (isHex(raw) ? raw : defVal) as PhysicalSettings[K];
  const def = PHYS_DEFS.find((p) => p.key === key);
  const fallback = typeof defVal === "number" ? defVal : 0;
  const n = isFiniteNum(raw) ? raw : typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw)) ? Number(raw) : fallback;
  return clamp(n, def?.min, def?.max) as PhysicalSettings[K];
}

/** Найти цикл в графе (по входным связям). Возвращает путь вида [a,b,a] или null. */
export function findCycle(nodes: NodeInstance[]): string[] | null {
  const map = new Map(nodes.map((n) => [n.id, n]));
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const visit = (id: string): string[] | null => {
    const st = state.get(id) ?? 0;
    if (st === 2) return null;
    if (st === 1) {
      const i = stack.indexOf(id);
      return [...stack.slice(i), id];
    }
    state.set(id, 1);
    stack.push(id);
    const n = map.get(id);
    if (n) {
      for (const v of Object.values(n.inputs)) {
        if (v && typeof v === "object" && map.has(v.node)) {
          const c = visit(v.node);
          if (c) return c;
        }
      }
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };
  for (const n of nodes) {
    const c = visit(n.id);
    if (c) return c;
  }
  return null;
}

/**
 * Привести произвольный JSON к валидному документу:
 * дефолты параметров, коэрция типов, санитизация id, удаление битых связей,
 * ровно одна нода output, валидный phys, отсутствие циклов.
 * Бросает Error с понятным сообщением при невалидной структуре или цикле.
 */
export interface NormalizeReport {
  doc: MaterialDoc;
  /** Показаны первые MAX_IMPORT_WARNINGS; warningCount содержит общее число. */
  warnings: string[];
  warningCount: number;
}

export const MAX_IMPORT_WARNINGS = 100;

/** Полный счётчик и ограниченный список фактических исправлений импорта. */
export function normalizeDocWithReport(raw: unknown): NormalizeReport {
  const warnings: string[] = [];
  let warningCount = 0;
  const doc = normalizeDoc(raw, (message) => {
    warningCount++;
    if (warnings.length < MAX_IMPORT_WARNINGS) warnings.push(message);
  });
  return { doc, warnings, warningCount };
}

export function normalizeDoc(raw: unknown, warn?: (message: string) => void): MaterialDoc {
  const r = raw as Partial<MaterialDoc> | null;
  if (!r || typeof r !== "object" || !Array.isArray(r.nodes)) throw new Error("Некорректный формат материала");
  if (r.schema !== undefined && r.schema !== SCHEMA) warn?.(`Неизвестная схема «${String(r.schema)}» заменена на ${SCHEMA}; совместимость не гарантирована.`);
  for (const key of Object.keys(r)) {
    if (!["schema", "id", "name", "category", "tags", "phys", "nodes", "vary"].includes(key)) warn?.(`Неизвестное поле материала «${key}» будет проигнорировано.`);
  }

  // 1. Отбор нод: известный тип, уникальные id
  const picked: NodeInstance[] = [];
  const ids = new Set<string>();
  for (const [index, n] of (r.nodes as (NodeInstance | null | undefined)[]).entries()) {
    if (!n || typeof n !== "object" || typeof n.id !== "string") {
      warn?.(`Нода #${index + 1}: отсутствует корректный id; нода удалена.`);
      continue;
    }
    if (typeof n.type !== "string" || !Object.prototype.hasOwnProperty.call(NODE_DEFS, n.type)) {
      warn?.(`Нода «${n.id}»: неизвестный тип «${String(n.type)}»; нода удалена.`);
      continue;
    }
    if (ids.has(n.id)) {
      warn?.(`Нода «${n.id}»: дубликат id; нода удалена.`);
      continue;
    }
    ids.add(n.id);
    picked.push(n);
  }
  if (!picked.some((n) => n.type === "output")) {
    let id = "out", suffix = 2;
    while (ids.has(id)) id = `out_${suffix++}`;
    picked.push({ id, type: "output", params: {}, inputs: {} });
    warn?.(`Отсутствует output; добавлена пустая выходная нода «${id}».`);
  }

  // 2. Санитизация id (GLSL-безопасные) + разрешение коллизий
  const rename = new Map<string, string>();
  const used = new Set<string>();
  for (const n of picked) {
    let id = sanitizeId(n.id);
    if (used.has(id)) {
      let i = 2;
      while (used.has(`${id}_${i}`)) i++;
      id = `${id}_${i}`;
    }
    used.add(id);
    if (id !== n.id) {
      rename.set(n.id, id);
      warn?.(`Нода «${n.id}»: id изменён на «${id}».`);
    }
  }
  const mapId = (id: string) => rename.get(id) ?? id;

  // 3. Ровно один output (первый выигрывает), id уже новые
  let seenOut = false;
  const pairs: { src: NodeInstance; dst: NodeInstance }[] = [];
  for (const src of picked) {
    if (src.type === "output") {
      if (seenOut) {
        warn?.(`Нода «${src.id}»: лишний output удалён.`);
        continue;
      }
      seenOut = true;
    }
    const dst: NodeInstance = { id: mapId(src.id), type: src.type, x: src.x, y: src.y, params: {}, inputs: {} };
    pairs.push({ src, dst });
  }
  const nodes = pairs.map((p) => p.dst);
  const byNewId = new Map(nodes.map((n, i) => [n.id, pairs[i]]));

  // 4. Коэрция параметров и входов по определениям нод
  for (const dst of nodes) {
    const { src } = byNewId.get(dst.id)!;
    const def = NODE_DEFS[dst.type];
    const extra = src as unknown as Record<string, unknown>;
    for (const key of Object.keys(extra)) {
      if (!["id", "type", "x", "y", "params", "inputs"].includes(key)) warn?.(`Нода «${src.id}»: поле «${key}» не поддерживается этим форматом и будет проигнорировано.`);
    }
    const rawParams = isRecord(src.params) ? src.params : {};
    if (src.params !== undefined && !isRecord(src.params)) warn?.(`Нода «${src.id}»: параметры имеют неверный формат и заменены значениями по умолчанию.`);
    for (const key of Object.keys(rawParams)) {
      if (!def.params.some((p) => p.name === key)) warn?.(`Нода «${src.id}»: неизвестный параметр «${key}» удалён.`);
    }
    for (const pd of def.params) {
      dst.params[pd.name] = coerceParam(pd, rawParams[pd.name]);
      if (Object.prototype.hasOwnProperty.call(rawParams, pd.name) && !sameParam(rawParams[pd.name], dst.params[pd.name])) {
        warn?.(`Нода «${src.id}»: параметр «${pd.name}» приведён к допустимому значению.`);
      }
    }
    const rawInputs = isRecord(src.inputs) ? src.inputs : {};
    if (src.inputs !== undefined && !isRecord(src.inputs)) warn?.(`Нода «${src.id}»: входы имеют неверный формат и удалены.`);
    for (const key of Object.keys(rawInputs)) {
      if (!def.inputs.some((input) => input.name === key)) warn?.(`Нода «${src.id}»: неизвестный вход «${key}» удалён.`);
    }
    for (const inp of def.inputs) {
      const v = coerceInput(rawInputs[inp.name]);
      if (v === undefined) {
        if (Object.prototype.hasOwnProperty.call(rawInputs, inp.name)) warn?.(`Нода «${src.id}», вход «${inp.name}»: некорректное значение удалено.`);
        continue;
      }
      if (typeof v === "object") {
        const target = nodes.find((x) => x.id === mapId(v.node));
        if (!target) {
          warn?.(`Нода «${src.id}», вход «${inp.name}»: ссылка на отсутствующую ноду «${v.node}» удалена.`);
          continue;
        }
        const sd = NODE_DEFS[target.type];
        let out = v.out;
        if (out && !sd.outputs.some((o) => o.name === out)) {
          warn?.(`Нода «${src.id}», вход «${inp.name}»: неизвестный выход «${out}» заменён выходом по умолчанию.`);
          out = undefined;
        }
        const outName = out ?? sd.outputs[0]?.name;
        const outKind = sd.outputs.find((o) => o.name === outName)?.kind;
        if (!outKind || !kindCompatible(outKind, inp.kind)) {
          warn?.(`Нода «${src.id}», вход «${inp.name}»: несовместимая связь удалена.`);
          continue;
        }
        dst.inputs[inp.name] = out ? { node: target.id, out } : { node: target.id };
      } else {
        dst.inputs[inp.name] = v;
      }
    }
  }

  // 5. Физические параметры: только известные ключи, коэрция типов и диапазонов
  const rawPhys: Record<string, unknown> = isRecord(r.phys) ? r.phys : {};
  if (r.phys !== undefined && !isRecord(r.phys)) warn?.("Физические параметры имеют неверный формат и заменены значениями по умолчанию.");
  for (const key of Object.keys(rawPhys)) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_PHYS, key)) warn?.(`Неизвестный физический параметр «${key}» удалён.`);
  }
  const phys = {} as PhysicalSettings;
  const physMut = phys as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_PHYS) as (keyof PhysicalSettings)[]) {
    physMut[key] = physValue(key, rawPhys[key]);
    if (Object.prototype.hasOwnProperty.call(rawPhys, key) && !Object.is(rawPhys[key], physMut[key])) warn?.(`Физический параметр «${key}» приведён к допустимому значению.`);
  }

  // 6. Циклы — грубая ошибка импорта, а не падение шейдера
  const cycle = findCycle(nodes);
  if (cycle) throw new Error(`Цикл в графе: ${cycle.join(" → ")}`);

  if (r.id !== undefined && (typeof r.id !== "string" || !r.id || sanitizeId(r.id) !== r.id)) warn?.("Идентификатор материала приведён к безопасному виду.");
  if (r.name !== undefined && (typeof r.name !== "string" || !r.name)) warn?.("Некорректное имя материала заменено значением по умолчанию.");
  if (r.category !== undefined && (typeof r.category !== "string" || !r.category)) warn?.("Некорректная категория заменена значением по умолчанию.");
  if (r.tags !== undefined && (!Array.isArray(r.tags) || r.tags.some((t) => typeof t !== "string"))) warn?.("Некорректные теги материала удалены.");
  if (r.vary !== undefined) {
    if (!isRecord(r.vary)) warn?.("Диапазоны вариации имеют неверный формат и удалены.");
    else for (const [key, value] of Object.entries(r.vary)) {
      if (!Array.isArray(value) || value.length !== 2 || !((isFiniteNum(value[0]) && isFiniteNum(value[1])) || (isHex(value[0]) && isHex(value[1])))) {
        warn?.(`Некорректный диапазон вариации «${key}» удалён.`);
      }
    }
  }
  const doc: MaterialDoc = {
    schema: SCHEMA,
    id: typeof r.id === "string" && r.id ? sanitizeId(r.id) : "material",
    name: typeof r.name === "string" && r.name ? r.name : "Материал",
    category: typeof r.category === "string" && r.category ? r.category : "Мои",
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string") : undefined,
    phys,
    nodes,
    vary: normalizeVary(r.vary),
  };

  if (nodes.some((n) => typeof n.x !== "number" || typeof n.y !== "number")) {
    if (nodes.some((n) => (n.x !== undefined && typeof n.x !== "number") || (n.y !== undefined && typeof n.y !== "number"))) warn?.("Некорректные координаты нод: применена автоматическая раскладка.");
    autoLayout(doc);
  }
  return doc;
}

/** Оставить только корректные диапазоны вариации: [число,число] | ["#hex","#hex"]. */
function normalizeVary(raw: unknown): MaterialDoc["vary"] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: NonNullable<MaterialDoc["vary"]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(v) || v.length !== 2) continue;
    const [a, b] = v as [unknown, unknown];
    if (isFiniteNum(a) && isFiniteNum(b)) out[k] = [a, b];
    else if (isHex(a) && isHex(b)) out[k] = [a, b];
  }
  return Object.keys(out).length ? out : undefined;
}
