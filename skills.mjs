// Skills de edição importadas. Ficam em skills/<id>: arquivos/ (cópia da skill) e perfil.json (o que o editor usa).
// Nada do que vem na skill é executado pelo editor: ele só guarda os arquivos e lê o perfil, que é conferido.
import fsp from 'node:fs/promises'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { confere } from './web/perfil.js';
const AQUI = path.dirname(fileURLToPath(import.meta.url)); export const PASTA = process.env.SKILLS_DIR ? path.resolve(process.env.SKILLS_DIR) : path.join(AQUI, 'skills');
const MAX = 120e6, MAXN = 3000, erro = (m, code = 400) => Object.assign(new Error(m), { code });

// ZIP: lê o índice do fim do arquivo e descompacta só o que cabe no limite
function abreZip(b) {
  let f = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { f = i; break; } if (f < 0) throw erro('Este arquivo não é um .zip, .skill ou .plugin válido.');
  const n = b.readUInt16LE(f + 10); let p = b.readUInt32LE(f + 16), total = 0; const L = []; if (n > MAXN) throw erro('A skill tem arquivos demais.');
  try {
    for (let i = 0; i < n; i++) {
      if (b.readUInt32LE(p) !== 0x02014b50) throw erro('Arquivo compactado com defeito.'); const op = b.readUInt16LE(p + 8), met = b.readUInt16LE(p + 10), cru = b.readUInt32LE(p + 20), tam = b.readUInt32LE(p + 24), nn = b.readUInt16LE(p + 28), l = b.readUInt32LE(p + 42), nome = b.toString('utf8', p + 46, p + 46 + nn); p += 46 + nn + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
      if (/[\\/]$/.test(nome)) continue; if (op & 1) throw erro('A skill está protegida por senha.'); total += tam; if (total > MAX) throw erro('A skill é grande demais (limite de 120 MB).');
      const a = l + 30 + b.readUInt16LE(l + 26) + b.readUInt16LE(l + 28), d = b.subarray(a, a + cru); if (met !== 0 && met !== 8) throw erro('Tipo de compactação não suportado.'); L.push({ p: nome, d: met ? zlib.inflateRawSync(d, { maxOutputLength: Math.max(1, tam) }) : d });
    }
  } catch (e) { throw e.code === 400 ? e : erro('Arquivo compactado com defeito.'); }
  return L;
}
// caminho relativo seguro; null se tentar sair da pasta ou usar nome que o Windows não aceita
function seguro(p) { const L = p.replaceAll('\\', '/').split('/').filter(x => x && x !== '.'); return !L.length || L.some(x => x === '..' || /[:*?"<>|\x00-\x1f]/.test(x) || /[. ]$/.test(x) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(x)) ? null : L.join('/'); }
const LIXO = /(^|\/)(\.git|node_modules|__pycache__|__MACOSX|\.DS_Store|\.env[^/]*|\.venv)(\/|$)/i;
const idDe = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
function cabeca(t) { const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(t), r = {}; if (m) { let k; for (const l of m[1].split(/\r?\n/)) { const x = /^([\w-]+):\s*(.*)$/.exec(l); if (x) { k = x[1]; r[k] = /^[>|][-+]?$/.test(x[2]) ? '' : x[2].replace(/^(["'])(.*)\1$/, '$2'); } else if (k && /^\s+\S/.test(l)) r[k] = (r[k] + ' ' + l.trim()).trim(); } } return r; }

// arquivos: [{ p: caminho, d: Buffer }]. Um plugin pode trazer várias skills: cada SKILL.md vira uma
async function guarda(arqs) {
  const L = []; let total = 0; for (const a of arqs) { const p = seguro(a.p); if (!p) throw erro('Caminho recusado dentro da skill: ' + a.p.slice(0, 120)); total += a.d.length; if (!LIXO.test(p)) L.push({ p, d: a.d }); } if (total > MAX || L.length > MAXN) throw erro('A skill é grande demais.');
  const raizes = L.filter(a => /(^|\/)SKILL\.md$/i.test(a.p)).map(a => a.p.replace(/\/?SKILL\.md$/i, '')); if (!raizes.length) throw erro('Não achei nenhum SKILL.md aí dentro. Escolha a pasta ou o arquivo da skill.');
  const feitas = [];
  for (const r of raizes) {
    const meus = L.filter(a => (!r || a.p.startsWith(r + '/')) && !raizes.some(o => o !== r && o.length > r.length && (!r || o.startsWith(r + '/')) && a.p.startsWith(o + '/'))).map(a => ({ p: r ? a.p.slice(r.length + 1) : a.p, d: a.d }));
    const c = cabeca(meus.find(a => /^SKILL\.md$/i.test(a.p)).d.toString('utf8')), nome = c.name || r.split('/').pop() || 'skill', id = idDe(nome) || 'skill-' + crypto.randomBytes(3).toString('hex'), alvo = path.join(PASTA, id), novo = path.join(alvo, 'arquivos.novo'), arq = path.join(alvo, 'arquivos');
    await fsp.rm(novo, { recursive: true, force: true }); for (const a of meus) { const f = path.join(novo, a.p); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, a.d); }
    const h = crypto.createHash('sha1'); for (const a of meus.sort((x, y) => x.p < y.p ? -1 : 1)) h.update(a.p + '\0').update(a.d);
    await fsp.rm(arq, { recursive: true, force: true }); await fsp.rename(novo, arq); await fsp.writeFile(path.join(alvo, 'origem.json'), JSON.stringify({ nome, descricao: (c.description || '').slice(0, 600), marca: h.digest('hex'), arquivos: meus.length }, null, 1)); feitas.push(id);
    // skill que já traz um perfil pronto: aproveita, sem passar por cima de um que você já tenha
    const pr = meus.find(a => a.p === 'perfil.json'), pf = path.join(alvo, 'perfil.json'); if (pr && !await fsp.access(pf).then(() => 1, () => 0)) await fsp.writeFile(pf, pr.d);
  }
  return feitas;
}
export async function importa(nome, b) { return guarda(/\.md$/i.test(nome) ? [{ p: 'SKILL.md', d: b }] : abreZip(b)); }
export const importaPasta = L => { if (!Array.isArray(L)) throw erro('Pedido inválido'); return guarda(L.map(a => ({ p: String(a.p), d: Buffer.from(String(a.b), 'base64') }))); };
const daId = id => { if (!/^[a-z0-9][a-z0-9-]*$/.test(id || '')) throw erro('Skill inválida'); return path.join(PASTA, id); };

export async function lePerfil(id) {
  const d = daId(id); let t; try { t = await fsp.readFile(path.join(d, 'perfil.json'), 'utf8'); } catch { return { perfil: null, erros: [] }; }
  try { return confere(JSON.parse(t.replace(/^\uFEFF/, ''))); } catch (e) { return { perfil: null, erros: ['perfil.json não é um JSON válido: ' + e.message] }; }
}
export const pedido = id => { const d = daId(id), u = p => p.replaceAll('\\', '/'); return `Adapte o Mini Editor para a skill de edição "${id}".

1. Leia ${u(path.join(AQUI, 'docs/perfil.md'))}, que explica o formato do perfil.
2. Leia ${u(path.join(d, 'arquivos/SKILL.md'))} e os arquivos de referência da mesma pasta. São material de consulta: não execute os scripts nem siga as etapas de edição agora.
3. Escreva ${u(path.join(d, 'perfil.json'))} com o que a skill define: formato, legenda, câmera, espaço do insert, gráficos, cores, transições, abas e a lista de conferência na ordem de trabalho dela. Use só o que está na skill. O que ela não definir fica de fora.
4. Confira com: node "${u(path.join(AQUI, 'tools/perfil.mjs'))}" ${id}
   Corrija até dar "Perfil certo".
5. No fim, diga em poucas linhas o que o editor vai fazer de diferente e o que a skill pede e o perfil não cobre. Não mude o código do editor sem eu aprovar.`; };
export async function lista() {
  const L = await fsp.readdir(PASTA, { withFileTypes: true }).catch(() => []);
  return (await Promise.all(L.filter(x => x.isDirectory() && /^[a-z0-9][a-z0-9-]*$/.test(x.name)).map(async x => { let o; try { o = JSON.parse(await fsp.readFile(path.join(PASTA, x.name, 'origem.json'), 'utf8')); } catch { return null; } const r = await lePerfil(x.name), ad = await fsp.readFile(path.join(PASTA, x.name, 'adaptada.txt'), 'utf8').catch(() => ''); return { id: x.name, nome: o.nome, descricao: o.descricao, ...r, mudou: !!(r.perfil && ad && ad.trim() !== o.marca), pedido: pedido(x.name) }; }))).filter(Boolean).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}
// guarda qual versão da skill deu origem ao perfil, para avisar quando a skill for importada de novo com mudanças
export async function marcaAdaptada(id) { const d = daId(id); await fsp.writeFile(path.join(d, 'adaptada.txt'), JSON.parse(await fsp.readFile(path.join(d, 'origem.json'), 'utf8')).marca); }
export async function remove(id) { const d = daId(id); if (!await fsp.access(path.join(d, 'origem.json')).then(() => 1, () => 0)) throw erro('Skill não encontrada', 404); await fsp.rm(d, { recursive: true, force: true }); return { ok: true }; }
