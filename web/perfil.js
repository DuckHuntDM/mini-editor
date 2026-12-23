// Perfil de uma skill de edição: só dados. Diz ao editor como abrir, que estilo oferecer e o que conferir.
// Usado pela tela, pelo servidor e por tools/perfil.mjs. O formato está explicado em docs/perfil.md.
import { TRANSICOES } from './fx.js'; import { CAMPOS } from './graficos.js'; import { AREAS } from './areas.js';
export const ABAS_B = ['Skill', 'Projeto', 'Efeitos', 'Epidemic Sound'], ABAS_A = ['Controles de efeito', 'Texto', 'Original'];
export const FONTES = ['Montserrat', 'Poppins', 'Roboto', 'Lora'];
const COR = /^#[0-9a-f]{6}$/i;

// devolve { perfil, erros }: o perfil sai só com campos conhecidos e dentro dos limites
export function confere(p) {
  const erros = [], er = m => { erros.push(m); }, obj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(p)) return { perfil: null, erros: ['O perfil precisa ser um objeto JSON.'] };
  const num = (o, k, a, b, onde) => { const v = o[k]; if (v == null) return; if (typeof v !== 'number' || !Number.isFinite(v) || v < a || v > b) return er(`${onde}.${k}: use um número de ${a} a ${b}`); return v; };
  const txt = (v, onde, max = 200) => { if (v == null) return; if (typeof v !== 'string') return er(`${onde}: use um texto`); if (v.length > max) er(`${onde}: no máximo ${max} letras`); return v.slice(0, max); };
  const um = (v, L, onde) => { if (v == null) return; if (!L.includes(v)) return er(`${onde}: "${v}" não existe. Opções: ${L.join(', ')}`); return v; };
  const varios = (v, L, onde) => { if (v == null) return; if (!Array.isArray(v)) return er(`${onde}: use uma lista`); return [...new Set(v.map(x => um(x, L, onde)).filter(x => x != null))]; };
  const cor = (v, onde) => { if (v == null) return; if (!COR.test(v)) return er(`${onde}: use uma cor como #f22423`); return v.toLowerCase(); };
  const sim = (o, k, onde) => { if (o[k] == null) return; if (typeof o[k] !== 'boolean') return er(`${onde}.${k}: use true ou false`); return o[k]; };
  const parte = k => { if (p[k] == null) return; if (!obj(p[k])) return er(`${k}: use um objeto`); return p[k]; };
  const so = (o, L, onde) => { for (const k in o) if (!L.includes(k)) er(`${onde}${k}: campo desconhecido`); };
  const limpo = o => { const r = {}; for (const k in o) if (o[k] !== undefined) r[k] = o[k]; return r; };
  so(p, ['v', 'nome', 'descricao', 'clientes', 'videos', 'formato', 'painel', 'area', 'cores', 'legenda', 'camera', 'insert', 'graficos', 'transicoes', 'etapas', 'exigir'], '');
  const R = { v: 1, nome: txt(p.nome, 'nome', 60), descricao: txt(p.descricao, 'descricao', 400) }; if (!R.nome) er('nome: obrigatório');
  for (const k of ['clientes', 'videos']) if (p[k] != null) { if (Array.isArray(p[k])) R[k] = p[k].map(c => txt(c, k, 120)).filter(Boolean); else er(k + ': use uma lista de nomes'); }
  if (p.formato != null) { if (Array.isArray(p.formato) && p.formato.length === 2 && p.formato.every(n => Number.isInteger(n) && n >= 240 && n <= 4096 && n % 2 === 0)) R.formato = p.formato; else er('formato: use [largura, altura], por exemplo [1080, 1920]'); }
  const W = R.formato?.[0] ?? 4096, H = R.formato?.[1] ?? 4096;
  const pn = parte('painel'); if (pn) { so(pn, ['abas', 'abaEsquerda', 'fechados', 'larguras'], 'painel.'); const l = pn.larguras; if (l != null && !obj(l)) er('painel.larguras: use um objeto'); else if (l) so(l, ['esquerda', 'programa', 'timeline'], 'painel.larguras.');
    R.painel = limpo({ abas: varios(pn.abas, ABAS_B, 'painel.abas'), abaEsquerda: um(pn.abaEsquerda, ABAS_A, 'painel.abaEsquerda'), fechados: Array.isArray(pn.fechados) ? pn.fechados.map(x => txt(x, 'painel.fechados', 60)).filter(Boolean) : undefined, larguras: obj(l) ? limpo({ esquerda: num(l, 'esquerda', 12, 52, 'painel.larguras'), programa: num(l, 'programa', 12, 55, 'painel.larguras'), timeline: num(l, 'timeline', 12, 78, 'painel.larguras') }) : undefined }); }
  R.area = um(p.area, Object.keys(AREAS), 'area');
  if (p.cores != null) { if (Array.isArray(p.cores)) R.cores = p.cores.slice(0, 16).map(c => cor(c, 'cores')).filter(Boolean); else er('cores: use uma lista'); }
  const lg = parte('legenda'); if (lg) { const o = 'legenda'; so(lg, ['fam', 'tam', 'peso', 'cor', 'corFundo', 'estilo', 'anim', 'y', 'yInsert', 'sombra', 'sombraOp', 'caixaAlta', 'oculta'], 'legenda.');
    R.legenda = limpo({ fam: um(lg.fam, FONTES, o + '.fam'), tam: num(lg, 'tam', 16, 200, o), peso: num(lg, 'peso', 100, 900, o), cor: cor(lg.cor, o + '.cor'), corFundo: cor(lg.corFundo, o + '.corFundo'), estilo: um(lg.estilo, ['sombra', 'contorno', 'caixa'], o + '.estilo'), anim: um(lg.anim, ['', 'pop', 'sobe'], o + '.anim'), y: num(lg, 'y', 0, H, o), yInsert: num(lg, 'yInsert', 0, H, o), sombra: num(lg, 'sombra', 0, 40, o), sombraOp: num(lg, 'sombraOp', 0, 1, o), caixaAlta: sim(lg, 'caixaAlta', o), oculta: sim(lg, 'oculta', o) }); }
  const cm = parte('camera'); if (cm) { so(cm, ['livre', 'insert', 'gancho'], 'camera.'); R.camera = {}; for (const k of ['livre', 'insert', 'gancho']) { const c = cm[k]; if (c == null) continue; const o = 'camera.' + k; if (!obj(c)) { er(o + ': use um objeto'); continue; }
    so(c, k === 'livre' ? ['za', 'zb', 'ty'] : k === 'insert' ? ['z', 'ty', 'solto'] : ['z', 'ty', 'rel', 'trava', 'solto'], o + '.'); R.camera[k] = k === 'livre' ? limpo({ za: num(c, 'za', 1, 3, o), zb: num(c, 'zb', 1, 3, o), ty: num(c, 'ty', 0, H, o) }) : limpo({ z: num(c, 'z', 1, 3, o), ty: num(c, 'ty', 0, H * 1.5, o), rel: num(c, 'rel', 0, H, o), trava: sim(c, 'trava', o), solto: sim(c, 'solto', o) }); } }
  const it = parte('insert'); if (it) { so(it, ['x', 'y', 'w', 'h', 'borda', 'raio', 'sombra'], 'insert.'); const o = 'insert', r = limpo({ x: num(it, 'x', 0, W, o), y: num(it, 'y', 0, H, o), w: num(it, 'w', 16, W, o), h: num(it, 'h', 16, H, o), borda: num(it, 'borda', 0, 400, o), raio: num(it, 'raio', 0, 400, o), sombra: num(it, 'sombra', 0, 1, o) }); if (['x', 'y', 'w', 'h'].some(k => r[k] == null)) er('insert: precisa de x, y, w e h'); else R.insert = r; }
  if (p.graficos != null) { if (!Array.isArray(p.graficos)) er('graficos: use uma lista'); else R.graficos = p.graficos.slice(0, 40).map((g, n) => { const o = `graficos[${n}]`; if (!obj(g)) return er(o + ': use um objeto'); so(g, ['nome', 'g', 'dados', 'x', 'y', 'w', 'dur', 'gancho'], o + '.'); const k = um(g.g, Object.keys(CAMPOS), o + '.g'); if (!k) return g.g == null ? er(o + '.g: obrigatório') : undefined; const D = {}; if (g.dados != null && !obj(g.dados)) er(o + '.dados: use um objeto'); else for (const c in g.dados || {}) { const v = g.dados[c], f = CAMPOS[k].c.find(x => x[0] === c); if (!f) er(`${o}.dados.${c}: não existe em "${k}". Campos: ${CAMPOS[k].c.map(x => x[0]).join(', ') || 'nenhum'}`); else if (typeof v !== 'string' && typeof v !== 'number') er(`${o}.dados.${c}: use texto ou número`); else if (/^cor/.test(String(f[2])) && v !== '' && !COR.test(v)) er(`${o}.dados.${c}: use uma cor como #f22423`); else if (Array.isArray(f[2]) && !f[2].includes(String(v))) er(`${o}.dados.${c}: opções ${f[2].join(', ')}`); else D[c] = v; }
    return limpo({ nome: txt(g.nome, o + '.nome', 60) || CAMPOS[k].nome, g: k, dados: D, x: num(g, 'x', -W, W, o), y: num(g, 'y', -H, H, o), w: num(g, 'w', 16, W * 1.5, o), dur: num(g, 'dur', .1, 600, o), gancho: sim(g, 'gancho', o) }); }).filter(Boolean); }
  const tr = parte('transicoes'); if (tr) { so(tr, ['favoritas', 'aviso'], 'transicoes.'); R.transicoes = limpo({ favoritas: varios(tr.favoritas, Object.keys(TRANSICOES), 'transicoes.favoritas'), aviso: txt(tr.aviso, 'transicoes.aviso', 200) }); }
  if (p.etapas != null) { if (!Array.isArray(p.etapas)) er('etapas: use uma lista'); else R.etapas = p.etapas.slice(0, 20).map((e, n) => { const o = `etapas[${n}]`; if (!obj(e) || !Array.isArray(e.itens)) return er(o + ': precisa de titulo e itens'); so(e, ['titulo', 'aba', 'itens'], o + '.'); return limpo({ titulo: txt(e.titulo, o + '.titulo', 80) || 'Etapa', aba: um(e.aba, [...ABAS_A, ...ABAS_B], o + '.aba'), itens: e.itens.slice(0, 40).map(x => txt(x, o + '.itens', 200)).filter(Boolean) }); }).filter(Boolean); }
  R.exigir = sim(p, 'exigir', 'perfil');
  return { perfil: erros.length ? null : limpo(R), erros };
}
