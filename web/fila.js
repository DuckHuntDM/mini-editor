// Exportar: escolha do formato e fila de exportação (um vídeo por vez, em segundo plano).
import { FORMATOS, ALTURAS, PADRAO, limpa, estima } from './formatos.js';
const h = (t, p = {}, ...c) => { const e = document.createElement(t); for (const k in p) k in e || k.startsWith('on') ? e[k] = p[k] : e.setAttribute(k, p[k]); e.append(...c.filter(x => x != null)); return e; };
const api = async (m, u, b) => { const r = await fetch(u, { method: m, headers: { 'x-editor': '1' }, body: b == null ? undefined : JSON.stringify(b) }), j = await r.json(); if (!r.ok) throw new Error(j.erro || r.statusText); return j; };
export const MB = v => v >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + ' GB' : (v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)) + ' MB', dura = s => s == null ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const falta = s => s > 90 ? Math.round(s / 60) + ' min' : Math.max(1, Math.ceil(s)) + ' s';
const ler = () => { try { return limpa(JSON.parse(localStorage.getItem('formato')) || PADRAO); } catch { return { ...PADRAO }; } }, guarda = o => localStorage.setItem('formato', JSON.stringify(o));
// campos de formato, qualidade e tamanho; muda() recebe as opções a cada troca
function campos(o, muda, curto) {
  const F = () => FORMATOS[o.fmt], f = h('select', { ariaLabel: 'Formato' }, ...Object.entries(FORMATOS).map(([k, v]) => h('option', { value: k }, v.nome))), m = h('input', { type: 'number', min: 1, max: 80, step: 1, ariaLabel: 'Limite em Mbps', title: 'Limite em Mbps: o arquivo não passa disso, nem nas cenas com mais movimento' }), a = h('select', { ariaLabel: 'Tamanho da imagem' }, ...Object.entries(ALTURAS).map(([k, v]) => h('option', { value: k }, v)));
  const mm = h('span', { className: 'un' }, m, ' Mbps'), nota = h('p', { className: 'nota' }), pinta = () => { f.value = o.fmt; m.value = o.mbps; a.value = o.alt; mm.style.visibility = F().fixo || F().som ? 'hidden' : ''; a.style.visibility = F().som ? 'hidden' : ''; nota.textContent = F().nota; }, troca = n => { Object.assign(o, limpa({ ...o, ...n })); pinta(); muda(o); };
  f.onchange = () => troca({ fmt: f.value, mbps: 0 }); m.onchange = () => troca({ mbps: +m.value }); a.onchange = () => troca({ alt: +a.value }); pinta(); return curto ? [f, mm, a] : [h('label', {}, 'Formato', f), h('label', {}, 'Limite', mm), h('label', {}, 'Imagem', a), nota];
}
const modal = (cls, ...c) => { const d = h('dialog', { className: cls }, ...c); document.body.append(d); d.addEventListener('close', () => d.remove()); d.onkeydown = e => e.stopPropagation(); d.showModal(); return d; };
// janela do botão Exportar: devolve { modo: 'agora' | 'fila', ...opções } ou null
export async function pedeFormato({ dur, w, h: alt, fps }) {
  const o = ler(), aj = (await api('GET', '/api/fila').catch(() => ({}))).ajuste || {}, t = h('b'), conta = () => { t.textContent = 'Cerca de ' + MB(estima(o, dur, w, alt, fps, aj[o.fmt] || FORMATOS[o.fmt].tip || 1)); };
  return new Promise(ok => { let r = null; const vai = modo => { guarda(o); r = { modo, ...o }; d.close(); }, d = modal('exp', h('h2', {}, 'Exportar vídeo'), h('div', { className: 'campos' }, ...campos(o, conta)), h('p', { className: 'tam' }, t, ` · ${dura(dur)} de duração`), h('div', { className: 'bts' }, h('button', { onclick: () => d.close() }, 'Cancelar'), h('button', { onclick: () => vai('fila') }, 'Mandar para a fila'), h('button', { className: 'pri', onclick: () => vai('agora') }, 'Exportar agora'))); conta(); d.addEventListener('close', () => ok(r)); });
}
export const poeNaFila = (dirs, o) => api('POST', '/api/fila', { acao: 'poe', dirs, ...o });
const NOMES = { espera: 'Na fila', rodando: 'Exportando', pronto: 'Pronto', erro: 'Falhou' };
let aberta = null;
export function telaFila({ confere, antes } = {}) {
  if (aberta) return; let est = { itens: [] }, t, arrasto = null, ass = '', vivo = true;
  const lista = h('div', { className: 'itens' }), msg = h('p', { className: 'nota', role: 'status' }), soma = h('span', { className: 'nota' }), bt = h('button', { className: 'pri' }), escolher = h('div', { className: 'escolher', hidden: true });
  const faz = async o => { try { msg.textContent = ''; est = await api('POST', '/api/fila', o); pinta(true); } catch (e) { msg.textContent = e.message; } };
  const passo = (i, n) => { const ids = est.itens.map(x => x.id), a = ids.indexOf(i.id), b = a + n; if (b < 0 || b >= ids.length) return; ids.splice(b, 0, ...ids.splice(a, 1)); faz({ acao: 'ordem', ids }); };
  function linha(i, n) {
    const roda = i.estado === 'rodando', o = { fmt: i.fmt, mbps: i.mbps, alt: i.alt }, l = h('div', { className: 'it ' + i.estado, draggable: !roda });
    l.append(h('span', { className: 'n' }, n + 1), h('div', { className: 'q' }, h('b', { title: i.dir }, i.nome), h('small', {}, `${i.onde ? i.onde + ' · ' : ''}${dura(i.dur)}`), i.falta ? h('small', { className: 'al' }, `Conferência com ${i.falta} item(ns) em aberto`) : null, i.erro ? h('small', { className: 'er' }, i.erro) : null),
      roda || i.estado === 'pronto' ? h('span', { className: 'fm' }, FORMATOS[i.fmt].nome) : h('span', { className: 'fm' }, ...campos(o, () => faz({ acao: 'muda', id: i.id, ...o }), true)),
      h('span', { className: 'mb', title: i.mb ? 'Tamanho do arquivo' : 'Tamanho aproximado' }, i.mb ? MB(i.mb) : '≈ ' + MB(i.est)),
      roda ? h('span', { className: 'es' }, h('progress', { max: 1, value: i.f }), h('small', {})) : h('span', { className: 'es' }, NOMES[i.estado]),
      h('span', { className: 'ac' }, ...(i.estado === 'pronto' ? [h('button', { onclick: () => api('POST', '/api/mostrar?' + new URLSearchParams({ p: i.saida })).catch(e => msg.textContent = e.message) }, 'Mostrar')] : i.estado === 'erro' ? [h('button', { onclick: () => faz({ acao: 'denovo', id: i.id }) }, 'Tentar de novo')] : roda ? [] : [h('button', { title: 'Subir', ariaLabel: 'Subir ' + i.nome, onclick: () => passo(i, -1) }, '↑'), h('button', { title: 'Descer', ariaLabel: 'Descer ' + i.nome, onclick: () => passo(i, 1) }, '↓')]), h('button', { title: roda ? 'Cancelar e tirar da fila' : 'Tirar da fila (não apaga nenhum arquivo)', ariaLabel: 'Tirar ' + i.nome, onclick: () => faz({ acao: 'tira', id: i.id }) }, '×')));
    l.ondragstart = e => { arrasto = i.id; e.dataTransfer.effectAllowed = 'move'; }; l.ondragend = () => arrasto = null; l.ondragover = e => { if (arrasto) e.preventDefault(); }; l.ondrop = e => { e.preventDefault(); if (!arrasto || arrasto === i.id) return; const ids = est.itens.map(x => x.id).filter(x => x !== arrasto), a = est.itens.findIndex(x => x.id === arrasto); ids.splice(ids.indexOf(i.id) + (a < n ? 1 : 0), 0, arrasto); arrasto = null; faz({ acao: 'ordem', ids }); };
    return l;
  }
  function pinta(ja) {
    const I = est.itens, esp = I.filter(i => i.estado === 'espera'), k = JSON.stringify([est.on, I.map(({ f, ...i }) => i)]);
    if (ja || k !== ass && !arrasto && !lista.contains(document.activeElement?.closest('select,input'))) { ass = k; lista.replaceChildren(...I.map(linha)); if (!I.length) lista.append(h('p', { className: 'vazio' }, 'A fila está vazia. Adicione projetos abaixo ou use Exportar dentro de um projeto.')); }
    const r = I.find(i => i.estado === 'rodando'), p = lista.querySelector('.rodando'); if (r && p) { p.querySelector('progress').value = r.f; const s = (Date.now() - r.ini) / 1000; p.querySelector('.es small').textContent = r.f >= .995 ? 'Finalizando…' : r.f > .03 ? `${Math.round(r.f * 100)}% · faltam cerca de ${falta(s / r.f - s)}` : 'Preparando o vídeo…'; }
    soma.textContent = esp.length ? `${esp.length} na fila · cerca de ${MB(esp.reduce((a, i) => a + i.est, 0))}` : ''; bt.textContent = est.on ? 'Parar' : 'Iniciar fila'; bt.disabled = !est.on && !esp.length; bt.className = est.on ? '' : 'pri'; bt.onclick = async () => { if (est.on) return faz({ acao: 'para' }); try { await antes?.(); } catch (e) { return msg.textContent = e.message; } faz({ acao: 'comeca' }); };
  }
  async function escolhe() {
    if (!escolher.hidden) { escolher.hidden = true; return; } escolher.hidden = false; escolher.replaceChildren('Procurando projetos…'); const { proj } = await api('GET', '/api/projetos'), S = new Set(), o = ler(), b = h('button', { className: 'pri', disabled: true }, 'Adicionar'), busca = h('input', { type: 'search', placeholder: 'Buscar projeto' }), L = h('div', { className: 'esc' });
    const ver = () => L.replaceChildren(...proj.filter(p => (p.nome + ' ' + p.onde).toLowerCase().includes(busca.value.toLowerCase())).map(p => { const c = h('input', { type: 'checkbox', checked: S.has(p.dir) }); c.onchange = () => { c.checked ? S.add(p.dir) : S.delete(p.dir); b.disabled = !S.size; b.textContent = S.size ? `Adicionar ${S.size}` : 'Adicionar'; }; return h('label', {}, c, h('b', {}, p.nome), h('small', {}, p.onde)); }));
    busca.oninput = ver; ver(); b.onclick = async () => { b.disabled = true; guarda(o); const D = [...S]; try { await antes?.(); est = await poeNaFila(D, o); for (const i of est.itens) if (D.includes(i.dir) && i.falta == null && confere) { const n = await confere(i.dir).catch(() => 0); if (n) avisos.set(i.dir, n); } escolher.hidden = true; junta(); pinta(true); } catch (e) { msg.textContent = e.message; b.disabled = false; } };
    escolher.replaceChildren(h('div', { className: 'linhaE' }, busca, ...campos(o, () => { }, true), b), L);
  }
  const avisos = new Map(), junta = () => { for (const i of est.itens) if (i.estado !== 'pronto' && avisos.get(i.dir)) i.falta = avisos.get(i.dir); };
  const d = aberta = modal('fila', h('header', {}, h('h2', {}, 'Fila de exportação'), h('button', { ariaLabel: 'Fechar', className: 'x', onclick: () => d.close() }, '×')), h('p', { className: 'nota' }, 'Exporta um por vez, de cima para baixo, sem travar a edição. Cada projeto sai como estava salvo quando chegou a vez dele.'), lista, escolher, msg, h('footer', {}, h('button', { onclick: escolhe }, 'Adicionar projetos'), h('button', { onclick: () => faz({ acao: 'limpa' }) }, 'Limpar prontos'), soma, bt));
  const olha = async () => { try { est = await api('GET', '/api/fila'); junta(); pinta(); } catch (e) { msg.textContent = 'O editor não respondeu. Confira se ele está aberto.'; } if (vivo) t = setTimeout(olha, 1000); }; d.addEventListener('close', () => { vivo = false; clearTimeout(t); aberta = null; }); olha();
  olha.primeira = (async () => { if (!confere) return; const { itens } = await api('GET', '/api/fila'); for (const i of itens) if (i.estado !== 'pronto') { const n = await confere(i.dir).catch(() => 0); if (n) avisos.set(i.dir, n); } })();
}
