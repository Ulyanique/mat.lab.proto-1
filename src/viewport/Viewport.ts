import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { MaterialBaker, applyMaterial, isAnimated, type MapExportProgressCallback, type MaterialDoc } from "@/lib/matgen";
import { normalizeSparkSettings, SparkParticles, SPARK_COUNT } from "./sparkParticles";
import { DEFAULT_BLOOM_STRENGTH, normalizeBloomStrength, SceneBloom } from "./sceneBloom";
import { DEFAULT_SMOKE_DENSITY, DEFAULT_SMOKE_SPEED, normalizeSmokeSettings, SmokeParticles } from "./smokeParticles";
import { DEFAULT_TONE_MAPPING, normalizeToneMapping, threeToneMapping, type ToneMapping } from "./toneMapping";
import { DEFAULT_VIEW_TILING, normalizeViewTiling, previewRepeat } from "./viewTiling";

export type Shape = "sphere" | "cube" | "cylinder" | "torus" | "knot" | "plane";
export type EnvName = "studio" | "softbox" | "daylight" | "sunset" | "overcast";
export type ViewMode = "final" | "color" | "normal" | "roughness" | "metalness" | "ao" | "height" | "emission" | "transmission" | "node";
export type Stage = "none" | "floor" | "checker";
export type Backdrop = "dark" | "gray" | "env";

export interface ViewSettings {
  shape: Shape;
  env: EnvName;
  resolution: number;
  autoRotate: boolean;
  /** Пауза для ноды time и эффектов сцены. */
  playing: boolean;
  /** Искры — эффект предпросмотра, не входят в JSON и карты материала. */
  sceneSparks: boolean;
  sparkCount: number;
  sparkSize: number;
  sparkSpeed: number;
  /** Постобработка итогового вида; не влияет на карты и JSON. */
  sceneBloom: boolean;
  bloomStrength: number;
  /** Частицы дыма — только в сцене предпросмотра. */
  sceneSmoke: boolean;
  smokeDensity: number;
  smokeSpeed: number;
  stage: Stage;
  backdrop: Backdrop;
  exposure: number;
  toneMapping: ToneMapping;
  /** Множитель повторения только для объекта в предпросмотре. */
  viewTiling: number;
  envIntensity: number;
  view: ViewMode;
}
const REDUCED_MOTION = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const DEFAULT_VIEW: ViewSettings = {
  shape: "sphere", env: "studio", resolution: 1024, autoRotate: false, stage: "checker", backdrop: "dark",
  exposure: 0.85, toneMapping: DEFAULT_TONE_MAPPING, viewTiling: DEFAULT_VIEW_TILING, envIntensity: 1, view: "final", playing: !REDUCED_MOTION, sceneSparks: false,
  sparkCount: SPARK_COUNT, sparkSize: 1, sparkSpeed: 1, sceneBloom: false, bloomStrength: DEFAULT_BLOOM_STRENGTH,
  sceneSmoke: false, smokeDensity: DEFAULT_SMOKE_DENSITY, smokeSpeed: DEFAULT_SMOKE_SPEED,
};

const DEBUG_VERT = /* glsl */ `
in vec3 position; in vec2 uv; out vec2 vUv;
uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DEBUG_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 oColor;
uniform sampler2D tMap; uniform float uMode; uniform float uRepeat;
vec3 enc(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec4 c = texture(tMap, vUv * uRepeat);
  int m = int(uMode + 0.5); vec3 v = c.rgb;
  if (m == 0) v = enc(clamp(c.rgb, 0.0, 1.0));
  else if (m == 2) v = vec3(c.r);
  else if (m == 3) v = vec3(c.g);
  else if (m == 4) v = vec3(c.b);
  oColor = vec4(clamp(v, 0.0, 1.0), 1.0);
}`;

const REPEAT: Record<Shape, [number, number]> = {
  sphere: [2, 1], cube: [1, 1], cylinder: [3, 1], torus: [3, 1], knot: [8, 1], plane: [1, 1],
};

function makeGeometry(shape: Shape): THREE.BufferGeometry {
  switch (shape) {
    case "sphere": return new THREE.SphereGeometry(1, 192, 128);
    case "cube": return new RoundedBoxGeometry(1.5, 1.5, 1.5, 8, 0.07);
    case "cylinder": return new THREE.CylinderGeometry(0.8, 0.8, 1.8, 160, 64);
    case "torus": return new THREE.TorusGeometry(0.85, 0.38, 128, 256);
    case "knot": return new THREE.TorusKnotGeometry(0.72, 0.27, 400, 64);
    case "plane": return new THREE.PlaneGeometry(2.4, 2.4, 160, 160);
  }
}

function gradientSky(top: string, horizon: string, ground: string) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(top) }, hor: { value: new THREE.Color(horizon) }, gnd: { value: new THREE.Color(ground) } },
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `varying vec3 vD; uniform vec3 top; uniform vec3 hor; uniform vec3 gnd;
      void main(){ float y = vD.y; vec3 c = mix(hor, top, pow(clamp(y, 0.0, 1.0), 0.55)); c = mix(c, gnd, smoothstep(0.0, -0.25, y)); gl_FragColor = vec4(c, 1.0); }`,
  });
}
function panel(scene: THREE.Scene, pos: [number, number, number], size: [number, number], intensity: number, color = "#ffffff") {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
  m.position.set(...pos);
  m.lookAt(0, 0, 0);
  scene.add(m);
}
function sun(scene: THREE.Scene, dir: THREE.Vector3, color: string, intensity: number, r = 2.2) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) }));
  m.position.copy(dir.clone().normalize().multiplyScalar(40));
  scene.add(m);
}

interface EnvDef {
  build: () => THREE.Scene;
  light: { dir: [number, number, number]; color: string; intensity: number };
}
const ENVS: Record<EnvName, EnvDef> = {
  studio: { build: () => new RoomEnvironment() as unknown as THREE.Scene, light: { dir: [-3, 5, 4], color: "#ffffff", intensity: 0.9 } },
  softbox: {
    build: () => {
      const s = new THREE.Scene();
      s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), gradientSky("#16161a", "#0b0b0d", "#050506")));
      panel(s, [-9, 8, 10], [9, 6], 14);
      panel(s, [11, 5, -6], [1.6, 12], 28, "#dfeaff");
      panel(s, [9, 0, 9], [5, 5], 3, "#ffe9d2");
      panel(s, [0, 14, 0], [10, 10], 4);
      return s;
    },
    light: { dir: [-3, 5, 4], color: "#ffffff", intensity: 1 },
  },
  daylight: {
    build: () => {
      const s = new THREE.Scene();
      s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), gradientSky("#3f7fd4", "#c4daf2", "#55544f")));
      sun(s, new THREE.Vector3(0.5, 0.7, 0.45), "#fff0d8", 90);
      return s;
    },
    light: { dir: [4, 7, 4.5], color: "#fff1dc", intensity: 1.8 },
  },
  sunset: {
    build: () => {
      const s = new THREE.Scene();
      s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), gradientSky("#232d5c", "#ff9a5c", "#2a1f22")));
      sun(s, new THREE.Vector3(0.8, 0.14, 0.5), "#ff8a3a", 80, 3);
      return s;
    },
    light: { dir: [8, 1.5, 5], color: "#ff9a55", intensity: 1.6 },
  },
  overcast: {
    build: () => {
      const s = new THREE.Scene();
      s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), gradientSky("#aab1b9", "#d0d4d7", "#6e6c68")));
      return s;
    },
    light: { dir: [2, 8, 3], color: "#ffffff", intensity: 0.35 },
  },
};

export interface BakeInfo {
  ms: number;
  error: string | null;
}

export class Viewport {
  renderer: THREE.WebGLRenderer;
  baker: MaterialBaker;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  controls: OrbitControls;
  settings: ViewSettings = { ...DEFAULT_VIEW };
  onBake?: (i: BakeInfo) => void;

  private container: HTMLElement;
  private mesh: THREE.Mesh;
  private sparkParticles: SparkParticles;
  private smokeParticles: SmokeParticles | null = null;
  private sceneBloom: SceneBloom | null = null;
  private material = new THREE.MeshPhysicalMaterial();
  private ground: THREE.Mesh;
  private groundMat: THREE.MeshStandardMaterial;
  private light = new THREE.DirectionalLight(0xffffff, 1);
  private pmrem: THREE.PMREMGenerator;
  private envCache = new Map<EnvName, THREE.Texture>();
  private debugPlane: THREE.Mesh;
  private debugMat: THREE.RawShaderMaterial;
  private doc: MaterialDoc | null = null;
  private dirty = true;
  private needsRender = true;
  private raf = 0;
  private ro: ResizeObserver;
  private checker: THREE.CanvasTexture;
  private previewTarget: { node: string; out: string; kind: "float" | "color" | "uv" } | null = null;
  private disposed = false;
  /** граф содержит ноду time (вычисляется в sync) */
  private animated = false;
  /** накопленные секунды анимации (замораживается на паузе) */
  private animTime = 0;
  /** Отдельные часы искр: смена скорости не скачком переставляет частицы. */
  private sparkTime = 0;
  /** Время дыма независимо от скорости искр и анимации материала. */
  private smokeTime = 0;
  private lastFrame = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.toneMapping = threeToneMapping(DEFAULT_TONE_MAPPING);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.style.cssText = "width:100%;height:100%;display:block;outline:none";
    container.appendChild(r.domElement);
    this.renderer = r;
    this.baker = new MaterialBaker(r);
    this.pmrem = new THREE.PMREMGenerator(r);

    this.camera.position.set(0, 0.5, 5.2);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 14;
    this.controls.addEventListener("change", () => (this.needsRender = true));

    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    const sc = this.light.shadow.camera;
    sc.left = sc.bottom = -4; sc.right = sc.top = 4; sc.near = 0.5; sc.far = 30;
    this.light.shadow.bias = -0.0004;
    this.light.shadow.normalBias = 0.03;
    this.light.shadow.radius = 5;
    this.scene.add(this.light);

    this.checker = this.makeChecker();
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0 });
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), this.groundMat);
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    this.mesh = new THREE.Mesh(makeGeometry("sphere"), this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.scene.add(this.mesh);
    this.sparkParticles = new SparkParticles();
    this.scene.add(this.sparkParticles.points);

    this.debugMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: DEBUG_VERT, fragmentShader: DEBUG_FRAG, side: THREE.DoubleSide,
      uniforms: { tMap: { value: null }, uMode: { value: 0 }, uRepeat: { value: 2 } },
    });
    this.debugPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.debugMat);
    this.debugPlane.visible = false;
    this.scene.add(this.debugPlane);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.applySettings(true);
    this.loop();
  }

  private makeChecker() {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const x = c.getContext("2d")!;
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        x.fillStyle = (i + j) % 2 ? "#4b4b50" : "#2a2a2d";
        x.fillRect(i * 64, j * 64, 64, 64);
      }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(20, 20);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return t;
  }

  private resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.sceneBloom?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.needsRender = true;
  }

  private getEnv(name: EnvName) {
    let t = this.envCache.get(name);
    if (!t) {
      const s = ENVS[name].build();
      t = this.pmrem.fromScene(s, name === "studio" ? 0.04 : 0).texture;
      this.envCache.set(name, t);
      // PMREM забрал содержимое сцены — освобождаем её геометрию/материалы сразу
      s.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat) mat.dispose();
      });
    }
    return t;
  }

  private shape: Shape | null = null;
  private applySettings(force = false) {
    const s = this.settings;
    if (force || this.shape !== s.shape) {
      this.mesh.geometry.dispose();
      this.mesh.geometry = makeGeometry(s.shape);
      this.mesh.geometry.computeBoundingBox();
      this.ground.position.y = this.mesh.geometry.boundingBox!.min.y - 0.002;
      this.shape = s.shape;
      this.dirty = true;
    }
    const env = this.getEnv(s.env);
    this.scene.environment = env;
    this.scene.environmentIntensity = s.envIntensity;
    const ld = ENVS[s.env].light;
    this.light.position.set(...ld.dir);
    this.light.color.set(ld.color);
    this.light.intensity = ld.intensity * Math.min(1.5, Math.max(0.2, s.envIntensity));
    this.renderer.toneMapping = threeToneMapping(s.toneMapping);
    this.renderer.toneMappingExposure = s.exposure;
    this.baker.setResolution(s.resolution);
    const bgCol = s.backdrop === "gray" ? 0x3a3a3d : 0x0e0e10;
    if (s.backdrop === "env") {
      this.scene.background = env;
      this.scene.backgroundBlurriness = 0.35;
      this.scene.fog = null;
    } else {
      this.scene.background = new THREE.Color(bgCol);
      this.scene.backgroundBlurriness = 0;
      this.scene.fog = new THREE.Fog(bgCol, 12, 38);
    }
    const dbg = s.view !== "final";
    this.ground.visible = !dbg && s.stage !== "none";
    this.groundMat.map = s.stage === "checker" ? this.checker : null;
    this.groundMat.color.set(s.stage === "checker" ? 0xffffff : s.backdrop === "gray" ? 0x4a4a4e : 0x1e1e21);
    this.groundMat.needsUpdate = true;
    this.mesh.visible = !dbg;
    this.sparkParticles.configure(s.sparkCount, s.sparkSize);
    this.sparkParticles.points.visible = !dbg && s.sceneSparks;
    if (this.sparkParticles.points.visible) this.sparkParticles.update(this.sparkTime);
    // На картах дым скрыт. При включении в итоговом виде создаём его лениво.
    if (s.sceneSmoke && !dbg && !this.smokeParticles) {
      this.smokeParticles = new SmokeParticles();
      this.scene.add(this.smokeParticles.points);
    }
    if (this.smokeParticles) {
      this.smokeParticles.points.visible = !dbg && s.sceneSmoke && s.smokeDensity > 0;
      if (this.smokeParticles.points.visible) this.smokeParticles.update(this.smokeTime, s.smokeDensity);
    }
    this.debugPlane.visible = dbg;
    this.controls.autoRotate = s.autoRotate;
    this.controls.autoRotateSpeed = 1.2;
    if (dbg) this.updateDebug();
    this.needsRender = true;
  }

  set(partial: Partial<ViewSettings>) {
    const prevRes = this.settings.resolution;
    const prevViewTiling = this.settings.viewTiling;
    const next = { ...this.settings, ...partial };
    this.settings = {
      ...next, ...normalizeSparkSettings(next), ...normalizeSmokeSettings(next),
      sceneBloom: next.sceneBloom === true, bloomStrength: normalizeBloomStrength(next.bloomStrength), sceneSmoke: next.sceneSmoke === true,
      toneMapping: normalizeToneMapping(next.toneMapping), viewTiling: normalizeViewTiling(next.viewTiling),
    };
    if (!this.settings.sceneSmoke && this.smokeParticles) {
      this.smokeParticles.dispose();
      this.smokeParticles = null;
    }
    if (!this.settings.sceneBloom && this.sceneBloom) {
      this.sceneBloom.dispose();
      this.sceneBloom = null;
    }
    if (partial.resolution && partial.resolution !== prevRes) this.dirty = true;
    this.applySettings();
    // Изменение множителя не требует нового GPU-бейка; обновляем только transform текстур.
    if (this.settings.viewTiling !== prevViewTiling && this.doc && this.baker.maps) {
      applyMaterial(this.material, this.doc, this.baker.maps, previewRepeat(REPEAT[this.settings.shape], this.settings.viewTiling));
    }
  }

  setDoc(doc: MaterialDoc) {
    this.doc = doc;
    this.dirty = true;
  }

  /** выбрать ноду для режима «node» */
  setPreviewNode(node: string | null, out = "", kind: "float" | "color" | "uv" = "float") {
    this.previewTarget = node ? { node, out, kind } : null;
    if (this.settings.view === "node") this.dirty = true;
  }

  private updateDebug() {
    const m = this.baker.maps;
    const v = this.settings.view;
    if (!m || !this.doc) return;
    let tex: THREE.Texture | null = null;
    let mode = 0;
    switch (v) {
      case "color": tex = m.color; mode = 0; break;
      case "normal": tex = m.normal; mode = 1; break;
      case "roughness": tex = m.orm; mode = 3; break;
      case "metalness": tex = m.orm; mode = 4; break;
      case "ao": tex = m.orm; mode = 2; break;
      case "height": tex = m.height; mode = 2; break;
      case "emission": tex = m.emissive; mode = 0; break;
      case "transmission": tex = m.transmission; mode = 2; break;
      case "node":
        if (this.previewTarget) {
          tex = this.baker.previewNode(this.doc, this.previewTarget.node, this.previewTarget.out, this.animTime);
          mode = this.previewTarget.kind === "color" ? 0 : 1;
        }
        break;
    }
    this.debugMat.uniforms.tMap.value = tex;
    this.debugMat.uniforms.uMode.value = mode;
    this.debugPlane.visible = !!tex;
  }

  private sync() {
    if (!this.doc) return;
    const t0 = performance.now();
    this.baker.error = null;
    this.animated = isAnimated(this.doc);
    const maps = this.baker.bake(this.doc, this.animated ? this.animTime : 0);
    if (maps) {
      const rep = previewRepeat(REPEAT[this.settings.shape], this.settings.viewTiling);
      applyMaterial(this.material, this.doc, maps, rep);
      this.mesh.castShadow = this.doc.phys.transmission <= 0;
    }
    if (this.settings.view !== "final") this.updateDebug();
    // ошибки шейдера появляются при первом рендере — проверим после него
    const ms = performance.now() - t0;
    this.onBake?.({ ms, error: this.baker.error });
    this.needsRender = true;
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const moving = this.controls.update();
    if (this.dirty) {
      this.dirty = false;
      this.sync();
    }
    // анимация: перебейк на кадр (2 прохода), текстуры обновляются на месте —
    // PBR-освещение/тени сохраняются. Экспорт карт всегда печётся при t=0 (bake по умолчанию).
    const now = performance.now();
    if (!this.lastFrame) this.lastFrame = now;
    const sparkMoving = this.sparkParticles.points.visible && this.settings.sparkCount > 0 && this.settings.sparkSpeed > 0;
    const smokeMoving = !!this.smokeParticles?.points.visible && this.settings.smokeSpeed > 0;
    if (this.settings.playing && (this.animated || sparkMoving || smokeMoving)) {
      const delta = (now - this.lastFrame) / 1000;
      if (this.animated && this.doc) {
        this.animTime += delta;
        this.baker.bake(this.doc, this.animTime);
        // Обновляем только зависимое от времени превью; статичная ветка не требует прохода.
        if (this.settings.view === "node" && this.previewTarget) this.baker.advancePreview(this.animTime);
      }
      if (sparkMoving) {
        this.sparkTime += delta * this.settings.sparkSpeed;
        this.sparkParticles.update(this.sparkTime);
      }
      if (smokeMoving) {
        this.smokeTime += delta * this.settings.smokeSpeed;
        this.smokeParticles?.update(this.smokeTime, this.settings.smokeDensity);
      }
      this.needsRender = true;
    }
    this.lastFrame = now;
    if (this.settings.view !== "final") this.debugPlane.quaternion.copy(this.camera.quaternion);
    if (this.needsRender || moving || this.settings.autoRotate) {
      this.needsRender = false;
      this.renderScene();
    }
  };

  private renderScene() {
    // Карты/превью нод никогда не проходят через ореол. Дорогие GPU-буферы
    // создаются только при первом включении итогового вида.
    if (this.settings.sceneBloom && this.settings.bloomStrength > 0 && this.settings.view === "final") {
      this.sceneBloom ??= new SceneBloom(this.renderer, this.scene, this.camera);
      this.sceneBloom.setStrength(this.settings.bloomStrength);
      this.sceneBloom.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** Рендер текущего вида в PNG — тот же путь, что и на экране. */
  screenshot(): Promise<Blob> {
    this.renderScene();
    return new Promise((res) => this.renderer.domElement.toBlob((b) => res(b!), "image/png"));
  }

  async exportMaps(size: number, doc?: MaterialDoc, onProgress?: MapExportProgressCallback) {
    const snapshot = doc ?? this.doc;
    if (!snapshot) return [];
    return this.baker.exportMaps(snapshot, size, onProgress);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    for (const t of this.envCache.values()) t.dispose();
    this.envCache.clear();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.sparkParticles.dispose();
    this.smokeParticles?.dispose();
    this.smokeParticles = null;
    this.sceneBloom?.dispose();
    this.sceneBloom = null;
    this.ground.geometry.dispose();
    this.groundMat.dispose();
    this.checker.dispose();
    this.debugPlane.geometry.dispose();
    this.debugMat.dispose();
    this.light.dispose();
    this.baker.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
