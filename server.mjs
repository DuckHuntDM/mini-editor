// Mini Editor — servidor local (só 127.0.0.1). Node puro + ffmpeg.
import * as epid from './epidemic.mjs'; import * as skills from './skills.mjs'; import { sonsDasTransicoes } from './web/sons.js'; import { pedacos, duracao } from './web/partes.js';
import { criaFila } from './fila.mjs'; import { limpa as limpaSaida, FORMATOS } from './web/formatos.js';
import { criaFeedback } from './feedback.mjs'; import { criaAtualizador } from './atualiza.mjs';
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
if (!fs.existsSync(path.join(AQUI, 'config.json'))) fs.copyFileSync(path.join(AQUI, 'config.exemplo.json'), path.join(AQUI, 'config.json'));
const CFG = JSON.parse(fs.readFileSync(path.join(AQUI, 'config.json'), 'utf8'));
const PORTA = Number(process.env.PORT || CFG.porta || 4680);
const CACHE = path.join(AQUI, 'cache');
fs.mkdirSync(CACHE, { recursive: true });
const RAIZES = [...CFG.raizes, ...(process.env.RAIZ_EXTRA ? [process.env.RAIZ_EXTRA] : [])].map(r => path.resolve(r.replace(/^~(?=[\\/]|$)/, os.homedir())));
const VID = /\.(mp4|mov|webm|mkv|m4v)$/i, IMG = /\.(png|jpe?g|webp|gif|avif)$/i, AUD = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.ttf': 'font/ttf' };

class Erro extends Error { constructor(msg, code = 400) { super(msg); this.code = code; } }
const dentro = (p, r) => { const x = path.relative(r, p); return x === '' || (!x.startsWith('..') && !path.isAbsolute(x)); };
function permitido(p) {
  const a = path.resolve(p);
  if (![...RAIZES, CACHE].some(r => dentro(a, r))) throw new Erro('Caminho fora das pastas permitidas (config.json): ' + a, 403);
  return a;
}
const existe = p => fsp.access(p).then(() => true, () => false);

// ---------- processos ----------
let ativos = 0; function roda(cmd, args, opt = {}) {
  ativos++; return new Promise((ok, falha) => {
    const p = spawn(cmd, args, { windowsHide: true, ...opt }); const out = []; let err = '';
    p.stdout?.on('data', d => { out.push(d); opt.aoSair?.(d.toString()); });
    p.stderr?.on('data', d => { err = (err + d).slice(-6000); });
    p.on('error', falha);
    p.on('close', c => c === 0 ? ok(Buffer.concat(out)) : falha(new Erro(`${path.basename(cmd)} falhou: ${err.trim().slice(-900)}`, 500)));
  }).finally(() => ativos--);
}
const ff = (args, opt) => roda('ffmpeg', ['-y', '-v', 'error', ...args], opt);
async function sonda(p) {
  const j = JSON.parse(await roda('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p]));
  const v = j.streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic), a = j.streams.find(s => s.codec_type === 'audio');
  let w = v?.width, h = v?.height; const rot = Math.abs(v?.side_data_list?.find(s => s.rotation != null)?.rotation || 0);
  if (rot === 90 || rot === 270) [w, h] = [h, w];
  return { dur: Number(j.format.duration), w, h, video: !!v, audio: !!a, quadros: Number(v?.nb_frames) || 0 };
}
// fila: no máx. 2 conversões ao mesmo tempo, para não travar o PC
let vagas = 2; const fila = [];
async function naFila(fn) {
  if (vagas === 0) await new Promise(r => fila.push(r)); else vagas--;
  try { return await fn(); } finally { const n = fila.shift(); if (n) n(); else vagas++; }
}
let nvenc = true;
const COR = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709';
async function codifica(antes, saida, depois = [], opt) {
  const tmp = saida.replace(/\.mp4$/, `.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp.mp4`);
  const nv = ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '18', '-b:v', '0', '-g', '15', '-bf', '0'];
  const x = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '15', '-bf', '0'];
  try {
    if (nvenc) try { await ff([...antes, ...nv, '-pix_fmt', 'yuv420p', ...depois, tmp], opt); await fsp.rename(tmp, saida); return; }
      catch (e) { if (!/nvenc|cuda|nvcuda/i.test(e.message)) throw e; nvenc = false; }
    await ff([...antes, ...x, '-pix_fmt', 'yuv420p', ...depois, tmp], opt); await fsp.rename(tmp, saida);
  } finally { await fsp.rm(tmp, { force: true }); }
}
const chave = async (p, extra) => { const s = await fsp.stat(p); return crypto.createHash('sha1').update(JSON.stringify([p.toLowerCase(), s.size, Math.round(s.mtimeMs), extra])).digest('hex').slice(0, 20); };
const emCurso = new Map();
function unico(k, fn) { if (!emCurso.has(k)) emCurso.set(k, fn().finally(() => emCurso.delete(k))); return emCurso.get(k); }

// ---------- projeto ----------
const arqProj = dir => path.join(permitido(dir), 'projeto.json');
const lerProj = async dir => JSON.parse(await fsp.readFile(arqProj(dir), 'utf8'));
async function resolver(dir, src) {           // caminho relativo ao EDITOR; se o clipe mudou de lugar, procura nas pastas INSERTS vizinhas
  const p = permitido(path.isAbsolute(src) ? src : path.join(dir, src));
  if (await existe(p)) return p;
  const nome = path.basename(p), video = path.dirname(path.resolve(dir)), mes = path.dirname(video);
  const cand = [path.join(video, nome), path.join(video, 'INSERTS', nome), path.join(dir, 'midia', nome)];
  for (const d of await fsp.readdir(mes, { withFileTypes: true }).catch(() => [])) if (d.isDirectory()) cand.push(path.join(mes, d.name, 'INSERTS', nome));
  for (const c of cand) if (await existe(c)) return permitido(c);
  throw new Erro('Arquivo não encontrado: ' + src, 404);
}
async function lutNoCache(dir, lut) {
  if (!lut) return null; const p = await resolver(dir, lut); const n = 'lut_' + crypto.createHash('sha1').update(await fsp.readFile(p)).digest('hex').slice(0, 20) + '.cube';
  if (!await existe(path.join(CACHE, n))) await fsp.copyFile(p, path.join(CACHE, n)); return n;
}
// vídeo-base do projeto: recorta/decupa/aplica cor a partir do arquivo original e junta o áudio tratado
async function prepararBase(dir) {
  const P = await lerProj(dir), b = P.base, src = await resolver(dir, b.src), lut = await lutNoCache(dir, b.lut);
  const aud = b.audio ? await resolver(dir, b.audio) : null;
  const outros = {}; for (const s of b.segs || []) if (s[2] && !outros[s[2]]) outros[s[2]] = await resolver(dir, s[2]);       // vários brutos: segs = [início, quadros, arquivo]
  const k = 'base_' + await chave(src, [b.segs, b.tirar, lut, P.w, P.h, aud && await chave(aud, 1), 2, ...(!aud && (b.segs?.length || b.tirar?.length) ? ['som2'] : []), ...await Promise.all(Object.values(outros).map(f => chave(f, 1)))]), saida = path.join(CACHE, k + '.mp4');
  await unico(k, async () => {
    if (await existe(saida)) return;
    const enq = `scale=${P.w}:${P.h}:force_original_aspect_ratio=increase,crop=${P.w}:${P.h},setsar=1`;
    const info = await sonda(src); let fonteAud = aud || (info.audio ? src : null), som = null; let mudo = path.join(CACHE, k + '.v.mp4');
    if (b.segs) {
      const tmp = await fsp.mkdtemp(path.join(CACHE, 'segs-'));
      try {
        await Promise.all(b.segs.map(([a, nf, de], i) => naFila(() => codifica(['-ss', String(a), '-i', de ? outros[de] : src, '-frames:v', String(nf), '-an', '-vf', `${enq}${lut ? ',lut3d=' + lut : ''},${COR}`, '-r', '30'], path.join(tmp, `s${i}.mp4`), [], { cwd: CACHE }))));
        await fsp.writeFile(path.join(tmp, 'l.txt'), b.segs.map((_, i) => `file 's${i}.mp4'`).join('\n'));
        await ff(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'l.txt'), '-c', 'copy', mudo]);
      } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
    } else {
      const tira = b.tirar?.length ? `,select='not(${b.tirar.map(([x, y]) => `between(n,${x},${y - 1})`).join('+')})',setpts=N/30/TB` : '';
      await naFila(() => codifica(['-i', src, '-an', '-vf', `${enq},fps=30${lut ? ',lut3d=' + lut : ''}${tira},${COR}`], mudo, [], { cwd: CACHE }));
    }
    if (!aud && (b.segs?.length || b.tirar?.length)) fonteAud = som = await somCortado(b, src, outros, k, (await sonda(mudo)).quadros);
    const t = saida + '.tmp.mp4';
    await ff(['-i', mudo, ...(fonteAud ? ['-i', fonteAud, '-map', '0:v', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '256k'] : ['-map', '0:v']), '-c:v', 'copy', '-movflags', '+faststart', t]);
    await fsp.rename(t, saida); await fsp.rm(mudo, { force: true }); if (som) await fsp.rm(som, { force: true });
  });
  const so = await sonda(saida); let cru = saida; if (b.extras?.length) cru = await comExtras(dir, P, saida, so, lut);
  const r = { ...await sonda(cru), dur: so.dur, quadros: so.quadros }, tr = trat(b.trat); if (!tr || !r.audio) return { url: '/cache/' + path.basename(cru), arquivo: cru, bruto: cru, ...r };
  // voz tratada: mesmo vídeo com outra faixa de som. Só a última versão de cada vídeo fica guardada
  const pre = 'voz_' + k.slice(5) + '_', kt = pre + crypto.createHash('sha1').update(JSON.stringify(cru === saida ? tr : [tr, cru])).digest('hex').slice(0, 10), st = path.join(CACHE, kt + '.mp4');
  await unico(kt, async () => {
    if (await existe(st)) return; const wav = await tratado(cru, tr), t = st + '.tmp.mp4';
    await ff(['-i', cru, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', t]); await fsp.rename(t, st);
    for (const f of await fsp.readdir(CACHE)) if (f.startsWith(pre) && f !== kt + '.mp4' && !f.endsWith('.tmp.mp4')) await fsp.rm(path.join(CACHE, f), { force: true }).catch(() => { });
  });
  return { url: '/cache/' + kt + '.mp4', arquivo: st, bruto: cru, ...await sonda(st), dur: so.dur, quadros: so.quadros };
}
// trechos trazidos do arquivo original (P.base.extras = [{ src, a: segundo, n: quadros, q: quadro onde fica }]): emenda no fim do vídeo-base, sem recodificar o que já existe
const infoV = async p => { const v = JSON.parse(await roda('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_data_hash', 'md5', '-show_streams', '-of', 'json', p])).streams[0]; return { tb: v.time_base.split('/')[1], cab: v.extradata_hash }; };
async function lufs(p) { const f = path.join(CACHE, 'lufs_' + await chave(p, 1) + '.json'); if (!await existe(f)) await fsp.writeFile(f, JSON.stringify(await mede(p))); return JSON.parse(await fsp.readFile(f, 'utf8')).lufs; }
// sem áudio já montado, o som do bruto recebe os mesmos cortes da imagem, na amostra exata (1600 por quadro)
async function somCortado(b, src, outros, k, total) {
  let L = b.segs; if (!L) { L = []; let q = 0, n = 0; for (const [x, y] of [...b.tirar].sort((m, o) => m[0] - o[0])) { if (x > q) { L.push([q / 30, x - q]); n += x - q; } q = Math.max(q, y); } if (total > n) L.push([q / 30, total - n]); }
  const tem = new Map(); for (const f of new Set(L.map(s => s[2] ? outros[s[2]] : src))) tem.set(f, (await sonda(f)).audio); if (![...tem.values()].some(Boolean)) return null;
  const tmp = await fsp.mkdtemp(path.join(CACHE, 'som-')), f = path.join(CACHE, k + '.som.wav');
  try {
    await Promise.all(L.map(([a, nf, de], i) => naFila(async () => { const p = de ? outros[de] : src, s = nf / 30; await ff([...(tem.get(p) ? ['-ss', String(a), '-t', String(s + .1), '-i', p, '-map', '0:a:0'] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']), '-vn', '-af', `aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,apad,atrim=end_sample=${nf * 1600},afade=t=in:d=0.004,afade=t=out:st=${Math.max(0, s - .004)}:d=0.004`, '-c:a', 'pcm_s16le', path.join(tmp, `a${i}.wav`)]); })));
    await fsp.writeFile(path.join(tmp, 'l.txt'), L.map((_, i) => `file 'a${i}.wav'`).join('\n')); await ff(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'l.txt'), '-c', 'copy', '-rf64', 'auto', f]); return f;
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
}
async function comExtras(dir, P, saida, so, lut) {
  const X = []; for (const e of P.base.extras) { const p = await resolver(dir, e.src), n = Math.round(+e.n), a = Math.max(0, +e.a || 0); if (!(n > 0)) throw new Erro('Trecho inválido'); X.push({ p, a, n, k: await chave(p, [a, n, lut, P.w, P.h, 2]) }); }
  const pre = 'ext_' + path.basename(saida, '.mp4').slice(5) + '_', k = pre + crypto.createHash('sha1').update(JSON.stringify(X.map(x => x.k))).digest('hex').slice(0, 12), st = path.join(CACHE, k + '.mp4');
  await unico(k, async () => {
    if (await existe(st)) return; const base = await infoV(saida), enq = `scale=${P.w}:${P.h}:force_original_aspect_ratio=increase,crop=${P.w}:${P.h},setsar=1`, tmp = await fsp.mkdtemp(path.join(CACHE, 'extra-'));
    try {
      const ref = so.audio ? await lufs(saida) : -70, wav = []; let i = 0;
      for (const x of X) {
        const v = path.join(tmp, `x${i}.mp4`), w = path.join(tmp, `x${i}.wav`), info = await sonda(x.p), d = x.n / 30; i++;
        for (const nv of [nvenc, false, true]) { const antes = nvenc; nvenc = nv; try { await naFila(() => codifica(['-ss', String(x.a), '-i', x.p, '-an', '-vf', `${enq},fps=30${lut ? ',lut3d=' + lut : ''},tpad=stop_mode=clone:stop=-1,trim=end_frame=${x.n},${COR}`, '-frames:v', String(x.n)], v, ['-video_track_timescale', base.tb], { cwd: CACHE })); } finally { nvenc = antes; } if ((await infoV(v)).cab === base.cab) break; }
        if ((await infoV(v)).cab !== base.cab) throw new Erro('Não consegui juntar este trecho ao vídeo do projeto.', 500);
        if (info.audio) { const c = path.join(tmp, 'c.wav'); await ff(['-ss', String(x.a), '-t', String(d), '-i', x.p, '-vn', '-ac', '2', '-ar', '48000', '-af', 'aresample=async=1:first_pts=0,apad', '-t', String(d), '-c:a', 'pcm_f32le', c]); const l = (await mede(c)).lufs, g = ref > -60 && l > -60 ? Math.max(-15, Math.min(24, ref - l)) : 0; await ff(['-i', c, '-af', `volume=${g}dB,alimiter=limit=0.95:level=0:latency=1`, '-c:a', 'pcm_s16le', w]); }   // mesmo volume da voz já tratada
        else await ff(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(d), '-c:a', 'pcm_s16le', w]);
        wav.push(w);
      }
      await fsp.writeFile(path.join(tmp, 'l.txt'), [`file '${saida.replaceAll('\\', '/')}'`, `duration ${so.quadros / 30}`, ...X.flatMap((x, j) => [`file 'x${j}.mp4'`, `duration ${x.n / 30}`])].join('\n'));
      const t = path.join(tmp, 'f.mp4'), T0 = so.quadros / 30, g = `${so.audio ? '[1:a]' : 'anullsrc=r=48000:cl=stereo,'}aresample=async=1:first_pts=0,aformat=channel_layouts=stereo:sample_rates=48000,apad,atrim=0:${T0},asetpts=PTS-STARTPTS[b]`, n0 = so.audio ? 2 : 1;
      await ff(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'l.txt'), ...(so.audio ? ['-i', saida] : []), ...wav.flatMap(w => ['-i', w]), '-filter_complex', `${g};[b]${wav.map((_, j) => `[${n0 + j}:a]`).join('')}concat=n=${wav.length + 1}:v=0:a=1[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', t]);
      const q = (await sonda(t)).quadros, qe = so.quadros + X.reduce((s, x) => s + x.n, 0); if (q !== qe) throw new Erro(`A emenda ficou com ${q} quadros, deveria ter ${qe}.`, 500); await fsp.rename(t, st);
    } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
    for (const f of await fsp.readdir(CACHE)) if (f.startsWith(pre) && f !== k + '.mp4') await fsp.rm(path.join(CACHE, f), { force: true }).catch(() => { });
  });
  return st;
}
// arquivos originais da pasta do vídeo, para o painel Original
async function brutos(dir) {
  const P = await lerProj(dir), v = path.dirname(permitido(dir)), uso = new Set([P.base.src, ...(P.base.segs || []).map(s => s[2]).filter(Boolean)].map(s => path.resolve(dir, s))), L = [];
  for (const f of await fsp.readdir(v)) if (VID.test(f) && !/EDITAD|- EDIT\b|- EDITOR|\bFINAL\b/i.test(f)) L.push(path.join(v, f)); for (const u of uso) if (!L.includes(u) && await existe(u)) L.push(u);
  const o = await Promise.all(L.filter(p => !dentro(p, permitido(dir))).map(async p => { const s = await sonda(p).catch(() => null); return s?.video && { src: path.relative(dir, p).replaceAll('\\', '/'), nome: path.basename(p), dur: s.dur, usado: uso.has(p) }; })), ordem = x => /DECUPADO/i.test(x.nome) ? 1 : 0;
  return o.filter(Boolean).sort((a, b) => ordem(a) - ordem(b) || a.nome.localeCompare(b.nome, 'pt', { numeric: true }));
}
async function prepararBruto(dir, src) {       // cópia leve do original só para assistir; o trecho usado sai sempre do arquivo original
  const p = await resolver(dir, src), k = 'orig_' + await chave(p, 1), st = path.join(CACHE, k + '.mp4');
  await unico(k, async () => { if (await existe(st)) return; const t = st + '.tmp.mp4', vf = "fps=30,scale='if(gt(iw,ih),960,540)':-2,setsar=1", a = ['-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', t]; await naFila(() => ff(['-hwaccel', 'auto', '-i', p, '-vf', vf, '-c:v', 'h264_nvenc', '-preset', 'p3', '-cq', '27', '-g', '15', '-bf', '0', '-pix_fmt', 'yuv420p', ...a]).catch(() => ff(['-i', p, '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-g', '15', '-bf', '0', '-pix_fmt', 'yuv420p', ...a]))); await fsp.rename(t, st); });
  return { url: '/cache/' + k + '.mp4', ...await sonda(st) };
}
// caminho do rosto no vídeo-base (tools/rosto.py), guardado no cache. so = 'extras' procura só nos trechos trazidos
async function rostos(dir, so) { return medeBase(dir, so, 'rosto.py', 'rosto_', '_3'); }
const estabs = dir => medeBase(dir, 'tudo', 'estabiliza.py', 'estab_', '_1');          // movimento da câmera, para estabilizar
async function medeBase(dir, so, script, pre, ver) {
  const P = await lerProj(dir), b = await prepararBase(dir), nome = path.basename(b.bruto, '.mp4').replace(/^ext_([0-9a-f]+)_.*$/, 'base_$1'), X = P.base.extras || [], cortes = []; let q = 0; for (const s of P.base.segs || []) cortes.push(q += s[1]);
  const um = async (k, ini, n) => { const f = path.join(CACHE, k + '.json'); await unico(k, async () => { if (await existe(f)) return; const t = f + '.tmp'; await naFila(() => roda(python(), ['-X', 'utf8', path.join(AQUI, 'tools', script), b.bruto, t, String(ini / 30), String(n)])); await fsp.rename(t, f); }); return { q: ini, n, ...JSON.parse(await fsp.readFile(f, 'utf8')) }; }, T = [];
  if (so !== 'extras') { const r = await um(pre + nome.slice(5) + ver, 0, b.quadros); if (cortes.length) r.c = r.m ? [...new Set([...r.c, ...cortes.slice(0, -1)])].sort((a, b) => a - b) : cortes.slice(0, -1); T.push(r); }
  for (const x of X) T.push(await um(pre + await chave(await resolver(dir, x.src), [x.a, x.n, P.w, P.h, ver]), x.q, x.n)); return T;
}
async function prepararClipe(dir, src) {       // insert: 30 fps, GOP curto, mesma cor do vídeo
  const P = await lerProj(dir), p = await resolver(dir, src), lut = await lutNoCache(dir, P.base.lut);
  const alfa = /\.webm$/i.test(p);
  if (alfa) return { url: '/media?p=' + encodeURIComponent(p), ...await sonda(p) };
  const k = 'clip_' + await chave(p, [lut, 2]), saida = path.join(CACHE, k + '.mp4');
  await unico(k, async () => { if (!await existe(saida)) await naFila(() => codifica(['-i', p, '-an', '-vf', `fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1${lut ? ',lut3d=' + lut : ''},${COR}`], saida, ['-movflags', '+faststart'], { cwd: CACHE })); });
  return { url: '/cache/' + k + '.mp4', ...await sonda(saida) };
}

async function listarProjetos() {
  const proj = [], prontos = [];
  async function anda(d, n) {
    let it; try { it = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    const nomes = new Set(it.map(x => x.name)), arq = it.filter(x => x.isFile()).map(x => x.name);
    if (it.some(x => x.isDirectory() && x.name === 'EDITOR') && await existe(path.join(d, 'EDITOR', 'projeto.json'))) {
      const s = await fsp.stat(path.join(d, 'EDITOR', 'projeto.json')); proj.push({ dir: path.join(d, 'EDITOR'), nome: path.basename(d), onde: path.relative(RAIZES.find(r => dentro(d, r)), path.dirname(d)), quando: s.mtimeMs });
    } else {
      const ed = arq.filter(f => VID.test(f) && /EDITADO|- EDIT\b/i.test(f)).sort((a, b) => a.localeCompare(b, 'pt', { numeric: true }));
      if (ed.length) { const s = await fsp.stat(path.join(d, ed.at(-1))); prontos.push({ pasta: d, nome: path.basename(d), onde: path.relative(RAIZES.find(r => dentro(d, r)), path.dirname(d)), video: ed.at(-1), quando: s.mtimeMs }); }
    }
    if (n > 0) await Promise.all(it.filter(x => x.isDirectory() && !/^(INSERTS|EDITOR|_trabalho|node_modules|Adobe.*|\..*)$/i.test(x.name)).map(x => anda(path.join(d, x.name), n - 1)));
  }
  await Promise.all(RAIZES.map(r => anda(r, 4)));
  const o = (a, b) => b.quando - a.quando; return { proj: proj.sort(o), prontos: prontos.sort(o), clientes: CFG.clientes || [] };
}
async function listarMidia(dir) {
  const v = path.dirname(permitido(dir)), out = [];
  for (const [grupo, d] of [['Adicionados', path.join(dir, 'midia')], ['INSERTS', path.join(v, 'INSERTS')], ['Pasta do vídeo', v], ['Gráficos', path.join(dir, 'gfx')]])
    for (const f of await fsp.readdir(d).catch(() => [])) {
      const tipo = VID.test(f) ? 'video' : IMG.test(f) ? 'imagem' : AUD.test(f) ? 'audio' : null;
      if (tipo) out.push({ grupo, nome: f, tipo, src: path.relative(dir, path.join(d, f)).replaceAll('\\', '/'), abs: path.join(d, f) });
    }
  return out;
}

// ---------- recuperar vídeo antigo ----------
const jobs = new Map();
const python = () => CFG.python && fs.existsSync(CFG.python.replace('~', os.homedir())) ? CFG.python.replace('~', os.homedir()) : 'python';
function recuperar(pasta, video, modelo) {
  permitido(path.join(pasta, video)); const id = crypto.randomUUID(), j = { estado: 'rodando', log: 'Começando…', dir: path.join(pasta, 'EDITOR') }; jobs.set(id, j);
  roda(python(), ['-u', '-X', 'utf8', path.join(AQUI, 'tools', 'recuperar.py'), pasta, video, modelo], { aoSair: s => { const l = s.trim().split('\n').at(-1); if (l) j.log = l; } })
    .then(() => { j.estado = 'ok'; }, e => { j.estado = 'erro'; j.log = e.message; });
  return { id };
}

// ---------- exportação ----------
const exps = new Map();
async function nomeLivre(pasta, base, ext = 'mp4') { for (let i = 1; ; i++) { const p = path.join(pasta, `${base}${i > 1 ? ' v' + i : ''}.${ext}`); if (!await existe(p)) return p; } }
// tratamento de um áudio: tirar ruído e reverberação (tools/tratar_audio.py). Fica em cache; o original não muda
const trat = t => { const v = x => Math.round(Math.max(0, Math.min(1, +x || 0)) * 100) / 100, r = { ruido: v(t?.ruido), reverb: v(t?.reverb) }; return r.ruido || r.reverb ? r : null; };
async function tratado(p, t) {
  const r = trat(t); if (!r) return p; const k = 'trat_' + await chave(p, [r, 1]), f = path.join(CACHE, k + '.wav');
  await unico(k, async () => { if (await existe(f)) return; const tmp = path.join(CACHE, k + '.tmp.wav'); await naFila(() => roda(python(), ['-X', 'utf8', path.join(AQUI, 'tools', 'tratar_audio.py'), p, tmp, String(r.ruido), String(r.reverb)])); await fsp.rename(tmp, f); }); return f;
}
// arquivo de som de um item; com tom diferente de 0 (em semitons) gera uma cópia afinada, com a mesma duração
// som escolhido para transição: sobe os arquivos baixos para o mesmo nível dos sons do editor (pico em -2 dB, no máximo 24 dB a mais)
async function nivelado(p) {
  const k = 'nivel_' + await chave(p, 1), f = path.join(CACHE, k + '.wav');
  await unico(k, async () => { if (await existe(f)) return; let t = ''; await new Promise((ok, x) => { const c = spawn('ffmpeg', ['-hide_banner', '-nostats', '-i', p, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { windowsHide: true }); c.stderr.on('data', d => t += d); c.on('error', x); c.on('close', ok); });
    const m = /max_volume: (-?[\d.]+) dB/.exec(t), g = m ? Math.max(-6, Math.min(24, -2 - m[1])) : 0, tmp = path.join(CACHE, k + '.tmp.wav'); await naFila(() => ff(['-i', p, '-vn', '-af', `aresample=48000,volume=${g}dB`, '-c:a', 'pcm_s16le', tmp])); await fsp.rename(tmp, f); }); return f;
}
// música mais longa que o arquivo: repete um trecho com a emenda na batida (tools/alonga.py)
async function alongada(p, alvo) {
  const [q, m] = String(alvo).split('@'), de = Math.max(0, +m || 0), a = Math.ceil(Math.min(3600, +q || 0) * 2) / 2, k = 'longa_' + await chave(p, [a, 1, ...(de ? [de] : [])]), f = path.join(CACHE, k + '.wav');
  await unico(k, async () => { if (await existe(f)) return; const t = path.join(CACHE, k + '.tmp.wav'); await (async () => { try { await fsp.writeFile(f + '.json', await roda(python(), ['-X', 'utf8', path.join(AQUI, 'tools', 'alonga.py'), p, t, String(a), String(de)])); } catch (e) { throw new Erro(/(Música curta|Não achei)[^\n]*/.exec(e.message)?.[0] || 'Não consegui alongar esta música.'); } })(); await fsp.rename(t, f); }); return f;
}
async function somDe(dir, src, tom, tr, nivela, longa) {
  let p = src.startsWith('@sons/') ? path.join(AQUI, 'web', 'sons', path.basename(src)) : await resolver(dir, src); if (longa) p = await alongada(p, longa); p = await tratado(p, tr); if (nivela) p = await nivelado(p); const st = Math.max(-24, Math.min(24, +tom || 0)); if (!st) return p;
  const k = 'tom_' + await chave(p, [st, 1]), f = path.join(CACHE, k + '.wav');
  await unico(k, async () => { if (await existe(f)) return; const t = path.join(CACHE, k + '.tmp.wav'); await naFila(() => ff(['-i', p, '-vn', '-af', `aresample=48000,rubberband=pitch=${2 ** (st / 12)}:pitchq=quality`, '-c:a', 'pcm_s16le', t])); await fsp.rename(t, f); }); return f;
}
// ---------- som final ----------
// sons do trecho [de, de+dur], já com o arquivo certo (tratado, afinado)
async function sonsDoTrecho(dir, P, de, dur) {
  const ex = [];
  for (const a of [...(P.audios || []), ...sonsDasTransicoes(P)]) {       // músicas, efeitos e o som das transições, recortados para o trecho exportado
    if (a.mudo || a.oculto) continue; const s = Math.max(0, a.s - de), corta = Math.max(0, de - a.s), e = Math.min(dur, a.e - de); if (e - s < .02) continue;
    ex.push({ ...a, s, e, in: (+a.in || 0) + corta, abs: await somDe(dir, a.src, a.tom, a.trat, a.nivela, a.longa) });
  } return ex;
}
// n = posição da entrada da voz no ffmpeg; os outros sons vêm logo depois
function grafoSom(ex, fontes, temVoz, vol, dur, n, limita, partes, de = 0) {
  const f = []; if (temVoz && partes) {         // vídeo cortado: junta os pedaços da voz, com 6 ms de fade em cada emenda para não estalar
    const J = []; for (const p of partes) { const u = J.at(-1); if (u && !u.v && !p.v && Math.abs(u.b - p.a) < .001 && (u.vol ?? 1) === (p.vol ?? 1)) u.b = p.b; else J.push({ a: p.a, b: p.b, v: p.v, vol: p.vol }); }
    f.push(`[${n}:a]aresample=async=1:first_pts=0,aformat=channel_layouts=stereo:sample_rates=48000,apad=pad_dur=1,volume=${+vol},asplit=${J.length}${J.map((_, i) => `[v${i}]`).join('')}`);
    J.forEach((p, i) => { const d = p.b - p.a; f.push(`[v${i}]atrim=${p.a}:${p.b},asetpts=PTS-STARTPTS${p.v ? ',volume=0' : p.vol != null ? ',volume=' + +p.vol : ''}${i ? ',afade=t=in:d=0.006' : ''}${i < J.length - 1 ? `,afade=t=out:st=${Math.max(0, d - .006)}:d=0.006` : ''}[w${i}]`); });
    f.push(`${J.map((_, i) => `[w${i}]`).join('')}concat=n=${J.length}:v=0:a=1,atrim=${de}:${de + dur},asetpts=PTS-STARTPTS[a0]`);
  } else if (temVoz) f.push(`[${n}:a]aresample=async=1:first_pts=0,volume=${+vol}[a0]`); const r = temVoz ? ['[a0]'] : [];
  fontes.forEach((p, j) => { const u = ex.map((a, i) => a.abs === p ? `[e${i}]` : '').filter(Boolean); f.push(`[${j + n + 1}:a]asplit=${u.length}${u.join('')}`); });
  ex.forEach((a, i) => { const d = Math.max(.05, a.e - a.s), fi = Math.min(a.fade ?? 0, d / 2), fo = Math.min(a.fadeSai ?? a.fade ?? 0, d / 2); f.push(`[e${i}]atrim=${+a.in || 0}:${(+a.in || 0) + d},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${+(a.vol ?? 1)}${fi ? `,afade=t=in:d=${fi}` : ''}${fo ? `,afade=t=out:st=${d - fo}:d=${fo}` : ''},adelay=${Math.round(a.s * 1000)}:all=1[x${i}]`); r.push(`[x${i}]`); });
  f.push(`${r.join('')}amix=inputs=${r.length}:normalize=0:duration=longest,apad,atrim=0:${dur}${limita ? ',alimiter=limit=0.95:level=0:latency=1' : ''}[m]`); return f.join(';');
}
// masterização da mixagem inteira (voz + trilha + efeitos): equalização, compressão e volume no padrão pedido (LUFS)
const ESTILOS = {
  equilibrada: 'highpass=f=30,equalizer=f=300:t=q:w=1:g=-1,treble=g=1:f=9000,acompressor=threshold=-18dB:ratio=2:attack=20:release=250:knee=6',
  voz: 'highpass=f=70,equalizer=f=280:t=q:w=1:g=-2,equalizer=f=3200:t=q:w=0.9:g=2.5,treble=g=1.5:f=9000,deesser=i=0.25,acompressor=threshold=-20dB:ratio=3:attack=8:release=160:knee=6',
  forte: 'highpass=f=35,equalizer=f=300:t=q:w=1:g=-1.5,treble=g=1.5:f=8000,acompressor=threshold=-24dB:ratio=4:attack=5:release=120:knee=6',
};
async function mede(p) {                        // volume percebido (LUFS) e pico real (dBTP)
  let t = ''; await new Promise((ok, x) => { const c = spawn('ffmpeg', ['-hide_banner', '-nostats', '-i', p, '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { windowsHide: true }); c.stderr.on('data', d => t += d); c.on('error', x); c.on('close', ok); });
  const n = r => { const m = [...t.matchAll(r)].at(-1); return m ? +m[1] : -70; }; return { lufs: n(/I:\s+(-?[\d.]+) LUFS/g), pico: n(/Peak:\s+(-?[\d.]+) dBFS/g) };
}
async function mixar(dir, P, base) {            // devolve a mixagem inteira, antes e depois da masterização
  const partes = P.base.partes?.length ? pedacos(P, base.dur) : null, m = P.master || {}, dur = duracao(P, base.dur), ex = await sonsDoTrecho(dir, P, 0, dur), fontes = [...new Set(ex.map(a => a.abs))], vol = P.base.volume ?? 1; if (!base.audio && !ex.length) throw new Erro('Este vídeo não tem som.');
  const g = grafoSom(ex, fontes, base.audio, vol, dur, 0, false, partes), k = 'mix_' + await chave(base.arquivo, [g, await Promise.all(fontes.map(p => chave(p, 1))), 1]), mix = path.join(CACHE, k + '.wav');
  await unico(k, async () => { if (await existe(mix)) return; const fg = path.join(CACHE, k + '.filtro.txt'), t = path.join(CACHE, k + '.tmp.wav'); await fsp.writeFile(fg, g); try { await ff(['-i', base.arquivo, ...fontes.flatMap(p => ['-i', p]), '-/filter_complex', fg, '-map', '[m]', '-ar', '48000', '-c:a', 'pcm_f32le', t]); await fsp.rename(t, mix); } finally { await fsp.rm(fg, { force: true }); } });
  const alvo = Math.max(-24, Math.min(-9, +(m.alvo ?? -14))), est = ESTILOS[m.estilo] ? m.estilo : 'equilibrada', km = 'master_' + await chave(mix, [est, alvo, 1]), out = path.join(CACHE, km + '.wav'), inf = path.join(CACHE, km + '.json');
  await unico(km, async () => {
    if (await existe(inf)) return; const antes = await mede(mix); if (antes.lufs <= -69) throw new Erro('O som está mudo, não há o que masterizar.');
    const a = path.join(CACHE, km + '.a.wav'), t = path.join(CACHE, km + '.tmp.wav');
    try {
      await ff(['-i', mix, '-af', `volume=${-18 - antes.lufs}dB,${ESTILOS[est]}`, '-ar', '48000', '-c:a', 'pcm_f32le', a]); let g = alvo - (await mede(a)).lufs, depois;
      for (let i = 0; i < 3; i++) {             // o limitador tira um pouco de volume; compensa até chegar no alvo
        await ff(['-i', a, '-af', `volume=${g}dB,aresample=192000,alimiter=limit=0.84:attack=3:release=60:level=0:latency=1,aresample=48000,atrim=0:${dur}`, '-ar', '48000', '-c:a', 'pcm_s24le', t]);
        depois = await mede(t); const f = alvo - depois.lufs; if (Math.abs(f) < .15) break; if (i < 2) g += f;
      }
      await fsp.rename(t, out); await fsp.writeFile(inf, JSON.stringify({ antes, depois }));
    } finally { await fsp.rm(a, { force: true }); await fsp.rm(t, { force: true }); }
  });
  return { mix, out, ...JSON.parse(await fsp.readFile(inf, 'utf8')) };
}
// junta o som e, se o formato pedir, converte a imagem
// ffmpeg que conta o andamento em x.f e pode ser parado
const compacta = (args, x) => new Promise((ok, no) => {
  if (x.parado) return no(new Erro('Cancelado')); let er = ''; const c = x.proc = spawn('ffmpeg', ['-y', '-v', 'error', '-progress', 'pipe:1', '-nostats', ...args], { windowsHide: true });
  c.stdout.on('data', d => { const m = [...String(d).matchAll(/out_time_us=(\d+)/g)].at(-1); if (m) x.f = Math.min(.999, m[1] / 1e6 / x.dur); }); c.stderr.on('data', d => er = (er + d).slice(-2000)); c.on('error', no); c.on('close', k => { x.proc = null; k !== 0 ? no(new Erro(x.parado ? 'Cancelado' : 'Falha ao compactar: ' + er.trim().split('\n').at(-1))) : ok(); });
});
const paraExp = x => { x.parado = true; x.proc?.kill(); };
async function junta(args, F, op, t, x) {
  const fs_ = ['-movflags', '+faststart', t]; if (F.som) return ff([...args, t]); if (!F.conv) return ff([...args, '-c:v', 'copy', ...fs_]);
  if (F.crf && op.fmt !== 'h265') return compacta([...args, '-c:v', 'libx264', '-preset', 'faster', '-crf', String(F.crf), '-maxrate', op.mbps + 'M', '-bufsize', op.mbps * 2 + 'M', '-g', '60', ...fs_], x);
  if (op.fmt === 'prores') return compacta([...args, '-c:v', 'prores_ks', '-profile:v', '2', '-vendor', 'apl0', '-pix_fmt', 'yuv422p10le', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', ...fs_], x);
  const r = ['-maxrate', op.mbps + 'M', '-bufsize', op.mbps * 2 + 'M', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', ...fs_];
  try { await compacta([...args, '-c:v', 'hevc_nvenc', '-preset', 'p7', '-tune', 'hq', '-rc', 'vbr', '-cq', String(F.crf), '-b:v', '0', '-spatial-aq', '1', '-temporal-aq', '1', ...r], x); } catch (e) { if (x.parado) throw e; await compacta([...args, '-c:v', 'libx265', '-preset', 'medium', '-crf', '21', '-x265-params', 'log-level=error', ...r], x); }
}
async function expFim(id) {
  const x = exps.get(id); if (!x) throw new Erro('Exportação desconhecida', 404);
  await x.fh.close(); const P = x.P || await lerProj(x.dir), F = FORMATOS[x.op.fmt], base = await prepararBase(x.dir), dur = x.dur, args = F.som ? ['-f', 'lavfi', '-t', String(dur), '-i', 'color=s=16x16:r=5'] : ['-i', x.tmp], fg = path.join(CACHE, id + '.filtro.txt'), AAC = [...(F.ext === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '320k'] : F.ext === 'mp4' ? ['-c:a', 'aac', '-b:a', '256k'] : ['-c:a', 'pcm_s16le']), '-ar', '48000'], V = F.som ? [] : ['-map', '0:v'];
  const ex = await sonsDoTrecho(x.dir, P, x.de, dur);
  if (!base.audio && !ex.length) { if (F.som) throw new Erro('Este projeto não tem som para exportar.'); args.push(...V); }
  else if (P.master?.on) { const m = await mixar(x.dir, P, base); args.push('-ss', String(x.de), '-t', String(dur), '-i', m.out, ...V, '-map', '1:a', ...AAC); }
  else {
    const fontes = [...new Set(ex.map(a => a.abs))]; const partes = P.base.partes?.length ? pedacos(P, base.dur) : null; args.push(...(partes ? [] : ['-ss', String(x.de)]), '-i', base.arquivo, ...fontes.flatMap(p => ['-i', p]));
    await fsp.writeFile(fg, grafoSom(ex, fontes, base.audio, P.base.volume ?? 1, dur, 1, ex.length, partes, x.de)); args.push('-/filter_complex', fg, ...V, '-map', '[m]', ...AAC);
  }
  const pasta = path.dirname(path.resolve(x.dir)), nome = `${x.parcial ? 'teste ' : ''}${(P.nome || path.basename(pasta)).replace(/[\\/:*?"<>|]/g, '')} - EDITOR${{ leve: ' LEVE', h265: ' H265', prores: ' PRORES' }[x.op.fmt] || ''}`, t = path.join(CACHE, id + '.mux.' + F.ext); let saida;
  try { await junta(args, F, x.op, t, x); while (!saida) { const p = await nomeLivre(x.parcial ? CACHE : pasta, nome, F.ext); try { await fsp.copyFile(t, p, fs.constants.COPYFILE_EXCL); saida = p; } catch (e) { if (e.code !== 'EEXIST') throw e; } } }
  finally { await fsp.rm(fg, { force: true }); await fsp.rm(t, { force: true }); await fsp.rm(x.tmp, { force: true }); }
  x.estado = 'ok'; x.saida = saida; return { saida };
}

// ---------- http ----------
async function corpo(req, max = 40e6) { const c = []; let n = 0; for await (const d of req) { n += d.length; if (n > max) throw new Erro('Arquivo grande demais', 413); c.push(d); } return Buffer.concat(c); }
function mandaArquivo(req, res, p, cache = 'no-cache') {
  const s = fs.statSync(p), h = { 'content-type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': cache, 'x-content-type-options': 'nosniff' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); let st;
  if (m && (m[1] || m[2])) {
    let a = m[1] ? +m[1] : s.size - +m[2], b = m[1] && m[2] ? Math.min(+m[2], s.size - 1) : m[1] ? Math.min(+m[1] + 2 ** 21, s.size) - 1 : s.size - 1; // pedaços de 2 MB: o navegador só abre 6 conexões por vez
    if (a >= s.size || a > b) { res.writeHead(416, { 'content-range': `bytes */${s.size}` }); return res.end(); }
    res.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${s.size}`, 'content-length': b - a + 1 }); st = fs.createReadStream(p, { start: a, end: b });
  } else { res.writeHead(200, { ...h, 'content-length': s.size }); st = fs.createReadStream(p); }
  st.on('error', () => res.destroy()); res.on('close', () => st.destroy()); st.pipe(res);
}
const LUTD = path.join(AQUI, 'luts'), PRES = path.join(AQUI, 'presets-cor.json'), GRADE = path.join(AQUI, 'tools', 'assets', 'grade.cube'), presetsCor = async () => await existe(PRES) ? JSON.parse(await fsp.readFile(PRES, 'utf8')) : {};
const rotas = {
  'GET /api/ping': async () => ({ app: 'mini-editor' }),
  'GET /api/projetos': listarProjetos,
  'GET /api/projeto': async q => { const dir = q.get('dir'), P = await lerProj(dir); const t = path.join(dir, 'track.json'); return { P, track: await existe(t) ? JSON.parse(await fsp.readFile(t, 'utf8')) : null }; },
  'PUT /api/projeto': async (q, req) => {
    const f = arqProj(q.get('dir')), novo = JSON.parse(await corpo(req)); if (!novo.base || !novo.itens) throw new Erro('Projeto inválido');
    const orig = f.replace(/\.json$/, '.original.json'); if (await existe(f) && !await existe(orig)) await fsp.copyFile(f, orig);
    await fsp.writeFile(f + '.tmp', JSON.stringify(novo, null, 1)); await fsp.rename(f + '.tmp', f); return { ok: true };
  },
  'GET /api/midia': async q => listarMidia(q.get('dir')),
  'POST /api/base': async q => { const { arquivo, bruto, ...r } = await prepararBase(q.get('dir')); return r; },
  // folha com quadros do vídeo-base, para as miniaturas da timeline: no máximo 600, um por segundo nos vídeos curtos
  'GET /api/filme': async q => {
    const { bruto, w, h, dur, quadros } = await prepararBase(q.get('dir')), i = await sonda(bruto), D = i.dur || dur, passo = Math.max(1, D / 600), n = Math.max(1, Math.floor(D / passo)), H = 72, W = Math.max(16, Math.round(H * i.w / i.h / 2) * 2), col = 20, k = 'filme_' + await chave(bruto, [passo, W, H, col]), f = path.join(CACHE, k + '.jpg');
    await unico(k, async () => { if (await existe(f)) return; const t = path.join(CACHE, k + '.tmp.jpg'); await naFila(() => ff([...(D > 400 ? ['-skip_frame', 'nokey'] : []), '-threads', '4', '-i', bruto, '-an', '-vf', `fps=1/${D < 1 ? D / 2 : passo},scale=${W}:${H},tile=${col}x${Math.ceil(n / col)}`, '-frames:v', '1', '-q:v', '4', t])); await fsp.rename(t, f); });
    return { url: '/cache/' + k + '.jpg', w: W, h: H, col, n, passo };
  },
  'POST /api/clipe': async q => prepararClipe(q.get('dir'), q.get('src')),
  // máscaras de blur dos rostos no trecho usado de um insert
  'POST /api/blur': async q => {
    const p = await resolver(q.get('dir'), q.get('src')), a = Math.max(0, +q.get('a') || 0), d = Math.min(180, Math.max(.1, +q.get('d') || 5)), k = 'blur_' + await chave(p, [a, d, 1]), f = path.join(CACHE, k + '.json');
    await unico(k, async () => { if (await existe(f)) return; const t = f + '.tmp'; await naFila(() => roda(python(), ['-X', 'utf8', path.join(AQUI, 'tools', 'borrar.py'), p, t, String(a), String(d)])); await fsp.rename(t, f); }); return JSON.parse(await fsp.readFile(f, 'utf8'));
  },
  // separa um insert de imagem em fundo, imagens e textos. As partes ficam em midia/partes do projeto; a imagem original não muda
  'POST /api/separar': async q => {
    const dir = permitido(q.get('dir')), p = await resolver(dir, q.get('src')), k = await chave(p, 'partes2'), pasta = path.join(dir, 'midia', 'partes'), f = path.join(pasta, k + '.json');
    await unico(k, async () => { if (await existe(f)) return; await fsp.mkdir(pasta, { recursive: true }); const r = String(await naFila(() => roda(python(), ['-X', 'utf8', path.join(AQUI, 'tools', 'separar.py'), p, pasta, k]))); await fsp.writeFile(f + '.tmp', r); await fsp.rename(f + '.tmp', f); });
    const r = JSON.parse(await fsp.readFile(f, 'utf8')), em = s => s && 'midia/partes/' + s; r.fundo = em(r.fundo); for (const l of r.L) l.src = em(l.src); return r;
  },
  'GET /api/resolver': async q => ({ url: '/media?p=' + encodeURIComponent(await resolver(q.get('dir'), q.get('src'))) }),
  'POST /api/upload': async (q, req) => {
    const nome = path.basename(q.get('nome')).replace(/[\\/:*?"<>|]/g, '_'); if (![VID, IMG, AUD].some(r => r.test(nome))) throw new Erro('Tipo de arquivo não suportado');
    const d = path.join(permitido(q.get('dir')), 'midia'); await fsp.mkdir(d, { recursive: true });
    const e = path.extname(nome), b = nome.slice(0, -e.length); let f = path.join(d, nome); for (let i = 2; await existe(f); i++) f = path.join(d, `${b} (${i})${e}`);
    const w = fs.createWriteStream(f, { flags: 'wx' }); for await (const c of req) if (!w.write(c)) await new Promise(r => w.once('drain', r)); await new Promise((r, j) => { w.on('error', j); w.end(r); });
    return { src: 'midia/' + path.basename(f), tipo: VID.test(f) ? 'video' : IMG.test(f) ? 'imagem' : 'audio' };
  },
  'GET /api/som': async q => { const f = await somDe(q.get('dir'), q.get('src'), q.get('tom'), JSON.parse(q.get('trat') || 'null'), q.get('nivela'), q.get('longa')); return { url: dentro(f, CACHE) ? '/cache/' + path.basename(f) : dentro(f, path.join(AQUI, 'web')) ? '/sons/' + path.basename(f) : '/media?p=' + encodeURIComponent(f) }; },
  'POST /api/voz': async (q, req) => { const b = await prepararBase(q.get('dir')); if (!b.audio) throw new Erro('Este vídeo não tem voz.'); const f = await tratado(b.bruto, JSON.parse(await corpo(req, 1e4))); return { url: '/cache/' + path.basename(f) }; },   // para ouvir antes e depois
  'POST /api/master': async q => { const dir = q.get('dir'), m = await mixar(dir, await lerProj(dir), await prepararBase(dir)); return { mix: '/cache/' + path.basename(m.mix), url: '/cache/' + path.basename(m.out), antes: m.antes, depois: m.depois }; },
  'GET /api/brutos': async q => brutos(q.get('dir')),
  'POST /api/bruto': async q => prepararBruto(q.get('dir'), q.get('src')),
  'POST /api/rosto': async q => rostos(q.get('dir'), q.get('so')),
  'POST /api/estab': async q => estabs(q.get('dir')),
  // cor: presets salvos por quem usa e LUTs .cube
  'GET /api/cor': async () => ({ presets: await presetsCor(), luts: [...(await existe(LUTD) ? (await fsp.readdir(LUTD)).filter(f => /\.cube$/i.test(f)) : []), ...(await existe(GRADE) ? ['@grade.cube'] : [])] }),
  'PUT /api/cor': async (q, req) => { const L = JSON.parse(await corpo(req, 1e6)); if (!L || typeof L !== 'object' || Array.isArray(L) || Object.keys(L).length > 200) throw new Erro('Presets inválidos'); await fsp.writeFile(PRES + '.tmp', JSON.stringify(L, null, 1)); await fsp.rename(PRES + '.tmp', PRES); return { ok: true }; },
  'GET /api/lut': async q => { const n = q.get('n') || '', p = n === '@grade.cube' ? GRADE : path.join(LUTD, path.basename(n)); if (!/\.cube$/i.test(p) || !await existe(p)) throw new Erro('Não achei a LUT ' + n, 404); return { t: await fsp.readFile(p, 'utf8') }; },
  'POST /api/lut': async (q, req) => { let n = path.basename(q.get('nome') || '').replace(/[\\/:*?"<>|@]/g, '_'); if (!/\.cube$/i.test(n)) throw new Erro('Escolha um arquivo .cube'); const b = await corpo(req, 20e6); const lt = b.toString('latin1'), ln = +(/LUT_3D_SIZE\s+(\d+)/.exec(lt)?.[1] || 0); if (!ln) throw new Erro('Este arquivo não é uma LUT 3D.'); if (ln > 128 || (lt.match(/^\s*[-+.\d][-+.\deE]*\s+[-+.\d][-+.\deE]*\s+[-+.\d][-+.\deE]*\s*$/gm) || []).length !== ln ** 3) throw new Erro('Esta LUT está incompleta ou corrompida.'); await fsp.mkdir(LUTD, { recursive: true }); const e = n.slice(-5), base = n.slice(0, -5); for (let i = 2; await existe(path.join(LUTD, n)); i++) { if (b.equals(await fsp.readFile(path.join(LUTD, n)))) return { n }; n = `${base} (${i})${e}`; } await fsp.writeFile(path.join(LUTD, n), b, { flag: 'wx' }); return { n }; },
  // cabe: o arquivo já tem o tempo pedido. Se não tiver, prepara a versão alongada e devolve a nota da emenda
  'POST /api/alonga': async q => { const p = await resolver(q.get('dir'), q.get('src')), alvo = q.get('alvo'), { dur } = await sonda(p); if (parseFloat(alvo) <= dur + .05) return { cabe: true, dur }; const f = await alongada(p, alvo); return { dur, ...JSON.parse(await fsp.readFile(f + '.json', 'utf8')), original: dur }; },
  'GET /api/ondas': async q => {           // forma de onda: 50 picos por segundo; sem src é a voz do vídeo. Com de e dur, um pedaço em detalhe (400 por segundo)
    const fino = +q.get('dur') > 0, passo = fino ? 40 : 80, b = q.get('src') ? { arquivo: q.get('longa') ? await alongada(await resolver(q.get('dir'), q.get('src')), q.get('longa')) : await resolver(q.get('dir'), q.get('src')) } : await prepararBase(q.get('dir')); if (!q.get('src') && !b.audio) return [];
    const r = await roda('ffmpeg', ['-v', 'error', ...(fino ? ['-ss', String(+q.get('de') || 0), '-t', String(Math.min(60, +q.get('dur')))] : []), '-i', b.arquivo, '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', fino ? '16000' : '4000', '-f', 's16le', '-']); const s = new Int16Array(r.buffer, r.byteOffset, r.length >> 1), o = [];
    for (let i = 0; i < s.length; i += passo) { let m = 0; for (let j = i; j < i + passo && j < s.length; j++) m = Math.max(m, Math.abs(s[j])); o.push(Math.round(m / 327.68)); } return o;
  },
  'GET /api/epidemic': async () => ({ conectado: await epid.temChave(), itens: await epid.biblioteca() }),
  'POST /api/epidemic/chave': async (q, req) => epid.guardaChave(JSON.parse(await corpo(req, 1e4)).chave),
  'POST /api/epidemic/sair': async () => epid.esqueceChave(),
  'GET /api/epidemic/busca': async q => epid.busca(q.get('tipo'), q.get('q') || ''),
  'POST /api/epidemic/usar': async (q, req) => {      // copia (biblioteca) ou baixa (online) para dentro do projeto
    const b = JSON.parse(await corpo(req, 1e5)), d = path.join(permitido(q.get('dir')), 'midia'); let f;
    if (b.arq) { const o = epid.daBiblioteca(b.arq); f = path.join(d, path.basename(o)); await fsp.mkdir(d, { recursive: true }); if (!await existe(f)) await fsp.copyFile(o, f, fs.constants.COPYFILE_EXCL); } else f = await epid.baixa(b.tipo, String(b.id), b.nome, d);
    return { src: 'midia/' + path.basename(f), nome: path.basename(f), tipo: 'audio', abs: f, dur: (await sonda(f)).dur };
  },
  'POST /api/recuperar': async (q, req) => { const b = JSON.parse(await corpo(req)); return recuperar(b.pasta, b.video, b.modelo || 'auto'); },
  'GET /api/skills': async () => skills.lista(),
  'POST /api/skills/importar': async (q, req) => ({ ids: await skills.importa(q.get('nome') || '', await corpo(req, 125e6)) }),
  'POST /api/skills/pasta': async (q, req) => ({ ids: await skills.importaPasta(JSON.parse(await corpo(req, 125e6))) }),
  'POST /api/skills/remover': async (q, req) => skills.remove(JSON.parse(await corpo(req, 1e4)).id),
  'GET /api/job': async q => jobs.get(q.get('id')) || (() => { throw new Erro('Tarefa não encontrada', 404); })(),
  'POST /api/exp/inicio': async (q, req) => { const b = JSON.parse(await corpo(req)); if (b.P && (!b.P.base || !Array.isArray(b.P.itens))) throw new Erro('Projeto inválido'); arqProj(b.dir); const id = crypto.randomUUID(), tmp = path.join(CACHE, id + '.exp.mp4'); exps.set(id, { dir: b.dir, dur: b.dur, de: b.de || 0, parcial: !!b.parcial, P: b.P || null, op: limpaSaida(b.op), ficha: b.ficha || null, tmp, fh: await fsp.open(tmp, 'w'), estado: 'rodando' }); return { id }; },
  'POST /api/exp/parte': async (q, req) => { const x = exps.get(q.get('id')); if (!x) throw new Erro('Exportação desconhecida', 404); const b = await corpo(req, 200e6); await x.fh.write(b, 0, b.length, +q.get('pos')); return { ok: true }; },
  'GET /api/exp/estado': async q => { const x = exps.get(q.get('id')); return { f: x?.f || 0 }; },
  'POST /api/exp/fim': async q => expFim(q.get('id')),
  'POST /api/exp/cancela': async q => { const x = exps.get(q.get('id')); if (x) { paraExp(x); exps.delete(q.get('id')); await x.fh.close().catch(() => { }); await fsp.rm(x.tmp, { force: true }); } return { ok: true }; },
  'POST /api/cli': async (q, req) => { cli.set(q.get('ficha'), JSON.parse(await corpo(req))); return { ok: true }; },
  'GET /api/fila': async () => filaExp.ver(),
  'POST /api/fila': async (q, req) => filaExp.faz(JSON.parse(await corpo(req))),
  'GET /api/versao': async q => atual.ver(q.get('ja') === '1'),
  'GET /api/atualiza': async () => atual.estado(),
  'POST /api/atualiza': async () => atual.instala(),
  'GET /api/feedback': async () => feedback.ver(),
  'POST /api/feedback': async (q, req) => feedback.nova(JSON.parse(q.get('m') || '{}'), await corpo(req, 40e6)),
  'POST /api/feedback/muda': async (q, req) => feedback.muda(JSON.parse(await corpo(req, 1e5))),
  'POST /api/feedback/pasta': async () => { const f = feedback.ver().arquivo; if (!await existe(f)) throw new Erro('Ainda não há feedback gravado.', 404); spawn('explorer.exe', ['/select,', f], { detached: true, stdio: 'ignore' }).on('error', () => { }); return { ok: true }; },
  'GET /api/cli': async q => cli.get(q.get('ficha')) || {},
  'POST /api/navegador': async q => { navegador(q.get('p') ? '/?' + new URLSearchParams({ p: permitido(q.get('p')) }) : ''); return { ok: true }; },
  'POST /api/mostrar': async q => { spawn('explorer.exe', ['/select,', permitido(q.get('p'))], { detached: true, stdio: 'ignore' }).on('error', () => { }); return { ok: true }; },
};
const cli = new Map(), filaExp = criaFila({ aqui: AQUI, porta: PORTA, cli, erro: Erro,
  info: async dir => { const P = await lerProj(dir), b = P.base, segs = b.segs?.length ? b.segs.reduce((a, s) => a + s[1], 0) / 30 : null, v = path.dirname(path.resolve(dir)); return { nome: P.nome || path.basename(v), onde: path.relative(RAIZES.find(r => dentro(v, r)) || v, path.dirname(v)), dur: duracao(P, segs ?? (await sonda(await resolver(dir, b.src))).dur), w: P.w, h: P.h, fps: P.fps }; },
  solta: async ficha => { cli.delete(ficha); for (const [id, x] of exps) if (x.ficha === ficha && x.estado === 'rodando') { paraExp(x); exps.delete(id); await x.fh.close().catch(() => { }); await fsp.rm(x.tmp, { force: true }).catch(() => { }); } } });
const feedback = criaFeedback({ pasta: process.env.FEEDBACK || path.join(AQUI, 'feedback'), erro: Erro, ouve: async f => { try { return String(await roda(python(), ['-X', 'utf8', path.join(AQUI, 'tools', 'ouvir.py'), f])); } catch (e) { throw new Erro(/FALTA: ([^\n]*)/.exec(e.message)?.[1] || 'Não consegui transcrever. O áudio está guardado.'); } } });
const atual = criaAtualizador({ aqui: AQUI, porta: PORTA, repo: CFG.atualizaDe || 'DuckHuntDM/mini-editor', roda, python: () => python(), erro: Erro, fechaPorta: () => new Promise(r => { srv.close(() => r()); srv.closeAllConnections(); }),
  ocupado: () => filaExp.ver().on || [...exps.values()].some(x => x.estado === 'rodando') ? 'Há um vídeo exportando. Espere terminar para atualizar.' : '', tarefas: () => ativos > 0 || feedback.ver().notas.some(n => n.estado === 'ouvindo') });
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), json = (c, o) => { res.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  try {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) throw new Erro('Host inválido', 403);
    if (req.method !== 'GET' && req.headers['x-editor'] !== '1') throw new Erro('Pedido recusado', 403);   // barra pedidos de outros sites
    const r = rotas[req.method + ' ' + u.pathname]; if (r) return json(200, await r(u.searchParams, req));
    if (req.method !== 'GET') throw new Erro('Não existe', 404);
    if (u.pathname === '/api/skills/foto') { const id = u.searchParams.get('id') || '', f = u.searchParams.get('f') || ''; if (!/^[\w-]+$/.test(id) || !/^[\w-][\w .-]*\.(png|jpe?g|webp)$/i.test(f)) throw new Erro('Foto inválida'); return mandaArquivo(req, res, path.join(skills.PASTA, id, f)); }
    if (u.pathname === '/api/feedback/audio') return mandaArquivo(req, res, feedback.som(u.searchParams.get('id')));
    if (u.pathname === '/media') return mandaArquivo(req, res, permitido(u.searchParams.get('p')));
    if (u.pathname === '/epidemic') return mandaArquivo(req, res, epid.daBiblioteca(u.searchParams.get('arq')));
    if (u.pathname === '/mini') {             // miniatura de clipe/imagem
      const p = permitido(u.searchParams.get('p')), t = u.searchParams.get('t') || '1', k = 'mini_' + await chave(p, t), f = path.join(CACHE, k + '.jpg');
      await unico(k, async () => { if (!await existe(f)) await naFila(async () => { const s = VID.test(p) ? ['-ss', String(+t)] : []; await ff([...s, '-i', p, '-frames:v', '1', '-vf', 'scale=160:-2', f]); if (!await existe(f)) await ff(['-i', p, '-frames:v', '1', '-vf', 'scale=160:-2', f]); }); });
      return mandaArquivo(req, res, f, 'max-age=86400');
    }
    if (u.pathname.startsWith('/cache/')) return mandaArquivo(req, res, path.join(CACHE, path.basename(u.pathname)));
    if (u.pathname === '/lib/mediabunny.mjs') return mandaArquivo(req, res, path.join(AQUI, 'node_modules/mediabunny/dist/bundles/mediabunny.min.mjs'));
    const w = path.join(AQUI, 'web', u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)); if (!dentro(w, path.join(AQUI, 'web')) || !fs.existsSync(w)) throw new Erro('Não existe', 404);
    mandaArquivo(req, res, w);
  } catch (e) { if (!res.headersSent) json(e.code === 'ENOENT' ? 404 : Number.isInteger(e.code) ? e.code : 500, { erro: e.message }); else res.destroy(); }
});
srv.requestTimeout = 0;
srv.on('error', e => { if (e.code === 'EADDRINUSE' && process.env.ABRIR) { navegador(); console.log('O editor já estava aberto. Abri a janela dele no navegador.'); return; } console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso — o editor já deve estar aberto.` : e.message); process.exit(1); });
srv.listen(PORTA, '127.0.0.1', () => { console.log(`Mini Editor em http://localhost:${PORTA}\nDeixe esta janela aberta enquanto edita.`); if (process.env.ABRIR) navegador(); });
function navegador(resto = '') { spawn('rundll32.exe', ['url.dll,FileProtocolHandler', `http://localhost:${PORTA}${resto}`], { stdio: 'ignore' }).on('error', () => { }); }
