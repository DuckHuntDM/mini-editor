// Formatos de exportação: usados pela janela Exportar, pela fila e pelo servidor.
export const FORMATOS = {
  // crf: qualidade constante, gasta MB só onde a imagem pede, e mbps vira o teto. tip: quanto do teto costuma ser usado
  alta: { nome: 'MP4 H.264, alta', ext: 'mp4', mbps: 16, conv: true, crf: 18, tip: .58, nota: 'O padrão do editor. Compactado sem diferença visível, para entregar e postar.' },
  redes: { nome: 'MP4 H.264, redes sociais', ext: 'mp4', mbps: 10, conv: true, crf: 20, tip: .72, nota: 'Mais leve para subir, ainda acima do que as redes usam.' },
  leve: { nome: 'MP4 H.264, leve', ext: 'mp4', mbps: 4, conv: true, crf: 23, tip: .9, nota: 'Para mandar no WhatsApp e aprovar com o cliente.' },
  rapida: { nome: 'MP4 H.264, exportação rápida', ext: 'mp4', mbps: 16, nota: 'Mesma imagem da alta e termina antes, mas o arquivo fica bem maior.' },
  h265: { nome: 'MP4 H.265', ext: 'mp4', mbps: 8, conv: true, crf: 26, tip: .8, nota: 'Mesma imagem com menos MB. Alguns aparelhos antigos não abrem.' },
  prores: { nome: 'MOV ProRes 422', ext: 'mov', mbps: 147, conv: true, fixo: true, nota: 'Arquivo grande, para continuar editando em outro programa.' },
  mp3: { nome: 'Só o áudio, MP3', ext: 'mp3', som: .32, nota: 'Voz, música e efeitos, sem imagem.' },
  wav: { nome: 'Só o áudio, WAV', ext: 'wav', som: 1.536, nota: 'Voz, música e efeitos sem compressão.' },
};
export const ALTURAS = { 0: 'Tamanho do projeto', 720: 'HD (720p)', 540: 'Pequeno (540p)' };
export const PADRAO = { fmt: 'alta', mbps: 16, alt: 0 };
export function limpa(o = {}) { const f = FORMATOS[o.fmt] ? o.fmt : 'alta', F = FORMATOS[f], m = +o.mbps; return { fmt: f, mbps: F.fixo || F.som || !(m > 0) ? F.mbps || 0 : Math.min(80, Math.max(1, m)), alt: F.som || !ALTURAS[o.alt] ? 0 : +o.alt }; }
// tamanho aproximado em MB. aj: quanto as últimas exportações deste formato ficaram do valor pedido
export function estima(o, dur, w = 1080, h = 1920, fps = 30, aj = 1) {
  const F = FORMATOS[o.fmt]; if (!dur) return 0; if (F.som) return F.som * dur / 8; const k = o.alt && Math.min(w, h) > o.alt ? (o.alt / Math.min(w, h)) ** 2 : 1;
  const v = F.fixo ? F.mbps * w * h * k * fps / (1920 * 1080 * 30) : o.mbps; return (v * aj + (F.fixo ? 1.536 : .256)) * dur / 8;
}
