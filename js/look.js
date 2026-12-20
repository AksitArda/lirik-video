// Tam kare görüntü geçişi (WebGL): renk düzenleme ve bozma efektleri. Önizleme ile dışa aktarma aynı kodu kullanır.
(function () {
  const FRAG = `precision highp float;
varying vec2 u; uniform sampler2D s; uniform vec2 asp, res; uniform float t;
uniform float exposure, contrast, sat, temp, tint, shadow, high, fade, vig, grain, sharp, scan, tone; uniform vec3 toneA, toneB;
uniform float glitch, vhs, rush, echo, mirror, tile, whip, leak, thermal, pixel, film, duo, spin; uniform vec3 duoA, duoB;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec2 mir(vec2 p){ return 1.-abs(mod(p,2.)-1.); }
vec3 at(vec2 p){ return texture2D(s,mir(p)).rgb; }
vec3 pick(vec2 p,float d){ return d<.0001?at(p):vec3(at(p+vec2(d,0.)).r,at(p).g,at(p-vec2(d,0.)).b); }
void main(){
  vec2 p=u; float f12=floor(t*12.), f24=floor(t*24.);
  if(tile>.02){ if(asp.x<asp.y) p.y=(1.+fract(p.y*3.))/3.; else p.x=(1.+fract(p.x*3.))/3.; }
  if(mirror>.02) p.x=.5-abs(p.x-.5);
  if(spin>.001){ float a=spin*spin*1.2; vec2 q=(p-.5)*asp; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q/(1.+spin*.5); p=q/asp+.5; }
  if(whip>.001) p.x+=whip*whip*1.6;
  if(rush>.001) p=.5+(p-.5)*(1.-.14*rush);
  if(pixel>.02){ float k=floor(mix(220.,26.,pixel)); vec2 g=asp/min(asp.x,asp.y)*k; p=(floor(p*g)+.5)/g; }
  float split=0.;
  if(glitch>.001){ float r=floor(p.y*mix(9.,34.,h1(vec2(f12,3.)))); float on=step(.55,h1(vec2(r,f12))); p.x+=(h1(vec2(r+7.,f12))-.5)*on*.3*glitch; split+=(.006+.016*h1(vec2(f12,8.)))*glitch; }
  if(vhs>.001){ float b=fract(p.y+t*.13); p.x+=(sin(p.y*38.+t*8.)*.0016+smoothstep(.93,1.,b)*(h1(vec2(floor(p.y*240.),f24))-.5)*.07)*vhs; split+=.0045*vhs; }
  vec3 c;
  if(whip>.02||rush>.02){ c=vec3(0.); for(int i=0;i<14;i++){ float k=float(i)/13.-.5; vec2 q=p+vec2(whip*.22*k,0.); q=.5+(q-.5)*(1.+rush*.24*k); c+=pick(q,split); } c/=14.; }
  else c=pick(p,split);
  if(echo>.01) for(int i=1;i<4;i++){ float k=float(i); c=max(c,at(.5+(p-.5)/(1.+.13*k*echo))*(1.-.2*k)*min(1.,echo*1.4)); }
  if(sharp>.001){ vec2 d=1.2/(asp*1080.); c+=(c-(at(p+vec2(d.x,0.))+at(p-vec2(d.x,0.))+at(p+vec2(0.,d.y))+at(p-vec2(0.,d.y)))*.25)*sharp*2.2; c=clamp(c,0.,1.); }
  // renk düzenleme
  c*=exp2(exposure*1.5);
  c*=vec3(1.+temp*.22,1.,1.-temp*.22); c*=vec3(1.+tint*.1,1.-tint*.14,1.+tint*.1);
  float l=lum(c); c+=shadow*.3*(1.-smoothstep(0.,.55,l))*(shadow>0.?.35+l*1.6:l*2.5)+high*.35*smoothstep(.45,1.,l);
  c=(c-.5)*(contrast>0.?1.+contrast*1.1:1.+contrast*.7)+.5;
  l=lum(c); c=mix(vec3(l),c,1.+sat*(sat>0.?1.2:1.)); c=clamp(c,0.,1.);
  if(tone>.001){ l=lum(c); c+=((toneA-lum(toneA))*(1.-smoothstep(0.,.7,l))*.55+(toneB-lum(toneB))*smoothstep(.3,1.,l)*.45)*tone; }
  c=mix(c,c*.8+.13,fade);
  // zamanlı renk efektleri
  l=lum(clamp(c,0.,1.));
  if(thermal>.001){ vec3 h=l<.25?mix(vec3(.02,0.,.2),vec3(.45,0.,.62),l*4.):l<.5?mix(vec3(.45,0.,.62),vec3(.95,.2,.2),l*4.-1.):l<.75?mix(vec3(.95,.2,.2),vec3(1.,.75,.1),l*4.-2.):mix(vec3(1.,.75,.1),vec3(1.,1.,.88),l*4.-3.); c=mix(c,h,min(1.,thermal*1.4)); }
  if(duo>.001) c=mix(c,mix(duoA,duoB,smoothstep(.06,.85,l)),min(1.,duo*1.4));
  if(film>.001){ vec3 o=vec3(l*1.08+.04,l*.95+.02,l*.74); o*=.88+.2*h1(vec2(f12,1.)); float x=h1(vec2(f12,5.)); o+=step(abs(u.x-x),.0012)*.35*step(.4,h1(vec2(f12,6.))); vec2 g=floor(u*asp*26.); o-=step(.9965,h1(g+f12*3.))*smoothstep(.5,.2,length(fract(u*asp*26.)-.5))*.6; c=mix(c,o,min(1.,film*1.3)); }
  if(vhs>.001){ c=mix(c,c*.86+vec3(.05,.04,.07),vhs); c+=(h1(floor(u*asp*300.)+f24*17.)-.5)*.16*vhs; }
  if(leak>.001){ float a=smoothstep(.75,0.,distance(u*asp,vec2(asp.x*(.05+.25*sin(t*1.7)),asp.y*(.2+.2*cos(t*1.3))))/max(asp.x,asp.y)), b=smoothstep(.6,0.,distance(u*asp,vec2(asp.x*(.95+.1*cos(t*2.1)),asp.y*(.75+.2*sin(t*1.1))))/max(asp.x,asp.y)); c=1.-(1.-clamp(c,0.,1.))*(1.-vec3(1.,.42,.1)*a*leak)*(1.-vec3(1.,.15,.35)*b*leak*.8); }
  float sl=max(scan,vhs*.6); if(sl>.001){ float n=asp.y*270.; c*=1.-sl*.45*(.5+.5*cos(u.y*n*6.2832))*smoothstep(1.6,3.,res.y/n); }
  float g=grain+film*.4; if(g>.001) c+=(h1(floor(u*asp*620.)+f24*13.)-.5)*.3*g*(1.-.5*l);
  if(vig>0.) c*=1.-vig*smoothstep(.28,.86,length((u-.5)*vec2(1.12,1.12))); else if(vig<0.) c=mix(c,vec3(1.),-vig*.8*smoothstep(.28,.86,length((u-.5)*1.12)));
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`;
  const GRADE = { gExp: 'exposure', gCon: 'contrast', gSat: 'sat', gTemp: 'temp', gTint: 'tint', gShadow: 'shadow', gHigh: 'high', gFade: 'fade', gVig: 'vig', gGrain: 'grain', gSharp: 'sharp', gScan: 'scan', gTone: 'tone' };
  const WARP = ['glitch', 'vhs', 'rush', 'echo', 'mirror', 'tile', 'whip', 'leak', 'thermal', 'pixel', 'film', 'duo', 'spin'];
  const ALL = [...Object.values(GRADE), ...WARP];
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);

  let cv, gl, loc, dead = false;
  function setup() {
    cv = document.createElement('canvas'); cv.width = cv.height = 16; gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false }); if (!gl) { dead = true; return; }
    const pr = gl.createProgram(), sh = (k, src) => { const x = gl.createShader(k); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(x)); gl.attachShader(pr, x); };
    sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 u;void main(){u=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}'); sh(gl.FRAGMENT_SHADER, FRAG);
    gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); gl.useProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) { dead = true; return; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    loc = {}; for (const k of [...ALL, 'asp', 'res', 't', 'toneA', 'toneB', 'duoA', 'duoB']) loc[k] = gl.getUniformLocation(pr, k);
  }
  function pass(ctx, t, val, cols) {
    if (dead) return; if (gl?.isContextLost()) gl = null; if (!gl) setup(); if (dead || !gl) return;
    const { width: w, height: h } = ctx.canvas, m = Math.min(w, h);
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); } // yalnız büyür: iki biçim arasında boyut değişmesin
    gl.viewport(0, 0, w, h); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
    for (const k of ALL) gl.uniform1f(loc[k], val[k] || 0);
    gl.uniform2f(loc.asp, w / m, h / m); gl.uniform2f(loc.res, w, h); gl.uniform1f(loc.t, Math.max(0, t) % 600);
    for (const k in cols) gl.uniform3fv(loc[k], rgb(cols[k]));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    ctx.drawImage(cv, 0, cv.height - h, w, h, 0, 0, w, h); ctx.restore();
  }

  const tiny = [0, 1].map(() => document.createElement('canvas'));
  function bloom(ctx, k) { // parlak yerlerden yumuşak ışık taşması; boyuttan bağımsız
    const { width: w, height: h } = ctx.canvas, m = Math.min(w, h), [a, b] = tiny;
    const put = (c, n, src) => { c.width = Math.round(w / m * n); c.height = Math.round(h / m * n); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return x; };
    put(a, 135, ctx.canvas); const x = put(b, 40, a); x.globalCompositeOperation = 'multiply'; x.drawImage(a, 0, 0, b.width, b.height);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = Math.min(1, k); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(b, 0, 0, w, h); ctx.restore();
  }
  function grade(ctx, t, P) {
    if (P.gGlow > 0) bloom(ctx, P.gGlow / 100);
    const val = {}; let any = false; for (const k in GRADE) { const v = (P[k] || 0) / 100; val[GRADE[k]] = v; any ||= v !== 0; }
    if (any) pass(ctx, t, val, { toneA: P.gC1, toneB: P.gC2 });
  }
  function warp(ctx, t, fx, P) { if (WARP.some(k => fx[k] > 0.001)) pass(ctx, t, fx, { duoA: P.c1, duoB: P.hi }); }
  window.Look = { GRADE, grade, warp };
})();
