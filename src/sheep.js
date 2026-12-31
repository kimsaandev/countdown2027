// ─────────────────────────────────────────────────────────────────────────────
// sheep.js: 2027 is 정미년, the year of the red sheep. One hops across the
// numerals every minute while we wait (counting sheep), and comes back red after
// midnight. Built from the same strands: curls of wool, a ram's horn, four legs.
// Local space: facing right, y up, hooves at 0, about 1 tall.
// ─────────────────────────────────────────────────────────────────────────────
const SHEEP = (() => {
  const curve = f => { // f(t) → [x, y, nx, ny]
    const o = new Float32Array(S_STROKE * PF); let u = 0, px, py;
    for (let i = 0; i < S_STROKE; i++) { const q = f(i / (S_STROKE - 1)); if (i) u += Math.hypot(q[0] - px, q[1] - py); [px, py] = q; o.set([q[0], q[1], 0, u, q[2], q[3], 0, 1], i * PF); }
    return o;
  };
  const spiral = (cx, cy, R, turns, a0, dir, rin) => curve(t => { const r = R * mix(1, rin, Math.pow(t, .85)), a = a0 + dir * turns * TAU * t; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; });
  // A band from the centre to an outline: a filled black shape that hides what is behind.
  const fill = (cx, cy, out) => curve(t => { const [x, y] = out(t * TAU), dx = (x - cx) * .5, dy = (y - cy) * .5; return [cx + dx, cy + dy, dx, dy]; });
  const curls = [], put = (cx, cy, R, i) => curls.push({ s: spiral(cx, cy, R, 1.55, Math.atan2(cy - .6, cx) + (i % 2 ? .6 : -.6), i % 2 ? -1 : 1, .16), f: fill(cx, cy, a => [cx + Math.cos(a) * R * 1.06, cy + Math.sin(a) * R * 1.06]), z: .006 * i });
  const ring = [[0, 1], [1, 1], [8, 1], [2, 1], [7, 1], [3, 1], [6, 1], [4, 1], [5, 1]];
  ring.forEach(([k], i) => { const a = Math.PI * .5 + k / 9 * TAU; put(Math.cos(a) * .285, .60 + Math.sin(a) * .15, .142, i); });
  put(-.115, .60, .135, 9); put(.115, .61, .135, 10);
  // face: a pear leaning forward
  const hx = .505, hy = .665, ax = [.62, -.785], pf = a => { const c = Math.cos(a), s = Math.sin(a), w = .078 - .020 * c; return [hx + ax[0] * c * .135 - ax[1] * s * w, hy + ax[1] * c * .135 + ax[0] * s * w]; };
  const face = curve(t => { const a = t * TAU, p = pf(a), q = pf(a + .01), tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty); return [p[0], p[1], ty / l, -tx / l]; });
  const line = (x0, y0, x1, y1) => { const l = Math.hypot(x1 - x0, y1 - y0); return curve(t => [mix(x0, x1, t), mix(y0, y1, t), (y1 - y0) / l, -(x1 - x0) / l]); };
  return { curls, body: fill(0, .6, a => [Math.cos(a) * .36, .6 + Math.sin(a) * .22]), face, faceFill: fill(hx, hy, pf), eye: line(.522, .672, .54, .66), ear: line(.425, .735, .315, .665), horn: spiral(.405, .765, .135, 1.42, 1.0, 1, .14), hornFill: fill(.405, .765, a => [.405 + Math.cos(a) * .15, .765 + Math.sin(a) * .15]), tail: spiral(-.43, .66, .075, 1.2, 2.4, 1, .2) };
})();

// Hop keyframes: [phase, pitch, front hip, front knee, hind hip, hind hock]
const HOP = [[0, .05, -.25, -.25, .30, -.85], [.16, .32, .55, -1.55, -.75, -.10], [.5, .02, 1.05, -.55, -1.05, -.25], [.8, -.24, .62, -.10, -.35, -.95], [1, .05, -.25, -.25, .30, -.85]];
function hopPose(p) {
  let i = 0; while (i < HOP.length - 2 && p > HOP[i + 1][0]) i++;
  const a = HOP[i], b = HOP[i + 1], t = sstep(a[0], b[0], p); return a.map((v, k) => mix(v, b[k], t));
}

Object.assign(Show.prototype, {
  sheepRun(t, red) {
    const src = red ? this.year : ['H1', 'H0', 'M1', 'M0', 'S1', 'S0'].map(r => this.slots[r]).filter(s => s.on), H = src[0].S, top = .05 + H;
    const size = red ? .37 : H < .8 ? .42 : .30, pts = [{ x: -this.aspect * 1.12 - .35, y: top * .45 }];
    src.forEach(s => pts.push({ x: s.X, y: top, slot: s })); pts.push({ x: this.aspect * 1.12 + .4, y: top * .35 });
    this.sheep = { t0: t, red, size, pts, i: 0, T: pts.map((p, k) => k === 0 || k === pts.length - 2 ? .62 : .5), th: t };
  },
  stepSheep(t, dt) {
    const S = this.sheep; let p = (t - S.th) / S.T[S.i];
    if (p >= 1) {
      S.th += S.T[S.i]; S.i++; p = Math.max(0, (t - S.th) / (S.T[S.i] || 1)); const c = S.pts[S.i];
      if (S.i >= S.pts.length - 1) { this.sheep = null; return; }
      c.slot.bv -= 1.25; fr.waves.push([c.x, .12, .2, -.055]); this.sound?.hop(S.i, S.red);
      const h = [c.x + S.size * .1, c.y + .012, .06];
      fr.emits.push({ shape: SH.CONE, flags: FLAG.FREE | FLAG.GLITTER, count: S.red ? 900 : 420, p: h, v: [.12, .1, .08], speed: .75, jitter: .8, life: .9, lifeVar: .8, drag: 2.2, grav: .9, trail: 0, size: .0032, a: S.red ? SAEK[(S.i * 3) % 10] : PEARL, ia: S.red ? 4 : 1.6, b: S.red ? GOLD : PEARL, ib: .8 });
    }
    for (const q of S.pts) if (q.slot && q.slot.on) { q.x = q.slot.x; q.y = q.slot.y + q.slot.s; }
    const a = S.pts[S.i], b = S.pts[S.i + 1], ay = a.y + (a.slot ? a.slot.by : 0), h = .13 + .10 * Math.abs(b.x - a.x);
    this.drawSheep(t, mix(a.x, b.x, p), mix(ay, b.y, p) + 4 * h * p * (1 - p), S.size, p, S.red);
  },
  drawSheep(t, X, Y, sz, p, red) {
    const k = hopPose(clamp(p)), c = Math.cos(k[1]), s = Math.sin(k[1]), P = fr.paths, squash = 1 - .10 * Math.exp(-Math.pow(p * 9, 2)) - .06 * Math.exp(-Math.pow((1 - p) * 9, 2));
    const put = (src, z) => { // rotate about the body, squash, place
      const base = fr.pn; if (base + S_STROKE > MAX_SAMPLES) return -1;
      for (let i = 0; i < S_STROKE; i++) {
        const q = i * PF, w = (base + i) * PF, x = src[q], y = (src[q + 1] - .6), nx = src[q + 4], ny = src[q + 5];
        P[w] = X + (x * c - y * s) * sz; P[w + 1] = Y + (.6 + x * s + y * c) * squash * sz; P[w + 2] = z * sz; P[w + 3] = src[q + 3] * sz;
        P[w + 4] = nx * c - ny * s; P[w + 5] = nx * s + ny * c; P[w + 6] = 0; P[w + 7] = 1;
      }
      fr.pn += S_STROKE; return base;
    };
    const rib = (src, z, W, N, seed, col, amt, a = 1, band = true) => {
      const b = put(src, z); if (b < 0) return;
      if (band) pushStrand(S_STROKE, b, 0, W * .5 * sz, 0, [0, 0, 0], 0, 0, 1, 0, a, KIND_BAND, -1);
      for (let j = 0; j < N; j++) pushStrand(S_STROKE, b, (j - (N - 1) / 2) * W / N * sz, .44 * W / N * sz, seed + j * 2.7, col[j % col.length], amt, 0, 1, .6, a, KIND_STRAND, -1);
    };
    const solid = (src, z) => { const b = put(src, z); if (b >= 0) pushStrand(S_STROKE, b, 0, sz, 0, [0, 0, 0], 0, 0, 1, 0, 1, KIND_BAND, -1); };
    const leg = (hx, hip, knee, z, seed, a) => {
      const hy = .47, L1 = .215, L2 = .255, kx = hx + Math.sin(hip) * L1, ky = hy - Math.cos(hip) * L1, a2 = hip + knee, fx = kx + Math.sin(a2) * L2, fy = ky - Math.cos(a2) * L2;
      rib(buildPath([{ p: [[hx, hy], [kx, ky, .045], [fx, fy]] }], S_STROKE), z, .062, 2, seed, red ? [GOLD, SAEK[3]] : [PEARL], red ? .85 : 0, a);
    };
    const j = Math.sin(t * 9) * .05;
    leg(.25, k[2] + .16, k[3], -.17, 3, .75); leg(-.17, k[4] + .18, k[5], -.17, 5, .75);
    rib(SHEEP.tail, -.10, .045, 2, 9, red ? [SAEK[0], SAEK[4]] : [PEARL], red);
    solid(SHEEP.body, -.03);
    SHEEP.curls.forEach((q, i) => { solid(q.f, q.z); rib(q.s, q.z + .003, .052, 2, 11 + i * 1.3, red ? (i % 3 === 1 ? [SAEK[4], SAEK[3]] : [SAEK[0], SAEK[0]]) : [PEARL], red ? 1 : 0, 1, false); });
    leg(.19, k[2] - .08 + j, k[3], .10, 7, 1); leg(-.23, k[4] - .08 - j, k[5], .10, 8, 1);
    solid(SHEEP.faceFill, .115); rib(SHEEP.face, .12, .040, 2, 31, [PEARL], 0, 1, false); rib(SHEEP.eye, .13, .030, 1, 33, [red ? SAEK[0] : PEARL], red ? 1 : 0, 1, false);
    rib(SHEEP.ear, .135, .058, 2, 35, red ? [SAEK[4], SAEK[3]] : [PEARL], red ? .9 : 0);
    solid(SHEEP.hornFill, .15); rib(SHEEP.horn, .16, .078, 3, 37, red ? [GOLD, SAEK[1], GOLD] : [PEARL], red ? 1 : 0, 1, false);
  },
});
