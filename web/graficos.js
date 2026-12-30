// Gráficos editáveis, no mesmo desenho dos gfx.py das skills. Cada um vira um canvas em tamanho natural (com cache).
import { DESENHOS, CAMPOS_C, FONTES_C, ligaFotos } from './cinetico.js';
const med = globalThis.OffscreenCanvas ? new OffscreenCanvas(4, 4).getContext('2d') : null;   // no Node (perfil.js) só a lista de campos é usada
export const fonte = (tam, peso = 700, fam = 'Montserrat') => `${peso} ${tam}px "${fam}", ${fam === 'Lora' ? 'Georgia, serif' : 'Roboto, sans-serif'}`;
const larg = (t, f) => { med.font = f; return med.measureText(t).width; };
export function meio(c, t, x, y) { const m = c.measureText(t); c.fillText(t, x, y + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2); }
export function quebra(t, f, max) {
  const L = []; for (const par of String(t).split('\n')) { let cur = ''; for (const w of par.split(/\s+/)) { const n = (cur + ' ' + w).trim(); if (!cur || larg(n, f) <= max) cur = n; else { L.push(cur); cur = w; } } L.push(cur); } return L;
}
const tela = (w, h) => { const c = new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))); return [c, c.getContext('2d')]; };
const grad = (c, x, w, a, b) => { const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
export const CORES = { verde: ['#88a288', '#2c4431'], laranja: ['#f5ecdd', '#f4a62a'], lilas: ['#a88bc3', '#4d2d52'] };
const LAR = ['rgb(245,128,32)', 'rgb(255,170,70)'];

export const FOTOS = new Map();   // fotos usadas dentro dos gráficos, carregadas pelo app antes de desenhar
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
  // nome e especialidade: faixa abre da esquerda, nome sobe de trás dela. p: 0 fechado → 1 pronto
  lower(o = {}, p = 1) { return o.fundo ? D.nomeCartao(o, p) : D.nomeFaixa(o, p); },
  // nome em cartão, na mesma família do cartão de seguir: fundo claro, filete e fonte da marca
  nomeCartao({ nome = '', cargo = '', cor = '#e1306c', filete = '', fundo = '#ffffff', corNome = '#141414', fam = 'Montserrat', lado = 'centro', estilo = 'abre' }, p = 1) {
    const W = 1080, cab = (t, s, q, pe, fm) => { while (s > 18 && larg(t, fonte(s, pe, fm)) > q) s--; return s; }, s = cab(nome, 66, 860, 700, fam), q = cab(cargo, 37, 860, 600, 'Montserrat'), f1 = fonte(s, 700, fam), f2 = fonte(q, 600, 'Montserrat'), w = Math.max(larg(nome, f1), cargo ? larg(cargo, f2) : 0) + 100, A = cargo ? 188 : 124, M = 30, [c, x] = tela(W, A + 2 * M), x0 = lado === 'esquerda' ? 60 : (W - w) / 2, m = x0 + w / 2;
    const e = (a, b) => 1 - Math.pow(1 - Math.min(1, Math.max(0, (p - a) / (b - a))), 4), solto = estilo === 'sobe' || estilo === 'aparece', g = solto ? 1 : e(0, .62); x.globalAlpha = Math.min(1, solto ? e(0, .8) : p / .12); if (estilo === 'sobe') x.translate(0, 70 * (1 - e(0, 1)));
    const l = Math.max(A * .3, w * g), xb = lado === 'esquerda' && estilo === 'abre' ? x0 : m - l / 2, a0 = x.globalAlpha, cartao = () => { x.beginPath(); x.roundRect(xb, M, l, A, 40); }; x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 24; x.shadowOffsetY = 8; x.fillStyle = fundo; cartao(); x.fill(); x.restore(); x.save(); cartao(); x.clip();
    const n1 = solto ? 1 : e(.28, .85), n2 = solto ? 1 : e(.42, 1), fi = solto ? 1 : e(.35, .95); x.textAlign = 'center'; x.fillStyle = corNome; x.font = f1; x.globalAlpha = a0 * n1; meio(x, nome, m, M + (cargo ? 66 : A / 2) + 38 * (1 - n1)); if (cargo) { x.globalAlpha = a0; x.fillStyle = filete || cor; x.beginPath(); x.roundRect(m - 60 * fi, M + 109, 120 * fi, 5, 2.5); x.fill(); x.globalAlpha = a0 * n2; x.fillStyle = cor; x.font = f2; meio(x, cargo, m, M + 146 + 28 * (1 - n2)); } x.restore(); return c;
  },
  nomeFaixa({ nome = '', cargo = '', cor = '', filete = '', corNome = '#ffffff', fam = 'Roboto', lado = 'centro', estilo = 'abre' }, p = 1) {
    const W = 1080, e = (a, b) => 1 - Math.pow(1 - Math.min(1, Math.max(0, (p - a) / (b - a))), 3); let s = 88, q = 36; while (s > 34 && larg(nome, fonte(s, 700, fam)) > 940) s--; cargo = String(cargo).toUpperCase(); while (q > 20 && larg(cargo, fonte(q, 700, 'Roboto')) > 900) q--;
    const f1 = fonte(s, 700, fam), f2 = fonte(q, 700, 'Roboto'), wn = larg(nome, f1), wc = cargo ? larg(cargo, f2) + 56 : 0, w = Math.max(wn + 8, wc), H1 = Math.round(s * 1.12), [c, x] = tela(W, H1 + (cargo ? 78 : 12)), x0 = lado === 'esquerda' ? 60 : (W - w) / 2, m = x0 + w / 2, b = estilo === 'abre' || estilo === 'centro' ? e(0, .6) : 1, bX = estilo === 'centro' ? m - w * b / 2 : x0;
    if (b === 1 && p < 1 && (estilo === 'sobe' || estilo === 'aparece')) { x.globalAlpha = e(0, .8); if (estilo === 'sobe') x.translate(0, 70 * (1 - e(0, 1))); p = 1; }
    x.save(); x.beginPath(); x.rect(0, 0, W, H1 + 2); x.clip(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 10; x.shadowOffsetY = 3; x.fillStyle = corNome; x.font = f1; x.textAlign = lado === 'esquerda' ? 'left' : 'center'; meio(x, nome, lado === 'esquerda' ? x0 : m, H1 * .5 + (1 - e(.22, .85)) * H1 * 1.15); x.restore();
    x.fillStyle = cor || grad(x, x0, w, ...LAR); x.fillRect(bX, H1 + 4, w * b, cargo ? 62 : 8); if (cargo && filete) { x.fillStyle = filete; const f = e(.15, .75); x.fillRect(estilo === 'centro' ? m - w * f / 2 : x0, H1 + 61, w * f, 5); } if (cargo) { x.save(); x.beginPath(); x.rect(bX, H1 + 4, w * b, 62); x.clip(); x.globalAlpha *= e(.4, 1); x.fillStyle = '#fff'; x.font = f2; x.textAlign = 'center'; meio(x, cargo, m - 40 * (1 - e(.4, 1)), H1 + 36); x.restore(); } return c;
  },
  // cartão do perfil: a foto surge, o quadro se abre, nome e botão entram, o mouse clica e vira "Seguindo". u: segundos desde o início, r: segundos até o fim
  seguir({ nome = '', arroba = '', foto = '', clique = 1.9, cor = '#e1306c', fundo = '#ffffff', corNome = '#141414', anel = '', fam = 'Montserrat', vel = 1, dSai = .5, mouse = 'mostrar' }, u = -1, r = 9) {
    const W = 1080, H = 330, CX = 60, CY = 50, L = 960, A = 210, [c, x] = tela(W, H), so = u < 0; if (so) u = +clique - .05; const v = (+clique || 1.9) / 1.9, kv = Math.min(4, Math.max(.8, +vel || 1)), k = (a, b) => Math.min(1, Math.max(0, (u * kv / v - a) / (b - a))), kr = (a, b) => Math.min(1, Math.max(0, (u / v - a) / (b - a))), d = (a, b) => Math.min(1, Math.max(0, (u - +clique - a) / (b - a)));
    const sai = q => 1 - Math.pow(1 - q, 4), vai = q => q < .5 ? 8 * q ** 4 : 1 - Math.pow(-2 * q + 2, 4) / 2, mola = q => q <= 0 ? 0 : 1 + 2.2 * Math.pow(q - 1, 3) + 1.2 * Math.pow(q - 1, 2), S = Math.min(1, Math.max(0, r / Math.max(.05, +dSai || .5))), f = vai(S), g = vai(k(.3, .95)) * f, w = A + (L - A) * g, x0 = CX + (L - w) / 2, m = CY + A / 2, escS = mola(k(0, .5)) * (S < 1 ? .7 + .3 * f : 1);
    x.globalAlpha = Math.min(1, k(0, .12) * (S < 1 ? S * 2.2 : 1)); x.translate(W / 2, m); x.scale(escS, escS); x.translate(-W / 2, -m); x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 26; x.shadowOffsetY = 9; x.fillStyle = fundo; x.beginPath(); x.roundRect(x0, CY, w, A, 105 - 65 * g); x.fill(); x.restore();
    const bx = x0 + 105, by = m; x.fillStyle = anel || cor; x.beginPath(); x.arc(bx, by, 82, 0, 7); x.fill(); x.save(); x.beginPath(); x.arc(bx, by, 75, 0, 7); x.clip(); const im = FOTOS.get(foto);
    if (im) { const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, q = Math.min(iw, ih), z = 150 * (1.25 - .25 * sai(k(0, .9))); x.drawImage(im, (iw - q) / 2, (ih - q) * .3, q, q, bx - z / 2, by - z / 2, z, z); } else { x.fillStyle = '#d9d9de'; x.fillRect(bx - 75, by - 75, 150, 150); x.fillStyle = '#9a9aa3'; x.beginPath(); x.arc(bx, by - 18, 28, 0, 7); x.fill(); x.beginPath(); x.ellipse(bx, by + 62, 52, 48, 0, 0, 7); x.fill(); } x.restore();
    x.save(); x.beginPath(); x.roundRect(x0, CY, w, A, 105 - 65 * g); x.clip(); const tx = x0 + 212, a1 = x.globalAlpha, cab = (t, s, p, q, fm) => { while (s > 14 && larg(t, fonte(s, p, fm)) > q) s--; return fonte(s, p, fm); }, n1 = sai(k(.62, 1.1)) * f, n2 = sai(k(.74, 1.22)) * f;
    x.textAlign = 'left'; x.globalAlpha = a1 * n1; x.fillStyle = corNome; x.font = cab(nome, 44, 700, 450, fam); meio(x, nome, tx - 46 * (1 - n1), m - 21); x.globalAlpha = a1 * n2; x.fillStyle = corNome; x.globalAlpha *= .62; x.font = cab(arroba, 27, 500, 450, 'Montserrat'); meio(x, arroba, tx - 46 * (1 - n2), m + 27);
    const bX = x0 + w - 150, cq = u >= +clique, ap = Math.max(0, 1 - Math.abs(u - +clique) / .13), eb = mola(k(.9, 1.4)) * (1 - .1 * ap) * (cq ? 1 + .05 * Math.sin(Math.PI * d(.1, .45)) : 1) * f, tr = sai(d(0, .28)); x.globalAlpha = a1 * Math.min(1, k(.9, 1) * 1); x.translate(bX, m); x.scale(eb, eb);
    x.fillStyle = cor; x.beginPath(); x.roundRect(-120, -42, 240, 84, 24); x.fill(); if (cq) { x.save(); x.beginPath(); x.roundRect(-120, -42, 240, 84, 24); x.clip(); x.fillStyle = '#e4e4e6'; x.beginPath(); x.arc(38, 14, 175 * tr, 0, 7); x.fill(); x.restore(); }
    x.textAlign = 'center'; const a2 = x.globalAlpha; if (!cq || tr < .5) { x.globalAlpha = a2 * (cq ? 1 - tr * 2 : 1); x.fillStyle = '#fff'; x.font = fonte(36, 700); meio(x, 'Seguir', 0, 1); }
    if (cq) { const q = sai(d(.08, .4)); x.globalAlpha = a2 * q; x.fillStyle = x.strokeStyle = '#26262a'; x.font = fonte(32, 700); meio(x, 'Seguindo', 17, 1 + 14 * (1 - q)); const z = d(.18, .5); x.lineWidth = 6; x.lineCap = x.lineJoin = 'round'; if (z > 0) { x.beginPath(); x.moveTo(-96, 1); const z1 = Math.min(1, z / .4), z2 = Math.max(0, (z - .4) / .6); x.lineTo(-96 + 9 * z1, 1 + 9 * z1); if (z2) x.lineTo(-87 + 17 * z2, 10 - 20 * z2); x.stroke(); } } x.restore();
    const on = d(0, .6); if (cq && on < 1) { x.save(); x.globalAlpha = (1 - on) * .55 * f; x.strokeStyle = cor; x.lineWidth = 7 * (1 - on) + 1; x.beginPath(); const o = 26 * sai(on); x.roundRect(bX - 120 - o, m - 42 - o, 240 + 2 * o, 84 + 2 * o, 24 + o); x.stroke(); x.restore(); }
    const ch = vai(kr(1.05, 1.78)), fo = vai(d(.45, 1)), cx = bX + 38 + 190 * (1 - ch) + 120 * fo, cy = m + 14 + 150 * (1 - ch) + 130 * fo, em = 1 - .16 * ap; x.globalAlpha = (mouse === 'esconder' ? 0 : 1) * kr(1.05, 1.25) * (1 - d(.6, .95)) * f; if (x.globalAlpha > 0) { x.translate(cx - 18 * Math.sin(Math.PI * ch), cy); x.scale(em * 1.5, em * 1.5); x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 9; x.shadowOffsetY = 4; x.beginPath(); for (const [i, p] of [[0, 0], [0, 43], [10, 34], [17, 50], [25, 46.5], [18, 31], [31, 31]].entries()) i ? x.lineTo(...p) : x.moveTo(...p); x.closePath(); x.lineJoin = 'round'; x.fillStyle = '#111'; x.strokeStyle = '#fff'; x.lineWidth = 5; x.stroke(); x.shadowColor = 'transparent'; x.fill(); }
    return c;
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
  texto: { nome: 'Texto livre', c: [['texto', 'Texto', 'area'], ['fam', 'Fonte', ['Montserrat', 'Poppins', 'Roboto', 'Lora', 'Cormorant Garamond', 'DM Sans']], ['tam', 'Tamanho', 'num'], ['peso', 'Peso', ['400', '600', '700', '800', '900']], ['cor', 'Cor', 'cor'], ['fundo', 'Fundo', 'cor?'], ['contorno', 'Contorno', 'num'], ['corContorno', 'Cor do contorno', 'cor'], ['max', 'Largura máxima', 'num']] },
  headline: { nome: 'Headline em duas linhas', c: [['l1', 'Linha 1', 'txt'], ['l2', 'Linha 2', 'txt'], ['cor', 'Cor', ['verde', 'laranja', 'lilas']]] },
  headline_ads: { nome: 'Headline vermelha', c: [['texto', 'Texto', 'area'], ['tam', 'Tamanho', 'num'], ['cor', 'Cor', 'cor']] },
  label: { nome: 'Rótulo', c: [['texto', 'Texto', 'txt'], ['cor', 'Cor', 'cor?']] },
  card: { nome: 'Card de estudo', c: [['periodico', 'Periódico', 'txt'], ['cor', 'Cor', 'cor'], ['tipo', 'Tipo · instituição', 'txt'], ['titulo', 'Título', 'area'], ['autores', 'Autores', 'txt'], ['ref', 'Referência', 'txt']] },
  cta: { nome: 'CTA comentário', c: [['chamada', 'Chamada', 'txt'], ['palavra', 'Palavra', 'txt'], ['cor', 'Cor', 'cor?']] },
  destaque: { nome: 'Destaque YouTube', c: [['texto', 'Texto', 'txt']] },
  capitulo: { nome: 'Selo de capítulo', c: [['topo', 'Linha de cima', 'txt'], ['titulo', 'Título', 'area'], ['cor', 'Cor', 'cor']] },
  lower: { nome: 'Nome e especialidade', c: [['nome', 'Nome', 'txt'], ['cargo', 'Especialidade', 'txt'], ['fundo', 'Cartão', 'cor?'], ['cor', 'Cor da faixa', 'cor?'], ['filete', 'Filete', 'cor?'], ['corNome', 'Cor do nome', 'cor'], ['fam', 'Fonte', ['Roboto', 'Montserrat', 'Poppins', 'Lora']], ['lado', 'Alinhar', ['centro', 'esquerda']], ['estilo', 'Animação', ['abre', 'centro', 'sobe', 'aparece']], ['dEnt', 'Duração da entrada (s)', 'num'], ['dSai', 'Duração da saída (s)', 'num']] },
  seguir: { nome: 'Seguir o perfil', c: [['nome', 'Nome', 'txt'], ['arroba', '@ do perfil', 'txt'], ['foto', 'Foto', 'foto'], ['clique', 'Clique aos (s)', 'num'], ['vel', 'Velocidade da entrada', 'num'], ['dSai', 'Duração da saída (s)', 'num'], ['mouse', 'Mouse', ['mostrar', 'esconder']], ['cor', 'Cor do botão', 'cor'], ['fundo', 'Cor do cartão', 'cor'], ['corNome', 'Cor do nome', 'cor'], ['anel', 'Anel da foto', 'cor?'], ['fam', 'Fonte', ['Montserrat', 'Roboto', 'Poppins', 'Lora']]] },
  etiqueta: { nome: 'Etiqueta de imagem', c: [['texto', 'Texto', 'txt'], ['cor', 'Cor', 'cor']] },
  lista: { nome: 'Cartão de lista', c: [['sobre', 'Linha de cima', 'txt'], ['titulo', 'Título', 'txt'], ...[1, 2, 3, 4].flatMap(n => [['i' + n, 'Item ' + n, 'txt'], ['d' + n, 'Detalhe ' + n, 'area']]), ['cor', 'Cor', 'cor']] },
  inscreva: { nome: 'Inscreva-se', c: [] },
};
ligaFotos(FOTOS); Object.assign(D, DESENHOS); Object.assign(CAMPOS, CAMPOS_C);
const cache = new Map();
export function grafico(g, dados) { const k = g + JSON.stringify(dados || {}); let c = cache.get(k); if (!c) { c = (D[g] || D.texto)(dados || {}); cache.set(k, c); if (cache.size > 300) cache.delete(cache.keys().next().value); } return c; }
// gráfico que se monta na tela: desenha o estado do instante, sem guardar no cache
export const ANIMADOS = { lower: { ent: .75, sai: .45 }, seguir: { livre: true }, ...Object.fromEntries(Object.keys(DESENHOS).map(g => [g, { livre: true }])) };
export const graficoEm = (i, t) => { const A = ANIMADOS[i.g]; if (!A) return grafico(i.g, i.dados); if (A.livre) return D[i.g](i.dados || {}, Math.max(0, t - i.s) + 1 / 30, i.e - t); const p = Math.min(1, Math.max(0, Math.min((t - i.s + 1 / 30) / Math.max(.05, +(i.dados?.dEnt ?? A.ent)), (i.e - t) / Math.max(.05, +(i.dados?.dSai ?? A.sai))))); return p >= 1 ? grafico(i.g, i.dados) : D[i.g](i.dados || {}, p); };
export const limpaCache = () => cache.clear();
export async function carregaFontes() { const f = ['600 40px Montserrat', '700 40px Montserrat', '800 40px Montserrat', '900 40px Montserrat', '400 40px Montserrat', '500 40px Montserrat', '600 40px Poppins', '400 40px Roboto', '700 40px Roboto', '900 40px Roboto', '700 40px Lora', ...FONTES_C, '600 40px "Cormorant Garamond"', 'italic 600 40px "Cormorant Garamond"', '500 40px "DM Sans"']; await Promise.all(f.map(x => document.fonts.load(x).catch(() => { }))); limpaCache(); }
