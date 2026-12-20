// Canvas filtreleri. Safari ve iPhone'da ctx.filter yoktur: renkler WebGL ile, bulanıklık küçültüp büyüterek yapılır.
(function () {
  const native = 'filter' in CanvasRenderingContext2D.prototype;
  const lum = [0.2126, 0.7152, 0.0722];
  // Her filtre 3x4 renk matrisi: satır başına r,g,b,sabit
  const sat = s => [0, 1, 2].map(r => [...lum.map((l, c) => l * (1 - s) + (r === c ? s : 0)), 0]);
  const SEPIA = [[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]];
  const MAKE = {
    brightness: v => [[v, 0, 0, 0], [0, v, 0, 0], [0, 0, v, 0]],
    contrast: v => { const o = 0.5 - v / 2; return [[v, 0, 0, o], [0, v, 0, o], [0, 0, v, o]]; },
    saturate: sat, grayscale: v => sat(1 - Math.min(1, v)),
    sepia: v => SEPIA.map((r, i) => [...r.map((x, c) => x * v + (i === c ? 1 - v : 0)), 0]),
    'hue-rotate': v => { const c = Math.cos(v), s = Math.sin(v); return [
      [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0],
      [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0],
      [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0]]; },
  };
  const parse = str => [...str.matchAll(/([a-z-]+)\(([-\d.]+)(%|deg)?\)/g)].map(([, n, v, u]) => MAKE[n]?.(u === '%' ? v / 100 : u === 'deg' ? v * Math.PI / 180 : +v)).filter(Boolean).slice(0, 8);

  let gl, prog, tex, cv;
  function setup() {
    cv = document.createElement('canvas'); gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true }); if (!gl) return;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(prog, x); };
    prog = gl.createProgram();
    sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 u;void main(){u=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}');
    sh(gl.FRAGMENT_SHADER, 'precision highp float;varying vec2 u;uniform sampler2D s;uniform vec4 m[24];uniform int n;void main(){vec4 c=texture2D(s,u);for(int i=0;i<8;i++){if(i>=n)break;vec4 q=vec4(c.rgb,1.);c.rgb=clamp(vec3(dot(m[i*3],q),dot(m[i*3+1],q),dot(m[i*3+2],q)),0.,1.);}gl_FragColor=c;}');
    gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog); gl.useProgram(prog); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  function color(src, sw, sh, k, str) { // k: ekranda kullanılacak küçültme
    if (!cv) setup(); if (!gl || gl.isContextLost()) { cv = null; return src; }
    const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k)), ms = parse(str);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const m = new Float32Array(96); ms.forEach((x, i) => m.set(x.flat(), i * 12));
    gl.uniform4fv(gl.getUniformLocation(prog, 'm'), m); gl.uniform1i(gl.getUniformLocation(prog, 'n'), ms.length);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return cv;
  }

  const small = [];
  const pad = (i, w, h) => { const c = small[i] ??= document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d'); x.globalCompositeOperation = 'copy'; x.imageSmoothingQuality = 'high'; return x; };
  function soft(src, sw, sh, r) { // yarı yarıya küçült, küçükken yumuşat, yarı yarıya büyüt
    let w = Math.round(sw), h = Math.round(sh), n = 0, x = pad(0, w, h); x.drawImage(src, 0, 0, w, h); const size = [[w, h]];
    while (r > 2.5 && Math.min(w, h) > 8) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); r /= 2; const y = pad(++n, w, h); y.drawImage(x.canvas, 0, 0, w, h); x = y; size.push([w, h]); }
    const t = pad(30, w, h); // 3 geçişli kutu: yaklaşık Gauss
    const e = Math.max(0.35, r * 0.82);
    for (let p = 0; p < 3; p++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
      t.globalCompositeOperation = 'copy'; t.globalAlpha = 1; t.drawImage(x.canvas, 0, 0); x.globalCompositeOperation = 'copy'; x.globalAlpha = 1; x.drawImage(t.canvas, 0, 0); x.globalCompositeOperation = 'source-over';
      [-e, e].forEach((o, i) => { x.globalAlpha = i ? 1 / 3 : 1 / 2; x.drawImage(t.canvas, o * dx, o * dy); }); x.globalAlpha = 1;
    }
    while (n > 0) { const y = pad(--n, ...size[n]); y.drawImage(x.canvas, 0, 0, ...size[n]); x = y; }
    return x.canvas;
  }
  function blur(ctx, src, r, x, y, w, h, scale = 1) { // r: tuval pikseli
    if (r < 0.3) ctx.drawImage(src, x, y, w, h);
    else if (Filters.native) { ctx.filter = `blur(${r}px)`; ctx.drawImage(src, x, y, w, h); ctx.filter = 'none'; }
    else ctx.drawImage(soft(src, w * scale, h * scale, r), x, y, w, h);
  }
  window.Filters = { native, color, blur };
})();
