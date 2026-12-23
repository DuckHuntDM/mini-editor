// Transições no estilo Mister Horse, recriadas em WebGL: borda espelhada + motion blur + separação de cor.
// Cada transição é função de p: -1 (começo) → 0 (corte) → 1 (fim).
const VS = `#version 300 es
in vec2 a; out vec2 v; void main(){ v=a*.5+.5; gl_Position=vec4(a,0,1); }`;
const FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D T; uniform float asp, croma, luz, escuro, glitch, seed, lente, borra, onda, vaza, fase; uniform vec4 A, B;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+seed*7.13)*43758.5453); }
vec2 esp(vec2 u){ u=mod(u,2.); return mix(u,2.-u,step(1.,u)); }
vec2 mov(vec2 u, vec4 m){ vec2 c=(u-.5)*vec2(asp,1.); float s=sin(m.w),k=cos(m.w); c=mat2(k,s,-s,k)*c; c/=m.z; return c/vec2(asp,1.)+.5-m.xy; }
vec4 pega(vec2 u){ return texture(T,esp(u)); }
void main(){
  vec2 u=v;
  if(lente!=0.){ vec2 c=(u-.5)*vec2(asp,1.); float r=dot(c,c); u=.5+(u-.5)*(1.+lente*(r*2.2-.35)); }
  if(onda!=0.){ u.x+=sin(u.y*14.+fase*9.)*.05*onda; u.y+=cos(u.x*11.+fase*7.)*.035*onda; }
  if(glitch>0.){ float l=floor(u.y*22.),b=floor(u.y*7.); float q=step(1.-.55*glitch,h(vec2(l,1.))); u.x+=(h(vec2(l,2.))-.5)*.35*glitch*q+(h(vec2(b,3.))-.5)*.12*glitch; }
  const int N=28; vec4 s=vec4(0.); float j=h(gl_FragCoord.xy)-.5;
  for(int i=0;i<N;i++){
    float k=(float(i)+.5+j)/float(N); vec2 q=mov(u,mix(A,B,k));
    if(borra>0.){ float g=6.2831*fract(float(i)*.618034+h(gl_FragCoord.yx)); q+=vec2(cos(g)/asp,sin(g))*borra*sqrt(k); }
    if(croma!=0.){ vec2 d=vec2(croma,0.)+(q-.5)*croma*1.2; vec4 c=pega(q); s+=vec4(pega(q+d).r,c.g,pega(q-d).b,c.a); } else s+=pega(q);
  }
  s/=float(N);
  if(vaza>0.){ float x=v.x-.5-fase*.9; vec3 c=mix(vec3(1.,.35,.05),vec3(1.,.85,.5),exp(-x*x*9.)); s.rgb=1.-(1.-s.rgb)*(1.-c*vaza*exp(-x*x*3.5)); }
  s.rgb=mix(s.rgb,vec3(1.),luz)*(1.-escuro); s.a=max(s.a,0.); o=s;
}`;

// m = [desloca x, desloca y, escala, rotação]
const ida = p => p < 0 ? Math.pow(1 + p, 3) : Math.pow(1 - p, 3), lado = p => p < 0 ? 1 : -1;
const mv = f => ({ m: f });
const desl = (x, y) => mv((p, k) => [x * lado(p) * ida(p) * k, y * lado(p) * ida(p) * k, 1, 0]);
export const TRANSICOES = {
  'zoom-in': { nome: 'Zoom in', ...mv((p, k) => [0, 0, p < 0 ? 1 + 1.6 * ida(p) * k : 1 / (1 + 1.6 * ida(p) * k), 0]) },
  'zoom-out': { nome: 'Zoom out', ...mv((p, k) => [0, 0, p < 0 ? 1 / (1 + 1.6 * ida(p) * k) : 1 + 1.6 * ida(p) * k, 0]) },
  'whip-esq': { nome: 'Whip esquerda', ...desl(-1, 0) },
  'whip-dir': { nome: 'Whip direita', ...desl(1, 0) },
  'whip-cima': { nome: 'Whip cima', ...desl(0, 1) },
  'whip-baixo': { nome: 'Whip baixo', ...desl(0, -1) },
  'diagonal': { nome: 'Diagonal', ...desl(-.8, .8) },
  'giro': { nome: 'Giro', ...mv((p, k) => [0, 0, 1 + .35 * ida(p) * k, 1.6 * lado(p) * ida(p) * k]) },
  'giro-zoom': { nome: 'Giro + zoom', ...mv((p, k) => [0, 0, p < 0 ? 1 + 1.5 * ida(p) * k : 1 / (1 + 1.1 * ida(p) * k), 1.1 * lado(p) * ida(p) * k]) },
  'elastico': { nome: 'Elástico', ...mv((p, k) => p < 0 ? [0, 0, 1 - .12 * ida(p) * k, 0] : [0, 0, 1 + .28 * k * Math.exp(-4.5 * p) * Math.cos(11 * p) * (1 - p), 0]) },
  'tremor': { nome: 'Tremor', ...mv((p, k) => { const a = ida(p) * k; return [Math.sin(p * 41) * .05 * a, Math.cos(p * 53) * .04 * a, 1 + .12 * a, Math.sin(p * 37) * .05 * a]; }), u: (p, k) => ({ croma: .012 * ida(p) * k }) },
  'glitch': { nome: 'Glitch', u: (p, k) => ({ glitch: Math.pow(1 - Math.abs(p), .7) * Math.min(1, k), croma: .02 * (1 - Math.abs(p)) * k }) },
  'rgb': { nome: 'RGB split', ...mv((p, k) => [0, 0, 1 + .18 * ida(p) * k, 0]), u: (p, k) => ({ croma: .07 * ida(p) * k }) },
  'flash': { nome: 'Flash', ...mv((p, k) => [0, 0, 1 + .08 * ida(p) * k, 0]), u: (p, k) => ({ luz: Math.min(1, (p < 0 ? ida(p) : Math.pow(1 - p, 2)) * k) }) },
  'light-leak': { nome: 'Light leak', u: (p, k) => ({ vaza: Math.min(1.2, Math.pow(1 - Math.abs(p), .8) * 1.1 * k) }) },
  'desfoque': { nome: 'Desfoque', ...mv((p, k) => [0, 0, 1 + .1 * ida(p) * k, 0]), u: (p, k) => ({ borra: .07 * ida(p) * k }) },
  'lente': { nome: 'Lente', ...mv((p, k) => [0, 0, 1 + .5 * ida(p) * k, 0]), u: (p, k) => ({ lente: -1.3 * lado(p) * ida(p) * k, croma: .015 * ida(p) * k }) },
  'onda': { nome: 'Onda', ...mv((p, k) => [0, 0, 1 + .2 * ida(p) * k, 0]), u: (p, k) => ({ onda: ida(p) * 1.6 * k }) },
  'preto': { nome: 'Mergulho no preto', u: (p, k) => ({ escuro: Math.min(1, (1 - Math.abs(p)) * 1.15 * k) }) },
};

export class Fx {
  constructor() {
    this.c = new OffscreenCanvas(16, 16); const g = this.g = this.c.getContext('webgl2', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!g) throw new Error('WebGL2 indisponível');
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const p = this.p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    const a = g.getAttribLocation(p, 'a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
    g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [k, x] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, x);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); this.u = {};
  }
  loc(n) { return this.u[n] ??= this.g.getUniformLocation(this.p, n); }
  // src: canvas do tamanho exato da área; devolve canvas com o efeito aplicado
  aplica(src, tr, t) {
    const g = this.g, D = TRANSICOES[tr.tipo] || TRANSICOES['zoom-in'], h = tr.d / 2, k = tr.forca ?? 1, p = Math.max(-1, Math.min(1, (t - tr.t) / h)), w = src.width, al = src.height;
    if (this.c.width !== w || this.c.height !== al) { this.c.width = w; this.c.height = al; } g.viewport(0, 0, w, al);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
    const m = D.m || (() => [0, 0, 1, 0]), ob = .5 / 30 / h, lim = x => p < 0 ? Math.max(-1, Math.min(-1e-4, x)) : Math.min(1, Math.max(0, x));   // obturador de 180°, sem atravessar o corte
    g.uniform4fv(this.loc('A'), m(lim(p - ob), k)); g.uniform4fv(this.loc('B'), m(lim(p + ob), k));
    const u = { croma: 0, luz: 0, escuro: 0, glitch: 0, lente: 0, borra: 0, onda: 0, vaza: 0, ...(D.u?.(p, k) || {}), asp: w / al, seed: Math.floor((t * 30) / 2) % 97, fase: p };
    for (const n in u) g.uniform1f(this.loc(n), u[n]);
    g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.drawArrays(g.TRIANGLES, 0, 3); return this.c;
  }
}
