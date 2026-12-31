// ─────────────────────────────────────────────────────────────────────────────
// audio.js: every sound is synthesised, no samples.
// The midnight bell follows measured partials of a Korean temple bell: pairs a
// fraction of a hertz apart, which is what makes it throb (맥놀이) as it fades.
// ─────────────────────────────────────────────────────────────────────────────
class Sound {
  constructor() { this.vol = .85; this.muted = false; this.ctx = null; }
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC({ latencyHint: 'interactive' }), sr = c.sampleRate;
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .28;
    // soft ceiling: untouched up to -6 dB, then rounded off below full scale, so midnight never crackles
    const pre = c.createGain(), cap = c.createWaveShaper(), cv = new Float32Array(4097); pre.gain.value = 1 / 6;
    for (let i = 0; i < cv.length; i++) { const x = (i / 2048 - 1) * 6, a = Math.abs(x); cv[i] = a < .5 ? x : Math.sign(x) * (.5 + .46 * Math.tanh((a - .5) / .46)); } cap.curve = cv; cap.oversample = '2x';
    this.out.connect(comp).connect(pre).connect(cap).connect(c.destination);
    // a wide, dark outdoor tail
    const ir = c.createBuffer(2, sr * 3.4, sr); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length, k = .5 - .42 * t; lp += ((Math.random() * 2 - 1) - lp) * k; d[i] = lp * Math.pow(1 - t, 3.2); } }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .55; this.rev.connect(rg).connect(this.out);
    const render = (sec, f) => { const b = c.createBuffer(1, sr * sec, sr), d = b.getChannelData(0); f(d, sr); return b; };
    this.booms = [0, 1, 2].map(v => render(2.4, (d) => { let l1 = 0, l2 = 0, ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, n = Math.random() * 2 - 1, fc = .02 + .34 * Math.exp(-t * (9 + v * 3)); l1 += (n - l1) * fc; l2 += (l1 - l2) * Math.min(1, fc * 1.6); ph += TAU * (34 + 62 * Math.exp(-t * 14)) / sr; d[i] = Math.tanh((l2 * 5.5 * Math.exp(-t * (3.0 + v * .5)) + Math.sin(ph) * .95 * Math.exp(-t * 4.2)) * Math.min(1, t * 500) * 1.3); } }));
    this.cracks = [0, 1].map(() => render(1.9, (d) => { for (let k = 0; k < 150; k++) { const s = Math.floor(Math.pow(Math.random(), .8) * (d.length - 900)), a = (.25 + Math.random() * .75) * (1 - s / d.length), L = 60 + Math.random() * 380; let p = 0; for (let i = 0; i < L; i++) { const n = Math.random() * 2 - 1; d[s + i] += (n - p) * a * Math.exp(-i / L * 6); p = n; } } }));
    this.noise = render(1.2, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
  }
  setVol(v) { this.vol = clamp(v, 0, 1.2); if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : this.vol, this.ctx.currentTime, .05); }
  setMuted(m) { this.muted = m; this.setVol(this.vol); }
  get ok() { return this.ctx && this.ctx.state === 'running'; }
  play(buf, { gain = 1, rate = 1, pan = 0, delay = 0, wet = .3, type, freq } = {}) {
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = buf; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = clamp(pan, -1, 1);
    let n = s; if (type) { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; n.connect(f); n = f; }
    n.connect(g).connect(p); p.connect(this.out); if (wet) { const w = c.createGain(); w.gain.value = wet; p.connect(w).connect(this.rev); } s.start(t); return s;
  }
  tone(f, { gain = .3, dur = 1, delay = 0, type = 'sine', to, wet = .4, attack = .003 }) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * .5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(this.out); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.rev); } o.start(t); o.stop(t + dur + .05);
  }
  tick() { if (!this.ok) return; this.tone(1320, { gain: .035, dur: .07, wet: .5 }); this.tone(660, { gain: .03, dur: .09, wet: .5 }); }
  // last ten seconds: a great drum, and a bronze chime climbing a Korean five-note scale
  drum(D) {
    if (!this.ok) return; const k = (11 - D) / 10, g = .55 + .45 * k;
    this.tone(118, { to: 46, gain: .95 * g, dur: .85, wet: .35 }); this.play(this.noise, { gain: .22 * g, rate: .6, wet: .3, type: 'lowpass', freq: 420 + 500 * k }).stop(this.ctx.currentTime + .09);
    const st = [0, 2, 5, 7, 9][(10 - D) % 5] + 12 * Math.floor((10 - D) / 5), f = 293.66 * Math.pow(2, st / 12);
    [[1, .20, 1.8], [2.01, .09, 1.1], [2.76, .06, .7], [5.4, .025, .35]].forEach(([m, a, d]) => this.tone(f * m, { gain: a * g, dur: d, wet: .7 }));
    if (D <= 3) this.tone(92, { to: 42, gain: .6, dur: .5, delay: .5, wet: .3 });
  }
  bell(k = 1) {
    if (!this.ok) return;
    [[64.07, .62, 20], [64.42, .55, 19], [168.5, .46, 13], [169.05, .42, 12], [281.4, .15, 6.5], [360.1, .13, 5], [361.2, .10, 4.6], [477.6, .085, 3.4], [580.3, .05, 2.4], [702.5, .04, 1.8], [866, .022, 1.1]].forEach(([f, a, d]) => this.tone(f, { gain: a * k, dur: d, wet: .55, attack: .006 }));
    this.tone(96, { to: 58, gain: .8 * k, dur: .5, wet: .4 }); this.play(this.noise, { gain: .30 * k, rate: .5, wet: .5, type: 'lowpass', freq: 700 }).stop(this.ctx.currentTime + .07);
  }
  burst(k, pan, delay, type) {
    if (!this.ok) return; this.play(this.booms[Math.random() * 3 | 0], { gain: .42 * k, rate: .78 + Math.random() * .4, pan: pan * .7, delay, wet: .55 });
    if (type === 'willow' || type === 'strobe' || type === 'palm' || type === 'cross') this.play(this.cracks[Math.random() * 2 | 0], { gain: .11 * k, rate: .8 + Math.random() * .4, pan, delay: delay + (type === 'cross' ? .8 : .45), wet: .4, type: 'highpass', freq: 1400 });
  }
  launch(pan) { if (!this.ok) return; this.play(this.noise, { gain: .05, rate: .9, pan, wet: .6, type: 'bandpass', freq: 520 }).stop(this.ctx.currentTime + .3); }
  hop(i, red) { if (!this.ok || !red) return; const f = 523.25 * Math.pow(2, [0, 2, 5, 7, 9, 12][i % 6] / 12); this.tone(f, { gain: .07, dur: .5, wet: .7 }); this.tone(f * 2.76, { gain: .02, dur: .25, wet: .7 }); }
}
