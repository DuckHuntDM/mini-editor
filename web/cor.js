// Correção de cor em WebGL, igual na prévia e na exportação. Vale para o vídeo (P.cor) e para cada insert (item.cor).
const C = v => Math.round(v * 100) + '', EV = v => (v > 0 ? '+' : '') + (+v).toFixed(2).replace('.', ',');
// [chave, nome, mínimo, máximo, passo, padrão, formato]
export const AJUSTES = [
  ['Luz', [['exp', 'Exposição', -2, 2, .02, 0, EV], ['con', 'Contraste', -1, 1, .01, 0, C], ['rea', 'Realces', -1, 1, .01, 0, C], ['som', 'Sombras', -1, 1, .01, 0, C], ['bra', 'Brancos', -1, 1, .01, 0, C], ['pre', 'Pretos', -1, 1, .01, 0, C]]],
  ['Cor', [['tem', 'Temperatura', -1, 1, .01, 0, C], ['mat', 'Matiz', -1, 1, .01, 0, C], ['sat', 'Saturação', -1, 1, .01, 0, C], ['vib', 'Vibração', -1, 1, .01, 0, C]]],
  ['Acabamento', [['nit', 'Nitidez', 0, 1, .01, 0, C], ['des', 'Desbotado', 0, 1, .01, 0, C]]],
];
export const TONS = [['S', 'Sombras'], ['M', 'Meios-tons'], ['R', 'Realces']];
export const PRESETS = {
  'Natural': { con: .1, som: .08, rea: -.1, vib: .12 },
  'Pele quente': { tem: .16, exp: .06, som: .14, rea: -.14, vib: .14 },
  'Clínica clara': { exp: .16, som: .2, rea: -.2, bra: .08, tem: -.06, sat: -.04, con: .06 },
  'Contraste forte': { con: .34, pre: -.2, rea: -.06, vib: .16, nit: .2 },
  'Luz suave': { con: -.16, som: .24, rea: -.24, tem: .06, des: .16 },
  'Cinema': { con: .2, pre: -.08, sat: -.06, cS: '#1f6f8f', fS: .3, cR: '#ffb066', fR: .24 },
  'Dourado': { tem: .28, con: .1, rea: -.1, vib: .12, cR: '#ffc46b', fR: .2 },
  'Frio limpo': { tem: -.2, con: .1, bra: .1, sat: -.06 },
  'Preto e branco': { sat: -1, con: .2, som: .06 },
};
const PAD = Object.fromEntries(AJUSTES.flatMap(([, L]) => L.map(a => [a[0], a[5]])));
export const neutra = c => !c || c.off || c.mix === 0 || !(Object.keys(PAD).some(k => (c[k] ?? 0) !== 0) || TONS.some(([k]) => c['f' + k] > 0) || (c.lut && (c.lutF ?? 1) > 0));

// LUTs .cube já carregadas: nome → { n, d }
export const LUTS = new Map();
export function leCube(t) {
  let n = 0; const a = [0, 0, 0], b = [1, 1, 1], d = []; for (let l of t.split(/\r?\n/)) {
    l = l.trim(); if (!l || l[0] === '#') continue; const p = l.split(/\s+/); if (p[0] === 'LUT_3D_SIZE') { n = +p[1]; continue; } if (p[0] === 'LUT_1D_SIZE') throw new Error('Esta LUT é 1D. Use uma LUT 3D (.cube).'); if (p[0] === 'DOMAIN_MIN') { a.splice(0, 3, ...p.slice(1, 4).map(Number)); continue; } if (p[0] === 'DOMAIN_MAX') { b.splice(0, 3, ...p.slice(1, 4).map(Number)); continue; }
    if (/^[-+.\d]/.test(l)) for (let i = 0; i < 3; i++) d.push(+p[i]);
  }
  if (!(n >= 2 && n <= 65) || d.length !== n * n * n * 3 || d.some(x => !Number.isFinite(x))) throw new Error('Este arquivo .cube não é válido.'); if (a.some(x => x !== 0) || b.some(x => x !== 1)) throw new Error('Esta LUT usa um intervalo de cor diferente de 0 a 1.');
  const q = new Uint8Array(n * n * n * 4); for (let i = 0; i < n * n * n; i++) { for (let j = 0; j < 3; j++) q[i * 4 + j] = Math.round(Math.min(1, Math.max(0, d[i * 3 + j])) * 255); q[i * 4 + 3] = 255; } return { n, d: q };
}

const VS = `#version 300 es
in vec2 a; out vec2 v; void main(){ v=a*.5+.5; gl_Position=vec4(a,0,1); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler3D; in vec2 v; out vec4 o;
uniform sampler2D T; uniform sampler3D U; uniform vec2 px; uniform float ex,con,rea,som,bra,pre,tem,mat,sat,vib,nit,des,mis,lf,ln; uniform vec3 cS,cM,cR;
const vec3 K=vec3(.2126,.7152,.0722);
vec3 pega(vec2 u){ vec4 c=texture(T,u); return c.a>0.?c.rgb/c.a:vec3(0.); }
void main(){
  vec4 b=texture(T,v); if(b.a<=0.){ o=vec4(0.); return; } vec3 z=b.rgb/b.a, c=z;
  if(nit>0.){ vec3 s=(pega(v+vec2(px.x,0.))+pega(v-vec2(px.x,0.))+pega(v+vec2(0.,px.y))+pega(v-vec2(0.,px.y)))*.15+(pega(v+px)+pega(v-px)+pega(v+vec2(px.x,-px.y))+pega(v-vec2(px.x,-px.y)))*.1; float d=dot(z-s,K); c+=sign(d)*max(abs(d)-.006,0.)*nit*1.8; }
  vec3 l=pow(max(c,0.),vec3(2.2)), g=vec3(exp(tem*.3+mat*.08),exp(-mat*.2),exp(-tem*.3+mat*.08)); g/=dot(g,K); l*=g*exp2(ex);
  l=mix(l,1.-exp(-(l-.7)/.3)*.3,step(.7,l)*step(1e-4,abs(ex)+abs(tem)+abs(mat)));                 // o claro satura devagar, sem estourar de uma vez
  c=clamp(pow(l,vec3(1./2.2)),0.,1.);
  c=con>=0.?mix(c,c*c*(3.-2.*c),con*.8):mix(c,.5+(c-.5)*.5,-con*.8);
  float L=dot(c,K), i=1.-L, N=L+som*(som>0.?1.4:.9)*L*i*i*i+rea*(rea>0.?.9:1.4)*L*L*L*i+pre*.1*pow(i,6.)+bra*.16*pow(L,6.);
  c=clamp(mix(c+(N-L),c*(N/max(L,.02)),.6*smoothstep(0.,.08,L)),0.,1.);
  if(lf>0.) c=mix(c,texture(U,c*(ln-1.)/ln+.5/ln).rgb,lf);
  L=dot(c,K); c+=cS*pow(1.-L,2.)*smoothstep(0.,.12,L)+cM*4.*L*(1.-L)*.6+cR*L*L*(1.-smoothstep(.92,1.,L)*.6);
  L=dot(c,K); float q=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)); c=mix(vec3(L),c,1.+sat+vib*(1.-smoothstep(0.,.7,q))*(vib>0.?1.:.8));
  c=c*(1.-.16*des)+.09*des; c=clamp(mix(z,c,mis),0.,1.); o=vec4(c*b.a,b.a);
}`;
const hex = c => [1, 3, 5].map(i => parseInt((c || '#808080').slice(i, i + 2), 16) / 255);

export class Cor {
  constructor() {
    this.c = new OffscreenCanvas(16, 16); const g = this.g = this.c.getContext('webgl2', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true }); if (!g) throw new Error('WebGL2 indisponível');
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const p = this.p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); const a = g.getAttribLocation(p, 'a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
    const lin = t => { for (const [k, x] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], ...(t === g.TEXTURE_3D ? [[g.TEXTURE_WRAP_R, g.CLAMP_TO_EDGE]] : [])]) g.texParameteri(t, k, x); };
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_3D, g.createTexture()); lin(g.TEXTURE_3D); g.texImage3D(g.TEXTURE_3D, 0, g.RGBA8, 1, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, g.createTexture()); lin(g.TEXTURE_2D);
    this.u = {}; g.uniform1i(this.loc('T'), 0); g.uniform1i(this.loc('U'), 1); this.max = g.getParameter(g.MAX_TEXTURE_SIZE); this.fotos = new Map();
  }
  loc(n) { return this.u[n] ??= this.g.getUniformLocation(this.p, n); }
  // f: vídeo, imagem, canvas ou VideoFrame de w x h. Devolve um canvas do mesmo tamanho, que vale até a próxima chamada
  aplica(f, c, w, h) {
    const g = this.g, k = Math.min(1, this.max / Math.max(w, h)); let s = f; if (k < 1) { w = Math.round(w * k); h = Math.round(h * k); s = new OffscreenCanvas(w, h); s.getContext('2d').drawImage(f, 0, 0, w, h); }
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; } g.viewport(0, 0, w, h);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, s);
    const lut = c.lut && LUTS.get(c.lut); if (lut && this.lut !== lut) { this.lut = lut; g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); g.activeTexture(g.TEXTURE1); g.texImage3D(g.TEXTURE_3D, 0, g.RGBA8, lut.n, lut.n, lut.n, 0, g.RGBA, g.UNSIGNED_BYTE, lut.d); g.activeTexture(g.TEXTURE0); }
    const N = { ex: c.exp || 0, mis: c.mix ?? 1, lf: lut ? c.lutF ?? 1 : 0, ln: lut?.n || 2 }; for (const n of ['con', 'rea', 'som', 'bra', 'pre', 'tem', 'mat', 'sat', 'vib', 'nit', 'des']) N[n] = c[n] || 0; for (const n in N) g.uniform1f(this.loc(n), N[n]);
    g.uniform2f(this.loc('px'), 1 / w, 1 / h); for (const [n] of TONS) { const q = hex(c['c' + n]), l = q[0] * .2126 + q[1] * .7152 + q[2] * .0722, e = (c['f' + n] || 0) * .4; g.uniform3f(this.loc('c' + n), ...q.map(x => (x - l) * e)); }
    g.drawArrays(g.TRIANGLES, 0, 3); return this.c;
  }
  // imagem parada: refaz só quando o ajuste muda
  foto(id, f, c, w, h, x = '') { const k = JSON.stringify(c) + x, v = this.fotos.get(id); if (v && v.f === f && v.k === k && v.l === LUTS.get(c.lut)) return v.c; const r = this.aplica(f, c, w, h), o = new OffscreenCanvas(r.width, r.height); o.getContext('2d').drawImage(r, 0, 0); this.fotos.set(id, { f, k, l: LUTS.get(c.lut), c: o }); return o; }
}
