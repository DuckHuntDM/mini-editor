// Os dois layouts do editor (Premiere e CapCut): só dados e funções puras. Quem aplica é o app.js.
// Os nomes de painel são identificadores (os perfis das skills usam os mesmos); "rotulos" troca só o que aparece na tela.
export const PAINEIS = { 'Controles de efeito': 'dir', Cor: 'cor', 'Áudio essencial': 'som', Texto: 'txt', Original: 'orig', Skill: 'sk', Projeto: 'proj', Efeitos: 'efe', 'Epidemic Sound': 'epi', Filtros: 'fil' };
export const so = k => k.split('/')[0], cat = k => k.split('/')[1] || '';          // 'Efeitos/trans' → painel e categoria
export const ADESIVOS = ['contador', 'barra', 'circulo', 'recorte', 'faixa', 'detalhes', 'luz', 'seguir', 'inscreva'];   // o resto dos gráficos entra em "Texto" no modo CapCut
// divisórias: v = variável de tamanho; alvo = painel que muda; lado = de que lado dele está a barra; cede = quem dá o espaço
const PR = { d1: { v: 'wA', alvo: '#pA', lado: 'direita', cede: '#pB', min: 300, sobra: 300 }, d2: { v: 'wP', alvo: '#palco', lado: 'esquerda', cede: '#pB', min: 260, sobra: 300 }, d3: { v: 'wC', alvo: '#pC', lado: 'direita', cede: '#linha', min: 200, sobra: 460 }, dh: { v: 'hB', alvo: '#linha', lado: 'cima', cede: '#pA', min: 170, sobra: 170 } };
const CC = { A: ['Controles de efeito', 'Cor'], B: ['Projeto', 'Epidemic Sound', 'Efeitos/texto', 'Efeitos/adesivo', 'Efeitos/trans', 'Texto', 'Filtros', 'Efeitos/camera', 'Original', 'Skill'] }, CI = { A: 'Controles de efeito', B: 'Projeto' }, CH = { v: 'hB', alvo: '#linha', lado: 'cima', cede: '#pB', min: 200, sobra: 240 };
export const MODOS = {
  premiere: {
    nome: 'Premiere', hd: 184, rg: 50, subabas: false, mover: [], alt: { fino: 24, cam: 26, ins: 46, base: 44, voz: 42, aud: 40 },
    rotulos: { Original: 'Origem', Cor: 'Cor Lumetri' },
    grades: {
      vertical: { nome: 'Vertical', regs: { A: ['Original', 'Controles de efeito', 'Texto'], B: ['Cor', 'Áudio essencial', 'Skill', 'Epidemic Sound'], C: ['Projeto', 'Efeitos'] }, ini: { A: 'Controles de efeito', B: 'Cor', C: 'Projeto' }, div: PR },
      edicao: { nome: 'Edição', regs: { A: ['Original', 'Controles de efeito', 'Texto', 'Cor', 'Áudio essencial'], C: ['Projeto', 'Efeitos', 'Skill', 'Epidemic Sound'] }, ini: { A: 'Controles de efeito', C: 'Projeto' }, div: { d1: { ...PR.d1, cede: '#palco', sobra: 360 }, d3: PR.d3, dh: PR.dh } },
    },
    areas: { 'Legendas e gráficos': ['Texto', 'Efeitos'], Cor: ['Controles de efeito', 'Cor'], 'Áudio': ['Controles de efeito', 'Áudio essencial'], Efeitos: ['Controles de efeito', 'Efeitos'] },
    padrao: P => P.h > P.w ? 'vertical' : 'edicao',
    teclas: { 'shift+arrowleft': 'menos5', 'shift+arrowright': 'mais5', 'shift+1': 'pProjeto', 'shift+2': 'pOriginal', 'shift+5': 'pControles', 'shift+7': 'pEfeitos', 'ctrl+i': 'importa' },
  },
  capcut: {
    nome: 'CapCut', hd: 104, rg: 28, subabas: true, alt: { fino: 26, cam: 26, ins: 46, base: 52, voz: 34, aud: 38 },
    rotulos: { 'Controles de efeito': 'Propriedades', Projeto: 'Mídia', 'Epidemic Sound': 'Áudio', 'Efeitos/texto': 'Texto', 'Efeitos/adesivo': 'Adesivos', 'Efeitos/trans': 'Transições', Texto: 'Legendas', 'Efeitos/camera': 'Câmera' },
    icones: { Projeto: 'midia', 'Epidemic Sound': 'audio', 'Efeitos/texto': 'texto', 'Efeitos/adesivo': 'graficos', 'Efeitos/trans': 'transicoes', Texto: 'legendas', Filtros: 'cor', 'Efeitos/camera': 'camera', Original: 'original', Skill: 'skill' },
    // [nó, destino, como]: a ordem importa. Ao sair do modo, cada nó volta para onde estava
    mover: [['#acoesT', '#linha > .abas', 'prepend'], ['#refaz', '#acoesT', 'prepend'], ['#desfaz', '#acoesT', 'prepend'], ['#tools', '#linha > .abas', 'prepend'], ['#ima', '#ztudo', 'before'], ['#junto', '#ztudo', 'before']],
    grades: {
      padrao: { nome: 'Padrão', regs: CC, ini: CI, div: { d1: { v: 'wB', alvo: '#pB', lado: 'direita', cede: '#palco', min: 480, sobra: 320 }, d2: { v: 'wA', alvo: '#pA', lado: 'esquerda', cede: '#palco', min: 320, sobra: 320 }, dh: CH } },
      empe: { nome: 'Player em pé', regs: CC, ini: CI, div: { d1: { v: 'wB', alvo: '#pB', lado: 'direita', cede: '#pA', min: 480, sobra: 320 }, d2: { v: 'wP', alvo: '#palco', lado: 'esquerda', cede: '#pA', min: 280, sobra: 320 }, dh: CH } },
    },
    padrao: P => P.h > P.w && innerHeight < 820 ? 'empe' : 'padrao',   // tela baixa: o vídeo em pé precisa da altura toda
    teclas: { 'ctrl+b': 'divide', 'ctrl+shift+b': 'divideTudo', a: 'selecao', b: 'lamina', n: 'encaixe', s: null, v: 'alterna', 'ctrl+d': null, 'ctrl+e': 'exporta', 'ctrl+i': 'importa', 'shift+z': 'verTudo', 'shift+arrowleft': 'menos5', 'shift+arrowright': 'mais5', 'ctrl+a': 'tudo', 'ctrl+=': 'aproxima', 'ctrl++': 'aproxima', 'ctrl+-': 'afasta', 'ctrl+shift++': 'aproxima', 'ctrl+shift+=': 'aproxima', 'ctrl+shift+_': 'afasta', 'ctrl+shift+-': 'afasta' },
  },
};
// o que abrir em cada região ao trocar: primeiro o painel em foco, depois o que já estava visível, por fim o padrão
const PAR = { Filtros: 'Cor', Cor: 'Filtros' };
export function traduz(vis, foco, G) {
  const V = [vis[foco], ...Object.values(vis)].filter(Boolean), usados = new Set(), R = {};
  for (const r in G.regs) {
    const L = G.regs[r], acha = k => L.includes(k) ? k : L.find(x => so(x) === so(k)), k = V.map(acha).find(k => k && !usados.has(so(k)));
    R[r] = k || V.map(v => PAR[so(v)]).filter(x => x && !V.some(v => so(v) === x)).map(acha).find(Boolean) || G.ini[r]; usados.add(so(R[r]));
  }
  return R;
}
// subaba de cada seção das propriedades (modo CapCut), pelo título. 0 = primeira subaba do tipo
export const BASE = { itens: o => o.tipo === 'grafico' ? 'Texto' : o.tipo === 'imagem' ? 'Imagem' : 'Vídeo', legendas: () => 'Legenda', audios: () => 'Áudio', transicoes: () => 'Transição', camera: () => 'Câmera', varios: () => 'Seleção', base: () => 'Vídeo', nada: () => 'Projeto' };
export const SUB = { itens: { 'Blur de rosto': 'Blur', 'Substituir arquivo': 0, 'Animação': 'Animação', 'Posição': 0 }, transicoes: { 'Som da transição': 'Som' }, audios: { Tratamento: 'Tratamento' }, camera: { Keyframes: 'Keyframes' }, legendas: {}, varios: {}, base: { Voz: 'Áudio', Tratamento: 'Áudio' }, nada: { Voz: 'Áudio', Tratamento: 'Áudio', 'Masterização do som final': 'Áudio', 'Transições': 'Áudio', 'Zoom automático por frase': 0, 'Estilo das legendas': 'Legendas' } };
// tecla com os modificadores; Shift + número usa a tecla física, porque o caractere muda com o teclado
export const combo = e => (e.ctrlKey || e.metaKey ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (e.shiftKey ? 'shift+' : '') + (e.shiftKey && /^Digit\d$/.test(e.code || '') ? e.code[5] : e.key.toLowerCase());
