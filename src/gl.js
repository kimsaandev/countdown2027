// ─────────────────────────────────────────────────────────────────────────────
// gl.js: the same picture in WebGL 2, for machines without WebGPU and as a
// safety net if the WebGPU device is lost mid-show. There is no compute here, so
//   fireworks are stateless: every star and trail spark is a closed-form function
//     of (burst, index, age), evaluated in the vertex shader;
//   dust runs through transform feedback;
//   the wave equation runs as a fragment pass.
// ─────────────────────────────────────────────────────────────────────────────
const GL_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
const GL_FRAME = GL_HEAD + /* glsl */`
layout(std140) uniform Frame { mat4 vp; vec4 eye, right, up, fwd, res, a, b, c, d, e; vec4 lp[4]; vec4 lc[4]; vec4 pal[10]; } F;
const float TAU = 6.28318530718;
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
vec3 rnd3(uint i) { uint a = pcg(i), b = pcg(a), c = pcg(b); return vec3(float(a), float(b), float(c)) / 4294967296.0; }
vec3 dir3(vec3 r) { float z = r.x * 2.0 - 1.0, a = r.y * TAU, q = sqrt(max(0.0, 1.0 - z * z)); return vec3(cos(a) * q, z, sin(a) * q); }
vec3 flow(vec3 p, float t) { vec3 q = p + vec3(t * 0.11, t * 0.17, -t * 0.09); return vec3(sin(q.z) + cos(q.y * 1.07), sin(q.x * 0.97) + cos(q.z * 1.13), sin(q.y) + cos(q.x * 1.03)); }
vec3 film(float x) { return 0.5 + 0.5 * cos(TAU * (x * vec3(1.0, 1.23, 1.52) + vec3(0.0, 0.09, 0.26))); }
`;

// ── Numeral strands
const GL_STRAND_V = GL_FRAME + /* glsl */`
layout(location = 0) in vec4 A; layout(location = 1) in vec4 B; layout(location = 2) in vec4 C; layout(location = 3) in vec4 D;
uniform sampler2D uPaths;
out vec3 vS, vT, vW, vN; flat out vec4 fA, fB, fC, fD;
vec4 px(int i) { return texelFetch(uPaths, ivec2(i & 1023, i >> 10), 0); }
void at(int b, int n, float t, out vec4 p, out vec4 m) { float ft = clamp(t, 0.0, 1.0) * float(n - 1); int i = min(int(ft), n - 2); float k = ft - float(i); int o = (b + i) * 2; p = mix(px(o), px(o + 2), k); m = mix(px(o + 1), px(o + 3), k); }
void main() {
  int n = int(D.x), b = int(A.x); float sg = float(gl_VertexID & 1) * 2.0 - 1.0, dt = 1.0 / float(n - 1), t = clamp(float(gl_VertexID >> 1) * dt, C.x, max(C.x, C.y));
  vec4 cp, cn, lp, ln, rp, rn; at(b, n, t, cp, cn); at(b, n, t - dt, lp, ln); at(b, n, t + dt, rp, rn);
  bool band = D.y > 0.5 && D.y < 1.5; vec3 P = cp.xyz + cn.xyz * A.y, T0 = (rp.xyz + rn.xyz * A.y) - (lp.xyz + ln.xyz * A.y), T = T0 / max(length(T0), 1e-6), V = normalize(F.eye.xyz - P);
  float rad = A.z * cn.w; vec3 q;
  if (band) q = P + cn.xyz * rad * sg; else { vec3 S = cross(T, V); q = P + S / max(length(S), 1e-4) * rad * sg + V * (A.z + 0.001); }
  gl_Position = F.vp * vec4(q, 1.0); vS = vec3(sg, cp.w, t); vT = T; vW = q; vN = cn.xyz; fA = A; fB = B; fC = C; fD = D;
}`;
const GL_STRAND_F = GL_FRAME + /* glsl */`
in vec3 vS, vT, vW, vN; flat in vec4 fA, fB, fC, fD; out vec4 o;
vec3 nz(vec3 v, vec3 d) { float l = length(v); return l > 1e-4 ? v / l : d; }
float softbox(vec3 R, vec3 L, float e) { return pow(max(dot(R, normalize(L)), 0.0), e); }
void main() {
  float time = F.fwd.w, fx = fwidth(vS.x), x = clamp(vS.x, -1.0, 1.0); vec3 V = normalize(F.eye.xyz - vW), T = nz(vT, vec3(1.0, 0.0, 0.0));
  float k1 = time * 0.37; vec3 L1 = vec3(sin(k1) * 1.5, 0.75 + 0.35 * sin(k1 * 0.73), 0.95), L2 = vec3(-cos(k1 * 0.61) * 1.7, 0.25, 0.8);
  float piece = max(fA.z * 8.5, 0.006), q = vS.y / piece + fA.w * 17.31, fq = fract(q), aq = fwidth(q);
  vec3 r = rnd3(uint(int(floor(q))) * 131u + uint(fA.w * 977.0)); float alpha = fC.w;
#ifdef EDGE_AA
  alpha *= 1.0 - smoothstep(1.0 - min(fx * 1.5, 1.0), 1.0, abs(x));
#endif
  if (fD.y > 0.5 && fD.y < 1.5) { vec3 N = nz(cross(T, vN), V); if (dot(N, V) < 0.0) N = -N; vec3 R = reflect(-V, N); float g = softbox(R, L1, 26.0) * 0.05 + softbox(R, L2, 18.0) * 0.022; o = vec4(vec3(0.75, 0.86, 1.0) * g * alpha, alpha); return; }
  vec3 S = nz(cross(T, V), vec3(0.0, 1.0, 0.0)), Z = cross(S, T), N = nz(S * x + Z * sqrt(max(0.0, 1.0 - x * x)), V), Nt = normalize(N + T * (r.x - 0.5) * 0.62 + S * (r.y - 0.5) * 0.42), R = reflect(-V, Nt); float ct = abs(dot(Nt, V));
  vec3 ir = film((0.50 + r.z * 1.35) * (0.35 + ct) + r.x * 0.45 + vS.y * 0.6 + time * 0.012); float env = 0.30 + 0.70 * smoothstep(-0.7, 0.95, R.y * 0.55 + R.z * 0.6);
  float sp = softbox(R, L1, 70.0) * 5.0 + softbox(R, L2, 34.0) * 1.7 + softbox(R, vec3(0.0, 1.0, 0.35), 24.0) * 0.55; vec3 pearl = mix(vec3(0.90, 0.95, 1.0), ir, 0.56) * (0.42 + 0.78 * r.y);
  float sweep = (fract(time * 0.115) * 7.6 - 3.8) - vW.x - vW.y * 0.45, gleam = exp(-sweep * sweep * 9.0) * (0.35 + 3.4 * step(0.58, r.z));
  vec3 col = pearl * (env * 0.86 + 0.14 + gleam) + sp * mix(vec3(1.0, 0.98, 0.94), ir, 0.5), c = fB.rgb, silk = c * (0.26 + 1.02 * env) + (c * 0.8 + 0.2) * sp * 0.15 + c * gleam * 0.4; col = mix(col, silk, fB.w);
  if (fD.w > -0.5) { float w = (vS.z - fD.w) * 15.0; col += mix(vec3(0.9, 0.95, 1.0), c * 1.6, fB.w) * exp(-w * w) * fC.z * 2.0; }
  col *= 1.0 + fC.z * 0.18;
  for (int j = 0; j < 4; j++) { vec3 d = F.lp[j].xyz - vW, l = normalize(d); float df = max(dot(Nt, l) * 0.6 + 0.4, 0.0) + pow(max(dot(R, l), 0.0), 20.0) * 2.0; col += F.lc[j].rgb * df * mix(pearl, c, fB.w) / (1.0 + dot(d, d) * 0.16); }
  col += mix(vec3(1.0, 0.93, 0.84), c, fB.w) * F.a.z * 0.5;
  float cut = smoothstep(0.0, aq * 1.4 + 0.035, fq) * smoothstep(0.0, aq * 1.4 + 0.035, 1.0 - fq);
  col *= mix(mix(0.25, 1.0, cut), 1.0, max(fB.w * 0.7, clamp(aq * 2.0 - 0.4, 0.0, 1.0))); col *= 1.0 - mix(0.45, 0.62, fB.w) * pow(abs(x), 4.0); col = clamp(col, vec3(0.0), vec3(48.0));
  o = vec4(col * alpha, fD.y > 1.5 ? 0.0 : alpha);
}`;

// ── Fireworks, stateless. uMode 0: stars, 1: their trails, 2: free sparks
const GL_FIRE_V = GL_FRAME + /* glsl */`
uniform vec4 E[8]; uniform float uAge; uniform int uK, uMode, uRow; uniform float uRate; uniform sampler2D uSnap;
out vec2 vL; flat out float vLen; flat out vec3 vC;
void none() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vL = vec2(0.0); vLen = 0.0; vC = vec3(0.0); }
void capsule(vec3 p, vec3 v, float size, vec3 col, float minr) {
  vec4 a = F.vp * vec4(p, 1.0), b = F.vp * vec4(p - v * F.res.w, 1.0); if (a.w < 0.12 || b.w < 0.12) { none(); return; }
  vec2 hr = F.res.xy * 0.5, pa = a.xy / a.w * hr, pb = b.xy / b.w * hr, dv = pa - pb; float len = min(length(dv), F.res.y * 0.12); vec2 d = len > 0.01 ? normalize(dv) : vec2(1.0, 0.0), n = vec2(-d.y, d.x);
  float rp = min(size * F.eye.w / a.w * hr.y, F.res.y * 0.0062), r = max(rp, minr), e = min(1.0, rp * rp / (r * r)) * r / (r + len * 0.42) * smoothstep(0.35, 1.7, a.w), R = r * 2.1;
  float x = (gl_VertexID & 1) == 1 ? R : -len - R, y = (gl_VertexID & 2) == 2 ? R : -R;
  gl_Position = vec4((pa + d * x + n * y) / hr, clamp(a.z / a.w, 0.0, 1.0), 1.0); vL = vec2(x, y) / r; vLen = len / r; vC = col * e;
}
void motion(vec3 p0, vec3 v0, float k, float g, float t, out vec3 p, out vec3 v) { // drag k, gravity g
  if (k < 0.001) { v = v0; v.y -= g * t; p = p0 + v0 * t; p.y -= 0.5 * g * t * t; return; }
  float e = exp(-k * t), q = (1.0 - e) / k; v = v0 * e; v.y -= g / k * (1.0 - e); p = p0 + v0 * q; p.y -= g / k * (t - q);
}
void main() {
  int ii = uMode == 1 ? gl_InstanceID / uK : gl_InstanceID, j = uMode == 1 ? gl_InstanceID % uK : 0; uint i = uint(ii), seed = uint(E[7].x), flags = uint(E[7].z), shape = uint(E[2].w);
  float fi = float(ii), n = E[0].w, layers = max(E[7].y, 1.0), jit = E[3].y, sp = E[3].x; vec3 r = rnd3(i * 7919u + seed), r2 = rnd3(i * 104729u + seed + 17u);
  vec3 p = E[0].xyz, d = vec3(0.0); vec4 ca = E[5], cb = E[6]; float life = E[3].z * (1.0 - E[3].w * r.z);
  if (uMode == 0 && uAge >= life) { none(); return; }
  float z = 1.0 - 2.0 * (fi + 0.5) / n, a = fi * 2.39996323 + mod(E[7].x, 628.0), q = sqrt(max(0.0, 1.0 - z * z));
  if (shape == 0u) { d = vec3(cos(a) * q, z, sin(a) * q); sp *= 1.0 - jit * r.x; }
  else if (shape == 1u) { vec3 w = normalize(E[2].xyz), u = normalize(cross(w, vec3(0.31, 0.17, 0.93))), v = cross(w, u); float b = TAU * (fi + 0.5) / n; d = u * cos(b) + v * sin(b); sp *= 1.0 - jit * r.x; }
  else if (shape == 2u) { uint k = i % uint(layers); vec3 h = rnd3(k * 911u + seed), w = dir3(h); w.y = abs(w.y) * 0.8 + 0.12; d = normalize(w) + (r - 0.5) * jit * 2.0; sp *= 0.72 + 0.28 * h.z + 0.10 * r.x; }
  else if (shape == 3u) { float k = float(i / 4u), m = floor(n / 4.0), zz = 1.0 - 2.0 * (k + 0.5) / m, aa = k * 2.39996323, qq = sqrt(max(0.0, 1.0 - zz * zz)); d = vec3(cos(aa) * qq, zz, sin(aa) * qq); }
  else if (shape == 4u) { int L = int(layers), k = ii % L; float m = float(ii / L), mm = n / layers, zz = 1.0 - 2.0 * (m + 0.5) / mm, aa = m * 2.39996323 + float(k) * 0.7, qq = sqrt(max(0.0, 1.0 - zz * zz)); d = vec3(cos(aa) * qq, zz, sin(aa) * qq); sp *= (0.24 + 0.76 * (float(k) + 1.0) / layers) * (1.0 - jit * r.x); ca = vec4(F.pal[k].rgb, E[5].w); cb = vec4(mix(F.pal[k].rgb, F.pal[(k + 1) % 10].rgb, 0.6), E[6].w); }
  else if (shape == 5u) { p += (r - 0.5) * jit * 2.0; d = dir3(r2) * r.x; }
  else if (shape == 6u) { float b = r.x * TAU, h = r.y * jit; d = vec3(cos(b) * h, 0.35 + r2.x * 0.9, sin(b) * h * 0.7); sp *= 0.3 + 0.7 * r2.y; }
  else { int b = int(r.x * 127.0); vec4 P = texelFetch(uSnap, ivec2(b * 2, uRow), 0), N = texelFetch(uSnap, ivec2(b * 2 + 1, uRow), 0); if (N.w < 0.5) { none(); return; } p = P.xyz + N.xyz * (r.y * 2.0 - 1.0) * jit + vec3(0.0, 0.0, 0.015); d = N.xyz * (r.y * 2.0 - 1.0) + dir3(r2) * 0.6; sp *= 0.15 + r2.x * r2.x * 1.5; }
  vec3 v0 = E[1].xyz + d * sp; float k = E[4].x, g = E[4].y; bool glit = (flags & 8u) != 0u; vec3 P, V;
  if (uMode == 2) {
    if (uAge >= life) { none(); return; }
    vec4 c4 = mix(ca, cb, r2.z); vec3 c = clamp(c4.rgb, 0.0, 1.0) * min(16.0, c4.a * (0.4 + r2.y)); float t = 1.0 - uAge / life;
    motion(p, v0, k, 0.34 * min(k, 1.6), uAge, P, V); P += flow(p * 2.3, F.fwd.w) * 0.10 * (uAge - (1.0 - exp(-k * uAge)) / max(k, 0.01)) / max(k, 0.01); if (P.y < 0.0) { none(); return; }
    c *= mix(t * t, t * sqrt(t), 0.3); c = mix(c * vec3(1.05, 0.55, 0.30), c, smoothstep(0.0, 0.55, t)); if (glit) c *= 0.35 + 2.4 * step(0.72, rnd3(i + uint(F.fwd.w * 24.0) * 7919u).x);
    capsule(P, V, E[4].w * (0.6 + 0.8 * r.z) * (0.65 + 0.35 * t), c, 0.85); return;
  }
  uint sd = pcg(i + seed); float at = uAge; vec3 h = vec3(0.0);
  if (uMode == 1) { float slot = floor(uAge * uRate) - float(j); if (slot < 0.0) { none(); return; } h = rnd3(sd + uint(slot) * 977u); at = (slot + h.x) / uRate; if (at > uAge || at / life > 0.93) { none(); return; } }
  if ((flags & 2u) != 0u && at > 0.95) { // crossette
    motion(p, v0, k, g, 0.95, P, V); vec3 w = dir3(rnd3(i / 4u + 77u)), u = normalize(cross(w, vec3(0.2, 0.9, 0.4))), qv = cross(w, u); float an = float(i % 4u) * 1.5707963; V += (u * cos(an) + qv * sin(an)) * 1.25; vec3 p1 = P, v1 = V; motion(p1, v1, k, g, at - 0.95, P, V);
  } else motion(p, v0, k, g, at, P, V);
  if (P.y < 0.0) { none(); return; }
  float t = at / life; vec3 A = clamp(ca.rgb, 0.0, 1.0) * min(ca.a, 16.0), B = clamp(cb.rgb, 0.0, 1.0) * min(cb.a, 16.0);
  if (uMode == 0) {
    vec3 c = mix(vec3(11.0, 9.0, 7.0), mix(A, B, smoothstep(0.4, 0.75, t)), smoothstep(0.0, 0.14, t)) * (1.0 - smoothstep(0.72, 1.0, t));
    if ((flags & 1u) != 0u) { float ph = fract(F.fwd.w * (5.0 + float(sd & 7u) * 0.7) + float(sd & 1023u) / 1023.0); c *= (ph < 0.22 ? 2.6 : 0.04) * smoothstep(0.05, 0.2, t); }
    capsule(P, V, E[4].w * (1.25 - 0.5 * t), c, 1.0); return;
  }
  float tau = uAge - at, l = E[4].z * (0.30 + 0.95 * h.y) * (1.0 - 0.45 * t); if (tau >= l) { none(); return; }
  vec3 hot = mix(vec3(6.0, 4.6, 3.0), mix(A, B, smoothstep(0.35, 0.8, t)), smoothstep(0.0, 0.10, t)) * (glit ? 0.52 : 0.36) * (1.0 - 0.5 * t) * (60.0 / uRate), P2, V2;
  motion(P, V * (0.42 + 0.18 * h.z) + (h - 0.5) * (glit ? 0.22 : 0.10), 5.5, 0.544, tau, P2, V2); P2 += (h.zxy - 0.5) * 0.006; if (P2.y < 0.0) { none(); return; }
  float s = 1.0 - tau / l; hot *= mix(s * s, s * sqrt(s), 0.3); hot = mix(hot * vec3(1.05, 0.55, 0.30), hot, smoothstep(0.0, 0.55, s)); if (glit) hot *= 0.35 + 2.4 * step(0.72, rnd3(uint(gl_InstanceID) + uint(F.fwd.w * 24.0) * 7919u).x);
  capsule(P2, V2, E[4].w * (glit ? 0.50 : 0.44) * (0.65 + 0.35 * s), hot, 0.85);
}`;
const GL_FIRE_F = GL_HEAD + /* glsl */`
in vec2 vL; flat in float vLen; flat in vec3 vC; out vec4 o;
void main() { float x = vL.x - clamp(vL.x, -vLen, 0.0), t = clamp(1.0 + vL.x / max(vLen, 0.001) * 0.75, 0.25, 1.0); o = vec4(vC * exp(-1.9 * (x * x + vL.y * vL.y)) * t, 0.0); }`;

// ── Dust and paper
const GL_DUST_V = GL_FRAME + /* glsl */`
layout(location = 0) in vec4 mp; layout(location = 1) in vec4 mv; out vec4 oP; out vec4 oV;
void main() {
  uint i = uint(gl_VertexID); vec3 r = rnd3(i), p = mp.xyz, v = mv.xyz; float dt = F.res.z, t = F.fwd.w, B = F.e.x;
  if (mp.w == 0.0) { vec3 s = rnd3(i + 333333u); p = vec3((s.x * 2.0 - 1.0) * B, s.y * 2.7, mix(-3.4, 2.1, s.z)); v = vec3(0.0); }
  bool paper = r.x < 0.016 * F.d.y; float fall = mix(0.045, 0.15, r.y) * (paper ? 2.1 : 1.0);
  vec3 want = flow(p * 1.5, t) * 0.045 + flow(p * 4.1 + 7.0, t * 2.1) * 0.022 + vec3(0.0, -fall * F.a.w, 0.0); if (paper) want += vec3(sin(t * 2.3 + r.z * 40.0), 0.0, cos(t * 1.9 + r.y * 40.0)) * 0.12;
  v += (want - v) * (1.0 - exp(-dt * (paper ? 1.15 : 1.5))); vec3 d = p - F.c.xyz; float L = max(length(d), 0.05), w = (L - 0.35 - F.b.x * 2.6) * 3.4; v += d / L * exp(-w * w) * F.b.y * dt * 9.0 * exp(-F.b.x * 1.6);
  if (F.c.w > 0.0) { float k = F.c.w / (0.35 + L); v += (-d * k + cross(vec3(0.0, 0.0, 1.0), d) * k * 0.85) * dt; v *= exp(-dt * 0.7); }
  if (F.d.x > 0.0) { vec3 g = rnd3(i + 77777u); v = (vec3((g.x * 2.0 - 1.0) * B, g.y * 2.7, mix(-3.4, 2.1, g.z)) - p) * (paper ? 1.15 : 1.5) * F.d.x; }
  p += v * dt; if (p.y < 0.0) { p.y += 2.7; p.x = (rnd3(i + uint(t * 60.0) * 31u).x * 2.0 - 1.0) * B; v *= 0.2; } if (p.y > 2.7) p.y -= 2.7;
  if (p.x < -B) p.x += 2.0 * B; if (p.x > B) p.x -= 2.0 * B; if (p.z < -3.4) p.z += 5.5; if (p.z > 2.1) p.z -= 5.5; oP = vec4(p, 1.0); oV = vec4(v, mv.w); gl_Position = vec4(0.0);
}`;
const GL_DDUST_V = GL_FRAME + /* glsl */`
layout(location = 0) in vec4 mp; layout(location = 1) in vec4 mv; uniform bool uFront; out vec2 vL; flat out vec4 vC;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vL = vec2(0.0); vC = vec4(0.0); vec3 p = mp.xyz; if ((p.z > 0.12) != uFront) return; vec4 c = F.vp * vec4(p, 1.0); if (c.w < 0.35 || abs(c.x) > c.w * 1.1 || abs(c.y) > c.w * 1.1) return;
  uint i = uint(gl_InstanceID); vec3 r = rnd3(i), r2 = rnd3(i + 555555u); float t = F.fwd.w; vec2 q = vec2((gl_VertexID & 1) == 1 ? 1.0 : -1.0, (gl_VertexID & 2) == 2 ? 1.0 : -1.0), hr = F.res.xy * 0.5;
  float spin = r2.x * TAU + t * (0.8 + r2.y * 2.6), fades = smoothstep(0.0, 0.12, p.y) * (1.0 - smoothstep(2.4, 2.7, p.y)), share = mix(mix(0.17, 0.11, F.a.x), 0.62, F.a.y * F.a.y), seen = 1.0 - smoothstep(share - 0.03, share, r2.y);
  if (r.x < 0.016 * F.d.y) {
    float s = 0.0085 + 0.007 * r2.z; vec3 u = vec3(cos(spin), sin(spin * 0.7) * 0.5, sin(spin)), w = vec3(-sin(spin * 0.6) * 0.5, cos(spin * 0.9), 0.3); gl_Position = F.vp * vec4(p + u * q.x * s + w * q.y * s * 2.1, 1.0); vL = q;
    float lit = 0.30 + 0.9 * abs(sin(spin * 1.3)) + pow(abs(sin(spin * 1.3 + 0.4)), 24.0) * 2.5; vC = vec4(F.pal[int(r2.y * 9.99)].rgb * lit * fades * mix(1.0, 0.45, smoothstep(0.8, 2.1, p.z)) * smoothstep(0.6, 1.15, c.w), 1.0); return;
  }
  if (seen <= 0.0) return;
  float size = 0.0013 + 0.0030 * r2.z * r2.z, rp = size * F.eye.w / c.w * hr.y, coc = abs(1.0 / c.w - 1.0 / 3.17) * hr.y * 0.020, R = max(rp + coc, 0.9), gl = pow(abs(sin(spin * 0.8)), 18.0), e = pow(min(1.0, rp * rp / (R * R)), 0.72);
  vec3 warm = mix(mix(vec3(0.80, 0.90, 1.0), film(r2.x + spin * 0.06), 0.55), vec3(1.0, 0.74, 0.40), F.a.x * 0.75); float k = (0.12 + 0.30 * r2.z + 4.2 * gl) * e * fades * seen + length(mv.xyz) * 0.35 * e * seen;
  vec4 b = F.vp * vec4(p - mv.xyz * 0.022, 1.0); vec2 dv = (c.xy / c.w - b.xy / max(b.w, 0.3)) * hr; float dl = min(length(dv), F.res.y * 0.09); vec2 ax = dl > 0.5 ? normalize(dv) : vec2(1.0, 0.0), ay = vec2(-ax.y, ax.x); k *= R / (R + dl * 0.30);
  gl_Position = vec4(c.xy / c.w + (ax * (q.x * (R * 1.35 + dl * 0.5) - dl * 0.5) + ay * q.y * R * 1.35) / hr, clamp(c.z / c.w, 0.0, 1.0), 1.0); vL = q * 1.35; vC = vec4(warm * k, R > 3.0 && dl < 2.0 ? 2.0 : 0.0);
}`;
const GL_DDUST_F = GL_HEAD + /* glsl */`
in vec2 vL; flat in vec4 vC; out vec4 o;
void main() { if (vC.w == 1.0) { o = vec4(vC.rgb, 0.0); return; } float d = length(vL); o = vec4(vC.rgb * (vC.w > 1.5 ? (1.0 - smoothstep(0.86, 1.08, d)) * (0.55 + 0.45 * d * d) : exp(-2.6 * d * d)), 0.0); }`;

// ── Full-screen passes. uv has its origin at the top left, as in the WGSL version.
const GL_FULL_V = GL_HEAD + `out vec2 uv; void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); uv = vec2(p.x, 1.0 - p.y); }`;
const GL_S = `vec3 S(sampler2D t, vec2 u) { return textureLod(t, vec2(u.x, 1.0 - u.y), 0.0).rgb; }\n`;
const GL_WAVE_F = GL_HEAD + /* glsl */`
uniform sampler2D uT; uniform vec4 uImp[24]; uniform int uN; out vec4 o;
void main() {
  ivec2 sz = textureSize(uT, 0), p = ivec2(gl_FragCoord.xy); vec2 c = texelFetch(uT, p, 0).xy;
  float l = texelFetch(uT, max(p - ivec2(1, 0), ivec2(0)), 0).x, r = texelFetch(uT, min(p + ivec2(1, 0), sz - 1), 0).x, u = texelFetch(uT, max(p - ivec2(0, 1), ivec2(0)), 0).x, d = texelFetch(uT, min(p + ivec2(0, 1), sz - 1), 0).x;
  float v = (c.y + (l + r + u + d - 4.0 * c.x) * 0.235) * 0.9962; vec2 w = (vec2(p) + 0.5) / vec2(sz) * 12.0 - vec2(6.0, 9.0);
  for (int i = 0; i < uN; i++) { vec2 q = w - uImp[i].xy; float k = dot(q, q) / (uImp[i].z * uImp[i].z); if (k < 9.0) v += uImp[i].w * (1.0 - k) * exp(-k); }
  vec2 e = vec2(min(p, sz - 1 - p)); v *= mix(0.90, 1.0, smoothstep(0.0, 24.0, min(e.x, e.y))); o = vec4((c.x + v) * 0.9995, v, r - l, d - u);
}`;
const GL_WATER_F = GL_FRAME + GL_S + /* glsl */`
in vec2 uv; uniform sampler2D uT, uW; out vec4 o;
void main() {
  vec2 ndc = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0); vec3 dir = F.fwd.xyz + F.right.xyz * (ndc.x * F.right.w / F.eye.w) + F.up.xyz * ((ndc.y - F.up.w) / F.eye.w); if (dir.y > -0.0015) { o = vec4(0.0); return; }
  float t = -F.eye.y / dir.y, T = F.fwd.w, liv = F.d.z; vec3 P = F.eye.xyz + dir * t; vec2 wu = vec2((P.x + 6.0) / 12.0, (P.z + 9.0) / 12.0); float inb = step(0.0, wu.x) * step(wu.x, 1.0) * step(0.0, wu.y) * step(wu.y, 1.0); vec2 g = textureLod(uW, wu, 0.0).zw * inb;
  vec2 q = P.xz, mic = vec2(cos(q.x * 5.1 + q.y * 2.3 + T * 0.9), cos(q.y * 6.3 - q.x * 1.7 + T * 1.1)) * 0.5 + vec2(cos(q.x * 13.7 - T * 1.9 + q.y * 6.1), cos(q.y * 17.1 + T * 2.3 + q.x * 4.0)) * 0.35 + vec2(cos(q.x * 31.0 + T * 3.1), cos(q.y * 37.0 - T * 3.7 + q.x * 9.0)) * 0.18;
  mic *= mix(0.0016, 0.0110, liv); vec2 s = g * 3.6 + mic; float near = 1.0 / (0.55 + 0.45 * t); vec2 off = vec2(s.x * 0.55, s.y * 0.95 + abs(s.y) * 0.3) * near;
  vec3 c = vec3(0.0); float rough = mix(0.0035, 0.012, liv) * (1.0 + 2.2 * clamp(uv.y - 0.6, 0.0, 1.0)); const float K[4] = float[4](0.28, 0.21, 0.11, 0.04);
  for (int k = 0; k < 7; k++) { float f = float(k) - 3.0; c += S(uT, clamp(uv + off + vec2(off.x * f * 0.25, f * rough), vec2(0.001), vec2(0.999))) * K[int(abs(f))]; }
  vec3 vd = normalize(dir); float fr = 0.10 + 0.80 * pow(1.0 - clamp(-vd.y, 0.0, 1.0), 3.2); vec3 N = normalize(vec3(-s.x * 3.0, 1.0, -s.y * 3.0)), R = reflect(vd, N);
  float gl = pow(max(dot(R, normalize(vec3(sin(T * 0.37) * 0.8, 0.55, -1.0))), 0.0), 60.0) * min(1.0, dot(g, g) * 900.0); c = c * fr + mix(vec3(0.75, 0.88, 1.0), film(P.x * 0.4 + P.z * 0.6), 0.6) * gl * 0.55 * near;
  for (int j = 0; j < 4; j++) c += F.lc[j].rgb * pow(max(dot(R, normalize(F.lp[j].xyz - P)), 0.0), 140.0) * 0.18; o = vec4(c * smoothstep(0.0015, 0.02, -dir.y), 0.0);
}`;
const GL_COMP_F = GL_HEAD + `uniform sampler2D uT, uW; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec4 s = texelFetch(uW, p, 0); o = vec4(texelFetch(uT, p, 0).rgb * (1.0 - clamp(s.a, 0.0, 1.0)) + s.rgb, 1.0); }`;
const GL_DOWN_F = GL_HEAD + GL_S + /* glsl */`
in vec2 uv; uniform sampler2D uT; uniform bool uFirst; out vec4 o; float kw(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.35); }
void main() {
  vec2 d = 1.0 / vec2(textureSize(uT, 0)); vec3 a = S(uT, uv + d * vec2(-2.0, -2.0)), b = S(uT, uv + d * vec2(0.0, -2.0)), c = S(uT, uv + d * vec2(2.0, -2.0)), e = S(uT, uv + d * vec2(-2.0, 0.0)), f = S(uT, uv), g = S(uT, uv + d * vec2(2.0, 0.0)), h = S(uT, uv + d * vec2(-2.0, 2.0)), j = S(uT, uv + d * vec2(0.0, 2.0)), k = S(uT, uv + d * vec2(2.0, 2.0));
  vec3 A = (S(uT, uv - d) + S(uT, uv + d * vec2(1.0, -1.0)) + S(uT, uv + d * vec2(-1.0, 1.0)) + S(uT, uv + d)) * 0.25, B = (a + b + e + f) * 0.25, C = (b + c + f + g) * 0.25, D = (e + f + h + j) * 0.25, G = (f + g + j + k) * 0.25;
  if (uFirst) { vec4 w = vec4(kw(B), kw(C), kw(D), kw(G)) * 0.125; float wa = kw(A) * 0.5; o = vec4((A * wa + B * w.x + C * w.y + D * w.z + G * w.w) / (wa + w.x + w.y + w.z + w.w), 1.0); } else o = vec4(A * 0.5 + (B + C + D + G) * 0.125, 1.0);
}`;
const GL_UP_F = GL_HEAD + GL_S + `in vec2 uv; uniform sampler2D uT; out vec4 o; void main() { vec2 d = 1.0 / vec2(textureSize(uT, 0)), x = vec2(d.x, 0.0), y = vec2(0.0, d.y); vec3 c = S(uT, uv) * 4.0 + (S(uT, uv + x) + S(uT, uv - x) + S(uT, uv + y) + S(uT, uv - y)) * 2.0 + S(uT, uv + d) + S(uT, uv - d) + S(uT, uv + x - y) + S(uT, uv - x + y); o = vec4(c / 16.0, 1.0); }`;
const GL_POST_F = GL_HEAD + GL_S + /* glsl */`
in vec2 uv; uniform sampler2D uT, uW; uniform vec4 P[6]; out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 h = vec3(dot(P[0].xyz, vec3(uv, 1.0)), dot(P[1].xyz, vec3(uv, 1.0)), dot(P[2].xyz, vec3(uv, 1.0))); vec2 u = h.xy / h.z, fw = fwidth(u) + 1e-6, edge = min(u, 1.0 - u);
  float cov = clamp(edge.x / fw.x + 0.5, 0.0, 1.0) * clamp(edge.y / fw.y + 0.5, 0.0, 1.0) * step(0.0, h.z); vec2 ce = P[4].zw, d = (u - ce) * vec2(P[5].x, 1.0); float r = length(d);
  if (P[4].y > 0.0) { float w = (r - P[4].x) * 7.0; u -= d / max(r, 0.001) * exp(-w * w) * P[4].y * smoothstep(0.02, 0.16, r) / vec2(P[5].x, 1.0); }
  vec3 c = S(uT, u) + S(uW, u) * P[3].y;
  if (P[5].y > 0.01) { vec3 g = vec3(0.0); float j = hash(gl_FragCoord.xy + P[5].z); for (int k = 0; k < 18; k++) { float f = (float(k) + j) / 18.0; g += S(uW, mix(u, ce, f * 0.75)) * (1.0 - f); } c += g / 18.0 * P[5].y * 0.8; }
  c += vec3(1.0, 0.94, 0.86) * P[3].w * P[3].w * 1.5 * exp(-r * r * 1.5); c = max(c - 0.0045, vec3(0.0)) * P[3].x;
  float m = max(c.r, max(c.g, c.b)); c = mix(c, vec3(m), smoothstep(2.5, 14.0, m) * 0.55); float mm = max(c.r, max(c.g, max(c.b, 1e-5))); c = mix(c / mm * (1.0 - exp(-mm * 1.12)), 1.0 - exp(-c * 1.12), 0.45); c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
  float f = max(P[3].z, 0.0001); c *= smoothstep(0.0, f, edge.x * P[5].x) * smoothstep(0.0, f, edge.y) * cov; c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
  float n = hash(gl_FragCoord.xy + fract(P[5].z) * 61.0) + hash(gl_FragCoord.xy * 1.7 + 19.0 + fract(P[5].z) * 37.0) - 1.0; c = mix(c, c + n / 255.0, vec3(greaterThan(c, vec3(0.002))));
  if (P[5].w > 0.5) { vec2 k = u * vec2(16.0, 9.0), gr = abs(fract(k + 0.5) - 0.5) / fwidth(k); float ln = 1.0 - min(min(gr.x, gr.y), 1.0), bd = 1.0 - smoothstep(1.0, 3.0, min(edge.x / fw.x, edge.y / fw.y)); c = mix(c * 0.35, vec3(0.75, 0.86, 1.0), max(ln * 0.45, bd) * cov); }
  o = vec4(c, 1.0);
}`;

class GLRenderer {
  static create(canvas, onLost) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
    const r = new GLRenderer(); r.gl = gl; r.canvas = canvas; r.kind = 'WebGL2';
    const x = gl.getExtension('WEBGL_debug_renderer_info'), name = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '';
    r.info = { vendor: /nvidia/i.test(name) ? 'nvidia' : /intel/i.test(name) ? 'intel' : /amd|radeon/i.test(name) ? 'amd' : /apple/i.test(name) ? 'apple' : '', architecture: '', name };
    r.big = /nvidia|radeon rx|radeon pro/i.test(name); r.soft = /swiftshader|basic render|llvmpipe/i.test(name);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!r.dead) { r.dead = true; onLost?.('context lost'); } });
    r.init(); return r;
  }
  program(vs, fs, { tf, def = '' } = {}) {
    const gl = this.gl, p = gl.createProgram(), add = s => def ? s.replace('#version 300 es\n', '#version 300 es\n' + def) : s;
    const sh = [[gl.VERTEX_SHADER, add(vs)], [gl.FRAGMENT_SHADER, add(fs)]].map(([t, s]) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); return o; });
    if (tf) gl.transformFeedbackVaryings(p, tf, gl.INTERLEAVED_ATTRIBS); gl.linkProgram(p); return { p, sh };
  }
  link(q) { // checked after all programs were queued, so the driver can compile them in parallel
    const gl = this.gl, { p, sh } = q; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('[glsl] ' + sh.map(s => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace(/\[0\]$/, ''), l = gl.getUniformLocation(p, a.name); if (l) u[k] = l; }
    const b = gl.getUniformBlockIndex(p, 'Frame'); if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, b, 0);
    gl.useProgram(p); if (u.uT) gl.uniform1i(u.uT, 0); if (u.uW) gl.uniform1i(u.uW, 1); if (u.uPaths) gl.uniform1i(u.uPaths, 0); if (u.uSnap) gl.uniform1i(u.uSnap, 0); return { p, u };
  }
  init() {
    const gl = this.gl, q = {
      strand: this.program(GL_STRAND_V, GL_STRAND_F), strandR: this.program(GL_STRAND_V, GL_STRAND_F, { def: '#define EDGE_AA\n' }), fire: this.program(GL_FIRE_V, GL_FIRE_F),
      dust: this.program(GL_DUST_V, GL_HEAD + 'out vec4 o; void main() { o = vec4(0.0); }', { tf: ['oP', 'oV'] }), ddust: this.program(GL_DDUST_V, GL_DDUST_F),
      wave: this.program(GL_FULL_V, GL_WAVE_F), water: this.program(GL_FULL_V, GL_WATER_F), comp: this.program(GL_FULL_V, GL_COMP_F), down: this.program(GL_FULL_V, GL_DOWN_F), up: this.program(GL_FULL_V, GL_UP_F), post: this.program(GL_FULL_V, GL_POST_F),
    };
    this.P = {}; for (const k in q) this.P[k] = this.link(q[k]);
    this.motes = this.soft ? 6000 : this.big ? 90000 : 36000; this.rate = this.big ? 60 : 30;
    this.pathTex = this.tex2(1024, 64, gl.RGBA32F, gl.NEAREST); this.snapTex = this.tex2(256, 64, gl.RGBA32F, gl.NEAREST); this.snapRow = 0;
    this.ubo = [0, 1].map(() => { const b = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, b); gl.bufferData(gl.UNIFORM_BUFFER, 512, gl.DYNAMIC_DRAW); return b; });
    const attrs = (buf, n, stride, div) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (let i = 0; i < n; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, stride, i * 16); gl.vertexAttribDivisor(i, div); } return v; };
    this.inst = [MAX_A, MAX_B].map(n => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, n * 64, gl.DYNAMIC_DRAW); return { b, v: attrs(b, 4, 64, 1) }; });
    this.mote = [0, 1].map(() => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, this.motes * 32, gl.DYNAMIC_COPY); const o = { b, step: attrs(b, 2, 32, 0), draw: attrs(b, 2, 32, 1), tf: gl.createTransformFeedback() }; gl.bindVertexArray(null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, o.tf); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, b); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null); return o; });
    this.vao0 = gl.createVertexArray(); gl.bindVertexArray(this.vao0);
    this.wave = [0, 1].map(() => this.target(WAVE_N, WAVE_N)); this.wave.forEach(w => { gl.bindFramebuffer(gl.FRAMEBUFFER, w.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); });
    this.uF = new Float32Array(128); this.uW = new Float32Array(96); this.uP = new Float32Array(24); this.sim = { frame: 0, slot: 0, spawn: 1 }; this.bursts = []; this.mc = 0; this.wc = 0; this.wAcc = 0; this.pendW = [];
  }
  tex2(w, h, format, filter = this.gl.LINEAR) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h); [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v)); return t; }
  target(w, h, { samples = 0, depth = false } = {}) {
    const gl = this.gl, o = { w, h, f: gl.createFramebuffer(), rb: [] }; gl.bindFramebuffer(gl.FRAMEBUFFER, o.f);
    const rb = (fmt, at) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); o.rb.push(b); };
    if (samples) rb(gl.RGBA16F, gl.COLOR_ATTACHMENT0); else { o.t = this.tex2(w, h, gl.RGBA16F); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0); }
    if (depth) rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer incomplete'); return o;
  }
  drop(o) { const gl = this.gl; gl.deleteFramebuffer(o.f); if (o.t) gl.deleteTexture(o.t); o.rb.forEach(b => gl.deleteRenderbuffer(b)); }
  resize(cw, ch, scale) {
    const w = Math.max(320, Math.round(cw * scale / 2) * 2), h = Math.max(180, Math.round(ch * scale / 2) * 2), gl = this.gl;
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; } if (this.w === w && this.h === h) return; this.w = w; this.h = h;
    if (this.v) [this.v.refl, this.v.back, this.v.ms, this.v.ink, this.v.hdr, ...this.v.mips].forEach(o => this.drop(o));
    const ss = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [], samples = Math.min(4, ss[0] || 0); this.rw = w >> 1; this.rh = h >> 1;
    const v = this.v = { refl: this.target(this.rw, this.rh, { depth: true }), back: this.target(w, h), ms: this.target(w, h, { samples: samples || 1, depth: true }), ink: this.target(w, h), hdr: this.target(w, h), mips: [] };
    let mw = w, mh = h; while (v.mips.length < 7 && mh > 12) { mw = Math.ceil(mw / 2); mh = Math.ceil(mh / 2); v.mips.push(this.target(mw, mh)); }
  }
  render(f, time, dt, post, present = true) {
    if (this.dead || !this.v) return; const gl = this.gl, P = this.P, v = this.v, S = this.sim; S.frame++; S.slot = Math.floor(time * 60) % SPARK_SLOTS;
    [[this.w, this.h, false], [this.rw, this.rh, true]].forEach(([w, h, m], i) => { packFrame(this.uF, f, w, h, time, dt, S, m); gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo[i]); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.uF); });
    const cam = i => gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo[i]), tex = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); }, use = p => { gl.useProgram(p.p); return p.u; };
    const to = (o, clear = true) => { gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null); gl.viewport(0, 0, o ? o.w : this.canvas.width, o ? o.h : this.canvas.height); if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | (o && o.rb.length ? gl.DEPTH_BUFFER_BIT : 0)); } };
    const full = () => { gl.bindVertexArray(this.vao0); gl.drawArrays(gl.TRIANGLES, 0, 3); }, add = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); tex(0, this.pathTex);
    if (f.pn) { const rows = Math.ceil(f.pn * 2 / 1024); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, rows, gl.RGBA, gl.FLOAT, f.paths.length >= rows * 4096 ? f.paths.subarray(0, rows * 4096) : (this.pad ??= new Float32Array(64 * 4096), this.pad.set(f.paths), this.pad.subarray(0, rows * 4096))); }
    [[f.A, f.an], [f.B, f.bn]].forEach(([d, n], i) => { if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, this.inst[i].b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 16); } });
    // new bursts: keep their recipe and birthday, nothing else
    for (const e of f.emits.slice(0, MAX_EMITS)) {
      const E = new Float32Array(32); let row = 0; if (e.shape === SH.PATH) { row = this.snapRow = (this.snapRow + 1) % 64; tex(0, this.snapTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, 256, 1, gl.RGBA, gl.FLOAT, f.paths.subarray(e.path * PF, (e.path + 128) * PF)); }
      const free = !!(e.flags & FLAG.FREE), n = Math.max(1, Math.round(e.count * (this.big ? 1 : free ? .4 : .75))); packEmit(E, 0, { ...e, count: n }, 0, (S.frame * 131 + this.bursts.length * 7919) % 1000003);
      this.bursts.push({ E, n, row, free, t: time - dt, K: Math.min(this.rate === 60 ? 64 : 34, Math.ceil((e.trail || 0) * 1.25 * this.rate) + 1), trail: e.trail || 0, end: e.life + (e.trail || 0) * 1.25 });
    }
    this.bursts = this.bursts.filter(b => time - b.t < b.end); if (this.bursts.length > 160) this.bursts.splice(0, this.bursts.length - 160);
    // dust: transform feedback from one buffer into the other
    cam(0); let u = use(P.dust), a = this.mote[this.mc], b = this.mote[1 - this.mc]; gl.enable(gl.RASTERIZER_DISCARD); gl.bindVertexArray(a.step); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, b.tf); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, this.motes); gl.endTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.disable(gl.RASTERIZER_DISCARD); this.mc = 1 - this.mc; const dust = b.draw;
    // water
    this.pendW.push(...f.waves); this.wAcc = Math.min(this.wAcc + dt * 120, 5); const ws = Math.floor(this.wAcc); this.wAcc -= ws;
    if (ws) { u = use(P.wave); const n = Math.min(24, this.pendW.length); for (let i = 0; i < n; i++) this.uW.set(this.pendW[i], i * 4); this.pendW.length = 0; gl.uniform4fv(u.uImp, this.uW); for (let i = 0; i < ws; i++) { gl.uniform1i(u.uN, i ? 0 : n); to(this.wave[1 - this.wc], false); tex(0, this.wave[this.wc].t); full(); this.wc ^= 1; } }
    const fire = () => {
      add(); u = use(P.fire); tex(0, this.snapTex); gl.bindVertexArray(this.vao0); gl.uniform1f(u.uRate, this.rate);
      for (const b of this.bursts) { gl.uniform4fv(u.E, b.E); gl.uniform1f(u.uAge, time - b.t); gl.uniform1i(u.uRow, b.row); gl.uniform1i(u.uK, b.K); if (b.free) { gl.uniform1i(u.uMode, 2); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n); continue; } if (b.trail) { gl.uniform1i(u.uMode, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n * b.K); } gl.uniform1i(u.uMode, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n); }
    };
    const strands = p => { use(p); tex(0, this.pathTex); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (f.an) { gl.bindVertexArray(this.inst[0].v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, S_DIGIT * 2, f.an); } if (f.bn) { gl.bindVertexArray(this.inst[1].v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, S_STROKE * 2, f.bn); } gl.disable(gl.DEPTH_TEST); };
    const motes = front => { add(); u = use(P.ddust); gl.uniform1i(u.uFront, front ? 1 : 0); gl.bindVertexArray(dust); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.motes); };
    cam(1); to(v.refl); fire(); strands(P.strandR);
    cam(0); to(v.back); gl.disable(gl.BLEND); use(P.water); tex(0, v.refl.t); tex(1, this.wave[this.wc].t); full(); motes(false); fire();
    to(v.ms); strands(P.strand); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, v.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, v.ink.f); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    to(v.hdr); gl.disable(gl.BLEND); use(P.comp); tex(0, v.back.t); tex(1, v.ink.t); full(); motes(true); gl.disable(gl.BLEND);
    u = use(P.down); v.mips.forEach((m, i) => { to(m, false); gl.uniform1i(u.uFirst, i ? 0 : 1); tex(0, i ? v.mips[i - 1].t : v.hdr.t); full(); });
    use(P.up); gl.enable(gl.BLEND); gl.blendColor(.6, .6, .6, 1); gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE); for (let i = v.mips.length - 2; i >= 0; i--) { to(v.mips[i], false); tex(0, v.mips[i + 1].t); full(); } gl.disable(gl.BLEND);
    if (present) { u = use(P.post); packPost(this.uP, f, time, post); gl.uniform4fv(u.P, this.uP); to(null, false); tex(0, v.hdr.t); tex(1, v.mips[0].t); full(); }
    const err = S.frame % 240 === 1 ? gl.getError() : 0; if (err && err !== gl.CONTEXT_LOST_WEBGL) { console.error('[webgl]', '0x' + err.toString(16)); this.errors = (this.errors || 0) + 1; }
  }
  clearParticles() { this.bursts.length = 0; }
  async finish() { const gl = this.gl; if (this.v) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.v.mips[this.v.mips.length - 1].f); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4)); } }
  destroy() { this.dead = true; this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
