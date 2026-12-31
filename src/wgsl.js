// ─────────────────────────────────────────────────────────────────────────────
// wgsl.js: every WebGPU shader.
// ─────────────────────────────────────────────────────────────────────────────
const WG_FRAME = /* wgsl */`
struct Frame {
  vp: mat4x4f,
  eye: vec4f,     // xyz, focal length
  right: vec4f,   // xyz, aspect
  up: vec4f,      // xyz, vertical lens shift (ndc)
  fwd: vec4f,     // xyz, time
  res: vec4f,     // target w, h, dt, shutter
  a: vec4f,       // festive, tension, flash, snow direction
  b: vec4f,       // tick age, tick strength, spawn count, first slot
  c: vec4f,       // numeral centre, attraction
  d: vec4f,       // blast, confetti, lively water, frame number
  e: vec4f,       // dust box half width, _, _, _
  lp: array<vec4f, 4>,
  lc: array<vec4f, 4>,
  pal: array<vec4f, 10>,
};
@group(0) @binding(0) var<uniform> F: Frame;
const TAU = 6.28318530718;
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn rnd3(i: u32) -> vec3f { let a = pcg(i); let b = pcg(a); let c = pcg(b); return vec3f(f32(a), f32(b), f32(c)) / 4294967296.0; }
fn dir3(r: vec3f) -> vec3f { let z = r.x * 2.0 - 1.0; let a = r.y * TAU; let q = sqrt(max(0.0, 1.0 - z * z)); return vec3f(cos(a) * q, z, sin(a) * q); }
// A divergence-free drift (ABC flow): cheap air for dust and sparks.
fn flow(p: vec3f, t: f32) -> vec3f {
  let q = p + vec3f(t * 0.11, t * 0.17, -t * 0.09);
  return vec3f(sin(q.z) + cos(q.y * 1.07), sin(q.x * 0.97) + cos(q.z * 1.13), sin(q.y) + cos(q.x * 1.03));
}
fn film(x: f32) -> vec3f { return 0.5 + 0.5 * cos(TAU * (x * vec3f(1.0, 1.23, 1.52) + vec3f(0.0, 0.09, 0.26))); }
`;

// ── Numeral strands: mother-of-pearl pieces cut and laid end to end (끊음질)
const WG_STRAND = WG_FRAME + /* wgsl */`
struct Strand { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(1) @binding(0) var<storage, read> paths: array<vec4f>;
@group(1) @binding(1) var<storage, read> strands: array<Strand>;
override EDGE_AA: bool = false;
struct SV {
  @builtin(position) pos: vec4f, @location(0) s: vec3f, @location(1) T: vec3f,
  @location(2) wp: vec3f, @location(3) n: vec3f, @location(4) @interpolate(flat) id: u32,
};
struct PS { p: vec4f, n: vec4f };
fn at(b: u32, n: u32, t: f32) -> PS {
  let ft = clamp(t, 0.0, 1.0) * f32(n - 1u); let i = min(u32(ft), n - 2u); let k = ft - f32(i); let o = (b + i) * 2u;
  return PS(mix(paths[o], paths[o + 2u], k), mix(paths[o + 1u], paths[o + 3u], k));
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  let s = strands[ii]; let n = u32(s.d.x); let b = u32(s.a.x); let sg = f32(vi & 1u) * 2.0 - 1.0;
  let dt = 1.0 / f32(n - 1u); let t = clamp(f32(vi >> 1u) * dt, s.c.x, max(s.c.x, s.c.y));
  let c = at(b, n, t); let l = at(b, n, t - dt); let r = at(b, n, t + dt);
  let band = s.d.y > 0.5 && s.d.y < 1.5;
  let P = c.p.xyz + c.n.xyz * s.a.y;
  let T0 = (r.p.xyz + r.n.xyz * s.a.y) - (l.p.xyz + l.n.xyz * s.a.y);
  let T = T0 / max(length(T0), 1e-6);
  let V = normalize(F.eye.xyz - P);
  let rad = s.a.z * c.n.w;
  var o: SV; var q: vec3f;
  if (band) { q = P + c.n.xyz * rad * sg; }
  else { let S = cross(T, V); q = P + S / max(length(S), 1e-4) * rad * sg + V * (s.a.z + 0.001); }
  o.pos = F.vp * vec4f(q, 1.0); o.s = vec3f(sg, c.p.w, t); o.T = T; o.wp = q; o.n = c.n.xyz; o.id = ii;
  return o;
}
fn nz(v: vec3f, d: vec3f) -> vec3f { let l = length(v); return select(d, v / max(l, 1e-5), l > 1e-4); }
fn softbox(R: vec3f, L: vec3f, e: f32) -> f32 { return pow(max(dot(R, normalize(L)), 0.0), e); }
@fragment fn fs(i: SV) -> @location(0) vec4f {
  let s = strands[i.id]; let time = F.fwd.w; let fx = fwidth(i.s.x); let x = clamp(i.s.x, -1.0, 1.0); // MSAA extrapolates on slivers
  let V = normalize(F.eye.xyz - i.wp); let T = nz(i.T, vec3f(1.0, 0.0, 0.0));
  let k1 = time * 0.37; let L1 = vec3f(sin(k1) * 1.5, 0.75 + 0.35 * sin(k1 * 0.73), 0.95); let L2 = vec3f(-cos(k1 * 0.61) * 1.7, 0.25, 0.8);
  let piece = max(s.a.z * 8.5, 0.006); let q = i.s.y / piece + s.a.w * 17.31; let fq = fract(q); let aq = fwidth(q);
  let r = rnd3(bitcast<u32>(i32(floor(q))) * 131u + u32(s.a.w * 977.0));
  var alpha = s.c.w; if (EDGE_AA) { alpha *= 1.0 - smoothstep(1.0 - min(fx * 1.5, 1.0), 1.0, abs(x)); }

  if (s.d.y > 0.5 && s.d.y < 1.5) { // the black lacquer the pieces are set into
    var N = nz(cross(T, i.n), V); N *= select(-1.0, 1.0, dot(N, V) >= 0.0); let R = reflect(-V, N);
    let g = softbox(R, L1, 26.0) * 0.05 + softbox(R, L2, 18.0) * 0.022;
    return vec4f(vec3f(0.75, 0.86, 1.0) * g * alpha, alpha);
  }
  let S = nz(cross(T, V), vec3f(0.0, 1.0, 0.0)); let Z = cross(S, T);
  let N = nz(S * x + Z * sqrt(max(0.0, 1.0 - x * x)), V);
  let Nt = normalize(N + T * (r.x - 0.5) * 0.62 + S * (r.y - 0.5) * 0.42);
  let R = reflect(-V, Nt); let ct = abs(dot(Nt, V));
  // thin-film colour: thickness differs per piece, optical path shortens toward the edge
  let ir = film((0.50 + r.z * 1.35) * (0.35 + ct) + r.x * 0.45 + i.s.y * 0.6 + time * 0.012);
  let env = 0.30 + 0.70 * smoothstep(-0.7, 0.95, R.y * 0.55 + R.z * 0.6);
  let sp = softbox(R, L1, 70.0) * 5.0 + softbox(R, L2, 34.0) * 1.7 + softbox(R, vec3f(0.0, 1.0, 0.35), 24.0) * 0.55;
  let pearl = mix(vec3f(0.90, 0.95, 1.0), ir, 0.56) * (0.42 + 0.78 * r.y);
  let sweep = (fract(time * 0.115) * 7.6 - 3.8) - i.wp.x - i.wp.y * 0.45; let gleam = exp(-sweep * sweep * 9.0) * (0.35 + 3.4 * step(0.58, r.z));
  var col = pearl * (env * 0.86 + 0.14 + gleam) + sp * mix(vec3f(1.0, 0.98, 0.94), ir, 0.5);
  // 색동: dyed silk with its own light
  let c = s.b.rgb; let silk = c * (0.26 + 1.02 * env) + (c * 0.8 + 0.2) * sp * 0.15 + c * gleam * 0.4;
  col = mix(col, silk, s.b.w);
  // a bead of light runs along the strand when the digit changes
  if (s.d.w > -0.5) { let w = (i.s.z - s.d.w) * 15.0; col += mix(vec3f(0.9, 0.95, 1.0), c * 1.6, s.b.w) * exp(-w * w) * s.c.z * 2.0; }
  col *= 1.0 + s.c.z * 0.18;
  for (var j = 0; j < 4; j++) { // fireworks light the numerals
    let d = F.lp[j].xyz - i.wp; let l = normalize(d); let df = max(dot(Nt, l) * 0.6 + 0.4, 0.0) + pow(max(dot(R, l), 0.0), 20.0) * 2.0;
    col += F.lc[j].rgb * df * mix(pearl, c, s.b.w) / (1.0 + dot(d, d) * 0.16);
  }
  col += mix(vec3f(1.0, 0.93, 0.84), c, s.b.w) * F.a.z * 0.5;
  let cut = smoothstep(0.0, aq * 1.4 + 0.035, fq) * smoothstep(0.0, aq * 1.4 + 0.035, 1.0 - fq);
  col *= mix(mix(0.25, 1.0, cut), 1.0, max(s.b.w * 0.7, clamp(aq * 2.0 - 0.4, 0.0, 1.0)));
  col *= 1.0 - mix(0.45, 0.62, s.b.w) * pow(abs(x), 4.0);
  col = clamp(col, vec3f(0.0), vec3f(48.0));
  if (s.d.y > 1.5) { return vec4f(col * alpha, 0.0); } // echoes are pure light
  return vec4f(col * alpha, alpha);
}
`;

// ── Particles
const WG_PART = WG_FRAME + /* wgsl */`
struct Star { p: vec4f, v: vec4f, m: vec4f, c: vec4u };   // p.w age, v.w life | drag gravity trail size | colA colB flags seed
struct Spark { p: vec4f, q: vec4u };                        // p.w life left | vxy, vz+life, colour, size+drag
const SLOTS = 64u;
fn packC(c: vec3f, i: f32) -> u32 { return pack4x8unorm(vec4f(sqrt(clamp(c, vec3f(0.0), vec3f(1.0))), clamp(i / 16.0, 0.0, 1.0))); }
fn unpackC(u: u32) -> vec3f { let c = unpack4x8unorm(u); return c.rgb * c.rgb * c.a * 16.0; }
`;
const WG_EMIT = WG_PART + /* wgsl */`
struct Emit { p: vec4f, v: vec4f, ax: vec4f, k: vec4f, m: vec4f, ca: vec4f, cb: vec4f, e: vec4f };
@group(1) @binding(0) var<storage, read_write> stars: array<Star>;
@group(1) @binding(1) var<storage, read_write> sparks: array<Spark>;
@group(1) @binding(2) var<storage, read> paths: array<vec4f>;
@group(2) @binding(0) var<uniform> E: Emit;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = u32(E.p.w); let i = g.x; if (i >= n) { return; }
  let seed = u32(E.e.x); let r = rnd3(i * 7919u + seed); let r2 = rnd3(i * 104729u + seed + 17u); let fi = f32(i); let fn_ = f32(n);
  let shape = u32(E.ax.w); let flags = u32(E.e.z); let layers = max(E.e.y, 1.0); let jit = E.k.y;
  var p = E.p.xyz; var d = vec3f(0.0); var sp = E.k.x; var ca = E.ca; var cb = E.cb; var life = E.k.z * (1.0 - E.k.w * r.z);
  // Fibonacci sphere: evenly packed stars, like a well-made shell
  let z = 1.0 - 2.0 * (fi + 0.5) / fn_; let a = fi * 2.39996323 + E.e.x; let q = sqrt(max(0.0, 1.0 - z * z));
  let fib = vec3f(cos(a) * q, z, sin(a) * q);
  switch (shape) {
    case 0u: { d = fib; sp *= 1.0 - jit * r.x; }
    case 1u: {
      let w = normalize(E.ax.xyz); let u = normalize(cross(w, vec3f(0.31, 0.17, 0.93))); let v = cross(w, u); let b = TAU * (fi + 0.5) / fn_;
      d = u * cos(b) + v * sin(b); sp *= 1.0 - jit * r.x;
    }
    case 2u: { let k = u32(fi) % u32(layers); let h = rnd3(k * 911u + seed); var w = dir3(h); w.y = abs(w.y) * 0.8 + 0.12; d = normalize(w) + (r - 0.5) * jit * 2.0; sp *= 0.72 + 0.28 * h.z + 0.10 * r.x; }
    case 3u: { let k = i / 4u; let m = f32(n / 4u); let zz = 1.0 - 2.0 * (f32(k) + 0.5) / m; let aa = f32(k) * 2.39996323; let qq = sqrt(1.0 - zz * zz); d = vec3f(cos(aa) * qq, zz, sin(aa) * qq); }
    case 4u: { // 색동 shell: ten nested colours
      let L = u32(layers); let k = i % L; let m = f32(i / L); let mm = fn_ / layers; let zz = 1.0 - 2.0 * (m + 0.5) / mm; let aa = m * 2.39996323 + f32(k) * 0.7; let qq = sqrt(max(0.0, 1.0 - zz * zz));
      d = vec3f(cos(aa) * qq, zz, sin(aa) * qq); sp *= (0.24 + 0.76 * (f32(k) + 1.0) / layers) * (1.0 - jit * r.x); ca = vec4f(F.pal[k].rgb, E.ca.w); cb = vec4f(mix(F.pal[k].rgb, F.pal[(k + 1u) % 10u].rgb, 0.6), E.cb.w);
    }
    case 5u: { p += (r - 0.5) * jit * 2.0; d = dir3(r2) * r.x; }
    case 6u: { let b = r.x * TAU; let h = r.y * jit; d = vec3f(cos(b) * h, 0.35 + r2.x * 0.9, sin(b) * h * 0.7) ; sp *= 0.3 + 0.7 * r2.y; }
    default: { // shed from a numeral
      let b = u32(E.e.w) + u32(r.x * 127.0); let P = paths[b * 2u]; let N = paths[b * 2u + 1u];
      if (N.w < 0.5) { return; }
      p = P.xyz + N.xyz * (r.y * 2.0 - 1.0) * jit + vec3f(0.0, 0.0, 0.015); d = N.xyz * (r.y * 2.0 - 1.0) + dir3(r2) * 0.6; sp *= 0.15 + r2.x * r2.x * 1.5;
    }
  }
  let vel = E.v.xyz + d * sp; let base = u32(E.v.w);
  if ((flags & 4u) != 0u) {
    let c = mix(ca, cb, r2.z); let maxl = life;
    sparks[base + i] = Spark(vec4f(p, life), vec4u(pack2x16float(vel.xy), pack2x16float(vec2f(vel.z, maxl)), packC(c.rgb, c.a * (0.4 + r2.y)), pack2x16float(vec2f(E.m.w * (0.6 + 0.8 * r.z), E.m.x + select(0.0, 100.0, (flags & 8u) != 0u)))));
  } else {
    stars[base + i] = Star(vec4f(p, 0.0), vec4f(vel, life), E.m, vec4u(packC(ca.rgb, ca.a), packC(cb.rgb, cb.a), flags | (i << 8u), pcg(i + seed)));
  }
}
`;
const WG_STAR = WG_PART + /* wgsl */`
@group(1) @binding(0) var<storage, read_write> stars: array<Star>;
@group(1) @binding(1) var<storage, read_write> sparks: array<Spark>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= arrayLength(&stars)) { return; }
  var s = stars[i]; let life = s.v.w; if (s.p.w >= life) { return; }
  let dt = F.res.z; let a0 = s.p.w; let age = a0 + dt; let p0 = s.p.xyz; let fl = s.c.z & 255u;
  var v = s.v.xyz * exp(-s.m.x * dt); v.y -= s.m.y * dt;
  if ((fl & 2u) != 0u && a0 < 0.95 && age >= 0.95) { // crossette: each star breaks into a cross
    let k = (s.c.z >> 8u); let w = dir3(rnd3(k / 4u + 77u)); let u = normalize(cross(w, vec3f(0.2, 0.9, 0.4))); let q = cross(w, u); let an = f32(k % 4u) * 1.5707963;
    v += (u * cos(an) + q * sin(an)) * 1.25;
  }
  let p = p0 + v * dt; let t = age / life;
  s.p = vec4f(p, select(age, life, p.y < 0.0)); s.v = vec4f(v, life); stars[i] = s;
  let n = u32(F.b.z); if (n == 0u || s.m.z <= 0.0 || t > 0.93) { return; }
  // shed sparks along the path travelled this frame, so fast stars leave unbroken tails
  let ca = unpackC(s.c.x); let cb = unpackC(s.c.y); let hot = mix(vec3f(6.0, 4.6, 3.0), mix(ca, cb, smoothstep(0.35, 0.8, t)), smoothstep(0.0, 0.10, t));
  let peak = max(max(hot.r, hot.g), max(hot.b, 0.001)); let glit = (fl & 8u) != 0u;
  for (var j = 0u; j < n; j++) {
    let r = rnd3(s.c.w + u32(F.d.w) * 31u + j * 977u); let k = arrayLength(&sparks) - arrayLength(&stars) * SLOTS + i * SLOTS + (u32(F.b.w) + j) % SLOTS; let f = (f32(j) + r.x) / f32(n);
    let l = s.m.z * (0.30 + 0.95 * r.y) * (1.0 - 0.45 * t); let vv = v * (0.42 + 0.18 * r.z) + (r - 0.5) * select(0.10, 0.22, glit);
    sparks[k] = Spark(vec4f(mix(p0, p, f) + (r.zxy - 0.5) * 0.006, l), vec4u(pack2x16float(vv.xy), pack2x16float(vec2f(vv.z, l)), packC(hot / peak, peak * select(0.36, 0.52, glit) * (1.0 - 0.5 * t)), pack2x16float(vec2f(s.m.w * select(0.44, 0.50, glit), select(5.5, 105.5, glit)))));
  }
}
`;
const WG_SPARK = WG_PART + /* wgsl */`
struct Ind { n: u32, count: atomic<u32>, a: u32, b: u32 };
@group(1) @binding(0) var<storage, read_write> sparks: array<Spark>;
@group(1) @binding(1) var<storage, read_write> alive: array<u32>;
@group(1) @binding(2) var<storage, read_write> ind: Ind;
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= arrayLength(&sparks)) { return; }
  let l0 = sparks[i].p.w; if (l0 <= 0.0) { return; }
  let dt = F.res.z; let l = l0 - dt; if (l <= 0.0) { sparks[i].p.w = 0.0; return; }
  let q = sparks[i].q; let vz = unpack2x16float(q.y); let sd = unpack2x16float(q.w); let drag = sd.y - select(0.0, 100.0, sd.y > 50.0); // +100 marks glitter
  var v = vec3f(unpack2x16float(q.x), vz.x); let p0 = sparks[i].p.xyz;
  v *= exp(-drag * dt); v.y -= 0.34 * dt * min(drag, 1.6); v += flow(p0 * 2.3, F.fwd.w) * 0.10 * dt;
  let p = p0 + v * dt; if (p.y < 0.0) { sparks[i].p.w = 0.0; return; }
  sparks[i].p = vec4f(p, l); sparks[i].q = vec4u(pack2x16float(v.xy), pack2x16float(vec2f(v.z, vz.y)), q.z, q.w);
  alive[atomicAdd(&ind.count, 1u)] = i;
}
`;
// Every particle is a capsule stretched along its motion (a real shutter), energy-normalised.
const WG_CAPS = /* wgsl */`
struct QV { @builtin(position) pos: vec4f, @location(0) l: vec2f, @location(1) @interpolate(flat) k: vec4f, @location(2) @interpolate(flat) c: vec3f };
fn none() -> QV { var o: QV; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
fn capsule(vi: u32, p: vec3f, v: vec3f, size: f32, col: vec3f, minr: f32) -> QV {
  let a = F.vp * vec4f(p, 1.0); let b = F.vp * vec4f(p - v * F.res.w, 1.0); if (a.w < 0.12 || b.w < 0.12) { return none(); }
  let hr = F.res.xy * 0.5; let pa = a.xy / a.w * hr; let pb = b.xy / b.w * hr; let dv = pa - pb; let len = min(length(dv), F.res.y * 0.12);
  var d = vec2f(1.0, 0.0); if (len > 0.01) { d = normalize(dv); } let n = vec2f(-d.y, d.x);
  let rp = min(size * F.eye.w / a.w * hr.y, F.res.y * 0.0062); let r = max(rp, minr); let e = min(1.0, rp * rp / (r * r)) * r / (r + len * 0.42) * smoothstep(0.35, 1.7, a.w);
  let R = r * 2.1; let x = select(-len - R, R, (vi & 1u) == 1u); let y = select(-R, R, (vi & 2u) == 2u);
  var o: QV; o.pos = vec4f((pa + d * x + n * y) / hr, clamp(a.z / a.w, 0.0, 1.0), 1.0); o.l = vec2f(x, y) / r; o.k = vec4f(len / r, r, 0.0, 0.0); o.c = col * e; return o;
}
fn capsuleI(l: vec2f, len: f32) -> f32 { let x = l.x - clamp(l.x, -len, 0.0); let t = clamp(1.0 + l.x / max(len, 0.001) * 0.75, 0.25, 1.0); return exp(-1.9 * (x * x + l.y * l.y)) * t; }
`;
const WG_DSPARK = WG_PART + WG_CAPS + /* wgsl */`
@group(1) @binding(0) var<storage, read> sparks: array<Spark>;
@group(1) @binding(1) var<storage, read> alive: array<u32>;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> QV {
  let i = alive[ii]; let s = sparks[i]; let vz = unpack2x16float(s.q.y); let sd = unpack2x16float(s.q.w); let t = clamp(s.p.w / max(vz.y, 0.001), 0.0, 1.0);
  var c = unpackC(s.q.z); let glit = sd.y > 50.0;
  c *= mix(t * t, t * sqrt(t), 0.3); c = mix(c * vec3f(1.05, 0.55, 0.30), c, smoothstep(0.0, 0.55, t)); // embers redden as they die
  if (glit) { let h = rnd3(i + u32(F.fwd.w * 24.0) * 7919u).x; c *= 0.35 + 2.4 * step(0.72, h); }
  return capsule(vi, s.p.xyz, vec3f(unpack2x16float(s.q.x), vz.x), sd.x * (0.65 + 0.35 * t), c, 0.85);
}
@fragment fn fs(i: QV) -> @location(0) vec4f { return vec4f(i.c * capsuleI(i.l, i.k.x), 0.0); }
`;
const WG_DSTAR = WG_PART + WG_CAPS + /* wgsl */`
@group(1) @binding(0) var<storage, read> stars: array<Star>;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> QV {
  let s = stars[ii]; let life = s.v.w; if (s.p.w >= life) { return none(); }
  let t = s.p.w / life; let fl = s.c.z & 255u; let ca = unpackC(s.c.x); let cb = unpackC(s.c.y);
  var c = mix(vec3f(11.0, 9.0, 7.0), mix(ca, cb, smoothstep(0.4, 0.75, t)), smoothstep(0.0, 0.14, t)) * (1.0 - smoothstep(0.72, 1.0, t));
  if ((fl & 1u) != 0u) { let ph = fract(F.fwd.w * (5.0 + f32(s.c.w & 7u) * 0.7) + f32(s.c.w & 1023u) / 1023.0); c *= select(0.04, 2.6, ph < 0.22) * smoothstep(0.05, 0.2, t); }
  return capsule(vi, s.p.xyz, s.v.xyz, s.m.w * (1.25 - 0.5 * t), c, 1.0);
}
@fragment fn fs(i: QV) -> @location(0) vec4f { return vec4f(i.c * capsuleI(i.l, i.k.x), 0.0); }
`;

// ── Pearl dust before midnight, 색동 paper after it
const WG_DUST = WG_FRAME + /* wgsl */`
struct Mote { p: vec4f, v: vec4f };
@group(1) @binding(0) var<storage, read_write> motes: array<Mote>;
@compute @workgroup_size(128) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= arrayLength(&motes)) { return; }
  var m = motes[i]; let r = rnd3(i); let dt = F.res.z; let t = F.fwd.w; let B = F.e.x; var p = m.p.xyz; var v = m.v.xyz;
  if (m.p.w == 0.0) { let s = rnd3(i + 333333u); p = vec3f((s.x * 2.0 - 1.0) * B, s.y * 2.7, mix(-3.4, 2.1, s.z)); v = vec3f(0.0); m.p.w = 1.0; }
  let paper = r.x < 0.016 * F.d.y;
  let fall = mix(0.045, 0.15, r.y) * select(1.0, 2.1, paper);
  var want = flow(p * 1.5, t) * 0.045 + flow(p * 4.1 + 7.0, t * 2.1) * 0.022 + vec3f(0.0, -fall * F.a.w, 0.0);
  if (paper) { want += vec3f(sin(t * 2.3 + r.z * 40.0), 0.0, cos(t * 1.9 + r.y * 40.0)) * 0.12; }
  v += (want - v) * (1.0 - exp(-dt * select(1.5, 1.15, paper)));
  let d = p - F.c.xyz; let L = max(length(d), 0.05);
  let w = (L - 0.35 - F.b.x * 2.6) * 3.4; v += d / L * exp(-w * w) * F.b.y * dt * 9.0 * exp(-F.b.x * 1.6);   // each second pushes the air
  if (F.c.w > 0.0) { let k = F.c.w / (0.35 + L); v += (-d * k + cross(vec3f(0.0, 0.0, 1.0), d) * k * 0.85) * dt; v *= exp(-dt * 0.7); }
  if (F.d.x > 0.0) { let g3 = rnd3(i + 77777u); v = (vec3f((g3.x * 2.0 - 1.0) * B, g3.y * 2.7, mix(-3.4, 2.1, g3.z)) - p) * select(1.5, 1.15, paper) * F.d.x; }
  p += v * dt;
  if (p.y < 0.0) { p.y += 2.7; p.x = (rnd3(i + u32(t * 60.0) * 31u).x * 2.0 - 1.0) * B; v *= 0.2; } if (p.y > 2.7) { p.y -= 2.7; }
  if (p.x < -B) { p.x += 2.0 * B; } if (p.x > B) { p.x -= 2.0 * B; } if (p.z < -3.4) { p.z += 5.5; } if (p.z > 2.1) { p.z -= 5.5; }
  motes[i] = Mote(vec4f(p, 1.0), vec4f(v, m.v.w));
}
`;
const WG_DDUST = WG_FRAME + /* wgsl */`
struct Mote { p: vec4f, v: vec4f };
@group(1) @binding(0) var<storage, read> motes: array<Mote>;
override FRONT: bool = false;
struct DV { @builtin(position) pos: vec4f, @location(0) l: vec2f, @location(1) @interpolate(flat) c: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) i: u32) -> DV {
  var o: DV; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); let m = motes[i]; let p = m.p.xyz; if ((p.z > 0.12) != FRONT) { return o; }
  let c = F.vp * vec4f(p, 1.0); if (c.w < 0.35 || abs(c.x) > c.w * 1.1 || abs(c.y) > c.w * 1.1) { return o; }
  let r = rnd3(i); let r2 = rnd3(i + 555555u); let t = F.fwd.w; let q = vec2f(select(-1.0, 1.0, (vi & 1u) == 1u), select(-1.0, 1.0, (vi & 2u) == 2u)); let hr = F.res.xy * 0.5;
  let spin = r2.x * TAU + t * (0.8 + r2.y * 2.6); let fades = smoothstep(0.0, 0.12, p.y) * smoothstep(2.7, 2.4, p.y);
  let share = mix(mix(0.17, 0.11, F.a.x), 0.62, F.a.y * F.a.y); let seen = smoothstep(share, share - 0.03, r2.y);
  if (r.x < 0.016 * F.d.y) { // paper
    let s = 0.0085 + 0.007 * r2.z; let u = vec3f(cos(spin), sin(spin * 0.7) * 0.5, sin(spin)); let w = vec3f(-sin(spin * 0.6) * 0.5, cos(spin * 0.9), 0.3);
    let P = p + u * q.x * s + w * q.y * s * 2.1; o.pos = F.vp * vec4f(P, 1.0); o.l = q; let k = u32(r2.y * 9.99);
    let lit = 0.30 + 0.9 * abs(sin(spin * 1.3)) + pow(abs(sin(spin * 1.3 + 0.4)), 24.0) * 2.5; o.c = vec4f(F.pal[k].rgb * lit * fades * mix(1.0, 0.45, smoothstep(0.8, 2.1, p.z)) * smoothstep(0.6, 1.15, c.w), 1.0); return o;
  }
  if (seen <= 0.0) { return o; }
  let size = 0.0013 + 0.0030 * r2.z * r2.z; let rp = size * F.eye.w / c.w * hr.y; let coc = abs(1.0 / c.w - 1.0 / 3.17) * hr.y * 0.020; let R = max(rp + coc, 0.9);
  let gl = pow(abs(sin(spin * 0.8)), 18.0); let e = pow(min(1.0, rp * rp / (R * R)), 0.72);
  let base = mix(vec3f(0.80, 0.90, 1.0), film(r2.x + spin * 0.06), 0.55); let warm = mix(base, vec3f(1.0, 0.74, 0.40), F.a.x * 0.75);
  let sp = length(m.v.xyz); var k = (0.12 + 0.30 * r2.z + 4.2 * gl) * e * fades * seen + sp * 0.35 * e * seen;
  let b = F.vp * vec4f(p - m.v.xyz * 0.022, 1.0); var dv = (c.xy / c.w - b.xy / max(b.w, 0.3)) * hr; let dl = min(length(dv), F.res.y * 0.09); var ax = vec2f(1.0, 0.0); if (dl > 0.5) { ax = normalize(dv); } let ay = vec2f(-ax.y, ax.x); k *= R / (R + dl * 0.30);
  o.pos = vec4f(c.xy / c.w + (ax * (q.x * (R * 1.35 + dl * 0.5) - dl * 0.5) + ay * q.y * R * 1.35) / hr, clamp(c.z / c.w, 0.0, 1.0), 1.0); o.l = q * 1.35; o.c = vec4f(warm * k, select(0.0, 2.0, R > 3.0 && dl < 2.0)); return o;
}
@fragment fn fs(i: DV) -> @location(0) vec4f {
  if (i.c.w == 1.0) { return vec4f(i.c.rgb, 0.0); }
  let d = length(i.l); let s = exp(-2.6 * d * d); let b = smoothstep(1.08, 0.86, d) * (0.55 + 0.45 * d * d); return vec4f(i.c.rgb * select(s, b, i.c.w > 1.5), 0.0);
}
`;

// ── Water: a real 2-D wave equation
const WG_WAVE = /* wgsl */`
struct W { n: vec4f, imp: array<vec4f, 24> };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> U: W;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let sz = vec2i(textureDimensions(src)); let p = vec2i(g.xy); if (p.x >= sz.x || p.y >= sz.y) { return; }
  let c = textureLoad(src, p, 0).xy;
  let l = textureLoad(src, max(p - vec2i(1, 0), vec2i(0)), 0).x; let r = textureLoad(src, min(p + vec2i(1, 0), sz - 1), 0).x;
  let u = textureLoad(src, max(p - vec2i(0, 1), vec2i(0)), 0).x; let d = textureLoad(src, min(p + vec2i(0, 1), sz - 1), 0).x;
  var v = (c.y + (l + r + u + d - 4.0 * c.x) * 0.235) * 0.9962; let w = vec2f((f32(p.x) + 0.5) / f32(sz.x) * 12.0 - 6.0, (f32(p.y) + 0.5) / f32(sz.y) * 12.0 - 9.0);
  for (var i = 0u; i < u32(U.n.x); i++) { let q = w - U.imp[i].xy; let k = dot(q, q) / (U.imp[i].z * U.imp[i].z); if (k < 9.0) { v += U.imp[i].w * (1.0 - k) * exp(-k); } }
  let e = vec2f(f32(min(p.x, sz.x - 1 - p.x)), f32(min(p.y, sz.y - 1 - p.y))); v *= mix(0.90, 1.0, smoothstep(0.0, 24.0, min(e.x, e.y)));
  let h = (c.x + v) * 0.9995; textureStore(dst, p, vec4f(h, v, r - l, d - u));
}
`;
const WG_FULL = /* wgsl */`
struct FV { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> FV { var o: FV; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o; }
`;
const WG_WATER = WG_FRAME + WG_FULL + /* wgsl */`
@group(1) @binding(0) var refl: texture_2d<f32>;
@group(1) @binding(1) var wave: texture_2d<f32>;
@group(1) @binding(2) var smp: sampler;
@fragment fn fs(i: FV) -> @location(0) vec4f {
  let ndc = vec2f(i.uv.x * 2.0 - 1.0, 1.0 - i.uv.y * 2.0);
  let dir = F.fwd.xyz + F.right.xyz * (ndc.x * F.right.w / F.eye.w) + F.up.xyz * ((ndc.y - F.up.w) / F.eye.w);
  if (dir.y > -0.0015) { return vec4f(0.0); }
  let t = -F.eye.y / dir.y; let P = F.eye.xyz + dir * t; let T = F.fwd.w; let liv = F.d.z;
  let uv = vec2f((P.x + 6.0) / 12.0, (P.z + 9.0) / 12.0); let inb = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  let g = textureSampleLevel(wave, smp, uv, 0.0).zw * inb;
  // long swells and fine chop; nearly still before midnight, alive after it
  let q = P.xz; var mic = vec2f(cos(q.x * 5.1 + q.y * 2.3 + T * 0.9), cos(q.y * 6.3 - q.x * 1.7 + T * 1.1)) * 0.5 + vec2f(cos(q.x * 13.7 - T * 1.9 + q.y * 6.1), cos(q.y * 17.1 + T * 2.3 + q.x * 4.0)) * 0.35 + vec2f(cos(q.x * 31.0 + T * 3.1), cos(q.y * 37.0 - T * 3.7 + q.x * 9.0)) * 0.18;
  mic *= mix(0.0016, 0.0110, liv); let s = g * 3.6 + mic; let near = 1.0 / (0.55 + 0.45 * t);
  let off = vec2f(s.x * 0.55, s.y * 0.95 + abs(s.y) * 0.3) * near;
  var c = vec3f(0.0); let rough = mix(0.0035, 0.012, liv) * (1.0 + 2.2 * clamp(i.uv.y - 0.6, 0.0, 1.0));
  for (var k = 0; k < 7; k++) { let f = f32(k) - 3.0; let w = array<f32, 4>(0.28, 0.21, 0.11, 0.04)[u32(abs(f))]; c += textureSampleLevel(refl, smp, clamp(i.uv + off + vec2f(off.x * f * 0.25, f * rough), vec2f(0.001), vec2f(0.999)), 0.0).rgb * w; }
  let vd = normalize(dir); let fr = 0.10 + 0.80 * pow(1.0 - clamp(-vd.y, 0.0, 1.0), 3.2);
  let N = normalize(vec3f(-s.x * 3.0, 1.0, -s.y * 3.0)); let R = reflect(vd, N); // ripples catch the light
  let gl = pow(max(dot(R, normalize(vec3f(sin(T * 0.37) * 0.8, 0.55, -1.0))), 0.0), 60.0) * min(1.0, dot(g, g) * 900.0);
  c = c * fr + mix(vec3f(0.75, 0.88, 1.0), film(P.x * 0.4 + P.z * 0.6), 0.6) * gl * 0.55 * near;
  for (var j = 0; j < 4; j++) { let d = F.lp[j].xyz - P; c += F.lc[j].rgb * pow(max(dot(R, normalize(d)), 0.0), 140.0) * 0.18; }
  return vec4f(c * smoothstep(0.0015, 0.02, -dir.y), 0.0);
}
`;

// ── Compositing, bloom, projector output
const WG_COMP = WG_FULL + /* wgsl */`
@group(0) @binding(0) var back: texture_2d<f32>;
@group(0) @binding(1) var ink: texture_2d<f32>;
@fragment fn fs(i: FV) -> @location(0) vec4f { let p = vec2i(i.pos.xy); let s = textureLoad(ink, p, 0); return vec4f(textureLoad(back, p, 0).rgb * (1.0 - clamp(s.a, 0.0, 1.0)) + s.rgb, 1.0); }
`;
const WG_DOWN = WG_FULL + /* wgsl */`
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
override FIRST: bool = false;
fn q(uv: vec2f) -> vec3f { return textureSampleLevel(t, s, uv, 0.0).rgb; }
fn kw(c: vec3f) -> f32 { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.35); }
@fragment fn fs(i: FV) -> @location(0) vec4f {
  let d = 1.0 / vec2f(textureDimensions(t)); let u = i.uv;
  let a = q(u + d * vec2f(-2.0, -2.0)); let b = q(u + d * vec2f(0.0, -2.0)); let c = q(u + d * vec2f(2.0, -2.0));
  let e = q(u + d * vec2f(-2.0, 0.0)); let f = q(u); let g = q(u + d * vec2f(2.0, 0.0));
  let h = q(u + d * vec2f(-2.0, 2.0)); let j = q(u + d * vec2f(0.0, 2.0)); let k = q(u + d * vec2f(2.0, 2.0));
  let l = q(u + d * vec2f(-1.0, -1.0)); let m = q(u + d * vec2f(1.0, -1.0)); let n = q(u + d * vec2f(-1.0, 1.0)); let o = q(u + d * vec2f(1.0, 1.0));
  let A = (l + m + n + o) * 0.25; let B = (a + b + e + f) * 0.25; let C = (b + c + f + g) * 0.25; let D = (e + f + h + j) * 0.25; let G = (f + g + j + k) * 0.25;
  if (FIRST) { let w = vec4f(kw(B), kw(C), kw(D), kw(G)) * 0.125; let wa = kw(A) * 0.5; return vec4f((A * wa + B * w.x + C * w.y + D * w.z + G * w.w) / (wa + w.x + w.y + w.z + w.w), 1.0); }
  return vec4f(A * 0.5 + (B + C + D + G) * 0.125, 1.0);
}
`;
const WG_UP = WG_FULL + /* wgsl */`
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@fragment fn fs(i: FV) -> @location(0) vec4f {
  let d = 1.0 / vec2f(textureDimensions(t)); var c = textureSampleLevel(t, s, i.uv, 0.0).rgb * 4.0;
  c += (textureSampleLevel(t, s, i.uv + d * vec2f(1.0, 0.0), 0.0).rgb + textureSampleLevel(t, s, i.uv - d * vec2f(1.0, 0.0), 0.0).rgb + textureSampleLevel(t, s, i.uv + d * vec2f(0.0, 1.0), 0.0).rgb + textureSampleLevel(t, s, i.uv - d * vec2f(0.0, 1.0), 0.0).rgb) * 2.0;
  c += textureSampleLevel(t, s, i.uv + d, 0.0).rgb + textureSampleLevel(t, s, i.uv - d, 0.0).rgb + textureSampleLevel(t, s, i.uv + d * vec2f(1.0, -1.0), 0.0).rgb + textureSampleLevel(t, s, i.uv + d * vec2f(-1.0, 1.0), 0.0).rgb;
  return vec4f(c / 16.0, 1.0);
}
`;
const WG_POST = WG_FULL + /* wgsl */`
struct Post { h0: vec4f, h1: vec4f, h2: vec4f, a: vec4f, b: vec4f, c: vec4f };
// a: exposure, bloom, edge feather, flash | b: shock radius, shock strength, centre xy | c: aspect, rays, time, grid
@group(0) @binding(0) var hdr: texture_2d<f32>;
@group(0) @binding(1) var blm: texture_2d<f32>;
@group(0) @binding(2) var s: sampler;
@group(0) @binding(3) var<uniform> P: Post;
fn hash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
@fragment fn fs(i: FV) -> @location(0) vec4f {
  let h = vec3f(dot(P.h0.xyz, vec3f(i.uv, 1.0)), dot(P.h1.xyz, vec3f(i.uv, 1.0)), dot(P.h2.xyz, vec3f(i.uv, 1.0)));
  var uv = h.xy / h.z; let fw = fwidth(uv) + 1e-6; let edge = min(uv, 1.0 - uv);
  let cov = clamp(edge.x / fw.x + 0.5, 0.0, 1.0) * clamp(edge.y / fw.y + 0.5, 0.0, 1.0) * step(0.0, h.z);
  let ce = P.b.zw; var d = (uv - ce) * vec2f(P.c.x, 1.0); let r = length(d);
  if (P.b.y > 0.0) { let w = (r - P.b.x) * 7.0; uv -= d / max(r, 0.001) * exp(-w * w) * P.b.y * smoothstep(0.02, 0.16, r) / vec2f(P.c.x, 1.0); }
  var c = textureSampleLevel(hdr, s, uv, 0.0).rgb + textureSampleLevel(blm, s, uv, 0.0).rgb * P.a.y;
  if (P.c.y > 0.01) { var g = vec3f(0.0); let j = hash(i.pos.xy + P.c.z); for (var k = 0; k < 18; k++) { let f = (f32(k) + j) / 18.0; g += textureSampleLevel(blm, s, mix(uv, ce, f * 0.75), 0.0).rgb * (1.0 - f); } c += g / 18.0 * P.c.y * 0.8; }
  c += vec3f(1.0, 0.94, 0.86) * P.a.w * P.a.w * 1.5 * exp(-r * r * 1.5);
  c = max(c - 0.0045, vec3f(0.0)) * P.a.x;
  // filmic shoulder that keeps hue until the core burns white
  let m = max(c.r, max(c.g, c.b)); c = mix(c, vec3f(m), smoothstep(2.5, 14.0, m) * 0.55); let mm = max(c.r, max(c.g, max(c.b, 1e-5))); c = mix(c / mm * (1.0 - exp(-mm * 1.12)), 1.0 - exp(-c * 1.12), 0.45);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
  let f = max(P.a.z, 0.0001); c *= smoothstep(0.0, f, edge.x * P.c.x) * smoothstep(0.0, f, edge.y) * cov;
  c = pow(c, vec3f(1.0 / 2.2)); let n = hash(i.pos.xy + fract(P.c.z) * 61.0) + hash(i.pos.xy * 1.7 + 19.0 + fract(P.c.z) * 37.0) - 1.0;
  c = select(c, c + n / 255.0, c > vec3f(0.002));
  if (P.c.w > 0.5) { // alignment grid while the picture is being fitted to the wall
    let gr = abs(fract(uv * vec2f(16.0, 9.0) + 0.5) - 0.5) / fwidth(uv * vec2f(16.0, 9.0)); let ln = 1.0 - min(min(gr.x, gr.y), 1.0); let bd = 1.0 - smoothstep(1.0, 3.0, min(edge.x / fw.x, edge.y / fw.y));
    c = mix(c * 0.35, vec3f(0.75, 0.86, 1.0), max(ln * 0.45, bd) * cov);
  }
  return vec4f(c, 1.0);
}
`;
