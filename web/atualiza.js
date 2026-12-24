// Botão Atualizar: mostra as novidades do GitHub e troca a versão com um clique.
const h = (t, p = {}, ...c) => { const e = document.createElement(t); for (const k in p) k in e || k.startsWith('on') ? e[k] = p[k] : e.setAttribute(k, p[k]); e.append(...c.filter(x => x != null)); return e; };
const api = async (m, u) => { const r = await fetch(u, { method: m, headers: { 'x-editor': '1' } }), j = await r.json(); if (!r.ok) throw new Error(j.erro || r.statusText); return j; }, espera = ms => new Promise(r => setTimeout(r, ms));
export function criaAtualiza({ ocupado, salva, pausa, foco }) {
  const bt = h('button', { className: 'fala atual', title: 'Procurar uma versão nova do editor' }, 'Atualizar'); let andando = false;
  const marca = r => { bt.textContent = r.nova && !r.propria ? 'Atualização disponível' : 'Atualizar'; bt.classList.toggle('tem', !!r.nova && !r.propria); };
  const confere = () => api('GET', '/api/versao').then(marca).catch(() => { }); setTimeout(confere, 4000); setInterval(confere, 3 * 3600e3);
  const lista = M => M.map(m => h('div', { className: 'nt' }, h('b', {}, m.t), m.l.length ? h('ul', {}, ...m.l.map(x => h('li', {}, x))) : null));
  function abre() {
    const corpo = h('div', { className: 'notas' }), bts = h('div', { className: 'bts' }), x = h('button', { className: 'x', ariaLabel: 'Fechar', onclick: () => d.close() }, '×'), d = h('dialog', { className: 'falas' }, h('header', {}, h('h2', {}, 'Atualizar o editor'), x), corpo, bts);
    d.addEventListener('cancel', e => { if (andando) e.preventDefault(); }); d.addEventListener('close', () => { d.remove(); foco(); }); document.body.append(d); d.showModal();
    const diz = (t, ...b) => { corpo.replaceChildren(...[t].flat().map(q => typeof q === 'string' ? h('p', { role: 'status' }, q) : q)); bts.replaceChildren(...b); }, fecha = () => h('button', { onclick: () => d.close() }, 'Fechar'); return { d, x, diz, fecha };
  }
  async function instala({ x, diz, fecha }) {
    const o = ocupado(); if (o) return diz(o, fecha()); andando = true; x.hidden = true; const barra = () => h('progress', {});
    try {
      diz(['Salvando os projetos abertos…', barra()]); await salva(); const { boot } = await api('POST', '/api/atualiza'); let fora = 0, ult = '';
      for (; ;) {
        await espera(600); let e; try { e = await api('GET', '/api/atualiza'); fora = 0; } catch { if (++fora > 120) throw new Error('O editor não reabriu sozinho. Feche a janela dele e abra de novo.'); continue; }
        if (e.boot !== boot) { if (e.resultado?.erro) throw new Error(e.resultado.erro); sessionStorage.setItem('atualizou', JSON.stringify(e.resultado || {})); return location.reload(); }
        if (e.falha) throw new Error(e.falha); if (e.passo && e.passo !== ult) diz([ult = e.passo, barra(), 'Não feche o editor. Ele reabre sozinho.']);
      }
    } catch (e) { andando = false; x.hidden = false; diz(['Não deu para atualizar.', e.message], fecha()); }
  }
  bt.onclick = async () => {
    pausa(); const j = abre(); j.diz('Procurando no GitHub…'); let r; try { r = await api('GET', '/api/versao?ja=1'); } catch (e) { return j.diz(e.message, j.fecha()); } marca(r); if (!j.d.open) return;
    if (!r.nova) return j.diz('Você já está na versão mais nova.', j.fecha());
    if (r.propria) return j.diz('Há novidades no projeto original, mas esta cópia tem mudanças próprias. Para não perder nada, junte as duas pelo git ou pelo botão Sync fork no GitHub.', j.fecha());
    j.diz([...lista(r.mudancas), 'Seus projetos, configurações, chave e skills não são alterados. O editor salva tudo e reabre sozinho.', ...(r.mexidos.length ? [`Você mudou ${r.mexidos.length === 1 ? 'um arquivo que a versão nova também muda' : r.mexidos.length + ' arquivos que a versão nova também muda'}: ${r.mexidos.join(', ')}. A sua versão vai para a pasta versoes-anteriores e a nova entra no lugar.`] : [])], h('button', { onclick: () => j.d.close() }, 'Agora não'), h('button', { className: 'pri', onclick: () => instala(j) }, 'Atualizar agora'));
  };
  try { const r = JSON.parse(sessionStorage.getItem('atualizou') || 'null'); sessionStorage.removeItem('atualizou'); if (r) { const j = abre(); j.diz(['Pronto, o editor está na versão nova.', ...lista(r.mudancas || []), ...(r.avisos || [])], j.fecha()); } } catch { }
  return bt;
}
