// Casca com abas: cada projeto roda na própria página interna, então trocar de aba não perde seleção, cursor nem o desfazer.
const VIVAS = 4;                              // projetos abertos de verdade ao mesmo tempo; os outros guardam o lugar e reabrem no clique
import { telaFila } from './fila.js'; import { criaFeedback } from './feedback.js'; import { criaAtualiza } from './atualiza.js';
export function casca(ini, confere) {
  const el = (t, o = {}, ...f) => { const e = Object.assign(document.createElement(t), o); e.append(...f); return e; }, igual = (a, b) => a && b && a.replaceAll('/', '\\').toLowerCase() === b.replaceAll('/', '\\').toLowerCase();
  let L = []; try { L = JSON.parse(localStorage.getItem('abas') || '[]').filter(a => a && typeof a.dir === 'string').slice(0, 20); } catch { } let atual = null, uso = 0;
  const barra = el('nav', { id: 'abasP', ariaLabel: 'Projetos abertos' }), area = el('div', { id: 'quadros' }); document.body.classList.add('casca'); document.body.append(barra, area);
  const guarda = () => { localStorage.setItem('abas', JSON.stringify(L.filter(a => a.dir).map(({ dir, nome, t }) => ({ dir, nome, t })))); history.replaceState(null, '', atual?.dir ? '/?' + new URLSearchParams({ p: atual.dir }) : '/'); document.title = atual?.nome ? atual.nome + ' · Mini Editor' : 'Mini Editor'; };
  const mini = a => { try { return a.f?.contentWindow.mini; } catch { return null; } };
  const pinta = () => { barra.replaceChildren(...L.map((a, i) => { const b = el('div', { className: 'abaP' + (a === atual ? ' on' : '') }, el('button', { className: 'nm', title: a.dir || 'Escolher um projeto', ariaPressed: String(a === atual), onclick: () => mostra(a) }, a.nome || 'Abrir projeto'), el('button', { className: 'x', ariaLabel: 'Fechar ' + (a.nome || 'aba'), title: 'Fechar aba', onclick: () => fecha(a) }, '×')); b.onauxclick = e => { if (e.button === 1) { e.preventDefault(); fecha(a); } }; b.draggable = true; b.ondragstart = e => { e.dataTransfer.setData('aba', i); }; b.ondragover = e => { if (e.dataTransfer.types.includes('aba')) e.preventDefault(); }; b.ondrop = e => { const d = e.dataTransfer.getData('aba'); if (d === '') return; e.preventDefault(); e.stopPropagation(); L.splice(i, 0, ...L.splice(+d, 1)); pinta(); guarda(); }; return b; }), el('button', { className: 'mais', title: 'Abrir outro projeto em uma aba', ariaLabel: 'Abrir outro projeto', onclick: nova }, '+'), bm, ...fala.botoes, bat, bf); };
  // layout do editor: vale para todos os projetos abertos e fica guardado neste computador
  const lido = () => localStorage.getItem('modo') === 'capcut' ? 'capcut' : 'premiere', bm = el('div', { className: 'modo', role: 'group', ariaLabel: 'Layout do editor' }, ...[['premiere', 'Premiere'], ['capcut', 'CapCut']].map(([m, n]) => { const b = el('button', { title: 'Janelas e atalhos como no ' + n, onclick: () => poeModo(m) }, n); b.dataset.m = m; return b; }));
  const marcaM = () => { document.documentElement.dataset.modo = lido(); for (const b of bm.children) b.setAttribute('aria-pressed', String(b.dataset.m === lido())); };
  const poeModo = m => { if (m === lido()) return; if (L.some(a => mini(a)?.ocupado())) return mini(atual)?.avisa('Há um vídeo exportando. Espere terminar para trocar o layout.'); localStorage.setItem('modo', m); marcaM(); for (const a of L) mini(a)?.modo?.(m); atual?.f?.contentWindow?.focus(); mini(atual || {})?.avisa(m === 'capcut' ? 'Modo CapCut. Os atalhos também mudaram: Ctrl+B divide, B corta, A seleciona.' : 'Modo Premiere. Os atalhos também mudaram: Ctrl+K divide, C corta, V seleciona.'); };
  marcaM(); window.addEventListener('storage', e => { if (e.key === 'modo') marcaM(); });
  // fila de exportação: vale para todos os projetos, por isso fica fora das abas. Antes de iniciar, salva o que estiver aberto
  const bf = el('button', { className: 'fila', title: 'Fila de exportação', onclick: () => { if (atual) mini(atual)?.pausa(); telaFila({ confere, antes: () => Promise.all(L.map(a => mini(a)?.salva())) }); } }, 'Fila de exportação');
  const fala = criaFeedback({ onde: () => mini(atual || {})?.onde(), pausa: () => mini(atual || {})?.pausa(), foco: () => atual?.f?.contentWindow?.focus() });
  const bat = criaAtualiza({ pausa: () => mini(atual || {})?.pausa(), foco: () => atual?.f?.contentWindow?.focus(), salva: () => Promise.all(L.map(a => mini(a)?.salva())), ocupado: () => document.querySelector('#abasP .fala.on') ? 'Pare a gravação do feedback antes de atualizar.' : L.some(a => mini(a)?.ocupado()) ? 'Há um vídeo exportando. Espere terminar para atualizar.' : '' });
  const contaF = async () => { try { const r = await (await fetch('/api/fila')).json(), i = r.itens.find(x => x.estado === 'rodando'), n = r.itens.filter(x => x.estado === 'espera').length; bf.textContent = i ? `Exportando ${Math.round(i.f * 100)}%${n ? ` · mais ${n}` : ''}` : n ? `Fila de exportação · ${n}` : 'Fila de exportação'; } catch { } setTimeout(contaF, 3000); }; contaF();
  const poe = a => { a.f = el('iframe', { allow: 'autoplay; fullscreen; clipboard-write', src: '/?' + new URLSearchParams({ dentro: 1, ...(a.dir ? { p: a.dir, ...(a.t ? { t: a.t } : {}) } : {}) }) }); area.append(a.f); };
  // guarda e desmonta a página da aba. Se não der para salvar, ela continua aberta
  const solta = async a => { const m = mini(a); if (m?.ocupado()) return false; try { a.t = m?.tempo() || a.t; await m?.salva(); } catch { return false; } a.f?.remove(); a.f = null; return true; };
  function mostra(a) {
    if (atual && atual !== a) mini(atual)?.pausa(); atual = a; a.uso = ++uso; if (!a.f) poe(a); for (const b of L) if (b.f) b.f.classList.toggle('on', b === a); a.f.contentWindow?.focus(); mini(a)?.volta(); pinta(); guarda();
    const V = L.filter(b => b.f && b !== a).sort((x, y) => x.uso - y.uso); if (V.length >= VIVAS) solta(V[0]);
  }
  function nova() { let a = L.find(b => !b.dir); if (!a) L.push(a = { dir: '', nome: '' }); mostra(a); }
  async function fecha(a) {
    if (a.f && a.dir && !await solta(a)) { mostra(a); return mini(a)?.avisa(mini(a).ocupado() ? 'Este projeto está exportando. Espere terminar para fechar.' : 'Não consegui salvar este projeto, então deixei a aba aberta.'); }
    a.f?.remove(); a.f = null; const i = L.indexOf(a); L.splice(i, 1); if (atual === a) { atual = null; L.length ? mostra(L[Math.min(i, L.length - 1)]) : nova(); } else { pinta(); guarda(); }
  }
  const de = w => L.find(a => a.f?.contentWindow === w);
  window.abas = {
    // a página avisa qual projeto vai abrir. Devolve true se ele já está em outra aba
    abre(w, dir) { const a = de(w), b = L.find(x => x !== a && igual(x.dir, dir)); if (b) { mostra(b); if (a && !a.dir) fecha(a); return true; } return false; },
    diz(w, dir, nome) { const a = de(w); if (a) { a.dir = dir; a.nome = nome; pinta(); if (a === atual) guarda(); else localStorage.setItem('abas', JSON.stringify(L.filter(x => x.dir).map(({ dir, nome, t }) => ({ dir, nome, t })))); } },
    fila: () => bf.onclick(), fala: () => fala.grava(), nova, vai: n => { if (L[n]) mostra(L[n]); }, passo: n => { const i = L.indexOf(atual); mostra(L[(i + n + L.length) % L.length]); },
  };
  window.addEventListener('beforeunload', e => { for (const a of L) if (mini(a)?.ocupado()) e.preventDefault(); });
  if (ini) { let a = L.find(x => igual(x.dir, ini)); if (!a) L.push(a = { dir: ini, nome: ini.split(/[\\/]/).at(-2) || 'Projeto' }); mostra(a); } else nova();
}
