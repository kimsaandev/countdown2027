// ─────────────────────────────────────────────────────────────────────────────
// gpu.js: WebGPU renderer. Compute: particle emission, physics, compaction,
// wave equation. Raster: planar reflection, HDR scene, MSAA strands, bloom, post.
// ─────────────────────────────────────────────────────────────────────────────
const HDR = 'rgba16float', DEPTH = 'depth32float', WAVE_N = 384, SPARK_SLOTS = 64, MAX_EMITS = 32;

// Camera → 128 floats matching the WGSL Frame struct.
function packFrame(out, f, w, h, time, dt, sim, mirror) {
  const [ex, ey, ez] = f.eye, cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), F = [-sy, 0, -cy], R = [cy, 0, -sy];
  const fl = FOCAL, k = fl / f.aspect, near = .05, far = 60, A = far / (far - near), B = -near * A, sh = f.shift, dF = F[0] * ex + F[2] * ez, dR = R[0] * ex + R[2] * ez, m = mirror ? -1 : 1;
  out.set([
    R[0] * k, sh * F[0], A * F[0], F[0],
    0, fl * m, 0, 0,
    R[2] * k, sh * F[2], A * F[2], F[2],
    -dR * k, -(fl * ey + sh * dF), -A * dF + B, -dF], 0);
  out.set([ex, ey * m, ez, fl, R[0], 0, R[2], f.aspect, 0, 1, 0, sh, F[0], 0, F[2], time, w, h, dt, .0115,
    f.festive, f.tension, f.flash, f.snow, f.tickAge, f.tickK, sim.spawn, sim.slot, ...f.center, f.attract, f.blast, f.confetti, f.lively, sim.frame & 65535, 2.15 * f.aspect, 0, 0, 0], 16);
  for (let i = 0; i < 4; i++) { const l = f.lights[i]; out.set(l ? [...l.p, 1] : [0, 9, 0, 0], 56 + i * 4); out.set(l ? [...l.c, 0] : [0, 0, 0, 0], 72 + i * 4); }
  for (let i = 0; i < 10; i++) out.set([...SAEK[i], 1], 88 + i * 4);
}
function packEmit(out, o, e, base, seed) {
  out.set([...e.p, e.count, ...e.v, base, ...(e.axis || [0, 1, 0]), e.shape, e.speed, e.jitter ?? .1, e.life, e.lifeVar ?? .3, e.drag, e.grav, e.trail || 0, e.size, ...e.a, e.ia, ...e.b, e.ib, seed, e.layers || 1, e.flags || 0, e.path || 0], o);
}

// post: { H: 9 floats output→picture, exposure, bloom, feather, grid }
function packPost(out, f, time, post) {
  const H = post.H; out.set([H[0], H[1], H[2], 0, H[3], H[4], H[5], 0, H[6], H[7], H[8], 0, post.exposure * f.expo, post.bloom, post.feather, f.flash, f.shockR, f.shockK, f.cx, f.cy, f.aspect, f.rays, time % 100, post.grid]);
}

class GPURenderer {
  static async create(canvas, onLost) {
    if (!navigator.gpu) return null;
    const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!ad || ad.info?.isFallbackAdapter) return null;
    const dev = await ad.requestDevice();
    const r = new GPURenderer(); r.dev = dev; r.info = ad.info; r.kind = 'WebGPU';
    dev.lost.then(i => { r.dead = true; if (i.reason !== 'destroyed') onLost?.(i.message); });
    dev.onuncapturederror = e => { console.error('[webgpu]', e.error.message); r.errors = (r.errors || 0) + 1; };
    r.big = /nvidia|amd/i.test(ad.info.vendor);
    r.cap = r.big ? { stars: 24576, free: 393216, motes: 90000 } : { stars: 12288, free: 131072, motes: 42000 };
    r.ctx = canvas.getContext('webgpu'); r.canvas = canvas; r.fmt = navigator.gpu.getPreferredCanvasFormat();
    r.ctx.configure({ device: dev, format: r.fmt, alphaMode: 'opaque' });
    await r.init(); return r;
  }
  async init() {
    const d = this.dev, C = GPUShaderStage.COMPUTE, V = GPUShaderStage.VERTEX, FG = GPUShaderStage.FRAGMENT, U = GPUBufferUsage;
    const buf = (size, usage) => d.createBuffer({ size, usage: usage | U.COPY_DST });
    const T = { u: v => ({ visibility: v, buffer: { type: 'uniform' } }), ud: v => ({ visibility: v, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 128 } }), r: v => ({ visibility: v, buffer: { type: 'read-only-storage' } }), s: v => ({ visibility: v, buffer: { type: 'storage' } }), t: v => ({ visibility: v, texture: {} }), m: v => ({ visibility: v, sampler: {} }), w: v => ({ visibility: v, storageTexture: { format: HDR } }) };
    const L = (...e) => d.createBindGroupLayout({ entries: e.map((x, binding) => ({ binding, ...x })) });
    const PL = (...g) => d.createPipelineLayout({ bindGroupLayouts: g });
    this.bg = (layout, ...res) => d.createBindGroup({ layout, entries: res.map((resource, binding) => ({ binding, resource: resource instanceof GPUBuffer ? { buffer: resource } : resource })) });
    const mod = (label, code) => { const m = d.createShaderModule({ label, code }); m.getCompilationInfo().then(i => i.messages.filter(x => x.type === 'error').forEach(x => console.error(`[wgsl ${label}:${x.lineNum}:${x.linePos}] ${x.message}`))); return m; };
    const l = this.l = { frame: L(T.u(V | FG | C)), strand: L(T.r(V | FG), T.r(V | FG)), emit: L(T.s(C), T.s(C), T.r(C)), emitU: L(T.ud(C)), star: L(T.s(C), T.s(C)), spark: L(T.s(C), T.s(C), T.s(C)), rr: L(T.r(V), T.r(V)), r: L(T.r(V)), s: L(T.s(C)), wave: L(T.t(C), T.w(C), T.u(C)), water: L(T.t(FG), T.t(FG), T.m(FG)), two: L(T.t(FG), T.t(FG)), blur: L(T.t(FG), T.m(FG)), post: L(T.t(FG), T.t(FG), T.m(FG), T.u(FG)) };
    const comp = (label, code, ...g) => d.createComputePipelineAsync({ label, layout: PL(...g), compute: { module: mod(label, code), entryPoint: 'main' } });
    const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } }, over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    const ras = (label, code, g, { blend, format = HDR, topology = 'triangle-list', depth, samples = 1, k = {}, vk = {} } = {}) => {
      const m = mod(label, code);
      return d.createRenderPipelineAsync({ label, layout: PL(...g), vertex: { module: m, entryPoint: 'vs', constants: vk }, fragment: { module: m, entryPoint: 'fs', constants: k, targets: [{ format, blend }] }, primitive: { topology }, multisample: { count: samples }, ...(depth ? { depthStencil: { format: DEPTH, depthWriteEnabled: depth === 'w', depthCompare: depth === 'w' ? 'less' : 'always' } } : {}) });
    };
    const strip = 'triangle-strip', f = l.frame;
    const P = this.p = {};
    const jobs = {
      emit: comp('emit', WG_EMIT, f, l.emit, l.emitU), star: comp('star', WG_STAR, f, l.star), spark: comp('spark', WG_SPARK, f, l.spark), dust: comp('dust', WG_DUST, f, l.s), wave: comp('wave', WG_WAVE, l.wave),
      strand: ras('strand', WG_STRAND, [f, l.strand], { blend: over, topology: strip, depth: 'w', samples: 4 }), strandR: ras('strandR', WG_STRAND, [f, l.strand], { blend: over, topology: strip, depth: 'w', k: { EDGE_AA: 1 } }),
      dspark: ras('dspark', WG_DSPARK, [f, l.rr], { blend: add, topology: strip }), dsparkR: ras('dsparkR', WG_DSPARK, [f, l.rr], { blend: add, topology: strip, depth: 'r' }),
      dstar: ras('dstar', WG_DSTAR, [f, l.r], { blend: add, topology: strip }), dstarR: ras('dstarR', WG_DSTAR, [f, l.r], { blend: add, topology: strip, depth: 'r' }),
      dustB: ras('dustB', WG_DDUST, [f, l.r], { blend: add, topology: strip }), dustF: ras('dustF', WG_DDUST, [f, l.r], { blend: add, topology: strip, vk: { FRONT: 1 } }),
      water: ras('water', WG_WATER, [f, l.water]), comp: ras('comp', WG_COMP, [l.two]), down0: ras('down0', WG_DOWN, [l.blur], { k: { FIRST: 1 } }), down: ras('down', WG_DOWN, [l.blur]), up: ras('up', WG_UP, [l.blur], { blend: { color: { srcFactor: 'constant', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }), post: ras('post', WG_POST, [l.post], { format: this.fmt }),
    };
    await Promise.all(Object.entries(jobs).map(async ([k, j]) => { P[k] = await j; }));
    const c = this.cap, ns = c.stars * SPARK_SLOTS + c.free; this.nSparks = ns;
    const b = this.b = {
      frame: buf(512, U.UNIFORM), mirror: buf(512, U.UNIFORM), emitU: buf(MAX_EMITS * 256, U.UNIFORM), paths: buf(fr.paths.byteLength, U.STORAGE), strands: buf((MAX_A + MAX_B) * 64, U.STORAGE),
      stars: buf(c.stars * 64, U.STORAGE), sparks: buf(ns * 32, U.STORAGE), alive: buf(ns * 4, U.STORAGE), ind: buf(16, U.STORAGE | U.INDIRECT), motes: buf(c.motes * 32, U.STORAGE), wave: buf(400, U.UNIFORM), wave0: buf(400, U.UNIFORM), post: buf(96, U.UNIFORM),
    };
    this.smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    const wt = this.wt = [0, 1].map(() => d.createTexture({ size: [WAVE_N, WAVE_N], format: HDR, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }).createView());
    const g = this.g = {
      frame: this.bg(l.frame, b.frame), mirror: this.bg(l.frame, b.mirror), strand: this.bg(l.strand, b.paths, b.strands), emit: this.bg(l.emit, b.stars, b.sparks, b.paths), emitU: this.bg(l.emitU, { buffer: b.emitU, size: 128 }), star: this.bg(l.star, b.stars, b.sparks), spark: this.bg(l.spark, b.sparks, b.alive, b.ind),
      dspark: this.bg(l.rr, b.sparks, b.alive), dstar: this.bg(l.r, b.stars), dust: this.bg(l.s, b.motes), ddust: this.bg(l.r, b.motes), wave: [0, 1].map(i => this.bg(l.wave, wt[i], wt[1 - i], b.wave)), wave0: [0, 1].map(i => this.bg(l.wave, wt[i], wt[1 - i], b.wave0)),
    };
    this.uF = new Float32Array(128); this.uE = new Float32Array(MAX_EMITS * 64); this.uW = new Float32Array(100); this.uP = new Float32Array(24);
    this.sim = { frame: 0, slot: 0, spawn: 0, clock: 0 }; this.starHead = 0; this.freeHead = 0; this.starsUntil = 0; this.wc = 0; this.wAcc = 0; this.pendW = [];
  }
  resize(cw, ch, scale) {
    const w = Math.max(320, Math.round(cw * scale / 2) * 2), h = Math.max(180, Math.round(ch * scale / 2) * 2);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    if (this.w === w && this.h === h) return; this.w = w; this.h = h;
    this.tex?.forEach(t => t.destroy()); this.tex = [];
    const d = this.dev, U = GPUTextureUsage, mk = (w, h, format = HDR, sampleCount = 1) => { const t = d.createTexture({ size: [Math.max(1, w), Math.max(1, h)], format, sampleCount, usage: U.RENDER_ATTACHMENT | (sampleCount > 1 ? 0 : U.TEXTURE_BINDING) }); this.tex.push(t); return t.createView(); };
    const rw = this.rw = w >> 1, rh = this.rh = h >> 1;
    const v = this.v = { refl: mk(rw, rh), reflZ: mk(rw, rh, DEPTH), back: mk(w, h), inkMS: mk(w, h, HDR, 4), inkZ: mk(w, h, DEPTH, 4), ink: mk(w, h), hdr: mk(w, h), mips: [] };
    let mw = w, mh = h; while (v.mips.length < 7 && mh > 12) { mw = Math.ceil(mw / 2); mh = Math.ceil(mh / 2); v.mips.push(mk(mw, mh)); }
    const l = this.l, s = this.smp, g = this.g;
    g.water = [0, 1].map(i => this.bg(l.water, v.refl, this.wt[i], s)); g.comp = this.bg(l.two, v.back, v.ink);
    g.down = v.mips.map((_, i) => this.bg(l.blur, i ? v.mips[i - 1] : v.hdr, s)); g.up = v.mips.map(m => this.bg(l.blur, m, s)); g.post = this.bg(l.post, v.hdr, v.mips[0], s, this.b.post);
  }
  render(f, time, dt, post, present = true) {
    if (this.dead || !this.v) return; const d = this.dev, q = d.queue, b = this.b, g = this.g, P = this.p, v = this.v, S = this.sim;
    S.frame++; S.clock += dt; const sl = Math.floor(S.clock * 60); S.spawn = Math.min(8, sl - (S.last ?? sl)); S.slot = ((S.last ?? sl) % SPARK_SLOTS); S.last = sl;
    packFrame(this.uF, f, this.w, this.h, time, dt, S, false); q.writeBuffer(b.frame, 0, this.uF);
    packFrame(this.uF, f, this.rw, this.rh, time, dt, S, true); q.writeBuffer(b.mirror, 0, this.uF);
    if (f.pn) q.writeBuffer(b.paths, 0, f.paths, 0, f.pn * PF);
    if (f.an) q.writeBuffer(b.strands, 0, f.A, 0, f.an * 16); if (f.bn) q.writeBuffer(b.strands, f.an * 64, f.B, 0, f.bn * 16);
    q.writeBuffer(b.ind, 0, new Uint32Array([4, 0, 0, 0]));
    const em = f.emits.slice(0, MAX_EMITS); em.forEach((e, i) => {
      const free = e.flags & FLAG.FREE, cap = free ? this.cap.free : this.cap.stars; e.count = Math.min(e.count, cap >> 1);
      let h = free ? this.freeHead : this.starHead; if (h + e.count > cap) h = 0; const base = h; if (!free) this.starsUntil = Math.max(this.starsUntil, S.clock + e.life + 2.2); if (free) this.freeHead = h + e.count; else this.starHead = h + e.count;
      packEmit(this.uE, i * 64, e, base, (S.frame * 131 + i * 7919) % 1000003);
    });
    if (em.length) q.writeBuffer(b.emitU, 0, this.uE, 0, em.length * 64);
    this.pendW.push(...f.waves); this.wAcc = Math.min(this.wAcc + dt * 120, 5); const ws = Math.floor(this.wAcc); this.wAcc -= ws;
    if (ws) { const n = Math.min(24, this.pendW.length); this.uW[0] = n; for (let i = 0; i < n; i++) this.uW.set(this.pendW[i], 4 + i * 4); q.writeBuffer(b.wave, 0, this.uW); this.pendW.length = 0; }
    packPost(this.uP, f, time, post); q.writeBuffer(b.post, 0, this.uP);

    const enc = d.createCommandEncoder(); let c = enc.beginComputePass(); c.setBindGroup(0, g.frame);
    if (em.length) { c.setPipeline(P.emit); c.setBindGroup(1, g.emit); em.forEach((e, i) => { c.setBindGroup(2, g.emitU, [i * 256]); c.dispatchWorkgroups(Math.ceil(e.count / 64)); }); }
    const stars = S.clock < this.starsUntil; if (stars) { c.setPipeline(P.star); c.setBindGroup(1, g.star); c.dispatchWorkgroups(Math.ceil(this.cap.stars / 64)); }
    c.setPipeline(P.spark); c.setBindGroup(1, g.spark); c.dispatchWorkgroups(Math.ceil((stars ? this.nSparks : this.cap.free) / 256)); // no rockets in the sky: skip their trails
    c.setPipeline(P.dust); c.setBindGroup(1, g.dust); c.dispatchWorkgroups(Math.ceil(this.cap.motes / 128));
    if (ws) { c.setPipeline(P.wave); for (let i = 0; i < ws; i++) { c.setBindGroup(0, (i ? g.wave0 : g.wave)[this.wc]); c.dispatchWorkgroups(WAVE_N / 8, WAVE_N / 8); this.wc ^= 1; } }
    c.end();
    const pass = (view, o = {}) => enc.beginRenderPass({ colorAttachments: [{ view, loadOp: o.load ? 'load' : 'clear', storeOp: o.discard ? 'discard' : 'store', clearValue: [0, 0, 0, 0], ...(o.resolve ? { resolveTarget: o.resolve } : {}) }], ...(o.z ? { depthStencilAttachment: { view: o.z, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } } : {}) });
    const strands = r => { r.setBindGroup(1, g.strand); if (f.an) r.draw(S_DIGIT * 2, f.an, 0, 0); if (f.bn) r.draw(S_STROKE * 2, f.bn, 0, f.an); };
    const fire = (r, R) => { r.setPipeline(P['dspark' + R]); r.setBindGroup(1, g.dspark); r.drawIndirect(b.ind, 0); if (stars) { r.setPipeline(P['dstar' + R]); r.setBindGroup(1, g.dstar); r.draw(4, this.cap.stars); } };
    let r = pass(v.refl, { z: v.reflZ }); r.setBindGroup(0, g.mirror); fire(r, 'R'); r.setPipeline(P.strandR); strands(r); r.end();
    r = pass(v.back); r.setBindGroup(0, g.frame); r.setPipeline(P.water); r.setBindGroup(1, g.water[this.wc]); r.draw(3); r.setPipeline(P.dustB); r.setBindGroup(1, g.ddust); r.draw(4, this.cap.motes); fire(r, ''); r.end();
    r = pass(v.inkMS, { z: v.inkZ, resolve: v.ink, discard: true }); r.setBindGroup(0, g.frame); r.setPipeline(P.strand); strands(r); r.end();
    r = pass(v.hdr); r.setPipeline(P.comp); r.setBindGroup(0, g.comp); r.draw(3); r.setPipeline(P.dustF); r.setBindGroup(0, g.frame); r.setBindGroup(1, g.ddust); r.draw(4, this.cap.motes); r.end();
    v.mips.forEach((m, i) => { r = pass(m); r.setPipeline(i ? P.down : P.down0); r.setBindGroup(0, g.down[i]); r.draw(3); r.end(); });
    for (let i = v.mips.length - 2; i >= 0; i--) { r = pass(v.mips[i], { load: true }); r.setPipeline(P.up); const k = .60; r.setBlendConstant([k, k, k, 1]); r.setBindGroup(0, g.up[i + 1]); r.draw(3); r.end(); }
    if (present) { r = pass(this.ctx.getCurrentTexture().createView()); r.setPipeline(P.post); r.setBindGroup(0, g.post); r.draw(3); r.end(); }
    q.submit([enc.finish()]);
  }
  clearParticles() { const e = this.dev.createCommandEncoder(); e.clearBuffer(this.b.stars); e.clearBuffer(this.b.sparks); this.starsUntil = 0; this.dev.queue.submit([e.finish()]); }
  async finish() { await this.dev.queue.onSubmittedWorkDone(); }
  destroy() { this.dead = true; try { this.dev.destroy(); } catch { } }
}
