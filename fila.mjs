// Fila de exportação: um projeto por vez, na ordem escolhida, em segundo plano (render.mjs). A lista fica guardada em fila.json.
import fs from 'node:fs'; import fsp from 'node:fs/promises'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process';
import { FORMATOS, limpa, estima } from './web/formatos.js';
export function criaFila({ aqui, porta, info, cli, solta, erro }) {
  const F = path.join(aqui, 'fila.json'), render = path.join(aqui, 'render.mjs'); let L = [], H = {}, on = false, laco = false, filho = null, gr = Promise.resolve();
  try { const j = JSON.parse(fs.readFileSync(F, 'utf8')); L = j.itens || []; H = j.reais2 || {}; for (const i of L) if (i.estado === 'rodando') { i.estado = 'espera'; i.f = 0; } } catch { }
  const grava = () => gr = gr.then(async () => { await fsp.writeFile(F + '.tmp', JSON.stringify({ itens: L.map(({ f, ficha, ...i }) => i), reais2: H })); await fsp.rename(F + '.tmp', F); }).catch(e => console.error('fila: ' + e.message));
  const med = f => { const v = [...(H[f] || [])].sort((a, b) => a - b); return v.length ? v[v.length >> 1] : FORMATOS[f].tip || 1; }, est = i => estima(i, i.dur, i.w, i.h, i.fps, med(i.fmt));
  const pega = id => L.find(i => i.id === id) || (() => { throw new erro('Este item não está mais na fila', 404); })();
  async function roda(i) {
    const perfil = await fsp.mkdtemp(path.join(os.tmpdir(), 'mini-editor-')); i.ficha = crypto.randomUUID(); i.estado = 'rodando'; i.f = 0; i.erro = i.saida = null; i.ini = Date.now(); grava(); let tx = '', er = '';
    const c = filho = spawn(process.execPath, [render, i.dir], { env: { ...process.env, PORT: String(porta), FICHA: i.ficha, PERFIL: perfil, SAIDA: JSON.stringify(limpa(i)) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); c.stdout.on('data', d => tx += d); c.stderr.on('data', d => er += d);
    const cod = await new Promise(r => { c.on('close', r); c.on('error', e => { er += e.message; r(1); }); }); filho = null; await solta(i.ficha); await fsp.rm(perfil, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => { });
    if (i.volta) { delete i.volta; i.estado = 'espera'; i.f = 0; grava(); return; }
    const s = tx.trim().split('\n').at(-1)?.trim(); if (cod === 0 && s && fs.existsSync(s)) { i.estado = 'pronto'; i.saida = s; i.mb = fs.statSync(s).size / 1e6; i.levou = (Date.now() - i.ini) / 1000; const e = estima(i, i.dur, i.w, i.h, i.fps, 1); if (!FORMATOS[i.fmt].som && i.dur > 5 && e) (H[i.fmt] ||= []).push(+(i.mb / e).toFixed(3)), H[i.fmt] = H[i.fmt].slice(-7); }
    else { i.estado = 'erro'; i.erro = (er.match(/ERRO: (.*)/)?.[1] || er.trim().split('\n').at(-1) || 'Parou sem dizer o motivo').slice(0, 300); }
    grava();
  }
  async function anda() { on = true; if (laco) return; laco = true; try { for (let i; on && (i = L.find(x => x.estado === 'espera'));) await roda(i); } finally { on = laco = false; } }
  // encerra só o que esta fila abriu (o render e o navegador invisível dele)
  function mata() { if (!filho) return; const p = filho.pid; if (process.platform === 'win32') spawn('taskkill', ['/PID', String(p), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else filho.kill(); }
  process.on('exit', () => { try { filho?.kill(); } catch { } });
  const ver = () => ({ on, itens: L.map(({ ficha, ...i }) => ({ ...i, est: est(i), f: i.estado === 'rodando' ? cli.get(ficha)?.f || 0 : 0 })), ajuste: Object.fromEntries(Object.keys(FORMATOS).map(f => [f, med(f)])) });
  const A = {
    async poe({ dirs = [], ...o }) { const n = []; for (const d of dirs) { const v = await info(d); n.push({ id: crypto.randomUUID().slice(0, 8), dir: d, ...v, ...limpa(o), estado: 'espera' }); } L.push(...n); },
    muda({ id, ...o }) { const i = pega(id); if (i.estado === 'rodando') throw new erro('Este vídeo já está exportando'); const t = o.fmt && o.fmt !== i.fmt; Object.assign(i, limpa({ fmt: i.fmt, mbps: t ? 0 : i.mbps, alt: i.alt, ...o })); if (i.estado !== 'espera') { i.estado = 'espera'; delete i.saida; delete i.erro; delete i.mb; } },
    tira({ id }) { const i = pega(id); L = L.filter(x => x !== i); if (i.estado === 'rodando') { i.volta = 1; mata(); } },
    ordem({ ids }) { const m = new Map(ids.map((x, n) => [x, n])); L = L.map((x, n) => [m.get(x.id) ?? 1e6 + n, x]).sort((a, b) => a[0] - b[0]).map(x => x[1]); },
    denovo({ id }) { const i = pega(id); if (i.estado !== 'rodando') { i.estado = 'espera'; delete i.erro; delete i.saida; delete i.mb; } },
    async comeca() { for (const i of L) if (i.estado === 'espera') Object.assign(i, await info(i.dir).catch(() => ({}))); anda(); },
    para() { on = false; const i = L.find(x => x.estado === 'rodando'); if (i) { i.volta = 1; mata(); } },
    limpa() { L = L.filter(i => i.estado !== 'pronto'); },
  };
  return { ver, async faz(o) { if (!Object.hasOwn(A, o.acao)) throw new erro('Ação desconhecida'); await A[o.acao](o); grava(); return ver(); } };
}
