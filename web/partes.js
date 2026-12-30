// Cortes do vídeo principal. P.base.partes = [[quadro inicial, quadro final], …] do vídeo-base, na ordem em que tocam; sem partes, toca inteiro.
// Um pedaço [0, n, 'v'] é um vazio de n quadros: tela preta, sem voz.
// P.base.extras = trechos trazidos de outros arquivos; ficam no fim do vídeo-base, a partir do quadro extras[0].q.
// Um pedaço pode ter ajustes próprios: [ini, fim, null, { z: zoom, x, y: deslocamento em pontos da tela, cor, vol: volume da voz }].
// O arquivo nunca é alterado: prévia, exportação e som usam este mapa.
const com = (p, a, b) => p[3] ? [a, b, null, { ...p[3] }] : [a, b];
export function enquadreEm(P, t) { let s = 0; const L = P.base.partes || []; for (let i = 0; i < L.length; i++) { s += (L[i][1] - L[i][0]) / P.fps; if (t < s - 1e-4 || i === L.length - 1) return L[i][3] || null; } return null; }
// muda o enquadramento dos pedaços I; f recebe { z, x, y } e altera
export function enquadra(P, durFonte, I, f) { const L = P.base.partes?.length ? P.base.partes : P.base.partes = [[0, Math.round(durFonte * P.fps)]]; for (const i of I) { const p = L[i]; if (!p || p[2] === 'v') continue; const q = { z: 1, x: 0, y: 0, ...p[3] }; f(q); L[i] = Math.abs(q.z - 1) < 1e-4 && !q.x && !q.y && !q.cor && (q.vol ?? 1) === 1 ? [p[0], p[1]] : [p[0], p[1], null, q]; } }
// emendas do vídeo-base (segs) que ainda estão dentro de um pedaço; separa = true divide nelas, sem mudar o que toca
export function cortesDaBase(P, durFonte, separa) {
  const C = []; let q = 0; for (const s of P.base.segs || []) C.push(q += s[1]); C.pop(); let n = 0; const L = P.base.partes?.length ? P.base.partes : [[0, Math.round(durFonte * P.fps)]], N = [];
  for (const p of L) { if (p[2] === 'v') { N.push(p); continue; } let a = p[0]; for (const c of C) if (c > a && c < p[1]) { N.push(com(p, a, c)); a = c; n++; } N.push(com(p, a, p[1])); }
  if (separa) P.base.partes = N; return n;
}
export function pedacos(P, durFonte) {          // [{ i, a, b (segundos no arquivo), s, e (segundos na timeline) }]
  const L = P.base.partes; if (!L?.length) return [{ i: 0, a: 0, b: durFonte, s: 0, e: durFonte }];
  let t = 0; const X = P.base.extras?.[0]?.q ?? Infinity; return L.map(([x, y, v, aj], i) => { const a = x / P.fps, b = x >= X ? y / P.fps : Math.min(y / P.fps, durFonte), o = { i, a, b, s: t / P.fps, e: t / P.fps + b - a, v: v === 'v' }; if ((aj?.vol ?? 1) !== 1) o.vol = aj.vol; t += y - x; return o; });
}
export const duracao = (P, durFonte) => pedacos(P, durFonte).at(-1).e;
// instante da timeline → instante no arquivo
export function naFonte(P, t) { const L = P.base.partes; if (!L?.length) return t; let s = 0; for (let i = 0; i < L.length; i++) { const d = (L[i][1] - L[i][0]) / P.fps; if (t < s + d - 1e-4 || i === L.length - 1) return L[i][0] / P.fps + Math.max(0, t - s); s += d; } }
export function divideBase(P, durFonte, t) {     // corta no quadro t; devolve o índice do pedaço da direita, ou -1 se ali já é um corte
  const L = P.base.partes?.length ? P.base.partes.map(x => [...x]) : [[0, Math.round(durFonte * P.fps)]], q = Math.round(t * P.fps); let s = 0;
  for (let i = 0; i < L.length; i++) { const [a, b, v] = L[i], k = q - s; if (k > 0 && k < b - a) { L.splice(i, 1, ...(v ? [[0, k, v], [0, b - a - k, v]] : [com(L[i], a, a + k), com(L[i], a + k, b)])); P.base.partes = L; return i + 1; } s += b - a; } return -1;
}
// tira um pedaço, fecha o espaço e puxa o que vem depois
export function tiraParte(P, durFonte, i) {
  const p = pedacos(P, durFonte)[i], r = v => +v.toFixed(4), a = p.s, b = p.e, D = b - a, u = .5 / P.fps, n = t => t <= a ? t : t >= b ? r(t - D) : r(a);
  P.base.partes = P.base.partes.filter((_, k) => k !== i);
  for (const l of ['itens', 'legendas', 'camera', 'audios']) P[l] = P[l].filter(o => {
    const s = o.s, e = o.e; if (s >= a - u && e <= b + u) return false; o.s = n(s); o.e = n(e); if (s > a + u && s < b - u && l !== 'legendas') {      // perdeu o começo
      const d = b - s; if (o.tipo === 'video' || l === 'audios') o.in = r((o.in || 0) + d * (o.vel || 1)); if (o.k) o.k = aparaChaves(o.k, d);
    } return o.e - o.s > (l === 'legendas' ? .08 : u);
  });
  P.frases = (P.frases || []).map(([s, e, ...x]) => [n(s), n(e), ...x]).filter(f => f[1] - f[0] > .08);
  P.transicoes = P.transicoes.filter(t => t.t < a + u || t.t > b - u).map(t => (t.t = n(t.t), t));
  if (P.auto.trocas) { const T = []; for (const [t, q] of P.auto.trocas) { const x = n(t); if (T.length && Math.abs(T.at(-1)[0] - x) < 1e-3) T.at(-1)[1] = q; else T.push([x, q]); } P.auto.trocas = T; }
}
const aparaChaves = (K, d) => { const ant = K.findLast(k => k.t <= d), dep = K.filter(k => k.t > d).map(k => ({ ...k, t: k.t - d })); return ant ? [{ ...ant, t: 0 }, ...dep] : dep; };

// ---------- mover, esticar e trocar pedaços ----------
export const vazioEm = (P, t) => { let s = 0; for (const [x, y, v] of P.base.partes || []) { s += (y - x) / P.fps; if (t < s - 1e-4) return v === 'v'; } return false; };
const listas = ['itens', 'legendas', 'camera', 'audios'], r4 = v => +v.toFixed(4);
const vazios = (n, N) => { const o = []; for (; n > 0; n -= N) o.push({ p: [0, Math.min(n, N), 'v'] }); return o; };
const semTrocaRepetida = T => { const o = []; for (const [t, q] of T.sort((a, b) => a[0] - b[0])) { if (o.length && Math.abs(o.at(-1)[0] - t) < 1e-3) o.at(-1)[1] = q; else o.push([r4(t), q]); } return o.filter((x, i) => !i || x[1] !== o[i - 1][1]); };
// onde o pedaço i vai parar se for solto com o começo em t e o ponteiro em tp. Devolve { modo, marca, nova } ou null se nada muda
//   livre: cabe num espaço vazio (ou depois do fim) · empurra: abre um espaço antes dele · ordem: troca de lugar com os outros
export function planoMover(P, durFonte, i, t, tp) {
  const F = P.fps, N = Math.round(durFonte * F), L = P.base.partes?.length ? P.base.partes : [[0, N]]; let q = 0; const O = L.map((p, k) => { const o = { de: k, p, s: q, n: p[1] - p[0], v: p[2] === 'v' }; q += o.n; return o; });
  const eu = O[i], fim = q, ts = Math.max(0, Math.round(t * F)), qp = Math.floor(tp * F), ocup = O.filter(o => o !== eu && !o.v), limpa = X => { while (X.at(-1)?.p[2] === 'v') X.pop(); return X; };
  const solto = s => { const X = []; let c = 0; for (const o of [...ocup, { ...eu, s }].sort((a, b) => a.s - b.s)) { X.push(...vazios(o.s - c, N), { de: o.de, p: o.p }); c = o.s + o.n; } return { modo: 'livre', marca: s / F, nova: X }; };
  if (ts === eu.s) return null; if (!ocup.some(o => ts < o.s + o.n && ts + eu.n > o.s)) return solto(ts);
  const j = O.findIndex(o => qp >= o.s && qp < o.s + o.n), sobre = O[j < 0 ? (qp < 0 ? 0 : O.length - 1) : j];
  if (sobre === eu) {
    if (ts < eu.s) { let g = i; while (g > 0 && O[g - 1].v) g--; return O[g].s < eu.s ? solto(O[g].s) : null; }
    let d = ts - eu.s, sobra = d; const X = O.map(o => ({ de: o.de, p: o.p })); for (let k = i + 1; k < X.length && O[k].v && sobra > 0;) { const n = O[k].n, u = Math.min(n, sobra); sobra -= u; X[k] = n > u ? { de: k, p: [0, n - u, 'v'] } : null; k++; }
    X.splice(i, 0, ...vazios(d, N)); return { modo: 'empurra', marca: ts / F, nova: limpa(X.filter(Boolean)) };
  }
  const dep = !sobre.v && qp >= sobre.s + sobre.n / 2, X = O.filter(o => o !== eu); let k = X.indexOf(sobre) + (dep ? 1 : 0); if (k === i) return null;
  X.splice(k, 0, eu); return { modo: 'ordem', marca: (sobre.s + (dep ? sobre.n : 0)) / F, nova: limpa(X.map(o => ({ de: o.de, p: o.p }))), fim };
}
// aplica o plano. leva: o que está em cima de cada pedaço (legenda, insert, câmera, som) anda junto com ele
export function rearranja(P, durFonte, nova, leva = true) {
  const O = pedacos(P, durFonte), u = .5 / P.fps, D = new Map(); let q = 0; for (const { de, p } of nova) { if (de != null) D.set(de, q / P.fps - O[de].s); q += p[1] - p[0]; } const fim = q / P.fps;
  const passo = (s, e, solto) => { const T = O.map(o => [D.get(o.i), Math.min(e, o.e) - Math.max(s, o.s)]).filter(x => x[0] != null && x[1] > u); if (!T.length) return 0; if (T.every(x => Math.abs(x[0] - T[0][0]) < 1e-6)) return T[0][0]; if (solto || e - s > O.at(-1).e * .4) return 0; const m = T.reduce((a, b) => b[1] > a[1] ? b : a); return m[1] > (e - s) * .5 ? m[0] : 0; };
  const est = t => { let v = 0; for (const [a, b] of P.auto.trocas || []) if (a <= t + 1e-3) v = b; return v; };
  if (leva) {
    if (P.auto.trocas) { const T = []; for (const o of O) if (D.has(o.i)) { T.push([o.s + D.get(o.i), est(o.s)]); for (const [t, v] of P.auto.trocas) if (t > o.s + 1e-3 && t < o.e - 1e-3) T.push([t + D.get(o.i), v]); } P.auto.trocas = semTrocaRepetida(T); }
    for (const l of listas) for (const o of P[l]) { const d = passo(o.s, o.e, l === 'audios'); if (d) { o.s = r4(o.s + d); o.e = r4(o.e + d); } }
    P.frases = (P.frases || []).map(([s, e, ...x]) => { const d = passo(s, e); return [r4(s + d), r4(e + d), ...x]; }).sort((a, b) => a[0] - b[0]);
    for (const t of P.transicoes) { const o = O.find(o => t.t >= o.s - u && t.t < o.e - u) || O.at(-1); t.t = r4(t.t + (D.get(o.i) || 0)); }
  }
  P.base.partes = nova.map(x => x.p); cabe(P, fim);
}
const cabe = (P, fim) => { for (const l of listas) P[l] = P[l].filter(o => { if (o.s < 0) { o.e = r4(o.e - o.s); o.s = 0; } o.e = Math.min(o.e, r4(fim)); return o.e - o.s > .5 / P.fps; }); P.transicoes = P.transicoes.filter(t => t.t < fim); };
// põe o pedaço novo ([quadro ini, quadro fim] do vídeo-base) no lugar de a..b da timeline; com a = b, só insere. O resto acompanha a diferença de duração
export function trocaTrecho(P, durFonte, a, b, novo, tiraLeg) {
  const F = P.fps, u = .5 / F; if (!P.base.partes?.length) P.base.partes = [[0, Math.round(durFonte * F)]]; divideBase(P, durFonte, a); if (b > a + u) divideBase(P, durFonte, b);
  const O = pedacos(P, durFonte), i = O.findIndex(o => o.s >= a - u), k = i < 0 ? O.length : i, n = O.filter(o => o.s >= a - u && o.e <= b + u).length, D = b - a, D2 = (novo[1] - novo[0]) / F, m = D2 - D;
  const ini = t => t >= b - u ? r4(t + m) : t <= a + u ? t : r4(a + (t - a) * D2 / D), fim = t => D > u ? (t >= b - u ? r4(t + m) : t <= a + u ? t : r4(a + (t - a) * D2 / D)) : t > a + u ? r4(t + m) : t;
  if (tiraLeg) P.legendas = P.legendas.filter(o => (o.s + o.e) / 2 <= a || (o.s + o.e) / 2 >= b);
  if (Math.abs(m) < 1e-6) { P.base.partes.splice(k, n, novo); return k; }
  for (const l of listas) for (const o of P[l]) { const s = ini(o.s), e = fim(o.e); if (o.k) for (const x of o.k) x.t = r4(Math.max(0, Math.min(e - s, ini(o.s + x.t) - s))); o.s = s; o.e = e; }
  P.frases = (P.frases || []).map(([s, e, ...x]) => [ini(s), fim(e), ...x]); for (const t of P.transicoes) t.t = ini(t.t); if (P.auto.trocas) P.auto.trocas = semTrocaRepetida(P.auto.trocas.map(([t, v]) => [t <= 1e-3 ? 0 : ini(t), v]));
  P.base.partes.splice(k, n, novo); return k;
}
// puxa a borda de um pedaço: d em quadros, positivo = pedaço maior (recupera o que tinha sido cortado). Devolve o índice do pedaço
export function esticaParte(P, durFonte, i, lado, d) {
  if (!P.base.partes?.length) P.base.partes = [[0, Math.round(durFonte * P.fps)]]; const eu = P.base.partes[i], [x, y, v] = eu, p = pedacos(P, durFonte)[i], [mi, ma] = limites(P, durFonte, i); d = Math.round(d);
  if (d > 0) { d = Math.min(d, v ? Math.round(durFonte * P.fps) - y : lado === 's' ? x - mi : ma - y); if (d <= 0) return i; const t = lado === 's' ? p.s : p.e, k = trocaTrecho(P, durFonte, t, t, v ? [0, d, 'v'] : lado === 's' ? [x - d, x] : [y, y + d]), a = Math.min(k, lado === 's' ? k : k - 1); P.base.partes.splice(a, 2, v ? [0, y + d, 'v'] : lado === 's' ? com(eu, x - d, y) : com(eu, x, y + d)); return a; }
  d = Math.min(-d, y - x - 1); if (d <= 0) return i; const k = divideBase(P, durFonte, lado === 's' ? p.s + d / P.fps : p.e - d / P.fps); tiraParte(P, durFonte, lado === 's' ? k - 1 : k); return i;
}
// até onde as bordas do pedaço podem ir no arquivo
export function limites(P, durFonte, i) { const x = P.base.partes?.[i]?.[0] ?? 0, e = (P.base.extras || []).find(o => x >= o.q && x < o.q + o.n); return e ? [e.q, e.q + e.n] : [0, Math.round(durFonte * P.fps)]; }
