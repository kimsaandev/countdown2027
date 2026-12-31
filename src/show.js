// ─────────────────────────────────────────────────────────────────────────────
// show.js: the choreography. Knows nothing about WebGPU or WebGL: every frame
// it fills `fr` with path samples, strands, particle emissions, water impulses
// and camera, and either renderer draws that.
//
// World: water surface is y = 0, numerals stand at z = 0, the screen is 2 units
// tall at z = 0. Fireworks burst behind, at z = -2.5 … -4.
// ─────────────────────────────────────────────────────────────────────────────
const hexLin = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4));
// 색동: the striped sleeve of a New Year's hanbok. Ten bands, one per final second.
const SAEK = ['#F0142F', '#FFC414', '#0FAE58', '#FFF1DC', '#FF4F96', '#1F62FF', '#FF6410', '#0CCDB4', '#FFF1DC', '#A926CC'].map(hexLin);
const GOLD = hexLin('#FFB347'), PEARL = hexLin('#EAF2FF'), AMBER = hexLin('#FF8A2A');

const FOCAL = 3.17, CAM_D = 3.17, EYE_H = .24, HEART = .73; // HEART: height where the last second implodes and midnight bursts
const MAX_SAMPLES = 20000, MAX_A = 640, MAX_B = 2048;
const KIND_STRAND = 0, KIND_BAND = 1, KIND_GHOST = 2;
const SH = { SPHERE: 0, RING: 1, PALM: 2, CROSS: 3, LAYERS: 4, CLUSTER: 5, CONE: 6, PATH: 7 };
const FLAG = { STROBE: 1, CROSS: 2, FREE: 4, GLITTER: 8 };

const fr = {
  paths: new Float32Array(MAX_SAMPLES * PF), pn: 0,
  A: new Float32Array(MAX_A * 16), an: 0,
  B: new Float32Array(MAX_B * 16), bn: 0,
  emits: [], waves: [], lights: [],
  eye: [0, EYE_H, CAM_D], yaw: 0, shift: -.12, aspect: 16 / 9,
  festive: 0, tension: 0, flash: 0, snow: 1, tickAge: 9, tickK: 0, center: [0, .5, 0], attract: 0, blast: 0, confetti: 0, lively: 0,
  shockR: -1, shockK: 0, rays: 0, cx: .5, cy: .5, expo: 1,
};

function pushStrand(S, base, off, rad, seed, col, amt, r0, r1, glow, alpha, kind, pulse, lift = 0) {
  const small = S === S_STROKE, arr = small ? fr.B : fr.A;
  if (small ? fr.bn >= MAX_B : fr.an >= MAX_A) return;
  arr.set([base, off, rad, seed, col[0], col[1], col[2], amt, r0, r1, glow, alpha, S, kind, lift, pulse], (small ? fr.bn++ : fr.an++) * 16);
}

// Digit path in world space, morphing from A to B with a flip that travels along the ribbon.
function writeDigit(A, B, p, o) {
  const P = fr.paths, base = fr.pn; if (base + S_DIGIT > MAX_SAMPLES) return -1;
  const s = o.s, hw = o.w * .5;
  for (let i = 0; i < S_DIGIT; i++) {
    const k = i * PF, t = i / (S_DIGIT - 1), w = (base + i) * PF;
    let x = B[k], y = B[k + 1], z = B[k + 2], u = B[k + 3], nx = B[k + 4], ny = B[k + 5], nz = 0, v = B[k + 7];
    if (p < 1) {
      const l = clamp(p * 1.55 - t * .55), q = easeInOut(l);
      if (A) {
        x = mix(A[k], x, q); y = mix(A[k + 1], y, q); z = mix(A[k + 2], z, q); u = mix(A[k + 3], u, q);
        nx = mix(A[k + 4], nx, q); ny = mix(A[k + 5], ny, q); v = mix(A[k + 7], v, q);
        nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      }
      const th = TAU * o.twist * q;
      if (th) { const c = Math.cos(th); nx *= c; ny *= c; nz = nz * c + Math.sin(th); }
      const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
      z += Math.sin(l * Math.PI) * .10;
    }
    P[w] = o.x + (x - hw) * s; P[w + 1] = o.y + (1 - y) * s;
    P[w + 2] = o.z + z * s + Math.sin(t * 5 + o.time * .8 + o.seed) * .008 * s; P[w + 3] = u * s;
    P[w + 4] = nx; P[w + 5] = -ny; P[w + 6] = nz; P[w + 7] = v;
  }
  fr.pn += S_DIGIT; return base;
}
function writeStroke(src, ox, oy, s, z) {
  const P = fr.paths, base = fr.pn; if (base + S_STROKE > MAX_SAMPLES) return -1;
  for (let i = 0; i < S_STROKE; i++) {
    const k = i * PF, w = (base + i) * PF;
    P[w] = ox + src[k] * s; P[w + 1] = oy + (1 - src[k + 1]) * s; P[w + 2] = z + src[k + 2] * s; P[w + 3] = src[k + 3] * s;
    P[w + 4] = src[k + 4]; P[w + 5] = -src[k + 5]; P[w + 6] = 0; P[w + 7] = src[k + 7];
  }
  fr.pn += S_STROKE; return base;
}

class Slot {
  constructor(seed) { Object.assign(this, { seed, ch: null, prev: null, tc: -9, on: false, tOn: -9, tOff: -99, x: 0, y: 0, s: .6, X: 0, Y: 0, S: .6, z: 0, w: DW, rw: RW, by: 0, bv: 0, fresh: true, inM: 9, inDur: 1.5, shed: 0 }); }
  show(t, m = 9, dur = 1.5) { if (!this.on) { this.on = true; this.tOn = t; this.fresh = t - this.tOff > .7; this.inM = m; this.inDur = dur; } }
  hide(t) { if (this.on) { this.on = false; this.tOff = t; } }
  set(ch, t) { if (ch === this.ch) return false; this.prev = this.ch; this.ch = ch; this.tc = t; return this.prev !== null; }
  step(dt, rate = 9) {
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * rate); this.fresh = false;
    this.x += (this.X - this.x) * k; this.y += (this.Y - this.y) * k; this.s += (this.S - this.s) * k;
    this.bv += (-this.by * 210 - this.bv * 15) * dt; this.by += this.bv * dt;
  }
  phase(t) {
    if (this.on) { const p = clamp((t - this.tOn) / this.inDur); return { m: 1 + (this.inM - 1) * (1 - easeOutExpo(p)), a: sstep(0, .22, p) }; }
    const p = clamp((t - this.tOff) / .75); return { m: 1 + 5 * p * p + p, a: (1 - p) * (1 - p) };
  }
}

const ROLES = ['S0', 'S1', 'C2', 'M0', 'M1', 'C1', 'H0', 'H1'];
const pad2 = n => String(n).padStart(2, '0');
function clockString(D) {
  if (D >= 3600) return `${pad2(Math.min(99, Math.floor(D / 3600)))}:${pad2(Math.floor(D / 60) % 60)}:${pad2(D % 60)}`;
  if (D > 60) return `${pad2(Math.floor(D / 60))}:${pad2(D % 60)}`;
  return String(D);
}

class Show {
  constructor(sound) {
    this.sound = sound; this.slots = {}; ROLES.forEach((r, i) => { const s = this.slots[r] = new Slot(i * 1.7 + .3); if (r[0] === 'C') { s.w = CW; s.rw = .13; s.set(':', -9); } });
    this.year = [0, 1, 2, 3].map(i => new Slot(20 + i * 2.1)); '2027'.split('').forEach((c, i) => { this.year[i].ch = c; });
    this.echoes = []; this.events = []; this.lines = []; this.lights = []; this.prevD = null; this.prevRemain = null; this.t = 0;
    this.wl = -.36; this.H = .6; this.split = 0; this.flash = 0; this.shake = 0; this.card = null; this.cardT = 0; this.tick = -9; this.tickK = 0;
    this.shock = -9; this.shellT = 0; this.sheep = null; this.big = '2027'; this.top = 'HAPPY NEW YEAR'; this.greeting = '새해 복 많이 받으세요'; this.confetti = 0; this.lively = 0; this.festive = 0; this.boomT = -99; this.blast = 0; this.litT = -9; this.tolls = 33;
    this.first = true;
  }
  at(dt, f) { this.events.push({ at: this.t + dt, f }); }

  // ── one frame ────────────────────────────────────────────────────────────
  frame(t, dt, remain, aspect) {
    this.t = t; this.dt = dt; this.remain = remain; this.aspect = aspect;
    fr.pn = fr.an = fr.bn = 0; fr.emits.length = 0; fr.waves.length = 0; fr.aspect = aspect;
    const D = Math.ceil(remain), party = D <= 0;
    const jump = this.prevD === null || Math.abs(D - this.prevD) > 2 || D > this.prevD;
    if (jump) { this.events.length = 0; this.echoes.length = 0; this.card = null; this.sheep = null; if (!party) { this.lines.length = 0; this.confetti = 0; this.festive = 0; this.lively = 0; } }
    if (this.events.length) { const due = this.events.filter(e => e.at <= t); this.events = this.events.filter(e => e.at > t); due.forEach(e => e.f()); }
    if (!party) this.countdown(D, t, dt, remain, jump); else this.party(-remain, t, dt, jump);
    this.prevD = D; this.prevRemain = remain; this.first = false;
    if (this.sheep) this.stepSheep(t, dt);
    this.drawEchoes(t); this.camera(t, dt, party, remain); this.uniforms(t, dt, party, remain);
    return fr;
  }

  // ── before midnight ──────────────────────────────────────────────────────
  countdown(D, t, dt, remain, jump) {
    this.year.forEach(s => s.hide(t)); this.lines.forEach(l => l.t1 ??= t);
    const str = clockString(D), n = str.length, S = this.slots, ticked = D !== this.prevD;
    const Hmax = n > 5 ? .74 : n > 2 ? 1.04 : D > 10 ? 1.32 : 1.36;
    const gap = .078, units = [...str].reduce((a, c) => a + (c === ':' ? CW : DW), 0) + gap * (n - 1);
    const H = Math.min(Hmax, 2 * this.aspect * .925 / units), wl = n > 5 ? -.35 : n > 2 ? -.49 : D > 10 ? -.60 : -.63;
    this.wlT = wl; this.H = H;
    let x = units * H / 2; const changed = [];
    ROLES.forEach((r, i) => {
      const s = S[r], c = str[n - 1 - i];
      if (c === undefined) { if (s.on) { s.hide(t); if (ticked && !jump) this.echo(s, t, 4, .3, 5); } return; }
      const w = (c === ':' ? CW : DW) * H; x -= w; s.X = x + w / 2; s.Y = .05; s.S = H; x -= gap * H;
      s.show(t, jump ? 9 : 3, jump ? 1.6 : .7); if (s.set(c, t) && !jump) changed.push(s);
    });
    if (ticked && !jump) this.onTick(D, t, changed);
    this.split += ((D <= 60 ? 1 : 0) - this.split) * (jump ? 1 : 1 - Math.exp(-dt * 5));

    if (D <= 10 && ticked) this.litT = t;
    const lit = D <= 10 ? 11 - D : 0, imp = remain < .5 ? 1 - remain / .5 : 0;
    ROLES.forEach(r => {
      const s = S[r]; s.step(dt, D <= 10 ? 14 : 9);
      const slam = D <= 10 && s.on ? 1 - easeOutExpo(clamp((t - this.tick) / .45)) : 0;
      const sq = 1 - easeInQuart(imp);
      this.drawSlot(s, t, {
        N: this.split > .02 ? 10 : 5, split: this.split, morph: D <= 10 ? .42 : .62, twist: r[0] === 'C' ? 0 : D <= 10 ? 1 : 1,
        sc: (1 + slam * .07) * (.03 + .97 * sq), zo: slam * .10, yo: imp ? (1 - sq) * .5 * s.s : 0,
        amt: k => !lit ? 0 : k < lit - 1 ? 1 : k === lit - 1 ? sstep(0, .3, t - this.litT) : 0,
        glow: D <= 10 ? .55 + imp * 3 : .5,
      });
      if (r[0] === 'C' && s.on) s.by *= .98;
    });
    if (!jump && D > 75 && D % 60 === 0 && ticked) this.at(D === 3600 ? 1.3 : 0, () => { if (!this.sheep) this.sheepRun(this.t, 0); });
  }

  onTick(D, t, changed) {
    this.tick = t; const fin = D <= 10;
    this.tickK = fin ? .9 + (10 - D) * .16 : D <= 60 ? .45 : .22;
    changed.forEach(s => {
      s.shed = fin ? 2600 : D <= 60 ? 900 : 420; s.bv -= fin ? 0 : .35;
      fr.waves.push([s.X, .1, fin ? .26 : .15, fin ? -.075 - (10 - D) * .008 : -.02]);
    });
    if (fin) {
      const all = D === 10 ? [this.slots.S1, this.slots.S0] : [this.slots.S0];
      const rings = D <= 3 ? 3 : D <= 6 ? 2 : 1;
      for (let i = 0; i < rings; i++) this.at(i * .15, () => all.forEach(s => this.echo(s, this.t, 8 + i * 3, .95 - i * .22, 10, .95, 11 - D)));
      this.sound?.drum(D);
    } else if (D <= 60) { this.echo(this.slots.S0, t, 2.3, .26, 10, .7); this.sound?.tick(D); }
    else if (D % 60 === 0) {
      changed.forEach(s => { this.echo(s, t, 5, .4, 5, 1.1); this.at(.18, () => this.echo(s, this.t, 6.5, .22, 5, 1.2)); });
      if (D % 600 === 0 || D === 300 || D === 180 || D === 120) this.milestone(D);
    }
  }
  milestone(D) { // a few silver shells to turn heads
    const n = D % 3600 === 0 ? 7 : D % 600 === 0 ? 5 : 3;
    for (let i = 0; i < n; i++) this.at(.2 + i * .42, () => this.rocket(mix(-2.6, 2.6, (i + .5) / n) + rnd(.2), 1.9 + rnd(.3), -3.2, i % 2 ? 'willow' : 'chrys', [PEARL, hexLin('#BFD8FF')], .85));
  }

  echo(s, t, m, a, N, dur = .9, lit = 0) { if (this.echoes.length < 14) this.echoes.push({ ch: s.ch, x: s.X, y: s.Y, s: s.S, w: s.w, rw: s.rw, seed: s.seed, t, m, a, N, dur, lit }); }
  drawEchoes(t) {
    this.echoes = this.echoes.filter(e => t - e.t < e.dur);
    for (const e of this.echoes) {
      const p = (t - e.t) / e.dur, m = 1 + (e.m - 1) * (1 - Math.pow(1 - p, 2.2)), a = e.a * Math.pow(1 - p, 1.7);
      const base = writeDigit(null, DIGITS[e.ch], 1, { x: e.x, y: e.y, s: e.s, w: e.w, z: -.10 - p * .5, time: t, seed: e.seed, twist: 0 }); if (base < 0) return;
      for (let k = 0; k < e.N; k++) {
        const o = ((e.N - 1) / 2 - k) * e.rw / e.N * e.s * m;
        pushStrand(S_DIGIT, base, o, Math.max(.0034, .34 * e.rw / e.N * e.s * (1 - p * .6)), e.seed + k, SAEK[k % 10], e.lit ? (k < e.lit ? 1 : 0) : 0, 0, 1, .2, a, KIND_GHOST, -1);
      }
    }
  }

  drawSlot(s, t, o) {
    if (s.ch === null) return; const ph = s.phase(t); if (ph.a <= .004) return;
    const p = clamp((t - s.tc) / o.morph), sc = s.s * (o.sc ?? 1);
    const base = writeDigit(s.prev !== null && p < 1 && s.prev !== ':' ? DIGITS[s.prev] : null, DIGITS[s.ch], p, { x: s.x, y: s.y + s.by + (o.yo || 0), s: sc, w: s.w, z: s.z + (o.zo || 0), time: t, seed: s.seed, twist: o.twist });
    if (base < 0) return;
    const N = o.N, r5 = .425 * s.rw / 5, r10 = .43 * s.rw / 10, sp = N === 10 ? o.split ?? 1 : 0, r0 = o.r0 ?? 0, r1 = o.r1 ?? 1;
    if (ph.m < 1.3) pushStrand(S_DIGIT, base, 0, s.rw * .5 * sc * ph.m, s.seed, [0, 0, 0], 0, r0, r1, 0, ph.a * clamp((1.3 - ph.m) * 5), KIND_BAND, -1);
    const pulse = p < 1 ? p * 1.35 - .1 : -1;
    for (let k = 0; k < N; k++) {
      let off, rad, seed;
      if (N === 5) { off = (k - 2) * s.rw / 5; rad = r5; seed = s.seed + k * 3.1; }
      else { const par = (2 - Math.floor(k / 2)) * s.rw / 5; off = mix(par, (4.5 - k) * s.rw / 10, sp); rad = mix(r5, r10, sp); seed = s.seed + k * 3.1; }
      const c = o.col ? o.col(k) : SAEK[k];
      pushStrand(S_DIGIT, base, off * sc * ph.m, rad * sc, seed, c, o.amt ? o.amt(k) : 0, r0, r1, o.glow ?? .5, ph.a, ph.m < 1.3 ? KIND_STRAND : KIND_GHOST, pulse);
    }
    if (s.shed) {
      fr.emits.push({ shape: SH.PATH, flags: FLAG.FREE | FLAG.GLITTER, count: s.shed, path: base, p: [0, 0, 0], v: [0, .05, .1], speed: o.shedV ?? .34, jitter: s.rw * .5 * sc, life: 1.1, lifeVar: .7, drag: 1.7, grav: .22, trail: 0, size: .0031, a: o.amt && o.amt(0) ? SAEK[Math.floor(Math.random() * 10)] : PEARL, ia: 1.5, b: PEARL, ib: .7 });
      s.shed = 0;
    }
  }

  // ── after midnight ───────────────────────────────────────────────────────
  party(tc, t, dt, jump) {
    const S = this.slots; ROLES.forEach(r => { S[r].hide(-99); });
    if (this.prevRemain !== null && this.prevRemain > 0 && tc < 1.5) this.boom(t);
    else if (jump) { this.boomT = t - 30; this.confetti = 1; this.festive = 1; this.tolls = Math.max(1, Math.floor((tc - 12) / 8) + 2); }
    this.split = 1; this.festive += (1 - this.festive) * (1 - Math.exp(-dt * 6)); this.lively += (1 - this.lively) * (1 - Math.exp(-dt * .8));
    this.confetti = clamp(1.15 - Math.max(0, tc - 420) / 240, .35, 1);

    // cards: 2027 + HAPPY NEW YEAR → 새해 복 많이 받으세요 → 2027 with the sheep …
    let card = 'A', ct = tc;
    if (tc >= 17) { const u = (tc - 17) % 30; if (u < 12.5) { card = 'B'; ct = u; } else { card = 'C'; ct = u - 12.5; } }
    if (card !== this.card) { this.enterCard(card, t, jump ? 0 : ct); this.card = card; this.cardT = t - ct; }
    const units = 4 * DW + 3 * .078, H = Math.min(1.0, 2 * this.aspect * .88 / units);
    const word = /^\d{4}$/.test(this.big) ? null : layoutText(this.big), bh = word ? Math.min(1, 2 * this.aspect * .88 / word.width) : H, span = word ? word.width * bh : units * H;
    this.H = bh; this.year.forEach((s, i) => { s.X = word ? span * ((i + .5) / 4 - .5) : -span / 2 + (DW / 2 + i * (DW + .078)) * H; s.Y = .05; s.S = bh; s.step(dt); }); // the sheep hops along these even when a word stands there
    const hot = Math.exp(-Math.max(0, t - this.boomT) * .9);
    this.year.forEach((s, i) => this.drawSlot(s, t, { N: 10, split: 1, morph: .6, twist: 1, amt: () => 1, glow: .5 + hot * .4, col: k => SAEK[(k + (i & 1 ? 0 : 0)) % 10] }));
    this.lines.forEach(l => this.drawLine(l, t)); this.lines = this.lines.filter(l => l.t1 == null || t - l.t1 < 1.6);
    // a wave of flips runs across 2027 now and then
    if (card !== 'B' && ct > 6 && Math.floor(ct / 5) !== Math.floor((ct - dt) / 5)) this.year.forEach((s, i) => this.at(i * .12, () => { s.prev = s.ch; s.tc = this.t; s.shed = 500; }));
    if (this.tolls < 33 && tc > 12 + (this.tolls - 1) * 8) this.toll(t, card);
    if (card === 'C' && !this.sheep && ct > 1.7 && ct < 2.2) this.sheepRun(t, 1);
    this.director(tc, t, dt);
  }
  toll(t, card) {
    const k = ++this.tolls; this.sound?.bell(.5 - .006 * k); fr.waves.push([0, .1, .42, -.17]); this.tick = t; this.tickK = .5;
    if (card !== 'B') this.year.forEach(s => { if (s.on) this.echo(s, t, 5.5, .34, 10, 1.5, 11); s.bv -= .22; });
  }
  enterCard(c, t, ct) {
    this.lines.forEach(l => l.t1 ??= t);
    if (c === 'B') {
      this.year.forEach(s => s.hide(t)); this.wlT = -.52;
      const L = this.splitGreeting(this.greeting), n = L.length, w = Math.max(...L.map(q => q.width)), cap = n === 1 ? .62 : n === 2 ? .56 : .40;
      const h = Math.min(cap, 2 * this.aspect * .9 / w), g = h * .16; let y = .07 + (n - 1) * (h + g), t0 = t + .35;
      if (n === 1) y += .2;
      L.forEach((l, i) => { const st = .055; this.lines.push({ L: l, h, x: 0, y, t0, t1: null, stag: st, dur: .42, N: 3, hue: i * 4 }); y -= h + g; t0 += l.items.reduce((a, q) => a + q.g.s.length, 0) * st + .1; });
    } else {
      this.wlT = -.55; const first = c === 'A';
      const word = /^\d{4}$/.test(this.big) ? null : layoutText(this.big), bh = word && Math.min(1, 2 * this.aspect * .88 / word.width);
      if (word) this.lines.push({ L: word, h: bh, x: 0, y: .05, t0: t + (first ? .1 : .25), t1: null, stag: .05, dur: .55, N: 7, hue: 0, big: true });
      this.year.forEach((s, i) => { s.on = false; s.tOff = -99; s.tc = -9; s.prev = null; if (!word) s.show(t + (first ? .10 : .25) + i * (first ? .05 : .09), first ? 17 : 11, first ? 1.9 : 1.6); });
      const l = layoutText(this.top), H = Math.min(1.0, 2 * this.aspect * .88 / (4 * DW + .234)), W = (4 * DW + .234) * H, h = Math.min(.44, W / l.width, Math.max(.3, 1.31 - (bh || H))); // short texts stay below the top edge
      this.lines.push({ L: l, h, x: 0, y: .05 + (bh || H) + .105, t0: t + (first ? 1.5 : 6.6), t1: null, stag: .05, dur: .5, N: 3, hue: -1 });
    }
  }
  // The three texts of the party. Four digits fly in as the big ribbon numerals; anything else is written as one big line.
  setTexts(big, top, greeting) {
    const same = big === this.big && top === this.top && greeting === this.greeting; Object.assign(this, { big, top, greeting }); if (same) return;
    if (/^\d{4}$/.test(big)) [...big].forEach((c, i) => { this.year[i].ch = c; this.year[i].prev = null; });
    if (this.card) { this.card = null; this.sheep = null; }
  }
  splitGreeting(txt) {
    const words = txt.trim().split(/\s+/), one = layoutText(txt);
    if (one.width < 5.2 || words.length === 1) return [one];
    let best = null; for (let i = 1; i < words.length; i++) { const a = layoutText(words.slice(0, i).join(' ')), b = layoutText(words.slice(i).join(' ')), m = Math.max(a.width, b.width); if (!best || m < best.m) best = { m, l: [a, b] }; }
    if (best.m < 9 || words.length < 3) return best.l;
    const n = 3, tgt = one.width / n, out = []; let cur = []; for (const w of words) { cur.push(w); if (out.length < n - 1 && layoutText(cur.join(' ')).width >= tgt * .85) { out.push(cur); cur = []; } } if (cur.length) out.push(cur);
    return out.map(q => layoutText(q.join(' ')));
  }
  drawLine(l, t) {
    const ox = l.x - l.L.width * l.h / 2; let k = 0;
    for (const it of l.L.items) {
      const hue = it.ch.charCodeAt(0);
      for (const st of it.g.s) {
        const a = clamp((t - l.t0 - k * l.stag) / l.dur), b = l.t1 != null ? clamp((t - l.t1 - k * .006) / .45) : 0; k++;
        if (a <= 0 || b >= 1) continue;
        const e = 1 - Math.pow(1 - a, 3), base = writeStroke(st, ox + it.x * l.h, l.y, l.h, .02); if (base < 0) return;
        const rw = it.g.rw * l.h * (it.g.ko ? 1.12 : 1), r0 = b * b, fade = 1 - b * .5;
        pushStrand(S_STROKE, base, 0, rw * .5, 0, [0, 0, 0], 0, r0, e, 0, fade, KIND_BAND, -1);
        for (let j = 0; j < l.N; j++) {
          const mid = j === (l.N - 1) / 2, c = SAEK[(it.x * 2.3 + l.hue + 40 | 0) % 10];
          pushStrand(S_STROKE, base, (j - (l.N - 1) / 2) * rw / l.N, .43 * rw / l.N, hue * .37 + k + j * 5.3, l.big ? SAEK[j % 10] : l.hue < 0 ? SAEK[3] : c, l.big ? 1 : l.hue < 0 ? .55 : mid ? 1 : 0, r0, e, .8, fade, KIND_STRAND, a < 1 ? e : (((t - l.t0) * .5 + it.x * -.06) % 3.2) * 1.2 - .1);
        }
        if (a < .9 && Math.random() < .3 && fr.emits.length < 18) {
          const i = Math.min(S_STROKE - 1, Math.floor(e * S_STROKE)), w = (base + i) * PF;
          fr.emits.push({ shape: SH.CLUSTER, flags: FLAG.FREE | FLAG.GLITTER, count: 14, p: [fr.paths[w], fr.paths[w + 1], .04], v: [0, .1, .15], speed: .32, jitter: .02, life: .7, lifeVar: .7, drag: 2, grav: .5, trail: 0, size: .003, a: GOLD, ia: 3, b: AMBER, ib: 1 });
        }
      }
    }
  }

  // ── fireworks ────────────────────────────────────────────────────────────
  light(p, c, k) { this.lights.unshift({ p, c, k, t: this.t }); if (this.lights.length > 4) this.lights.length = 4; }
  boom(t) {
    this.boomT = t; this.tolls = 1; this.flash = 1; this.shake = 1; this.shock = t; this.blast = 1; this.confetti = 1; this.festive = 1; this.echoes.length = 0;
    const c = [0, HEART, 0];
    fr.emits.push({ shape: SH.LAYERS, flags: 0, layers: 10, count: 2600, p: c, v: [0, .1, 0], speed: 5.0, jitter: .10, life: 2.5, lifeVar: .5, drag: 1.7, grav: .16, trail: .70, size: .0075, a: SAEK[0], ia: 4.5, b: GOLD, ib: 2 });
    fr.emits.push({ shape: SH.SPHERE, flags: FLAG.FREE | FLAG.GLITTER, count: 34000, p: c, v: [0, .2, 0], speed: 4.6, jitter: .95, life: 2.4, lifeVar: .9, drag: 1.6, grav: .28, trail: 0, size: .0030, a: hexLin('#FFD9A0'), ia: 1.1, b: GOLD, ib: .5 });
    this.light([0, .8, .6], [1, .9, .75], 2.5);
    fr.waves.push([0, .1, .5, -.42]);
    this.sound?.bell(1); this.sound?.burst(1.6, 0, 0);
    // five shells timed to open on the stroke of midnight, then ten colours sweep the sky
    [[-2.5, 1.95], [2.5, 1.95], [-1.35, 2.35], [1.35, 2.35], [0, 2.55]].forEach(([x, y], i) => this.at(.05 + i * .05, () => this.burst([x, y, -3.1], i === 4 ? 'willow' : 'saek', [SAEK[[0, 5, 1, 7, 1][i]], SAEK[[1, 4, 6, 3, 1][i]]], 1.05)));
    for (let i = 0; i < 10; i++) this.at(1.15 + i * .17, () => this.burst([mix(-3, 3, i / 9), 1.55 + .75 * Math.sin(i / 9 * Math.PI), -3.3], i % 2 ? 'chrys' : 'peony', [SAEK[i], SAEK[(i + 1) % 10]], .8));
    for (let i = 0; i < 6; i++) this.at(3.1 + i * .06, () => this.rocket(mix(-2.7, 2.7, i / 5), 2.0 + .3 * (i % 2), -3.4, 'willow', [GOLD, AMBER], 1));
    this.shellT = 4.6;
  }
  rocket(x, y, z, type, cols, k = 1) {
    const T = 1.0 + rnd(.12), x0 = x * .82 + rnd(.25), g = 2 * y / (T * T);
    fr.emits.push({ shape: SH.CLUSTER, flags: 0, count: 5, p: [x0, 0, z], v: [(x - x0) / T, 2 * y / T, 0], speed: .02, jitter: .004, life: T, lifeVar: 0, drag: 0, grav: g, trail: .42, size: .006, a: GOLD, ia: 2.2, b: AMBER, ib: 1.4 });
    fr.waves.push([x0, Math.max(z, -4), .14, -.03]); this.sound?.launch(x / 3);
    this.at(T, () => this.burst([x, y, z], type, cols, k));
  }
  burst(p, type, [a, b], k = 1) {
    const q = this.quality ?? 1, E = o => fr.emits.push({ flags: 0, p, v: [0, .06, 0], a, b, lifeVar: .35, jitter: .1, size: .0085, ia: 6, ib: 4, grav: .2, ...o, count: Math.round(o.count * (.55 + .45 * q)) });
    const R = 1.12 * k;
    switch (type) {
      case 'peony': E({ shape: SH.SPHERE, count: 420, speed: R * 2.5, drag: 2.4, life: 1.75, trail: .26 }); E({ shape: SH.SPHERE, count: 110, speed: R * 1.1, drag: 2.4, life: 1.5, trail: .2, a: b, b: a }); break;
      case 'chrys': E({ shape: SH.SPHERE, count: 300, speed: R * 2.3, drag: 1.85, life: 2.2, trail: .85, ia: 5 }); break;
      case 'willow': E({ shape: SH.SPHERE, count: 240, speed: R * 2.7, drag: 2.3, life: 3.5, trail: 1.25, grav: .42, ia: 4, ib: 2, flags: FLAG.GLITTER, size: .007 }); break;
      case 'ring': { const ax = [rnd(1), .75, rnd(1)]; E({ shape: SH.RING, axis: ax, count: 150, speed: R * 2.4, drag: 2.1, life: 1.9, trail: .34, jitter: .03 }); E({ shape: SH.RING, axis: [ax[2], .3, -ax[0]], count: 130, speed: R * 1.9, drag: 2.1, life: 1.9, trail: .34, jitter: .03, a: b, b: a }); E({ shape: SH.SPHERE, count: 120, speed: R, drag: 2.4, life: 1.5, trail: 0, flags: FLAG.STROBE, a: SAEK[3] }); break; }
      case 'palm': E({ shape: SH.PALM, layers: 13, count: 182, speed: R * 2.35, drag: 1.5, life: 2.3, trail: 1.05, grav: .4, ia: 5, flags: FLAG.GLITTER, jitter: .035 }); break;
      case 'cross': E({ shape: SH.CROSS, count: 128, speed: R * 2.0, drag: 1.7, life: 2.0, trail: .5, flags: FLAG.CROSS, size: .0095 }); break;
      case 'strobe': E({ shape: SH.SPHERE, count: 380, speed: R * 2.2, drag: 2.1, life: 3.0, trail: 0, flags: FLAG.STROBE, jitter: .5, grav: .12, ia: 11 }); break;
      case 'saek': E({ shape: SH.LAYERS, layers: 10, count: 900, speed: R * 2.7, drag: 2.0, life: 2.2, trail: .42, jitter: .02, size: .0078 }); break;
    }
    this.light(p, a, 1.5 * k); this.sound?.burst(k, p[0] / 3, .12 + Math.random() * .1, type);
  }
  director(tc, t, dt) {
    this.shellT -= dt; if (tc < 4 || this.shellT > 0) return;
    // a loud first minute, a long party, and a small finale every three minutes
    const fin = tc > 60 && tc % 180 < 14, I = tc < 25 ? 1 : tc < 75 ? .8 : fin ? 1 : tc < 600 ? .5 : .34;
    this.shellT = mix(2.4, .62, I) * (.7 + Math.random() * .6);
    const i = Math.random() * 10 | 0, c = SAEK[i], d = SAEK[(i + 1 + (Math.random() * 3 | 0)) % 10], pick = a => a[Math.random() * a.length | 0];
    const z = () => -3.2 - Math.random() * .9, y = () => 1.55 + Math.random() * .85, kind = Math.random();
    if (kind < .40) this.rocket(rnd(2.9), y(), z(), pick(['peony', 'chrys', 'ring', 'cross', 'strobe', 'palm']), [c, d], .8 + Math.random() * .4);
    else if (kind < .62) { const x = 1.2 + Math.random() * 1.6, yy = y(), zz = z(), ty = pick(['chrys', 'saek', 'ring', 'peony']); this.rocket(-x, yy, zz, ty, [c, d], .95); this.rocket(x, yy, zz, ty, [d, c], .95); }
    else if (kind < .74) { for (let j = 0; j < 3; j++) this.at(j * .22, () => this.rocket(mix(-2.4, 2.4, j / 2), 1.75 + (j === 1 ? .45 : 0), -3.5, 'saek', [c, d], .85)); this.shellT += .8; }
    else if (kind < .86) { for (let j = 0; j < 5; j++) this.rocket(mix(-2.8, 2.8, j / 4), 2.05 + rnd(.15), -3.7, 'willow', [GOLD, AMBER], .95); this.shellT += 1.8; }
    else { for (let j = 0; j < 7; j++) this.at(j * .11, () => { const a = mix(-.62, .62, j / 6); fr.emits.push({ shape: SH.CLUSTER, flags: 0, count: 5, p: [0, 0, -3], v: [Math.sin(a) * 3.6, Math.cos(a) * 3.1, 0], speed: .02, jitter: .004, life: 1.5, lifeVar: .1, drag: .5, grav: 1.6, trail: .6, size: .0075, a: SAEK[(i + j) % 10], ia: 5, b: GOLD, ib: 2 }); this.at(1.15, () => this.burst([Math.sin(a) * 3.1, Math.cos(a) * 2.35, -3], 'cross', [SAEK[(i + j) % 10], GOLD], .6)); }); this.shellT += 1.2; }
  }

  // ── camera & per-frame uniforms ──────────────────────────────────────────
  camera(t, dt, party, remain) {
    const calm = party ? .8 : remain < 11 ? .45 : 1;
    this.sway = this.sway === undefined ? calm : this.sway + (calm - this.sway) * (1 - Math.exp(-dt * 1.5));
    this.wl += ((this.wlT ?? -.36) - this.wl) * (this.first ? 1 : 1 - Math.exp(-dt * 3.2));
    this.shake *= Math.exp(-dt * 3.4); const j = this.shake * .035;
    const ex = (.30 * Math.sin(t * .21) + .07 * Math.sin(t * .47)) * this.sway + j * Math.sin(t * 71), ey = EYE_H + .03 * Math.sin(t * .17) * this.sway + j * .6 * Math.sin(t * 83);
    const push = !party && remain < 10 ? .10 * (1 - remain / 10) : 0;
    fr.eye = [ex, ey, CAM_D - push]; fr.yaw = Math.atan2(ex, CAM_D - push); fr.shift = this.wl + EYE_H;
  }
  uniforms(t, dt, party, remain) {
    this.flash *= Math.exp(-dt * (this.flash > .5 ? 9 : 6));
    fr.festive = this.festive; fr.confetti = party ? this.confetti : 0; fr.lively = this.lively; fr.flash = this.flash;
    fr.tension = party ? 0 : clamp((10.5 - remain) / 10);
    fr.snow = party ? .9 : remain > 10.5 ? 1 : mix(1, -3.4, sstep(10.5, 1, remain));
    fr.attract = party ? 0 : remain < 3 ? Math.pow((3 - remain) / 3, 2.2) * 5 + (remain < .5 ? 34 * (1 - remain / .5) : 0) : 0;
    fr.blast = this.blast; this.blast = 0; fr.center = [0, party ? HEART : .05 + this.H * .5, 0];
    fr.cx = .5; fr.cy = .5 - ((fr.center[1] - fr.eye[1]) * FOCAL / fr.eye[2] + fr.shift) * .5;
    fr.tickAge = t - this.tick; fr.tickK = this.tickK;
    const e = t - this.boomT; fr.expo = party && e >= 0 && e < 9 ? 1 - .40 * sstep(.10, .5, e) * (1 - sstep(1.6, 4.6, e)) : 1;
    const s = t - this.shock; fr.shockR = s < 1.4 ? s * 1.7 : -1; fr.shockK = s < 1.4 ? Math.exp(-s * 2.6) * .055 : 0;
    fr.rays = party ? Math.exp(-(t - this.boomT) * 2.8) * .8 : clamp((3 - remain) / 3) * .30;
    this.lights = this.lights.filter(l => t - l.t < 2);
    fr.lights = this.lights.map(l => ({ p: l.p, c: l.c.map(v => v * l.k * Math.exp(-(t - l.t) * 2.6)) }));
  }
}
const rnd = k => (Math.random() * 2 - 1) * k;
const easeInQuart = t => t * t * t * t;
