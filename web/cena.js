// Desenha UM quadro do projeto. Usado igual pela prévia e pela exportação.
import { Fx } from './fx.js'; import { Cor, neutra } from './cor.js'; import { matriz, ponto } from './estab.js';
import { grafico, graficoEm, fonte, meio } from './graficos.js'; import { monta } from './pecas.js'; import { naFonte, vazioEm, enquadreEm } from './partes.js';

export const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
export const CURVAS = { linear: k => k, suave: k => k * k * (3 - 2 * k), sai: k => 1 - Math.pow(1 - k, 3), entra: k => k * k * k, volta: k => { const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); } };
const noAr = (o, t) => t >= o.s - 1e-4 && t < o.e - 1e-4;
export const dims = f => [f.displayWidth || f.videoWidth || f.naturalWidth || f.width, f.displayHeight || f.videoHeight || f.naturalHeight || f.height];

export const gancho = (P, t) => P.itens.find(i => i.gancho && !i.oculto && noAr(i, t));
const natural = (i, src, t) => i.tipo === 'grafico' ? graficoEm(i, t) : i.pecas ? monta(i, src?.(i)) : src?.(i);
// caixa do item; inserts "colados" acompanham a headline do gancho, como nas skills
export function caixa(P, i, src) {
  let { x = 0, y = 0, w = P.w, h } = i;
  if (i.tipo === 'grafico') { const c = grafico(i.g, i.dados); h = w * c.height / c.width; }
  if (i.cola) { const g = P.itens.find(o => o.gancho); if (g) { const b = caixa(P, g); if (i.cola === 'baixo') { y = Math.round(b.y + b.h); h = P.h - y; } else { y = 0; h = Math.round(b.y + b.h / 2); } } }
  return { x, y, w, h: h ?? w };
}
export const layoutAtivo = (P, t) => P.itens.find(i => i.lay && !i.oculto && noAr(i, t));

// estabilização do vídeo no instante t: matriz que leva o quadro original ao quadro firme (ou null)
const pesoE = (b, t) => { const e = b.suaviza ?? 0; return e > 0 ? CURVAS.suave(lim(Math.min(b.s < .02 ? 1 : (t - b.s) / e, b.inteiro ? 1 : (b.e - t) / e), 0, 1)) : 1; };
export function firme(P, trk, t) { if (!trk?.est) return null; const b = P.camera.find(b => b.estab && !b.oculto && noAr(b, t)); return b ? matriz(P, trk.est, b, naFonte(P, t) * P.fps, pesoE(b, t)) : null; }
// caminho do rosto já na imagem firme, para a câmera não seguir o tremor que foi tirado
const firmes = new WeakMap(); function naFirme(P, trk, t, S) { const b = trk.est && S.p && P.camera.find(b => b.estab && !b.oculto && noAr(b, t)); if (!b) return S; const w = pesoE(b, t); if (w < 1) return { ...S, p: S.p, m: null, est: b, w }; const k = [b.suav, b.corte, b.modo, b.giro].join(), v = firmes.get(S); if (v?.k === k && v.e === trk.est) return v.r; const e = P.w / (P.w < P.h ? 1080 : 1920), r = { ...S, p: S.p.map((p, i) => { const q = ponto(matriz(P, trk.est, b, S.q + Math.min(S.n - 1, i * S.passo)), [p[0] * e, p[1] * e]); return [q[0] / e, q[1] / e]; }) }; firmes.set(S, { k, e: trk.est, r }); return r; }
// trk = { est: movimento da câmera medido pelo editor, usado só pelo "Estabilizar"; base: caminho do rosto feito pela skill (um ponto por quadro) ou null, ros: caminho achado pelo editor, usado só pelo "Seguir o rosto" }
function rosto(P, trk, t) { const b = trk?.base, p = b && b[lim(Math.round(naFonte(P, t) * P.fps), 0, b.length - 1)]; return p && ponto(firme(P, trk, t), p) || [P.w / 2, P.auto.livre.ty ?? P.h * .32]; }
// posição suave do rosto: média em volta do instante (suav = segundos), sem misturar com o que está do outro lado de um corte
export function alisa(S, f, suav, lo, hi) {
  if (!S.p) return null; let a = S.q, b = S.q + S.n; for (const c of S.c) { const q = S.q + c; if (q <= f + .5) a = q; else { b = q; break; } } a = Math.max(a, lo); b = Math.min(b, hi);
  const g = Math.max(.5, suav * 30), p = S.passo, i0 = Math.max(0, Math.ceil((Math.max(a, f - 3 * g) - S.q) / p)), i1 = Math.min(S.p.length - 1, Math.floor((Math.min(b - 1, f + 3 * g) - S.q) / p)); let x = 0, y = 0, w = 0;
  for (let i = i0; i <= i1; i++) { const d = (S.q + i * p - f) / g, k = Math.exp(-.5 * d * d) + 1e-9; x += S.p[i][0] * k; y += S.p[i][1] * k; w += k; } return w ? [x / w, y / w] : S.p[lim(Math.round((f - S.q) / p), 0, S.p.length - 1)];
}
function segueEm(P, trk, t, suav) {
  if (!trk?.ros) return null; const f = naFonte(P, t) * P.fps, S = trk.ros.find(s => f >= s.q - .5 && f < s.q + s.n - .5); if (!S) return null; let lo = 0, hi = 1e9, s = 0; const L = P.base.partes || [];
  for (let i = 0; i < L.length; i++) { s += (L[i][1] - L[i][0]) / P.fps; if (t < s - 1e-4 || i === L.length - 1) { let a = i, b = i; while (a > 0 && !L[a - 1][2] && L[a - 1][1] === L[a][0]) a--; while (b < L.length - 1 && !L[b + 1][2] && L[b + 1][0] === L[b][1]) b++; lo = L[a][0]; hi = L[b][1]; break; } }
  const F = naFirme(P, trk, t, S), r = alisa(F, f, suav, lo, hi), k = P.w / (P.w < P.h ? 1080 : 1920); if (!r) return null; const p = [r[0] * k, r[1] * k]; return F.est ? ponto(matriz(P, trk.est, F.est, f, F.w), p) : p;
}
const ruido = (t, s) => Math.sin(t * 13.1 + s) * .5 + Math.sin(t * 23.7 + s * 2.3) * .3 + Math.sin(t * 41.3 + s * 5.1) * .2;
export function chaves(b, t) {                // valor interpolado dos keyframes no instante t (relativo ao bloco)
  const K = b.k, v = { z: 1, dx: 0, dy: 0, r: 0 }; if (!K?.length) return v; let i = K.findIndex(k => k.t > t);
  const a = K[i < 0 ? K.length - 1 : Math.max(0, i - 1)], c = i < 0 ? a : K[i], q = c === a || c.t === a.t ? 0 : lim((t - a.t) / (c.t - a.t), 0, 1), e = (CURVAS[c.c] || CURVAS.suave)(q);
  for (const n in v) v[n] = mix(a[n] ?? v[n], c[n] ?? v[n], e); return v;
}
// altura média do rosto no vídeo: diz onde ele fica na tela com insert, quando a skill não gravou o caminho
const medias = new WeakMap(); function meioRosto(P, ros) { if (!medias.has(ros)) { const y = ros.flatMap(s => s.p || []).map(p => p[1]).sort((a, b) => a - b); medias.set(ros, y.length ? y[y.length >> 1] : null); } const y = medias.get(ros); return y == null ? null : y * P.w / (P.w < P.h ? 1080 : 1920); }
export const altInsert = (P, trk, ty = P.auto.insert?.ty) => { const y = trk?.ros && meioRosto(P, trk.ros); return y == null || ty == null ? null : Math.round(ty + y - (P.auto.livre.ty ?? P.h * .32)); };
// sem insert: 40% da altura, ou o mais perto disso que deixe folga na imagem para acompanhar o rosto para cima e para baixo
export const altLivre = (P, trk, z) => { const y = trk?.ros && meioRosto(P, trk.ros), a = P.h * .4, g = Math.min(P.h * .035, (P.h - P.h / z) / 2); return Math.round(y == null || z <= 1 ? a : lim(a, (y - (P.h - P.h / z) + g) * z, (y - g) * z)); };
export function camera(P, trk, t) {
  const A = P.auto, h = gancho(P, t), ins = layoutAtivo(P, t), m = h && A.gancho ? A.gancho : ins && A.insert ? A.insert : A.livre;
  let par = 0; for (const [s, q] of A.trocas || []) { if (s <= t + 1e-4) par = q; else break; }
  let z = m === A.livre ? (par ? A.livre.zb : A.livre.za) : m.z, tx = P.w / 2, ty = m.ty; if (h && m.rel != null) { const b = caixa(P, h); ty = b.y + b.h + m.rel; }
  let [fx, fy] = rosto(P, trk, h && m.trava ? h.s : t); let dx = 0, dy = 0, r = 0;
  for (const b of P.camera) if (!b.oculto && !b.estab && noAr(b, t)) {
    const u = t - b.s, k = chaves(b, u);
    if (b.segue) {                              // segue o rosto: o peso entra e sai suave, para não dar tranco
      const e = b.suaviza ?? .4, w = e > 0 ? CURVAS.suave(lim(Math.min(b.s < .02 ? 1 : u / e, b.solta ? 1 : (b.e - t) / e), 0, 1)) : 1, p = segueEm(P, trk, t, b.suav ?? .2); z *= mix(1, k.z, w);
      if (p) { const f = w * (b.forca ?? 1); fx = mix(fx, p[0], f); tx = mix(tx, b.lado ?? P.w / 2, f); if (m === A.livre) { fy = mix(fy, p[1], f); ty = mix(ty, b.alt ?? altLivre(P, trk, z), f); } else if (!trk.base) { const a = b.altI ?? altInsert(P, trk, ty); if (a != null) { fy = mix(fy, p[1], f); ty = mix(ty, a, f); } } } dx += k.dx * w; dy += k.dy * w; r += k.r * w * Math.PI / 180; continue;
    }
    z *= k.z; dx += k.dx; dy += k.dy; r += k.r * Math.PI / 180;
    if (b.tremor) { const q = b.tremor * Math.min(1, u / .12, (b.e - t) / .12), v = (b.vel ?? 1) * t; dx += ruido(v, 1) * 26 * q; dy += ruido(v, 4) * 26 * q; r += ruido(v, 9) * .018 * q; z *= 1 + .035 * q; }
  }
  if (r) z *= Math.cos(r) + Math.abs(Math.sin(r)) * P.h / P.w;
  let x0 = lim(fx - tx / z, 0, Math.max(0, P.w - P.w / z)), y0 = fy - ty / z; if (!m.solto) y0 = lim(y0, 0, Math.max(0, P.h - P.h / z));
  x0 = z >= 1 ? lim(x0 - dx / z, 0, P.w - P.w / z) : x0 - dx / z; y0 -= dy / z; if (!m.solto && z >= 1) y0 = lim(y0, 0, P.h - P.h / z);
  const q = enquadreEm(P, t); if (q) { z *= q.z; x0 -= (P.w / 2 * (1 - q.z) + q.x) / z; y0 -= (P.h / 2 * (1 - q.z) + q.y) / z; }      // posição e zoom do pedaço, por cima da câmera
  return { z, x0, y0, r };
}

function anima(i, t) {
  const o = { op: i.op ?? 1, s: 1, dx: 0, dy: 0, r: (i.rot || 0) * Math.PI / 180 };
  const ap = (a, k, ini) => { const e = CURVAS.sai(k), q = 1 - e; switch (a) { case 'fade': o.op *= k; break; case 'suave': { const z = CURVAS.sai(ini ? lim((t - i.s) / E.d, 0, 1) : k); o.op *= z; o.s *= .96 + .04 * z; break; } case 'sobe': o.op *= e; o.dy += 80 * q; break; case 'desce': o.op *= e; o.dy -= 80 * q; break; case 'pop': o.op *= Math.min(1, k * 3); o.s *= .6 + .4 * CURVAS.volta(k); break; case 'zoom': o.op *= e; o.s *= 1 + .5 * q; break; case 'esq': o.dx -= 1100 * q; break; case 'dir': o.dx += 1100 * q; break; case 'gira': o.op *= e; o.r += -.5 * q; o.s *= .7 + .3 * e; break; } };
  const E = i.ent, S = i.sai; if (E?.a && E.d > 0 && t < i.s + E.d) ap(E.a, lim((t - i.s + 1 / 30) / E.d, 0, 1), true); if (S?.a && S.d > 0 && t > i.e - S.d) ap(S.a, lim((i.e - t) / S.d, 0, 1)); return o;
}
let estrelas; function ceu(c, W, H, t) {
  if (!estrelas) { estrelas = new OffscreenCanvas(W + 400, H); const x = estrelas.getContext('2d'); x.fillStyle = '#080808'; x.fillRect(0, 0, W + 400, H); for (const [a, b, r, k] of [[.25, .3, .55, '64,32,112'], [.8, .75, .5, '16,48,112'], [.6, .2, .35, '80,40,72']]) { const g = x.createRadialGradient(a * W, b * H, 0, a * W, b * H, r * W * .75); g.addColorStop(0, `rgba(${k},.9)`); g.addColorStop(1, `rgba(${k},0)`); x.fillStyle = g; x.fillRect(0, 0, W + 400, H); } let s = 7; const rn = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < W * H / 900; i++) { x.fillStyle = `rgba(255,255,255,${.2 + .8 * Math.pow(rn(), 4)})`; x.fillRect(rn() * (W + 400), rn() * H, 1.6, 1.6); } }
  c.drawImage(estrelas, -((t * 18) % 400), 0);
}

// fundo "galáxia": arte vertical que desliza devagar atrás dos cartões 
// espera só o carregamento: decode() fica parado enquanto a aba está escondida
export const abreImg = url => new Promise((ok, x) => { const g = new Image(); g.onload = () => ok(g); g.onerror = () => x(new Error('A imagem não abriu')); g.src = url; });
const gal = await abreImg('/galaxia.jpg').catch(() => abreImg('/galaxia-padrao.jpg')).catch(() => new Image());
function galaxia(c, W, H, t) { const k = W / 1080; if (gal.naturalWidth) c.drawImage(gal, 0, -Math.round((t * 24) % 500 * k), W, 2420 * k); else ceu(c, W, H, t); }

// ---------- blur editável ----------
// O insert guarda as máscaras em `blur`: { id, a, b, forca, k: [[t, cx, cy, larg, alt], …] }, em segundos do arquivo e de 0 a 1 do quadro original.
// Assim o blur acompanha corte, zoom, posição e velocidade, e apagar a máscara devolve a imagem original.
export const tempoFonte = (i, t, dur) => { const x = (i.in || 0) + (t - i.s) * (i.vel || 1); return dur ? ((x % dur) + dur) % dur : x; };
export function mascara(m, t) { if (m.oculto || t < m.a - 1e-3 || t >= m.b - 1e-3) return null; const K = m.k, n = K.findIndex(k => k[0] > t), b = K[n < 0 ? K.length - 1 : n], a = n < 0 ? b : K[Math.max(0, n - 1)], q = a === b ? 0 : (t - a[0]) / (b[0] - a[0]); return [1, 2, 3, 4].map(c => mix(a[c], b[c], q)); }
// parte do arquivo que aparece dentro da caixa q do item
export function recorte(i, fw, fh, q, zm = 1) {
  if (i.tipo === 'grafico') return [0, 0, fw, fh]; const c = i.corte || {}, z = (c.z || 1) * zm; let sw = fw / z, sh = sw * q.h / q.w; if (sh > fh / (i.tipo === 'video' ? 1 : z)) { sh = fh / (i.tipo === 'video' ? zm : z); sw = sh * q.w / q.h; }
  return [lim((c.cx ?? .5) * fw - sw / 2, 0, fw - sw), lim((c.cy ?? .5) * fh - sh / 2, 0, fh - sh), sw, sh];
}

export class Cena {
  // devolve a imagem com os rostos borrados; f continua intacta
  borra(f, i, t, fw, fh) {
    const L = i.blur.map(m => [m, mascara(m, tempoFonte(i, t, this.durDe?.(i)))]).filter(x => x[1]); if (!L.length) return f; const e = Math.min(1, 2560 / Math.max(fw, fh)), W = Math.round(fw * e), H = Math.round(fh * e), novo = () => new OffscreenCanvas(8, 8).getContext('2d');
    this.bf ??= [novo(), novo(), novo()]; const [o, p, r] = this.bf, tam = (c, w, h) => { if (c.canvas.width !== w || c.canvas.height !== h) { c.canvas.width = w; c.canvas.height = h; } else { c.globalCompositeOperation = 'copy'; } c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; };
    tam(o, W, H); o.drawImage(f, 0, 0, W, H); o.globalCompositeOperation = 'source-over';
    for (const [m, [cx, cy, l, a]] of L) {
      const w = l * W, h = a * H, x = Math.floor(cx * W - w * .56), y = Math.floor(cy * H - h * .56), bw = Math.ceil(w * 1.12), bh = Math.ceil(h * 1.12), c = Math.max(4, Math.min(w, h) / 4.2 * (m.forca ?? 1)); if (bw < 4 || bh < 4) continue;
      const pw = Math.max(2, Math.round(bw / c)), ph = Math.max(2, Math.round(bh / c)); let sw = bw, sh = bh; tam(r, bw, bh);      // reduz aos poucos até sobrarem poucos pontos e amplia de volta: não dá para reconhecer nem desfazer
      const X0 = Math.max(0, x), Y0 = Math.max(0, y), X1 = Math.min(W, x + bw), Y1 = Math.min(H, y + bh); if (X1 - X0 < 2 || Y1 - Y0 < 2) continue; r.drawImage(o.canvas, X0, Y0, X1 - X0, Y1 - Y0, 0, 0, bw, bh); let A = r, B = p;
      while (sw > pw || sh > ph) { const nw = Math.max(pw, Math.ceil(sw / 2)), nh = Math.max(ph, Math.ceil(sh / 2)); tam(B, nw, nh); B.drawImage(A.canvas, 0, 0, sw, sh, 0, 0, nw, nh); sw = nw; sh = nh; [A, B] = [B, A]; }
      tam(B, bw, bh); B.drawImage(A.canvas, 0, 0, sw, sh, X0 - x, Y0 - y, X1 - X0, Y1 - Y0); B.globalCompositeOperation = 'destination-in'; B.save(); B.translate(bw / 2, bh / 2); B.scale(bw / 2, bh / 2); const g = B.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, '#000'); g.addColorStop(.893, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); B.fillStyle = g; B.fillRect(-1, -1, 2, 2); B.restore(); B.globalCompositeOperation = 'source-over';
      o.drawImage(B.canvas, 0, 0, bw, bh, x, y, bw, bh);
    }
    return o.canvas;
  }
  constructor(P) { this.fx = new Fx(); this.cor = new Cor(); this.tam(P); }
  tam(P) { const n = () => { const c = new OffscreenCanvas(P.w, P.h); return c.getContext('2d'); }; this.a = n(); this.b = n(); this.m = n(); this.r = new OffscreenCanvas(8, 8).getContext('2d'); }
  // src(item|'base') → vídeo, imagem ou VideoFrame já no tempo certo (ou null)
  desenha(ctx, P, trk, t, src) {
    const { w: W, h: H } = P, a = this.a; a.setTransform(1, 0, 0, 1, 0, 0); a.globalAlpha = 1; a.globalCompositeOperation = 'source-over'; a.fillStyle = '#000'; a.fillRect(0, 0, W, H); a.imageSmoothingQuality = 'high';
    const f0 = vazioEm(P, t) ? null : src('base'); if (f0) {
      const { z, x0, y0, r } = camera(P, trk, t), [fw, fh] = dims(f0), CB = enquadreEm(P, t)?.cor ?? P.cor, f = this.semCor || neutra(CB) ? f0 : this.cor.aplica(f0, CB, fw, fh), M = firme(P, trk, t); a.save(); if (r) { a.translate(W / 2, H / 2); a.rotate(r); a.translate(-W / 2, -H / 2); }
      const X = -x0 * z, Y = -y0 * z, w = W * z, h = H * z;                              // estica a borda quando a pessoa é deslocada
      if (M) {                                                                           // quadro firme: recorta na moldura e estica só a faixa que faltar
        const poe = (x, y, l, e, kx, ky, oy) => { a.save(); a.beginPath(); a.rect(x, y, l, e); a.clip(); a.translate(X, oy); a.scale(kx, ky); a.transform(...M); a.drawImage(f, 0, 0, W, H); a.restore(); };
        if (Y > 0) poe(X, 0, w, Y + 1, z, (Y + 1) / 2, 0); if (Y + h < H) { const q = H - Y - h + 1; poe(X, Y + h - 1, w, q, z, q / 2, Y + h - 1 - (H - 2) * q / 2); } poe(X, Y, w, h, z, z, Y); a.restore();
      } else { if (Y > 0) a.drawImage(f, 0, 0, fw, 2, X, 0, w, Y + 1); if (Y + h < H) a.drawImage(f, 0, fh - 2, fw, 2, X, Y + h - 1, w, H - Y - h + 1); a.drawImage(f, X, Y, w, h); a.restore(); }
    }
    const tr = P.transicoes.filter(q => !q.oculto && Math.abs(t - q.t) < q.d / 2), its = P.itens.filter(i => !i.oculto && noAr(i, t));
    const ins = its.filter(i => i.lay), sobre = its.filter(i => !i.lay), ti = tr.find(q => q.alvo === 'insert');
    if (ti && ins.length) {                                                              // transição só na área do insert
      const b = this.b; b.setTransform(1, 0, 0, 1, 0, 0); b.clearRect(0, 0, W, H); for (const i of ins) this.item(b, P, i, t, src, true);
      const q = caixa(P, ins[0]), x = Math.max(0, Math.round(q.x)), y = Math.max(0, Math.round(q.y)), w = Math.min(W - x, Math.round(q.w)), h = Math.min(H - y, Math.round(q.h));
      this.regiao(a, b.canvas, x, y, w, h, ti, t, ins[0].borda);
    } else for (const i of ins) this.item(a, P, i, t, src);
    for (const q of tr) if (q.alvo === 'fundo' || !q.alvo) this.tela(a, q, t);
    // camadas que acompanham a câmera: mesmo zoom, deslocamento e giro do vídeo
    let K = null; for (const i of sobre) if (i.cam) { K ??= camera(P, trk, t); const p = i.cam === true ? 1 : +i.cam || 1, z = 1 + (K.z - 1) * p; a.save(); if (K.r) { a.translate(W / 2, H / 2); a.rotate(K.r * p); a.translate(-W / 2, -H / 2); } a.translate(-K.x0 * K.z * p, -K.y0 * K.z * p); a.scale(z, z); this.item(a, P, i, t, src); a.restore(); } else this.item(a, P, i, t, src);
    this.legenda(a, P, t);
    for (const q of tr) if (q.alvo === 'tudo') this.tela(a, q, t);
    ctx.drawImage(a.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  tela(a, q, t) { const r = this.fx.aplica(a.canvas, q, t); a.setTransform(1, 0, 0, 1, 0, 0); a.drawImage(r, 0, 0); }
  regiao(a, orig, x, y, w, h, q, t, borda) {
    const c = this.r.canvas; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } this.r.clearRect(0, 0, w, h); this.r.drawImage(orig, x, y, w, h, 0, 0, w, h); const r = this.fx.aplica(c, q, t);
    if (borda) { this.r.clearRect(0, 0, w, h); this.r.drawImage(r, 0, 0); this.esmaece(this.r, 0, 0, w, h, borda); a.drawImage(c, x, y); } else a.drawImage(r, x, y);
  }
  esmaece(m, x, y, w, h, b) { m.globalCompositeOperation = 'destination-in'; const g = m.createLinearGradient(0, y + h - b, 0, y + h); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); m.fillStyle = g; m.fillRect(x, y, w, h); m.globalCompositeOperation = 'source-over'; }
  item(a, P, i, t, src, cru) {
    let f = natural(i, src, t); if (!f) return; let [fw, fh] = dims(f); if (!fw) return; if (i.blur?.length && i.tipo !== 'grafico') { f = this.borra(f, i, t, fw, fh); [fw, fh] = dims(f); } if (!this.semCor && i.tipo !== 'grafico' && !neutra(i.cor)) { const g = i.tipo === 'imagem' ? this.cor.foto(i.id, f, i.cor, fw, fh, i.blur?.length ? JSON.stringify(i.blur) + t : '') : this.cor.aplica(f, i.cor, fw, fh); f = g; [fw, fh] = dims(f); } const q = caixa(P, i), n = anima(i, t), pr = mix(i.mp?.[0] ?? 0, i.mp?.[1] ?? 1, lim((t - i.s) / Math.max(.01, i.e - i.s), 0, 1));
    if (i.fundo === 'estrelas') { a.save(); a.globalAlpha = 1; ceu(a, P.w, P.h, t); a.restore(); } else if (i.fundo === 'galaxia') { a.save(); a.globalAlpha = 1; galaxia(a, P.w, P.h, t); a.restore(); }
    let zm = 1; if (i.mov === 'aproxima') zm = 1 + .14 * pr; else if (i.mov === 'afasta') zm = 1.14 - .14 * pr; let s = n.s; if (i.mov === 'cresce') s *= 1 + .04 * pr;
    const [sx, sy, sw, sh] = recorte(i, fw, fh, q, zm);
    a.save(); a.globalAlpha = lim(n.op, 0, 1); a.translate(q.x + q.w / 2 + n.dx, q.y + q.h / 2 + n.dy); if (n.r) a.rotate(n.r); a.scale(s * (i.espelha ? -1 : 1), s); if (i.mescla) a.globalCompositeOperation = i.mescla;
    const X = -q.w / 2, Y = -q.h / 2;
    if (i.sombra) { a.shadowColor = `rgba(0,0,0,${i.sombra})`; a.shadowBlur = 28; a.shadowOffsetY = 10; }
    if (i.borda && !cru) { const m = this.m; m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, P.w, P.h); m.drawImage(f, sx, sy, sw, sh, 0, 0, q.w, q.h); this.esmaece(m, 0, 0, q.w, q.h, i.borda); a.drawImage(m.canvas, 0, 0, q.w, q.h, X, Y, q.w, q.h); }
    else if (i.raio) { if (i.sombra) { a.save(); a.shadowOffsetX = 6000; a.translate(-6000 / s * (i.espelha ? -1 : 1), 0); a.fillStyle = '#000'; a.beginPath(); a.roundRect(X + 1, Y + 1, q.w - 2, q.h - 2, i.raio); a.fill(); a.restore(); a.shadowColor = 'transparent'; } a.beginPath(); a.roundRect(X, Y, q.w, q.h, i.raio); a.clip(); a.drawImage(f, sx, sy, sw, sh, X, Y, q.w, q.h); }
    else a.drawImage(f, sx, sy, sw, sh, X, Y, q.w, q.h);
    a.restore();
    if (i.fonte) { a.save(); a.globalAlpha = n.op; a.font = fonte(26, 600); const w = a.measureText(i.fonte).width + 30; a.fillStyle = 'rgba(0,0,0,.63)'; a.fillRect(60, P.h - 90, w, 44); a.fillStyle = '#e6e6e6'; meio(a, i.fonte, 75, P.h - 68); a.restore(); }
  }
  legenda(a, P, t) {
    if (P.legenda.oculta || P.itens.some(i => i.g === 'lower' && !i.comLeg && !i.oculto && noAr(i, t))) return; const l = P.legendas.find(x => noAr(x, t)); if (!l || !l.t) return; const E = { ...P.legenda, ...(l.est || {}) }, tam = +E.tam, y = l.y ?? (E.yInsert != null && layoutAtivo(P, t) ? E.yInsert : E.y), x = l.x ?? P.w / 2, txt = E.caixaAlta ? l.t.toUpperCase() : l.t;
    a.save(); a.translate(x, y); const u = t - l.s; if (E.anim === 'pop') { const k = lim((u + 1 / 30) / .14, 0, 1), s = .75 + .25 * CURVAS.volta(k); a.scale(s, s); } else if (E.anim === 'sobe') { const k = CURVAS.sai(lim((u + 1 / 30) / .16, 0, 1)); a.globalAlpha = k; a.translate(0, 26 * (1 - k)); }
    a.font = fonte(tam, E.peso, E.fam); a.textAlign = 'center'; a.lineJoin = 'round'; const m = a.measureText(txt), by = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
    if (E.estilo === 'caixa') { a.fillStyle = E.corFundo || '#f22423'; a.beginPath(); a.roundRect(-m.width / 2 - tam * .35, -tam * .72, m.width + tam * .7, tam * 1.44, tam * .22); a.fill(); }
    else if (E.estilo === 'contorno') { a.strokeStyle = E.corFundo || '#000'; a.lineWidth = tam * .2; a.strokeText(txt, 0, by); }
    else { const k = E.sombra ?? 4; a.save(); a.filter = 'blur(4px)'; a.fillStyle = a.strokeStyle = `rgba(0,0,0,${E.sombraOp ?? .9})`; a.lineWidth = k * 2; a.strokeText(txt, 2, by + 4); a.fillText(txt, 2, by + 4); a.restore(); }
    a.fillStyle = E.cor || '#fff'; a.fillText(txt, 0, by); a.restore();
  }
}
