"""Transforma um vídeo ANTIGO (só o MP4 final) em projeto editável, comparando o final com o material da pasta.
uso: python recuperar.py <pasta_do_video> <arquivo_editado.mp4> auto|rls|ads|organico|livre
- acha cada insert: qual clipe da pasta INSERTS, em que segundo entra e o enquadramento;
- refaz a legenda ouvindo o áudio (Whisper local) e rastreia o rosto;
- se não houver original com a mesma duração, abre o MP4 pronto como base (dá para somar por cima, não para tirar o que está queimado)."""
import sys, os, json, re, subprocess, shutil, glob
os.environ.setdefault('OPENBLAS_NUM_THREADS', '2')
import hashlib, threading
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2
if not hasattr(cv2, 'CascadeClassifier'): raise SystemExit(f'A versão {cv2.__version__} do OpenCV não traz o detector de rosto que o editor usa. Feche o editor, rode no terminal:  "{sys.executable}" -m pip install "opencv-python>=4.6,<5"  e abra de novo.')
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
from criar_projeto import novo, quadro, png, FPS
pasta, video, modelo = sys.argv[1:4]; ED = os.path.join(pasta, 'EDITOR'); FIN = os.path.join(pasta, video)
if os.path.exists(ED + '/projeto.json'): raise SystemExit('Já existe um projeto nesta pasta.')
diga = lambda s: print(s, flush=True)


def dur(p): return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout or 0)
def tam(p): return tuple(map(int, subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=,', p], capture_output=True, text=True).stdout.strip().split(',')[:2]))
def quadros(p, vf, w, h, extra=()):
    b = subprocess.run(['ffmpeg', '-v', 'error', *extra, '-i', p, '-an', '-vf', vf + ',format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
    n = len(b) // (w * h); return np.frombuffer(b[:n * w * h], np.uint8).reshape(n, h, w).astype(np.float32)
def norma(a):
    a = a.reshape(len(a), -1); a = a - a.mean(1, keepdims=True); d = np.linalg.norm(a, axis=1, keepdims=True); return a / np.maximum(d, 1e-3), d[:, 0]


W0, H0 = tam(FIN); D = dur(FIN)
# o modelo de cada cliente fica em config.json (clientes[].modelo); sem ele, o vídeo abre no formato livre
try: do_cliente = next((c.get('modelo') for c in json.load(open(os.path.join(AQUI, '..', 'config.json'), encoding='utf-8')).get('clientes', []) if c['pasta'].upper() in re.split(r'[\\/]', pasta.upper())), None)
except OSError: do_cliente = None
if modelo == 'auto': modelo = 'livre' if W0 > H0 else 'organico' if do_cliente == 'organico' else 'ads' if re.search(r'\bADS?\b', os.path.basename(pasta)) else do_cliente or 'livre'
nome = re.sub(r'\s*-?\s*(EDITADO|EDIT|FINAL)\b.*$', '', os.path.splitext(video)[0]).strip() or os.path.basename(pasta)
orig = next((f for f in sorted(os.listdir(pasta)) if 'DECUPADO' in f.upper() and f.lower().endswith(('.mp4', '.mov')) and abs(dur(os.path.join(pasta, f)) - D) < .12), None)
completo = bool(orig) and modelo in ('rls', 'ads') and os.path.exists(AQUI + '/assets/grade.cube')   # grade.cube e nome.png são de cada marca e não vão no repositório
os.makedirs(ED + '/gfx', exist_ok=True)
if not completo:
    P = novo('livre', nome, W0 // 2 * 2, H0 // 2 * 2); P['base']['src'] = '../' + video; P['legenda']['oculta'] = False
    P['aviso'] = 'Não achei o original com a mesma duração deste vídeo. O MP4 pronto virou a base: dá para somar imagens, textos, câmera e transições, mas o que já está queimado nele (legenda, headline, inserts) não sai.'
    json.dump(P, open(ED + '/projeto.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1); diga(P['aviso']); raise SystemExit(0)

P = novo(modelo, nome); P['base'].update(src='../' + orig, lut='grade.cube'); shutil.copy(AQUI + '/assets/grade.cube', ED)
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', FIN, '-vn', '-c:a', 'aac', '-b:a', '256k', ED + '/audio.m4a'], check=True); P['base']['audio'] = 'audio.m4a'

def ouvir():
    """palavras com tempo; fica em cache para não transcrever o mesmo vídeo duas vezes"""
    st = os.stat(FIN); mod = os.environ.get('WHISPER', 'small'); arq = os.path.join(AQUI, '..', 'cache', 'fala_' + hashlib.sha1(f'{FIN.lower()}|{st.st_size}|{int(st.st_mtime)}|{mod}'.encode()).hexdigest()[:16] + '.json')
    if os.path.exists(arq): return json.load(open(arq, encoding='utf-8'))
    from faster_whisper import WhisperModel
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', FIN, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True).stdout; som = np.frombuffer(b, np.int16).astype(np.float32) / 32768
    seg, _ = WhisperModel(mod, device='cpu', compute_type='int8', cpu_threads=5).transcribe(som, language='pt', word_timestamps=True, beam_size=5); W = [[float(w.start), float(w.end), w.word.strip()] for s in seg for w in s.words]
    json.dump(W, open(arq, 'w', encoding='utf-8'), ensure_ascii=False); return W
def rostos():
    g = quadros(os.path.join(pasta, orig), 'fps=6,scale=360:640:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=360:640', 360, 640).astype(np.uint8); cc = cv2.CascadeClassifier(AQUI + '/assets/haar.xml'); pts = []
    if cc.empty(): raise SystemExit('Não consegui abrir tools/assets/haar.xml')
    for f in g: r = cc.detectMultiScale(f, 1.15, 5, minSize=(80, 80)); m = max(r, key=lambda q: q[2] * q[3]) if len(r) else None; pts.append([(m[0] + m[2] / 2) * 3, (m[1] + m[3] / 2) * 3] if m is not None else [np.nan] * 2)
    return pts
fundo = ThreadPoolExecutor(2); tarefa_fala = fundo.submit(ouvir); tarefa_rosto = fundo.submit(rostos)

# ---------- 1. inserts: assinatura de cada quadro da faixa inferior x todos os quadros dos clipes ----------
diga('Lendo o vídeo pronto…'); GW = 36; ALT = 650; GH = round(GW * ALT / 1080)
faixa = quadros(FIN, f'crop=1080:{ALT}:0:1270,scale={GW}:{GH}:flags=area', GW, GH); Q, forca = norma(faixa); N = len(faixa)
clipes = sorted(glob.glob(os.path.join(pasta, 'INSERTS', '*.mp4'))); PASSO = 5; amostra = np.arange(0, N, 3)
melhor = np.full(len(amostra), -1., np.float32); info = np.zeros((len(amostra), 3), np.float64); B = {}
feitos = [0]; trava = threading.Lock(); Qa = Q[amostra]
def procura(ci):
    c = clipes[ci]; w, h = tam(c); bv = np.full(len(amostra), -1., np.float32); bi = np.zeros((len(amostra), 3))
    e = 1.0 if w * ALT / 1080 <= h else w * ALT / 1080 / h                             # clipe horizontal: a altura manda
    gh = max(GH, round(GW * e * h / w)); gw = round(GW * e); q = quadros(c, f'fps={PASSO},scale={gw}:{gh}:flags=area', gw, gh); x0 = (gw - GW) // 2
    for y in range(0, gh - GH + 1) if len(q) else ():
        V, fv = norma(q[:, y:y + GH, x0:x0 + GW]); s = Qa @ V.T; s[:, fv < 40] = -1; k = s.argmax(1); v = s[np.arange(len(k)), k]; m = v > bv
        bv[m] = v[m]; bi[m] = np.stack([np.full(m.sum(), ci), k[m] / PASSO, np.full(m.sum(), (y + GH / 2) / gh)], 1)
    with trava:
        m = bv > melhor; melhor[m] = bv[m]; info[m] = bi[m]; feitos[0] += 1; diga(f'Procurando inserts… clipe {feitos[0]} de {len(clipes)}')
with ThreadPoolExecutor(4) as ex: list(ex.map(procura, range(len(clipes))))
diga('Montando a lista de inserts…')
dif = np.r_[1., 1 - (Q[1:] * Q[:-1]).sum(1)]                                           # corte = quadro muito diferente do anterior
def borda(t, lo, hi):
    a, b = max(0, int(round(t * FPS)) + lo), min(N, int(round(t * FPS)) + hi); return N if b <= a else a + int(dif[a:b].argmax()) if dif[a:b].max() > .04 else min(N, max(0, round(t * FPS)))
# cards de estudo: fundo branco dos dois lados da faixa
branco = (faixa[:, 6:9, 2].min(1) > 228) & (faixa[:, 6:9, 33].min(1) > 228); cards = []; k = 0
while k < N:
    if not branco[k]: k += 1; continue
    f = k
    while f < N and branco[f:f + 6].any(): f += 1
    if f - k > 20: cards.append([k, f])
    k = f + 1
ehcard = np.zeros(N, bool)
for x, y in cards: ehcard[x:y] = True
# trechos do mesmo clipe (tolera falhas curtas)
tr = []
for i, q in enumerate(amostra):
    if melhor[i] < .80 or forca[q] < 40 or ehcard[q]: continue
    c, _, cy = info[i]
    if tr and tr[-1]['c'] == c and q - tr[-1]['f'] < 45 and not ehcard[tr[-1]['f']:q].any(): tr[-1]['f'] = q; tr[-1]['cy'].append(cy); tr[-1]['v'].append(melhor[i])
    else: tr.append(dict(c=c, i=q, f=q, cy=[cy], v=[melhor[i]]))
tr = [r for r in tr if len(r['v']) >= 4]
def explica(r):
    """acha entrada e velocidade constantes que explicam o trecho inteiro (o clipe pode dar a volta e recomeçar); divide se forem duas entradas"""
    c = clipes[int(r['c'])]; w, h = tam(c); e = 1.0 if w * ALT / 1080 <= h else w * ALT / 1080 / h; gh = max(GH, round(GW * e * h / w)); gw = round(GW * e); cy = float(np.median(r['cy'])); y = min(gh - GH, max(0, round(cy * gh - GH / 2))); x0 = (gw - GW) // 2
    q = quadros(c, f'fps=15,scale={gw}:{gh}:flags=area', gw, gh); V, _ = norma(q[:, y:y + GH, x0:x0 + GW]); m = len(V); K = np.arange(r['i'], r['f'] + 1, 2); S = Q[K] @ V.T; topo = S.max(1); out = []
    def parte(a, b):
        n = np.arange(b - a); best = (-1, 0, 1.0)
        for v in (1.0, .5, .6, .7, .75, .8, .9, 1.25, 1.5, 2.0):
            base = (n * v).astype(int); sc = np.zeros(m)
            for d in range(0, m, 2048): D_ = np.arange(d, min(m, d + 2048)); sc[D_] = S[a + n[:, None], (base[:, None] + D_) % m].mean(0)
            d = int(sc.argmax()); p = sc[d] - (0 if v == 1 else .015)
            if p > best[0]: best = (p, d, v)
        _, d, v = best; cam = S[a + n, ((n * v).astype(int) + d) % m]; ruim = cam < topo[a:b] - .10; corte = None; i = 0
        while i < len(ruim):
            if ruim[i]:
                j = i
                while j < len(ruim) and ruim[j:j + 4].any(): j += 1
                if j - i >= 12: corte = i if i > 11 else j if len(ruim) - j > 11 else None; break
                i = j
            i += 1
        if corte and b - a > 24: parte(a, a + corte); parte(a + corte, b)
        else: out.append((K[a], K[b - 1], d / 15, v, float(np.median(cam))))
    parte(0, len(K)); return [dict(c=c, i=i, f=f, d=d, vel=v, v=nota, cy=cy, dur=m / 15) for i, f, d, v, nota in out]
with ThreadPoolExecutor(4) as ex: tr = [x for L in ex.map(explica, tr) for x in L]
itens = []
for r in tr:
    a = borda(r['i'] / FPS, -6, 4); b = min(N, borda(r['f'] / FPS, 1, 8)); itens.append(dict(c=r['c'], a=a, b=b, ent=max(0., r['d'] - (r['i'] - a) / FPS * r['vel']), cy=r['cy'], v=r['v'], vel=r['vel']))
def refina(i):
    """entrada e enquadramento finos: compara em resolução maior com 3 quadros do meio do insert"""
    w, h = tam(i['c']); G = 108; gh = round(G * ALT / 1080); e = 1.0 if w * ALT / 1080 <= h else w * ALT / 1080 / h; gw, ch = round(G * e), round(G * e * h / w); mei = [i['a'] + int((i['b'] - i['a']) * f) for f in (.2, .5, .8)]; votos = []
    for m in mei:
        alvo = quadros(FIN, f'crop=1080:{ALT}:0:1270,scale={G}:{gh}:flags=area', G, gh, ('-ss', f'{m / FPS + .001:.4f}', '-t', '0.02'))
        t0 = max(0, i['ent'] + (m - i['a']) / FPS * i['vel'] - .4); cand = quadros(i['c'], f'fps=30,scale={gw}:{ch}:flags=area', gw, ch, ('-ss', f'{t0:.3f}', '-t', '0.85'))
        if not len(alvo) or not len(cand): continue
        x0 = (gw - G) // 2; best = (-1, 0, 0)
        for k, q in enumerate(cand):
            s = cv2.matchTemplate(q[:, x0:x0 + G], alvo[0], cv2.TM_CCOEFF_NORMED); _, v, _, p = cv2.minMaxLoc(s)
            if v > best[0]: best = (v, t0 + k / FPS - (m - i['a']) / FPS * i['vel'], (p[1] + gh / 2) / ch)
        votos.append(best)
    if votos: v = max(votos); i['v'] = float(v[0]); i['ent'] = max(0., float(np.median([x[1] for x in votos if x[0] > v[0] - .06]))); i['cy'] = float(np.median([x[2] for x in votos if x[0] > v[0] - .06]))
diga(f'Ajustando {len(itens)} inserts…')
with ThreadPoolExecutor(5) as ex: list(ex.map(refina, itens))
itens.sort(key=lambda i: i['a'])
for x, y in zip(itens, itens[1:]):
    if abs(y['a'] - x['b']) <= 6 or y['a'] < x['b']: x['b'] = y['a']
itens = [i for i in itens if i['b'] - i['a'] >= 6]

# ---------- 2. fala: legenda, frases e rosto ----------
W = tarefa_fala.result()
W = [[a, b, 'Dra.' if re.fullmatch(r'doutora[.,]?', t, re.I) else t] for a, b, t in W if t]
frases, cur = [], [W[0]]
for x, y in zip(W, W[1:]):
    g = y[0] - x[1]
    if re.search(r'[.;:!?]$', x[2]) or (x[2].endswith(',') and g > .12) or g >= .35: frases.append(cur); cur = []
    cur.append(y)
frases.append(cur); P['frases'] = [[round(p[0][0], 2), round(p[-1][1], 2), ' '.join(w[2] for w in p)] for p in frases]
caps, i = [], 0; limpo = lambda t: re.sub(r'[.,;:!…]', '', t) if t != 'Dra.' else t
while i < len(W):
    a, b, t = W[i]
    if i + 1 < len(W) and (t == 'Dra.' or not re.search(r'[.,;!?]$', t)) and len(limpo(t)) + len(limpo(W[i + 1][2])) <= 13 and W[i + 1][0] - b < .25: caps.append([a, W[i + 1][1], limpo(t) + ' ' + limpo(W[i + 1][2])]); i += 2
    else: caps.append([a, b, limpo(t)]); i += 1
for j, c in enumerate(caps): e = caps[j + 1][0] if j + 1 < len(caps) else c[1] + .3; c[1] = c[1] + .25 if e - c[0] > 1.2 else e

diga('Rastreando o rosto…'); pts = tarefa_rosto.result(); a = np.array(pts, float); k = np.arange(len(a)); NF = round(D * FPS); T3 = np.arange(NF) / 5; fin = np.zeros((NF, 2))
for j in range(2):
    ok = ~np.isnan(a[:, j]); v = np.interp(k, k[ok], a[ok, j]) if ok.any() else np.full(len(a), [540, 610][j]); v = np.array([np.median(v[max(0, q - 1):q + 2]) for q in k]); q = np.interp(T3, k, v); n = np.exp(-.5 * (np.arange(-18, 19) / 6) ** 2); n /= n.sum(); fin[:, j] = np.convolve(np.pad(q, 18, 'edge'), n, 'valid')
json.dump(fin.round(1).tolist(), open(ED + '/track.json', 'w'))
P['auto']['trocas'] = [[round(p[0], 3), (n + 1) % 2] for n, p in enumerate(P['frases'])] or [[0, 0]]; P['auto']['trocas'].insert(0, [0, 0])

# ---------- 3. gráficos prontos: headline (PNG da pasta) e nome ----------
def achar(im, ts, y0, y1):
    """melhor posição de um PNG no vídeo pronto; devolve (nota, x, y, escala)"""
    m = cv2.imdecode(np.fromfile(im, np.uint8), cv2.IMREAD_UNCHANGED); alfa = m[:, :, 3] if m.shape[2] == 4 else np.full(m.shape[:2], 255, np.uint8); ys, xs = np.where(alfa > 128); m, alfa = m[ys.min():ys.max() + 1, xs.min():xs.max() + 1], alfa[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; g = cv2.cvtColor(m[:, :, :3], cv2.COLOR_BGR2GRAY)
    f = quadros(FIN, 'scale=540:960', 540, 960, ('-ss', str(ts), '-t', '0.02'))[0].astype(np.uint8)[y0 // 2:y1 // 2]; best = (-1, 0, 0, 1)
    for e in np.arange(.3, 1.35, .02):
        w, h = round(g.shape[1] * e / 2), round(g.shape[0] * e / 2)
        if not (40 < w <= 540 and 10 < h <= f.shape[0]): continue
        s = cv2.matchTemplate(f, cv2.resize(g, (w, h), interpolation=cv2.INTER_AREA), cv2.TM_CCORR_NORMED, mask=(cv2.resize(alfa, (w, h)) > 128).astype(np.uint8)); s[~np.isfinite(s)] = -1; _, v, _, p = cv2.minMaxLoc(s)
        if v > best[0]: best = (v, p[0] * 2, p[1] * 2 + y0, e)
    return best, (xs.min(), ys.min()), im
def duracao(im, x, y, e, meio):
    """de quando a quando um PNG fica na tela: compara a faixa mais opaca dele com o quadro do meio"""
    m = cv2.imdecode(np.fromfile(im, np.uint8), cv2.IMREAD_UNCHANGED); al = (m[:, :, 3] > 250) if m.shape[2] == 4 else np.ones(m.shape[:2], bool); li = al.sum(1); L = np.where(li > li.max() * .9)[0]; y0 = int(np.median(L)); alt = max(8, int(min(40, len(L) * .6) * e)) // 2 * 2; xs = np.where(al[y0])[0]; X = int(x + xs.min() * e) // 2 * 2 + 4; w = int((xs.max() - xs.min()) * e) // 2 * 2 - 8; X = max(0, X); w = min(w, 1080 - X) // 2 * 2
    ini = max(0, meio - 15); q = quadros(FIN, f'crop={w}:{alt}:{X}:{int(y + y0 * e - alt / 2)},scale=48:6:flags=area', 48, 6, ('-ss', f'{ini:.3f}', '-t', '30')); r = min(len(q) - 1, round((meio - ini) * FPS)); ok = np.abs(q - q[r]).mean((1, 2)) < 14; a = b = r
    while a > 0 and ok[a - 1]: a -= 1
    while b < len(ok) and ok[b]: b += 1
    return round(ini * FPS) + a, round(ini * FPS) + b
fora = []; n = 0; hl = next((f for f in os.listdir(pasta) if f.upper().startswith('HEADLINE') and f.lower().endswith('.png')), None)
if hl:
    (v, x, y, e), (ox, oy), _ = achar(os.path.join(pasta, hl), .5, 300, 1500); w, h = png(os.path.join(pasta, hl))
    if v > .93:
        shutil.copy(os.path.join(pasta, hl), ED + '/gfx/headline.png'); fim = duracao(os.path.join(pasta, hl), x - ox * e, y - oy * e, e, 1.0)[1]
        P['itens'].append(dict(id='h1', tipo='imagem', src='gfx/headline.png', nome='headline', s=0, e=round(fim / FPS, 4), x=round(x - ox * e), y=round(y - oy * e), w=round(w * e), h=round(h * e), gancho=True, sombra=.35)); fora.append((0, fim / FPS)); P['auto']['gancho'].update(z=1.2, ty=400)
nomef = next((p for p in P['frases'] if re.search(r'\b(sou|aqui é) (a )?(Dra|doutora)', p[2], re.I)), None)
if nomef:
    NM = AQUI + '/assets/nome.png'; w, h = png(NM); meio = min(D - .1, nomef[1] + .3); (v, *_), _, _ = achar(NM, meio, 1000, 1500)
    if v > .9:
        shutil.copy(NM, ED + '/gfx/nome.png'); na, nb = duracao(NM, (1080 - w) // 2, 1140, 1, meio); P['itens'].append(dict(id='h2', tipo='imagem', src='gfx/nome.png', nome='nome', s=round(max(0, na - 4) / FPS, 4), e=round(nb / FPS, 4), x=(1080 - w) // 2, y=1140, w=w, h=h, sombra=.35, ent=dict(a='fade', d=.17))); fora.append((na / FPS, nb / FPS))
for k, (a, b) in enumerate(cards):
    im = cv2.imdecode(np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{(a + b) / 2 / FPS:.3f}', '-i', FIN, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], capture_output=True).stdout, np.uint8), 1); col = im[1400:1920, 56:70].mean((1, 2)); alt = 1400 + int(next((q for q in range(len(col)) if col[q] < 215), len(col))) - 1265
    c = cv2.cvtColor(im[1265:1265 + alt, 40:1040], cv2.COLOR_BGR2BGRA); mk = np.zeros(c.shape[:2], np.uint8); R = 29; cv2.rectangle(mk, (R, 0), (999 - R, alt), 255, -1); cv2.rectangle(mk, (0, R), (999, alt - 1 - R), 255, -1)
    for p in ((R, R), (999 - R, R), (R, alt - 1 - R), (999 - R, alt - 1 - R)): cv2.circle(mk, p, R, 255, -1, cv2.LINE_AA)
    c[:, :, 3] = mk; cv2.imencode('.png', c)[1].tofile(ED + f'/gfx/estudo{k + 1}.png'); a = borda(a / FPS, -8, 2); b = borda(b / FPS, -3, 5)
    P['itens'].append(dict(id=f'e{k + 1}', tipo='imagem', src=f'gfx/estudo{k + 1}.png', nome=f'estudo {k + 1}', s=round(a / FPS, 4), e=round(b / FPS, 4), x=40, y=1265, w=1000, h=alt, lay=True, sombra=.45, ent=dict(a='sobe', d=.2)))
hook = fora[0][1] if hl and fora else 0
for i in itens:
    n += 1; s, e = i['a'] / FPS, i['b'] / FPS; it = dict(id=f'i{n}', tipo='video', src='../INSERTS/' + os.path.basename(i['c']), s=round(s, 4), e=round(e, 4), vel=i['vel'], corte=dict(cx=.5, cy=round(i['cy'], 4), z=1), x=0, y=1270, w=1080, h=650, lay=True); it['in'] = round(i['ent'], 3)
    if i['v'] < .9: it['conferir'] = True
    if s < hook - .1:                                                                  # no gancho a caixa é mais alta: recentraliza o enquadramento
        it['cola'] = 'baixo'; hl_ = next(q for q in P['itens'] if q.get('gancho')); y = hl_['y'] + hl_['h']; w, h = tam(i['c']); it['corte']['cy'] = round(i['cy'] - (1595 - (y + 1920) / 2) / 1080 * w / h, 4)
    P['itens'].insert(n - 1, it)
P['legendas'] = [dict(s=quadro(a), e=quadro(b), t=t) for a, b, t in caps if not any(x - .07 <= a < y for x, y in fora)]
json.dump(P, open(ED + '/projeto.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
diga(f"Pronto: {len(itens)} inserts, {len(cards)} cards, {len(P['legendas'])} legendas" + (', headline' if hook else '') + '.')
