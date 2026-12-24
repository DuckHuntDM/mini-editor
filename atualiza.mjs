// Atualizador: compara esta cópia com o GitHub, troca só o que mudou lá, guarda o que saiu e reabre o servidor.
// Se a versão nova não abrir, volta sozinho para a anterior. Nada é instalado sem o clique de quem usa.
import fs from 'node:fs'; import fsp from 'node:fs/promises'; import path from 'node:path'; import crypto from 'node:crypto'; import tls from 'node:tls'; import { spawn } from 'node:child_process';
const VOLTEI = 'A versão nova não instalou neste PC, então voltei para a anterior. Nada se perdeu.', TROCA = 77, SHA = /^[0-9a-f]{40}$/, MEU = /^(config\.json|fila\.json|presets-cor\.json|\.git|\.env|cache|node_modules|versoes-anteriores|skills|plugins|luts|feedback)(\/|$)|\.chave$/i;
const le = (f, p = '') => { try { return fs.readFileSync(f, 'utf8'); } catch { return p; } };
const blob = f => { try { const b = fs.readFileSync(f); return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); } catch { return null; } };   // mesma conta do git
const espera = ms => new Promise(r => setTimeout(r, ms));

export function criaAtualizador({ aqui, porta, repo, roda, python, ocupado, tarefas, fechaPorta, erro: Erro, fonte = process.env.ATUALIZA_FONTE }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) repo = 'DuckHuntDM/mini-editor';
  const API = fonte || `https://api.github.com/repos/${repo}`, PAC = fonte ? fonte + '/tar.gz' : `https://codeload.github.com/${repo}/tar.gz`, GIT = process.env.ATUALIZA_GIT || `https://github.com/${repo}.git`;
  const em = (...p) => path.join(aqui, ...p), noGit = fs.existsSync(em('.git')), VELHAS = em('versoes-anteriores'), boot = crypto.randomUUID();
  const minha = () => { const v = le(em('versao.txt')).trim(); return SHA.test(v) ? v : null; };
  let resultado = null, passo = null, falha = null, guardado = null; try { resultado = JSON.parse(process.env.MINI_RESULTADO || 'null'); } catch { }
  const git = async (...a) => String(await roda('git', ['-C', aqui, ...a], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })).trim();

  let certo = false; async function baixa(u, binario) {
    const f = () => fetch(u, { headers: { 'user-agent': 'mini-editor', accept: binario ? '*/*' : 'application/vnd.github+json' }, signal: AbortSignal.timeout(binario ? 300000 : 20000) }); let r;
    try { r = await f(); } catch (e) {           // antivírus que inspeciona a internet: usa os certificados do próprio sistema
      if (!certo && /CERT|SIGNATURE|ISSUER/.test(e.cause?.code || '') && tls.setDefaultCACertificates) { certo = true; tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...tls.getCACertificates('system')]); try { r = await f(); } catch { } }
      if (!r) throw new Erro('Não consegui falar com o GitHub. Confira a internet e tente de novo.', 502);
    }
    if (r.status === 403 || r.status === 429) throw new Erro('O GitHub pediu uma pausa. Tente de novo daqui a uma hora.', 502);
    if (!r.ok) throw Object.assign(new Erro(`O GitHub respondeu com erro ${r.status}.`, 502), { http: r.status }); return binario ? Buffer.from(await r.arrayBuffer()) : r.json();
  }
  // primeira linha de cada mudança e os tópicos dela
  const novidade = m => { const [t, ...r] = m.split('\n'); return { t: t.slice(0, 200), l: r.filter(x => /^- /.test(x)).map(x => x.slice(2, 300)) }; };
  const arvore = async sha => new Map((await baixa(`${API}/git/trees/${sha}?recursive=1`)).tree.filter(x => x.type === 'blob').map(x => [x.path, x.sha]));

  // ponta do main sem gastar as 60 consultas por hora da API: ela só é usada quando há mesmo versão nova
  const ponta = async () => fonte ? null : /([0-9a-f]{40}) refs\/heads\/main\b/.exec(String(await baixa(`https://github.com/${repo}.git/info/refs?service=git-upload-pack`, true)))?.[1];

  async function procura() {
    if (noGit) {
      let de; try { de = await git('rev-parse', 'HEAD'); await git('fetch', '-q', '--no-tags', GIT, 'main'); } catch (e) { throw new Erro(e.code === 'ENOENT' ? 'Esta pasta usa git, mas não achei o git neste PC.' : 'Não consegui falar com o GitHub. Confira a internet e tente de novo.', 502); }
      const para = await git('rev-parse', 'FETCH_HEAD'), [meus, novos] = (await git('rev-list', '--left-right', '--count', de + '...' + para)).split(/\s+/).map(Number); if (!novos) return { nova: false, de };
      return { nova: true, de, para, propria: meus > 0, mexidos: [], mudancas: (await git('log', '--no-merges', '--format=%B%x00', '-12', de + '..' + para)).split('\0').map(x => x.trim()).filter(Boolean).map(novidade) };
    }
    const de = minha(); if (!de) { const c = await baixa(API + '/commits/main'); return { nova: true, de: null, para: c.sha, mexidos: [], mudancas: [novidade(c.commit.message)] }; }
    if (await ponta().catch(e => { if (/internet/.test(e.message)) throw e; }) === de) return { nova: false, de };
    let c; try { c = await baixa(`${API}/compare/${de}...main`); } catch (e) { if (e.http === 404) return { nova: true, de, para: null, propria: true, mexidos: [], mudancas: [] }; throw e; }
    if (c.status === 'identical' || c.status === 'behind') return { nova: false, de };
    const para = c.commits.length >= c.ahead_by ? c.commits.at(-1).sha : (await baixa(API + '/commits/main')).sha, A = await arvore(de), B = await arvore(para);
    return { nova: true, de, para, propria: c.status === 'diverged', mudancas: c.commits.filter(x => (x.parents?.length || 1) < 2).slice(-12).reverse().map(x => novidade(x.commit.message)),
      mexidos: [...A].filter(([f, s]) => f !== 'versao.txt' && !MEU.test(f) && B.get(f) !== s && ![s, B.get(f) ?? null].includes(blob(em(f)))).map(x => x[0]) };
  }
  // o GitHub limita as consultas: a verificação automática reaproveita por 30 min, o clique só por 15 s
  let vez = null; const ver = async ja => { if (guardado && Date.now() - guardado.h < (ja ? 15e3 : 18e5)) return guardado.r; const r = await (vez ??= procura().finally(() => vez = null)); guardado = { h: Date.now(), r }; return r; };

  const npm = () => roda('npm install --no-audit --no-fund', [], { shell: true, cwd: aqui });
  async function desfaz(V) {
    if (V.git) await git('reset', '--keep', V.git); else { for (const f of V.trocados) { await fsp.mkdir(path.dirname(em(f)), { recursive: true }); await fsp.copyFile(path.join(V.pasta, f), em(f)); } for (const f of V.novos) await fsp.rm(em(f), { force: true }); }
    if (V.npm) await npm().catch(e => console.error(e.message));
  }
  async function depende(V, mudou, avisos) {
    if (mudou('package-lock.json') || mudou('package.json')) { passo = 'Atualizando os componentes…'; V.npm = true; await npm(); }
    if (mudou('requirements.txt')) { passo = 'Atualizando os componentes do Python…'; try { await roda(python(), ['-m', 'pip', 'install', '-r', 'requirements.txt'], { cwd: aqui }); } catch { avisos.push('Os componentes do Python não atualizaram. Na pasta do editor, rode: python -m pip install -r requirements.txt'); } }
    passo = 'Conferindo a versão nova…'; await roda(process.execPath, ['--check', em('server.mjs')]);
  }
  async function troca(I) {
    const avisos = [];
    if (noGit) { const V = { git: I.de }; passo = 'Baixando a versão nova…'; try { await git('merge', '--ff-only', '-q', I.para); } catch { throw new Erro('Você mudou arquivos que a atualização também muda. Guarde as suas mudanças (git commit ou git stash) e tente de novo.'); }
      try { const D = (await git('diff', '--name-only', I.de, I.para)).split('\n'); await depende(V, f => D.includes(f), avisos); } catch (e) { console.error(e.message); await desfaz(V); throw new Erro(VOLTEI); } return { V, avisos }; }
    const tmp = path.join(VELHAS, '_novo'), sai = path.join(tmp, 'x'); await fsp.rm(tmp, { recursive: true, force: true }); await fsp.mkdir(sai, { recursive: true });
    try {
      passo = 'Baixando a versão nova…'; await fsp.writeFile(path.join(tmp, 'p.tgz'), await baixa(`${PAC}/${I.para}`, true)); await roda('tar', ['-xzf', '../p.tgz', '--strip-components=1'], { cwd: sai });
      const N = (await fsp.readdir(sai, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).map(e => path.relative(sai, path.join(e.parentPath, e.name)).replaceAll('\\', '/')).filter(f => !MEU.test(f) && f !== 'versao.txt'); if (!N.includes('server.mjs') || !N.includes('web/app.js')) throw new Erro('O pacote veio incompleto. Nada foi mudado.', 502);
      passo = 'Guardando a versão atual…'; const A = I.de ? await arvore(I.de) : new Map(), P = [], tem = new Set(N);
      for (const f of N) { const n = blob(path.join(sai, f)), m = blob(em(f)); if (m !== n && (!A.has(f) || A.get(f) !== n)) P.push(f); }        // o que só você mudou fica como está
      const some = [...A.keys()].filter(f => !tem.has(f) && !MEU.test(f) && f !== 'versao.txt' && blob(em(f)) === A.get(f)), pasta = path.join(VELHAS, new Date().toISOString().slice(0, 19).replace(/\D/g, '').replace(/^(.{8})/, '$1-'));
      const V = { pasta, trocados: [...P, ...some, 'versao.txt'].filter(f => fs.existsSync(em(f))), novos: P.filter(f => !fs.existsSync(em(f))) }; if (!fs.existsSync(em('versao.txt'))) V.novos.push('versao.txt');
      for (const f of V.trocados) { await fsp.mkdir(path.dirname(path.join(pasta, f)), { recursive: true }); await fsp.copyFile(em(f), path.join(pasta, f)); }
      const muda = new Set(P); try {
        passo = 'Trocando os arquivos…'; for (const f of P) { await fsp.mkdir(path.dirname(em(f)), { recursive: true }); await fsp.copyFile(path.join(sai, f), em(f)); } for (const f of some) await fsp.rm(em(f), { force: true });
        await depende(V, f => muda.has(f), avisos); await fsp.writeFile(em('versao.txt'), I.para + '\n');
      } catch (e) { passo = 'Voltando para a versão anterior…'; console.error(e.message); await desfaz(V); throw new Erro(VOLTEI); }
      for (const v of (await fsp.readdir(VELHAS)).filter(v => /^\d{8}-\d{6}$/.test(v)).sort().slice(0, -3)) await fsp.rm(path.join(VELHAS, v), { recursive: true, force: true });
      if (I.mexidos.length) avisos.push('Os arquivos que você tinha mudado estão guardados em ' + path.relative(aqui, pasta)); return { V, avisos };
    } finally { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => { }); }
  }
  // o primeiro processo continua de pé só para segurar a janela e reabrir o servidor
  async function lanca(V, res) {
    const env = { ...process.env, MINI_FILHO: '1', MINI_RESULTADO: JSON.stringify(res) }; delete env.ABRIR; let prox = null, vivo = false, fim = false;
    const c = spawn(process.execPath, [em('server.mjs')], { cwd: process.cwd(), env, windowsHide: true, stdio: ['inherit', 'inherit', 'inherit', 'ipc'] }), mata = () => c.kill(); process.on('exit', mata); c.on('message', m => prox = m); c.on('error', () => { });
    c.on('close', async cod => {
      fim = true; process.off('exit', mata); if (cod === TROCA && prox) return lanca(prox.V, prox.res); if (vivo || !V) process.exit(cod ?? 1);
      console.error('A versão nova não abriu. Voltando para a anterior.'); try { await desfaz(V); } catch (e) { console.error('Não consegui voltar: ' + e.message); process.exit(1); } lanca(null, { erro: 'A versão nova não abriu neste PC, então voltei para a anterior. Nada se perdeu.' });
    });
    for (let i = 0; i < 100 && !fim && !vivo; i++) { await espera(300); try { vivo = (await (await fetch(`http://127.0.0.1:${porta}/api/ping`, { signal: AbortSignal.timeout(2000) })).json()).app === 'mini-editor'; } catch { } } if (!vivo && !fim) c.kill();
  }
  async function instala() {
    if (passo) return; const o = ocupado(); if (o) throw new Erro(o, 409); falha = null; passo = 'Procurando a versão nova…';
    (async () => {
      for (let i = 0; tarefas(); i++) { if (i > 600) throw new Erro('O editor ainda está terminando uma tarefa. Tente de novo daqui a pouco.'); passo = 'Esperando o editor terminar o que está fazendo…'; await espera(300); }
      const I = await ver(true); if (!I.nova) throw new Erro('Você já está na versão mais nova.'); if (I.propria) throw new Erro('Esta cópia tem mudanças próprias. Junte as novidades pelo git ou pelo botão Sync fork no GitHub.');
      const { V, avisos } = await troca(I), res = { ok: true, avisos, mudancas: I.mudancas }; passo = 'Reabrindo o editor…'; await espera(700); await fechaPorta();
      if (process.send) process.send({ V, res }, () => process.exit(TROCA)); else lanca(V, res);
    })().catch(e => { console.error('Atualização: ' + e.message); falha = e.message; passo = null; });
  }
  return { ver, estado: () => ({ boot, passo, falha, resultado }), instala: async () => { await instala(); return { boot }; } };
}
