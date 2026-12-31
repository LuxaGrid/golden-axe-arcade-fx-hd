'use strict';
const $ = id => document.getElementById(id), ask = new URLSearchParams(location.search);
const phone = matchMedia('(pointer:coarse)').matches;
const getFile = async function (url, name) {
  const c = self.caches ? await caches.open(name).catch(() => 0) : 0, had = c && await c.match(url).catch(() => 0); if (had) return had;
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); if (c) c.put(url, r.clone()).catch(() => {}); return r;
};
const Web = {
  version: '6cc833f19b', budget: +ask.get('mb') || (phone ? 220 : 600), left: 0, frames: 0, queue: [], busy: 0, ready: [], stats: {fetched: 0, longest: 0},
  size() { const k = Math.min(devicePixelRatio || 1, phone ? 2 : 3); return [Math.round(innerWidth * k), Math.round(innerHeight * k)]; },
  // Files are kept by the browser after the first time, so later visits start faster and use no data.
  get(url) { return getFile(url, 'arcadefx-' + this.version); },
  // Unpacking happens in helpers beside the game: Safari would otherwise stop the game for every large picture.
  hands: null, jobs: new Map(), turn: 0, serial: 0,
  unpack(url) {
    if (!this.hands) {
      const code = 'const getFile = ' + getFile + `;onmessage = async e => { const {n, url, shelf} = e.data; try { const b = await (await getFile(url, shelf)).blob(), pic = await createImageBitmap(b, {premultiplyAlpha: 'none', colorSpaceConversion: 'none'}); postMessage({n, pic}, [pic]); } catch (x) { postMessage({n, bad: String(x)}); } };`;
      const src = URL.createObjectURL(new Blob([code], {type: 'text/javascript'}));
      this.hands = Array.from({length: 3}, () => { const w = new Worker(src); w.onmessage = e => { const j = this.jobs.get(e.data.n); this.jobs.delete(e.data.n); e.data.pic ? j[0](e.data.pic) : j[1](e.data.bad); }; return w; });
    }
    return new Promise((ok, no) => { const n = ++this.serial; this.jobs.set(n, [ok, no]); this.hands[this.turn++ % 3].postMessage({n, url: new URL(url, location.href).href, shelf: 'arcadefx-' + this.version}); });
  },
  want(i, id, url, mips, ahead) { const j = {i, id, url, mips, ahead}; ahead ? this.queue.unshift(j) : this.queue.push(j); if (!this.held) { this.held = true; Promise.resolve().then(() => { this.held = false; this.next(); }); } },
  hurry(i) { for (const l of [this.queue, this.ready]) { const k = l.findIndex(r => r.i === i); if (k >= 0) { const j = l.splice(k, 1)[0]; j.ahead = false; l === this.queue ? l.push(j) : l.unshift(j); this.next(); } } },
  async fill() {                                               // when nothing else is going on, fetch the rest of the art for the later stages
    if (navigator.connection && navigator.connection.saveData || !window.caches) return;
    const names = FS.readFile('/pack/sizes.txt', {encoding: 'utf8'}).split('\n').map(l => 'pack/' + l.split('.png')[0] + '.webp').concat('pack/dragon.bin');
    for (const n of names) { while (this.busy || document.hidden) await new Promise(r => setTimeout(r, 250)); try { const r = await this.get(n); await r.arrayBuffer(); this.stats.kept = (this.stats.kept || 0) + 1; } catch (e) { await new Promise(r => setTimeout(r, 3000)); } }
  },
  leave() { this.save(); location.reload(); },
  next() {
    while (this.queue.length && this.busy < (this.queue[this.queue.length - 1].ahead ? 3 : 6)) {      // some places are kept free for what is on screen now
      const j = this.queue.pop(); if (!Module._web_wanted(j.i)) continue;      // newest first; skip what is no longer on screen
      this.busy++;
      this.unpack(j.url)
        .then(b => { j.pic = b; j.ahead ? this.ready.push(j) : this.ready.unshift(j); this.stats.fetched++; }).catch(e => { console.warn('picture', j.url, e); setTimeout(() => Module._web_done(j.i, 0), 1500); })
        .finally(() => { this.busy--; this.next(); });
    }
  },
  put(id, src, mips) {
    const gl = GL.currentContext.GLctx, was = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, GL.textures[id]); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, was);
  },
  upload() {                                                   // a little per picture shown, so that the game never stops for it
    this.frames++; let room = this.ready.length && !this.ready[0].ahead ? 40e6 : 5e6;
    while (this.ready.length && room > 0) { const j = this.ready.shift(), t = performance.now(); this.put(j.id, j.pic, j.mips); room -= j.pic.width * j.pic.height * 4; j.pic.close(); Module._web_done(j.i, 1); this.stats.longest = Math.max(this.stats.longest, performance.now() - t); }
  },
  fingers: new Map(),
  fingersTo(at, most) {
    const c = $('canvas').getBoundingClientRect(), kx = Module.canvas.width / (c.width || 1), ky = Module.canvas.height / (c.height || 1); let n = 0;
    for (const [id, f] of this.fingers) { if (f.gone && this.frames >= f.from + 3) { this.fingers.delete(id); continue; } if (n < most) { HEAPF32[at + n * 2] = (f.x - c.left) * kx; HEAPF32[at + n * 2 + 1] = (f.y - c.top) * ky; n++; } }
    return n;
  },
  drop(id) { this.put(id, null, true); },
  // the dragon's film
  reel: null, shots: new Map(),
  film(n, at, size) {
    if (!this.reel) this.reel = this.get('pack/dragon.bin').then(r => r.blob());
    if (this.shots.has(n)) return; const s = {}; this.shots.set(n, s);
    this.reel.then(b => createImageBitmap(b.slice(at, at + size, 'image/jpeg'))).then(p => { s.pic = p; }).catch(() => this.shots.delete(n));
  },
  filmShow(id, n) {
    let best = -1; for (const [k, s] of this.shots) if (s.pic && k <= n && k > best) best = k;
    if (best >= 0) this.put(id, this.shots.get(best).pic, false);
    for (const [k, s] of this.shots) if (s.pic && (k < best || k > n + 12)) { s.pic.close(); this.shots.delete(k); }
    return best;
  },
  // Sound: every piece carries the moment it belongs to on the sound card's own clock.
  ctx: null, sent: 0, node: null, LEAD: 2000,
  wake() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    if (!this.ctx) { try { navigator.audioSession && (navigator.audioSession.type = 'playback'); } catch (e) {} this.ctx = new AC({sampleRate: 48000, latencyHint: 'interactive'}); }
    if (this.ctx.state !== 'running') this.ctx.resume();
  },
  async audioOpen() {
    this.wake(); const c = this.ctx, SIZE = 32768; if (!c) return;
    if (c.audioWorklet) {
      const code = `registerProcessor('arcade', class extends AudioWorkletProcessor {
        constructor() { super(); this.b = [new Float32Array(${SIZE}), new Float32Array(${SIZE})]; this.end = 0; this.gaps = 0;
          this.port.onmessage = e => { const {at, d} = e.data, n = d.length / 2; for (let i = 0; i < n; i++) { const k = (at + i) % ${SIZE}; this.b[0][k] = d[i * 2] / 32768; this.b[1][k] = d[i * 2 + 1] / 32768; } this.end = at + n; if (at < currentFrame) this.port.postMessage(++this.gaps); }; }
        process(_, out) { const o = out[0]; for (let i = 0; i < o[0].length; i++) { const f = currentFrame + i, k = f % ${SIZE}, on = f < this.end; o[0][i] = on ? this.b[0][k] : 0; if (o[1]) o[1][i] = on ? this.b[1][k] : 0; this.b[0][k] = this.b[1][k] = 0; } return true; } });`;
      await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], {type: 'text/javascript'})));
      this.node = new AudioWorkletNode(c, 'arcade', {numberOfInputs: 0, outputChannelCount: [2]}); this.node.port.onmessage = e => { this.stats.gaps = e.data; }; this.node.connect(c.destination);
    } else {                                                   // pages without https only have the older way
      const s = c.createScriptProcessor(512, 0, 2), q = [new Float32Array(SIZE), new Float32Array(SIZE)]; let end = 0;
      s.onaudioprocess = e => { const f0 = Math.round(e.playbackTime * c.sampleRate); for (let ch = 0; ch < 2; ch++) { const o = e.outputBuffer.getChannelData(ch); for (let i = 0; i < o.length; i++) { const f = f0 + i; o[i] = f < end ? q[ch][f % SIZE] : 0; } } };
      this.LEAD = 3200; this.node = {port: {postMessage({at, d}) { for (let i = 0; i < d.length / 2; i++) { q[0][(at + i) % SIZE] = d[i * 2] / 32768; q[1][(at + i) % SIZE] = d[i * 2 + 1] / 32768; } end = at + d.length / 2; }}}; s.connect(c.destination); this.keep = s;
    }
  },
  audioNeed() { if (!this.node || this.ctx.state !== 'running') return 0; const now = Math.floor(this.ctx.currentTime * this.ctx.sampleRate); if (this.sent < now + 256) this.sent = now + 512; return Math.max(0, Math.min(4096, now + this.LEAD - this.sent)); },
  audioPush(pcm, n) { const d = pcm.slice(); this.node.port.postMessage({at: this.sent, d}, [d.buffer]); this.sent += n; },
  save() { try { for (const f of FS.readdir('/')) if (f.endsWith('.txt')) localStorage.setItem('file:' + f, FS.readFile('/' + f, {encoding: 'utf8'})); } catch (e) {} },
  store(mode, act) { return new Promise((ok, no) => { const o = indexedDB.open('arcadefx', 1); o.onupgradeneeded = () => o.result.createObjectStore('f'); o.onerror = no; o.onsuccess = () => { const r = act(o.result.transaction('f', mode).objectStore('f')); r.onsuccess = () => ok(r.result); r.onerror = no; }; }); },
};
document.addEventListener('visibilitychange', () => { Web.left = 1; Web.fingers.clear(); Web.save(); if (Web.ctx) document.hidden ? Web.ctx.suspend() : Web.ctx.resume(); });
for (const e of ['touchend', 'pointerup', 'keydown']) addEventListener(e, () => { if (Web.ctx && Web.ctx.state !== 'running') Web.ctx.resume(); });
// Fingers. Each one counts for at least three pictures, so that even the quickest tap is seen by the game.
for (const kind of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) $('canvas').addEventListener(kind, e => {
  e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); const F = Web.fingers, down = new Set(Array.from(e.touches, t => t.identifier));
  for (const t of e.touches) { const f = F.get(t.identifier); if (f && !f.gone) { f.x = t.clientX; f.y = t.clientY; } else { if (f) F.set('old' + Web.frames + t.identifier, f); F.set(t.identifier, {x: t.clientX, y: t.clientY, from: Web.frames, gone: false}); } }
  for (const [id, f] of F) if (!down.has(id)) f.gone = true;
  if (kind === 'touchstart') $('canvas').focus();
}, {capture: true, passive: false});
if (window.caches) caches.keys().then(k => k.forEach(n => { if (n.startsWith('arcadefx-') && n !== 'arcadefx-' + Web.version) caches.delete(n); })).catch(() => {});
let rom = null;
function check(bytes) { FS.mkdirTree('/roms'); FS.writeFile('/roms/goldnaxe.zip', bytes); return Module.ccall('rom_check', 'string', ['string'], ['/roms/goldnaxe.zip']); }
function ready() { $('go').disabled = false; $('go').textContent = rom ? 'Play' : 'Choose goldnaxe.zip'; if (rom) $('say').textContent = phone ? 'Hold your phone sideways. To play full screen on an iPhone, tap Share, then Add to Home Screen.' : 'Your game file is ready.'; }
$('go').onclick = () => { if (!rom) return $('file').click(); Web.wake(); $('start').style.display = 'none'; $('canvas').style.display = 'block'; document.body.classList.add('playing'); $('canvas').focus(); if (phone && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().then(() => screen.orientation.lock('landscape')).catch(() => {}); setTimeout(() => Web.fill(), 6000); setTimeout(() => Module.callMain(ask.get('seconds') ? ['--seconds', ask.get('seconds')] : []), 30); };
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return; const b = new Uint8Array(await f.arrayBuffer()), bad = check(b);
  $('note').textContent = bad || ''; if (bad) return; rom = b; Web.store('readwrite', s => s.put(b, 'rom')).catch(() => {}); ready();
};
function failed(e) { document.body.classList.remove('playing'); $('canvas').style.display = 'none'; $('start').style.display = 'flex'; $('note').textContent = 'The game stopped: ' + e; $('go').textContent = 'Reload'; $('go').disabled = false; $('go').onclick = () => location.reload(); }
if (!window.WebGL2RenderingContext || !window.DecompressionStream || !window.createImageBitmap) { $('go').textContent = 'Not supported'; $('note').textContent = 'This browser is too old. On iPhone and iPad it needs iOS 16.4 or newer.'; }
var Module = {
  instantiateWasm(imports, done) {
    Web.get('game.bin').then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).then(b => WebAssembly.instantiate(b, imports)).then(r => done(r.instance, r.module)).catch(e => failed(e));
    return {};
  },
  canvas: $('canvas'), noInitialRun: true, print: t => console.log(t), printErr: t => console.warn(t),
  setStatus(t) { const m = /\((\d+)\/(\d+)\)/.exec(t || ''); if (m && +m[2]) $('go').textContent = `Loading ${Math.round(100 * m[1] / m[2])}%`; },
  async onRuntimeInitialized() {
    for (const k of Object.keys(localStorage)) if (k.startsWith('file:')) FS.writeFile('/' + k.slice(5), localStorage.getItem(k));
    if (!phone && !localStorage.getItem('file:controls.txt')) FS.writeFile('/controls.txt', '1');      // no on-screen buttons on a computer until the screen is touched
    try { const b = await Web.store('readonly', s => s.get('rom')); if (b && !check(b)) rom = b; } catch (e) {}
    ready();
  },
  onAbort(e) { failed(e); },
};
