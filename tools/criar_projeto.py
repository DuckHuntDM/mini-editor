"""Gera a pasta EDITOR (projeto do Mini Editor) a partir da pasta de trabalho da skill. Só usa a biblioteca padrão + ffmpeg.
uso: python3 criar_projeto.py <pasta_trabalho> --modelo rls|ads|organico|youtube|livre --fonte "VIDEO 01 DECUPADO.mp4" --nome "VIDEO 01"
     [--saida <pasta_trabalho>/EDITOR]
--fonte: nome do vídeo original que está NA PASTA DO VÍDEO no PC (o editor remonta a base a partir dele; não precisa enviar o vídeo).
Formato fora do preset (masterclass, aula, vários brutos, cartões com imagem): escrever <pasta_trabalho>/mapa.json e usar --modelo livre. Ver a função mapa().
Entrega: copiar a pasta EDITOR inteira para dentro da pasta do vídeo (ao lado de INSERTS). Ela é leve: json, PNGs, LUT e áudio."""
import sys, os, json, shutil, struct, subprocess, argparse, runpy, re

FPS = 30
VID = ('.mp4', '.mov', '.webm', '.mkv', '.m4v')
AUTO = {
    'rls': dict(livre=dict(za=1.06, zb=1.16, ty=610), insert=dict(z=1.0, ty=610), gancho=dict(z=1.2, ty=400, trava=True)),
    'organico': dict(livre=dict(za=1.06, zb=1.16, ty=860), insert=dict(z=1.0, ty=1300, solto=True), gancho=dict(z=1.0, rel=260, ty=1170, solto=True)),
    'youtube': dict(livre=dict(za=1, zb=1, ty=454), insert=None, gancho=None),
    'livre': dict(livre=dict(za=1, zb=1, ty=610), insert=None, gancho=None),
}
AUTO['ads'] = AUTO['rls']
LEG = {
    'rls': dict(fam='Montserrat', tam=62, peso=600, cor='#ffffff', estilo='sombra', y=1212, sombra=4, sombraOp=.9),
    'organico': dict(fam='Montserrat', tam=46, peso=600, cor='#ffffff', estilo='sombra', y=1390, yInsert=962, sombra=3, sombraOp=.85),
    'youtube': dict(fam='Montserrat', tam=54, peso=700, cor='#ffffff', estilo='sombra', y=960, oculta=True),
}
LEG['ads'] = LEG['livre'] = LEG['rls']


def png(p):
    with open(p, 'rb') as f: b = f.read(26)
    return struct.unpack('>II', b[16:24]) if b[:4] == b'\x89PNG' else (1000, 400)


def novo(modelo, nome, w=1080, h=1920):
    return dict(v=1, nome=nome, modelo=modelo, w=w, h=h, fps=FPS, base=dict(src='', audio=None, lut=None, volume=1), auto=json.loads(json.dumps(AUTO[modelo])),
                legenda=dict(LEG[modelo]), legendas=[], frases=[], itens=[], camera=[], transicoes=[], audios=[])


def trocas(trk):
    """pontos onde o zoom automático alterna (índice da frase do track.json)"""
    out, ant = [], None
    for i, p in enumerate(trk):
        q = 0 if int(p[2]) % 2 == 0 else 1
        if q != ant: out.append([round(i / FPS, 4), q]); ant = q
    return out


def quadro(t): return round(round(t * FPS) / FPS, 4)


def emenda(L):
    """mesma regra do compor.py: buraco menor que 45 quadros entre inserts/cards é emendado"""
    L.sort(key=lambda i: i['s'])
    for a, b in zip(L, L[1:]):
        if 0 < round((b['s'] - a['e']) * FPS) < 45: a['e'] = b['s']


class Pasta:
    def __init__(s, wd, saida):
        s.wd, s.out = wd, saida; os.makedirs(saida + '/gfx', exist_ok=True); s.n = 0
    def json(s, *nomes, padrao=None):
        for n in nomes:
            p = os.path.join(s.wd, n)
            if os.path.exists(p): return json.load(open(p, encoding='utf-8'))
        return padrao
    def id(s): s.n += 1; return f'i{s.n}'
    def grafico(s, p, a, b, x=None, y=0, **o):
        """PNG do gfx.py. Se o gfx.py salvou a receita (.json ao lado), vira texto editável; senão vai como imagem."""
        full = p if os.path.isabs(p) else os.path.join(s.wd, p); w, h = png(full); rec = os.path.splitext(full)[0] + '.json'
        it = dict(id=s.id(), s=quadro(a), e=quadro(b), x=round((o.pop('W', 1080) - w) / 2) if x is None else x, y=y, w=w, h=h, nome=os.path.splitext(os.path.basename(p))[0], **o)
        if os.path.exists(rec):
            r = json.load(open(rec, encoding='utf-8')); it.update(tipo='grafico', g=r['g'], dados=r['dados'])
        else:
            shutil.copy(full, s.out + '/gfx/' + os.path.basename(p)); it.update(tipo='imagem', src='gfx/' + os.path.basename(p))
        return it
    def clipe(s, p, video):
        """caminho do insert relativo à pasta EDITOR no PC. INSERTS de outro vídeo viram ../../OUTRO/INSERTS/x.mp4"""
        q = p.replace('\\', '/').split('/')
        if len(q) >= 3 and q[-2].upper() == 'INSERTS' and re.sub(r'\W', '', q[-3]).lower() not in (re.sub(r'\W', '', video).lower(), ''): return f'../../{q[-3]}/INSERTS/{q[-1]}'
        if len(q) >= 2 and q[-2].upper() == 'INSERTS': return '../INSERTS/' + q[-1]
        os.makedirs(s.out + '/midia', exist_ok=True); full = p if os.path.isabs(p) else os.path.join(s.wd, p)
        if os.path.exists(full): shutil.copy(full, s.out + '/midia/' + q[-1])
        return 'midia/' + q[-1]


def tira_acumulado(lotes, final):
    """cortes.json guarda cada rodada do cortar.py em quadros da base daquele momento → devolve em quadros do DECUPADO"""
    total = final + sum(b - a for L in lotes for a, b in L); vivos = list(range(total))
    for L in lotes: vivos = [v for i, v in enumerate(vivos) if not any(a <= i < b for a, b in L)]
    s = set(vivos); out = []
    for i in range(total):
        if i in s: continue
        if out and out[-1][1] == i: out[-1][1] = i + 1
        else: out.append([i, i + 1])
    return out


def vertical(D, P, ev, modelo, video):
    trk = D.json('track.json'); P['auto']['trocas'] = trocas(trk); json.dump([[round(p[0], 1), round(p[1], 1)] for p in trk], open(D.out + '/track.json', 'w'))
    P['frases'] = D.json('phrasesD.json', 'phrases.json', padrao=[]); org = modelo == 'organico'; hy = 780 if org else ev.get('HEAD_Y', 830)
    head = ev.get('HEAD'); hs, he = (quadro(head[0]), quadro(head[1])) if head else (0, 0)
    if not org: P['auto']['gancho'].update(z=ev.get('HOOK_Z', 1.16), ty=ev.get('HOOK_FACE_Y', 610))
    cam = []
    for e in ev.get('INS', []):
        a, b, f, cin, cy = e[:5]; o = e[5] if len(e) > 5 else {}; corte = dict(cx=o.get('cx', .5), cy=cy, z=o.get('z', 1.0))
        it = dict(id=D.id(), tipo='video', src=D.clipe(f, video), s=quadro(a), e=quadro(b), vel=o.get('speed', 1.0), corte=corte, x=0, w=1080, lay=True); it['in'] = cin
        if org: it.update(dict(cola='cima', y=0, h=880) if o.get('hook') else dict(y=0, h=960, borda=60))
        elif 'y' in o and quadro(a) < he: it.update(cola='baixo', y=o['y'], h=o['h'])
        else: it.update(y=o.get('y', 1270), h=o.get('h', 650))
        if 'label' in o: it['_label'] = o['label']
        cam.append(it)
    cards = [D.grafico(p, a, b, y=1265, lay=True, sombra=.45, ent=dict(a='sobe', d=.2)) for a, b, p in ev.get('CARDS', [])]
    emenda(cam + cards) if not cards else emenda(L := cam + cards); P['itens'] += cam + cards
    for i in cam:
        l = i.pop('_label', None)
        if l: P['itens'].append(D.grafico(l, i['s'], i['e'], x=40, y=i['y'] + 30, ent=dict(a='fade', d=.17)))
    if head: P['itens'].append(D.grafico(head[2], head[0], head[1], y=hy, gancho=True, sombra=None if org else .35))
    for k, y in (('NAME', 1140), ('CTA', 1330)):
        if ev.get(k): P['itens'].append(D.grafico(ev[k][2], ev[k][0], ev[k][1], y=y, sombra=.35, ent=dict(a='fade', d=.17)))
    fora = [(hs, he)] if org else [(quadro(a), quadro(b)) for a, b in ev.get('NOCAP', [])]
    P['legendas'] = [dict(s=quadro(s), e=quadro(e), t=t) for s, e, t in D.json('caps.json', padrao=[]) if not any(a - 2 / FPS <= quadro(s) < b for a, b in fora)]


def youtube(D, P, ev, video):
    P['frases'] = D.json('phrasesD.json', padrao=[]); dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', D.wd + '/basen.mp4'], capture_output=True, text=True).stdout)
    for e in ev.get('JANELAS', []):
        a, b, p = e[:3]; o = e[3] if len(e) > 3 else {}; v = p.lower().endswith(VID); full = p if os.path.isabs(p) else os.path.join(D.wd, p)
        w, h = map(int, subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', full], capture_output=True, text=True).stdout.strip().split(',')[:2])
        s = min(1920 * o.get('w', .78) / w, 1080 * .8 / h); s = s if v else min(1, s); w, h = round(w * s), round(h * s)
        it = dict(id=D.id(), tipo='video' if v else 'imagem', src=D.clipe(p, video), s=quadro(a), e=quadro(b), x=(1920 - w) // 2, y=(1080 - h) // 2 - 10, w=w, h=h, raio=18, sombra=.7, fundo='estrelas', mov='cresce', ent=dict(a='fade', d=.27))
        it['in'] = o.get('entrada', 0)
        if o.get('fonte'): it['fonte'] = o['fonte']
        P['itens'].append(it)
    n = 0
    for a, b, z in ev.get('ZOOMS', []): n += 1; P['camera'].append(dict(id=f'c{n}', s=quadro(a), e=quadro(b), nome='Zoom fixo', k=[dict(t=0, z=z)]))
    jan = [(quadro(e[0]), quadro(e[1])) for e in ev.get('JANELAS', [])]
    for a, b, t in ev.get('TEXTOS', []): P['itens'].append(dict(id=D.id(), tipo='grafico', g='destaque', dados=dict(texto=t), s=quadro(a), e=quadro(b), x=560, y=40 if any(x <= a < y for x, y in jan) else 850, w=800, ent=dict(a='sobe', d=.2), centro=True))
    if ev.get('INSCREVA') is not None: P['itens'].append(dict(id=D.id(), tipo='grafico', g='inscreva', dados={}, s=quadro(ev['INSCREVA']), e=quadro(ev['INSCREVA'] + 5), x=700, y=880, w=520, ent=dict(a='esq', d=.33), sai=dict(a='fade', d=.33)))
    fim, fin = ev.get('FINAL'), dur
    if fim:
        fin = fim[0]
        if len(fim) > 1 and fim[1] and os.path.exists(os.path.join(D.wd, fim[1])):
            w, h = png(os.path.join(D.wd, fim[1])); s = min(880 / w, 500 / h); P['itens'].append(D.grafico(fim[1], fin, dur, x=190, y=310, fundo='estrelas', raio=18)); P['itens'][-1].update(w=round(w * s), h=round(h * s))
            P['itens'].append(dict(id=D.id(), tipo='grafico', g='texto', dados=dict(texto='ASSISTA TAMBÉM', tam=54, sombraT=False), s=quadro(fin), e=quadro(dur), x=370, y=170, w=510, centro=True))
    lg = ev.get('LOGO')
    if lg and os.path.exists(os.path.join(D.wd, lg)):
        w, h = png(os.path.join(D.wd, lg)); s = min(200 / w, 90 / h, 1); w, h = round(w * s), round(h * s); i = D.grafico(lg, 0, fin, x=1880 - w, y=1044 - h, op=.75); i.update(w=w, h=h); P['itens'].append(i)
        if fim: i = D.grafico(lg, fin, dur, x=round(1380 - w * 1.3), y=round(540 - h * 1.3)); i.update(w=round(w * 2.6), h=round(h * 2.6)); P['itens'].append(i)


def mapa(D, P, M, video):
    """Projeto de qualquer formato. mapa.json (tempos em segundos do vídeo FINAL; todo campo é opcional):
    {"tamanho": [1080, 1920],
     "segs": [[inicio_no_bruto_s, quadros, "bruto1.MOV"], ...],        cortes em ordem; aceita vários brutos da pasta do vídeo
     "audio": "voz_final.wav",                                         voz já tratada e montada (o som do MP4 entregue, sem trilha)
     "legenda": {"tam": 50, "peso": 700, "y": 1249, "yInsert": 1498}, "legendas": [[ini, fim, "texto"], ...],
     "zooms": [[ini, fim, 1.12], ...], "centro_y": 860,
     "cartoes": [{"s": 0, "e": 5, "arq": "IMG/a.jpg", "w": 992, "h": 600, "y": 500, "fundo": "galaxia|estrelas", "etiqueta": "texto", "cx": 0.5, "cy": 0.5, "z": 1}, ...],
     "selos": [[ini, fim, "PARTE 1", "Título\\nem duas linhas"], ...],
     "graficos": [{"g": "lista", "dados": {...}, "s": 0, "e": 5, "x": 54, "y": 314, "w": 972, "fundo": "galaxia"}, ...]}"""
    if M.get('tamanho'): P['w'], P['h'] = M['tamanho']
    W = P['w']
    if M.get('segs'): P['base'].pop('tirar', None); P['base']['segs'] = [[round(a, 4), int(n), *(['../' + os.path.basename(f[0])] if f else [])] for a, n, *f in M['segs']]
    if P['base'].get('segs') and len(P['base']['segs'][0]) > 2: P['base']['src'] = P['base']['segs'][0][2]
    if M.get('audio'):
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', os.path.join(D.wd, M['audio']), '-vn', '-c:a', 'aac', '-b:a', '256k', D.out + '/audio.m4a'], check=True); P['base']['audio'] = 'audio.m4a'
    P['legenda'].update(M.get('legenda', {})); P['auto']['livre']['ty'] = M.get('centro_y', P['auto']['livre']['ty'])
    if M.get('legendas'): P['legendas'] = [dict(s=quadro(a), e=quadro(b), t=t) for a, b, t in M['legendas']]
    P['frases'] = P['frases'] or D.json('phrasesD.json', 'phrases.json', padrao=[])
    for n, (a, b, z) in enumerate(M.get('zooms', [])): P['camera'].append(dict(id=f'z{n}', nome=f'Zoom {round(z * 100)}%', s=quadro(a), e=quadro(b), k=[dict(t=0, z=z)]))
    for c in M.get('cartoes', []):
        v = c['arq'].lower().endswith(VID); w = c.get('w', 992); src = D.clipe(c['arq'], video)
        it = dict(id=D.id(), tipo='video' if v else 'imagem', src=src, s=quadro(c['s']), e=quadro(c['e']), x=c.get('x', round((W - w) / 2)), y=c['y'], w=w, h=c['h'], lay=True, raio=24, sombra=.6, mov='cresce', ent=dict(a='suave', d=.2667), corte=dict(cx=c.get('cx', .5), cy=c.get('cy', .5), z=c.get('z', 1)))
        if c.get('fundo'): it['fundo'] = c['fundo']
        if v: it['in'] = c.get('entrada', 0)
        P['itens'].append(it)
        if c.get('etiqueta'): P['itens'].append(dict(id=D.id(), tipo='grafico', g='etiqueta', dados=dict(texto=c['etiqueta']), s=it['s'], e=it['e'], y=c['y'] + c['h'] + 40, centro=True, ent=dict(a='fade', d=.2)))
    for a, b, topo, tit in M.get('selos', []): P['itens'].append(dict(id=D.id(), tipo='grafico', g='capitulo', dados=dict(topo=topo, titulo=tit), s=quadro(a), e=quadro(b), y=200, centro=True, ent=dict(a='sobe', d=.2), sai=dict(a='sobe', d=.2)))
    for g in M.get('graficos', []): P['itens'].append(dict(dict(id=D.id(), tipo='grafico', ent=dict(a='suave', d=.2667)), **g, lay=bool(g.get('fundo'))))


def confere(D, P):
    """avisa o que impediria o projeto de abrir igual ao vídeo entregue"""
    er = []; n = sum(s[1] for s in P['base'].get('segs', []))
    for l in ('legendas', 'itens', 'camera'):
        for o in P[l]:
            if o['e'] <= o['s']: er.append(f"{l}: tempo invertido em {o['s']}")
            if n and o['s'] >= n / FPS: er.append(f"{l}: começa depois do fim ({o['s']} s)")
    for i in P['itens']:
        if str(i.get('src', '')).startswith(('gfx/', 'midia/')) and not os.path.exists(D.out + '/' + i['src']): er.append('arquivo faltando: ' + i['src'])
    if P['modelo'] != 'youtube' and not P['legendas']: er.append('sem legendas')
    return er


def usa_skill(P, i):
    """aplica o perfil da skill (skills/<id>/perfil.json do Mini Editor) antes de montar o projeto"""
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', i): sys.exit('Skill inválida: ' + i)
    f = os.path.join(os.environ.get('SKILLS_DIR') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'skills'), i, 'perfil.json')
    if not os.path.exists(f): sys.exit('Esta skill ainda não tem perfil: ' + f)
    p = json.load(open(f, encoding='utf-8-sig')); P['skill'] = i
    if p.get('formato'): P['w'], P['h'] = p['formato']
    P['legenda'].update(p.get('legenda', {}))
    for k, v in p.get('camera', {}).items(): P['auto'][k] = dict(P['auto'].get(k) or {}, **v)


def main():
    a = argparse.ArgumentParser(); a.add_argument('wd'); a.add_argument('--modelo', required=True, choices=list(AUTO)); a.add_argument('--fonte', required=True); a.add_argument('--nome', required=True); a.add_argument('--saida'); a.add_argument('--skill', help='id de uma skill importada no Mini Editor: usa o formato, a legenda e a câmera do perfil dela'); a.add_argument('--video', help='nome da pasta do vídeo no PC (padrão: tirado do --nome)'); A = a.parse_args()
    wd = os.path.abspath(A.wd); out = os.path.abspath(A.saida or wd + '/EDITOR'); D = Pasta(wd, out); yt = A.modelo == 'youtube'
    P = novo(A.modelo, A.nome, *((1920, 1080) if yt else (1080, 1920))); P['base']['src'] = '../' + os.path.basename(A.fonte)
    if A.skill: usa_skill(P, A.skill)
    if os.path.exists(wd + '/keep.json') and os.path.exists(wd + '/segmap.json') and A.modelo in ('organico', 'youtube'):
        P['base']['segs'] = [[round(s, 3), round((e - s) * FPS)] for s, e, _ in D.json('segmap.json')]
    elif D.json('cortes.json'): P['base']['tirar'] = tira_acumulado(D.json('cortes.json'), len(D.json('track.json')))
    if os.path.exists(wd + '/grade.cube'): shutil.copy(wd + '/grade.cube', out); P['base']['lut'] = 'grade.cube'
    if os.path.exists(wd + '/basea.wav'):
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', wd + '/basea.wav', '-c:a', 'aac', '-b:a', '256k', out + '/audio.m4a'], check=True); P['base']['audio'] = 'audio.m4a'
    video = A.video or re.split(r'\s+(?:NOV|OUT|SET|DEZ|JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO)\b', A.nome)[0]
    arq = wd + ('/eventos_yt.py' if yt else '/events.py')
    if os.path.exists(arq):
        os.chdir(wd); sys.path.insert(0, wd); ev = runpy.run_path(arq); (youtube(D, P, ev, video) if yt else vertical(D, P, ev, A.modelo, video))
    elif D.json('caps.json'): P['legendas'] = [dict(s=quadro(s), e=quadro(e), t=t) for s, e, t in D.json('caps.json')]
    if D.json('mapa.json'): mapa(D, P, D.json('mapa.json'), video)
    json.dump(P, open(out + '/projeto.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    mb = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(out) for f in fs) / 1e6
    print(f"EDITOR pronto em {out} ({mb:.1f} MB): {len(P['itens'])} itens, {len(P['legendas'])} legendas. Copie a pasta para dentro da pasta do vídeo, ao lado de INSERTS.")
    er = confere(D, P)
    if er: print('CONFERIR ANTES DE ENTREGAR:\n- ' + '\n- '.join(er[:20])); sys.exit(1)


if __name__ == '__main__': main()
