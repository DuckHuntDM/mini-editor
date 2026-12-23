"""Põe blur editável nos rostos dos inserts de um projeto, sem alterar os clipes.
uso: python blur_projeto.py "<pasta EDITOR>" <insert> [<insert> ...] [--poupar x,y,w,h] [--fixo x,y,w,h,t0,t1]
 <insert>  : id do item (i4) ou nome do arquivo (licao.mp4). Sem nenhum, lista os inserts do projeto.
 --poupar  : área (0 a 1 do clipe) onde não borrar, para rosto de adulto na mesma cena.
 --fixo    : blur posto à mão, com os segundos do clipe em que o rosto aparece. Pode repetir --fixo e --poupar.
Rodar de novo troca só o que foi achado automaticamente. Depois exporte o trecho com render.mjs e confira todos os quadros."""
import sys, os, json, subprocess, tempfile, uuid
a, pos, poup, fixo = sys.argv[1:], [], [], []
while a:
    x = a.pop(0)
    if x in ('--poupar', '--fixo'): (poup if x == '--poupar' else fixo).append([float(v) for v in a.pop(0).split(',')])
    else: pos.append(x)
if not pos: sys.exit(__doc__)
if any(len(f) != 6 or f[5] <= f[4] for f in fixo) or any(len(p) != 4 for p in poup): sys.exit('--fixo pede x,y,w,h,t0,t1 e --poupar pede x,y,w,h')
ed = os.path.abspath(pos[0]); f = os.path.join(ed, 'projeto.json'); P = json.load(open(f, encoding='utf-8')); V = [i for i in P['itens'] if i.get('tipo') == 'video']
if len(pos) == 1:
    for i in V: print(i['id'], i['src'], f"{i['s']:.2f}-{i['e']:.2f}s", f"entrada {i.get('in', 0)}", f"{len(i.get('blur', []))} blur")
    sys.exit()
alvo = [i for i in V if i['id'] in pos[1:] or os.path.basename(i['src']) in pos[1:]]
falta = [p for p in pos[1:] if not any(p in (i['id'], os.path.basename(i['src'])) for i in alvo)]
if falta: sys.exit('Insert não encontrado no projeto: ' + ', '.join(falta))
novo = {}
for i in alvo:
    p = os.path.normpath(os.path.join(ed, i['src'])); ini = i.get('in', 0); d = (i['e'] - i['s']) * (i.get('vel') or 1); t = tempfile.mktemp('.json')
    try: subprocess.run([sys.executable, '-X', 'utf8', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'borrar.py'), p, t, str(ini), str(d)], check=True); L = json.load(open(t))
    finally:
        if os.path.exists(t): os.remove(t)
    def poupa(m): return any(sum(x <= k[1] <= x + w and y <= k[2] <= y + h for k in m['k']) > len(m['k']) / 2 for x, y, w, h in poup)
    L = [dict(id='b' + uuid.uuid4().hex[:7], auto=1, **m) for m in L if not poupa(m)] + [dict(id='b' + uuid.uuid4().hex[:7], a=t0, b=t1, k=[[t0, x + w / 2, y + h / 2, w, h]]) for x, y, w, h, t0, t1 in fixo]
    novo[i['id']] = L; print(i['id'], os.path.basename(i['src']), '->', ', '.join(f"{m['a']:.2f}-{m['b']:.2f}s" for m in L) or 'nenhum rosto achado: olhar o clipe')
P = json.load(open(f, encoding='utf-8'))              # relê: o projeto pode ter sido salvo no editor enquanto procurava
for i in P['itens']:
    if i['id'] in novo: i['blur'] = [m for m in i.get('blur', []) if not m.get('auto')] + novo[i['id']]
json.dump(P, open(f + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False, indent=1); os.replace(f + '.tmp', f)
