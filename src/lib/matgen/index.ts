/**
 * PROCMAT — переиспользуемая библиотека процедурных PBR-материалов.
 * Зависит только от three. См. README.md в этой папке.
 */
export * from "./types";
export { NODE_DEFS, NODE_LIST, defaultParams, isAnimated } from "./nodes";
export { compile, hexToLinear, rgbToHex, hexToRgb, linearToSrgb, srgbToLinear } from "./compiler";
export { MaterialBaker, type BakedMaps, type MapExportProgress, type MapExportProgressCallback } from "./baker";
export { applyMaterial, createMaterial } from "./material";
export { varyDoc, makeRng, cloneDoc, jitterColor, lerpColor } from "./vary";
export { autoLayout, nodeHeight } from "./layout";
export { Mat, Ref } from "./builder";
export { getPresets, getPreset, getCategories } from "./presets";
export { normalizeDoc, normalizeDocWithReport, MAX_IMPORT_WARNINGS, type NormalizeReport } from "./normalize";
export * from "./graphOps";
