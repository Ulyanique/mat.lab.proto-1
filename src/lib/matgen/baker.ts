import * as THREE from "three";
import { compile, readUniform, type UniformSpec } from "./compiler";
import type { MaterialDoc } from "./types";

const VERT = /* glsl */ `
in vec3 position; in vec2 uv; out vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const POST_FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv;
layout(location = 0) out vec4 oNormal;
layout(location = 1) out vec4 oHeight;
layout(location = 2) out vec4 oORM;
uniform sampler2D tHeight;
uniform sampler2D tORM;
uniform float uRes, uRelief, uAutoAO;
int imod(int a, int b){ return a - b * int(floor(float(a) / float(b))); }
float H(ivec2 p, int n){ return texelFetch(tHeight, ivec2(imod(p.x, n), imod(p.y, n)), 0).r; }
void main(){
  int n = int(uRes + 0.5);
  ivec2 p = ivec2(gl_FragCoord.xy);
  float tl = H(p + ivec2(-1, 1), n), t = H(p + ivec2(0, 1), n), tr = H(p + ivec2(1, 1), n);
  float l = H(p + ivec2(-1, 0), n), r = H(p + ivec2(1, 0), n);
  float bl = H(p + ivec2(-1, -1), n), b = H(p + ivec2(0, -1), n), br = H(p + ivec2(1, -1), n);
  float k = uRes * uRelief / 8.0;
  float sx = ((tr + 2.0 * r + br) - (tl + 2.0 * l + bl)) * k;
  float sy = ((tl + 2.0 * t + tr) - (bl + 2.0 * b + br)) * k;
  vec3 nrm = normalize(vec3(-sx, -sy, 1.0));
  float h = H(p, n);
  float occ = 0.0;
  for (int q = 0; q < 3; q++){
    float ru = q == 0 ? 0.004 : (q == 1 ? 0.012 : 0.035);
    float rp = max(ru * uRes, 1.0);
    float acc = 0.0;
    for (int d = 0; d < 8; d++){
      float a = float(d) * 0.785398;
      acc += H(p + ivec2(floor(vec2(cos(a), sin(a)) * rp + 0.5)), n);
    }
    occ += max(acc / 8.0 - h, 0.0) * uRelief / ru;
  }
  float ao = 1.0 - clamp(occ / 3.0 * uAutoAO * 1.5, 0.0, 0.95);
  vec4 o = texelFetch(tORM, p, 0);
  oNormal = vec4(nrm * 0.5 + 0.5, 1.0);
  oHeight = vec4(vec3(clamp(h, 0.0, 1.0)), 1.0);
  oORM = vec4(o.r * ao, o.g, o.b, 1.0);
}`;

const BLIT_FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv; out vec4 oColor;
uniform sampler2D tSrc; uniform float uMode;
vec3 enc(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec4 c = texelFetch(tSrc, ivec2(gl_FragCoord.xy), 0);
  int m = int(uMode + 0.5); vec3 v = c.rgb;
  if (m == 0) v = enc(clamp(c.rgb, 0.0, 1.0));
  else if (m == 2) v = vec3(c.r);
  else if (m == 3) v = vec3(c.g);
  else if (m == 4) v = vec3(c.b);
  oColor = vec4(clamp(v, 0.0, 1.0), 1.0);
}`;

export interface BakedMaps {
  color: THREE.Texture;
  /** R = AO, G = roughness, B = metalness (glTF ORM) */
  orm: THREE.Texture;
  /** R = transmission, G = thickness */
  transmission: THREE.Texture;
  emissive: THREE.Texture;
  /** OpenGL-нормали (Y+) */
  normal: THREE.Texture;
  height: THREE.Texture;
}

/** Счётчик готовых PNG, не оценка прошедшего времени. */
export interface MapExportProgress {
  completed: number;
  total: number;
  name: string;
}

export type MapExportProgressCallback = (progress: MapExportProgress) => void;

type Uniforms = Record<string, THREE.IUniform>;

function makeUniforms(specs: UniformSpec[]): Uniforms {
  const u: Uniforms = { uRes: { value: 1024 } };
  for (const s of specs) {
    if (s.kind === "float") u[s.name] = { value: 0 };
    else if (s.kind === "vec3") u[s.name] = { value: new THREE.Vector3() };
    else {
      u[s.name] = { value: Array.from({ length: 8 }, () => new THREE.Vector4()) };
      u[s.name + "_n"] = { value: 1 };
    }
  }
  return u;
}

function applyUniforms(u: Uniforms, specs: UniformSpec[], doc: MaterialDoc, res: number) {
  u.uRes.value = res;
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const s of specs) {
    const v = readUniform(s, nodes.get(s.nodeId));
    const t = u[s.name];
    if (s.kind === "float") t.value = v as number;
    else if (s.kind === "vec3") {
      const a = v as [number, number, number];
      (t.value as THREE.Vector3).set(a[0], a[1], a[2]);
    } else {
      const r = v as { data: number[]; n: number };
      const arr = t.value as THREE.Vector4[];
      for (let i = 0; i < 8; i++) arr[i].set(r.data[i * 4], r.data[i * 4 + 1], r.data[i * 4 + 2], r.data[i * 4 + 3]);
      u[s.name + "_n"].value = r.n;
    }
  }
}

export class MaterialBaker {
  renderer: THREE.WebGLRenderer;
  resolution = 1024;
  maps: BakedMaps | null = null;
  error: string | null = null;
  revision = 0;
  /** Есть ли time в последней успешно скомпилированной ветке превью ноды. */
  previewAnimated = false;

  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private rtA: THREE.WebGLRenderTarget | null = null;
  private rtB: THREE.WebGLRenderTarget | null = null;
  private bakeMat: THREE.RawShaderMaterial | null = null;
  private bakeFrag = "";
  private specs: UniformSpec[] = [];
  private postMat: THREE.RawShaderMaterial;
  private blitMat: THREE.RawShaderMaterial;
  private prevMat: THREE.RawShaderMaterial | null = null;
  private prevFrag = "";
  private prevSpecs: UniformSpec[] = [];
  private prevRT: THREE.WebGLRenderTarget | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.postMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: POST_FRAG,
      uniforms: { tHeight: { value: null }, tORM: { value: null }, uRes: { value: 1024 }, uRelief: { value: 0.05 }, uAutoAO: { value: 0.5 } },
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    this.blitMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: BLIT_FRAG,
      uniforms: { tSrc: { value: null }, uMode: { value: 0 } },
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
  }

  private readonly onShaderError: NonNullable<THREE.WebGLRenderer["debug"]["onShaderError"]> = (gl, _program, _vs, fs) => {
    this.error = (gl.getShaderInfoLog(fs) || "shader compile error").split("\n").slice(0, 6).join("\n");
  };

  setResolution(n: number) {
    this.resolution = n;
  }

  private makeRT(res: number, count: number, mips: boolean[]) {
    const rt = new THREE.WebGLRenderTarget(res, res, {
      count, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true,
    });
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    rt.textures.forEach((t, i) => {
      t.anisotropy = aniso;
      if (!mips[i]) {
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
      }
    });
    return rt;
  }

  private ensureTargets(res: number) {
    if (this.rtA && this.rtA.width === res) return;
    this.rtA?.dispose();
    this.rtB?.dispose();
    const a = this.makeRT(res, 5, [true, false, true, true, false]);
    const h = a.textures[4];
    h.type = THREE.FloatType;
    h.format = THREE.RedFormat;
    h.internalFormat = "R32F";
    h.minFilter = THREE.NearestFilter;
    h.magFilter = THREE.NearestFilter;
    this.rtA = a;
    this.rtB = this.makeRT(res, 3, [true, true, true]);
    this.maps = {
      color: a.textures[0],
      transmission: a.textures[2],
      emissive: a.textures[3],
      normal: this.rtB.textures[0],
      height: this.rtB.textures[1],
      orm: this.rtB.textures[2],
    };
    this.revision++;
  }

  private draw(mat: THREE.Material, rt: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.scene, this.cam);
  }

  /** Запечь материал в карты. time — момент анимации (только для графов с нодой time, иначе игнорируется). */
  bake(doc: MaterialDoc, time = 0): BakedMaps | null {
    const r = this.renderer;
    const prevRT = r.getRenderTarget();
    const prevAuto = r.autoClear;
    const prevShadow = r.shadowMap.autoUpdate;
    const prevShaderError = r.debug.onShaderError;
    r.debug.onShaderError = this.onShaderError;
    r.autoClear = true;
    r.shadowMap.autoUpdate = false;
    try {
      const res = this.resolution;
      this.ensureTargets(res);
      const cr = compile(doc);
      if (cr.error) {
        this.error = cr.error;
        return this.maps;
      }
      if (!this.bakeMat || cr.fragment !== this.bakeFrag) {
        this.bakeMat?.dispose();
        this.specs = cr.specs;
        this.bakeFrag = cr.fragment;
        this.error = null;
        this.bakeMat = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: cr.fragment, uniforms: makeUniforms(cr.specs),
          depthTest: false, depthWrite: false, blending: THREE.NoBlending,
        });
        if (cr.animated) this.bakeMat.uniforms.uTime = { value: 0 };
      }
      applyUniforms(this.bakeMat.uniforms, this.specs, doc, res);
      if (cr.animated) this.bakeMat.uniforms.uTime.value = time;
      this.draw(this.bakeMat, this.rtA);
      const pu = this.postMat.uniforms;
      pu.tHeight.value = this.rtA!.textures[4];
      pu.tORM.value = this.rtA!.textures[1];
      pu.uRes.value = res;
      pu.uRelief.value = doc.phys.relief;
      pu.uAutoAO.value = doc.phys.autoAO;
      this.draw(this.postMat, this.rtB);
    } finally {
      r.setRenderTarget(prevRT);
      r.autoClear = prevAuto;
      r.shadowMap.autoUpdate = prevShadow;
      r.debug.onShaderError = prevShaderError;
    }
    return this.maps;
  }

  /** Превью ноды (512²), time совпадает с моментом бейка материала. */
  previewNode(doc: MaterialDoc, nodeId: string, out: string, time = 0): THREE.Texture | null {
    const cr = compile(doc, { preview: { node: nodeId, out } });
    this.previewAnimated = !cr.error && !!cr.fragment && cr.animated;
    if (cr.error || !cr.fragment) return null;
    const r = this.renderer;
    const prevRT = r.getRenderTarget();
    const prevShaderError = r.debug.onShaderError;
    r.debug.onShaderError = this.onShaderError;
    try {
      const size = 512;
      if (!this.prevRT) {
        this.prevRT = new THREE.WebGLRenderTarget(size, size, {
          type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
          minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
        });
      }
      if (!this.prevMat || cr.fragment !== this.prevFrag) {
        this.prevMat?.dispose();
        this.prevFrag = cr.fragment;
        this.prevSpecs = cr.specs;
        this.prevMat = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: cr.fragment, uniforms: makeUniforms(cr.specs),
          depthTest: false, depthWrite: false, blending: THREE.NoBlending,
        });
        if (cr.animated) this.prevMat.uniforms.uTime = { value: 0 };
      }
      applyUniforms(this.prevMat.uniforms, this.prevSpecs, doc, size);
      if (cr.animated) this.prevMat.uniforms.uTime.value = time;
      this.draw(this.prevMat, this.prevRT);
    } finally {
      r.setRenderTarget(prevRT);
      r.debug.onShaderError = prevShaderError;
    }
    return this.prevRT.texture;
  }

  /** Перерисовать уже подготовленную анимированную ветку, без повторной компиляции графа. */
  advancePreview(time: number): void {
    if (!this.previewAnimated || !this.prevMat || !this.prevRT) return;
    const r = this.renderer;
    const prevRT = r.getRenderTarget();
    const prevShaderError = r.debug.onShaderError;
    r.debug.onShaderError = this.onShaderError;
    try {
      this.prevMat.uniforms.uTime.value = time;
      this.draw(this.prevMat, this.prevRT);
    } finally {
      r.setRenderTarget(prevRT);
      r.debug.onShaderError = prevShaderError;
    }
  }

  /** Изолированный снимок карт при t=0: не изменяет живые RT или разрешение предпросмотра. */
  async exportMaps(doc: MaterialDoc, size: number, onProgress?: MapExportProgressCallback): Promise<{ name: string; blob: Blob }[]> {
    const snapshot = new MaterialBaker(this.renderer);
    try {
      snapshot.setResolution(size);
      const maps = snapshot.bake(doc, 0);
      if (snapshot.error || !maps) throw new Error(snapshot.error ?? "Не удалось запечь карты");
      return await snapshot.readMaps(maps, size, onProgress);
    } finally {
      snapshot.dispose();
    }
  }

  private async readMaps(m: BakedMaps, size: number, onProgress?: MapExportProgressCallback): Promise<{ name: string; blob: Blob }[]> {
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false });
    const jobs: [string, THREE.Texture, number][] = [
      ["basecolor", m.color, 0], ["normal", m.normal, 1], ["roughness", m.orm, 3], ["metallic", m.orm, 4],
      ["ao", m.orm, 2], ["height", m.height, 2], ["emission", m.emissive, 0], ["transmission", m.transmission, 2], ["orm", m.orm, 1],
    ];
    try {
      const files: { name: string; blob: Blob }[] = [];
      const buf = new Uint8Array(size * size * 4);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Не удалось создать canvas для экспорта");
      for (const [name, tex, mode] of jobs) {
        this.blitMat.uniforms.tSrc.value = tex;
        this.blitMat.uniforms.uMode.value = mode;
        // После запуска readback немедленно вернуть target — пока ждём GPU и PNG,
        // другие кадры и экспорты могут использовать тот же renderer.
        const prevRT = r.getRenderTarget();
        let readback: Promise<unknown> | undefined;
        try {
          this.draw(this.blitMat, rt);
          if (r.readRenderTargetPixelsAsync) readback = r.readRenderTargetPixelsAsync(rt, 0, 0, size, size, buf);
          else r.readRenderTargetPixels(rt, 0, 0, size, size, buf);
        } finally {
          r.setRenderTarget(prevRT);
        }
        if (readback) await readback;
        const img = ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) {
          img.data.set(buf.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
        }
        ctx.putImageData(img, 0, 0);
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
          (b) => b ? resolve(b) : reject(new Error(`Не удалось закодировать ${name}.png`)), "image/png",
        ));
        files.push({ name: `${name}.png`, blob });
        onProgress?.({ completed: files.length, total: jobs.length, name: `${name}.png` });
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      return files;
    } finally {
      rt.dispose();
    }
  }

  dispose() {
    this.rtA?.dispose();
    this.rtB?.dispose();
    this.prevRT?.dispose();
    this.bakeMat?.dispose();
    this.prevMat?.dispose();
    this.postMat.dispose();
    this.blitMat.dispose();
    this.quad.geometry.dispose();
  }
}
