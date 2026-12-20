// WebCodecs ile kare kare dışa aktarma. Gerçek zamanlı kayıt değildir, kare atlamaz.
(function () {
  const yieldTask = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  const bytes = chunk => { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); return b; };
  const buf = d => new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
  // Chrome yalın AudioSpecificConfig verir, Safari onu ES_Descriptor (03 > 04 > 05) içine sarar.
  function aacConfig(d) {
    if (d[0] !== 3) return d; let p = 0;
    while (p < d.length) {
      const tag = d[p++]; let len = 0, b; do { b = d[p++]; len = len * 128 + (b & 127); } while (b & 128);
      if (tag === 5) return d.slice(p, p + len);
      p += tag === 3 ? 3 : tag === 4 ? 13 : len;
    }
    return d;
  }
  const drained = (enc, max) => enc.encodeQueueSize <= max ? null : new Promise(r => {
    const f = () => { if (enc.encodeQueueSize <= max || enc.state !== 'configured') { enc.removeEventListener('dequeue', f); r(); } };
    enc.addEventListener('dequeue', f);
  });

  async function encodeAudio(buffer, from, to, check) {
    const sampleRate = buffer.sampleRate, channels = 2, bitrate = 256000;
    const config = { codec: 'mp4a.40.2', sampleRate, numberOfChannels: channels, bitrate };
    if (!window.AudioEncoder || !(await AudioEncoder.isConfigSupported(config)).supported)
      throw new Error('Bu tarayıcı AAC ses kodlayamıyor. Tarayıcını ya da telefonunun sistemini güncelle.');
    const samples = []; let description, error;
    const enc = new AudioEncoder({
      output: (c, m) => { if (m?.decoderConfig?.description) description = aacConfig(buf(m.decoderConfig.description)); samples.push({ data: bytes(c), key: true }); },
      error: e => error = e,
    });
    enc.configure(config);
    const s0 = Math.round(from * sampleRate), n = Math.round((to - from) * sampleRate);
    const L = buffer.getChannelData(0), R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L;
    const cutIn = from > 0.05, cutOut = to < buffer.duration - 0.05;
    // Kodlayıcı başa 2112 örnek sessizlik koyar (macOS'ta ölçüldü); skip bunu oynatmada atlatır.
    // AAC'nin son bloğu kesilmesin diye sona biraz sessizlik eklenir
    const total = n + 4096;
    for (let o = 0; o < total; o += 4800) {
      check(); if (error) throw error;
      const len = Math.min(4800, total - o), data = new Float32Array(len * 2);
      for (let i = 0; i < len; i++) {
        const p = o + i; if (p >= n) break;
        let g = 1;
        if (cutIn) g *= Math.min(1, p / (sampleRate * 0.05));
        if (cutOut) g *= Math.min(1, (n - p) / (sampleRate * 0.8));
        data[i] = (L[s0 + p] || 0) * g; data[len + i] = (R[s0 + p] || 0) * g;
      }
      const ad = new AudioData({ format: 'f32-planar', sampleRate, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round(o / sampleRate * 1e6), data });
      enc.encode(ad); ad.close();
      await drained(enc, 20);
    }
    await enc.flush(); if (error) throw error; enc.close();
    return { kind: 'audio', samples, description, sampleRate, channels, bitrate, timescale: sampleRate, delta: 1024, skip: 2112 };
  }

  window.exportVideo = async function ({ fmt, fps, mbps, from, to, project, lines, media, buffer, res = 1, onProgress, signal }) {
    const W = Render.FORMATS[fmt].W * res, H = Render.FORMATS[fmt].H * res;
    const check = () => { if (signal.aborted) throw new DOMException('İptal edildi', 'AbortError'); };
    if (!window.VideoEncoder) throw new Error('Bu tarayıcı video kodlayamıyor. Tarayıcını güncelle.');
    const config = { codec: res > 1 ? (fps > 30 ? 'avc1.640034' : 'avc1.640033') : (fps > 30 ? 'avc1.64002a' : 'avc1.640028'), width: W, height: H, bitrate: mbps * 1e6, framerate: fps, avc: { format: 'avc' }, latencyMode: 'quality' };
    const level = config.codec.slice(-2); let fits = false; // bazı telefonlar yalnız Main veya Baseline kodlar
    for (const p of ['6400', '4d00', '4200']) { config.codec = 'avc1.' + p + level; if ((await VideoEncoder.isConfigSupported(config)).supported) { fits = true; break; } }
    if (!fits) throw new Error('Bu cihaz bu çözünürlük ve kare hızında video kodlayamıyor. 1080p veya 30 kare dene.');

    const audio = await encodeAudio(buffer, from, to, check);
    const samples = []; let dc, error, lastTs = -1;
    const enc = new VideoEncoder({
      output: (c, m) => {
        if (m?.decoderConfig?.description) dc = { description: buf(m.decoderConfig.description), colorSpace: m.decoderConfig.colorSpace };
        if (c.timestamp <= lastTs) error = new Error('Kodlayıcı kareleri beklenmeyen sırada verdi.');
        lastTs = c.timestamp;
        samples.push({ data: bytes(c), key: c.type === 'key' });
      },
      error: e => error = e,
    });
    try {
      enc.configure(config);
      const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d', { alpha: false });
      const total = Math.max(1, Math.round((to - from) * fps));
      for (let i = 0; i < total; i++) {
        check(); if (error) throw error;
        await media.prepare?.(from + i / fps);
        Render.drawFrame(ctx, fmt, from + i / fps, project, lines, media, res);
        const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
        enc.encode(frame, { keyFrame: i % (fps * 2) === 0 }); frame.close();
        await drained(enc, 6);
        if (i % 10 === 0) { onProgress(i / total); await yieldTask(); }
      }
      await enc.flush(); if (error) throw error;
      onProgress(1);
      const video = { kind: 'video', samples, width: W, height: H, ...dc, timescale: fps * 1000, delta: 1000 };
      return buildMp4([video, audio], total / fps);
    } finally { if (enc.state !== 'closed') enc.close(); }
  };
})();
