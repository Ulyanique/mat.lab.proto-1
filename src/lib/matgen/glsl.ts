/** Общая GLSL ES 3.00 библиотека для процедурных нод. Все функции тайлящиеся (периодические). */
export const GLSL_LIB = /* glsl */ `
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
float lum(vec3 c){ return dot(c, LUM); }

uint pcg(uint v){
  uint state = v * 747796405u + 2891336297u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}
uint hash2u(ivec2 p, uint s){ return pcg(uint(p.x) + pcg(uint(p.y) + pcg(s))); }
float rnd(ivec2 p, uint s){ return float(hash2u(p, s) >> 8u) * (1.0 / 16777216.0); }
vec2 rnd2(ivec2 p, uint s){
  uint h = hash2u(p, s);
  return vec2(float(h & 0xffffu), float(h >> 16u)) * (1.0 / 65536.0);
}
vec3 rnd3(ivec2 p, uint s){
  uint h = hash2u(p, s);
  uint g = pcg(h ^ 0x9e3779b9u);
  return vec3(float(h & 0xffffu) * (1.0 / 65536.0), float(h >> 16u) * (1.0 / 65536.0), float(g >> 8u) * (1.0 / 16777216.0));
}
int imod(int a, int b){ return a - b * int(floor(float(a) / float(b))); }
ivec2 imod2(ivec2 a, ivec2 b){ return ivec2(imod(a.x, b.x), imod(a.y, b.y)); }
ivec2 periodOf(float sx, float sy){ return ivec2(max(floor(vec2(sx, sy) + 0.5), vec2(1.0))); }

float gradDot(ivec2 c, vec2 d, ivec2 per, uint s){
  c = imod2(c, per);
  float a = rnd(c, s) * TAU;
  return dot(vec2(cos(a), sin(a)), d);
}
// Perlin gradient noise, период per, результат ~[-1,1]
float pnoise(vec2 p, ivec2 per, uint s){
  vec2 ip = floor(p);
  ivec2 i0 = ivec2(ip);
  vec2 f = p - ip;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = gradDot(i0, f, per, s);
  float b = gradDot(i0 + ivec2(1, 0), f - vec2(1.0, 0.0), per, s);
  float c = gradDot(i0 + ivec2(0, 1), f - vec2(0.0, 1.0), per, s);
  float d = gradDot(i0 + ivec2(1, 1), f - vec2(1.0, 1.0), per, s);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.4142;
}
uniform float uRes;
float fbm(vec2 uv, ivec2 per0, int oct, float lacF, float gain, int mode, uint s){
  int lac = max(int(lacF + 0.5), 2);
  ivec2 per = per0;
  vec2 p = uv * vec2(per0);
  float sum = 0.0, amp = 1.0, norm = 0.0;
  for (int i = 0; i < 12; i++){
    if (i >= oct) break;
    if (float(per.x) > uRes * 0.5 || float(per.y) > uRes * 0.5) break;
    float n = pnoise(p, per, s + uint(i) * 101u);
    if (mode == 1){ n = 1.0 - abs(n); n = n * n * 2.0 - 1.0; }
    else if (mode == 2){ n = abs(n) * 2.0 - 1.0; }
    sum += n * amp; norm += amp; amp *= gain;
    p *= float(lac); per *= lac;
  }
  return clamp(sum / max(norm, 1e-5) * 0.5 + 0.5, 0.0, 1.0);
}

float vdist(vec2 r, int metric){
  if (metric == 1) return abs(r.x) + abs(r.y);
  if (metric == 2) return max(abs(r.x), abs(r.y));
  return length(r);
}
void voronoi(vec2 uv, ivec2 per, float jit, int metric, uint s, out float f1, out float edge, out ivec2 cid, out vec2 dv){
  vec2 p = uv * vec2(per);
  vec2 ip = floor(p);
  vec2 f = p - ip;
  ivec2 i0 = ivec2(ip);
  float md = 8.0; vec2 mr = vec2(0.0); ivec2 mc = ivec2(0);
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++){
    ivec2 g = ivec2(i, j);
    vec2 o = rnd2(imod2(i0 + g, per), s);
    vec2 r = vec2(g) + mix(vec2(0.5), o, jit) - f;
    float d = vdist(r, metric);
    if (d < md){ md = d; mr = r; mc = g; }
  }
  float ed = 8.0;
  for (int j = -2; j <= 2; j++)
  for (int i = -2; i <= 2; i++){
    ivec2 g = mc + ivec2(i, j);
    vec2 o = rnd2(imod2(i0 + g, per), s);
    vec2 r = vec2(g) + mix(vec2(0.5), o, jit) - f;
    vec2 dd = r - mr;
    if (dot(dd, dd) > 1e-6) ed = min(ed, dot(0.5 * (mr + r), normalize(dd)));
  }
  f1 = md; edge = ed; cid = imod2(i0 + mc, per); dv = mr;
}

vec3 rgb2hsv(vec3 c){
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec3 hsv2rgb(vec3 c){
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

vec3 blendMode(vec3 a, vec3 b, int m){
  if (m == 1) return a * b;
  if (m == 2) return 1.0 - (1.0 - a) * (1.0 - b);
  if (m == 3) return mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a));
  if (m == 4) return a + b;
  if (m == 5) return a - b;
  if (m == 6) return abs(a - b);
  if (m == 7) return min(a, b);
  if (m == 8) return max(a, b);
  if (m == 9) return mix(2.0 * a * b + a * a * (1.0 - 2.0 * b), sqrt(max(a, 0.0)) * (2.0 * b - 1.0) + 2.0 * a * (1.0 - b), step(0.5, b));
  return b;
}

vec3 rampEval(vec4 s[8], float n, float t, int mode){
  int cnt = int(n + 0.5);
  if (cnt <= 1 || t <= s[0].w) return s[0].rgb;
  for (int i = 0; i < 7; i++){
    if (i + 1 >= cnt) break;
    if (t < s[i + 1].w){
      float k = (t - s[i].w) / max(s[i + 1].w - s[i].w, 1e-6);
      if (mode == 2) return s[i].rgb;
      if (mode == 1) k = k * k * (3.0 - 2.0 * k);
      return mix(s[i].rgb, s[i + 1].rgb, k);
    }
  }
  return s[cnt - 1].rgb;
}

float profile(float ph, int mode){
  float f = fract(ph);
  if (mode == 1) return f;
  if (mode == 2) return 1.0 - abs(2.0 * f - 1.0);
  if (mode == 3) return smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(TAU * ph));
  if (mode == 4) return pow(1.0 - abs(sin(PI * ph)), 3.0);
  return 0.5 + 0.5 * sin(TAU * ph);
}
`;
