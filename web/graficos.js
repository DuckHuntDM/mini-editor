// Gráficos editáveis, no mesmo desenho dos gfx.py das skills. Cada um vira um canvas em tamanho natural (com cache).
const med = globalThis.OffscreenCanvas ? new OffscreenCanvas(4, 4).getContext('2d') : null;   // no Node (perfil.js) só a lista de campos é usada
export const fonte = (tam, peso = 700, fam = 'Montserrat') => `${peso} ${tam}px "${fam}", Roboto, sans-serif`;
const larg = (t, f) => { med.font = f; return med.measureText(t).width; };
export function meio(c, t, x, y) { const m = c.measureText(t); c.fillText(t, x, y + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2); }
export function quebra(t, f, max) {
  const L = []; for (const par of String(t).split('\n')) { let cur = ''; for (const w of par.split(/\s+/)) { const n = (cur + ' ' + w).trim(); if (!cur || larg(n, f) <= max) cur = n; else { L.push(cur); cur = w; } } L.push(cur); } return L;
}
const tela = (w, h) => { const c = new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))); return [c, c.getContext('2d')]; };
const grad = (c, x, w, a, b) => { const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
export const CORES = { verde: ['#88a288', '#2c4431'], laranja: ['#f5ecdd', '#f4a62a'], lilas: ['#a88bc3', '#4d2d52'] };
const LAR = ['rgb(245,128,32)', 'rgb(255,170,70)'];

const D = {
  headline({ l1 = '', l2 = '', cor = 'verde' }) {
    const W = 1040, caber = t => { med.font = fonte(200, 600, 'Poppins'); const s = Math.min(200, Math.floor(200 * W * .94 / Math.max(1, med.measureText(t).width))), f = fonte(s, 600, 'Poppins'); med.font = f; const m = med.measureText(t || 'x'); return [f, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent]; };
    const [f1, h1] = caber(l1), [f2, h2] = caber(l2), H1 = Math.round(h1 * 1.6), H2 = Math.round(h2 * 1.55), [c, x] = tela(W, H1 + H2), [a, b] = CORES[cor] || String(cor).split(',');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H1); x.fillStyle = grad(x, 0, W, a, b || a); x.fillRect(0, H1, W, H2); x.textAlign = 'center';
    x.font = f1; x.fillStyle = '#000'; meio(x, l1, W / 2, H1 / 2); x.font = f2; x.shadowColor = 'rgba(0,0,0,.43)'; x.shadowBlur = 6; x.shadowOffsetX = 2; x.shadowOffsetY = 3; x.fillStyle = '#fff'; meio(x, l2, W / 2, H1 + H2 / 2); return c;
  },
  headline_ads({ texto = '', tam = 48, cor = 'rgb(242,36,35)' }) {
    tam = +tam; const W = 1022, f = fonte(tam), L = quebra(texto, f, W - 70), lh = Math.floor(tam * 1.3), [c, x] = tela(W, lh * L.length + 52);
    x.fillStyle = cor; x.beginPath(); x.roundRect(0, 0, W, c.height, 14); x.fill(); x.fillStyle = '#fff'; x.font = f; x.textAlign = 'center'; L.forEach((l, i) => meio(x, l, W / 2, 26 + lh * i + lh / 2)); return c;
  },
  cta({ palavra = '', chamada = 'COMENTA AQUI EMBAIXO', cor = '' }) {
    const [c, x] = tela(1080, 230); x.textAlign = 'center'; let f = fonte(48, 700, 'Roboto'), w = larg(chamada, f); x.fillStyle = '#fff'; x.fillRect(540 - w / 2 - 30, 0, w + 60, 85); x.fillStyle = '#0a0a0a'; x.font = f; meio(x, chamada, 540, 42);
    f = fonte(64, 900, 'Roboto'); w = larg(palavra, f); x.fillStyle = cor || grad(x, 540 - w / 2 - 40, w + 80, ...LAR); x.fillRect(540 - w / 2 - 40, 96, w + 80, 104); x.fillStyle = '#fff'; x.font = f; meio(x, palavra, 540, 148); return c;
  },
  label({ texto = '', cor = '' }) { const f = fonte(46, 700, 'Roboto'), w = larg(texto, f) + 60, [c, x] = tela(w, 76); x.fillStyle = cor || grad(x, 0, w, ...LAR); x.fillRect(0, 0, w, 76); x.fillStyle = '#fff'; x.font = f; x.textAlign = 'center'; meio(x, texto, w / 2, 39); return c; },
  card({ periodico = '', cor = '#1f4e79', tipo = '', titulo = '', autores = '', ref = '' }) {
    const W = 1000, f = fonte(46, 700, 'Lora'), L = quebra(titulo, f, W - 100), [c, x] = tela(W, 331 + 58 * L.length);
    x.beginPath(); x.roundRect(0, 0, W, c.height, 28); x.clip(); x.fillStyle = '#fff'; x.fillRect(0, 0, W, c.height); x.fillStyle = cor; x.fillRect(0, 0, W, 111); x.fillStyle = '#fff'; x.font = f; meio(x, periodico, 50, 55);
    x.fillStyle = cor; x.font = fonte(28, 700, 'Roboto'); meio(x, tipo.toUpperCase(), 50, 160); x.textBaseline = 'top'; x.fillStyle = '#141414'; x.font = f; let y = 204; for (const l of L) { x.fillText(l, 50, y); y += 58; } y += 18; x.fillStyle = '#3c3c3c'; x.font = fonte(30, 400, 'Roboto'); x.fillText(autores, 50, y); x.fillStyle = '#6e6e6e'; x.font = fonte(28, 400, 'Roboto'); x.fillText(ref, 50, y + 48); return c;
  },
  destaque({ texto = '' }) { const f = fonte(64, 800), w = larg(texto, f) + 90, [c, x] = tela(w, 124); x.beginPath(); x.roundRect(0, 0, w, 124, 16); x.clip(); x.fillStyle = 'rgba(10,12,22,.84)'; x.fillRect(0, 0, w, 124); x.fillStyle = 'rgb(214,180,116)'; x.fillRect(0, 0, 11, 124); x.fillStyle = '#fff'; x.font = f; x.textAlign = 'center'; meio(x, texto, w / 2 + 5, 62); return c; },
  capitulo({ topo = '', titulo = '', cor = '#d3b270' }) {   // selo de capítulo: linha dourada em cima e título branco
    const f1 = fonte(32, 700), f2 = fonte(50, 800), L = String(titulo).split('\n'), tw = Math.max(larg(topo, f1), ...L.map(l => larg(l, f2))), w = Math.round(tw + 91), h = 142 + 62 * (L.length - 1), [c, x] = tela(w, h);
    x.beginPath(); x.roundRect(0, 0, w, h, [0, 18, 18, 0]); x.clip(); x.fillStyle = 'rgba(20,21,33,.95)'; x.fillRect(0, 0, w, h); x.fillStyle = cor; x.fillRect(0, 0, 13, h); x.textAlign = 'center'; const m = w / 2 + 5.5; x.font = f1; x.fillText(topo, m, 45); x.fillStyle = '#fff'; x.font = f2; L.forEach((l, i) => x.fillText(l, m, 104 + 62 * i)); return c;
  },
  etiqueta({ texto = '', cor = '#ebebf0' }) { const f = fonte(28, 600), w = Math.round(larg(texto, f) + 34), [c, x] = tela(w, 48); x.fillStyle = 'rgba(8,7,14,.74)'; x.beginPath(); x.roundRect(0, 0, w, 48, 10); x.fill(); x.fillStyle = cor; x.font = f; x.textAlign = 'center'; meio(x, texto, w / 2, 24); return c; },
  lista({ sobre = '', titulo = '', i1 = '', d1 = '', i2 = '', d2 = '', i3 = '', d3 = '', i4 = '', d4 = '', cor = '#d4b273' }) {
    const I = [[i1, d1], [i2, d2], [i3, d3], [i4, d4]].filter(q => q[0] || q[1]), W = 992, H = 248 + 238 * I.length - 29 + 59, [c, x] = tela(W, H); x.fillStyle = '#ebe7e1'; x.fillRect(0, 0, W, H);
    x.textAlign = 'center'; x.fillStyle = '#3a3a3a'; x.font = fonte(43.5, 500); x.fillText(sobre, W / 2, 106); let s = 63; while (s > 30 && larg(titulo, fonte(s, 900)) > W - 110) s--; x.fillStyle = '#111'; x.font = fonte(s, 900); x.fillText(titulo, W / 2, 171);
    I.forEach(([t, d], n) => { const y = 248 + 238 * n; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(60, y, 873, 209, 26); x.fill(); x.fillStyle = cor; x.beginPath(); x.arc(144, y + 104, 50, 0, 7); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = fonte(54, 900); meio(x, String(n + 1), 144, y + 104);
      x.textAlign = 'left'; x.fillStyle = '#111'; x.font = fonte(45, 800); x.fillText(t, 228, y + 66); x.fillStyle = '#444'; x.font = fonte(32, 500); quebra(d, x.font, 680).forEach((l, j) => x.fillText(l, 228, y + 126 + 45 * j)); }); return c;
  },
  inscreva() { const [c, x] = tela(520, 96); x.fillStyle = 'rgba(255,255,255,.94)'; x.beginPath(); x.roundRect(0, 0, 520, 96, 48); x.fill(); x.fillStyle = 'rgb(220,30,30)'; x.beginPath(); x.arc(48, 48, 36, 0, 7); x.fill(); x.beginPath(); x.roundRect(180, 18, 320, 60, 30); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(40, 30); x.lineTo(40, 66); x.lineTo(68, 48); x.fill(); x.font = fonte(32, 800); x.textAlign = 'center'; meio(x, 'INSCREVA-SE', 340, 48); return c; },
  texto({ texto = 'Texto', tam = 80, peso = 800, fam = 'Montserrat', cor = '#ffffff', fundo = '', contorno = 0, corContorno = '#000000', max = 960, sombraT = true }) {
    tam = +tam; const f = fonte(tam, peso, fam), L = quebra(texto, f, +max), lh = tam * 1.2, px = fundo ? tam * .45 : 24, py = fundo ? tam * .28 : 20, w = Math.max(...L.map(l => larg(l, f))) + px * 2, [c, x] = tela(w, lh * L.length + py * 2);
    if (fundo) { x.fillStyle = fundo; x.beginPath(); x.roundRect(0, 0, w, c.height, tam * .2); x.fill(); } x.font = f; x.textAlign = 'center'; x.lineJoin = 'round'; if (sombraT && !fundo) { x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 12; x.shadowOffsetY = 4; }
    L.forEach((l, i) => { const y = py + lh * (i + .5); if (+contorno) { x.strokeStyle = corContorno; x.lineWidth = contorno * 2; const m = x.measureText(l); x.strokeText(l, w / 2, y + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2); } x.fillStyle = cor; meio(x, l, w / 2, y); }); return c;
  },
};
export const CAMPOS = {
  texto: { nome: 'Texto livre', c: [['texto', 'Texto', 'area'], ['fam', 'Fonte', ['Montserrat', 'Poppins', 'Roboto', 'Lora']], ['tam', 'Tamanho', 'num'], ['peso', 'Peso', ['400', '600', '700', '800', '900']], ['cor', 'Cor', 'cor'], ['fundo', 'Fundo', 'cor?'], ['contorno', 'Contorno', 'num'], ['corContorno', 'Cor do contorno', 'cor'], ['max', 'Largura máxima', 'num']] },
  headline: { nome: 'Headline em duas linhas', c: [['l1', 'Linha 1', 'txt'], ['l2', 'Linha 2', 'txt'], ['cor', 'Cor', ['verde', 'laranja', 'lilas']]] },
  headline_ads: { nome: 'Headline vermelha', c: [['texto', 'Texto', 'area'], ['tam', 'Tamanho', 'num'], ['cor', 'Cor', 'cor']] },
  label: { nome: 'Rótulo', c: [['texto', 'Texto', 'txt'], ['cor', 'Cor', 'cor?']] },
  card: { nome: 'Card de estudo', c: [['periodico', 'Periódico', 'txt'], ['cor', 'Cor', 'cor'], ['tipo', 'Tipo · instituição', 'txt'], ['titulo', 'Título', 'area'], ['autores', 'Autores', 'txt'], ['ref', 'Referência', 'txt']] },
  cta: { nome: 'CTA comentário', c: [['chamada', 'Chamada', 'txt'], ['palavra', 'Palavra', 'txt'], ['cor', 'Cor', 'cor?']] },
  destaque: { nome: 'Destaque YouTube', c: [['texto', 'Texto', 'txt']] },
  capitulo: { nome: 'Selo de capítulo', c: [['topo', 'Linha de cima', 'txt'], ['titulo', 'Título', 'area'], ['cor', 'Cor', 'cor']] },
  etiqueta: { nome: 'Etiqueta de imagem', c: [['texto', 'Texto', 'txt'], ['cor', 'Cor', 'cor']] },
  lista: { nome: 'Cartão de lista', c: [['sobre', 'Linha de cima', 'txt'], ['titulo', 'Título', 'txt'], ...[1, 2, 3, 4].flatMap(n => [['i' + n, 'Item ' + n, 'txt'], ['d' + n, 'Detalhe ' + n, 'area']]), ['cor', 'Cor', 'cor']] },
  inscreva: { nome: 'Inscreva-se', c: [] },
};
const cache = new Map();
export function grafico(g, dados) { const k = g + JSON.stringify(dados || {}); let c = cache.get(k); if (!c) { c = (D[g] || D.texto)(dados || {}); cache.set(k, c); if (cache.size > 300) cache.delete(cache.keys().next().value); } return c; }
export const limpaCache = () => cache.clear();
export async function carregaFontes() { const f = ['600 40px Montserrat', '700 40px Montserrat', '800 40px Montserrat', '900 40px Montserrat', '400 40px Montserrat', '500 40px Montserrat', '600 40px Poppins', '400 40px Roboto', '700 40px Roboto', '900 40px Roboto', '700 40px Lora']; await Promise.all(f.map(x => document.fonts.load(x).catch(() => { }))); limpaCache(); }
