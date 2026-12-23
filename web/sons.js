// Som de cada transição. Os arquivos em /sons têm 1,3 s com o ponto forte em 0,5 s, que cai em cima do corte.
export const PICO = .5, DUR = 1.3;
const SOM = { 'zoom-in': 'zoom-in', 'zoom-out': 'zoom-out', 'whip-esq': 'whoosh-esq', 'whip-dir': 'whoosh-dir', 'whip-cima': 'whoosh', 'whip-baixo': 'whoosh', diagonal: 'whoosh-esq', giro: 'giro', 'giro-zoom': 'giro', elastico: 'elastico', tremor: 'impacto', glitch: 'glitch', rgb: 'glitch-leve', flash: 'flash', 'light-leak': 'brilho', desfoque: 'suave', lente: 'zoom-in', onda: 'onda', preto: 'grave' };
// transições → itens de áudio, no mesmo formato de P.audios (usado na prévia e na exportação)
export function sonsDasTransicoes(P) {
  const out = [];                               // volTransicoes: volume geral; somD: quanto o som foi arrastado para fora do lugar
  if (P.somTransicoes === false) return out;
  for (const t of P.transicoes || []) {
    if (t.mudo || t.oculto) continue; const pico = t.som ? t.somPico ?? .1 : PICO, dur = t.som ? t.somDur || 2 : DUR, s = t.t - pico + (t.somD || 0), corta = Math.max(0, -s);
    out.push({ id: 's_' + t.id, src: t.som || '@sons/' + (SOM[t.tipo] || 'whoosh') + '.wav', s: s + corta, e: s + dur, in: corta, vol: +((t.vol ?? .5) * (P.volTransicoes ?? 1)).toFixed(4), tom: t.tom || 0, fade: 0, ...(t.som ? { nivela: true } : {}) });
  } return out;
}
