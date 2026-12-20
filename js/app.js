(function () {
  const $ = id => document.getElementById(id);
  const { clamp, FORMATS } = Render;
  const TOUCH = matchMedia('(pointer:coarse)').matches, NARROW = matchMedia('(max-width:600px), (max-width:860px) and (orientation:portrait)');
  const TAP_LAG = 0.08; // insanın tuşa basma gecikmesi

  const DEFAULTS = () => ({
    title: '', artist: '', lines: [], style: 'karaoke',
    font: '"Avenir Next"', weight: 700, size: 1, upper: false,
    c1: '#10231f', c2: '#1f7a63', text: '#f3f1e7', hi: '#ffc857',
    songOffset: 0, parts: null, songLen: 0, fx: [], pos: { h: { x: 0, y: 0 }, v: { x: 0, y: 0 } }, subBg: 75, subHi: false, softEnd: false, anim: '', animSpd: 1, tStroke: 0, tShadow: 0, tStrokeC: '#000000', gExp: 0, gCon: 0, gSat: 0, gTemp: 0, gTint: 0, gShadow: 0, gHigh: 0, gFade: 0, gVig: 0, gGrain: 0, gSharp: 0, gGlow: 0, gScan: 0, gBars: 0, gTone: 0, gC1: '#0a5a6e', gC2: '#ff9d4d', gText: false, fxType: 'flash', fxAmt: 70, fxSnap: 0, syncMode: 'line', lyrH: true, lyrV: true, clips: [], assets: [], bpm: null,
    bass: 'kick', sens: 65, rImg: 45, rText: 35, rGlow: 30, rShake: 15, rFlash: 0,
    bg: 'gradient', dim: 45, blur: 8, viz: 'none', titleCard: true,
    clipOn: '', clipStart: 0, clipEnd: 30, fps: 30, mbps: 8, res: 1,
  });
  const STYLES = [
    ['karaoke', 'Karaoke', 'Söylendikçe dolan satır'],
    ['flow', 'Akan sözler', 'Yukarı kayan liste'],
    ['focus', 'Tek satır', 'Kelimeler sırayla belirir'],
    ['word', 'Tek kelime', 'Dev kelimeler, hızlı geçiş'],
    ['stack', 'Afiş', 'Ekranı dolduran dev yazı'],
    ['box', 'Kutulu', 'Söylenen kelime kutu içinde'],
    ['subs', 'Altyazı', 'YouTube altyazısı gibi, altta'],
    ['outline', 'Kontur', 'Boş harfler söylenince dolar'],
  ];
  const PALETTES = [
    ['Çam', '#10231f', '#1f7a63', '#f3f1e7', '#ffc857'], ['Gece', '#0c1230', '#3a4fd0', '#eef1ff', '#7fe3ff'],
    ['Kor', '#2a0b0e', '#c2331f', '#fff0e2', '#ffb02e'], ['Erik', '#210f2c', '#8e2f7c', '#fdeaf6', '#ff9ec4'],
    ['Kâğıt', '#e9e4d6', '#d3b98b', '#26221b', '#b3321b'], ['Siyah', '#0a0a0a', '#333333', '#ffffff', '#f5e400'],
  ];
  const FONTS = ['Avenir Next', 'Helvetica Neue', 'Futura', 'Gill Sans', 'Arial Rounded MT Bold', 'Impact', 'Georgia', 'Didot', 'Baskerville', 'American Typewriter', 'Courier New', 'Marker Felt', 'Snell Roundhand'];

  let P = DEFAULTS();
  let files = {};                 // audio, imgH, imgV, font (File)
  const media = {};               // buffer, analysis, imgH, imgV
  let peaks = null, lines = [], demo = false;
  const FX = Render.FX, TYPES = Object.keys(FX);
  const FXC = { flash: '#f2efe4', zoom: '#8fc7e8', shake: '#f0a35e', black: '#8b8f96', rgb: '#e58bd0', invert: '#c9b6f2', blur: '#86d6c4', bw: '#c4c4c0', text: '#ffd24a', glitch: '#ff7a9c', vhs: '#9fb4ff', strobe: '#ffffff', rush: '#7fd0ff', whip: '#b7e07a', spin: '#e8b0ff', echo: '#8fe0d8', tile: '#f7b98a', mirror: '#c8d3e0', thermal: '#ff9a4a', duo: '#d8c06a', film: '#cbb48f', leak: '#ffb37a', pixel: '#a5e09a', bars: '#9a9da3' };
  let fxTab = 0; const shown = () => TYPES.filter(t => (FX[t].g || 0) === fxTab);
  let fxRec = null, held = null, selFx = null, demoFx = null; // kayıt, basılı tutulan, seçili, tek seferlik gösterim
  let sync = null, exporting = null, selected = -1;
  const audio = $('audio');

  // ---------- yardımcılar ----------
  const fmtT = (s, d = 1) => { const k = 10 ** d, v = Math.max(0, Math.round(s * k)); return `${Math.floor(v / k / 60)}:${((v / k) % 60).toFixed(d).padStart(d ? d + 3 : 2, '0').replace('.', ',')}`; };
  const parseT = s => { const m = s.trim().replace(',', '.').match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/); return m ? (+m[1] || 0) * 60 + +m[2] : null; };
  let toastTimer;
  const toast = m => { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 4500); };
  const duration = () => media.buffer?.duration || 0;
  const songT = () => now() - P.songOffset;
  const total = () => Math.max(media.buffer ? P.songOffset + duration() : 0, ...P.clips.map(Clips.end));
  // Saat: şarkı çalarken onu izler, şarkıdan önce ve sonra kendi sayar.
  const tr = { on: false, base: 0, wall: 0, rate: 1 };
  let priming = false;
  const now = () => !tr.on ? tr.base : (media.buffer && !priming && !audio.paused && !audio.ended) ? audio.currentTime + P.songOffset : tr.base + (performance.now() - tr.wall) / 1000 * tr.rate;
  const anchor = t => { tr.base = t; tr.wall = performance.now(); };
  const assets = new Map();       // id -> {file, url, kind, bitmap, img, missing}
  const hasSync = () => P.lines.some(l => l.start != null);
  const tokens = l => l.text.trim().split(/\s+/);
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  const baseName = () => ([P.artist, P.title].map(s => s.trim()).filter(Boolean).join(' - ') || 'lirik video').replace(/[\\/:*?"<>|]/g, '');
  function pick(accept, cb) { const f = $('file'); f.multiple = false; f.value = ''; f.accept = accept; f.onchange = () => f.files[0] && cb(f.files[0]); f.click(); }

  const ask = (text, yes) => new Promise(ok => { // confirm() her yerde çalışmıyor
    const d = $('ask'); $('askText').textContent = text; $('askYes').textContent = yes; d.returnValue = '';
    $('askYes').onclick = () => d.close('evet'); $('askNo').onclick = () => d.close(''); d.onclose = () => ok(d.returnValue === 'evet'); d.showModal();
  });
  let lock = null; // kayıt ve dışa aktarma sürerken ekran kararmasın
  const awake = async on => { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch {} };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (sync || fxRec || exporting)) awake(true); });

  // ---------- kalıcı kayıt ----------
  const db = new Promise((ok, no) => { const r = indexedDB.open('lirik-video', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const put = (k, v) => db.then(d => new Promise((ok, no) => { const t = d.transaction('s', 'readwrite'); t.objectStore('s').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); }));
  const get = k => db.then(d => new Promise((ok, no) => { const r = d.transaction('s').objectStore('s').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  let saveTimer, saveWarned = false;
  const saveFailed = () => { if (!saveWarned) { saveWarned = true; toast('Otomatik kayıt çalışmıyor. Kapatmadan önce "Projeyi kaydet"i kullan.'); } };
  function changed() {
    compile(); dirty = true; clearTimeout(histTimer); histTimer = setTimeout(snapshot, 350);
    clearTimeout(saveTimer); saveTimer = setTimeout(() => put('project', JSON.parse(JSON.stringify(P))).catch(saveFailed), 400);
  }
  const saveFiles = () => put('files', files).catch(saveFailed);

  const del = k => db.then(d => { d.transaction('s', 'readwrite').objectStore('s').delete(k); });
  const keys = () => db.then(d => new Promise((ok, no) => { const r = d.transaction('s').objectStore('s').getAllKeys(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));

  // ---------- geri al ----------
  let hist = [], hpos = -1, histTimer;
  function snapshot() {
    clearTimeout(histTimer); const j = JSON.stringify(P); if (hist[hpos] === j) return;
    hist = hist.slice(Math.max(0, hpos - 80), hpos + 1); hist.push(j); hpos = hist.length - 1; histButtons();
  }
  const histButtons = () => { $('undo').disabled = hpos <= 0; $('redo').disabled = hpos >= hist.length - 1; };
  function travel(d) {
    if (sync || fxRec || exporting) return; snapshot(); selFx = null; if (!hist[hpos + d]) return;
    hpos += d; P = JSON.parse(hist[hpos]); if (!P.clips.some(c => c.id === selClip)) selClip = null;
    if (JSON.stringify(P.parts) !== usedParts) pause(); syncSong(); if (range) setRange(null);
    fillForm(); renderList(); renderBin(); changed(); clearTimeout(histTimer); histButtons();
  }

  // ---------- derleme ----------
  const SAMPLE = ['Sözlerin burada görünecek', 'Her satır kendi zamanında', 'Müziğinle birlikte akacak'];
  function compile() {
    demo = !hasSync();
    if (!demo) lines = Render.compileLines(P);
    else { // senkron yokken stil seçilebilsin diye örnek zamanlama
      const txt = P.lines.filter(l => l.text.trim()).map(l => l.text);
      lines = Render.compileLines({ ...P, lines: (txt.length ? txt : SAMPLE).map((text, i) => ({ text, start: i * 3, end: i * 3 + 2.9 })) });
    }
    const note = $('stageNote');
    note.textContent = demo && !P.clips.length ? (P.lines.length ? 'Örnek zamanlama. Gerçek zamanlar senkrondan sonra gelir.' : '') : '';
    refreshState();
  }
  function refreshState() {
    tall(); rangeUI(); fxUI();
    const ready = !!media.buffer && P.lines.length > 0;
    $('syncLine').disabled = $('syncWord').disabled = !ready;
    const open = openUnits(false), part = ready && hasSync() && open.length > 0, again = ready && hasSync() && !$('timePane').hidden && P.lines[selected]?.start != null;
    $('syncResume').hidden = !part; if (part) $('syncResume').textContent = `Kaldığın yerden devam et (${open[0][0] + 1}. satır)`;
    $('syncFrom').hidden = !again; if (again) $('syncFrom').textContent = `${selected + 1}. satırdan itibaren yeniden senkronla`;
    $('syncLine').classList.toggle('primary', !part); $('syncLine').textContent = (hasSync() ? 'Baştan satır satır' : 'Satır satır') + ' senkronla'; $('syncWord').textContent = (hasSync() ? 'Baştan kelime kelime' : 'Kelime kelime') + ' senkronla';
    $('syncHint').textContent = ready ? '' : !media.buffer && !P.lines.length ? 'Senkron için şarkıyı ve sözleri ekle.' : !media.buffer ? 'Senkron için şarkını seç.' : 'Senkron için sözleri yapıştır.';
    const okExport = (P.clips.length > 0 || (!!media.buffer && hasSync())) && !exporting;
    $('export').disabled = !okExport || !($('outH').checked || $('outV').checked);
    const missing = P.lines.filter(l => l.start == null).length;
    $('exportHint').textContent = exporting ? '' : P.clips.length ? (!media.buffer ? 'Şarkı seçili değil, video yalnızca kliplerin sesiyle çıkar.' : '') : !media.buffer ? 'Önce Sözler sekmesinden şarkını seç.' : !hasSync() ? 'Önce sözleri senkronla.' : missing ? `${missing} satırın zamanı yok, videoda görünmeyecek.` : '';
    $('play').disabled = !total(); for (const c of [ch, cv]) c.classList.toggle('edit', !!clip() && curTab === 'cut' || placing());
    $('cutTools').hidden = !editing(); $('split').disabled = !P.clips.length; $('del').disabled = $('ripple').disabled = !selClip;
    const r = P.res * P.res === 1 ? 1 : 3.5, cl = P.clipOn ? P.clipEnd - P.clipStart : total(), sz = (s, on) => on ? s * (P.mbps * r + (media.buffer ? media.buffer.sampleRate * 48 / 1e6 : 2.3)) / 8 : 0;
    $('sizeInfo').textContent = total() ? `Tahmini toplam boyut: ${Math.round(sz(total(), $('outH').checked) + sz(cl, $('outV').checked))} MB` : '';
    $('saveLrc').disabled = $('saveSrt').disabled = $('shiftRow').hidden = !hasSync();
  }

  // ---------- sözler ----------
  function setText(text) { // değişmeyen satırların zamanını korur
    const old = P.lines.slice(); let from = 0;
    const src = text.split('\n').map(s => s.trim()).filter(Boolean);
    const out = src.map(t => {
      const i = old.findIndex((l, k) => k >= from && l.text === t);
      if (i >= 0) { from = i + 1; return old[i]; }
      return { text: t, start: null, end: null, words: null };
    });
    if (out.length === old.length) out.forEach((l, i) => { // yalnızca yazım düzeltilmişse
      if (l.start == null && !out.includes(old[i])) { l.start = old[i].start; l.end = old[i].end; if (tokens(l).length === tokens(old[i]).length) l.words = old[i].words; }
    });
    P.lines = out; changed(); renderList();
  }
  function parseTimed(text) {
    const out = [], meta = {};
    if (/-->/.test(text)) {
      const ts = s => { const m = s.match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +('0.' + m[4]) : null; };
      for (const b of text.replace(/\r/g, '').split(/\n\s*\n/)) {
        const ls = b.split('\n'), i = ls.findIndex(l => l.includes('-->')); if (i < 0) continue;
        const [a, z] = ls[i].split('-->').map(ts), t = ls.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim();
        if (t && a != null) out.push({ text: t, start: a, end: z, words: null });
      }
    } else {
      const ev = [];
      for (const l of text.replace(/\r/g, '').split('\n')) {
        const m = l.match(/^\s*\[(ti|ar):(.*)\]/i); if (m) { meta[m[1].toLowerCase()] = m[2].trim(); continue; }
        const st = [...l.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)]; if (!st.length) continue;
        const t = l.replace(/\[[^\]]*\]|<[^>]*>/g, '').trim();
        for (const s of st) ev.push({ text: t, start: +s[1] * 60 + +s[2].replace(':', '.') });
      }
      ev.sort((a, b) => a.start - b.start);
      for (const e of ev) { if (e.text) out.push({ ...e, end: null, words: null }); else if (out.length) out[out.length - 1].end ??= e.start; }
    }
    return { lines: out, meta };
  }
  function importTimed(text) {
    const r = parseTimed(text); if (!r.lines.length) return false;
    P.lines = r.lines; if (r.meta.ti) P.title = r.meta.ti; if (r.meta.ar) P.artist = r.meta.ar;
    fillForm(); changed(); setMode(true); toast(`${r.lines.length} satır zamanlarıyla birlikte alındı.`); return true;
  }
  function setMode(time) {
    $('textPane').hidden = time; $('timePane').hidden = !time;
    $('modeText').setAttribute('aria-pressed', !time); $('modeTime').setAttribute('aria-pressed', time);
    refreshState();
    if (time) renderList(); else $('lyrics').value = P.lines.map(l => l.text).join('\n');
  }
  function renderList() {
    const ol = $('lineList'); ol.textContent = '';
    if (editing1 >= P.lines.length) editing1 = -1;
    if (!P.lines.length) { const li = document.createElement('p'); li.textContent = 'Henüz söz yok. Metin bölümüne yapıştır.'; ol.append(li); }
    P.lines.forEach((l, i) => {
      const li = document.createElement('li'), ed = document.createElement('button'), inp = document.createElement('input'), b = document.createElement('button');
      inp.value = l.start == null ? '' : fmtT(l.start, 2); inp.placeholder = '–:––'; inp.setAttribute('aria-label', `${i + 1}. satırın başlangıcı`);
      inp.onchange = () => { const v = parseT(inp.value); if (v != null) moveLine(l, v); else if (!inp.value.trim()) { l.start = l.end = l.words = null; } inp.value = l.start == null ? '' : fmtT(l.start, 2); changed(); };
      b.textContent = b.title = l.text; b.onclick = () => { selected = i; refreshState(); if (l.start != null) seek(l.start + P.songOffset); };
      ed.textContent = 'Düzelt'; ed.className = 'ed'; ed.setAttribute('aria-label', `${i + 1}. satırı düzelt`); ed.onclick = () => openLine(editing1 === i ? -1 : i);
      li.append(inp, b, ed); if (i === editing1) li.append(lineEditor(l, i)); ol.append(li);
    });
    listNow = -2;
  }
  // ---------- zamanlama içinde söz düzeltme ----------
  let editing1 = -1; // açık satır
  function openLine(i, caret) {
    editing1 = P.lines[i] ? i : -1; if (editing1 >= 0) { selected = i; dirty = true; } const top = $('lineList').scrollTop; renderList(); refreshState(); $('lineList').scrollTop = top;
    const e = document.querySelector('.lineEd'); if (!e) return; const f = e.querySelector('input'); f.focus({ preventScroll: true }); f.setSelectionRange(caret ?? f.value.length, caret ?? f.value.length); e.parentNode.scrollIntoView({ block: 'nearest' });
  }
  const wordTimes = l => l.words?.every(w => w != null) ? l.words : l.start == null || demo ? null : lines.find(k => k.start === l.start)?.words.map(w => w.start) || null;
  function retext(l, text) { // zamanlar korunur; kelime eklenir veya silinirse aynı kalan kelimeler yerinde durur
    text = text.trim().replace(/\s+/g, ' '); if (!text || text === l.text) return false;
    const a = tokens(l), b = text.split(' '), w = l.words; l.text = text;
    if (w && a.length !== b.length) {
      const M = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0)), eq = (i, j) => a[i].toLocaleLowerCase('tr') === b[j].toLocaleLowerCase('tr');
      for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) M[i][j] = eq(i, j) ? M[i + 1][j + 1] + 1 : Math.max(M[i + 1][j], M[i][j + 1]);
      const n = new Array(b.length).fill(null); for (let i = 0, j = 0; i < a.length && j < b.length;) if (eq(i, j)) n[j++] = w[i++]; else if (M[i + 1][j] >= M[i][j + 1]) i++; else j++;
      n[0] = l.start; const last = w.filter(x => x != null).pop() ?? l.start, stop = Math.max(l.end ?? last + 0.5, last + 0.2);
      for (let j = 1; j < n.length; j++) if (n[j] == null) { let k = j; while (k < n.length && n[k] == null) k++; const z = n[k] ?? stop, s = n[j - 1]; for (let q = j; q < k; q++) n[q] = s + (z - s) * (q - j + 1) / (k - j + 1); }
      l.words = w.some(x => x == null) ? null : n;
    }
    return true;
  }
  function lineEditor(l, i) {
    const d = document.createElement('div'), f = document.createElement('input'), r = document.createElement('div'); d.className = 'lineEd'; r.className = 'row'; f.value = l.text; f.setAttribute('aria-label', `${i + 1}. satırın sözü`); f.enterKeyHint = 'next'; f.autocomplete = 'off';
    const save = () => { if (retext(l, f.value)) { changed(); snapshot(); return true; } return false; };
    const redo = (to, caret) => { changed(); snapshot(); openLine(to, caret); };
    f.onchange = () => { if (save()) d.parentNode.children[1].textContent = d.parentNode.children[1].title = l.text; else f.value = l.text; };
    f.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); save(); openLine(i + 1 < P.lines.length ? i + 1 : -1); } else if (e.key === 'Escape') { f.value = l.text; openLine(-1); } };
    const bt = (n, fn, off) => { const b = document.createElement('button'); b.textContent = n; b.disabled = !!off; b.onpointerdown = e => e.preventDefault(); b.onclick = fn; r.append(b); };
    bt('Dinle', () => { save(); if (l.start != null) seek(Math.max(0, l.start + P.songOffset - 0.4)); play(); }, l.start == null);
    bt('İmleçten böl', () => {
      save(); const ws = tokens(l); let k = f.value.slice(0, f.selectionStart).trim().split(/\s+/).filter(Boolean).length; if (f.value[f.selectionStart - 1] && f.value[f.selectionStart - 1] !== ' ' && f.value[f.selectionStart] && f.value[f.selectionStart] !== ' ') k--;
      if (k < 1 || k >= ws.length) { toast('Önce yazının içinde, bölmek istediğin yere dokun.'); return; }
      snapshot(); const tm = wordTimes(l), had = l.words; P.lines.splice(i + 1, 0, { text: ws.slice(k).join(' '), start: tm ? tm[k] : null, end: l.end, words: had && tm ? had.slice(k) : null }); l.text = ws.slice(0, k).join(' '); l.end = null; l.words = had && tm ? had.slice(0, k) : null; redo(i + 1, 0);
    }, tokens(l).length < 2);
    bt('Sonrakiyle birleştir', () => {
      save(); snapshot(); const n = P.lines[i + 1], a = wordTimes(l), b = wordTimes(n), at = l.text.length; l.text += ' ' + n.text; l.words = a && b && b[0] >= a[a.length - 1] ? [...a, ...b] : null; l.end = n.start != null ? n.end : l.end; P.lines.splice(i + 1, 1); redo(i, at);
    }, i + 1 >= P.lines.length);
    bt('Altına satır ekle', () => { save(); snapshot(); const t = songT(), nx = P.lines.slice(i + 1).find(q => q.start != null), ok = l.start != null && t > l.start + 0.2 && (!nx || t < nx.start - 0.1); P.lines.splice(i + 1, 0, { text: 'Yeni satır', start: ok ? t : null, end: null, words: null }); redo(i + 1); document.querySelector('.lineEd input').select(); if (!ok) toast('Yeni satırın zamanı yok. Soldaki kutuya yaz ya da kaldığın yerden senkronla.'); });
    bt('Sil', () => { snapshot(); P.lines.splice(i, 1); selected = -1; redo(-1); toast('Satır silindi. Geri al ile dönebilirsin.'); });
    d.append(f, r); return d;
  }
  function moveLine(l, v) { const d = v - (l.start ?? v); if (l.words) l.words = l.words.map(w => w == null ? w : w + d); if (l.end != null) l.end += d; l.start = v; }
  let listNow = -2;
  function updateList(t) {
    if ($('timePane').hidden || sync) return;
    let k = -1; P.lines.forEach((l, i) => { if (l.start != null && l.start <= t && (k < 0 || l.start >= P.lines[k].start)) k = i; });
    if (k === listNow) return; listNow = k;
    [...$('lineList').children].forEach((li, i) => li.classList?.toggle('now', i === k));
    if (tr.on && k >= 0 && editing1 < 0) { const li = $('lineList').children[k]; $('lineList').scrollTop = li.offsetTop - $('lineList').offsetTop - 80; }
  }

  // ---------- senkron ----------
  // Henüz zamanı olmayan [satır, kelime] birimleri. Yarım kalan kelimeli satır kendi kipinde sürer.
  const openUnits = (byWord, from = 0) => P.lines.flatMap((l, i) => i < from ? [] : l.start == null ? (byWord ? tokens(l).map((_, j) => [i, j]) : [[i, 0]]) : l.words ? l.words.flatMap((w, j) => w == null ? [[i, j]] : []) : []);
  const resumeWord = () => P.syncMode === 'word' || P.lines.some(l => l.words?.includes(null));
  // from: null = baştan, 'open' = kaldığın yer, sayı = o satırdan itibaren yeniden
  const TAPS = TOUCH ? 'büyük düğmeye dokun.' : 'boşluğa bas.';
  function startSync(byWord, from = null) {
    const backup = JSON.stringify(P.lines), redo = typeof from === 'number';
    P.lines.forEach((l, i) => { if (from === null || (redo && i >= from)) l.start = l.end = l.words = null; });
    const units = openUnits(byWord, redo ? from : 0); if (!units.length) return;
    sync = { byWord, units, pos: 0, backup, redo }; P.syncMode = byWord ? 'word' : 'line';
    $('syncTitle').textContent = byWord ? 'Kelime kelime senkron' : 'Satır satır senkron';
    $('syncHelp').textContent = byWord ? 'Her kelime söylenmeye başladığı anda ' + TAPS : 'Her satır söylenmeye başladığı anda ' + TAPS;
    showTab('lyrics'); $('tab-lyrics').hidden = true; $('syncPane').hidden = false; awake(true);
    document.querySelectorAll('header button').forEach(b => b.disabled = true);
    document.activeElement?.blur(); range = null; editing1 = -1;
    const [i, j] = units[0], prev = P.lines.slice(0, i).reverse().find(l => l.start != null); // bir önceki satırı duyup yakalayabilsin
    const at = from === null ? 0 : j ? Math.max(0, P.lines[i].words[j - 1] - 3) : prev ? Math.max(0, prev.start - 1) : 0;
    changed(); tr.rate = +$('rate').value; seek(P.songOffset + at); play(); renderSync();
  }
  function renderSync() {
    const box = $('syncNow'); box.textContent = '';
    const u = sync.units[sync.pos], div = (t, c) => { const d = document.createElement('div'); d.textContent = t; if (c) d.className = c; box.append(d); return d; };
    if (!u) { div('Hepsi tamam.', 'next'); div('Son satır bitince ' + (TOUCH ? '"Satır bitti"ye dokunabilir' : 'Enter\'a basabilir') + ' ya da senkronu bitirebilirsin.'); }
    else {
      const [i, j] = u;
      div(i ? P.lines[i - 1].text : ' ');
      const n = div('', 'next');
      if (sync.byWord) tokens(P.lines[i]).forEach((w, k) => { const s = document.createElement(k === j ? 'i' : 'span'); s.textContent = w; n.append(s, ' '); });
      else n.textContent = P.lines[i].text;
      div(P.lines[i + 1]?.text || ' ');
      div(`${i + 1} / ${P.lines.length}`);
    }
    $('tap').disabled = !u; $('undoTap').disabled = !sync.pos;
  }
  function tap() {
    const u = sync.units[sync.pos]; if (!u) return;
    if (!tr.on) { play(); return; }
    const [i, j] = u, l = P.lines[i], t = Math.max(0, songT() - TAP_LAG * tr.rate);
    if (j === 0 || l.start == null) { l.start = t; l.end = null; l.words = sync.byWord ? tokens(l).map(() => null) : null; }
    if (sync.byWord) l.words[j] = t;
    sync.pos++; changed(); renderSync();
  }
  function markEnd() { const u = sync.units[sync.pos - 1]; if (!u) return; const l = P.lines[u[0]]; l.end = Math.max(l.start + 0.2, songT() - TAP_LAG); changed(); }
  function undoTap() {
    if (!sync.pos) return;
    const [i, j] = sync.units[--sync.pos], l = P.lines[i], t = j ? l.words[j] : l.start;
    if (j) { l.words[j] = null; l.end = null; } else l.start = l.end = l.words = null;
    seek(P.songOffset + Math.max(0, t - 2)); play(); changed(); renderSync();
  }
  function endSync() {
    const did = sync.pos, left = sync.units.length - did;
    const old = JSON.parse(sync.backup);
    if (!did) P.lines = old;
    else if (sync.redo && left) { // tekrar yapılmayan satırlar eski zamanını korur
      const last = P.lines[sync.units[did - 1][0]].start;
      P.lines.forEach((l, i) => { if (l.start == null && old[i].start > last) Object.assign(l, old[i]); });
    }
    sync = null; pause(); tr.rate = 1; awake(false);
    $('syncPane').hidden = true; $('tab-lyrics').hidden = false;
    document.querySelectorAll('header button').forEach(b => b.disabled = false);
    setMode(true); changed();
    if (did) { seek(P.songOffset); toast(openUnits(false).length ? 'Buraya kadarki zamanlar kayıtlı. İstediğinde kaldığın yerden devam edebilirsin.' : 'Senkron tamam. Oynatıp kontrol et, kayan satırları aşağıda sürükle.'); }
  }

  // ---------- medya ----------
  async function loadAudio(file, keep) {
    $('audioName').textContent = file.name; $('audioInfo').textContent = 'Okunuyor…';
    let buffer;
    try { buffer = await Sound.decode(file); }
    catch { $('audioInfo').textContent = 'Bu dosya okunamadı. MP3, WAV veya M4A dene.'; if (!media.buffer) $('audioName').textContent = 'Şarkını seç'; return; }
    pause(); files.audio = file; media.orig = buffer; media.origUrl = URL.createObjectURL(file);
    if (!keep) {
      if (!P.parts || Math.abs(P.songLen - buffer.duration) > 0.05) { P.parts = null; P.bpm = null; $('bpm').value = ''; } // aynı şarkıysa kesimler korunur
      if (!P.title) { P.title = file.name.replace(/\.[^.]+$/, ''); $('title').value = P.title; }
      saveFiles();
    }
    P.songLen = buffer.duration; view.zoom = 0; view.from = 0; anchor(0); useSong();
    if (!keep) { P.clipStart = 0; P.clipEnd = Math.min(30, duration()); fillClip(); }
    changed();
  }

  // ---------- şarkı kesimleri ----------
  // Özgün ses hiç değişmez: P.parts özgün şarkıdan tutulan [başlangıç, bitiş] parçalarıdır.
  let usedParts = '';
  function joinParts(src, parts) {
    const sr = src.sampleRate, seg = parts.map(([a, b]) => [Math.round(a * sr), Math.min(src.length, Math.round(b * sr))]);
    const out = new AudioBuffer({ numberOfChannels: src.numberOfChannels, sampleRate: sr, length: Math.max(1, seg.reduce((n, [a, b]) => n + b - a, 0)) }), F = Math.round(sr * 0.006);
    for (let c = 0; c < src.numberOfChannels; c++) {
      const from = src.getChannelData(c), to = out.getChannelData(c); let o = 0;
      for (const [a, b] of seg) { // ek yerlerinde çıt sesi olmasın diye 6 ms yumuşatma
        to.set(from.subarray(a, b), o); const n = b - a, f = Math.min(F, n >> 1);
        for (let i = 0; i < f; i++) { if (a > 0) to[o + i] *= i / f; if (b < src.length) to[o + n - 1 - i] *= i / f; }
        o += n;
      }
    }
    return out;
  }
  function wavBlob(b) {
    const n = b.length, ch = b.numberOfChannels, v = new DataView(new ArrayBuffer(44)), pcm = new Int16Array(n * ch), w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) pcm[i * ch + c] = clamp(d[i], -1, 1) * 32767; }
    w(0, 'RIFF'); v.setUint32(4, 36 + pcm.byteLength, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.byteLength, true);
    return new Blob([v.buffer, pcm], { type: 'audio/wav' });
  }
  function useSong() { // P.parts'a göre çalınan şarkıyı kurar
    if (!media.orig) return;
    const buffer = media.buffer = P.parts ? joinParts(media.orig, P.parts) : media.orig; usedParts = JSON.stringify(P.parts);
    if (media.cutUrl) URL.revokeObjectURL(media.cutUrl); media.cutUrl = P.parts ? URL.createObjectURL(wavBlob(buffer)) : null;
    audio.src = media.cutUrl || media.origUrl;
    const d = buffer.getChannelData(0), n = Math.ceil(buffer.duration * 100); peaks = new Float32Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let k = Math.round(i * buffer.sampleRate / 100), z = k + buffer.sampleRate / 100; k < z; k += 4) m = Math.max(m, Math.abs(d[k] || 0)); peaks[i] = m; }
    $('audioInfo').textContent = `${fmtT(buffer.duration, 0)} uzunluğunda. Değiştirmek için tıkla.`;
    $('trimmed').hidden = !P.parts; $('trimInfo').textContent = `${fmtT(media.orig.duration - buffer.duration)} kesildi.`;
    media.analysis = null; grid = null;
    setTimeout(() => { if (media.buffer === buffer) { media.analysis = Render.analyze(buffer); beats(); dirty = true; } }, 50);
  }
  const syncSong = () => { if (media.orig && JSON.stringify(P.parts) !== usedParts) useSong(); };
  function removeParts(a, b) { // a,b: kesilmiş şarkının zamanında
    const out = []; let o = 0;
    for (const [x, y] of P.parts || [[0, media.orig.duration]]) {
      const n = y - x, p = clamp(a - o, 0, n), q = clamp(b - o, 0, n);
      if (q <= p) out.push([x, y]); else { if (p > 0.01) out.push([x, x + p]); if (n - q > 0.01) out.push([x + q, y]); }
      o += n;
    }
    return out;
  }
  function remapLines(map, gone) {
    P.fx = P.fx.filter(e => !gone(e.t)); P.fx.forEach(e => e.t = map(e.t));
    for (const l of P.lines) {
      if (l.start == null) continue;
      if (gone(l.start)) { l.start = l.end = l.words = null; continue; }
      l.start = map(l.start); if (l.end != null) l.end = Math.max(l.start + 0.2, map(l.end)); if (l.words) l.words = l.words.map(w => w == null ? w : map(w));
    }
  }
  // a,b: zaman çizelgesi zamanı. Sözler ve klipler kesimle birlikte sola kayar.
  function cutOut(a, b, song, video) {
    const off = P.songOffset, len = b - a, shut = t => t < a ? t : t < b ? a : t - len;
    if (len < 0.02) return;
    if (song && media.buffer) {
      const sa = clamp(a - off, 0, duration()), sb = clamp(b - off, 0, duration()), n = sb - sa;
      if (n > 0.01) { P.parts = removeParts(sa, sb); remapLines(t => t < sa ? t : t < sb ? sa : t - n, t => t >= sa - 0.001 && t < sb - 0.001); }
      if (video && a < off) P.songOffset = off - (Math.min(b, off) - a);
    }
    if (video) {
      for (let l = 0; l < 3; l++) Clips.carve(P, l, a, b, null);
      P.clips.forEach(c => { if (c.start >= b - 0.001) c.start -= len; });
      if (song) { P.clipStart = shut(P.clipStart); P.clipEnd = shut(P.clipEnd); }
    }
  }
  function afterCut(at) {
    pause(); syncSong(); if (!clip()) selClip = null; range = null;
    P.clipEnd = Math.min(P.clipEnd, total()); if (P.clipEnd - P.clipStart < 1) { P.clipStart = 0; P.clipEnd = Math.min(30, total()); }
    fillForm(); renderList(); changed(); snapshot(); seek(Math.min(at, total()));
  }
  function cutRange(song, video) {
    snapshot();
    const { a, b } = range, left = song ? duration() - (clamp(b - P.songOffset, 0, duration()) - clamp(a - P.songOffset, 0, duration())) : 9;
    if (left < 1) { toast('Şarkının tamamı kesilemez. Daha kısa bir aralık seç.'); return; }
    const before = P.lines.filter(l => l.start != null).length; cutOut(a, b, song, video);
    const lost = before - P.lines.filter(l => l.start != null).length; afterCut(a);
    toast(`${fmtT(b - a)} kesildi.${lost ? ` Bu aralıktaki ${lost} satırın zamanı silindi.` : ''} Geri al ile dönebilirsin.`);
  }
  function keepRange() {
    snapshot();
    const { a, b } = range, inSong = !media.buffer || clamp(b - P.songOffset, 0, duration()) - clamp(a - P.songOffset, 0, duration()) >= 1;
    if (!inSong) { toast('Seçimde şarkıdan en az 1 saniye kalmalı.'); return; }
    cutOut(b, total(), true, true); cutOut(0, a, true, true); afterCut(0); toast('Seçimin dışında kalan her şey kesildi. Geri al ile dönebilirsin.');
  }
  function untrim() {
    const ps = P.parts; if (!ps) return; snapshot(); // sözleri özgün şarkıdaki yerine taşı
    remapLines(t => { let o = 0; for (const [x, y] of ps) { if (t < o + y - x) return x + t - o; o += y - x; } return ps[ps.length - 1][1]; }, () => false);
    P.parts = null; afterCut(0); toast('Şarkı özgün uzunluğunda. Klipler yerinde kaldı.');
  }
  let range = null; // çizelgede seçili aralık
  function setRange(a, b) {
    if (a != null) { a = clamp(a, 0, total()); b = clamp(b, 0, total()); range = { a: Math.min(a, b), b: Math.max(a, b) }; } else range = null;
    rangeUI(); dirty = true;
  }
  function rangeUI() {
    const on = !!range && !sync && !exporting; $('rangeBar').hidden = !on; $('rangeBtn').disabled = !total() || !!sync; if (!on) return;
    const v = P.clips.length > 0, m = !!media.buffer;
    $('rangeInfo').textContent = `${fmtT(range.a)} – ${fmtT(range.b)} (${fmtT(range.b - range.a)})`;
    $('cutBoth').hidden = !v || !m; $('cutVideo').hidden = !v; $('cutSong').hidden = !m;
  }
  const markIn = () => setRange(now(), range && range.b > now() + 0.1 ? range.b : Math.min(total(), now() + 4)), markOut = () => setRange(range && range.a < now() - 0.1 ? range.a : Math.max(0, now() - 4), now());
  $('rangeBtn').onclick = () => range ? setRange(null) : total() - now() < 0.5 ? markOut() : markIn();
  $('cutBoth').onclick = () => cutRange(true, true); $('cutSong').onclick = () => cutRange(true, false); $('cutVideo').onclick = () => cutRange(false, true);
  $('keepOnly').onclick = keepRange; $('rangeOff').onclick = () => setRange(null); $('untrim').onclick = untrim;

  async function loadImage(file, slot, keep) {
    try { media[slot] = await createImageBitmap(file); } catch { toast('Bu görsel açılamadı. JPG, PNG veya WebP dene.'); return; }
    files[slot] = file; $(slot + 'Name').textContent = file.name;
    if (!keep) { P.bg = 'image'; saveFiles(); fillForm(); }
    changed();
  }
  async function loadFont(file, keep) {
    try { const f = new FontFace('Kendi yazı tipin', await file.arrayBuffer(), { weight: '100 900' }); await f.load(); document.fonts.forEach(x => x.family.includes('Kendi yazı tipin') && document.fonts.delete(x)); document.fonts.add(f); }
    catch { toast('Bu yazı tipi açılamadı. TTF, OTF veya WOFF dene.'); return; }
    files.font = file; Render.clearLayouts(); fontOptions(file.name.replace(/\.[^.]+$/, ''));
    if (!keep) { P.font = '"Kendi yazı tipin"'; saveFiles(); }
    $('font').value = P.font; changed();
  }
  const probe = document.createElement('canvas').getContext('2d');
  const hasFont = f => ['monospace', 'serif'].some(b => { const w = x => { probe.font = `40px ${x}`; return probe.measureText('mWiğşQ1').width; }; return w(`"${f}",${b}`) !== w(b); });
  function fontOptions(custom) {
    const s = $('font'); s.textContent = '';
    if (custom) s.add(new Option(custom, '"Kendi yazı tipin"'));
    const have = FONTS.filter(hasFont); have.forEach(f => s.add(new Option(f, `"${f}"`)));
    if (have.length < 4) [['Sade', 'sans-serif'], ['Tırnaklı', 'serif'], ['Daktilo', 'monospace']].forEach(([n, v]) => s.add(new Option(n, v)));
    const now = P.font; if (now && ![...s.options].some(o => o.value === now)) s.add(new Option(now.replace(/"/g, '') + ' (bu cihazda yok)', now));
  }
  async function openFile(f) {
    if (sync || exporting) return;
    if (/\.(lrc|srt)$/i.test(f.name)) { if (!importTimed(await f.text())) toast('Bu dosyada zamanlı söz bulunamadı.'); }
    else if (/\.json$/i.test(f.name)) await openProject(f);
    else if (/\.txt$/i.test(f.name)) { const t = await f.text(); if (!importTimed(t)) { setText(t); setMode(false); } }
    else if (/\.(ttf|otf|woff2?)$/i.test(f.name)) await loadFont(f);
    else if (f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name)) { showTab('cut'); await addAsset(f); }
    else if (f.type.startsWith('image/') && curTab === 'cut') await addAsset(f);
    else if (f.type.startsWith('image/')) { const b = await createImageBitmap(f).catch(() => null); await loadImage(f, b && b.height > b.width ? 'imgV' : 'imgH'); }
    else if (f.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg|aiff?)$/i.test(f.name)) await loadAudio(f);
    else toast('Bu dosya türü desteklenmiyor.');
  }
  async function openProject(f) {
    try { const j = JSON.parse(await f.text()); if (!Array.isArray(j.lines)) throw 0; pause(); P = { ...DEFAULTS(), ...j }; selClip = null; await loadAssets(); syncSong(); range = null; }
    catch { toast('Bu bir lirik video projesi değil.'); return; }
    fillForm(); setMode(hasSync()); renderBin(); changed(); toast('Proje açıldı. Şarkı ve çekimler dosyada saklanmaz. Eksik görünenlere tıklayıp yeniden seç.');
  }

  // ---------- form ----------
  const FIELDS = { title: 'value', artist: 'value', font: 'value', weight: 'num', size: 'num', upper: 'check', c1: 'value', c2: 'value', text: 'value', hi: 'value', dim: 'num', blur: 'num', viz: 'value', titleCard: 'check', fps: 'num', mbps: 'num', res: 'num', bass: 'value', sens: 'num', rImg: 'num', rText: 'num', rGlow: 'num', rShake: 'num', rFlash: 'num', animSpd: 'num', subBg: 'num', subHi: 'check', softEnd: 'check', tStroke: 'num', tShadow: 'num', tStrokeC: 'value', gC1: 'value', gC2: 'value', gText: 'check', lyrH: 'check', lyrV: 'check', fxAmt: 'num', fxSnap: 'num' };
  function fillForm() {
    for (const [k, t] of Object.entries(FIELDS)) t === 'check' ? $(k).checked = P[k] : $(k).value = P[k];
    $('lyrics').value = P.lines.map(l => l.text).join('\n');
    for (const seg of ['bg', 'clipOn']) for (const b of $(seg).children) b.setAttribute('aria-pressed', b.dataset.v === P[seg]);
    for (const b of $('styles').children) b.setAttribute('aria-pressed', b.dataset.v === P.style);
    [...$('palettes').children].forEach((b, i) => b.setAttribute('aria-pressed', ['c1', 'c2', 'text', 'hi'].every((k, j) => PALETTES[i][j + 1] === P[k])));
    for (const b of $('anims').children) b.setAttribute('aria-pressed', b.dataset.v === P.anim); gradeUI();
    $('imageOpts').hidden = P.bg !== 'image'; $('clipOpts').hidden = !P.clipOn; fillClip();
    $('songOffset').value = fmtT(P.songOffset, 2); $('bpm').value = P.bpm ?? ''; fillInspector();
  }
  function fillClip() {
    $('clipStart').value = fmtT(P.clipStart); $('clipEnd').value = fmtT(P.clipEnd);
    $('clipInfo').textContent = `${(P.clipEnd - P.clipStart).toFixed(1).replace('.', ',')} saniye`;
  }
  function setClip(a, b) {
    const max = total() || Infinity; a = clamp(a, 0, max); b = clamp(b, 0, max);
    if (b - a < 1) { toast('Kesit en az 1 saniye olmalı.'); fillClip(); return; }
    P.clipStart = a; P.clipEnd = b; fillClip(); changed();
  }
  for (const [k, t] of Object.entries(FIELDS)) $(k).addEventListener('input', e => { P[k] = t === 'check' ? e.target.checked : t === 'num' ? +e.target.value : e.target.value; if (['c1', 'c2', 'text', 'hi'].includes(k)) fillForm(); changed(); });
  STYLES.forEach(([v, n, d]) => { const b = document.createElement('button'); b.dataset.v = v; const s = document.createElement('b'), p = document.createElement('span'); s.textContent = n; p.textContent = d; b.append(s, p); b.onclick = () => { P.style = v; fillForm(); changed(); }; $('styles').append(b); });
  PALETTES.forEach(([n, c1, c2, text, hi]) => { const b = document.createElement('button'); b.title = n; b.setAttribute('aria-label', n + ' renkleri'); b.textContent = 'Aa'; b.style.cssText = `background:linear-gradient(20deg,${c2},${c1} 75%);color:${hi}`; b.onclick = () => { Object.assign(P, { c1, c2, text, hi }); fillForm(); changed(); }; $('palettes').append(b); });
  for (const seg of ['bg', 'clipOn']) for (const b of $(seg).children) b.onclick = () => { P[seg] = b.dataset.v; fillForm(); changed(); };
  const AUDIO_HINT = TOUCH ? 'MP3, WAV veya M4A.' : 'MP3, WAV veya M4A. Sürükleyip de bırakabilirsin.';
  // ---------- yazı animasyonu ve renk ----------
  const chips = (box, list, fn) => list.forEach(([v, n]) => { const b = document.createElement('button'); b.dataset.v = v; b.textContent = n; b.onclick = () => fn(v); $(box).append(b); });
  const ANIM_LIST = Object.entries(Render.ANIMS).map(([v, a]) => [v, a.name]);
  chips('anims', ANIM_LIST, v => { P.anim = v; fillForm(); changed(); });
  // [anahtar, ad, en az]. En çok hep 100, 0 etkisiz.
  const GRADE = [['gExp', 'Pozlama', -100], ['gCon', 'Kontrast', -100], ['gSat', 'Doygunluk', -100], ['gTemp', 'Sıcaklık', -100], ['gTint', 'Ton (yeşil, mor)', -100], ['gHigh', 'Parlak yerler', -100], ['gShadow', 'Gölgeler', -100], ['gFade', 'Soluk siyah', 0], ['gTone', 'Gölge ve ışık rengi gücü', 0], ['gVig', 'Vinyet', -100], ['gGrain', 'Film greni', 0], ['gGlow', 'Işıltı', 0], ['gSharp', 'Keskinlik', 0], ['gScan', 'Tarama çizgisi', 0], ['gBars', 'Sinema bandı', 0]];
  const GRADES = [
    ['Özgün', {}],
    ['Drill', { gExp: -14, gCon: 26, gSat: -50, gTemp: -24, gShadow: -10, gVig: 58, gGrain: 24, gSharp: 25, gTone: 45, gC1: '#0c3a5a', gC2: '#b9c7d2' }],
    ['Trap neon', { gCon: 24, gSat: 38, gVig: 45, gGlow: 38, gTone: 75, gC1: '#3a0a8a', gC2: '#ff3fa0' }],
    ['Turkuaz turuncu', { gCon: 20, gSat: 14, gVig: 35, gTone: 80, gC1: '#05586a', gC2: '#ff9440' }],
    ['Gece sokak', { gExp: -22, gCon: 22, gSat: -14, gShadow: -18, gVig: 70, gGrain: 18, gTone: 60, gC1: '#0a2c5c', gC2: '#ffb04d' }],
    ['Boom bap', { gExp: 4, gCon: 10, gSat: -22, gTemp: 30, gFade: 45, gVig: 40, gGrain: 42 }],
    ['90\'lar kaset', { gCon: -8, gSat: 18, gTint: 18, gFade: 38, gVig: 30, gGrain: 35, gScan: 55, gGlow: 15 }],
    ['Altın', { gExp: 4, gCon: 22, gSat: 8, gTemp: 42, gVig: 48, gGlow: 25, gTone: 45, gC1: '#4a2208', gC2: '#ffc93d' }],
    ['Sert siyah beyaz', { gCon: 48, gSat: -100, gVig: 60, gGrain: 35, gSharp: 30 }],
  ];
  for (const [k, n, min] of GRADE) {
    const l = document.createElement('label'), s = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input');
    i.type = 'range'; i.id = k; i.min = min; i.max = 100; i.step = 1; s.append(n, o); l.append(s, i); $('gradeRows').append(l);
    i.oninput = () => { let v = +i.value; if (min < 0 && Math.abs(v) < 4) v = 0; P[k] = v; gradeUI(); changed(); }; i.ondblclick = () => { P[k] = 0; gradeUI(); changed(); };
  }
  function setGrade(g) { snapshot(); const d = DEFAULTS(); for (const [k] of GRADE) P[k] = g[k] ?? 0; P.gC1 = g.gC1 || d.gC1; P.gC2 = g.gC2 || d.gC2; fillForm(); changed(); }
  const isGrade = g => GRADE.every(([k]) => P[k] === (g[k] ?? 0)) && (!g.gTone || P.gC1 === g.gC1 && P.gC2 === g.gC2);
  chips('grades', GRADES.map(([n], i) => [i, n]), i => setGrade(GRADES[i][1])); $('gReset').onclick = () => setGrade({});
  function gradeUI() { $('subOpts').hidden = P.style !== 'subs'; for (const [k] of GRADE) { $(k).value = P[k]; $(k).previousSibling.lastChild.textContent = P[k] || ''; } [...$('grades').children].forEach((b, i) => b.setAttribute('aria-pressed', isGrade(GRADES[i][1]))); $('gReset').disabled = isGrade({}); $('strokeC').hidden = !(P.tStroke || P.tShadow); $('animHint').textContent = { karaoke: 'Bu stilde kelimeler hep ekranda durur, animasyon kelime söylendiği anda oynar.', flow: 'Bu stilde kelimeler hep ekranda durur, animasyon kelime söylendiği anda oynar.', subs: 'Altyazı stilinde animasyon oynamaz.', box: 'Animasyon söylenen kelimenin kutusuna uygulanır.' }[P.style] || ''; }
  let sub = 'fx'; const placing = () => curTab === 'look' && sub === 'text';
  document.querySelectorAll('[data-posy]').forEach(b => b.onclick = () => { const y = +b.dataset.posy, k = y < 0 ? 0 : y ? 2 : 1, low = { h: [-0.8, -0.4, 0], v: [-0.58, -0.27, 0] }; for (const f of 'hv') P.pos[f] = { x: 0, y: P.style === 'subs' ? low[f][k] : y }; changed(); });
  $('posReset').onclick = () => { P.pos = { h: { x: 0, y: 0 }, v: { x: 0, y: 0 } }; changed(); };
  function showSub(s) { sub = s; if (lines.length) refreshState(); for (const b of $('lookNav').children) b.setAttribute('aria-pressed', b.dataset.sub === s); document.querySelectorAll('[data-in]').forEach(f => f.hidden = f.dataset.in !== s); }
  for (const b of $('lookNav').children) b.onclick = () => showSub(b.dataset.sub); showSub('fx');

  let curTab = 'lyrics', solo = '';
  try { solo = localStorage.getItem('lirik-onizleme') || ''; } catch {}
  function setView(v) {
    solo = v; try { localStorage.setItem('lirik-onizleme', v); } catch {}
    for (const b of $('viewSeg').children) b.setAttribute('aria-pressed', b.dataset.view === v); layout();
  }
  function layout() { // dar ekranda tek önizleme seçilebilir
    const s = NARROW.matches ? solo : ''; $('ch').parentNode.hidden = s === 'v'; $('cv').parentNode.hidden = s === 'h';
    NARROW.matches ? $('viewBar').append($('guideBox')) : $('zoomOut').parentNode.before($('guideBox')); resize();
  }
  for (const b of $('viewSeg').children) b.onclick = () => setView(b.dataset.view);
  const menu = on => { $('menu').classList.toggle('on', on); $('menuBtn').setAttribute('aria-expanded', on); };
  $('menuBtn').onclick = e => { e.stopPropagation(); menu(!$('menu').classList.contains('on')); };
  addEventListener('click', () => menu(false));
  if (TOUCH) {
    $('audioInfo').textContent = AUDIO_HINT; $('fxStart').textContent = 'Dokunarak efekt oturt';
    $('fxHint').textContent = 'Şarkı imlecin olduğu yerden çalar. Bir efekte dokunduğun an oturur, basılı tutarsan uzar.';
    document.querySelector('#fxPane h2 + p').textContent = 'Bir efekte dokununca o an oturur, basılı tutarsan bırakana kadar sürer. Büyük düğme son seçileni tekrarlar.';
    $('binHint').textContent = 'Dokunduğun çekim 1. katmanın sonuna eklenir. Yerini ve katmanını zaman çizelgesinde değiştirebilirsin.';
    addEventListener('contextmenu', e => { if (e.target.closest?.('canvas,.tap,.pads')) e.preventDefault(); });
  }
  function showTab(n) { if (n !== curTab && NARROW.matches) document.querySelector('main').scrollTop = 0; curTab = n; tall(); compile(); dirty = true; for (const b of document.querySelectorAll('[data-tab]')) { const on = b.dataset.tab === n; b.setAttribute('aria-selected', on); $('tab-' + b.dataset.tab).hidden = !on; } }
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => showTab(b.dataset.tab));

  $('lyrics').addEventListener('input', e => { if (/^\s*\[\d+:\d+/m.test(e.target.value) && importTimed(e.target.value)) return; setText(e.target.value); });
  $('modeText').onclick = () => setMode(false); $('modeTime').onclick = () => setMode(true);
  $('pickAudio').onclick = () => pick('audio/*,.mp3,.wav,.m4a,.flac,.aiff', loadAudio);
  $('pickLrc').onclick = () => pick('.lrc,.srt,.txt', openFile);
  $('pickImgH').onclick = () => pick('image/*', f => loadImage(f, 'imgH')); $('pickImgV').onclick = () => pick('image/*', f => loadImage(f, 'imgV'));
  $('pickFont').onclick = () => pick('.ttf,.otf,.woff,.woff2', f => loadFont(f));
  document.querySelectorAll('[data-shift]').forEach(b => b.onclick = () => { const d = +b.dataset.shift; P.lines.forEach(l => { if (l.start != null) moveLine(l, Math.max(0, l.start + d)); }); changed(); renderList(); });
  const confirmResync = async () => !hasSync() || ask('Mevcut zamanlama silinip baştan alınacak. Devam edilsin mi?', 'Baştan al');
  $('syncResume').onclick = () => startSync(resumeWord(), 'open'); $('syncFrom').onclick = () => startSync(P.syncMode === 'word', selected);
  for (const [id, w] of [['syncLine', false], ['syncWord', true]]) $(id).onclick = async () => { if (!hasSync()) startSync(w); else if (await confirmResync()) startSync(w); };
  $('tap').onpointerdown = e => { e.preventDefault(); tap(); };
  $('markEnd').onclick = markEnd; $('undoTap').onclick = undoTap; $('syncDone').onclick = endSync;
  $('rate').onchange = e => { const t = now(); tr.rate = +e.target.value; seek(t); e.target.blur(); };
  $('clipStart').onchange = e => { const v = parseT(e.target.value); v == null ? fillClip() : setClip(v, P.clipEnd); };
  $('clipEnd').onchange = e => { const v = parseT(e.target.value); v == null ? fillClip() : setClip(P.clipStart, v); };
  $('clipFrom').onclick = () => setClip(now(), P.clipEnd > now() + 1 ? P.clipEnd : Math.min(total(), now() + 30)); $('clipTo').onclick = () => setClip(P.clipStart, now());
  $('outH').onchange = $('outV').onchange = refreshState;
  $('showGuide').onchange = e => $('guide').hidden = !e.target.checked;
  $('saveLrc').onclick = () => {
    const ts = s => { const c = Math.round(s * 100); return `[${String(Math.floor(c / 6000)).padStart(2, '0')}:${((c % 6000) / 100).toFixed(2).padStart(5, '0')}]`; };
    const out = [`[ti:${P.title}]`, `[ar:${P.artist}]`];
    P.lines.filter(l => l.start != null).sort((a, b) => a.start - b.start).forEach(l => { out.push(ts(l.start) + l.text); if (l.end != null) out.push(ts(l.end)); });
    download(new Blob([out.join('\n')], { type: 'text/plain' }), baseName() + '.lrc');
  };
  $('saveSrt').onclick = () => {
    const ts = s => { const m = Math.max(0, Math.round(s * 1000)), z = (n, k = 2) => String(n).padStart(k, '0'); return `${z(Math.floor(m / 3600000))}:${z(Math.floor(m / 60000) % 60)}:${z(Math.floor(m / 1000) % 60)},${z(m % 1000, 3)}`; };
    const src = Render.compileLines({ ...P, upper: false }); download(new Blob([src.map((l, i) => `${i + 1}\n${ts(l.start + P.songOffset)} --> ${ts(l.end + P.songOffset)}\n${l.words.map(w => w.text).join(' ')}\n`).join('\n')], { type: 'text/plain' }), baseName() + '.srt');
  };
  $('saveProject').onclick = () => download(new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' }), baseName() + '.json');
  $('openProject').onclick = () => pick('.json', openProject);
  $('newProject').onclick = async () => {
    if ((P.lines.length || media.buffer || P.clips.length) && !await ask('Bu projenin sözleri, zamanlaması ve kurgusu silinecek. Saklamak istersen önce "Projeyi kaydet"i kullan. Yeni şarkıya geçilsin mi?', 'Yeni şarkıya geç')) return;
    const keep = {}; for (const k of ['font', 'weight', 'size', 'upper', 'c1', 'c2', 'text', 'hi', 'style', 'viz', 'titleCard', 'fps', 'mbps', 'res', 'bass', 'sens', 'rImg', 'rText', 'rGlow', 'rShake', 'rFlash', 'anim', 'animSpd', 'pos', 'subBg', 'subHi', 'tStroke', 'tShadow', 'tStrokeC', 'gC1', 'gC2', 'gText', ...GRADE.map(g => g[0])]) keep[k] = P[k]; // görünüm korunur
    P = { ...DEFAULTS(), ...keep };
    selFx = null; const old = [...assets.keys()]; assets.clear(); player.dispose(); selClip = null; old.forEach(id => del('m:' + id)); tr.on = false; anchor(0); hist = []; hpos = -1; renderBin();
    audio.pause(); audio.removeAttribute('src'); files = files.font ? { font: files.font } : {};
    for (const k in media) if (k !== 'source') delete media[k]; grid = null; usedParts = ''; range = null; $('trimmed').hidden = true; peaks = null; clearResults();
    $('audioName').textContent = 'Şarkını seç'; $('audioInfo').textContent = AUDIO_HINT; $('imgHName').textContent = 'Seç'; $('imgVName').textContent = 'Seçmezsen yatay olan kırpılır';
    fillForm(); setMode(false); showTab('lyrics'); changed(); saveFiles();
  };
  addEventListener('dragover', e => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); document.body.classList.add('drag'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
  addEventListener('drop', async e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); document.body.classList.remove('drag'); for (const f of [...e.dataTransfer.files]) await openFile(f); });
  addEventListener('click', e => { if (e.detail) e.target.closest?.('button')?.blur(); }); // boşluk tuşu hep oynat/duraklat kalsın

  // ---------- oynatma ----------
  function seek(t) {
    t = clamp(t, 0, total()); anchor(t); const s = t - P.songOffset;
    if (media.buffer) { if (s >= 0 && s < duration()) audio.currentTime = s; else audio.pause(); }
    dirty = true;
  }
  function tick() { // şarkıyı zamanı gelince başlatır, sonda durur
    if (!tr.on) return; const t = now(), s = t - P.songOffset;
    if (media.buffer && !priming && audio.paused && s >= 0 && s < duration() - 0.06) { anchor(t); audio.playbackRate = tr.rate; audio.currentTime = s; audio.play().catch(e => e.name !== 'AbortError' && pause()); }
    if (t >= total() - 0.01) { pause(); anchor(total()); }
  }
  let primed = !TOUCH;
  function prime() { // telefonda ses ancak dokunuşla açılır; şarkı gecikmeli başlıyorsa izni şimdiden al
    if (primed || !media.buffer) return; primed = true; if (now() >= P.songOffset) return;
    priming = true; audio.muted = true; audio.play().catch(() => {}).then(() => { audio.pause(); audio.muted = false; priming = false; });
  }
  function play() { if (!total()) return; prime(); if (now() >= total() - 0.05) seek(0); anchor(now()); tr.on = true; audio.playbackRate = tr.rate; tick(); playLabel(); }
  function pause() { if (!tr.on) return; const t = now(); tr.on = false; anchor(t); audio.pause(); playLabel(); }
  const playLabel = () => { $('play').textContent = tr.on ? 'Duraklat' : 'Oynat'; dirty = true; };
  const toggle = () => tr.on ? pause() : play();
  $('play').onclick = toggle; setInterval(tick, 100);
  audio.onended = () => { if (tr.on) anchor(P.songOffset + duration()); };
  audio.onseeked = () => dirty = true;
  addEventListener('keydown', e => {
    const el = e.target, typing = el.matches?.('input:not([type=checkbox]):not([type=range]),textarea,select');
    if (!typing && !sync && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); travel(e.shiftKey ? 1 : -1); return; }
    if (e.metaKey || e.ctrlKey) return;
    if (fxRec && !typing) {
      const n = +e.key, type = e.key === ' ' ? P.fxType : n >= 1 && n <= 9 ? shown()[n - 1] || null : null;
      if (type) { e.preventDefault(); if (!e.repeat) fxDown(type, e.key); return; }
      const k = { Backspace: fxBack, Escape: fxEnd }[e.key]; if (k) { e.preventDefault(); if (!e.repeat) k(); }
      return;
    }
    if (sync && !typing) {
      const k = { ' ': tap, Enter: markEnd, Backspace: undoTap, Escape: endSync }[e.key];
      if (k) { e.preventDefault(); if (!e.repeat) k(); }
    } else if (e.key === ' ' && !typing && !el.matches?.('button,input')) { e.preventDefault(); toggle(); }
    else if (!typing && !el.matches?.('input,[role=tab]') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) seek(now() + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 / P.fps : 2));
    else if (!typing && !sync && !exporting && total() && e.key.toLowerCase() === 'i') markIn();
    else if (!typing && !sync && !exporting && total() && e.key.toLowerCase() === 'o') markOut();
    else if (!typing && selFx && !sync && !exporting && (e.key === 'Delete' || e.key === 'Backspace')) fxRemove();
    else if (range && e.key === 'Escape') setRange(null);
    else if (!typing && editing() && !exporting && e.key.toLowerCase() === 's') splitHere();
    else if (!typing && editing() && !exporting && (e.key === 'Delete' || e.key === 'Backspace')) removeClip(e.shiftKey);
  });

  // ---------- önizleme ----------
  let dirty = true;
  const ch = $('ch'), cv = $('cv'), ctxH = ch.getContext('2d', { alpha: false }), ctxV = cv.getContext('2d', { alpha: false });
  function resize() {
    const r = $('frames').getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), gap = 18;
    if (!r.width) return; const s = NARROW.matches ? solo : '';
    let hV = r.height, wH = Math.min(r.width - gap - hV * 9 / 16, hV * 16 / 9);
    if (wH < r.width * 0.55) { wH = r.width * 0.64; hV = Math.min(r.height, (r.width - gap - wH) * 16 / 9); }
    const set = (c, w, h) => { c.style.width = w + 'px'; c.style.height = h + 'px'; c.width = Math.round(Math.min(w * dpr, w > h ? 1920 : 1080)); c.height = Math.round(c.width * h / w); };
    if (s === 'h') wH = Math.min(r.width, r.height * 16 / 9); if (s === 'v') hV = Math.min(r.height, r.width * 16 / 9);
    set(ch, wH, wH * 9 / 16); set(cv, hV * 9 / 16, hV);
    const t = $('timeline'); t.width = t.clientWidth * dpr; t.height = t.clientHeight * dpr; dirty = true;
  }
  new ResizeObserver(resize).observe($('frames')); new ResizeObserver(resize).observe($('timeline'));
  NARROW.addEventListener('change', () => { layout(); refreshState(); });

  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let lastKey = '';
  function frame(ms) {
    requestAnimationFrame(frame);
    if (exporting) return;
    const idle = demo && !tr.on && !sync && !P.clips.length, playing = tr.on;
    if (!dirty && !playing && !(idle && !still)) return;
    dirty = false; tick();
    const t = now(), vt = idle ? (still ? 1.5 : (ms / 1000) % (lines.length * 3)) : t;
    const show = demoFx?.x != null;
    const prj0 = idle ? { ...P, titleCard: false, songOffset: 0, fx: [] } : P, prj = show ? { ...prj0, fx: [...prj0.fx, { ...demoFx, t: vt - prj0.songOffset - demoFx.x }] } : prj0, ls = demo && !idle ? [] : lines;
    if (held) { held.e.dur = Math.max(FX[held.e.type].rel, songT() - held.e.t + FX[held.e.type].rel); }
    if (!idle) player.sync(P, t, tr.on, tr.rate);
    const one = NARROW.matches ? solo : '';
    if (one !== 'v') Render.drawFrame(ctxH, 'h', vt, prj, ls, media, ch.width / 1920);
    if (one !== 'h') Render.drawFrame(ctxV, 'v', vt, prj, ls, media, cv.width / 1080);
    $('clock').textContent = fmtT(t) + (total() ? ' / ' + fmtT(total(), 0) : '');
    if (curTab === 'look') $('bassMeter').value = Render.sampleAudio(media.analysis, idle ? -1 : t - P.songOffset, P).hit;
    updateList(t - P.songOffset); drawTimeline(t);
  }

  // ---------- çekimler ----------
  let selClip = null;
  const player = new Clips.Player(assets, () => dirty = true);
  media.source = c => player.source(c);
  const editing = () => curTab === 'cut' || P.clips.length > 0;
  const clip = () => P.clips.find(c => c.id === selClip);
  const metaOf = c => P.assets.find(a => a.id === c.asset);

  async function readAsset(id, file, name) { // dosyayı açar, küçük resim çıkarır
    const kind = /^image\//.test(file.type) || /\.(jpe?g|png|webp|gif|avif)$/i.test(name) ? 'image' : 'video', a = { id, file, name, kind, url: URL.createObjectURL(file) };
    let pic, w, h;
    if (kind === 'image') { a.bitmap = pic = await createImageBitmap(file); w = pic.width; h = pic.height; a.dur = 0; }
    else {
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = a.url; if (TOUCH) v.play().then(() => v.pause()).catch(() => {}); // iPhone ilk kareyi ancak oynatınca açar
      const ev = n => new Promise((ok, no) => { const tm = setTimeout(() => no(new Error()), 15000); v.addEventListener(n, () => { clearTimeout(tm); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(tm); no(new Error()); }, { once: true }); });
      await ev('loadeddata'); if (!isFinite(v.duration) || !v.videoWidth) throw new Error();
      a.dur = v.duration; w = v.videoWidth; h = v.videoHeight; const s = ev('seeked'); v.currentTime = Math.min(1, a.dur / 3); await s; pic = v;
    }
    const c = document.createElement('canvas'); c.width = 160; c.height = 100; const k = Math.max(160 / w, 100 / h);
    c.getContext('2d').drawImage(pic, 80 - w * k / 2, 50 - h * k / 2, w * k, h * k); a.img = c; a.thumb = c.toDataURL('image/jpeg', 0.6);
    if (kind === 'video') { pic.removeAttribute('src'); pic.load(); }
    return Object.assign(a, { w, h });
  }
  const cannot = name => toast(`"${name}" açılamadı. H.264 veya HEVC bir MP4/MOV, ya da JPG/PNG dene.`);
  async function addAsset(file, relink) {
    const id = relink || Clips.uid(); let a;
    try { a = await readAsset(id, file, file.name); } catch { cannot(file.name); return null; }
    assets.set(id, a); const m = { id, name: file.name, kind: a.kind, dur: a.dur, w: a.w, h: a.h };
    if (relink) P.assets = P.assets.map(x => x.id === id ? m : x); else P.assets.push(m);
    put('m:' + id, file).catch(() => toast('Çekim otomatik kayda sığmadı. Uygulamayı yeniden açınca dosyayı tekrar seçmen gerekir.'));
    renderBin(); changed(); return id;
  }
  async function loadAssets() {
    for (const m of P.assets) {
      if (assets.get(m.id) && !assets.get(m.id).missing) continue;
      const f = await get('m:' + m.id).catch(() => null);
      try { assets.set(m.id, f ? await readAsset(m.id, f, m.name) : { ...m, missing: true }); } catch { assets.set(m.id, { ...m, missing: true }); }
    }
  }
  function renderBin() {
    const bin = $('bin'); bin.textContent = ''; $('binHint').hidden = !P.assets.length;
    for (const m of P.assets) {
      const a = assets.get(m.id), d = document.createElement('div'), b = document.createElement('button'), n = document.createElement('span'), x = document.createElement('button');
      b.className = 'shot'; b.title = m.name; n.textContent = (m.kind === 'video' ? fmtT(m.dur, 0) + ' ' : '') + m.name;
      const pic = document.createElement(a && !a.missing ? 'img' : 'i'); if (a && !a.missing) { pic.src = a.thumb; pic.alt = ''; } else pic.textContent = 'Dosyayı yeniden seç';
      b.append(pic, n); b.draggable = !!a && !a.missing;
      b.ondragstart = e => { e.dataTransfer.setData('text/clip', m.id); e.dataTransfer.effectAllowed = 'copy'; };
      b.onclick = () => !a || a.missing ? pick('video/*,image/*', f => addAsset(f, m.id)) : place(m, 0, Math.max(0, ...Clips.onLayer(P, 0).map(Clips.end)));
      x.className = 'rm'; x.textContent = '×'; x.setAttribute('aria-label', m.name + ' çekimini kaldır');
      x.onclick = async () => { const used = P.clips.filter(c => c.asset === m.id).length; if (used && !await ask(`Bu çekim ${used} klipte kullanılıyor. Klipler de kaldırılsın mı?`, 'Kaldır')) return; P.clips = P.clips.filter(c => c.asset !== m.id); P.assets = P.assets.filter(y => y.id !== m.id); if (!clip()) selClip = null; renderBin(); fillInspector(); changed(); };
      d.append(b, x); bin.append(d);
    }
  }
  function place(m, layer, at) {
    const dur = m.kind === 'video' ? m.dur : 4, c = Clips.make({ asset: m.id, layer, start: at, dur });
    Clips.carve(P, layer, at, at + dur, null); P.clips.push(c); select(c.id); tall(); changed(); return c;
  }
  function select(id) { selClip = id; selected = -1; fillInspector(); refreshState(); dirty = true; }
  function splitHere() {
    const t = now(), c = clip(), hitC = c && t > c.start && t < Clips.end(c) ? c : [2, 1, 0].map(l => Clips.onLayer(P, l).find(k => t > k.start && t < Clips.end(k))).find(Boolean);
    const r = hitC && Clips.split(P, hitC, t); if (!r) { toast('Bölmek için imleci bir klibin ortasına getir.'); return; } select(r.id); changed();
  }
  function removeClip(ripple) {
    const c = clip(); if (!c) return; P.clips = P.clips.filter(k => k !== c);
    if (ripple) P.clips.forEach(k => { if (k.layer === c.layer && k.start >= Clips.end(c) - 0.001) k.start -= c.dur; });
    select(null); changed();
  }
  function swap(d) {
    const c = clip(), cs = Clips.onLayer(P, c.layer), o = cs[cs.indexOf(c) + d]; if (!o) return;
    const [a, b] = d < 0 ? [o, c] : [c, o], gap = b.start - Clips.end(a), s = a.start; b.start = s; a.start = s + b.dur + gap; changed();
  }
  $('addMedia').onclick = () => { pickMany('video/*,image/*', async fs => { for (const x of fs) await addAsset(x); }); };
  function pickMany(accept, cb) { const f = $('file'); f.value = ''; f.multiple = true; f.accept = accept; f.onchange = () => { const l = [...f.files]; f.multiple = false; cb(l); }; f.oncancel = () => f.multiple = false; f.click(); }
  $('addText').onclick = () => {
    const t = now(), layer = [2, 1].find(l => !Clips.onLayer(P, l).some(c => c.start < t + 4 && Clips.end(c) > t)) ?? 2;
    Clips.carve(P, layer, t, t + 4, null); const c = Clips.make({ kind: 'text', text: P.title || 'Yazın', layer, start: t, dur: 4, trans: 'dissolve', transDur: 0.4, fadeOut: 0.4 });
    P.clips.push(c); select(c.id); tall(); changed(); $('k_text').focus(); $('k_text').select();
  };
  $('split').onclick = splitHere; $('del').onclick = () => removeClip(false); $('ripple').onclick = () => removeClip(true);
  $('moveL').onclick = () => swap(-1); $('moveR').onclick = () => swap(1);
  $('dup').onclick = () => { const c = clip(), at = Clips.end(c); P.clips.forEach(k => { if (k.layer === c.layer && k.start >= at - 0.001) k.start += c.dur; }); const n = Clips.copy(c, { start: at }); P.clips.push(n); select(n.id); changed(); };
  $('undo').onclick = () => travel(-1); $('redo').onclick = () => travel(1);

  // ---------- klip ayarları ----------
  const opts = (id, list) => list.forEach(([v, n]) => $(id).add(new Option(n, v)));
  opts('k_trans', Clips.TRANS); opts('k_look', Clips.LOOKS); opts('k_blend', Clips.BLENDS); opts('k_motion', Clips.MOTIONS); opts('k_anim', [['', 'Yok'], ...ANIM_LIST.filter(a => a[0])]);
  const NUM = ['speed', 'size', 'opacity', 'br', 'co', 'sa', 'vol'], STR = ['trans', 'fit', 'motion', 'only', 'blend', 'look', 'text', 'color', 'anim'], SEC = ['transDur', 'fadeOut'];
  const sec = v => String(Math.round(v * 100) / 100).replace('.', ',');
  function fillInspector() {
    const c = clip(); $('inspector').hidden = !c; if (!c) return;
    const txt = c.kind === 'text', m = metaOf(c);
    $('insTitle').textContent = txt ? 'Seçili yazı' : 'Seçili klip';
    $('insText').hidden = !txt; $('insVol').hidden = txt || m?.kind !== 'video';
    document.querySelectorAll('#inspector .m').forEach(e => e.hidden = txt); document.querySelectorAll('#inspector .t').forEach(e => e.hidden = !txt);
    for (const k of [...NUM, ...STR]) if (document.activeElement !== $('k_' + k)) $('k_' + k).value = k === 'color' ? c.color || P.text : c[k] ?? '';
    for (const k of SEC) $('k_' + k).value = sec(c[k]);
    $('k_layer').value = c.layer; $('k_sh').value = c.fr.h.s; $('k_sv').value = c.fr.v.s;
  }
  for (const k of [...NUM, ...STR]) $('k_' + k).addEventListener('input', e => {
    const c = clip(); if (!c) return; const v = NUM.includes(k) ? +e.target.value : e.target.value;
    if (k === 'speed') { const src = c.dur * c.speed; c.speed = v; const cs = Clips.onLayer(P, c.layer), nx = cs[cs.indexOf(c) + 1]; c.dur = Math.max(Clips.MIN, Math.min(src / v, nx ? nx.start - c.start : Infinity)); }
    else c[k] = v;
    changed();
  });
  for (const k of SEC) $('k_' + k).onchange = e => { const c = clip(), v = parseT(e.target.value); if (v != null) { c[k] = clamp(v, 0, c.dur); changed(); } e.target.value = sec(c[k]); };
  $('k_layer').onchange = e => { const c = clip(); snapshot(); c.layer = +e.target.value; Clips.carve(P, c.layer, c.start, Clips.end(c), c.id); changed(); };
  $('k_sh').oninput = e => { clip().fr.h.s = +e.target.value; changed(); }; $('k_sv').oninput = e => { clip().fr.v.s = +e.target.value; changed(); };
  for (const [cn, f] of [[ch, 'h'], [cv, 'v']]) { // önizlemede sürükleyerek kadraj
    let d = null;
    cn.onpointerdown = e => { if (placing()) { cn.setPointerCapture(e.pointerId); d = { x: e.clientX, y: e.clientY, fx: P.pos[f].x, fy: P.pos[f].y, lyr: true }; return; } const c = clip(); if (!c || curTab !== 'cut' || now() < c.start || now() > Clips.end(c)) return; cn.setPointerCapture(e.pointerId); d = { x: e.clientX, y: e.clientY, fx: c.fr[f].x, fy: c.fr[f].y, c }; };
    cn.onpointermove = e => { if (!d) return; let x = d.fx + (e.clientX - d.x) / cn.clientWidth, y = d.fy + (e.clientY - d.y) / cn.clientHeight; if (Math.abs(x) < 0.012) x = 0; if (Math.abs(y) < 0.012) y = 0; if (d.lyr) P.pos[f] = { x: clamp(x, -0.6, 0.6), y: clamp(y, -0.85, 0.6) }; else Object.assign(d.c.fr[f], { x, y }); changed(); };
    cn.onpointerup = cn.onpointercancel = () => d = null;
  }
  $('songOffset').onchange = e => { const v = parseT(e.target.value); if (v != null) { const t = now(); pause(); P.songOffset = v; seek(t); changed(); } e.target.value = fmtT(P.songOffset, 2); };

  // ---------- vuruşlar ----------
  let grid = null; // {bpm, phase} şarkı zamanında
  function beats() {
    if (!media.analysis) { grid = null; return; }
    grid = { ...(P.bpm ? Render.findBeat(media.analysis.hit.full, P.bpm) : media.analysis.beat) };
    // Analiz 33 ms'lik karelerle çalışır; fazı dalga formundaki asıl ses çıkışına 1 ms hassasiyetle oturt.
    const d = media.buffer.getChannelData(0), kS = media.buffer.sampleRate / 1000, ms = Math.floor(d.length / kS), e = new Float32Array(ms), bt = 60000 / grid.bpm;
    for (let i = 0; i < ms; i++) { let m = 0; for (let k = Math.round(i * kS), z = k + kS; k < z; k++) m = Math.max(m, Math.abs(d[k])); e[i] = m; }
    let best = -Infinity, shift = 0;
    for (let o = -60; o <= 60; o++) {
      let sum = 0; for (let t = grid.phase * 1000 + o; t < ms - 12; t += bt) { const i = Math.round(t); if (i < 0) continue; for (let k = 0; k < 12; k++) sum += (e[i + k] || 0) - (e[i - 1 - k] || 0); }
      if (sum > best) { best = sum; shift = o; }
    }
    grid.phase += shift / 1000; fxUI();
    $('bpm').placeholder = `Otomatik: ${String(media.analysis.beat.bpm).replace('.', ',')}`;
  }
  $('bpm').onchange = e => { const v = parseFloat(e.target.value.replace(',', '.')); P.bpm = v >= 40 && v <= 240 ? v : null; e.target.value = P.bpm ?? ''; beats(); changed(); };
  const beatAt = i => P.songOffset + grid.phase + i * 60 / grid.bpm;
  function autoCut() {
    snapshot();
    const ms = P.assets.filter(m => assets.get(m.id) && !assets.get(m.id).missing);
    if (!ms.length) { toast('Önce birkaç video veya görsel ekle.'); return; } if (!grid) { toast('Önce Sözler sekmesinden şarkını seç.'); return; }
    const n = +$('autoN').value, endT = P.songOffset + duration(), cuts = [0];
    for (let i = 0; beatAt(i) < endT - 0.3; i += n) if (beatAt(i) > cuts[cuts.length - 1] + 0.3) cuts.push(beatAt(i));
    cuts.push(endT); P.clips = P.clips.filter(c => c.layer !== 0); const used = {};
    for (let i = 0; i < cuts.length - 1; i++) {
      const m = ms[i % ms.length], dur = cuts[i + 1] - cuts[i], k = used[m.id] = (used[m.id] ?? -1) + 1;
      if (m.kind === 'image') { P.clips.push(Clips.make({ asset: m.id, start: cuts[i], dur, motion: k % 2 ? 'out' : 'in' })); continue; }
      const room = Math.max(0, m.dur - dur); // her kullanımda çekimin başka yerinden al
      P.clips.push(Clips.make({ asset: m.id, start: cuts[i], dur, in: room * ((k * 0.382) % 1) }));
    }
    select(null); tall(); changed(); toast(`${cuts.length - 1} kesme ${String(grid.bpm).replace('.', ',')} BPM'e göre dizildi.`);
  }
  $('autoCut').onclick = autoCut;

  // ---------- zaman çizelgesi ----------
  const view = { zoom: 0, from: 0 }; // zoom 0 = tüm proje
  const tl = $('timeline'), tctx = tl.getContext('2d');
  const fxRow = () => P.fx.length > 0 || curTab === 'look';
  const tall = () => { tl.hidden = NARROW.matches && !total(); const h = (editing() ? 212 : 112) + (fxRow() ? 26 : 0) + 'px'; if (tl.style.height !== h) tl.style.height = h; };
  const rows = () => {
    const d = fxRow() ? 26 : 0, y = editing() ? 130 : 12;
    return { fx: d ? [y, 20] : null, ly: [y + d, editing() ? 24 : 28], mid: (editing() ? 183 : 80) + d, amp: editing() ? 25 : 28, v: editing() ? [[84, 42], [51, 29], [18, 29]] : null };
  };
  const pps = () => tl.clientWidth / (total() * (editing() ? 1.04 : 1) || 1) * 2 ** view.zoom;
  const X = t => (t - view.from) * pps(), T = x => x / pps() + view.from;
  const clampView = () => view.from = clamp(view.from, 0, Math.max(0, total() * 1.04 - tl.clientWidth / pps()));
  function chip(c, x0, y, bw, h, color, label, ink) {
    c.fillStyle = color; c.beginPath(); c.roundRect(x0, y, bw, h, 3); c.fill();
    if (bw > 24 && label) { c.save(); c.beginPath(); c.rect(x0, y, bw - 5, h); c.clip(); c.fillStyle = ink; c.fillText(label, Math.max(x0, 0) + 7, y + h / 2 + 1); c.restore(); }
  }
  function drawTimeline(t) {
    const w = tl.clientWidth, h = tl.clientHeight, c = tctx, R = rows(), off = P.songOffset;
    if (!w) return; // gizliyken çizme, yoksa görünüm konumu bozulur
    c.setTransform(tl.width / w, 0, 0, tl.width / w, 0, 0); c.clearRect(0, 0, w, h);
    c.font = '12px "Avenir Next",sans-serif'; c.textBaseline = 'middle';
    if (!total()) { c.fillStyle = '#a9a9a4'; c.fillText(editing() ? 'Çekim ekleyince veya şarkını seçince katmanlar burada görünür.' : 'Şarkını seçince dalga formu ve satırlar burada görünür.', 14, h / 2); if (!editing()) return; }
    if (tr.on && !drag) { const x = X(t); if (x > w * 0.85 || x < 0) view.from = t - w * 0.15 / pps(); }
    clampView(); const px = X(t);
    if (P.clipOn) { c.fillStyle = '#3a3230'; c.fillRect(X(P.clipStart), 0, X(P.clipEnd) - X(P.clipStart), h); }
    if (R.v) {
      const step = [0.1, 0.5, 1, 2, 5, 10, 30, 60, 120].find(s => s * pps() > 64) || 300; c.fillStyle = '#a9a9a4';
      for (let s = Math.ceil(view.from / step) * step; X(s) < w; s += step) c.fillText(fmtT(s, step < 1 ? 1 : 0), X(s) + 3, 9);
      R.v.forEach(([y, rh]) => { c.fillStyle = '#222427'; c.fillRect(0, y, w, rh); });
    }
    if (media.buffer) for (let x = 0; x < w; x += 3) {
      const a = Math.floor((T(x) - off) * 100), b = Math.max(a + 1, Math.floor((T(x + 3) - off) * 100)); if (a < 0 || a >= peaks.length) continue; let m = 0;
      for (let i = a; i < b; i++) m = Math.max(m, peaks[i] || 0);
      c.fillStyle = x < px ? '#eceae4' : '#70747a'; c.fillRect(x, R.mid - m * R.amp, 2, Math.max(1, m * R.amp * 2));
    }
    if (R.v && grid && media.buffer) { // vuruş çizgileri: her 4 vuruşta bir belirgin
      const bt = 60 / grid.bpm, st = bt * pps() > 7 ? 1 : 4;
      if (bt * st * pps() > 7) for (let i = 0; beatAt(i) < off + duration(); i += st) { const x = X(beatAt(i)); if (x < 0 || x > w) continue; c.fillStyle = i % 4 ? '#ffffff12' : '#ffffff2e'; c.fillRect(x, 18, 1, h - 18); }
    }
    if (R.v) for (const k of P.clips) {
      const x0 = X(k.start), x1 = X(Clips.end(k)); if (x1 < 0 || x0 > w) continue;
      const [y, rh] = R.v[k.layer], bw = Math.max(3, x1 - x0 - 1), a = assets.get(k.asset), sel = k.id === selClip;
      const lost = k.kind === 'media' && (!a || a.missing);
      chip(c, x0, y, bw, rh, k.kind === 'text' ? '#6a4b7d' : lost ? '#6b2f24' : '#35566b', '', '');
      const tw = rh * 1.6; let tx = x0;
      if (a?.img && bw > tw + 6) { c.drawImage(a.img, x0 + 2, y + 2, tw - 4, rh - 4); tx += tw - 4; }
      if (bw > 30) { c.save(); c.beginPath(); c.rect(x0, y, bw - 5, rh); c.clip(); c.fillStyle = '#f3f3f0'; c.fillText(k.kind === 'text' ? k.text.replace(/\n/g, ' ') : lost ? 'Dosya eksik' : metaOf(k)?.name || '', Math.max(tx, 0) + 7, y + rh / 2 + 1); c.restore(); }
      if (k.trans !== 'cut') { const d = Math.min(X(k.start + k.transDur) - x0, bw); c.fillStyle = '#ffffff40'; c.beginPath(); c.moveTo(x0, y + rh); c.lineTo(x0 + d, y); c.lineTo(x0, y); c.fill(); }
      if (sel) { c.strokeStyle = '#ff6a45'; c.lineWidth = 2; c.beginPath(); c.roundRect(x0 + 1, y + 1, bw - 2, rh - 2, 3); c.stroke(); }
    }
    if (R.fx) {
      const [y, rh] = R.fx; c.fillStyle = '#222427'; c.fillRect(0, y, w, rh);
      if (!P.fx.length) { c.fillStyle = '#a9a9a4'; c.fillText('Oturttuğun efektler bu satırda görünür.', 10, y + rh / 2 + 1); }
      for (const e of P.fx) {
        const x0 = X(e.t + off), x1 = X(e.t + e.dur + off); if (x1 < 0 || x0 > w) continue; const bw = Math.max(4, x1 - x0 - 1);
        chip(c, x0, y, bw, rh, FXC[e.type], FX[e.type].name, '#17181a');
        if (e.id === selFx) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(x0 + 1, y + 1, Math.max(3, bw - 2), rh - 2); }
      }
    }
    if (!demo) P.lines.forEach((l, i) => {
      if (l.start == null) return;
      const x0 = X(l.start + off), x1 = X(endOf(l) + off); if (x1 < 0 || x0 > w) return;
      const on = t - off >= l.start && t - off < endOf(l);
      chip(c, x0, R.ly[0], Math.max(3, x1 - x0 - 1), R.ly[1], on ? '#ff6a45' : i === selected ? '#5d636a' : '#42464b', l.text, on ? '#23100a' : '#eceae4');
    });
    if (range && !sync) { c.fillStyle = '#ffd24a26'; c.fillRect(X(range.a), 0, X(range.b) - X(range.a), h); c.fillStyle = '#ffd24a'; for (const q of [range.a, range.b]) { c.fillRect(X(q) - 1, 0, 2, h); c.fillRect(X(q) - 4, h - 18, 8, 18); } }
    if (drag?.snap != null) { c.fillStyle = '#ffd24a'; c.fillRect(X(drag.snap), 0, 1, h); }
    c.fillStyle = '#ff6a45'; c.fillRect(px - 1, 0, 2, h);
  }
  const endOf = l => lines.find(k => k.start === l.start)?.end ?? l.start + 1;
  let fat = false; // parmakla dokunuluyor: tutma yerleri geniş
  const edge = (x, a, b) => { const g = fat ? Math.min(16, (b - a) / 3) : 6; return x < a + g ? 'start' : x > b - g - 1 && b - a > 18 ? 'end' : 'move'; };
  function hit(x, y) {
    const R = rows(), tol = fat ? 12 : 4;
    if (R.v) { // önce seçili klip, sonra üstüne gelinen
      const layer = R.v.findIndex(([ry, rh]) => y >= ry && y < ry + rh);
      if (layer >= 0) { const cs = P.clips.filter(c => c.layer === layer && x >= X(c.start) - (c.id === selClip ? tol : 0) && x <= X(Clips.end(c)) + (c.id === selClip ? tol : 0)).sort((a, b) => (b.id === selClip) - (a.id === selClip)); return cs[0] ? { c: cs[0], kind: edge(x, X(cs[0].start), X(Clips.end(cs[0]))) } : null; }
    }
    if (R.fx && y >= R.fx[0] && y < R.fx[0] + R.fx[1]) {
      const o = P.songOffset, es = P.fx.filter(e => x >= X(e.t + o) - tol + 1 && x <= Math.max(X(e.t + e.dur + o), X(e.t + o) + 5) + (fat ? 10 : 0)).sort((a, b) => (b.id === selFx) - (a.id === selFx) || b.t - a.t), e = es[0];
      return e ? { f: e, kind: x > X(e.t + e.dur + o) - (fat ? 12 : 6) && (e.dur * pps() > (fat ? 30 : 16)) ? 'end' : 'move' } : null;
    }
    if (demo || y < R.ly[0] - 4 || y > R.ly[0] + R.ly[1] + 4) return null;
    let best = null;
    P.lines.forEach(l => {
      if (l.start == null) return; const a = X(l.start + P.songOffset), b = X(endOf(l) + P.songOffset);
      if (x < a - 4 || x > b + 4) return; if (fat && P.lines[selected] === l) { best = { l, kind: edge(x, a, b) }; return; } if (fat && best?.l === P.lines[selected]) return; const kind = edge(x, a, b);
      if (!best || kind === 'start') best = { l, kind };
    });
    return best;
  }
  let drag = null;
  const pos = e => { const r = tl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function snapTo(ts, skip, e) { // verilen uçlardan en yakın tutunma noktasına olan kayma
    drag.snap = null; if (e.altKey) return 0; let best = 8 / pps(), d = 0;
    const pts = [0, now(), P.songOffset]; P.clips.forEach(c => c.id !== skip && pts.push(c.start, Clips.end(c)));
    for (const t of ts) {
      const near = [...pts]; if (grid) { const b = 60 / grid.bpm; if (b * pps() > 7) near.push(beatAt(Math.round((t - beatAt(0)) / b))); else near.push(beatAt(Math.round((t - beatAt(0)) / b / 4) * 4)); }
      for (const p of near) if (p >= 0 && Math.abs(p - t) < best) { best = Math.abs(p - t); d = p - t; drag.snap = p; }
    }
    return d;
  }
  const grip = (x, y) => !range || sync || y < rows().ly[0] + rows().ly[1] + 4 ? null : Math.abs(x - X(range.a)) < (fat ? 20 : 6) && x < (X(range.a) + X(range.b)) / 2 ? 'a' : Math.abs(x - X(range.b)) < (fat ? 20 : 6) ? 'b' : null;
  const fingers = new Map(); // iki parmak: yakınlaştır ve kaydır
  function pinch(start) {
    const [a, b] = [...fingers.values()], gap = Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), mid = (a[0] + b[0]) / 2;
    if (start) { drag = { kind: 'pinch', gap, zoom: view.zoom, t: T(mid) }; return; }
    view.zoom = clamp(drag.zoom + Math.log2(gap / drag.gap), 0, 7); view.from = drag.t - mid / pps(); clampView(); dirty = true;
  }
  tl.onpointerdown = e => {
    if (!total() || sync || exporting) return;
    fat = e.pointerType === 'touch'; const [x, y] = pos(e); tl.setPointerCapture(e.pointerId);
    if (fat) { fingers.set(e.pointerId, [x, y]); if (fingers.size === 2) { pinch(true); return; } if (fingers.size > 2) return; }
    const h = hit(x, y), g = grip(x, y);
    // Parmakta: seçili olmayan bir şeyin üstünden sürüklemek onu kaydırmaz, çizelgeyi gezdirir. Önce dokunup seçilir.
    if (fat && !g && !(h && (h.c ? h.c.id === selClip : h.f ? h.f.id === selFx : P.lines[selected] === h.l))) { const ruler = rows().v && y < 18; drag = { kind: ruler || !view.zoom && !h ? 'seek' : 'pan', h, x, y, from: view.from, moved: false }; if (drag.kind === 'seek') seek(T(x)); return; }
    if (g) drag = { kind: 'range', fix: g === 'a' ? range.b : range.a, x, moved: true };
    else if (h?.f) { select(null); fxSelect(h.f.id); drag = { ...h, x, o: { ...h.f }, moved: false }; }
    else if (h?.c) { fxSelect(null); select(h.c.id); drag = { ...h, x, y, o: JSON.parse(JSON.stringify(h.c)), moved: false }; }
    else if (h) { fxSelect(null); select(null); selected = P.lines.indexOf(h.l); drag = { ...h, x, start: h.l.start, end: endOf(h.l), moved: false }; }
    else { if (rows().v && y > 18 && y < 126) select(null); fxSelect(null); if (y > rows().ly[0] + rows().ly[1] + 4) drag = { kind: 'range', fix: T(x), x, moved: false }; else { drag = { kind: 'seek' }; seek(T(x)); } }
    dirty = true;
  };
  tl.onpointermove = e => {
    const [x, y] = pos(e); if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [x, y]);
    if (drag?.kind === 'pinch') { if (fingers.size === 2) pinch(); return; }
    if (!drag) { if (e.pointerType === 'touch') return; if (grip(x, y)) { tl.style.cursor = 'ew-resize'; return; } const h = hit(x, y); tl.style.cursor = h ? (h.kind === 'move' ? 'grab' : 'ew-resize') : 'default'; return; }
    if (drag.kind === 'seek') return seek(T(x));
    if (!drag.moved && Math.hypot(x - drag.x, y - (drag.y ?? y)) < (fat ? 8 : 3)) return; if (!drag.moved && fat && drag.kind !== 'pan' && drag.kind !== 'range') drag.x = x; drag.moved = true;
    if (drag.kind === 'pan') { view.from = drag.from - (x - drag.x) / pps(); clampView(); dirty = true; return; }
    if (drag.kind === 'range') {
      if (drag.snapFix == null) { drag.snapFix = 1; if (drag.fix > 0 && !range) drag.fix += snapTo([drag.fix], null, e); }
      const t = T(x); setRange(drag.fix, t + snapTo([t], null, e)); return;
    }
    const d = (x - drag.x) / pps();
    if (drag.f) {
      const o = drag.o, off = P.songOffset;
      if (drag.kind === 'move') { let t = o.t + off + d; t += snapTo([t], null, e); drag.f.t = Math.max(-off, t - off); }
      else { let z = o.t + o.dur + off + d; z += snapTo([z], null, e); drag.f.dur = Math.max(0.08, z - off - o.t); }
      changed(); return;
    }
    if (drag.c) {
      const c = drag.c, o = drag.o, m = metaOf(c), vid = m?.kind === 'video', oe = o.start + o.dur;
      if (drag.kind === 'move') {
        let s = o.start + d; s += snapTo([s, s + c.dur], c.id, e); c.start = Math.max(0, s);
        const l = rows().v.findIndex(([ry, rh]) => y >= ry - 2 && y < ry + rh + 2); if (l >= 0) c.layer = l;
      } else if (drag.kind === 'start') {
        let s = o.start + d; s += snapTo([s], c.id, e); s = clamp(s, Math.max(0, vid ? o.start - o.in / o.speed : 0), oe - Clips.MIN);
        c.start = s; c.dur = oe - s; if (vid) c.in = o.in + (s - o.start) * o.speed;
      } else { let z = oe + d; z += snapTo([z], c.id, e); c.dur = clamp(z - o.start, Clips.MIN, vid ? (m.dur - o.in) / o.speed : Infinity); }
      changed(); return;
    }
    const l = drag.l, near = Math.max(0, drag.start + d);
    if (drag.kind === 'end') l.end = Math.max(l.start + 0.2, drag.end + d);
    else if (drag.kind === 'move') moveLine(l, near);
    else { const keep = l.end; l.end = null; moveLine(l, keep != null ? Math.min(near, keep - 0.2) : near); l.end = keep; }
    changed();
  };
  tl.onpointerup = tl.onpointercancel = e => {
    fingers.delete(e.pointerId); if (drag?.kind === 'pinch' && fingers.size) return; // iki parmak da kalksın
    const g = drag; drag = null; dirty = true;
    if (g?.kind === 'pinch') return;
    if (g?.kind === 'pan') { // dokunuş: seç ve oraya git
      if (g.moved || e.type === 'pointercancel') return; const h = g.h; select(h?.c ? h.c.id : null); fxSelect(h?.f ? h.f.id : null); if (h?.l) selected = P.lines.indexOf(h.l);
      seek(h?.f ? h.f.t + P.songOffset : h?.l ? h.l.start + P.songOffset : T(g.x)); refreshState(); return;
    }
    if (g?.kind === 'range') { if (!g.moved) { setRange(null); seek(T(g.x)); } else if (range && range.b - range.a < 0.05) setRange(null); return; }
    if (g?.f) { if (!g.moved) seek(g.f.t + P.songOffset); fxUI(); return; }
    if (g?.c) { if (g.moved) { Clips.carve(P, g.c.layer, g.c.start, Clips.end(g.c), g.c.id); fillInspector(); changed(); } else if (g.kind === 'move') seek(T(g.x)); }
    else if (g?.l) { if (!g.moved) seek(g.l.start + P.songOffset); else if (!$('timePane').hidden) renderList(); }
  };
  tl.addEventListener('dblclick', e => { const h = total() && !sync && !exporting && hit(...pos(e)); if (h?.l) { showTab('lyrics'); setMode(true); openLine(P.lines.indexOf(h.l)); } });
  tl.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/clip')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  tl.addEventListener('drop', e => {
    const m = P.assets.find(a => a.id === e.dataTransfer.getData('text/clip')); if (!m) return; e.preventDefault();
    const [x, y] = pos(e), l = rows().v.findIndex(([ry, rh]) => y >= ry && y < ry + rh); drag = {}; let t = total() ? Math.max(0, T(x)) : 0; t += snapTo([t], null, e); drag = null; place(m, Math.max(0, l), t);
  });
  function zoom(d, t = now()) { const x = X(t); view.zoom = clamp(view.zoom + d, 0, 7); view.from = t - clamp(x, 0, tl.clientWidth) / pps(); clampView(); dirty = true; }
  $('zoomIn').onclick = () => zoom(1); $('zoomOut').onclick = () => zoom(-1);
  tl.addEventListener('wheel', e => {
    if (!total()) return; e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoom(-e.deltaY * 0.01, T(pos(e)[0])); else { view.from += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / pps(); clampView(); dirty = true; }
  }, { passive: false });

  // ---------- efektler ----------
  function fxSelect(id) { selFx = id; fxUI(); dirty = true; }
  const fxCur = () => P.fx.find(e => e.id === selFx);
  const snapBeat = (t, part) => { if (!grid || !part) return t; const st = 60 / grid.bpm * part, q = grid.phase + Math.round((t - grid.phase) / st) * st; return q < 0 && t >= 0 ? q + st : q; };
  function fxPut(type, t, dur) { // aynı efekt üst üste binmesin
    P.fx = P.fx.filter(e => e.type !== type || Math.abs(e.t - t) > 0.05);
    const e = { id: Clips.uid(), type, t, dur: dur || FX[type].rel, amt: P.fxAmt }; P.fx.push(e); return e;
  }
  function fxRemove() { P.fx = P.fx.filter(e => e.id !== selFx); selFx = null; changed(); }
  function fxPadsDraw() {
    document.querySelectorAll('.fxGroups').forEach(g => [...g.children].forEach((b, i) => b.setAttribute('aria-pressed', i === fxTab)));
    for (const box of ['fxTypes', 'fxPads']) { $(box).textContent = ''; shown().forEach((type, i) => fxPad(box, type, i)); } fxUI();
  }
  document.querySelectorAll('.fxGroups').forEach(g => ['Temel', 'Rap', 'Doku'].forEach((n, i) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { if (held) fxUp(held.key); fxTab = i; fxPadsDraw(); }; g.append(b); }));
  function fxPad(box, type, i) {
    const b = document.createElement('button'), n = document.createElement('span'), k = document.createElement('i'); b.dataset.fx = type; n.textContent = FX[type].name; k.textContent = i + 1; b.append(n, k);
    if (box === 'fxTypes') b.onclick = () => { P.fxType = type; changed(); if (!tr.on) fxDemo(type); };
    else { b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); fxDown(type, e.pointerId); }; b.onpointerup = b.onpointercancel = e => fxUp(e.pointerId); }
    $(box).append(b);
  }
  function fxDemo(type) { // seçince önizlemede bir kez göster
    const t0 = performance.now(), dur = FX[type].rel + 0.15; demoFx = { type, amt: P.fxAmt, dur };
    const step = () => { const x = (performance.now() - t0) / 1000; if (!demoFx || demoFx.type !== type) return; if (x > dur || tr.on || exporting) demoFx = null; else { demoFx.x = x; requestAnimationFrame(step); } dirty = true; }; step();
  }
  TYPES.forEach(t => $('fxType2').add(new Option(FX[t].name, t))); fxPadsDraw();
  function fxUI() {
    for (const b of document.querySelectorAll('[data-fx]')) b.setAttribute('aria-pressed', b.dataset.fx === P.fxType);
    const e = fxCur(); $('fxEdit').hidden = !e; $('fxAll').hidden = !P.fx.length; $('fxStart').disabled = !total(); $('fxAuto').disabled = $('fxQuant').disabled = !grid;
    $('fxCount').textContent = `${P.fx.length} efekt`;
    if (e) { $('fxEditTitle').textContent = `Seçili efekt, ${fmtT(e.t + P.songOffset, 2)}`; $('fxType2').value = e.type; $('fxAmt2').value = e.amt; if (document.activeElement !== $('fxDur')) $('fxDur').value = sec(e.dur); }
  }
  $('fxType2').onchange = e => { const k = fxCur(); k.type = P.fxType = e.target.value; changed(); };
  $('fxAmt2').oninput = e => { fxCur().amt = +e.target.value; changed(); };
  $('fxDur').onchange = e => { const v = parseT(e.target.value), k = fxCur(); if (v != null && k) { k.dur = clamp(v, 0.08, 60); changed(); } };
  $('fxDel').onclick = fxRemove; $('fxClear').onclick = () => { snapshot(); const n = P.fx.length; P.fx = []; selFx = null; changed(); toast(`${n} efekt silindi. Geri al ile dönebilirsin.`); };
  $('fxQuant').onclick = () => { snapshot(); const part = P.fxSnap || 1; P.fx.forEach(e => e.t = snapBeat(e.t, part)); const seen = new Set(); P.fx = P.fx.filter(e => { const k = e.type + e.t.toFixed(3); return !seen.has(k) && seen.add(k); }); changed(); toast(`Efektler ${part === 1 ? 'tam' : part === 0.5 ? 'yarım' : 'çeyrek'} vuruşlara hizalandı.`); };
  document.querySelectorAll('[data-fxshift]').forEach(b => b.onclick = () => { P.fx.forEach(e => e.t = Math.max(-P.songOffset, e.t + +b.dataset.fxshift)); changed(); });
  $('fxAuto').onclick = () => { snapshot(); // aralık seçiliyse yalnız orada
    const n = +$('fxEvery').value, a = range ? range.a - P.songOffset - 0.01 : 0, b = range ? range.b - P.songOffset - 0.01 : duration() - 0.05, st = 60 / grid.bpm; let k = 0;
    const first = range ? Math.ceil((a - grid.phase) / st - 1e-6) : 0;
    for (let i = first; grid.phase + i * st < b; i += n) { const t = grid.phase + i * st; if (t < Math.max(a, -0.005)) continue; fxPut(P.fxType, Math.max(0, t)); k++; }
    changed(); toast(`${FX[P.fxType].name} ${k} yere oturtuldu${range ? ', yalnız seçili aralıkta' : ''}.`);
  };
  function fxStart() {
    if (!total()) return; fxRec = { ids: [] }; awake(true); selFx = null; demoFx = null; select(null); range = null;
    $('tab-look').hidden = true; $('fxPane').hidden = false; document.querySelectorAll('header button').forEach(b => b.disabled = true); document.activeElement?.blur();
    const t = now(); tr.rate = +$('fxRate').value; seek(t); play(); fxSay(); changed();
  }
  function fxSay() { const n = fxRec.ids.length; $('fxNow').textContent = n ? `${n} efekt oturttun` : 'Çalıyor. Vuruşu duyduğunda bas.'; $('fxUndo').disabled = !n; }
  function fxDown(type, key) {
    if (!tr.on) { play(); return; } if (held) fxUp(held.key);
    P.fxType = type; const t = songT() - TAP_LAG * tr.rate, e = fxPut(type, Math.max(-P.songOffset, snapBeat(t, P.fxSnap)));
    held = { e, key }; fxRec.ids.push(e.id); fxSay(); changed();
    document.querySelector(`#fxPads [data-fx=${type}]`)?.classList.add('hit');
  }
  function fxUp(key) {
    if (!held || held.key !== key) return; const e = held.e, rel = FX[e.type].rel, len = songT() - TAP_LAG * tr.rate - e.t;
    e.dur = len > 0.3 ? len + rel : rel; held = null; // kısa dokunuş = tek vuruş
    document.querySelectorAll('#fxPads .hit').forEach(b => b.classList.remove('hit')); changed();
  }
  addEventListener('keyup', e => { if (held) fxUp(e.key); }); addEventListener('blur', () => held && fxUp(held.key));
  function fxBack() { const id = fxRec.ids.pop(), e = P.fx.find(x => x.id === id); held = null; P.fx = P.fx.filter(x => x.id !== id); if (e) seek(Math.max(0, e.t + P.songOffset - 2)); fxSay(); changed(); }
  function fxEnd() {
    if (held) fxUp(held.key); const n = fxRec.ids.length; fxRec = null; pause(); tr.rate = 1; awake(false);
    $('fxPane').hidden = true; $('tab-look').hidden = false; document.querySelectorAll('header button').forEach(b => b.disabled = false); changed(); histButtons();
    if (n) toast(`${n} efekt oturtuldu. Çizelgede sürükleyerek ince ayar yapabilirsin.`);
  }
  $('fxStart').onclick = fxStart; $('fxDone').onclick = fxEnd; $('fxUndo').onclick = fxBack;
  $('fxTap').onpointerdown = e => { e.preventDefault(); e.target.setPointerCapture(e.pointerId); fxDown(P.fxType, e.pointerId); }; $('fxTap').onpointerup = $('fxTap').onpointercancel = e => fxUp(e.pointerId);
  $('fxRate').onchange = e => { const t = now(); tr.rate = +e.target.value; seek(t); e.target.blur(); };

  // ---------- dışa aktarma ----------
  function clearResults() { $('results').querySelectorAll('video,a').forEach(v => URL.revokeObjectURL(v.src || v.href)); $('results').textContent = ''; }
  async function runExport() {
    const jobs = [$('outH').checked && 'h', $('outV').checked && 'v'].filter(Boolean);
    const project = JSON.parse(JSON.stringify(P)), ls = hasSync() ? Render.compileLines(project) : [], ac = new AbortController(), blobs = [];
    pause(); clearResults(); player.dispose(); const len = total(), cut = new Clips.Player(assets); exporting = ac; awake(true); refreshState(); $('progress').hidden = false; $('keepOpen').hidden = !TOUCH;
    document.querySelectorAll('header button').forEach(b => b.disabled = true); $('export').hidden = true;
    try {
      await document.fonts.ready;
      if (media.buffer) media.analysis ??= Render.analyze(media.buffer);
      const lost = project.clips.filter(c => c.kind === 'media' && !cut.asset(c)).length; if (lost) throw new Error(`${lost} klibin dosyası eksik. Kurgu sekmesinden yeniden seç.`);
      $('progBar').value = 0; $('progText').textContent = 'Ses hazırlanıyor';
      const buffer = await Clips.mixdown(project, assets, media.buffer, len);
      const shown = { ...media, source: c => cut.source(c), prepare: t => cut.exact(project, t) };
      for (const [i, fmt] of jobs.entries()) {
        const clip = fmt === 'v' && project.clipOn, name = fmt === 'h' ? 'Yatay' : 'Dikey', t0 = performance.now();
        const out = await exportVideo({ soft: clip && project.softEnd, fmt, fps: project.fps, mbps: project.mbps * (project.res > 1 ? 3.5 : 1), res: project.res, buffer, from: clip ? project.clipStart : 0, to: clip ? Math.min(project.clipEnd, len) : len, project, lines: ls, media: shown, signal: ac.signal,
          onProgress: p => { const left = p > 0.03 ? (performance.now() - t0) / 1000 * (1 / p - 1) : null; $('progBar').value = p; $('progText').textContent = `${name} video${jobs.length > 1 ? ` (${i + 1}/${jobs.length})` : ''}: %${Math.round(p * 100)}${left != null ? `, yaklaşık ${fmtT(left, 0)} kaldı` : ''}`; } });
        blobs.push(out); addResult(out, name, clip);
      }
      toast('Videolar hazır.');
    } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast('Video oluşturulamadı. ' + e.message); } else toast('İptal edildi.'); }
    finally { cut.dispose(); exporting = null; awake(false); $('progress').hidden = true; $('export').hidden = false; document.querySelectorAll('header button').forEach(b => b.disabled = false); refreshState(); dirty = true; }
    return blobs;
  }
  function addResult(out, name, clip) {
    const blob = out.mp4 || out.mov;
    const d = document.createElement('div'), v = document.createElement('video'), a = document.createElement('a'); d.className = 'result';
    v.src = a.href = URL.createObjectURL(blob); v.controls = true; v.playsInline = true;
    const base = `${baseName()} (${name.toLocaleLowerCase('tr')}${clip ? ' kesit' : ''})`; a.remove(); d.append(v);
    const offer = (b, ext, title, note) => {
      const url = URL.createObjectURL(b), l = document.createElement('a'), p = document.createElement('p'); l.href = url; l.download = base + ext; l.textContent = `${title}, ${(b.size / 1e6).toFixed(0)} MB`; p.textContent = note; p.className = 'small'; d.append(l);
      const file = new File([b], base + ext, { type: b.type });
      if (TOUCH && navigator.canShare?.({ files: [file] })) { const s = document.createElement('button'); s.textContent = 'Paylaş veya galeriye kaydet'; s.onclick = () => navigator.share({ files: [file] }).catch(e => e.name !== 'AbortError' && toast('Paylaşılamadı. İndirmeyi dene.')); d.append(s); }
      d.append(p);
    };
    offer(out.mov, '.mov', `${name} video, kayıpsız ses (MOV)`, `Şarkı ${String(out.sr / 1000).replace('.', ',')} kHz, 24 bit, sıkıştırılmamış. YouTube'a bunu yükle.`);
    if (out.mp4) offer(out.mp4, '.mp4', `${name} video, uyumlu (MP4)`, `Ses ${out.kbps} kbps AAC, yani sıkıştırılmış. MOV kabul etmeyen yerler için.`);
    else { const p = document.createElement('p'); p.textContent = 'Bu cihaz AAC ses kodlayamadığı için MP4 hazırlanamadı.'; d.append(p); }
    $('results').append(d);
  }
  $('export').onclick = runExport;
  $('cancel').onclick = () => exporting?.abort();
  addEventListener('beforeunload', e => { if (exporting) e.preventDefault(); });

  // ---------- başlangıç ----------
  (async () => {
    fontOptions();
    try {
      const p = await get('project'), f = await get('files');
      if (p) P = { ...DEFAULTS(), ...p };
      await loadAssets(); const live = new Set(P.assets.map(a => 'm:' + a.id));
      for (const k of await keys()) if (String(k).startsWith('m:') && !live.has(k)) del(k);
      if (f?.font) await loadFont(f.font, true);
      fillForm(); compile(); setMode(hasSync());
      if (f?.imgH) await loadImage(f.imgH, 'imgH', true); if (f?.imgV) await loadImage(f.imgV, 'imgV', true);
      if (f?.audio) await loadAudio(f.audio, true);
    } catch (e) { console.error(e); saveFailed(); }
    fontOptions(files.font && files.font.name.replace(/\.[^.]+$/, '')); fillForm(); renderBin(); tall(); compile(); snapshot(); histButtons(); requestAnimationFrame(frame);
    setView(solo);
    if (!window.VideoEncoder) $('stageNote').textContent = isSecureContext ? 'Bu tarayıcı video oluşturamıyor. Tarayıcını ya da telefonunun sistemini güncelle.' : 'Video oluşturmak için sayfa https adresinden açılmalı.';
  })();
  window.app = { openFile, runExport, seek, play, pause, now, setRange, get range() { return range; }, get grid() { return grid; }, get selFx() { return selFx; }, media, assets, player, autoCut, changed, get P() { return P; }, get lines() { return lines; } };
})();
