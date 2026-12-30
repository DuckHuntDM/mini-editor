// Insert separado em partes. O arquivo original não muda: o item guarda `pecas` = { w, h, fundo, L: [parte, …] }, com medidas em pontos da imagem.
// Imagem: { id, tipo: 'imagem', src, x, y, w, h, corte?, raio?, op?, sombra?, oculto? }
// Texto: { id, tipo: 'texto', t, cor, cor2, fam, peso, it, it2, tam, esp, lh, al, ax, by, x, y, w, h, src, era }. *entre asteriscos* = destaque (cor2, it2).
// Enquanto o estilo do texto for igual a `era`, vale a tinta original (src); quando muda, é escrito de novo com a fonte achada.
export const FOTOSP = new Map();                 // imagens das partes, carregadas pelo app antes de desenhar
export const FAMS = ['Montserrat', 'Poppins', 'Roboto', 'Lora', 'Inter Tight', 'Cormorant Garamond', 'DM Sans'];
export const fontesP = p => p ? [p.fundo, ...p.L.map(l => l.src)].filter(Boolean) : [];
const pincel = (w = 8, h = 8) => new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))).getContext('2d', { willReadFrequently: true });
let med; const MD = () => med ??= pincel();
export const estilo = l => JSON.stringify([l.t, l.cor, l.cor2, l.fam, l.peso, l.it, l.it2, l.tam, l.esp, l.lh, l.al]);
export const mexido = l => l.tipo === 'texto' && l.era !== estilo(l);
const letra = (l, d) => `${(d ? l.it2 : l.it) ? 'italic ' : ''}${l.peso || 600} ${l.tam}px "${l.fam}", "Montserrat", sans-serif`;
// linhas → pedaços [texto, destaque]
const corridas = t => { let on = false; return String(t ?? '').split('\n').map(L => { const R = []; L.split('*').forEach((x, i) => { if (i) on = !on; if (x) R.push([x, on]); }); return R; }); };
function linha(c, l, R) { let x = 0; const P = []; for (const [t, d] of R) { c.font = letra(l, d); c.letterSpacing = (l.esp || 0) * l.tam + 'px'; const m = c.measureText(t); P.push({ t, d, x, m }); x += m.width; } return { P, w: Math.max(0, x - (l.esp || 0) * l.tam) }; }
// tinta de cada linha com a primeira linha de base em 0 e o começo do texto em 0
export function mede(l) {
  const c = MD(), L = corridas(l.t).map(R => linha(c, l, R)), W = Math.max(1, ...L.map(q => q.w)), lh = l.tam * (l.lh || 1.15); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  L.forEach((q, i) => { q.x = l.al === 'esquerda' ? 0 : l.al === 'direita' ? W - q.w : (W - q.w) / 2; q.y = i * lh; q.b = [1e9, 1e9, -1e9, -1e9]; for (const p of q.P) { q.b = [Math.min(q.b[0], q.x + p.x - p.m.actualBoundingBoxLeft), Math.min(q.b[1], q.y - p.m.actualBoundingBoxAscent), Math.max(q.b[2], q.x + p.x + p.m.actualBoundingBoxRight), Math.max(q.b[3], q.y + p.m.actualBoundingBoxDescent)]; } x0 = Math.min(x0, q.b[0]); y0 = Math.min(y0, q.b[1]); x1 = Math.max(x1, q.b[2]); y1 = Math.max(y1, q.b[3]); });
  if (x0 > x1) { x0 = 0; x1 = W; y0 = -l.tam * .7; y1 = 0; } return { L, W, b: [x0, y0, x1, y1] };
}
// ax: ponto que fica parado quando o texto muda (centro, começo ou fim), relativo a x; by: primeira linha de base, relativa a y
const inicio = (l, M) => (l.x + l.ax) - (l.al === 'esquerda' ? 0 : l.al === 'direita' ? M.W : M.W / 2);
export function caixaP(l) { if (!mexido(l)) return { x: l.x, y: l.y, w: l.w, h: l.h }; const M = mede(l), x = inicio(l, M), y = l.y + l.by, [a, b, c, d] = M.b; return { x: x + a, y: y + b, w: Math.max(4, c - a), h: Math.max(4, d - b) }; }
function escreve(c, l, x, y, M = mede(l)) { for (const q of M.L) for (const p of q.P) { c.font = letra(l, p.d); c.letterSpacing = (l.esp || 0) * l.tam + 'px'; c.fillStyle = p.d ? l.cor2 || l.cor : l.cor; c.fillText(p.t, x + q.x + p.x, y + q.y); } c.letterSpacing = '0px'; }
// muda o alinhamento sem o texto sair do lugar
export function alinha(l, al) { const M = mede(l), x = inicio(l, M); l.al = al; l.ax = x - l.x + (al === 'esquerda' ? 0 : al === 'direita' ? M.W : M.W / 2); }

const feitos = new Map();                        // id do item → último desenho
export const intacta = p => !p.f && p.L.every(l => l.de && !l.oculto && l.x === l.de[0] && l.y === l.de[1] && l.w === l.de[2] && l.h === l.de[3] && l.src === l.de[4] && (l.op ?? 1) === 1 && (l.sombra || 0) === (l.de[5] || 0) && !l.raio && (l.corte?.z || 1) === 1 && !mexido(l));
export function monta(i, orig) {
  const p = i.pecas; if (orig && intacta(p)) return orig; if (fontesP(p).some(s => !FOTOSP.has(s))) return orig; const k = JSON.stringify(p), v = feitos.get(i.id); if (v?.k === k) return v.c.canvas;
  const c = pincel(p.w, p.h); c.imageSmoothingQuality = 'high'; const F = FOTOSP.get(p.fundo), z = p.f || {};
  if (F && !z.oculto) { const w = F.naturalWidth, h = F.naturalHeight, e = Math.max(p.w / w, p.h / h) * (z.z || 1); c.drawImage(F, (p.w - w * e) * (z.cx ?? .5), (p.h - h * e) * (z.cy ?? .5), w * e, h * e); }
  for (const l of p.L) {
    if (l.oculto) continue; c.save(); c.globalAlpha = l.op ?? 1; if (l.sombra) { const t = l.tipo === 'texto' ? .16 * (l.tam || l.h) : 18; c.shadowColor = `rgba(0,0,0,${l.sombra})`; c.shadowBlur = t; c.shadowOffsetY = t * .3; }
    const f = FOTOSP.get(l.src);
    if (mexido(l)) { const M = mede(l); escreve(c, l, inicio(l, M), l.y + l.by, M); }
    else if (l.tipo === 'texto') c.drawImage(f, l.x, l.y, l.w, l.h);
    else { const w = f.naturalWidth, h = f.naturalHeight, q = l.corte || {}, r = l.w / l.h, e = q.z || 1; let sw = w / e, sh = sw / r; if (sh > h / e) { sh = h / e; sw = sh * r; } const sx = (w - sw) * (q.cx ?? .5), sy = (h - sh) * (q.cy ?? .5); if (l.raio) { const o = pincel(l.w, l.h); o.beginPath(); o.roundRect(0, 0, l.w, l.h, l.raio); o.clip(); o.imageSmoothingQuality = 'high'; o.drawImage(f, sx, sy, sw, sh, 0, 0, l.w, l.h); c.drawImage(o.canvas, l.x, l.y, l.w, l.h); } else c.drawImage(f, sx, sy, sw, sh, l.x, l.y, l.w, l.h); }
    c.restore();
  }
  feitos.set(i.id, { k, c }); return c.canvas;
}
// parte sob o ponto (em pontos da imagem); a menor que estiver por cima ganha
export function parteSob(p, x, y) { const V = [...p.L].reverse().filter(l => !l.oculto), em = f => V.filter(l => { const b = caixaP(l); return x >= b.x - f && x <= b.x + b.w + f && y >= b.y - f && y <= b.y + b.h + f; }).sort((a, b) => (b.tipo === 'texto') - (a.tipo === 'texto'))[0]; return em(0) || em(p.w * .008); }

// acha a fonte, o peso, o tamanho e o espaço entre letras comparando com a tinta original
export function achaFonte(l, img) {
  const [X, Y, W, H] = l.li[0], c = pincel(W, H); c.drawImage(img, l.x - X, l.y - Y, l.w, l.h); const A = c.getImageData(0, 0, W, H).data, t0 = l.t.split('\n')[0], n = t0.replace(/\*/g, '').length; let m = null; const o = pincel(W, H);
  const testa = (fam, peso, it, it2) => {
    const q = { ...l, t: t0, fam, peso, it, it2, tam: 100, esp: 0, al: 'esquerda' }, a = mede(q).b; q.tam = 100 * H / (a[3] - a[1]); const b = mede(q).b; q.esp = n > 1 ? (W - (b[2] - b[0])) / (n - 1) / q.tam : 0; if (Math.abs(q.esp) > .4) return; const M = mede(q); o.clearRect(0, 0, W, H); escreve(o, { ...q, cor: '#fff', cor2: '#fff' }, -M.b[0], -M.b[1], M);
    const B = o.getImageData(0, 0, W, H).data; let d = 0, s = 1; for (let i = 3; i < A.length; i += 4) { d += Math.abs(A[i] - B[i]); s += A[i] + B[i]; } const e = d / s + Math.min(.15, Math.abs(q.esp) * (q.esp < 0 ? 1.5 : .6)); if (!m || e < m.e) m = { e, fam, peso, it, it2, tam: q.tam, esp: q.esp };
  };
  const incl = l.cor2 ? [[false, true], [false, false], [true, false]] : [[false, false], [true, true]];
  for (const f of FAMS) for (const [a, b] of incl) testa(f, 600, a, b); const { fam, it, it2 } = m; for (const p of [400, 500, 700, 800, 900]) testa(fam, p, it, it2);
  const r = { fam: m.fam, peso: String(m.peso), it: m.it, it2: m.it2, tam: +m.tam.toFixed(2), esp: Math.abs(m.esp) < .004 ? 0 : +m.esp.toFixed(4) }; Object.assign(l, r, { lh: 1.15 });
  if (l.li.length > 1) { const T = l.t.split('\n').map((t, i) => l.li[i] && l.li[i][1] - mede({ ...l, t, al: 'esquerda' }).b[1]).filter(Number.isFinite); if (T.length > 1) l.lh = +((T.at(-1) - T[0]) / (T.length - 1) / l.tam).toFixed(3); }
  const M = mede(l), b = M.L[0].b; l.by = +(Y - b[1] - l.y).toFixed(2); l.ax = +(X - b[0] - l.x + (l.al === 'esquerda' ? 0 : M.W / 2)).toFixed(2); l.era = estilo(l); delete l.li; delete l.n; delete l.tinta; return m.e;
}
