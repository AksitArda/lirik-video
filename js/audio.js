// Ses yolu. Amaç: şarkının örnekleri dosyadan videoya değişmeden gitsin.
// Yeniden örnekleme, seviye değişikliği, normalizasyon veya dither yapılmaz.
(function () {
  function wav(ab) { // PCM WAV'ı doğrudan okur; tam sayı örnekler float'a kayıpsız sığar (24 bite kadar)
    const v = new DataView(ab), tag = o => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    if (ab.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
    let f = null, at = 0, len = 0;
    for (let o = 12; o + 8 <= ab.byteLength;) { const id = tag(o), n = v.getUint32(o + 4, true); if (id === 'fmt ') f = { k: v.getUint16(o + 8, true), ch: v.getUint16(o + 10, true), sr: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true), sub: n >= 26 ? v.getUint16(o + 32, true) : 0 }; if (id === 'data') { at = o + 8; len = Math.min(n, ab.byteLength - at); break; } o += 8 + n + (n & 1); }
    if (!f || !at) return null; const kind = f.k === 0xfffe ? f.sub : f.k, B = f.bits / 8;
    if (!(kind === 1 && [2, 3, 4].includes(B)) && !(kind === 3 && B === 4)) return null;
    const n = Math.floor(len / B / f.ch), out = new AudioBuffer({ numberOfChannels: Math.min(2, f.ch), length: Math.max(1, n), sampleRate: f.sr });
    for (let c = 0; c < out.numberOfChannels; c++) {
      const d = out.getChannelData(c);
      for (let i = 0, o = at + c * B; i < n; i++, o += B * f.ch) d[i] = kind === 3 ? v.getFloat32(o, true) : B === 2 ? v.getInt16(o, true) / 32768 : B === 3 ? ((v.getUint8(o) | v.getUint8(o + 1) << 8 | v.getInt8(o + 2) << 16) / 8388608) : v.getInt32(o, true) / 2147483648;
    }
    return out;
  }
  function rateOf(b) { // dosyanın kendi örnekleme hızı; bilinmiyorsa 48000
    const s = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
    if (s(0, 4) === 'RIFF') return b[24] | b[25] << 8 | b[26] << 16 | b[27] << 24;
    if (s(0, 4) === 'fLaC') return b[18] << 12 | b[19] << 4 | b[20] >> 4;
    if (s(4, 4) === 'ftyp') { for (let i = 0; i + 40 < b.length; i++) if (b[i] === 0x6d && b[i + 1] === 0x70 && b[i + 2] === 0x34 && b[i + 3] === 0x61 || b[i] === 0x61 && b[i + 1] === 0x6c && b[i + 2] === 0x61 && b[i + 3] === 0x63) { const r = b[i + 28] << 8 | b[i + 29]; if (r >= 8000) return r < 32000 ? r * 2 : r; } return 48000; }
    let o = s(0, 3) === 'ID3' ? 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9]) : 0;
    for (const end = Math.min(b.length - 4, o + 65536); o < end; o++) if (b[o] === 0xff && (b[o + 1] & 0xe0) === 0xe0) {
      const ver = b[o + 1] >> 3 & 3, layer = b[o + 1] >> 1 & 3, r = b[o + 2] >> 2 & 3;
      if (layer === 0 && (b[o + 1] & 0xf6) === 0xf0) return [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050][b[o + 2] >> 2 & 15] || 48000; // ADTS AAC
      if (layer && ver !== 1 && r < 3 && (b[o + 2] >> 4) % 15) return [44100, 48000, 32000][r] / (ver === 3 ? 1 : ver === 2 ? 2 : 4);
    }
    return 48000;
  }
  async function decode(file) {
    const ab = await file.arrayBuffer(); try { const w = wav(ab); if (w) return w; } catch (e) { console.warn(e); }
    const sr = rateOf(new Uint8Array(ab));
    try { return await new OfflineAudioContext(2, 1, sr).decodeAudioData(ab.slice(0)); } catch { return new OfflineAudioContext(2, 1, 48000).decodeAudioData(ab); }
  }
  // Şarkıyı tam örnek sınırına koyar; örneklerin değeri değişmez.
  function place(song, at, total) {
    const sr = song.sampleRate, o = Math.round(at * sr), n = Math.max(1, Math.round(total * sr)); if (!o && n === song.length) return song;
    const out = new AudioBuffer({ numberOfChannels: song.numberOfChannels, length: n, sampleRate: sr });
    for (let c = 0; c < song.numberOfChannels; c++) out.getChannelData(c).set(song.getChannelData(c).subarray(Math.max(0, -o), Math.max(0, n - o)), Math.max(0, o));
    return out;
  }
  function pcm24(buffer, s0, n, soft) { // 24 bit, küçük uçlu, iç içe. soft: kesitin sonunu yumuşat
    const ch = buffer.numberOfChannels, out = new Uint8Array(n * ch * 3), tail = buffer.sampleRate * 0.8;
    for (let c = 0; c < ch; c++) { const d = buffer.getChannelData(c); for (let i = 0, o = c * 3; i < n; i++, o += ch * 3) {
      let x = d[s0 + i] || 0; if (soft && n - i < tail) x *= (n - i) / tail;
      const q = Math.max(-8388608, Math.min(8388607, Math.round(x * 8388608))); out[o] = q; out[o + 1] = q >> 8; out[o + 2] = q >> 16;
    } }
    return out;
  }
  window.Sound = { decode, place, pcm24, wav, rateOf };
})();
