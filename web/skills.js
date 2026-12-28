// Skills de edição: importar na tela inicial e usar o perfil dentro do editor.
export function telaSkills({ h, api, avisa, dialogo, fecha }, alvo) {
  const zip = h('input', { type: 'file', accept: '.zip,.skill,.plugin,.md', hidden: true }), pasta = h('input', { type: 'file', hidden: true, webkitdirectory: true });
  const b64 = async f => { const u = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const fim = async ids => { await pinta(); avisa(ids.length > 1 ? ids.length + ' skills importadas.' : 'Skill importada.'); const s = L.find(x => x.id === ids[0]); if (ids.length === 1 && s && !s.perfil) adapta(s); };
  const manda = async f => { if (!f) return; if (f.size > 120e6) throw new Error('A skill é grande demais (limite de 120 MB).'); const r = await fetch('/api/skills/importar?' + new URLSearchParams({ nome: f.name }), { method: 'POST', headers: { 'x-editor': '1' }, body: f }), j = await r.json(); if (!r.ok) throw new Error(j.erro); await fim(j.ids); };
  zip.onchange = async () => { const f = zip.files[0]; zip.value = ''; await manda(f); };
  pasta.onchange = async () => { const F = [...pasta.files].filter(f => !/(^|\/)(\.git|node_modules|__pycache__|\.venv)\//.test(f.webkitRelativePath)); pasta.value = ''; if (!F.length) return; if (!F.some(f => /(^|\/)SKILL\.md$/i.test(f.webkitRelativePath))) throw new Error('Essa pasta não tem nenhum SKILL.md.'); if (F.reduce((a, f) => a + f.size, 0) > 85e6) throw new Error('A pasta é grande demais. Escolha só a pasta da skill.'); avisa('Lendo a skill…', 60000); await fim((await api('POST', '/api/skills/pasta', await Promise.all(F.map(async f => ({ p: f.webkitRelativePath, b: await b64(f) }))))).ids); };
  let L = [];
  async function copia(t) { try { await navigator.clipboard.writeText(t); avisa('Pedido copiado. Cole no Claude Code.'); return true; } catch { return false; } }
  function adapta(s) {
    const t = h('textarea', { value: s.pedido, readOnly: true, rows: 11, ariaLabel: 'Pedido para o Claude' });
    dialogo(s.perfil ? 'Adaptar de novo' : 'Falta adaptar o editor', '', false, ['Fechar', fecha], ['Já terminou', async () => { await pinta(); const n = L.find(x => x.id === s.id); if (n?.perfil && !n.mudou) { fecha(); avisa('Pronto: o editor já segue a skill ' + n.nome + '.'); } else avisa(n?.erros.length ? 'O perfil ainda tem erros: ' + n.erros[0] : 'O Claude ainda não terminou o perfil desta skill.', 7000); }], ['Copiar pedido', async () => { if (!await copia(s.pedido)) { t.select(); avisa(document.execCommand('copy') ? 'Pedido copiado. Cole no Claude Code.' : 'Selecione o texto e copie com Ctrl+C.'); } }, 'pri']);
    document.querySelector('#dm').replaceChildren(h('p', {}, 'O Claude lê a skill uma vez e escreve o perfil que o editor usa. Copie o pedido, cole no Claude Code e volte aqui quando ele terminar.'), t, h('p', { className: 'dica' }, 'Importe só skills de quem você confia: o Claude vai ler o texto dela.'));
  }
  const tira = s => dialogo('Remover skill', `Remover "${s.nome}" do editor? A cópia importada e o perfil serão apagados. A skill original e seus projetos continuam como estão.`, false, ['Cancelar', fecha], ['Remover', async () => { await api('POST', '/api/skills/remover', { id: s.id }); fecha(); await pinta(); }]);
  async function pinta() {
    L = await api('GET', '/api/skills');
    alvo.replaceChildren(h('h2', {}, 'Skills de edição'), h('p', { className: 'dica' }, 'Importe a skill que você usa para editar. O editor passa a abrir com o estilo, os gráficos e a conferência dela.'),
      h('div', { className: 'lk' }, h('button', { className: 'pri', onclick: () => zip.click() }, 'Importar arquivo'), h('button', { onclick: () => pasta.click() }, 'Importar pasta'), zip, pasta),
      ...(L.length ? [h('div', { className: 'lista sk' }, ...L.map(s => h('article', {}, h('b', {}, s.perfil?.nome || s.nome), h('span', { className: 'es ' + (s.erros.length ? 'ruim' : s.perfil && !s.mudou ? 'bom' : '') }, s.erros.length ? 'Perfil com erro' : !s.perfil ? 'Falta adaptar' : s.mudou ? 'A skill mudou: adapte de novo' : 'Pronta'),
        h('p', { title: s.descricao }, s.erros.length ? s.erros[0] : s.perfil?.descricao || s.descricao), h('div', { className: 'lk' }, h('button', { onclick: () => adapta(s), className: s.perfil && !s.mudou ? '' : 'pri' }, s.perfil ? 'Adaptar de novo' : 'Adaptar com o Claude'), h('button', { onclick: () => tira(s) }, 'Remover')))))] : []));
  }
  alvo.ondragover = e => e.preventDefault(); alvo.ondrop = async e => { e.preventDefault(); e.stopPropagation(); await manda(e.dataTransfer.files[0]); };
  return pinta();
}

// aba Skill dentro do editor
export function painelSkill({ h, nomeAba, P, L, atual, escolhe, poe, estilo, mudou, vaiAba, TRANSICOES, poeTrans }) {
  const pf = atual?.perfil, sel = h('select', { ariaLabel: 'Skill deste vídeo', onchange: e => escolhe(e.target.value) }, h('option', { value: '' }, 'Nenhuma'), ...L.filter(s => s.perfil).map(s => h('option', { value: s.id }, s.perfil.nome))); sel.value = atual?.id || '';
  const topo = h('label', { className: 'cp' }, h('span', {}, 'Skill deste vídeo'), sel);
  if (!pf) return [topo, h('p', { className: 'dica' }, L.some(s => s.perfil) ? 'Escolha uma skill para ver o estilo, os gráficos e a conferência dela.' : 'Nenhuma skill pronta. Importe na tela inicial, em Skills de edição.')];
  const F = P.feito || {}, E = pf.etapas || [], tot = E.reduce((a, e) => a + e.itens.length, 0), feitos = E.reduce((a, e) => a + e.itens.filter(i => F[i]).length, 0);
  return [topo, pf.descricao ? h('p', { className: 'dica' }, pf.descricao) : null,
    ...(E.length ? [h('h3', {}, `Conferência ${feitos} de ${tot}`), h('progress', { max: tot, value: feitos, ariaLabel: 'Conferência' }), ...E.map(e => h('div', { className: 'etp' }, h('div', { className: 'lk' }, h('b', {}, e.titulo), e.aba ? h('button', { onclick: () => vaiAba(e.aba) }, 'Abrir ' + nomeAba(e.aba)) : null), ...e.itens.map(i => h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: !!F[i], onchange: x => { const f = { ...P.feito }; if (x.target.checked) f[i] = true; else delete f[i]; P.feito = f; mudou(); } }), h('span', {}, i)))))] : []),
    ...(pf.graficos?.length ? [h('h3', {}, 'Gráficos prontos'), h('div', { className: 'lk' }, ...pf.graficos.map(g => poe(g)))] : []),
    ...(pf.transicoes?.favoritas?.length || pf.transicoes?.aviso ? [h('h3', {}, 'Transições da skill'), pf.transicoes.aviso ? h('p', { className: 'dica' }, pf.transicoes.aviso) : null, h('div', { className: 'lk' }, ...(pf.transicoes.favoritas || []).map(k => h('button', { onclick: () => poeTrans(k) }, TRANSICOES[k].nome)))] : []),
    ...(pf.legenda || pf.camera ? [h('h3', {}, 'Estilo da skill'), h('p', { className: 'dica' }, 'Muda este vídeo inteiro. Ctrl+Z desfaz.'), h('div', { className: 'lk' }, pf.legenda ? h('button', { onclick: () => estilo('legenda') }, 'Aplicar legenda') : null, pf.camera ? h('button', { onclick: () => estilo('camera') }, 'Aplicar câmera') : null)] : [])].filter(Boolean);
}
