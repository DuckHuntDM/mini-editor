// Estabilização: transforma o movimento medido (tools/estabiliza.py) em uma correção por quadro.
// Tudo na posição do vídeo-base, em 1080 de largura (1920 se deitado). A correção vem antes da câmera, então o "Seguir o rosto" já trabalha na imagem firme.
const CX = P => P.w < P.h ? [540, 540 * P.h / P.w] : [960, 960 * P.h / P.w];
// zoom que falta para a borda não aparecer com a correção q = [x, y, giro, escala em log]
export function precisa(q, cx, cy) { const s = Math.exp(q[3]), c = Math.cos(q[2]), n = Math.sin(q[2]), a = Math.abs(n), rx = Math.abs(c * q[0] + n * q[1]), ry = Math.abs(-n * q[0] + c * q[1]), y = Math.min((s * cx - rx) / (cx * c + cy * a), (s * cy - ry) / (cy * c + cx * a)); return y > .2 ? Math.max(1, 1 / y) : 5; }
// média suave que não puxa as pontas: fora do trecho, o caminho continua espelhado
function suave(X, a, b, g) { const n = b - a, r = Math.ceil(g * 3), K = Array.from({ length: r + 1 }, (_, i) => Math.exp(-.5 * (i / g) ** 2)), S = K.reduce((s, x, i) => s + (i ? 2 * x : x), 0), o = new Float64Array(n), f = i => { let v = 0, sg = 1, m = i; for (let c = 0; (m < 0 || m >= n) && c < 60; c++) { const e = m < 0 ? 0 : n - 1; v += sg * 2 * X[a + e]; sg = -sg; m = 2 * e - m; } return v + sg * X[a + Math.min(n - 1, Math.max(0, m))]; }; for (let i = 0; i < n; i++) { let s = X[a + i] * K[0]; for (let j = 1; j <= r; j++) s += (f(i - j) + f(i + j)) * K[j]; o[i] = s / S; } return o; }
const guard = new WeakMap();
// → { q: correção de cada quadro, z: zoom igual no trecho todo }
export function correcao(P, S, b) {
  const suav = b.suav ?? 1, max = Math.max(1, b.corte ?? 1.15), k = [suav, max, b.modo || '', b.giro === false, P.w, P.h].join(), v = guard.get(S); if (v?.k === k) return v.r;
  const n = S.m.length, [cx, cy] = CX(P), F = [0, 1, 2, 3].map(e => { const x = new Float64Array(n); for (let i = 1; i < n; i++) x[i] = x[i - 1] + S.m[i][e]; return x; }), Q = Array.from({ length: n }, () => [0, 0, 0, 0]), C = [0, ...S.c, n];
  for (let c = 0; c + 1 < C.length; c++) { const [a, z] = [C[c], C[c + 1]]; if (z - a < 2) continue; for (let e = 0; e < 4; e++) { if (b.giro === false && e === 2) continue; const X = F[e]; let s; if (b.modo === 'parada') { const o = Array.from(X.slice(a, z)).sort((p, q) => p - q), m = o[o.length >> 1]; s = { get: () => m }; } else { const o = suave(X, a, z, Math.max(1, suav * P.fps / 2)); s = { get: i => o[i] }; } for (let i = a; i < z; i++) Q[i][e] = s.get(i - a) - X[i]; } }
  const N = Q.map(q => precisa(q, cx, cy)), o = [...N].sort((p, q) => p - q), z = Math.min(max, o[Math.min(n - 1, Math.floor(n * .99))] || 1), G = new Float64Array(n).fill(1);
  for (let i = 0; i < n; i++) if (N[i] > z) { let a = 0, c = 1; for (let j = 0; j < 12; j++) { const m = (a + c) / 2; precisa(Q[i].map(x => x * m), cx, cy) <= z ? a = m : c = m; } G[i] = a; }
  if (G.some(x => x < 1)) for (let c = 0; c + 1 < C.length; c++) {              // onde não cabe, a força diminui aos poucos em vez de travar na borda
    const [a, e] = [C[c], C[c + 1]], r = 12, m = new Float64Array(e - a); for (let i = a; i < e; i++) { let x = 1; for (let j = Math.max(a, i - r); j <= Math.min(e - 1, i + r); j++) x = Math.min(x, G[j]); m[i - a] = x; } for (let i = a; i < e; i++) { let s = 0, w = 0; for (let j = Math.max(a, i - r); j <= Math.min(e - 1, i + r); j++) { s += m[j - a]; w++; } Q[i] = Q[i].map(x => x * s / w); }
  }
  const r = { q: Q, z }; guard.set(S, { k, r }); return r;
}
// estado no instante: f = quadro do vídeo-base, w = peso (entrada e saída). Devolve { a: [m11, m12, m21, m22, x, y] em pixels do projeto } ou null
export function matriz(P, T, b, f, w = 1) {
  const S = T?.find(s => f >= s.q - .5 && f < s.q + s.n - .5); if (!S || !(w > 0)) return null; const { q, z } = correcao(P, S, b), [cx, cy] = CX(P), c = q[Math.min(q.length - 1, Math.max(0, Math.round(f - S.q)))].map(x => x * w), k = P.w / (P.w < P.h ? 1080 : 1920), Z = Math.max(1 + (z - 1) * w, precisa(c, cx, cy)) * 1.0005, e = Z * Math.exp(c[3]), m = Math.cos(c[2]) * e, n = Math.sin(c[2]) * e, X = cx * k, Y = cy * k;
  return [m, n, -n, m, X + Z * c[0] * k - m * X + n * Y, Y + Z * c[1] * k - n * X - m * Y];
}
export const ponto = (M, [x, y]) => M ? [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]] : [x, y];
