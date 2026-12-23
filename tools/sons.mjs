// Gera os efeitos sonoros das transições do zero (síntese). uso: node tools/sons.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const R = 48000, N = Math.round(R * 1.3), TP = 2 * Math.PI, saida = path.join(path.dirname(fileURLToPath(import.meta.url)), '../web/sons'); let sem = 7;
const rnd = () => { sem = (sem * 1664525 + 1013904223) >>> 0; return sem / 2147483648 - 1; };
// filtro de estado variável: passa-banda (b) e passa-baixa (l) com frequência que muda no tempo
function ruido(freq, q = 1.2, baixa = false) { let l = 0, b = 0; const o = new Float32Array(N); for (let i = 0; i < N; i++) { const f = 2 * Math.sin(Math.PI * Math.min(freq(i / R), 7800) / (R * 2)); const x = rnd(); for (let k = 0; k < 2; k++) { const h = x - l - b / q; b += f * h; l += f * b; } o[i] = baixa ? l : b; } return o; }
const env = (t, c, a, d, p = 2) => t < c ? Math.exp(-Math.pow((c - t) / a, p)) : Math.exp(-Math.pow((t - c) / d, p));
const tom = (freq, amp) => { let f = 0; const o = new Float32Array(N); for (let i = 0; i < N; i++) { f += TP * freq(i / R) / R; o[i] = Math.sin(f) * amp(i / R); } return o; };
const vezes = (x, g) => x.map((v, i) => v * g(i / R)), soma = (...x) => x[0].map((_, i) => x.reduce((a, y) => a + y[i], 0));
const pan = (x, y, p) => { const L = new Float32Array(N), D = new Float32Array(N); for (let i = 0; i < N; i++) { const a = (p(i / R) + 1) * Math.PI / 4; L[i] = x[i] * Math.cos(a) + y[i] * .35; D[i] = x[i] * Math.sin(a) + y[i] * .35 * (i > 400 ? 1 : 0); } return [L, D]; };
function grava(nome, [L, D], pico = .8) {
  let m = 0; for (let i = 0; i < N; i++) { const f = Math.min(1, i / 480, (N - i) / 4800); L[i] *= f; D[i] *= f; m = Math.max(m, Math.abs(L[i]), Math.abs(D[i])); } const b = Buffer.alloc(44 + N * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + N * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(R, 24); b.writeUInt32LE(R * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) { b.writeInt16LE(Math.round(L[i] / m * pico * 32767), 44 + i * 4); b.writeInt16LE(Math.round(D[i] / m * pico * 32767), 46 + i * 4); } fs.writeFileSync(path.join(saida, nome + '.wav'), b);
}
const arco = (base, topo, c = .5, l = .17) => t => base + (topo - base) * Math.exp(-Math.pow((t - c) / l, 2));
const whoosh = (base = 260, topo = 3000, a = .2, d = .2) => soma(vezes(ruido(arco(base, topo)), t => env(t, .5, a, d, 1.6)), vezes(ruido(arco(120, 700), 1, true), t => .5 * env(t, .5, a * 1.1, d * 1.2, 1.6)));
const sub = (f0, f1, amp, d = .16) => tom(t => t < .5 ? f0 : f1 + (f0 - f1) * Math.exp(-(t - .5) / .05), t => t < .5 ? 0 : amp * Math.min(1, (t - .5) / .004) * Math.exp(-(t - .5) / d));
fs.mkdirSync(saida, { recursive: true });
const E = t => Math.tanh((t - .5) * 9);
grava('whoosh', pan(whoosh(), whoosh(300, 2600), () => 0)); grava('whoosh-esq', pan(whoosh(), whoosh(300, 2600), t => -.85 * E(t))); grava('whoosh-dir', pan(whoosh(), whoosh(300, 2600), t => .85 * E(t)));
const zi = () => vezes(ruido(t => t < .5 ? 220 + 4200 * Math.pow(t / .5, 3) : 900 * Math.exp(-(t - .5) * 6) + 160, 1.1), t => env(t, .49, .24, .1, 1.5)); grava('zoom-in', pan(soma(zi(), sub(130, 46, .5)), zi(), () => 0));
const zo = () => vezes(ruido(t => t < .44 ? 700 : 240 + 4300 * Math.exp(-(t - .44) * 7), 1.1), t => env(t, .47, .08, .28, 1.4)); grava('zoom-out', pan(soma(zo(), sub(110, 52, .3)), zo(), () => 0));
const gi = () => vezes(whoosh(240, 2600, .24, .26), t => .55 + .45 * Math.sin(TP * (5 * t + 7 * t * t))); grava('giro', pan(gi(), gi(), t => Math.sin(TP * 2.6 * (t - .5)) * .8));
grava('suave', pan(whoosh(160, 1100, .26, .3), whoosh(180, 1000, .26, .3), () => 0), .6);
const im = () => vezes(ruido(t => 3000 * Math.exp(-Math.max(0, t - .5) * 16) + 120, .9, true), t => t < .5 ? .1 * env(t, .5, .12, 1) : Math.exp(-(t - .5) / .1)); grava('impacto', pan(soma(im(), sub(150, 42, 1.5, .26)), im(), () => 0), .85);
const passos = (n, s) => { const v = Array.from({ length: n }, () => rnd()); return t => v[Math.min(n - 1, Math.max(0, Math.floor((t - .3) * s)))]; };
const gl = (forca, s) => { const f = passos(40, s), g = passos(40, s * 1.3); let seg = 0; const o = new Float32Array(N); let ph = 0; for (let i = 0; i < N; i++) { const t = i / R; ph += (500 + 1700 * Math.abs(f(t))) / R; if (i % 9 === 0) seg = rnd(); const x = f(t) > 0 ? (ph % 1 < .5 ? .5 : -.5) : seg; o[i] = x * (g(t) > -.15 ? 1 : 0) * (Math.abs(t - .5) < .2 * forca ? 1 : 0) * env(t, .5, .16, .16); } let l = 0; return o.map(x => l += (x - l) * .5); };
grava('glitch', pan(gl(1, 34), gl(1, 41), t => Math.sin(t * 90) * .6), .6); grava('glitch-leve', pan(soma(gl(.6, 40), whoosh(300, 2400, .14, .16).map(x => x * .5)), gl(.6, 47), () => 0), .5);
const fl = () => vezes(ruido(t => 5200 - 2600 * Math.max(0, t - .5), .8), t => t < .5 ? .5 * env(t, .5, .1, 1) : Math.exp(-(t - .5) / .12)); grava('flash', pan(soma(fl(), sub(180, 60, .35, .1)), fl(), () => 0), .7);
const br = k => soma(...[1318, 1760, 2217, 2637, 3520].map((f, j) => tom(t => f * k * (1 + .002 * Math.sin(TP * 5 * t + j)), t => .07 * env(t, .5 + j * .035, .22, .32)))); grava('brilho', pan(soma(br(1), whoosh(300, 1500, .3, .34).map(x => x * .35)), br(1.003), t => .5 * E(t)), .5);
const el = tom(t => 210 + 150 * Math.exp(-Math.max(0, t - .5) * 5) * Math.cos(TP * 8.5 * Math.max(0, t - .5)), t => t < .48 ? 0 : Math.min(1, (t - .48) / .015) * Math.exp(-(t - .48) / .2)); grava('elastico', pan(soma(el, whoosh(300, 1600, .1, .08).map(x => x * .6)), el.map(x => x * .6), () => 0), .6);
const on = () => vezes(ruido(t => 500 + 380 * Math.sin(TP * 6 * t) + 900 * env(t, .5, .2, .25), 2.6), t => env(t, .5, .26, .32)); grava('onda', pan(on(), on(), t => Math.sin(TP * 1.8 * t) * .5), .65);
grava('grave', pan(soma(sub(70, 34, 1, .34), vezes(ruido(arco(70, 320), 1, true), t => .7 * env(t, .5, .28, .3))), vezes(ruido(arco(70, 300), 1, true), t => .5 * env(t, .5, .28, .3)), () => 0), .8);
