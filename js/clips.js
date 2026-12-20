// Kurgu modeli: klipler, geçişler, klip çizimi ve video kaynaklarının oynatılması.
(function () {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = x => 1 - Math.pow(1 - clamp(x), 3);
  const EPS = 0.02, MIN = 0.1;
  const TRANS = [['cut', 'Kesme'], ['dissolve', 'Erime'], ['black', 'Siyaha geçiş'], ['flash', 'Beyaz flaş'], ['slide', 'Kaydırma'], ['zoom', 'Yakınlaşma'], ['wipe', 'Silme']];
  const LOOKS = [['', 'Yok', ''], ['bw', 'Siyah beyaz', 'grayscale(1) contrast(1.12)'], ['film', 'Film', 'contrast(1.12) saturate(.78) sepia(.16)'], ['warm', 'Sıcak', 'sepia(.28) saturate(1.25)'], ['cold', 'Soğuk', 'hue-rotate(-12deg) saturate(.82) brightness(.96)'], ['vivid', 'Canlı', 'saturate(1.45) contrast(1.08)'], ['faded', 'Soluk', 'contrast(.82) brightness(1.08) saturate(.7)']];
  const BLENDS = [['source-over', 'Normal'], ['screen', 'Ekran (siyahı siler)'], ['multiply', 'Çarpma (beyazı siler)'], ['overlay', 'Kaplama'], ['lighter', 'Işık ekle']];
  const MOTIONS = [['', 'Yok'], ['in', 'Yavaş yakınlaş'], ['out', 'Yavaş uzaklaş'], ['left', 'Sola kay'], ['right', 'Sağa kay']];

  const uid = () => Math.random().toString(36).slice(2, 10);
  const end = c => c.start + c.dur;
  const onLayer = (P, l) => P.clips.filter(c => c.layer === l).sort((a, b) => a.start - b.start);
  const make = o => ({ id: uid(), kind: 'media', asset: null, layer: 0, start: 0, in: 0, dur: 4, speed: 1, fit: 'cover', fr: { h: { x: 0, y: 0, s: 1 }, v: { x: 0, y: 0, s: 1 } }, only: '', opacity: 1, blend: 'source-over', look: '', br: 1, co: 1, sa: 1, motion: '', trans: 'cut', transDur: 0.5, fadeOut: 0, vol: 0, text: '', size: 1, anim: '', ...o });
  const copy = (c, o) => ({ ...JSON.parse(JSON.stringify(c)), id: uid(), ...o });

  // [a,b) aralığını katmanda boşaltır: içinde kalan silinir, taşan kırpılır, saran ikiye bölünür.
  function carve(P, layer, a, b, keep) {
    const out = [];
    for (const c of P.clips) {
      if (c.layer !== layer || c.id === keep || end(c) <= a + 1e-4 || c.start >= b - 1e-4) { out.push(c); continue; }
      const right = end(c) - b;
      if (right >= MIN) out.push(copy(c, { start: b, in: c.in + (b - c.start) * c.speed, dur: right, trans: 'cut' }));
      if (a - c.start >= MIN) { c.dur = a - c.start; if (right > 0) c.fadeOut = 0; out.push(c); }
    }
    P.clips = out;
  }
  function split(P, c, t) {
    if (t - c.start < MIN || end(c) - t < MIN) return null;
    const r = copy(c, { start: t, in: c.in + (t - c.start) * c.speed, dur: end(c) - t, trans: 'cut' });
    c.dur = t - c.start; c.fadeOut = 0; P.clips.push(r); return r;
  }

  // t anında çizilecek klipler, alttan üste. Geçişte önceki klip de sürer.
  function active(P, t) {
    const out = [];
    for (let l = 0; l < 3; l++) {
      const cs = onLayer(P, l), c = cs.find(c => t >= c.start - 1e-6 && t < end(c) - 1e-6);
      if (!c) continue;
      const d = Math.min(c.transDur, c.dur), k = c.trans !== 'cut' && d > 0 ? clamp((t - c.start) / d) : 1;
      if (k < 1) { const p = cs.find(o => o !== c && Math.abs(end(o) - c.start) < EPS); if (p) out.push({ c: p, k, trans: c.trans, out: true }); }
      out.push({ c, k, trans: c.trans, out: false });
    }
    return out;
  }
  const srcTime = (c, t, a) => clamp(c.in + (t - c.start) * c.speed, 0, Math.max(0, a.dur - 0.05));

  // paintText: yazı klipleri için render.js'ten gelir
  function drawClip(ctx, fmt, f, t, item, media, env, scale, paintText) {
    const { c, k, trans, out } = item, { W, H } = f;
    if (c.only && c.only !== fmt) return;
    let alpha = c.opacity, dx = 0, dy = 0, z = 1, veil = null; const e = ease(k);
    if (k < 1) {
      if (trans === 'dissolve') { if (!out) alpha *= k; }
      else if (trans === 'black') { if (out ? k >= 0.5 : k < 0.5) return; veil = `rgba(0,0,0,${out ? k * 2 : 2 - k * 2})`; }
      else if (trans === 'flash') { if (out) return; veil = `rgba(255,255,255,${(1 - k) * 0.9})`; }
      else if (trans === 'slide') dx = out ? -W * e : W * (1 - e);
      else if (trans === 'zoom') { z = out ? 1 + e * 0.5 : 1.35 - 0.35 * e; if (!out) alpha *= k; }
    }
    if (c.fadeOut > 0 && !out) alpha *= clamp((end(c) - t) / c.fadeOut);
    if (alpha <= 0) return;
    const fr = c.fr[fmt], m = clamp((t - c.start) / c.dur);
    if (c.motion === 'in') z *= 1 + 0.12 * m; if (c.motion === 'out') z *= 1.12 - 0.12 * m;
    if (c.motion === 'left' || c.motion === 'right') { z *= 1.12; dx += (c.motion === 'left' ? 1 : -1) * (0.05 - 0.1 * m) * W; }
    dx += fr.x * W; dy += fr.y * H; z *= fr.s;
    ctx.save();
    if (trans === 'wipe' && k < 1 && !out) { ctx.beginPath(); ctx.rect(0, 0, W * e, H); ctx.clip(); }
    ctx.globalAlpha = alpha; ctx.globalCompositeOperation = c.blend;
    if (c.kind === 'text') { ctx.translate(W / 2 + dx, H / 2 + dy); ctx.scale(z, z); paintText(c); }
    else {
      const src = media.source?.(c); if (!src) { ctx.restore(); return; }
      const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
      const s = (c.fit === 'cover' ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh)) * z * (1 + env.zoom * 0.09);
      const look = LOOKS.find(l => l[0] === c.look)?.[2] || '';
      const fine = (c.br !== 1 ? `brightness(${c.br}) ` : '') + (c.co !== 1 ? `contrast(${c.co}) ` : '') + (c.sa !== 1 ? `saturate(${c.sa})` : '');
      const fl = `${look} ${fine}`.trim(); let pic = src;
      if (fl) { if (Filters.native) ctx.filter = fl; else pic = Filters.color(src, sw, sh, Math.min(1, s * scale), fl); }
      ctx.drawImage(pic, W / 2 + dx - sw * s / 2, H / 2 + dy - sh * s / 2, sw * s, sh * s);
      ctx.filter = 'none';
    }
    if (veil) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = veil; ctx.fillRect(-W, -H, W * 3, H * 3); }
    ctx.restore();
  }

  // Her klibin kendi <video> öğesi olur; aynı dosyanın iki parçası geçişte birlikte görünebilsin.
  class Player {
    constructor(assets, onFrame) { this.assets = assets; this.pool = new Map(); this.onFrame = onFrame || (() => {}); }
    asset(c) { const a = this.assets.get(c.asset); return a && !a.missing ? a : null; }
    element(c) {
      let v = this.pool.get(c.id); const a = this.asset(c);
      if (v && v._asset !== c.asset) { this.drop(c.id); v = null; }
      if (!v) {
        v = document.createElement('video'); v._asset = c.asset; v.preload = 'auto'; v.playsInline = true; v.muted = true; v.preservesPitch = false;
        v.addEventListener('seeked', () => this.onFrame()); v.addEventListener('loadeddata', () => this.onFrame());
        v.src = a.url; this.pool.set(c.id, v);
      }
      return v;
    }
    source(c) {
      const a = this.asset(c); if (!a) return null;
      if (a.kind === 'image') return a.bitmap;
      const v = this.pool.get(c.id); return v && v.readyState >= 2 ? v : null;
    }
    drop(id) { const v = this.pool.get(id); if (v) { v.pause(); v.removeAttribute('src'); v.load(); this.pool.delete(id); } }
    dispose() { for (const id of [...this.pool.keys()]) this.drop(id); }
    videos(P, t) { return active(P, t).filter(i => i.c.kind === 'media' && this.asset(i.c)?.kind === 'video'); }
    sync(P, t, playing, rate) {
      const act = this.videos(P, t), ids = new Set(act.map(i => i.c.id));
      for (const { c, out } of act) {
        const v = this.element(c), a = this.asset(c), want = srcTime(c, t, a) + 0.002, frozen = want >= a.dur - 0.051;
        v.muted = !(c.vol > 0) || out || !!v._quiet; v.volume = clamp(c.vol);
        if (playing && !frozen) {
          v.playbackRate = clamp(c.speed * rate, 0.0625, 16);
          if (!v.seeking && Math.abs(v.currentTime - want) > 0.15) v.currentTime = want;
          if (v.paused) v.play().catch(e => { if (e.name === 'NotAllowedError') v._quiet = true; });
        } else { if (!v.paused) v.pause(); if (!v.seeking && Math.abs(v.currentTime - want) > 0.015) v.currentTime = want; }
      }
      for (const c of P.clips) { // birazdan gelecek klibi başlangıcına sarıp beklet
        if (ids.has(c.id) || c.kind !== 'media' || this.asset(c)?.kind !== 'video') continue;
        if (c.start > t && c.start < t + 2) { const v = this.element(c); v.pause(); if (!v.seeking && Math.abs(v.currentTime - c.in) > 0.03) v.currentTime = c.in; ids.add(c.id); }
      }
      for (const id of [...this.pool.keys()]) if (!ids.has(id)) this.drop(id);
    }
    async exact(P, t) { // dışa aktarma: tam kareye sar ve bekle
      const act = this.videos(P, t), ids = new Set(act.map(i => i.c.id));
      for (const id of [...this.pool.keys()]) if (!ids.has(id)) this.drop(id);
      await Promise.all(act.map(async ({ c }) => {
        const v = this.element(c), a = this.asset(c);
        const on = (ev) => new Promise((ok, no) => {
          const done = () => { clearTimeout(tm); v.removeEventListener(ev, done); v.removeEventListener('error', bad); ok(); };
          const bad = () => { clearTimeout(tm); no(new Error(`"${a.name}" okunamadı.`)); };
          const tm = setTimeout(bad, 20000); v.addEventListener(ev, done); v.addEventListener('error', bad);
        });
        if (v.readyState < 2) await on('loadeddata');
        const want = srcTime(c, t, a) + 0.002;
        if (Math.abs(v.currentTime - want) > 0.0005) { const p = on('seeked'); v.currentTime = want; await p; }
      }));
    }
  }

  // Şarkı + sesi açık klipler -> tek zaman çizelgesi sesi
  async function mixdown(P, assets, song, total) {
    const loud = P.clips.filter(c => c.kind === 'media' && c.vol > 0 && assets.get(c.asset)?.kind === 'video' && !assets.get(c.asset).missing);
    if (song && !loud.length) return Sound.place(song, P.songOffset, total);
    const sr = song?.sampleRate || 48000, ctx = new OfflineAudioContext(2, Math.max(1, Math.round(total * sr)), sr), cache = new Map();
    const add = (buffer, at, offset, dur, rate, vol, fadeOut) => {
      const n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = buffer; n.playbackRate.value = rate; g.gain.value = vol;
      if (dur != null) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.02); const z = Math.max(0.02, fadeOut || 0); g.gain.setValueAtTime(vol, Math.max(at + 0.02, at + dur - z)); g.gain.linearRampToValueAtTime(0, at + dur); }
      n.connect(g).connect(ctx.destination); dur != null ? n.start(at, offset, dur * rate) : n.start(at, offset);
    };
    for (const c of loud) {
      const a = assets.get(c.asset);
      if (!cache.has(a)) cache.set(a, await new OfflineAudioContext(2, 1, sr).decodeAudioData(await a.file.arrayBuffer()).catch(() => null)); // sessiz video olabilir
      const b = cache.get(a); if (b && c.in < b.duration) add(b, c.start, c.in, c.dur, c.speed, c.vol, c.fadeOut);
    }
    const mix = await ctx.startRendering(); if (!song) return mix;
    const base = Sound.place(song, P.songOffset, total); // şarkının örnekleri aynen kalır, klip sesi üstüne eklenir
    for (let c = 0; c < 2; c++) { const m = mix.getChannelData(c), b = base.getChannelData(Math.min(c, base.numberOfChannels - 1)); for (let i = 0; i < m.length; i++) m[i] += b[i] || 0; }
    return mix;
  }

  window.Clips = { TRANS, LOOKS, BLENDS, MOTIONS, MIN, uid, end, onLayer, make, copy, carve, split, active, drawClip, Player, mixdown };
})();
