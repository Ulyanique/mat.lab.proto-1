/**
 * PROCMAT — формат материала (JSON, схема "procmat/1").
 *
 * Материал = граф процедурных нод + физические параметры (MeshPhysicalMaterial).
 * Ноды вычисляются на GPU в один проход (MRT) и запекаются в тайлящиеся PBR-карты.
 */

export type Link = { node: string; out?: string };
/** number — значение float, "#rrggbb" — цвет (sRGB), Link — связь с другой нодой */
export type InputValue = number | string | Link;
export interface RampStop {
  pos: number;
  color: string;
}
export type ParamValue = number | string | boolean | RampStop[];

export interface NodeInstance {
  id: string;
  type: string;
  x?: number;
  y?: number;
  params: Record<string, ParamValue>;
  inputs: Record<string, InputValue>;
}

export interface PhysicalSettings {
  /** Высота рельефа для карты нормалей (доля ширины тайла на 1.0 высоты) */
  relief: number;
  /** Смещение вершин (world units), нужна плотная геометрия */
  displacement: number;
  /** Сила авто-окклюзии из карты высот */
  autoAO: number;
  /** Множитель тайлинга на геометрии */
  tiling: number;
  ior: number;
  transmission: number;
  thickness: number;
  attenuationColor: string;
  /** 0 = бесконечность */
  attenuationDistance: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  sheenRoughness: number;
  sheenColor: string;
  specular: number;
  iridescence: number;
  iridescenceIOR: number;
  iridescenceThicknessMax: number;
  anisotropy: number;
  anisotropyRotation: number;
  dispersion: number;
  emissiveIntensity: number;
}

export type PhysKey = keyof PhysicalSettings;

export interface MaterialDoc {
  schema: "procmat/1";
  id: string;
  name: string;
  category: string;
  tags?: string[];
  phys: PhysicalSettings;
  nodes: NodeInstance[];
  /**
   * Диапазоны вариации для кнопки «вариация».
   * Ключ: "nodeId.param" | "phys.key"; значение: [min,max] (числа) или [#hexA,#hexB] (цвета).
   */
  vary?: Record<string, [number | string, number | string]>;
}

// ---------- Определения нод ----------

export type SocketKind = "float" | "color" | "uv";

export interface InputDef {
  name: string;
  label: string;
  kind: SocketKind;
  /** число для float, hex для color; для uv — игнорируется (глобальные UV) */
  def?: number | string;
}
export interface OutputDef {
  name: string;
  label: string;
  kind: SocketKind;
}

export type ParamType = "float" | "int" | "enum" | "color" | "ramp" | "seed" | "bool";
export interface ParamDef {
  name: string;
  label: string;
  type: ParamType;
  def: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  /** доля диапазона для случайной вариации (0 — не варьировать) */
  vary?: number;
}

export interface EmitCtx {
  id: string;
  /** выражения vec3 входов */
  i: Record<string, string>;
  /** идентификаторы uniform-параметров (float / vec3 / vec4[8]) */
  p: Record<string, string>;
  /** имена выходных переменных (vec3) */
  o: Record<string, string>;
  /** float-выражение входа */
  f: (name: string) => string;
  /** глобальный seed материала-ноды */
  seed: string;
}

export interface NodeDef {
  type: string;
  label: string;
  category: string;
  inputs: InputDef[];
  outputs: OutputDef[];
  params: ParamDef[];
  emit: (c: EmitCtx) => string;
  width?: number;
}

export const SCHEMA = "procmat/1" as const;

export const DEFAULT_PHYS: PhysicalSettings = {
  relief: 0.05,
  displacement: 0,
  autoAO: 0.5,
  tiling: 1,
  ior: 1.5,
  transmission: 0,
  thickness: 0,
  attenuationColor: "#ffffff",
  attenuationDistance: 0,
  clearcoat: 0,
  clearcoatRoughness: 0.1,
  sheen: 0,
  sheenRoughness: 0.5,
  sheenColor: "#ffffff",
  specular: 1,
  iridescence: 0,
  iridescenceIOR: 1.3,
  iridescenceThicknessMax: 400,
  anisotropy: 0,
  anisotropyRotation: 0,
  dispersion: 0,
  emissiveIntensity: 1,
};

export interface PhysDef {
  key: PhysKey;
  label: string;
  type: "float" | "color";
  min?: number;
  max?: number;
  step?: number;
  group: string;
}

export const PHYS_DEFS: PhysDef[] = [
  { key: "relief", label: "Рельеф", type: "float", min: 0, max: 0.6, step: 0.001, group: "Поверхность" },
  { key: "autoAO", label: "Авто-AO", type: "float", min: 0, max: 3, step: 0.01, group: "Поверхность" },
  { key: "displacement", label: "Смещение", type: "float", min: 0, max: 0.3, step: 0.001, group: "Поверхность" },
  { key: "tiling", label: "Тайлинг", type: "float", min: 0.25, max: 16, step: 0.25, group: "Поверхность" },
  { key: "specular", label: "Specular", type: "float", min: 0, max: 1, step: 0.01, group: "Отражение" },
  { key: "ior", label: "IOR", type: "float", min: 1, max: 2.6, step: 0.001, group: "Отражение" },
  { key: "clearcoat", label: "Clearcoat", type: "float", min: 0, max: 1, step: 0.01, group: "Отражение" },
  { key: "clearcoatRoughness", label: "Coat rough.", type: "float", min: 0, max: 1, step: 0.01, group: "Отражение" },
  { key: "anisotropy", label: "Анизотропия", type: "float", min: 0, max: 1, step: 0.01, group: "Отражение" },
  { key: "anisotropyRotation", label: "Угол анизот.", type: "float", min: 0, max: 3.1416, step: 0.01, group: "Отражение" },
  { key: "iridescence", label: "Иризация", type: "float", min: 0, max: 1, step: 0.01, group: "Отражение" },
  { key: "iridescenceIOR", label: "Ириз. IOR", type: "float", min: 1, max: 2.333, step: 0.01, group: "Отражение" },
  { key: "iridescenceThicknessMax", label: "Ириз. толщ.", type: "float", min: 100, max: 1200, step: 1, group: "Отражение" },
  { key: "sheen", label: "Sheen", type: "float", min: 0, max: 1, step: 0.01, group: "Ткань" },
  { key: "sheenRoughness", label: "Sheen rough.", type: "float", min: 0, max: 1, step: 0.01, group: "Ткань" },
  { key: "sheenColor", label: "Sheen цвет", type: "color", group: "Ткань" },
  { key: "transmission", label: "Прозрачность", type: "float", min: 0, max: 1, step: 0.01, group: "Объём" },
  { key: "thickness", label: "Толщина", type: "float", min: 0, max: 4, step: 0.01, group: "Объём" },
  { key: "attenuationColor", label: "Цвет в толще", type: "color", group: "Объём" },
  { key: "attenuationDistance", label: "Дистанция", type: "float", min: 0, max: 10, step: 0.01, group: "Объём" },
  { key: "dispersion", label: "Дисперсия", type: "float", min: 0, max: 10, step: 0.01, group: "Объём" },
  { key: "emissiveIntensity", label: "Эмиссия", type: "float", min: 0, max: 20, step: 0.01, group: "Объём" },
];
