// Confere o perfil de uma skill importada. uso: node tools/perfil.mjs <id da skill>
import { lePerfil, marcaAdaptada, PASTA } from '../skills.mjs';
const id = process.argv[2]; if (!id) { console.error('uso: node tools/perfil.mjs <id da skill>'); process.exit(2); }
const { perfil, erros } = await lePerfil(id);
if (erros.length) { console.error(`${erros.length} problema(s) em ${PASTA}\\${id}\\perfil.json:\n- ` + erros.join('\n- ')); process.exit(1); }
if (!perfil) { console.error('Ainda não existe perfil.json nesta skill.'); process.exit(1); }
await marcaAdaptada(id); console.log(`Perfil certo: ${perfil.nome}. Tem: ${Object.keys(perfil).filter(k => !['v', 'nome', 'descricao'].includes(k)).join(', ')}.`);
