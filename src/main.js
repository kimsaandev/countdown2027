// ─────────────────────────────────────────────────────────────────────────────
// main.js: clock, renderer choice, projector controls.
// ─────────────────────────────────────────────────────────────────────────────
const Q = new URLSearchParams(location.search), $ = s => document.querySelector(s);
const TARGET = new Date(2027, 0, 1, 0, 0, 0).getTime();
const DEF = { warp: [[0, 0], [1, 0], [1, 1], [0, 1]], flipX: false, flipY: false, exposure: 1, vol: .85, muted: false, offset: 0, big: '2027', top: 'HAPPY NEW YEAR', msg: '새해 복 많이 받으세요' };
const KEY = 'countdown2027';
const cfg = { ...DEF, ...(() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })() };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { } };
const TEXTS = ['big', 'top', 'msg'], textOf = k => layoutText(cfg[k] || '').items.length ? cfg[k] : DEF[k]; // nothing drawable: the default
for (const k of TEXTS) if (Q.has(k)) cfg[k] = Q.get(k).trim().slice(0, 40);

// ── Clock: follows the system clock, but moves smoothly between corrections
const clock = {
  base: Date.now() - performance.now(), reh: null,
  sync() { const b = Date.now() - performance.now(), d = b - this.base; this.base += Math.abs(d) > 80 ? d : d * .1; },
  real(p = performance.now()) { return (TARGET - (p + this.base + cfg.offset)) / 1000; },
  remain(p = performance.now()) { return this.reh ? this.reh.from - (p - this.reh.t0) / 1000 : this.real(p); },
};
setInterval(() => clock.sync(), 1000);

const sound = new Sound(); sound.vol = cfg.vol; sound.muted = cfg.muted;
const show = new Show(sound), applyTexts = () => show.setTexts(...TEXTS.map(textOf)); applyTexts();
let R = null, scale = 1, started = false, fitting = false, corner = 0, grid = 0, last = 0, simT = 0, frames = [], booting = false;

// ── Projective warp: output pixel → picture coordinate
function homography() {
  const [a, b, c, d] = cfg.warp, dx1 = b[0] - c[0], dy1 = b[1] - c[1], dx2 = d[0] - c[0], dy2 = d[1] - c[1], sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1];
  const D = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / D, h = (dx1 * sy - sx * dy1) / D;
  const m = [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h, 1];
  const inv = [m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4], m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5], m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]];
  const k = Math.sign(inv[6] * c[0] * .5 + inv[7] * c[1] * .5 + inv[8]) || 1; for (let i = 0; i < 9; i++) inv[i] *= k;
  if (cfg.flipX) for (let i = 0; i < 3; i++) inv[i] = inv[6 + i] - inv[i];
  if (cfg.flipY) for (let i = 0; i < 3; i++) inv[3 + i] = inv[6 + i] - inv[3 + i];
  return inv;
}
let Hm = homography();

// ── Renderer: WebGPU first, WebGL 2 if it is missing or fails mid-show
let losses = []; // a driver that keeps dropping WebGPU gets WebGL 2 for the next minute and a half
const lost = () => { const n = performance.now(); losses = losses.filter(t => n - t < 90000); losses.push(n); booting = false; setTimeout(boot, losses.length > 1 ? 400 : 0); };
async function boot() {
  if (booting) return; booting = true;
  R?.destroy(); R = null; const stage = $('#stage');
  const fresh = () => { stage.textContent = ''; const c = document.createElement('canvas'); stage.append(c); return c; };
  const want = Q.get('renderer');
  if (want !== 'webgl' && losses.length < 3) { try { R = await GPURenderer.create(fresh(), lost); } catch (e) { console.warn('WebGPU unavailable:', e.message || e); R = null; } }
  if (!R) { try { R = GLRenderer.create(fresh(), lost); } catch (e) { console.error(e); } }
  if (!R) { dead3d = true; booting = false; toast('그래픽 가속을 쓸 수 없어 숫자만 표시합니다. 최신 Chrome이나 Edge로 열어 보세요.'); return; }
  show.quality = R.big ? 1 : .6; scale = 1; layout(); if (!ran) await refreshRate();
  if (!Q.has('nobench') && Math.abs(clock.real()) > 30) await bench();
  adapt.best = hurried ? 1 : scale; adapt.wait = 60; adapt.t = 0; booting = false; last = 0; frames = [];
}
// The canvas is at most about 2560×1440 and the browser scales it up: on a wall nobody can tell it
// from 4K, and it leaves memory and power for whatever else the laptop is doing.
const MAX_PIXELS = 3.7e6;
function layout() {
  const k = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (innerWidth * innerHeight)));
  R?.resize(Math.round(innerWidth * k), Math.round(innerHeight * k), scale); placeHandles();
}
// A projector may run at 24, 30, 50 or 60 Hz: learn the real rate, so a slow display is not mistaken for a slow GPU.
let period = 16.7;
const refreshRate = () => new Promise(done => { const d = []; let l = 0, n = 0; const f = p => { if (l) d.push(p - l); l = p; if (++n < 26) requestAnimationFrame(f); else { d.sort((a, b) => a - b); period = clamp(d[d.length >> 1], 4, 45); done(); } }; if (document.hidden) done(); else requestAnimationFrame(f); });
const postOf = () => ({ H: Hm, exposure: cfg.exposure * 1.05, bloom: .17, feather: fitting ? .0001 : .012, grid });

// Rehearse the heaviest second of the night off-screen, then pick a resolution that holds 60 fps.
let hurried = false;
async function bench() {
  const s = new Show(null); s.quality = show.quality; const asp = innerWidth / innerHeight; let t = 0;
  const run = n => { for (let i = 0; i < n; i++) { t += 1 / 60; R.render(s.frame(t, 1 / 60, 1.0 - t, asp), t, 1 / 60, postOf(), false); } };
  // A busy or slow GPU must not leave the wall black: after 1.6 s the show starts anyway and pace() settles the size.
  const t0 = performance.now(), left = () => 1600 - (performance.now() - t0);
  const time = async n => { const a = performance.now(); run(n); await Promise.race([R.finish(), new Promise(q => setTimeout(q, Math.max(60, left())))]); return (performance.now() - a) / n; };
  let ms = 0; for (let i = 0; i < 17 && left() > 0 && !R.dead; i++) { const m = await time(10); if (i > 6) ms = Math.max(ms, m); else if (left() <= 0) ms = m; } // burst, converging lines, first shells
  for (let pass = 0; pass < 3; pass++) {
    R.benchMs = ms; if (ms < 12.5 || scale <= .5) break; scale = Math.max(.5, scale * Math.max(.6, Math.sqrt(10.5 / ms))); layout();
    if (left() <= 0) break; ms = await time(10);
  }
  hurried = left() <= 0;
  R.clearParticles?.();
}

function loop(p) {
  requestAnimationFrame(loop); beat = performance.now(); if (!R || R.dead || booting) { spare(p); return; }
  if (!$('#spare').hidden) $('#spare').hidden = true; ran = true; downSince = 0;
  const raw = last ? (p - last) / 1000 : 1 / 60; last = p; const dt = clamp(raw, .001, .05); simT += dt;
  const real = clock.real(p); if (clock.reh && ((real < 90 && real > -5) || clock.remain(p) < -80)) rehearse(false);
  const f = show.frame(simT, dt, clock.remain(p), innerWidth / innerHeight);
  R.render(f, simT, dt, postOf());
  if (raw < .25) { frames.push(raw * 1000); if (frames.length >= 120) { const s = [...frames].sort((a, b) => a - b); stat.med = s[60]; stat.p95 = s[114]; frames = []; pace(real); if (!$('#panel').hidden) showStat(); } }
}
// Resolution follows the load: down at once when frames are missed, back up a step after a calm minute.
const adapt = { best: 1, wait: 60, t: 0, tried: 0, steps: 0, from: 1, was: 0 };
function pace(real) {
  adapt.t += stat.med * .12;
  if (stat.med > period * 1.3) {
    if (!adapt.steps) { adapt.from = scale; adapt.was = stat.med; if (adapt.tried) adapt.wait = Math.min(960, adapt.wait * 2); adapt.tried = 0; }
    if (adapt.steps && (adapt.steps > 2 || scale <= .5)) { // smaller did not help, so the GPU is not the brake: a 30 Hz projector or a battery saver is
      if (stat.med > adapt.was * .92) { period = stat.med; scale = adapt.from; adapt.steps = 0; layout(); } return;
    }
    adapt.steps++; scale = Math.max(.5, scale * .86); adapt.t = 0; layout(); return;
  }
  adapt.steps = 0; if (stat.med < period * .8) period = stat.med; if (adapt.t > 8) adapt.tried = 0;
  const calm = clock.reh ? false : real > 100 || real < -90;
  if (calm && scale < adapt.best && adapt.t > adapt.wait && stat.p95 < period * 1.35) { scale = Math.min(adapt.best, scale / .86); adapt.tried = 1; adapt.t = 0; layout(); }
}
// No picture (graphics driver restarting, or no 3D at all): plain numerals, and the drum and bell keep time.
let ran = false, downSince = 0, beat = 0;
// When the graphics process dies the browser stops asking for frames altogether, so a plain timer takes over.
setInterval(() => { const p = performance.now(); if (beat && p - beat > 300) spare(p); }, 50);
function spare(p) {
  if (!ran && !dead3d) return; downSince ||= p; const raw = last ? (p - last) / 1000 : 1 / 60; last = p; const dt = clamp(raw, .001, .05); simT += dt; const rem = clock.remain(p);
  show.frame(simT, dt, rem, innerWidth / innerHeight); if (p - downSince < 350 && !dead3d) return;
  const D = Math.ceil(rem), e = $('#spare'), s = D > 0 ? clockString(D) : textOf('big'); if (e.hidden) { e.hidden = false; e.style.transform = cssWarp(); } if (e.firstElementChild.textContent !== s) { e.firstElementChild.textContent = s; e.style.setProperty('--n', s.length); } e.lastElementChild.textContent = D > 0 ? '' : textOf('msg');
}
// the same wall fitting, for the plain numerals
function cssWarp() {
  const W = innerWidth, H = innerHeight, [a, b, c, d] = cfg.warp, dx1 = b[0] - c[0], dy1 = b[1] - c[1], dx2 = d[0] - c[0], dy2 = d[1] - c[1], sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], D = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / D, h = (dx1 * sy - sx * dy1) / D;
  return `matrix3d(${[b[0] - a[0] + g * b[0], (b[1] - a[1] + g * b[1]) * H / W, 0, g / W, (d[0] - a[0] + h * d[0]) * W / H, d[1] - a[1] + h * d[1], 0, h / H, 0, 0, 1, 0, a[0] * W, a[1] * H, 0, 1].map(v => +v.toFixed(9))}) translate(${cfg.flipX ? W : 0}px, ${cfg.flipY ? H : 0}px) scale(${cfg.flipX ? -1 : 1}, ${cfg.flipY ? -1 : 1})`;
}
let dead3d = false;
const stat = { med: 0, p95: 0 }; let battery = '';
function showStat() { const g = R?.info ? [R.info.vendor, R.info.architecture].filter(Boolean).join(' ') : ''; $('#stat').textContent = `${R?.kind ?? ''} ${g} · ${R?.w}×${R?.h} · ${stat.med ? Math.round(1000 / stat.med) + ' fps' : '측정 중'} · 시계 보정 ${(cfg.offset / 1000).toFixed(1)}초${battery ? ' · ' + battery : ''}`; }

// ── Controls
let toastT; const toast = m => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 1400); };
let lock = null; async function awake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { awake(); clock.sync(); last = 0; frames = []; } });
async function start(full = true) { started = true; $('#intro').hidden = true; sound.start(); awake(); if (full && !document.fullscreenElement) { try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { } } }
function rehearse(on, from = 20) { clock.reh = on ? { t0: performance.now(), from } : null; $('#badge').hidden = !on; show.prevD = null; show.prevRemain = null; if (!on) { show.lines.length = 0; show.year.forEach(s => { s.on = false; s.tOff = -99; }); } }
const nearMidnight = () => { const r = clock.real(); return r < 75 && r > -20; };
function placeHandles() { document.querySelectorAll('#handles i').forEach((e, i) => { const q = cfg.warp[i]; e.style.left = clamp(q[0] * innerWidth, 14, innerWidth - 14) + 'px'; e.style.top = clamp(q[1] * innerHeight, 14, innerHeight - 14) + 'px'; e.classList.toggle('on', i === corner); }); }
function fit(on) { fitting = on; grid = on ? 1 : 0; $('#handles').hidden = !on; if (on) { $('#panel').hidden = true; placeHandles(); } else save(); }
const setWarp = (i, x, y) => { cfg.warp[i] = [clamp(x, -.02, 1.02), clamp(y, -.02, 1.02)]; Hm = homography(); placeHandles(); };
$('#handles').addEventListener('pointerdown', e => { const c = e.target.dataset?.c; if (c === undefined) return; corner = +c; e.target.setPointerCapture(e.pointerId); const ox = e.clientX - cfg.warp[corner][0] * innerWidth, oy = e.clientY - cfg.warp[corner][1] * innerHeight; const mv = q => setWarp(corner, (q.clientX - ox) / innerWidth, (q.clientY - oy) / innerHeight); e.target.addEventListener('pointermove', mv); e.target.addEventListener('pointerup', () => e.target.removeEventListener('pointermove', mv), { once: true }); placeHandles(); });
let rsT; addEventListener('resize', () => { if (!R || booting) return; layout(); clearTimeout(rsT); rsT = setTimeout(() => refreshRate().then(() => { frames = []; last = 0; }), 600); });
// A laptop on a weak charger can drain while plugged in. Better a small note at nine than a black wall at midnight.
navigator.getBattery?.().then(b => { const h = []; const look = () => { h.push(b.level); if (h.length > 15) h.shift(); const falling = !b.charging || b.level < h[0] - .005, r = clock.real(); battery = `배터리 ${Math.round(b.level * 100)}%${falling ? ' (줄어드는 중)' : ''}`; $('#power').hidden = !(falling && b.level <= .3 && r > 100); $('#power').textContent = `노트북 전원을 확인하세요. ${battery}`; }; look(); setInterval(look, 60000); }).catch(() => { });
let idleT; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { if ($('#panel').hidden && !fitting) document.body.classList.add('idle'); }, 1800); };
addEventListener('pointermove', wake); wake();
$('#go').addEventListener('click', () => start());
$('#demo').addEventListener('click', () => { start(); if (!nearMidnight()) rehearse(true); });
$('#opt').addEventListener('click', () => { $('#panel').hidden = false; showStat(); });
$('#close').addEventListener('click', () => { $('#panel').hidden = true; $('#close').blur(); wake(); });
// Texts: saved as typed, shown on the wall half a second later. An empty box means the default.
let txT; const fillTexts = () => TEXTS.forEach(k => { $('#' + k).value = cfg[k]; });
const checkTexts = () => { const bad = [...new Set(TEXTS.flatMap(k => [...cfg[k]]).filter(c => !/\s/.test(c) && !glyphStrokes(c)))]; $('#bad').textContent = bad.length ? `표시할 수 없는 글자는 빠집니다: ${bad.join(' ')}` : ''; };
fillTexts(); checkTexts();
TEXTS.forEach(k => { const e = $('#' + k); e.placeholder = DEF[k];
  e.addEventListener('input', () => { cfg[k] = e.value.trim(); save(); checkTexts(); clearTimeout(txT); txT = setTimeout(applyTexts, 500); });
  e.addEventListener('keydown', q => { q.stopPropagation(); if (!q.isComposing && (q.key === 'Enter' || q.key === 'Escape')) e.blur(); }); });
$('#reset').addEventListener('click', () => { TEXTS.forEach(k => { cfg[k] = DEF[k]; }); save(); fillTexts(); checkTexts(); applyTexts(); $('#reset').blur(); });
// keys are locked in the last minute, so anything still open must close by itself
setInterval(() => { if (!nearMidnight() || Q.has('t')) return; if (!$('#panel').hidden) { document.activeElement?.blur(); $('#panel').hidden = true; } if (fitting) fit(false); }, 1000);

addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return; const k = e.key.length === 1 ? e.key : e.key, c = e.code;
  if (!started && (c === 'Enter' || c === 'Space')) { e.preventDefault(); start(); return; }
  const vol = v => { cfg.vol = clamp(v, 0, 1.2); cfg.muted = false; sound.setMuted(false); sound.setVol(cfg.vol); save(); toast(`음량 ${Math.round(cfg.vol * 100)}%`); };
  if (fitting) {
    const st = (e.shiftKey ? 10 : 1), q = cfg.warp[corner], mv = (x, y) => { e.preventDefault(); setWarp(corner, q[0] + x * st / innerWidth, q[1] + y * st / innerHeight); };
    if (c === 'ArrowLeft') return mv(-1, 0); if (c === 'ArrowRight') return mv(1, 0); if (c === 'ArrowUp') return mv(0, -1); if (c === 'ArrowDown') return mv(0, 1);
    if (/^Digit[1-4]$/.test(c)) { corner = +c[5] - 1; return placeHandles(); }
    if (c === 'KeyR') { cfg.warp = DEF.warp.map(q => [...q]); Hm = homography(); return placeHandles(); }
    if (c === 'KeyK' || c === 'Enter' || c === 'Escape') { fit(false); return toast('화면 맞춤 저장'); }
    return;
  }
  if (c === 'ArrowUp') { e.preventDefault(); return vol(cfg.vol + .05); } if (c === 'ArrowDown') { e.preventDefault(); return vol(cfg.vol - .05); }
  if (c === 'KeyM') { cfg.muted = !cfg.muted; sound.setMuted(cfg.muted); save(); return toast(cfg.muted ? '소리 끔' : '소리 켬'); }
  if (nearMidnight() && !Q.has('t')) return; // nothing may interrupt the last minute
  switch (c) {
    case 'KeyH': case 'Slash': { const p = $('#panel'); p.hidden = !p.hidden; document.body.classList.remove('idle'); showStat(); wake(); break; }
    case 'KeyT': { const on = !clock.reh; sound.start(); rehearse(on); toast(on ? '리허설: 자정 20초 전' : '실제 카운트다운으로 돌아왔습니다'); break; }
    case 'KeyK': fit(true); break;
    case 'KeyF': cfg.flipX = !cfg.flipX; Hm = homography(); save(); toast(cfg.flipX ? '좌우 반전' : '좌우 반전 해제'); break;
    case 'KeyV': cfg.flipY = !cfg.flipY; Hm = homography(); save(); toast(cfg.flipY ? '상하 반전' : '상하 반전 해제'); break;
    case 'BracketLeft': case 'BracketRight': cfg.exposure = clamp(cfg.exposure * (c === 'BracketLeft' ? 1 / 1.1 : 1.1), .3, 4); save(); toast(`밝기 ${Math.round(cfg.exposure * 100)}%`); break;
    case 'Comma': case 'Period': cfg.offset += c === 'Comma' ? -100 : 100; save(); toast(`시계 보정 ${(cfg.offset / 1000).toFixed(1)}초`); break;
    case 'Space': e.preventDefault(); { const col = clock.remain() > 0 ? [PEARL, hexLin('#BFD8FF')] : [SAEK[Math.random() * 10 | 0], SAEK[Math.random() * 10 | 0]]; show.at(0, () => show.rocket(rnd(2.6), 1.6 + Math.random() * .7, -3.2, ['chrys', 'peony', 'saek', 'willow', 'ring'][Math.random() * (clock.remain() > 0 ? 2 : 5) | 0], col, 1)); } break;
    case 'KeyS': if (!show.sheep && Math.abs(clock.remain()) > 62) show.sheepRun(simT, clock.remain() > 0 ? 0 : 1); break;
    case 'Enter': if (document.fullscreenElement) document.exitFullscreen(); else start(); break;
    case 'Escape': $('#panel').hidden = true; if (clock.reh) { rehearse(false); toast('실제 카운트다운으로 돌아왔습니다'); } break;
  }
});

(async () => {
  if (Q.has('kiosk')) start(false); else $('#intro').hidden = false;
  await boot(); if (Q.has('t')) rehearse(true, +Q.get('t')); requestAnimationFrame(loop);
})();
window.__cd = { show, clock, cfg, rehearse, sound, fr, get R() { return R; }, get scale() { return scale; }, get period() { return period; }, stat, adapt };
