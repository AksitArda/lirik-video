// Çizim motoru. Önizleme de dışa aktarma da aynı drawFrame'i kullanır; sonuç yalnızca t'ye bağlıdır.
(function () {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = x => 1 - Math.pow(1 - clamp(x), 3);
  const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };

  const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const rgba = (c, a) => `rgba(${hex(c).join(',')},${a})`;
  const mix = (a, b, k) => { const x = hex(a), y = hex(b); return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], k))).join(',')})`; };

  const FORMATS = {
    h: { W: 1920, H: 1080, left: 170, right: 170, top: 110, bottom: 130, rows: 2, base: 94 },
    // Dikeyde üst, alt ve sağda TikTok / Reels / Shorts düğmelerine pay bırakılır.
    v: { W: 1080, H: 1920, left: 90, right: 130, top: 240, bottom: 420, rows: 4, base: 90 },
  };

  // ---------- zamanlama ----------
  const upperLocale = lines => /[ğışİĞŞ]/.test(lines.map(l => l.text).join(' ')) ? 'tr' : 'en';

  function compileLines(P) {
    const loc = upperLocale(P.lines);
    const src = P.lines.filter(l => l.start != null && l.text.trim()).slice().sort((a, b) => a.start - b.start);
    return src.map((l, i) => {
      const text = P.upper ? l.text.toLocaleUpperCase(loc) : l.text;
      const parts = text.trim().split(/\s+/);
      const next = src[i + 1]?.start ?? Infinity;
      const tapped = l.words && l.words.length === parts.length && l.words.every(x => x != null);
      const est = tapped ? l.words[l.words.length - 1] - l.start + 0.8 : Math.max(1.2, text.length * 0.11 + 0.5);
      let end = l.end != null ? Math.min(l.end, next) : (next - l.start <= est + 4 ? next : l.start + est + 1.5);
      end = Math.max(end, l.start + 0.05);
      const span = l.end != null ? (end - l.start) * 0.96 : Math.min((end - l.start) * 0.92, est);
      const weights = parts.map(p => p.length + 2), total = weights.reduce((a, b) => a + b, 0);
      let acc = 0;
      const words = parts.map((p, j) => {
        const s = tapped ? l.words[j] : l.start + span * acc / total;
        acc += weights[j];
        const e = tapped ? Math.min(l.words[j + 1] ?? end, s + 1.6) : l.start + span * acc / total;
        return { text: p, start: s, end: Math.max(e, s + 0.04) };
      });
      return { id: i, words, start: l.start, end };
    });
  }

  // ---------- metin yerleşimi ----------
  let cache = new Map();
  const clearLayouts = () => { cache = new Map(); };
  const fontStr = (P, size) => `${P.weight} ${size}px ${P.font}, "Helvetica Neue", sans-serif`;

  function wrap(ctx, words, maxW) {
    const space = ctx.measureText(' ').width;
    const rows = []; let row = null;
    words.forEach((w, i) => {
      const width = ctx.measureText(w.text).width;
      if (row && row.w + space + width <= maxW) { row.items.push({ i, x: row.w + space, w: width }); row.w += space + width; }
      else { row = { w: width, items: [{ i, x: 0, w: width }] }; rows.push(row); }
    });
    return rows;
  }

  function layout(ctx, P, words, maxW, maxRows, base) {
    const key = [words.map(w => w.text).join(' '), maxW, maxRows, base, P.font, P.weight].join('|');
    const hit = cache.get(key);
    if (hit) return hit;
    let size = base, rows;
    for (; ; size *= 0.94) {
      ctx.font = fontStr(P, size);
      rows = wrap(ctx, words, maxW);
      if (size < 24 || (rows.length <= maxRows && rows.every(r => r.w <= maxW))) break;
    }
    if (rows.length > 1) { // satırları dengele: son satırda tek kelime kalmasın
      let lo = maxW * 0.4, hi = maxW;
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) / 2, r = wrap(ctx, words, mid);
        if (r.length <= rows.length && r.every(x => x.w <= mid)) { hi = mid; rows = r; } else lo = mid;
      }
    }
    const L = { size, rows, lh: size * 1.2, h: rows.length * size * 1.2, w: Math.max(...rows.map(r => r.w)) };
    if (cache.size > 1500) cache.clear();
    cache.set(key, L);
    return L;
  }

  // Bloğu (0,0) merkezli çizer; paint(word, x, y, width, size) her kelime için çağrılır.
  function eachWord(L, align, fn) {
    L.rows.forEach((r, ri) => {
      const x0 = align === 'left' ? 0 : -r.w / 2;
      const y = -L.h / 2 + (ri + 0.5) * L.lh;
      for (const it of r.items) fn(it.i, x0 + it.x, y, it.w);
    });
  }

  // ---------- arka plan ----------
  let noise;
  function grain(ctx, W, H, t) {
    if (!noise) {
      noise = document.createElement('canvas'); noise.width = noise.height = 256;
      const c = noise.getContext('2d'), d = c.createImageData(256, 256);
      let s = 7;
      for (let i = 0; i < d.data.length; i += 4) {
        s = (s * 16807) % 2147483647;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = (s >> 9) & 255; d.data[i + 3] = 11;
      }
      c.putImageData(d, 0, 0);
    }
    const f = Math.floor(t * 12);
    ctx.save();
    ctx.translate(-((f * 97) % 256), -((f * 61) % 256));
    ctx.fillStyle = ctx.createPattern(noise, 'repeat');
    ctx.fillRect(0, 0, W + 256, H + 256);
    ctx.restore();
  }

  const blurCache = new Map();
  function blurred(img, W, H, scale, blur, slot) {
    const w = Math.round(W * scale), h = Math.round(H * scale);
    const c0 = blurCache.get(slot);
    if (c0 && c0.img === img && c0.blur === blur) return c0.canvas;
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const c = canvas.getContext('2d');
    const k = Math.max(w / img.width, h / img.height) * (1 + blur * 0.004);
    Filters.blur(c, img, blur * scale, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k);
    blurCache.set(slot, { img, blur, canvas });
    return canvas;
  }

  function background(ctx, fmt, f, t, P, env, scale) {
    const { W, H } = f, beat = env.zoom;
    const img = fmt === 'v' ? (env.imgV || env.imgH) : (env.imgH || env.imgV);
    if (P.bg === 'image' && img) {
      const pic = blurred(img, W, H, scale, P.blur, fmt + scale);
      const z = 1.05 + 0.03 * Math.sin(t * 0.11) + beat * 0.09;
      ctx.drawImage(pic, W / 2 - W * z / 2 + Math.sin(t * 0.07) * W * 0.008, H / 2 - H * z / 2, W * z, H * z);
      ctx.fillStyle = `rgba(0,0,0,${P.dim / 100})`;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = P.c1; ctx.fillRect(0, 0, W, H);
      if (P.bg !== 'solid') {
        const R = Math.max(W, H);
        const blob = (x, y, r, color, a) => {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, rgba(color, a)); g.addColorStop(0.5, rgba(color, a * 0.45)); g.addColorStop(1, rgba(color, 0));
          ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        };
        blob(W * (0.2 + 0.14 * Math.sin(t * 0.19)), H * (0.85 + 0.12 * Math.cos(t * 0.23)), R * (0.72 + beat * 0.3), P.c2, 0.95 );
        blob(W * (0.88 + 0.1 * Math.cos(t * 0.16)), H * (0.12 + 0.14 * Math.sin(t * 0.21)), R * (0.5 + beat * 0.25), P.c2, 0.7);
      }
      grain(ctx, W, H, t);
    }
  }

  function visualizer(ctx, fmt, f, P, env) {
    if (P.viz === 'none' || !env.bands) return;
    const { W, H } = f, n = env.bands.length;
    const x0 = f.left, w = W - f.left - f.right, y = fmt === 'v' ? H - 330 : H - 70, maxH = fmt === 'v' ? 130 : 100;
    ctx.save();
    if (P.viz === 'bars') {
      const step = w / n, bw = step * 0.5;
      ctx.fillStyle = P.hi; ctx.globalAlpha = 0.85;
      for (let i = 0; i < n; i++) {
        const h = Math.max(4, env.bands[i] * maxH);
        ctx.fillRect(x0 + i * step + (step - bw) / 2, y - h, bw, h);
      }
    } else {
      ctx.strokeStyle = P.hi; ctx.lineWidth = 5; ctx.lineJoin = ctx.lineCap = 'round'; ctx.globalAlpha = 0.9;
      ctx.beginPath();
      const pt = i => [x0 + w * i / (n * 2 - 1), y - maxH / 2 + (i % 2 ? -1 : 1) * env.bands[i < n ? n - 1 - i : i - n] * maxH / 2];
      ctx.moveTo(...pt(0));
      for (let i = 1; i < n * 2 - 1; i++) {
        const a = pt(i), b = pt(i + 1);
        ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- söz stilleri ----------
  const glow = (ctx, P, env, k = 1) => { const b = env.glow * k * 60 * env.scale; ctx.shadowBlur = b > 0.5 ? b : 0; ctx.shadowColor = b > 0.5 ? P.hi : 'transparent'; };
  // Kontur ve sert gölgeyle yazar; rengi çağıran ayarlar.
  function say(ctx, P, s, x, y, size) {
    if (P.tShadow > 0) { ctx.save(); const d = size * 0.14 * P.tShadow / 100; ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.fillStyle = P.tStrokeC; ctx.fillText(s, x + d, y + d); ctx.restore(); }
    if (P.tStroke > 0) { ctx.save(); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.strokeStyle = P.tStrokeC; ctx.lineWidth = size * 0.28 * P.tStroke / 100; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); ctx.restore(); }
    ctx.fillText(s, x, y);
  }
  // ---------- yazı animasyonları ----------
  // a: kelimenin başlamasından beri geçen süre (hız uygulanmış), s: yazı boyu, i: kelime sırası.
  // in: kelime ekrana girerken. hot: zaten ekranda duran kelime söylenirken (b: 0-1 vurgu).
  const back = x => { x = clamp(x) - 1; return 1 + 2.7 * x * x * x + 1.7 * x * x; };
  const rnd = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) - 0.5; };
  const bounce = x => { x = clamp(x); const n = 7.5625, d = 2.75; return x < 1 / d ? n * x * x : x < 2 / d ? n * (x -= 1.5 / d) * x + 0.75 : x < 2.5 / d ? n * (x -= 2.25 / d) * x + 0.9375 : n * (x -= 2.625 / d) * x + 0.984375; };
  const ANIMS = {
    '': { name: 'Yükselme', in: (a, s) => { const e = ease(a / 0.32); return { y: (1 - e) * s * 0.45, al: e }; }, hot: () => ({}) },
    slam: { name: 'Çarpma', in: (a, s, i) => { const e = ease(a / 0.16), k = Math.exp(-Math.max(0, a - 0.16) * 14) * (a > 0.16 ? 1 : 0); return { s: lerp(2.8, 1, e) - k * 0.1, al: clamp(a / 0.07), r: (1 - e) * 0.12 * (i % 2 ? 1 : -1) }; }, hot: b => ({ s: 1 + 0.34 * b }) },
    pop: { name: 'Zıplama', in: a => ({ s: Math.max(0.01, back(a / 0.26)), al: clamp(a / 0.05) }), hot: (b, s) => ({ s: 1 + 0.16 * b, y: -s * 0.16 * b }) },
    type: { name: 'Daktilo', in: () => ({}), ch: (a, s, j, n) => ({ al: a >= j / n * 0.24 ? 1 : 0 }), hot: b => ({ s: 1 + 0.1 * b }) },
    drop: { name: 'Düşme', in: () => ({}), ch: (a, s, j, n) => { const x = a - j / n * 0.16; return { y: -(1 - bounce(x / 0.42)) * s * 1.1, al: clamp(x / 0.06) }; }, hot: (b, s) => ({ y: -s * 0.3 * b }) },
    slide: { name: 'Savrulma', in: (a, s, i) => { const e = ease(a / 0.24); return { x: (1 - e) * s * 3.2 * (i % 2 ? 1 : -1), al: clamp(a / 0.1), k: (1 - e) * 0.6 * (i % 2 ? 1 : -1) }; }, hot: (b, s) => ({ k: -0.35 * b }) },
    spin: { name: 'Dönme', in: (a, s, i) => { const e = back(a / 0.34); return { r: (1 - e) * 1.9 * (i % 2 ? 1 : -1), s: lerp(0.3, 1, clamp(e)), al: clamp(a / 0.08) }; }, hot: (b, s, i) => ({ r: 0.16 * b * (i % 2 ? 1 : -1), s: 1 + 0.08 * b }) },
    stretch: { name: 'Uzama', in: a => { const e = back(a / 0.28); return { sy: Math.max(0.01, e), s: 1, sx: lerp(1.5, 1, clamp(e)), al: clamp(a / 0.05) }; }, hot: b => ({ sy: 1 + 0.45 * b }) },
    wave: { name: 'Dalga', in: a => ({ al: ease(a / 0.2) }), ch: (a, s, j, n, t) => ({ y: Math.sin(t * 7 - j * 0.7) * s * 0.1 }), hot: (b, s, i, t) => ({ y: Math.sin(t * 9) * s * 0.12 * b }) },
    shake: { name: 'Titreme', in: a => ({ s: 1 + 0.3 * Math.exp(-a * 9), al: clamp(a / 0.04) }), ch: (a, s, j, n, t) => { const q = Math.floor(t * 24), m = s * (0.022 + 0.16 * Math.exp(-a * 7)); return { x: rnd(q + j * 3.1) * m, y: rnd(q * 1.7 + j * 5.3) * m, r: rnd(q * 2.3 + j) * m / s * 0.6 }; }, hot: (b, s, i, t) => { const q = Math.floor(t * 24); return { x: rnd(q + i) * s * 0.22 * b, y: rnd(q * 1.7 + i) * s * 0.22 * b }; } },
    glitch: { name: 'Bozulma', in: (a, s, i, t) => { const q = Math.floor(t * 18), m = Math.exp(-a * 5) + (rnd(q * 3.3 + i) > 0.42 ? 0.25 : 0); return { al: clamp(a / 0.03), x: rnd(q + i) * s * 0.5 * Math.exp(-a * 8), rgb: m * s * 0.16, k: rnd(q * 2.1) * Math.exp(-a * 7) }; }, hot: (b, s) => ({ rgb: b * s * 0.14 }) },
  };
  const burst = a => a < 0 ? 0 : a < 0.05 ? a / 0.05 : Math.exp(-(a - 0.05) * 7);
  function pose(ctx, o) { ctx.translate(o.x || 0, o.y || 0); if (o.r) ctx.rotate(o.r); if (o.k) ctx.transform(1, 0, o.k, 1, 0, 0); ctx.scale((o.s ?? 1) * (o.sx ?? 1), (o.s ?? 1) * (o.sy ?? 1)); if (o.al != null) ctx.globalAlpha *= clamp(o.al); }
  function ghosts(ctx, o, w, text) { // renk kayması
    if (!(o.rgb > 0.5)) return; ctx.save(); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.globalAlpha *= 0.85;
    ctx.fillStyle = '#ff2b4a'; ctx.fillText(text, -w / 2 - o.rgb, 0); ctx.fillStyle = '#22e6ff'; ctx.fillText(text, -w / 2 + o.rgb, 0); ctx.restore();
  }
  // Giren kelimeyi (x: sol, y: orta) çizer. fillStyle önceden ayarlı olmalı.
  function enter(ctx, P, text, x, y, w, size, age, i, t, type = P.anim) {
    const A = ANIMS[type] || ANIMS[''], a = age * (P.animSpd || 1); if (a <= 0) return;
    const o = A.in(a, size, i, t); ctx.save(); ctx.translate(x + w / 2, y); pose(ctx, o);
    if (!A.ch) { ghosts(ctx, o, w, text); say(ctx, P, text, -w / 2, 0, size); }
    else { const cs = [...text]; let pre = ''; cs.forEach((c, j) => { const cx = ctx.measureText(pre).width, cw = ctx.measureText(c).width, q = A.ch(a, size, j, cs.length, t); pre += c; if (q.al === 0) return; ctx.save(); ctx.translate(-w / 2 + cx + cw / 2, 0); pose(ctx, q); say(ctx, P, c, -cw / 2, 0, size); ctx.restore(); }); }
    ctx.restore();
  }

  const GAP = 3;
  // Satırlar arası uzun boşluklarda liste kaybolur, sonraki satırdan 1 sn önce geri gelir.
  function scroller(ctx, f, t, P, lines, env, opt) {
    const advance = k => k === 0 ? -Infinity : (lines[k].start - lines[k - 1].end > GAP ? lines[k - 1].end + 0.7 : lines[k].start - 0.22);
    let cur = 0;
    while (cur + 1 < lines.length && advance(cur + 1) <= t) cur++;
    const s = cur === 0 ? 0 : cur - 1 + ease((t - advance(cur)) / 0.45);

    const prev = [...lines].reverse().find(l => l.start <= t), next = lines.find(l => l.start > t);
    const fadeOut = prev ? 1 - smooth((t - prev.end) / 0.6) : 0;
    const fadeIn = next ? smooth((t - (next.start - 1)) / 0.6) : 0;
    const tight = prev && next && next.start - prev.end <= GAP;
    const group = tight ? 1 : Math.max(fadeOut, fadeIn);
    if (group <= 0) return;

    const maxW = f.W - f.left - f.right;
    const from = Math.max(0, Math.floor(s) - opt.before - 1), to = Math.min(lines.length - 1, Math.ceil(s) + opt.after + 1);
    const items = []; let y = 0;
    for (let k = from; k <= to; k++) {
      const L = layout(ctx, P, lines[k].words, maxW, f.rows, f.base * opt.size * P.size);
      const near = clamp(1 - Math.abs(k - s)), sc = lerp(opt.small, 1, near), h = L.h * sc;
      items.push({ k, L, near, sc, y: y + h / 2 });
      y += h + opt.gap * P.size;
    }
    const at = k => items.find(i => i.k === k)?.y;
    const a = at(Math.floor(s)), b = at(Math.ceil(s));
    const anchor = lerp(a, b, s - Math.floor(s));
    const cy = (f.top + f.H - f.bottom) / 2 + (opt.shift || 0) * f.H;

    for (const it of items) {
      const d = it.k - s;
      const edge = d < 0 ? clamp(opt.before + 1 + d) : clamp(opt.after + 1 - d);
      const alpha = group * edge * lerp(opt.dim, 1, it.near);
      if (alpha < 0.01) continue;
      const line = lines[it.k];
      ctx.save();
      ctx.translate(opt.align === 'left' ? f.left : f.left + maxW / 2, cy + it.y - anchor);
      const kick = it.sc * (1 + env.txt * 0.14 * it.near);
      ctx.scale(kick, kick); glow(ctx, P, env, it.near);
      ctx.font = fontStr(P, it.L.size);
      ctx.globalAlpha = alpha;
      eachWord(it.L, opt.align, (i, x, yy, w) => {
        const word = line.words[i], p = clamp((t - word.start) / (word.end - word.start)), size = it.L.size, b = it.near > 0.3 ? burst((t - word.start) * P.animSpd) : 0;
        ctx.save(); ctx.translate(x + w / 2, yy); x = -w / 2; yy = 0;
        if (b > 0.01 && P.anim) { const o = ANIMS[P.anim]?.hot(b, size, i, t) || {}; pose(ctx, o); ghosts(ctx, o, w, word.text); }
        word3(word, p, x, yy, w); ctx.restore();
      });
      function word3(word, p, x, yy, w) {
        ctx.fillStyle = P.text;
        if (!opt.fill || p <= 0 || it.near < 0.02) { say(ctx, P, word.text, x, yy, it.L.size); return; }
        const pad = it.L.size * 0.12, cut = p >= 1 ? x + w + pad : x + w * p, hh = it.L.size;
        if (p < 1) {
          ctx.save(); ctx.beginPath(); ctx.rect(cut, yy - hh, w + pad * 4, hh * 2); ctx.clip();
          say(ctx, P, word.text, x, yy, it.L.size); ctx.restore();
        }
        ctx.save(); ctx.beginPath(); ctx.rect(x - pad, yy - hh, cut - x + pad, hh * 2); ctx.clip();
        ctx.fillStyle = it.near >= 1 ? P.hi : mix(P.text, P.hi, it.near);
        say(ctx, P, word.text, x, yy, it.L.size); ctx.restore();
      }
      ctx.restore();
    }
  }

  const STYLES = {
    karaoke: (ctx, f, t, P, L, env) => scroller(ctx, f, t, P, L, env, { before: 1, after: 1, small: 0.55, dim: 0.5, size: 1, gap: 54, align: 'center', fill: true }),
    flow: (ctx, f, t, P, L, env) => scroller(ctx, f, t, P, L, env, { before: 1, after: 3, small: 0.94, dim: 0.28, size: 0.92, gap: 44, align: 'left', fill: false, shift: -0.08 }),
    focus(ctx, f, t, P, lines, env) {
      const line = lines.find(l => t >= l.start - 0.05 && t < l.end);
      if (!line) return;
      const maxW = f.W - f.left - f.right;
      const L = layout(ctx, P, line.words, maxW, f.rows + 1, f.base * 1.3 * P.size);
      const out = smooth((line.end - t) / 0.22);
      ctx.save();
      ctx.translate(f.left + maxW / 2, (f.top + f.H - f.bottom) / 2);
      ctx.font = fontStr(P, L.size);
      ctx.scale(1 + env.txt * 0.12, 1 + env.txt * 0.12); glow(ctx, P, env);
      ctx.globalAlpha = out;
      eachWord(L, 'center', (i, x, y, ww) => {
        const w = line.words[i];
        ctx.fillStyle = mix(P.hi, P.text, smooth((t - w.end) / 0.35));
        enter(ctx, P, w.text, x, y, ww, L.size, t - w.start + 0.06, i, t);
      });
      ctx.restore();
    },
    word(ctx, f, t, P, lines, env) {
      const line = lines.find(l => t >= l.start && t < l.end);
      if (!line) return;
      let i = 0;
      while (i + 1 < line.words.length && line.words[i + 1].start <= t) i++;
      const w = line.words[i], maxW = f.W - f.left - f.right;
      const L = layout(ctx, P, [w], maxW, 1, f.base * 2.5 * P.size);
      const e = ease((t - w.start) / 0.16), out = i === line.words.length - 1 ? smooth((line.end - t) / 0.18) : 1;
      ctx.save();
      ctx.translate(f.left + maxW / 2, (f.top + f.H - f.bottom) / 2);
      const k = (P.anim ? 1 : lerp(0.8, 1, e)) + env.txt * 0.2; glow(ctx, P, env);
      ctx.scale(k, k);
      ctx.font = fontStr(P, L.size); ctx.globalAlpha = (P.anim ? 1 : clamp(e * 1.6)) * out;
      ctx.fillStyle = i % 2 ? P.hi : P.text;
      if (P.anim) enter(ctx, P, w.text, -L.w / 2, 0, L.w, L.size, t - w.start + 0.03, i, t); else say(ctx, P, w.text, -L.w / 2, 0, L.size);
      ctx.restore();
    },
    stack(ctx, f, t, P, lines, env) { // afiş gibi: her sıra genişliği doldurur
      const line = lines.find(l => t >= l.start - 0.05 && t < l.end); if (!line) return;
      const maxW = f.W - f.left - f.right, room = (f.H - f.top - f.bottom) * 0.92, chars = line.words.reduce((n, w) => n + w.text.length + 1, 0);
      const want = Math.max(1, Math.min(line.words.length, f.W > f.H ? 3 : 5, Math.round(chars / (f.W > f.H ? 13 : 8)))), rows = []; let cur = [], n = 0;
      line.words.forEach((w, i) => { if (cur.length && n + w.text.length / 2 > chars / want * (rows.length + 1) && rows.length < want - 1) { rows.push(cur); cur = []; } cur.push(i); n += w.text.length + 1; }); rows.push(cur);
      const base = 100, sized = rows.map(r => { ctx.font = fontStr(P, base); const sp = ctx.measureText(' ').width * 0.8, ws = r.map(i => ctx.measureText(line.words[i].text).width), w = ws.reduce((a, b) => a + b, 0) + sp * (r.length - 1); return { r, ws, sp, w, size: Math.min(base * maxW / w, f.H * 0.26) * Math.min(1, P.size) }; });
      const tall = sized.reduce((s, r) => s + r.size * 1.02, 0), fit = Math.min(1, room / tall);
      ctx.save(); ctx.translate(f.left + maxW / 2, (f.top + f.H - f.bottom) / 2); ctx.scale(1 + env.txt * 0.1, 1 + env.txt * 0.1); glow(ctx, P, env); ctx.globalAlpha = smooth((line.end - t) / 0.16);
      let y = -tall * fit / 2;
      sized.forEach((q, ri) => { const size = q.size * fit, k = size / base; ctx.font = fontStr(P, size); let x = -q.w * k / 2; q.r.forEach((i, j) => { const w = line.words[i]; ctx.fillStyle = ri % 2 ? P.hi : P.text; enter(ctx, P, w.text, x, y + size * 0.51, q.ws[j] * k, size, t - w.start + 0.05, i, t); x += (q.ws[j] + q.sp) * k; }); y += size * 1.02; });
      ctx.restore();
    },
    box(ctx, f, t, P, lines, env) { // söylenen kelimenin arkasında renkli kutu
      const line = lines.find(l => t >= l.start - 0.05 && t < l.end); if (!line) return;
      const maxW = f.W - f.left - f.right, L = layout(ctx, P, line.words, maxW * 0.94, f.rows + 1, f.base * 1.15 * P.size); let now = -1; line.words.forEach((w, i) => { if (t >= w.start - 0.03) now = i; });
      ctx.save(); ctx.translate(f.left + maxW / 2, (f.top + f.H - f.bottom) / 2); ctx.font = fontStr(P, L.size); ctx.scale(1 + env.txt * 0.1, 1 + env.txt * 0.1); ctx.globalAlpha = smooth((line.end - t) / 0.14) * clamp((t - line.start + 0.05) / 0.1);
      eachWord(L, 'center', (i, x, y, w) => {
        const on = i === now, age = t - line.words[i].start + 0.03, o = on && P.anim ? ANIMS[P.anim]?.hot(burst(age * P.animSpd), L.size, i, t) || {} : {}; ctx.save(); ctx.translate(x + w / 2, y); pose(ctx, o);
        if (on) { const k = lerp(0.82, 1, back(age * P.animSpd / 0.16)), bw = (w + L.size * 0.34) * k, bh = L.size * 1.16 * k; glow(ctx, P, env); ctx.fillStyle = P.hi; ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2 - L.size * 0.02, bw, bh, L.size * 0.16); ctx.fill(); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; const [r, g, b] = hex(P.hi); ctx.fillStyle = r * 0.3 + g * 0.59 + b * 0.11 > 140 ? '#111' : '#fff'; ctx.fillText(line.words[i].text, -w / 2, 0); }
        else { ctx.fillStyle = P.text; ghosts(ctx, o, w, line.words[i].text); say(ctx, P, line.words[i].text, -w / 2, 0, L.size); }
        ctx.restore();
      });
      ctx.restore();
    },
    subs(ctx, f, t, P, lines, env) { // YouTube altyazısı gibi: altta, kutulu, en çok iki sıra
      const line = lines.find(l => t >= l.start && t < l.end); if (!line) return;
      const tall = f.H > f.W, maxW = f.W * (tall ? 0.84 : 0.76), L = layout(ctx, P, line.words, maxW, tall ? 3 : 2, (tall ? 58 : 54) * P.size), s = L.size, lh = s * 1.36;
      ctx.save(); ctx.translate(f.W / 2, f.H - (tall ? f.bottom + 20 : 74) - L.rows.length * lh / 2); ctx.font = fontStr(P, s); ctx.globalAlpha = clamp((t - line.start) / 0.06);
      if (P.subBg > 0) { ctx.fillStyle = `rgba(8,8,8,${P.subBg / 100})`; L.rows.forEach((r, i) => ctx.fillRect(-r.w / 2 - s * 0.32, (i - L.rows.length / 2) * lh, r.w + s * 0.64, lh + 0.5)); }
      L.rows.forEach((r, ri) => r.items.forEach(it => { ctx.fillStyle = P.subHi && t >= line.words[it.i].start && t < line.words[it.i].end ? P.hi : P.text; say(ctx, P, line.words[it.i].text, -r.w / 2 + it.x, (ri - L.rows.length / 2 + 0.5) * lh, s); }));
      ctx.restore();
    },
    outline(ctx, f, t, P, lines, env) { // önce içi boş, söylenince dolar
      const line = lines.find(l => t >= l.start - 0.25 && t < l.end); if (!line) return;
      const maxW = f.W - f.left - f.right, L = layout(ctx, P, line.words, maxW, f.rows + 1, f.base * 1.45 * P.size);
      ctx.save(); ctx.translate(f.left + maxW / 2, (f.top + f.H - f.bottom) / 2); ctx.font = fontStr(P, L.size); ctx.scale(1 + env.txt * 0.1, 1 + env.txt * 0.1); ctx.globalAlpha = smooth((line.end - t) / 0.16) * clamp((t - line.start + 0.25) / 0.2);
      eachWord(L, 'center', (i, x, y, w) => {
        const q = line.words[i]; ctx.save(); ctx.strokeStyle = P.text; ctx.lineWidth = L.size * 0.028; ctx.lineJoin = 'round'; ctx.globalAlpha *= 0.75; ctx.strokeText(q.text, x, y); ctx.restore();
        if (t < q.start - 0.03) return; glow(ctx, P, env); ctx.fillStyle = mix(P.hi, P.text, smooth((t - q.end) / 0.4)); enter(ctx, P, q.text, x, y, w, L.size, t - q.start + 0.04, i, t); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
      });
      ctx.restore();
    },
  };

  function titleCard(ctx, f, t, P, lines) {
    if (!P.titleCard || t < 0 || !P.title.trim()) return;
    const first = lines.length ? lines[0].start + P.songOffset : 6;
    if (first < 2.5) return;
    const a = smooth((first - 1.1 - t) / 0.6);
    if (a <= 0) return;
    const maxW = f.W - f.left - f.right, cx = f.left + maxW / 2, cy = (f.top + f.H - f.bottom) / 2;
    const T = layout(ctx, P, P.title.trim().split(/\s+/).map(text => ({ text })), maxW, 3, f.base * 1.5);
    const words = P.title.trim().split(/\s+/);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(cx, cy - 30);
    ctx.font = fontStr(P, T.size); ctx.fillStyle = P.text;
    eachWord(T, 'center', (i, x, y) => ctx.fillText(words[i], x, y));
    if (P.artist.trim()) {
      ctx.font = fontStr(P, 48); ctx.fillStyle = P.hi; ctx.textAlign = 'center';
      ctx.fillText(P.artist.trim(), 0, T.h / 2 + 56, maxW);
    }
    ctx.restore();
  }

  // ---------- ses analizi ----------
  const FPS = 30, BANDS = 40;
  function analyze(buffer) {
    const N = 2048, sr = buffer.sampleRate, hop = sr / FPS, n = Math.ceil(buffer.duration * FPS);
    const chs = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    const cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N));
    const sin = Float32Array.from({ length: N / 2 }, (_, i) => Math.sin(2 * Math.PI * i / N));
    const rev = new Uint16Array(N);
    for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 11; b++) if (i >> b & 1) r |= 1 << (10 - b); rev[i] = r; }
    const edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.round(45 * Math.pow(12000 / 45, i / BANDS) * N / sr));
    const bands = new Float32Array(n * BANDS), re = new Float32Array(N), im = new Float32Array(N);
    const RANGES = { sub: [20, 65], kick: [40, 130], full: [20, 250] }, lv = {}, hit = {};
    for (const k in RANGES) lv[k] = new Float32Array(n);
    for (let f = 0; f < n; f++) {
      const s0 = Math.round(f * hop) - N / 2;
      for (let i = 0; i < N; i++) {
        let v = 0; for (const c of chs) v += c[s0 + i] || 0;
        re[rev[i]] = v / chs.length * win[i]; im[i] = 0;
      }
      for (let size = 2; size <= N; size *= 2) {
        const half = size / 2, st = N / size;
        for (let i = 0; i < N; i += size) for (let j = 0; j < half; j++) {
          const a = i + j, b = a + half, c = cos[j * st], d = sin[j * st];
          const x = re[b] * c + im[b] * d, y = im[b] * c - re[b] * d;
          re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
        }
      }
      for (let b = 0; b < BANDS; b++) {
        let m = 0;
        for (let k = edges[b]; k <= Math.max(edges[b], edges[b + 1] - 1); k++) m = Math.max(m, Math.hypot(re[k], im[k]));
        bands[f * BANDS + b] = Math.sqrt(m * (1 + b / BANDS * 3));
      }
      for (const r in RANGES) {
        const [a, z] = RANGES[r]; let e = 0;
        for (let k = Math.max(1, Math.round(a * N / sr)); k <= Math.round(z * N / sr); k++) e += re[k] * re[k] + im[k] * im[k];
        lv[r][f] = Math.sqrt(e);
      }
    }
    const norm = (arr) => { const s = Float32Array.from(arr).sort(); const m = s[Math.floor(s.length * 0.985)] || 1; for (let i = 0; i < arr.length; i++) arr[i] = clamp(arr[i] / m); };
    norm(bands);
    for (const r in RANGES) { // vuruş = seviyenin az önceki ortalamanın üstüne sıçraması; uzun 808'ler sürekli tetiklemesin
      norm(lv[r]); const h = hit[r] = new Float32Array(n);
      for (let f = 0; f < n; f++) { let m = 0; for (let j = 1; j <= 10; j++) m += lv[r][f - j] || 0; h[f] = Math.max(0, lv[r][f] - m / 10 * 0.8); }
      norm(h);
    }
    const beat = findBeat(hit.full);
    for (let f = 1; f < n; f++) { // hızlı yükseliş, yumuşak düşüş
      for (const r in RANGES) { lv[r][f] = Math.max(lv[r][f], lv[r][f - 1] * 0.86); hit[r][f] = Math.max(hit[r][f], hit[r][f - 1] * 0.8); }
      for (let b = 0; b < BANDS; b++) bands[f * BANDS + b] = Math.max(bands[f * BANDS + b], bands[(f - 1) * BANDS + b] * 0.82);
    }
    return { n, bands, lv, hit, beat };
  }
  // Tempo ve faz: vuruşlar ızgaraya en çok hangi BPM'de oturuyor? fixed verilirse yalnızca faz aranır.
  function findBeat(hit, fixed) {
    const h = Float32Array.from(hit), n = h.length;
    const score = (bpm, phase, len) => { const st = FPS * 60 / bpm; let m = 0, c = 0; for (let x = phase; x < len - 1; x += st) { const i = x | 0; m += h[i] + (h[i + 1] - h[i]) * (x - i); c++; } return c ? m / c : 0; };
    let best = { s: -1, bpm: fixed || 120, phase: 0 };
    const scan = (lo, hi, step, len, ph) => { for (let bpm = lo; bpm <= hi + 1e-9; bpm += step) {
      const prior = fixed ? 1 : Math.exp(-0.5 * Math.pow(Math.log2(bpm / 115) / 0.7, 2));
      for (let p = 0; p < FPS * 60 / bpm; p += ph) { const s = score(bpm, p, len) * prior; if (s > best.s) best = { s, bpm, phase: p }; }
    } };
    if (fixed) scan(fixed, fixed, 1, n, 0.25);
    else {
      scan(70, 180, 0.1, Math.min(n, FPS * 50), 1);
      const c = best.bpm; best.s = -1; scan(c - 0.2, c + 0.2, 0.01, n, 0.5);
      const whole = Math.round(best.bpm); // üretilen müzikte tempo çoğunlukla tam sayıdır
      if (Math.abs(best.bpm - whole) < 0.06) { best.s = -1; const b = best; scan(whole, whole, 1, n, 0.25); if (best.s < 0) best = b; }
    }
    return { bpm: Math.round(best.bpm * 100) / 100, phase: best.phase / FPS };
  }
  const QUIET = { hit: 0, lvl: 0, zoom: 0, txt: 0, glow: 0, shake: 0, flash: 0, bands: null };
  function sampleAudio(an, t, P) {
    if (!an || t < 0 || t * FPS >= an.n) return { ...QUIET };
    const i = Math.floor(t * FPS), fr = t * FPS - i, th = (1 - P.sens / 100) * 0.6;
    const at = a => { const v = lerp(a[i], a[Math.min(an.n - 1, i + 1)], fr); return clamp((v - th) / (1 - th)); };
    const hit = at(an.hit[P.bass]), lvl = at(an.lv[P.bass]);
    return { hit, lvl, zoom: hit * P.rImg / 100, txt: hit * P.rText / 100, glow: lvl * P.rGlow / 100, shake: hit * P.rShake / 100, flash: hit * P.rFlash / 100, bands: an.bands.subarray(i * BANDS, (i + 1) * BANDS) };
  }

  function paintText(ctx, f, P, env, c, age, t) {
    const loc = /[ğışİĞŞ]/.test(c.text) ? 'tr' : 'en', rows = c.text.split('\n').filter(x => x.trim());
    const Ls = rows.map(r => { const words = (P.upper ? r.toLocaleUpperCase(loc) : r).trim().split(/\s+/).map(text => ({ text })); return { words, L: layout(ctx, P, words, f.W - f.left - f.right, 4, f.base * c.size) }; });
    let n = 0, y = -Ls.reduce((s, r) => s + r.L.h, 0) / 2;
    const k = 1 + env.txt * 0.1; ctx.scale(k, k); ctx.fillStyle = c.color || P.text; glow(ctx, P, env);
    for (const { words, L } of Ls) { ctx.font = fontStr(P, L.size); eachWord(L, 'center', (i, x, yy, w) => c.anim ? enter(ctx, P, words[i].text, x, y + L.h / 2 + yy, w, L.size, age - n++ * 0.09 + 0.02, i, t, c.anim) : say(ctx, P, words[i].text, x, y + L.h / 2 + yy, L.size)); y += L.h; }
  }

  // ---------- zamanlanmış efektler ----------
  // P.fx: {id, type, t, dur, amt}; t şarkı zamanıdır. Tam şiddette başlar, son FX[type].rel saniyede söner.
  const FX = {
    flash: { name: 'Flaş', rel: 0.35 }, zoom: { name: 'Yakınlaşma', rel: 0.4 }, shake: { name: 'Sarsıntı', rel: 0.45 },
    black: { name: 'Karartma', rel: 0.3 }, rgb: { name: 'Renk ayrışması', rel: 0.35 }, invert: { name: 'Negatif', rel: 0.12 },
    blur: { name: 'Bulanıklık', rel: 0.45 }, bw: { name: 'Siyah beyaz', rel: 0.25 }, text: { name: 'Söz zıplaması', rel: 0.35 },
    glitch: { name: 'Glitch', rel: 0.3, g: 1 }, vhs: { name: 'VHS', rel: 0.5, g: 1 }, strobe: { name: 'Strobe', rel: 0.6, g: 1 },
    rush: { name: 'Hız zoom', rel: 0.4, g: 1 }, whip: { name: 'Savrulma', rel: 0.4, g: 1 }, spin: { name: 'Dönüş', rel: 0.45, g: 1 },
    echo: { name: 'Yankı', rel: 0.45, g: 1 }, tile: { name: 'Üçlü ekran', rel: 0.5, g: 1 }, mirror: { name: 'Ayna', rel: 0.5, g: 1 },
    thermal: { name: 'Termal', rel: 0.4, g: 2 }, duo: { name: 'İki renk', rel: 0.4, g: 2 }, film: { name: 'Eski film', rel: 0.5, g: 2 },
    leak: { name: 'Işık sızması', rel: 0.6, g: 2 }, pixel: { name: 'Piksel', rel: 0.35, g: 2 }, bars: { name: 'Sinema bandı', rel: 0.4, g: 2 },
  };
  function fxAt(P, st) {
    const out = {}; for (const k in FX) out[k] = 0;
    for (const e of P.fx) {
      const x = st - e.t; if (x < -1e-4 || x >= e.dur) continue;
      const rel = Math.min(FX[e.type].rel, e.dur), v = (x < e.dur - rel ? 1 : Math.pow((e.dur - x) / rel, 1.6)) * e.amt / 100;
      out[e.type] = Math.max(out[e.type], v); if (e.type === 'strobe') out.strobeX = x;
    }
    return out;
  }
  const temps = new Map();
  function grab(ctx, slot) { // karenin kopyası
    const { width: w, height: h } = ctx.canvas, key = slot + w + 'x' + h; let c = temps.get(key);
    if (!c) { if (temps.size > 8) temps.clear(); c = document.createElement('canvas'); c.width = w; c.height = h; temps.set(key, c); }
    const x = c.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(ctx.canvas, 0, 0); return x;
  }
  const bars = (ctx, f, k) => { const h = f.H * 0.13 * k; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, f.W, h); ctx.fillRect(0, f.H - h, f.W, h); };
  function post(ctx, f, fx, t, st, P) { // bitmiş karenin üstüne, sözler dahil
    const { W, H } = f;
    if (fx.blur > 0.01) { const src = grab(ctx, 'a').canvas; const m = 60 * fx.blur; Filters.blur(ctx, src, fx.blur * 34 * ctx.canvas.width / W, -m, -m, W + m * 2, H + m * 2, ctx.canvas.width / W); }
    Look.warp(ctx, t, fx, P);
    if (fx.rgb > 0.01) {
      const src = grab(ctx, 'a').canvas, d = fx.rgb * 26; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      [['#f00', -d], ['#0f0', 0], ['#00f', d]].forEach(([color, dx]) => {
        const t = temps.get('b' + ctx.canvas.width + 'x' + ctx.canvas.height)?.getContext('2d') || grab(ctx, 'b');
        t.globalCompositeOperation = 'copy'; t.drawImage(src, 0, 0); t.globalCompositeOperation = 'multiply'; t.fillStyle = color; t.fillRect(0, 0, t.canvas.width, t.canvas.height);
        ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(t.canvas, dx - d, -d * H / W, W + d * 2, H + d * 2 * H / W);
      });
      ctx.globalCompositeOperation = 'source-over';
    }
    const veil = (op, color, a) => { if (a <= 0.01) return; ctx.globalCompositeOperation = op; ctx.globalAlpha = Math.min(1, a); ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; };
    if (fx.strobe > 0.01 && Math.floor(fx.strobeX * 16 + 0.001) % 2 === 0) veil('source-over', Math.floor(fx.strobeX * 8 + 0.001) % 2 ? '#000' : '#fff', fx.strobe);
    if (fx.bars > 0.01) bars(ctx, f, fx.bars);
    veil('saturation', '#808080', fx.bw); veil('difference', '#fff', fx.invert > 0.5 ? 1 : fx.invert * 2);
    veil('source-over', '#000', fx.black); veil('source-over', '#fff', fx.flash * 0.95);
  }

  // scale: 1 = 1080p. lines: compileLines çıktısı.
  function drawFrame(ctx, fmt, t, P, lines, media, scale) {
    const f = FORMATS[fmt];
    const st = t - P.songOffset; // şarkı zamanı; sözler ve ses analizi buna göre
    const env = { ...sampleAudio(media.analysis, st, P), imgH: media.imgH, imgV: media.imgV, scale };
    const fx = fxAt(P, st); env.txt = Math.max(env.txt, fx.text * 1.8);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalAlpha = 1; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fontKerning = 'normal'; if (Filters.native) ctx.filter = 'none';
    ctx.save();
    if (fx.zoom > 0.001 || fx.shake > 0.001) { // kareyi sözlerle birlikte oynatır
      const z = 1 + fx.zoom * 0.35 + fx.shake * 0.07, j = fx.shake * 32;
      ctx.translate(f.W / 2 + Math.sin(t * 71) * j, f.H / 2 + Math.cos(t * 83) * j); ctx.scale(z, z); ctx.rotate(Math.sin(t * 57) * fx.shake * 0.014); ctx.translate(-f.W / 2, -f.H / 2);
    }
    ctx.save();
    if (env.shake > 0.01) {
      const z = 1 + env.shake * 0.035, j = env.shake * 22;
      ctx.translate(f.W / 2 + Math.sin(t * 71) * j, f.H / 2 + Math.cos(t * 83) * j); ctx.scale(z, z); ctx.rotate(Math.sin(t * 57) * env.shake * 0.008); ctx.translate(-f.W / 2, -f.H / 2);
    }
    const act = P.clips.length ? Clips.active(P, t) : [];
    if (P.clips.some(c => c.layer === 0)) { ctx.fillStyle = '#000'; ctx.fillRect(-60, -60, f.W + 120, f.H + 120); } // kurgu varsa boşluklar siyah
    else background(ctx, fmt, f, t, P, env, scale);
    for (const it of act) if (it.c.kind !== 'text') Clips.drawClip(ctx, fmt, f, t, it, media, env, scale);
    ctx.restore();
    if (!P.gText) Look.grade(ctx, t, P);
    if (P.gBars > 0) { ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0); bars(ctx, f, P.gBars / 100); ctx.restore(); }
    if (env.flash > 0.01) { ctx.fillStyle = `rgba(255,255,255,${env.flash * 0.35})`; ctx.fillRect(0, 0, f.W, f.H); }
    visualizer(ctx, fmt, f, P, env);
    titleCard(ctx, f, t, P, lines);
    if (lines.length && (fmt === 'h' ? P.lyrH : P.lyrV)) { const o = P.pos[fmt]; ctx.save(); ctx.translate(o.x * f.W, o.y * f.H); STYLES[P.style](ctx, f, st, P, lines, env); ctx.restore(); }
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    for (const it of act) if (it.c.kind === 'text') Clips.drawClip(ctx, fmt, f, t, it, media, env, scale, c => paintText(ctx, f, P, env, c, t - c.start, t));
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    ctx.restore();
    if (P.gText) Look.grade(ctx, t, P);
    post(ctx, f, fx, t, st, P);
  }

  window.Render = { FORMATS, FX, ANIMS, fxAt, compileLines, drawFrame, analyze, findBeat, sampleAudio, clearLayouts, clamp };
})();
