// ─────────────────────────────────────────────────────────────────────────────
// glyphs.js: the ribbon typeface. Every glyph is a centreline made of straight
// lines and fillets; the renderer lays parallel strands of mother-of-pearl on it.
// No font files, so the show looks identical on any machine, offline.
// Glyph space: x right, y down, height 0..1.
// ─────────────────────────────────────────────────────────────────────────────
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOutExpo = t => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutBack = (t, s = 1.4) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);

const S_DIGIT = 128;   // samples along a digit path (digits morph into each other)
const S_STROKE = 48;   // samples along a letter / sheep stroke
const PF = 8;          // floats per path sample: x y z u | nx ny nz vis

// Polyline with a fillet radius on interior points → line / arc segments.
function segments(pts) {
  const segs = []; let cur = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], r = p[2] || 0, last = i === pts.length - 1;
    const dx = p[0] - cur[0], dy = p[1] - cur[1], dl = Math.hypot(dx, dy) || 1e-6;
    const d1 = [dx / dl, dy / dl];
    if (last || !r) { if (dl > 1e-5) segs.push({ L: dl, a: cur, d: d1 }); cur = [p[0], p[1]]; continue; }
    const n = pts[i + 1], ex = n[0] - p[0], ey = n[1] - p[1], el = Math.hypot(ex, ey) || 1e-6;
    const d2 = [ex / el, ey / el];
    const turn = Math.acos(clamp(d1[0] * d2[0] + d1[1] * d2[1], -1, 1));
    const tl = r * Math.tan(turn / 2);
    const a = [p[0] - d1[0] * tl, p[1] - d1[1] * tl], b = [p[0] + d2[0] * tl, p[1] + d2[1] * tl];
    const sg = Math.sign(d1[0] * d2[1] - d1[1] * d2[0]) || 1;
    const len = dl - tl;
    if (len > 1e-5) segs.push({ L: len, a: cur, d: d1 });
    const c = [a[0] - d1[1] * r * sg, a[1] + d1[0] * r * sg];
    segs.push({ L: r * turn, c, r, a0: Math.atan2(a[1] - c[1], a[0] - c[0]), da: sg * turn, sg });
    cur = b;
  }
  return segs;
}
function evalSeg(s, t) { // → [x, y, nx, ny]; normal is to the left of travel
  if (s.c) {
    const a = s.a0 + s.da * t, cx = Math.cos(a), cy = Math.sin(a);
    const tx = -cy * s.sg, ty = cx * s.sg;
    return [s.c[0] + cx * s.r, s.c[1] + cy * s.r, ty, -tx];
  }
  return [s.a[0] + s.d[0] * s.L * t, s.a[1] + s.d[1] * s.L * t, s.d[1], -s.d[0]];
}

// strokes: [{p: points, z}] → Float32Array(S*8). Several strokes share one path
// through invisible jumps, so every digit can morph into every other one.
function buildPath(strokes, S) {
  const out = new Float32Array(S * PF);
  const st = strokes.map(s => { const g = segments(s.p); return { g, z: s.z || 0, w: g.reduce((a, q) => a + q.L + (q.c ? .05 * Math.abs(q.da) : 0), 0) }; });
  const total = st.reduce((a, s) => a + s.w, 0);
  const usable = S - 2 * (st.length - 1);
  let left = usable, i = 0, u = 0;
  const put = (x, y, z, u, nx, ny, v) => { out.set([x, y, z, u, nx, ny, 0, v], i * PF); i++; };
  st.forEach((s, k) => {
    const n = k === st.length - 1 ? left : Math.max(4, Math.round(usable * s.w / total)); left -= n;
    let first, lastv, uu = u;
    for (let j = 0; j < n; j++) {
      let w = s.w * j / (n - 1), q = 0;
      const W = g => g.L + (g.c ? .05 * Math.abs(g.da) : 0);
      uu = u;
      while (q < s.g.length - 1 && w > W(s.g[q])) { w -= W(s.g[q]); uu += s.g[q].L; q++; }
      const t = clamp(w / W(s.g[q])), e = evalSeg(s.g[q], t);
      const v = [e[0], e[1], s.z, uu + s.g[q].L * t, e[2], e[3]];
      if (j === 0) { first = v; if (k > 0) put(...v, 0); }
      put(...v, 1); lastv = v;
    }
    u = lastv[3];
    if (k < st.length - 1) put(...lastv, 0);
  });
  return out;
}

// ── Digits. Cell .66 wide, ribbon .21 wide, so centrelines live in .105 … .555
const RW = .21, DW = .66;
const _L = .105, _R = .555, _T = .105, _B = .895, _C = .33;
const DIGIT_DEF = {
  0: [{ p: [[_L, .5], [_L, _T, .225], [_R, _T, .225], [_R, _B, .225], [_L, _B, .225], [_L, .5]] }],
  1: [{ p: [[.115, .245], [.415, -.062, .12], [.415, 1]] }],
  2: [{ p: [[_L, .345], [_L, _T, .225], [_R, _T, .225], [_R, .47, .20], [-.125, _B, .112], [_R + .03, _B]] }],
  3: [{ p: [[_L, .31], [_L, _T, .19], [_R - .012, _T, .19], [_R - .012, .485, .19], [.25, .485]] },
      { p: [[.25, .485], [_R, .485, .205], [_R, _B, .205], [_L, _B, .205], [_L, .68]], z: -.034 }],
  4: [{ p: [[.32, .02], [.032, .675, .115], [.645, .675]], z: -.034 }, { p: [[.44, .36], [.44, 1]] }],
  5: [{ p: [[_R - .01, _T], [_L, _T, .115], [_L, .43, .115], [_R, .43, .23], [_R, _B, .225], [_L, _B, .225], [_L, .665]] }],
  6: [{ p: [[_R - .005, .335], [_R - .005, _T, .22], [_L, _T, .22], [_L, _B, .225], [_R, _B, .225], [_R, .42, .215], [_L + .11, .42]] }],
  7: [{ p: [[.035, _T], [.655, _T, .115], [.225, 1]] }],
  8: [{ p: [[_C, .47], [.532, .47, .182], [.532, _T, .182], [.128, _T, .182], [.128, .47, .182], [_C, .47]] },
      { p: [[_C, .47], [_R, .47, .212], [_R, _B, .212], [_L, _B, .212], [_L, .47, .212], [_C, .47]], z: -.034 }],
};
DIGIT_DEF[9] = [{ p: DIGIT_DEF[6][0].p.map(q => [DW - q[0], 1 - q[1], q[2]]).reverse() }];
const DIGITS = {}; for (const k in DIGIT_DEF) DIGITS[k] = buildPath(DIGIT_DEF[k], S_DIGIT);
DIGITS[':'] = buildPath([{ p: [[.04, .33], [.16, .33]] }, { p: [[.04, .72], [.16, .72]] }], S_DIGIT);
const CW = .20;        // colon cell

// ── Capitals, drawn with the same ribbon
const _l = .1, _r = .52, _m = .31, _t = .1, _b = .9;
const LATIN = {
  A: [.62, [[_l, 1], [_l, _t, .21], [_r, _t, .21], [_r, 1]], [[_l + .1, .63], [_r - .1, .63]]],
  B: [.62, [[_l, 1], [_l, _t, .11], [_r - .03, _t, .18], [_r - .03, .47, .18], [_l + .1, .47]], [[_l, .8], [_l, _b, .11], [_r, _b, .2], [_r, .47, .2], [_l + .1, .47]]],
  C: [.62, [[_r, .33], [_r, _t, .21], [_l, _t, .21], [_l, _b, .21], [_r, _b, .21], [_r, .67]]],
  D: [.62, [[_l, .5], [_l, _t, .11], [_r, _t, .21], [_r, _b, .21], [_l, _b, .11], [_l, .5]]],
  E: [.6, [[_r, _t], [_l, _t, .2], [_l, _b, .2], [_r, _b]], [[_l + .1, .5], [_r - .04, .5]]],
  F: [.58, [[_r, _t], [_l, _t, .2], [_l, 1]], [[_l + .1, .52], [_r - .04, .52]]],
  G: [.64, [[_r, .32], [_r, _t, .21], [_l, _t, .21], [_l, _b, .21], [_r, _b, .21], [_r, .54, .11], [_m, .54]]],
  H: [.62, [[_l, 0], [_l, 1]], [[_r, 0], [_r, 1]], [[_l + .1, .5], [_r - .1, .5]]],
  I: [.2, [[.1, 0], [.1, 1]]],
  J: [.6, [[_r, 0], [_r, _b, .21], [_l, _b, .21], [_l, .66]]],
  K: [.62, [[_l, 0], [_l, 1]], [[_r, 0], [_r, .5, .2], [_l + .1, .5]], [[_m - .06, .5], [_r, .5, .2], [_r, 1]]],
  L: [.58, [[_l, 0], [_l, _b, .15], [_r, _b]]],
  M: [.94, [[_l, 1], [_l, _t, .18], [.47, _t, .18], [.47, .8]], [[.47, .4], [.47, _t, .18], [.84, _t, .18], [.84, 1]]],
  N: [.62, [[_l, 1], [_l, _t, .11], [_r, _t, .21], [_r, 1]]],
  O: [.62, [[_l, .5], [_l, _t, .21], [_r, _t, .21], [_r, _b, .21], [_l, _b, .21], [_l, .5]]],
  P: [.62, [[_l, 1], [_l, _t, .11], [_r, _t, .2], [_r, .6, .2], [_l + .1, .6]]],
  Q: [.62, [[_l, .5], [_l, _t, .21], [_r, _t, .21], [_r, _b, .21], [_l, _b, .21], [_l, .5]], [[_m, .68], [_r + .04, 1]]],
  R: [.62, [[_l, 1], [_l, _t, .11], [_r, _t, .2], [_r, .57, .2], [_l + .1, .57]], [[_m - .02, .57], [_r, .57, .17], [_r, 1]]],
  S: [.62, [[_r, .3], [_r, _t, .2], [_l, _t, .2], [_l, .5, .2], [_r, .5, .2], [_r, _b, .2], [_l, _b, .2], [_l, .7]]],
  T: [.6, [[.02, _t], [.58, _t]], [[.3, .2], [.3, 1]]],
  U: [.62, [[_l, 0], [_l, _b, .21], [_r, _b, .21], [_r, 0]]],
  V: [.62, [[_l, 0], [_l, .55, .3], [_m, 1.1, .11], [_r, .55, .3], [_r, 0]]],
  W: [.94, [[_l, 0], [_l, _b, .18], [.47, _b, .18], [.47, .2]], [[.47, .6], [.47, _b, .18], [.84, _b, .18], [.84, 0]]],
  X: [.62, [[_l, 0], [_l, .5, .22], [_r, .5, .22], [_r, 1]], [[_r, 0], [_r, .5, .22], [_l, .5, .22], [_l, 1]]],
  Y: [.62, [[_l, 0], [_l, .56, .21], [_r, .56, .21], [_r, 0]], [[_m, .66], [_m, 1]]],
  Z: [.62, [[_l - .04, _t], [_r + .12, _t, .11], [_l - .12, _b, .11], [_r + .04, _b]]],
  '!': [.2, [[.1, 0], [.1, .68]], [[.1, .86], [.1, 1]]],
  '.': [.2, [[.1, .86], [.1, 1]]], ',': [.2, [[.1, .86], [.1, 1.12]]], '-': [.42, [[.06, .52], [.36, .52]]],
  '~': [.7, [[.06, .58], [.16, .42, .1], [.35, .42, .1], [.35, .6, .1], [.54, .6, .1], [.64, .44]]],
  '♥': [.8, [[.4, .3], [.4, .12, .14], [.1, .12, .14], [.1, .5, .3], [.4, .95, .08], [.7, .5, .3], [.7, .12, .14], [.4, .12, .14], [.4, .3]]],
};

// ── Hangul: syllables composed from jamo strokes. Unit box, ribbon .09 wide.
const HW = .09;
const JC = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JV = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JF = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const DOUBLE = { 'ㄲ': 'ㄱㄱ', 'ㄸ': 'ㄷㄷ', 'ㅃ': 'ㅂㅂ', 'ㅆ': 'ㅅㅅ', 'ㅉ': 'ㅈㅈ' };
function consonant(c, x0, y0, x1, y1) {
  if (DOUBLE[c] || c.length > 1) {
    const s = DOUBLE[c] || c, g = HW * 1.05 + (x1 - x0) * .06, w = (x1 - x0 - g) / 2;
    return [...consonant(s[0], x0, y0, x0 + w, y1), ...consonant(s[1], x1 - w, y0, x1, y1)];
  }
  const w = x1 - x0, h = y1 - y0, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, q = HW * .5 + .012;
  const r = Math.min(.085, h / 2 - .001, w / 2 - .001);
  const siot = (ya) => { const k = y1 - ya; return [[[xm, ya], [xm, ya + k * .34, .16], [x0, y1]], [[xm + .01, ya + k * .36], [x1, y1]]]; };
  switch (c) {
    case 'ㄱ': return [[[x0, y0], [x1, y0, r], [x1 - w * .06, y1]]];
    case 'ㄴ': return [[[x0, y0], [x0, y1, r], [x1, y1]]];
    case 'ㄷ': return [[[x1, y0], [x0, y0, r], [x0, y1, r], [x1, y1]]];
    case 'ㄹ': { const k = Math.min(.075, h / 4 - .001); return [[[x0, y0], [x1, y0, k], [x1, ym, k], [x0, ym, k], [x0, y1, k], [x1, y1]]]; }
    case 'ㅁ': return [[[x0, ym], [x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r], [x0, ym]]];
    case 'ㅂ': return [[[x0, y0 - .01], [x0, y1, r], [x1, y1, r], [x1, y0 - .01]], [[x0 + q, y0 + h * .46], [x1 - q, y0 + h * .46]]];
    case 'ㅅ': return siot(y0);
    case 'ㅇ': { const R = Math.min(w, h) / 2; return [[[xm, ym - R], [xm + R, ym - R, R], [xm + R, ym + R, R], [xm - R, ym + R, R], [xm - R, ym - R, R], [xm, ym - R]]]; }
    case 'ㅈ': return [[[x0, y0], [x1, y0]], ...siot(y0 + .02).map((s, i) => i ? s : s)];
    case 'ㅊ': { const d = Math.max(HW * 1.25, h * .2); return [[[xm - .07, y0], [xm + .07, y0]], [[x0, y0 + d], [x1, y0 + d]], ...siot(y0 + d + .02)]; }
    case 'ㅋ': return [[[x0, y0], [x1, y0, r], [x1 - w * .06, y1]], [[x0, ym], [x1 - q, ym]]];
    case 'ㅌ': return [[[x1, y0], [x0, y0, r], [x0, y1, r], [x1, y1]], [[x0 + q, ym], [x1, ym]]];
    case 'ㅍ': return [[[x0, y0], [x1, y0]], [[x0 + w * .28, y0 + q], [x0 + w * .28, y1 - q]], [[x1 - w * .28, y0 + q], [x1 - w * .28, y1 - q]], [[x0, y1], [x1, y1]]];
    case 'ㅎ': { const d = Math.max(HW * 1.16, h * .19), top = y0 + d + HW * 1.12, R = Math.min(w * .46, (y1 - top) / 2), cy = y1 - R;
      return [[[xm - .065, y0], [xm + .065, y0]], [[x0, y0 + d], [x1, y0 + d]], [[xm, cy - R], [xm + R, cy - R, R], [xm + R, cy + R, R], [xm - R, cy + R, R], [xm - R, cy - R, R], [xm, cy - R]]]; }
  }
  return [];
}
function syllable(ch) {
  const n = ch.charCodeAt(0) - 0xAC00; if (n < 0 || n > 11171) return null;
  const ci = JC[Math.floor(n / 588)], v = JV[Math.floor(n % 588 / 28)], f = JF[n % 28];
  const out = [], q = HW * .5 + .012, fin = !!f;
  const VERT = { 'ㅏ': [1, 1], 'ㅑ': [1, 2], 'ㅐ': [2, 1], 'ㅒ': [2, 2], 'ㅓ': [1, -1], 'ㅕ': [1, -2], 'ㅔ': [2, -1], 'ㅖ': [2, -2], 'ㅣ': [1, 0] };
  const HORZ = { 'ㅗ': [1, 1], 'ㅛ': [2, 1], 'ㅜ': [1, -1], 'ㅠ': [2, -1], 'ㅡ': [0, 0] };
  const COMP = { 'ㅘ': 'ㅗㅏ', 'ㅙ': 'ㅗㅐ', 'ㅚ': 'ㅗㅣ', 'ㅝ': 'ㅜㅓ', 'ㅞ': 'ㅜㅔ', 'ㅟ': 'ㅜㅣ', 'ㅢ': 'ㅡㅣ' };
  const vert = (k, y0, y1, xr) => { // stems at the right; returns the left limit used
    const [stems, t] = VERT[k], ym = (y0 + y1) / 2 - .02, dy = (y1 - y0) * .13;
    if (stems === 2) {
      const xa = xr - .245, xb = xr;
      if (t > 0) { out.push([[xa, y0], [xa, y1]]); (t === 2 ? [ym - dy, ym + dy] : [ym]).forEach(y => out.push([[xa + q, y], [xb - q, y]])); out.push([[xb, y0], [xb, y1]]); return xa; }
      (t === -2 ? [ym - dy, ym + dy] : [ym]).forEach(y => out.push([[xa - .17, y], [xa - q, y]])); out.push([[xa, y0], [xa, y1]]); out.push([[xb, y0], [xb, y1]]); return xa - (t ? .11 : 0);
    }
    const x = t > 0 ? xr - .2 : xr;
    if (t < 0) (t === -2 ? [ym - dy, ym + dy] : [ym]).forEach(y => out.push([[x - .2, y], [x - q, y]]));
    out.push([[x, y0], [x, y1]]);
    if (t > 0) (t === 2 ? [ym - dy, ym + dy] : [ym]).forEach(y => out.push([[x + q, y], [x + .22, y]]));
    return t < 0 ? x - .14 : x;
  };
  const horz = (k, ybar, up, dn, x0, x1) => {
    const [c, d] = HORZ[k], xm = (x0 + x1) / 2, sp = (x1 - x0) * .19, xs = c === 2 ? [xm - sp, xm + sp] : c ? [xm] : [];
    if (d > 0) xs.forEach(x => out.push([[x, up], [x, ybar - q]]));
    out.push([[x0, ybar], [x1, ybar]]);
    if (d < 0) xs.forEach(x => out.push([[x, ybar + q], [x, dn]]));
  };
  const tail = () => { if (fin) out.push(...consonant(f, f.length > 1 ? .08 : .17, .665, f.length > 1 ? .92 : .83, .955)); };
  if (VERT[v]) {
    const y0 = 0, y1 = fin ? .55 : 1, tmp = out.length;
    const xl = vert(v, y0, y1, .945);
    const c = consonant(ci, .06, fin ? .055 : .15, xl - .175, fin ? .45 : .85); out.splice(tmp, 0, ...c);
  } else if (HORZ[v]) {
    const d = HORZ[v][1];
    if (fin) { out.push(...consonant(ci, .22, .045, .78, d < 0 ? .285 : .29)); horz(v, d < 0 ? .425 : .505, .375, .56, .04, .96); }
    else { out.push(...consonant(ci, .2, .055, .8, d < 0 ? .46 : d ? .5 : .58)); horz(v, d < 0 ? .665 : d ? .85 : .87, .61, 1, .02, .98); }
  } else {
    const [a, b] = COMP[v], d = HORZ[a][1], y1 = fin ? .55 : 1, tmp = out.length;
    const xl = vert(b, 0, y1, .955) - .13;
    const c = consonant(ci, .07, .05, xl, fin ? (d ? .24 : .3) : .46); out.splice(tmp, 0, ...c);
    if (fin) horz(a, d < 0 ? .37 : .47, .345, .5, .03, xl + .03); else horz(a, d < 0 ? .64 : .8, .6, .9, .02, xl + .04);
  }
  tail();
  return out;
}

// text → { strokes:[{path, x, adv…}], width }, in units of the line height
const _strokeCache = new Map();
function glyphStrokes(ch) {
  if (_strokeCache.has(ch)) return _strokeCache.get(ch);
  let g = null; const up = ch.toUpperCase();
  const make = (list) => list.map((p, i) => buildPath([{ p, z: -.012 * i }], S_STROKE));
  if (LATIN[up]) g = { w: LATIN[up][0], rw: .2, s: make(LATIN[up].slice(1)) };
  else if (DIGIT_DEF[ch]) g = { w: DW, rw: RW, s: DIGIT_DEF[ch].map(d => buildPath([d], S_STROKE)) };
  else { const s = syllable(ch); if (s) g = { w: 1, rw: HW, s: make(s), ko: true }; }
  _strokeCache.set(ch, g); return g;
}
function layoutText(text) {
  const items = []; let x = 0;
  for (const ch of text) {
    if (ch === ' ') { x += .34; continue; }
    const g = glyphStrokes(ch); if (!g) continue;
    items.push({ ch, g, x }); x += g.w + (g.ko ? .1 : .12);
  }
  return { items, width: Math.max(.01, x - .1) };
}
