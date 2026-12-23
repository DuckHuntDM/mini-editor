// Epidemic Sound: biblioteca já baixada (Documentos\Epidemic Sound) e conexão oficial (servidor MCP deles, com a chave da conta do usuário).
import fs from 'node:fs/promises'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), COFRE = path.join(AQUI, 'epidemic.chave'), URL_MCP = process.env.EPIDEMIC_URL || 'https://mcp.epidemicsound.com/mcp-service/mcp';
export const BIB = process.env.EPIDEMIC_BIB || path.join(os.homedir(), 'Documents', 'Epidemic Sound'); const AUD = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;
class Erro extends Error { constructor(m, c = 400) { super(m); this.code = c; } }

export async function biblioteca() {
  const out = []; for (const [d, tipo] of [['Music', 'musica'], ['SFX', 'sfx']]) for (const f of await fs.readdir(path.join(BIB, d)).catch(() => [])) if (AUD.test(f)) { const s = await fs.stat(path.join(BIB, d, f)); out.push({ arq: d + '/' + f, tipo, nome: f.replace(AUD, '').replace(/^\d+_/, ''), quando: s.mtimeMs }); }
  return out.sort((a, b) => b.quando - a.quando);
}
export function daBiblioteca(arq) { const p = path.resolve(BIB, arq || ''); if (!p.startsWith(path.resolve(BIB) + path.sep) || !AUD.test(p)) throw new Erro('Arquivo fora da biblioteca', 403); return p; }

// chave guardada com a proteção do Windows (DPAPI): só abre neste usuário e neste PC
const ps = (script, entrada) => new Promise((ok, no) => { const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true }); let o = '', e = ''; c.stdout.on('data', d => o += d); c.stderr.on('data', d => e += d); c.on('error', no); c.on('close', x => x ? no(new Error('O Windows não conseguiu proteger a chave.')) : ok(o.trim())); c.stdin.end(entrada); });
let chave, sessao, ferr, seq = 0;
async function leChave() { if (chave) return chave; const c = await fs.readFile(COFRE, 'utf8').catch(() => ''); if (!c) return ''; try { return chave = await ps('$s=[Console]::In.ReadToEnd().Trim()|ConvertTo-SecureString;[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))', c); } catch { return ''; } }
export const temChave = async () => !!await leChave();
export async function guardaChave(k) {
  k = String(k || '').trim(); if (!/^[\x21-\x7e]{8,}$/.test(k)) throw new Erro('Essa chave não parece completa. Copie de novo no site da Epidemic Sound.'); const antes = chave; chave = k; sessao = ferr = null;
  try { await lista(); } catch (e) { chave = antes; sessao = ferr = null; throw e; }
  await fs.writeFile(COFRE, await ps('[Console]::In.ReadToEnd().Trim()|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString', k)); return { ok: true };
}
export async function esqueceChave() { chave = sessao = ferr = null; await fs.rm(COFRE, { force: true }); return { ok: true }; }

async function posta(o, espera = true) {
  const k = await leChave(); if (!k) throw new Erro('Conecte sua conta da Epidemic Sound primeiro.', 401);
  let r; try { r = await fetch(URL_MCP, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + k, ...(sessao ? { 'mcp-session-id': sessao, 'mcp-protocol-version': '2025-03-26' } : {}) }, body: JSON.stringify(o), signal: AbortSignal.timeout(60000) }); } catch { throw new Erro('A Epidemic Sound não respondeu. Confira a internet e tente de novo.', 502); }
  if (r.status === 401 || r.status === 403) throw new Erro('A Epidemic Sound recusou a chave. Ela vale por um ano; crie outra no site deles, em Conta → API keys.', 401);
  if (r.status === 404 && sessao) { sessao = null; throw Object.assign(new Error('sessão vencida'), { vencida: true }); } if (r.status === 429) throw new Erro('A Epidemic Sound pediu uma pausa. Tente de novo em um minuto.', 429);
  if (!r.ok) throw new Erro('A Epidemic Sound respondeu com erro ' + r.status + '.', 502); sessao = r.headers.get('mcp-session-id') || sessao; if (!espera) { await r.arrayBuffer(); return; }
  const t = await r.text(), ms = /event-stream/.test(r.headers.get('content-type') || '') ? t.split(/\r?\n\r?\n/).map(b => b.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n')).filter(Boolean) : [t];
  for (const m of ms) { let j; try { j = JSON.parse(m); } catch { continue; } if (j.id === o.id) { if (j.error) throw new Erro('Epidemic Sound: ' + j.error.message, 502); return j.result; } } throw new Erro('A Epidemic Sound mandou uma resposta que o editor não entendeu.', 502);
}
async function rpc(method, params, de2 = false) {
  if (!sessao) { await posta({ jsonrpc: '2.0', id: ++seq, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'mini-editor', version: '1.0' } } }); await posta({ jsonrpc: '2.0', method: 'notifications/initialized' }, false); }
  try { return await posta({ jsonrpc: '2.0', id: ++seq, method, params }); } catch (e) { if (e.vencida && !de2) return rpc(method, params, true); throw e; }
}
async function lista() { if (!ferr) { ferr = new Map(); let cursor; do { const r = await rpc('tools/list', cursor ? { cursor } : {}); for (const t of r.tools || []) ferr.set(t.name, t); cursor = r.nextCursor; } while (cursor); } return ferr; }

async function chama(nome, args) {
  const t = (await lista()).get(nome); if (!t) throw new Erro(`A Epidemic Sound não oferece mais a função ${nome}.`, 502); const r = await rpc('tools/call', { name: nome, arguments: args }); const txt = (r.content || []).filter(c => c.type === 'text').map(c => c.text);
  if (r.isError) throw new Erro('Epidemic Sound: ' + (txt.join(' ').slice(0, 300) || 'pedido recusado'), 502); const d = [r.structuredContent, ...txt.map(x => { try { return JSON.parse(x); } catch { return x; } }), ...(r.content || []).filter(c => c.type !== 'text')].filter(x => x != null); return d;
}
export const funcoes = async () => [...(await lista()).values()];       // esquemas publicados por eles, para diagnóstico
function* anda(o, k = '') { yield [k, o]; if (o && typeof o === 'object') for (const x in o) yield* anda(o[x], x); }
const urls = o => [...anda(o)].flatMap(([k, v]) => typeof v === 'string' ? (v.match(/https:\/\/[^\s"'<>)\]]+/g) || []).map(u => [k, u]) : []);
export async function busca(tipo, texto) {
  const sfx = tipo === 'sfx', d = await chama(sfx ? 'SearchSoundEffects' : 'SearchRecordings', { first: 30, ...(texto.trim() ? { query: { term: texto.trim() } } : {}) }), vistos = new Map();
  for (const [, o] of anda(d)) { if (!o || typeof o !== 'object' || Array.isArray(o)) continue; const id = o.id ?? o.recordingId ?? o.soundEffectId ?? o.trackId, nome = o.title ?? o.trackTitle ?? (sfx || o.audioFile || o.bpm ? o.name : undefined); if (id == null || typeof nome !== 'string' || vistos.has(String(id))) continue;
    const U = urls(o), som = U.find(([, u]) => /\.(mp3|m4a|aac|ogg|wav)(\?|$)/i.test(u)) || U.find(([k]) => /preview|audio|stream|lqmp3|mp3/i.test(k)); let dur, art = []; for (const [k, v] of anda(o)) { if (dur == null && /duration|length/i.test(k) && Number.isFinite(+v) && +v > 0) dur = /ms|milli/i.test(k) || +v > 3600 ? +v / 1000 : +v; if (/artist/i.test(k)) for (const [q, w] of anda(v, k)) if (typeof w === 'string' && /name|artist/i.test(q) && art.length < 2 && !art.includes(w)) art.push(w); }
    vistos.set(String(id), { id: String(id), tipo, nome, dur, artista: art.join(', '), bpm: Number(o.bpm) || undefined, previa: som?.[1] }); }
  return [...vistos.values()].slice(0, 40);
}
export async function baixa(tipo, id, nome, pasta) {
  const d = await chama(tipo === 'sfx' ? 'DownloadSoundEffect' : 'DownloadRecording', { id, options: tipo === 'sfx' ? { fileType: 'MP3' } : { fileType: 'MP3', stemType: 'FULL' } });
  let b, ext; const bin = [...anda(d)].find(([k, v]) => /^(blob|data)$/.test(k) && typeof v === 'string' && v.length > 5000 && !/^https?:/.test(v));
  if (bin) b = Buffer.from(bin[1], 'base64'); else { const U = urls(d), u = U.find(([k, x]) => /\.(mp3|wav|m4a)(\?|$)/i.test(x)) || U.find(([k]) => /download|url/i.test(k)) || U[0]; if (!u) throw new Erro('A Epidemic Sound não mandou o arquivo. Para baixar é preciso ter assinatura ativa.', 502);
    const r = await fetch(u[1], { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Erro('O download da Epidemic Sound falhou (' + r.status + ').', 502); b = Buffer.from(await r.arrayBuffer()); }
  const cab = b.subarray(0, 12).toString('latin1'); ext = /^RIFF/.test(cab) ? '.wav' : /ftyp/.test(cab) ? '.m4a' : '.mp3';
  if (b.length < 1000 || b.length > 300e6 || /^\s*[<{]/.test(b.subarray(0, 20).toString('latin1'))) throw new Erro('O arquivo que veio da Epidemic Sound não é um áudio.', 502); await fs.mkdir(pasta, { recursive: true }); const n = (nome || id).replace(/[\\/:*?"<>|\x00-\x1f]/g, '').slice(0, 90).trim() || id; let f = path.join(pasta, n + ext); if ((await fs.readFile(f).catch(() => null))?.equals(b)) return f; for (let i = 2; await fs.stat(f).catch(() => 0); i++) f = path.join(pasta, `${n} (${i})${ext}`); await fs.writeFile(f, b, { flag: 'wx' }); return f;
}
