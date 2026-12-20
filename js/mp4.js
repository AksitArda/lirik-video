// Bağımlılıksız paketleyici, moov başta: H.264 + AAC ses (MP4) veya H.264 + 24 bit PCM ses (MOV, kayıpsız).
(function () {
  const enc = new TextEncoder();
  const u8 = (...a) => new Uint8Array(a);
  const u16 = n => u8((n >> 8) & 255, n & 255);
  const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
  const i32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n); return b; };
  const zeros = n => new Uint8Array(n);
  const cat = parts => {
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };
  const box = (type, ...parts) => {
    const body = cat(parts);
    return cat([u32(body.length + 8), enc.encode(type), body]);
  };
  const full = (type, ver, flags, ...parts) => box(type, u32((ver << 24) | flags), ...parts);
  const table = (nums) => {
    const b = new Uint8Array(nums.length * 4), v = new DataView(b.buffer);
    nums.forEach((n, i) => v.setUint32(i * 4, n));
    return b;
  };
  const MATRIX = table([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]);

  function descr(tag, body) { // MPEG-4 descriptor
    return cat([u8(tag, 0x80, 0x80, 0x80, body.length), body]);
  }

  function colr(cs) {
    const prim = { bt709: 1, bt470bg: 5, smpte170m: 6 }[cs?.primaries] || 1;
    const tran = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }[cs?.transfer] || 1;
    const mat = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 }[cs?.matrix] ?? 1;
    return box('colr', enc.encode('nclx'), u16(prim), u16(tran), u16(mat), u8(cs?.fullRange ? 0x80 : 0));
  }

  function videoEntry(t) {
    return box('avc1', zeros(6), u16(1), zeros(16), u16(t.width), u16(t.height),
      u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff),
      box('avcC', t.description), colr(t.colorSpace),
      box('pasp', u32(1), u32(1)));
  }

  const f64 = n => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, n); return b; };
  const countOf = t => t.pcm ? t.pcm.length / t.frame : t.samples.length;
  function audioEntry(t) {
    if (t.pcm) return box('lpcm', zeros(6), u16(1), u16(2), zeros(6), u16(3), u16(16), u16(0xfffe), u16(0), u32(0x10000), u32(72), f64(t.sampleRate), u32(t.channels), u32(0x7f000000), u32(24), u32(12), u32(t.frame), u32(1)); // QuickTime ses tanımı, sürüm 2
    const dec = descr(4, cat([u8(0x40, 0x15), zeros(3), u32(t.bitrate), u32(t.bitrate), descr(5, t.description)]));
    const es = descr(3, cat([u16(1), u8(0), dec, descr(6, u8(2))]));
    return box('mp4a', zeros(6), u16(1), zeros(8), u16(t.channels), u16(16), u32(0),
      u32(t.sampleRate * 65536), full('esds', 0, 0, es));
  }

  // samples: [{data:Uint8Array, key:boolean}], sabit süreli (t.delta, t.timescale biriminde)
  function makeChunks(t) {
    const per = Math.max(1, Math.round(t.timescale * 0.5 / t.delta));
    const chunks = [], n = countOf(t);
    for (let i = 0; i < n; i += per)
      chunks.push({ track: t, from: i, count: Math.min(per, n - i), time: i * t.delta / t.timescale, offset: 0 });
    return chunks;
  }

  function trak(t, id, scale, mov) {
    const n = countOf(t), movieDur = Math.round(t.length * scale);
    const mediaDur = n * t.delta;
    const video = t.kind === 'video';
    const stsc = [];
    t.chunks.forEach((c, i) => {
      if (!i || c.count !== t.chunks[i - 1].count) stsc.push(i + 1, c.count, 1);
    });
    const keys = video ? t.samples.map((s, i) => s.key ? i + 1 : 0).filter(Boolean) : null;
    const stbl = box('stbl',
      full('stsd', 0, 0, u32(1), video ? videoEntry(t) : audioEntry(t)),
      full('stts', 0, 0, u32(1), u32(n), u32(t.delta)),
      ...(video ? [full('stss', 0, 0, u32(keys.length), table(keys))] : []),
      full('stsc', 0, 0, u32(stsc.length / 3), table(stsc)),
      t.pcm ? full('stsz', 0, 0, u32(t.frame), u32(n)) : full('stsz', 0, 0, u32(0), u32(n), table(t.samples.map(s => s.data.length))),
      full('stco', 0, 0, u32(t.chunks.length), table(t.chunks.map(c => c.offset))),
      // Apple oynatıcıları bu işaret yoksa AAC gecikmesini elst'e ek olarak bir kez daha kırpar.
      ...(video || t.pcm ? [] : [
        full('sgpd', 1, 0, enc.encode('roll'), u32(2), u32(1), u8(0xff, 0xff)),
        full('sbgp', 0, 0, enc.encode('roll'), u32(1), u32(n), u32(1))]));
    const name = video ? 'vide' : 'soun';
    return box('trak',
      full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(movieDur), zeros(8), u16(0), u16(video ? 0 : 1),
        u16(video ? 0 : 0x100), u16(0), MATRIX, u32(video ? t.width * 65536 : 0), u32(video ? t.height * 65536 : 0)),
      box('edts', full('elst', 0, 0, u32(1), u32(movieDur), i32(t.skip || 0), u32(0x10000))),
      box('mdia',
        full('mdhd', 0, 0, u32(0), u32(0), u32(t.timescale), u32(mediaDur), u16(0x55c4), u16(0)),
        mov ? full('hdlr', 0, 0, enc.encode('mhlr'), enc.encode(name), zeros(12), u8(5), enc.encode(video ? 'Video' : 'Sound')) : full('hdlr', 0, 0, u32(0), enc.encode(name), zeros(12), enc.encode(video ? 'Video\0' : 'Ses\0')),
        box('minf',
          video ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, zeros(4)),
          ...(mov ? [full('hdlr', 0, 0, enc.encode('dhlr'), enc.encode('url '), zeros(12), u8(4), enc.encode('Data'))] : []),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          stbl)));
  }

  window.buildMp4 = function (tracks, duration, mov) {
    const scale = mov ? tracks.find(t => t.pcm).sampleRate : 1000, movieDur = Math.round(duration * scale); // MOV'da süre örnek hassasiyetinde
    for (const t of tracks) t.length = t.pcm ? countOf(t) / t.sampleRate : duration;
    for (const t of tracks) t.chunks = makeChunks(t);
    const order = tracks.flatMap(t => t.chunks).sort((a, b) => a.time - b.time);
    const ftyp = box('ftyp', ...(mov ? [enc.encode('qt  '), u32(0x200), enc.encode('qt  ')] : [enc.encode('isom'), u32(0x200), enc.encode('isomiso2avc1mp41')]));
    const moov = () => box('moov',
      full('mvhd', 0, 0, u32(0), u32(0), u32(scale), u32(movieDur), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)),
      ...tracks.map((t, i) => trak(t, i + 1, scale, mov)));
    let offset = ftyp.length + moov().length + 8;
    const start = offset;
    const data = [];
    for (const c of order) {
      c.offset = offset;
      const T = c.track; if (T.pcm) { const d = T.pcm.subarray(c.from * T.frame, (c.from + c.count) * T.frame); data.push(d); offset += d.length; continue; }
      for (let i = c.from; i < c.from + c.count; i++) {
        const d = c.track.samples[i].data;
        data.push(d); offset += d.length;
      }
    }
    if (offset > 0xffffffff) throw new Error('Video 4 GB sınırını aşıyor. Bit hızını düşür.');
    return new Blob([ftyp, moov(), u32(offset - start + 8), enc.encode('mdat'), ...data], { type: mov ? 'video/quicktime' : 'video/mp4' });
  };
})();
