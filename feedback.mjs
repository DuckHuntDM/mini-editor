// Feedback por voz: guarda o áudio, transcreve neste PC e mantém feedback/feedback.md para melhorar o editor depois.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
export function criaFeedback({ pasta, ouve, erro: Erro }) {
  const arq = path.join(pasta, 'notas.json'), som = n => path.join(pasta, 'audio', n.id + '.webm'); let N = [], vez = Promise.resolve();
  try { N = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { fs.copyFileSync(arq, arq + '.' + Date.now() + '.ruim'); console.error('feedback/notas.json não abriu; guardei uma cópia.'); } }
  const troca = (f, t) => { fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f); };
  const bloco = n => `### ${new Date(n.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${n.projeto ? ` · ${n.projeto} em ${n.tc}` : ''}\n${n.texto || (n.estado === 'ouvindo' ? '(transcrevendo)' : `(sem texto: ouvir audio/${n.id}.webm)`)}\n${n.item ? `\n- Selecionado: ${n.item}` : ''}${n.dir ? `\n- Projeto: ${n.dir}` : ''}\n`;
  const grava = () => { fs.mkdirSync(path.join(pasta, 'audio'), { recursive: true }); troca(arq, JSON.stringify(N, null, 1)); const A = N.filter(n => !n.feito), F = N.filter(n => n.feito); troca(path.join(pasta, 'feedback.md'), `# Feedback do Mini Editor\n\nAnotado por voz durante a edição. O texto é transcrição automática e pode ter erros; o áudio está em \`audio\`.\n\n## A resolver (${A.length})\n\n${A.map(bloco).join('\n') || 'Nada por aqui.\n'}\n## Resolvido (${F.length})\n\n${F.map(bloco).join('\n')}`); };
  const acha = id => N.find(n => n.id === id) || (() => { throw new Erro('Anotação não encontrada', 404); })();
  const escuta = n => { n.estado = 'ouvindo'; delete n.erro; vez = vez.then(async () => { if (!N.includes(n)) return; try { const t = (await ouve(som(n))).trim(); if (n.estado !== 'ouvindo') return; n.texto = t; n.estado = t ? 'pronto' : 'vazio'; } catch (e) { n.estado = 'erro'; n.erro = String(e.message).slice(0, 300); } if (N.includes(n)) grava(); }).catch(e => console.error('Feedback:', e.message)); };
  for (const n of N) if (n.estado === 'ouvindo') escuta(n);       // o editor fechou no meio de uma transcrição
  const tx = (v, m) => typeof v === 'string' ? v.slice(0, m) : '';
  return {
    ver: () => ({ notas: [...N].reverse(), arquivo: path.join(pasta, 'feedback.md') }), som: id => som(acha(id)),
    nova(m, buf) {
      if (buf.length < 200) throw new Erro('A gravação veio vazia.'); const n = { id: new Date().toISOString().slice(0, 19).replace(/\D/g, '') + '-' + crypto.randomBytes(2).toString('hex'), quando: Date.now(), dur: +m.dur || 0, projeto: tx(m.projeto, 200), dir: tx(m.dir, 500), t: +m.t || 0, tc: tx(m.tc, 20), item: tx(m.item, 200), texto: '' };
      fs.mkdirSync(path.join(pasta, 'audio'), { recursive: true }); fs.writeFileSync(som(n), buf); N.push(n); escuta(n); grava(); return n;
    },
    muda({ id, acao, texto, feito }) {
      const n = acha(id); if (acao === 'texto') { n.texto = tx(texto, 5000).trim(); n.estado = n.texto ? 'pronto' : 'vazio'; } else if (acao === 'feito') n.feito = !!feito; else if (acao === 'denovo') escuta(n); else if (acao === 'apaga') { N.splice(N.indexOf(n), 1); fs.rmSync(som(n), { force: true }); } else throw new Erro('Ação desconhecida'); grava(); return this.ver();
    },
  };
}
