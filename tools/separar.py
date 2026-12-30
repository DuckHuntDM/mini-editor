"""Separa um insert pronto (PNG/JPG) em fundo, imagens e textos: separar.py <imagem> <pasta_saida> <prefixo>
Imprime JSON: {w, h, fundo, L: [{tipo, src, x, y, w, h, ...}]}. A imagem original nao muda. Coordenadas em pontos da imagem."""
import sys, os, json, subprocess, tempfile
import numpy as np, cv2
src, saida, pre = sys.argv[1:4]; AQUI = os.path.dirname(os.path.abspath(__file__))
im = cv2.imdecode(np.fromfile(src, np.uint8), cv2.IMREAD_UNCHANGED)
if im is None: sys.exit('A imagem nao abriu.')
if im.dtype != np.uint8: im = (im / 257).astype(np.uint8)
if im.ndim == 2: im = cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
if im.shape[2] == 3: im = np.dstack([im, np.full(im.shape[:2], 255, np.uint8)])
H, W = im.shape[:2]; A = im[:, :, 3]; cor = im[:, :, :3].copy(); cheio = A > 200

# 1. fundo: a maior area lisa (cor igual ou degrade suave)
lab = np.zeros((H, W), np.uint8); melhor, area = None, 0
base = cv2.GaussianBlur(cor, (0, 0), .8); base[~cheio] = (255, 0, 255); passo = max(6, min(W, H) // 60); visto = np.zeros((H, W), bool)
for y in range(passo // 2, H, passo):
    for x in range(passo // 2, W, passo):
        if visto[y, x] or not cheio[y, x]: continue
        m = np.zeros((H + 2, W + 2), np.uint8); n = cv2.floodFill(base, m, (x, y), 0, (3,) * 3, (3,) * 3, 4 | cv2.FLOODFILL_MASK_ONLY | (255 << 8))[0]; m = m[1:-1, 1:-1] > 0; visto |= m
        if n > area: melhor, area = m, n
def vao(m): ys, xs = np.where(m); return (xs.max() - xs.min() + 1, ys.max() - ys.min() + 1) if len(xs) else (1, 1)
tem = melhor is not None and area > .22 * max(1, cheio.sum()) and cheio.sum() > .5 * np.prod(vao(cheio)) and all(a > .7 * b for a, b in zip(vao(melhor), vao(cheio))); valido = cheio if tem else A > 24

def enche(img, ok):       # completa o que falta com a cor em volta, do detalhe para o geral
    I, M = [img.astype(np.float32) * ok[..., None]], [ok.astype(np.float32)]
    while min(I[-1].shape[:2]) > 2:
        h, w = I[-1].shape[:2]; t = ((w + 1) // 2, (h + 1) // 2); I.append(cv2.resize(I[-1], t, interpolation=cv2.INTER_AREA)); M.append(cv2.resize(M[-1], t, interpolation=cv2.INTER_AREA))
    r = I[-1] / np.maximum(M[-1], 1e-4)[..., None]
    for i, m in zip(I[-2::-1], M[-2::-1]):
        r = cv2.GaussianBlur(cv2.resize(r, (i.shape[1], i.shape[0]), interpolation=cv2.INTER_LINEAR), (0, 0), 1); k = np.minimum(1, m)[..., None]; r = np.where(m[..., None] > 1e-3, i / np.maximum(m, 1e-3)[..., None], r) * k + r * (1 - k)
    return r
if tem:
    liso = enche(cor, cv2.erode(melhor.astype(np.uint8), np.ones((3, 3))) > 0); dif = np.abs(cor.astype(np.float32) - liso).max(2); dif[~cheio] = 0
else: liso = None; dif = A.astype(np.float32)
frente = (dif > 16).astype(np.uint8)

# 2. texto, com o leitor do Windows (a imagem vai ampliada e sobre fundo liso, para letra pequena)
linhas = []
def le(img, k, ox=0, oy=0):
    t = tempfile.NamedTemporaryFile(suffix='.png', delete=False); t.close()
    try:
        cv2.imwrite(t.name, img); r = subprocess.run(['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(AQUI, 'ler_texto.ps1'), t.name], capture_output=True, timeout=60, creationflags=0x08000000 if os.name == 'nt' else 0)
        return [[dict(t=p['t'], x=p['x'] / k + ox, y=p['y'] / k + oy, w=p['w'] / k, h=p['h'] / k) for p in l] for l in json.loads(r.stdout.decode('utf8') or '[]') if l]
    except Exception as e: print('sem leitura de texto:', e, file=sys.stderr); return []
    finally: os.unlink(t.name)
a = (A / 255.)[..., None]; claro = cor[A > 200].mean() > 128 if (A > 200).any() else True; F = 0 if tem or claro else 255
k = max(1, min(4, 2400 / max(W, H))); M = 40; chapa = cv2.copyMakeBorder((cor * a + (liso if tem else F) * (1 - a)).astype(np.uint8), M, M, M, M, cv2.BORDER_REPLICATE)
linhas = le(cv2.resize(chapa, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC), k, -M, -M)

# 3. imagens: manchas grandes que nao sao texto nem enfeite fino
fechado = cv2.morphologyEx(frente, cv2.MORPH_CLOSE, np.ones((5, 5))); L = []; ocup = np.zeros((H, W), np.uint8)
def dentro(p, m): x, y = int(p['x'] + p['w'] / 2), int(p['y'] + p['h'] / 2); return 0 <= x < W and 0 <= y < H and m[y, x] > 0
n, lb, st, _ = cv2.connectedComponentsWithStats(fechado, 8); LT = cv2.dilate(frente, np.ones((3, 3))); blocos = []
for i in range(1, n):
    x, y, w, h, ar = st[i]
    if w < 28 or h < 28 or ar < 500: continue
    m = np.zeros((H, W), np.uint8); cs, _ = cv2.findContours((lb == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(m, cs, -1, 1, -1); full = int(m.sum()); esp = cv2.distanceTransform((lb == i).astype(np.uint8), cv2.DIST_L2, 3).max()
    if tem and melhor[m > 0].sum() > .5 * full and full > .3 * cheio.sum(): continue        # moldura do proprio fundo
    if esp < 4 or full < .12 * w * h: continue                                             # linha de enfeite
    blocos.append([m, x, y, w, h, full])
def eTexto(b):          # a mancha e so letra: cabe numa linha lida
    m, x, y, w, h, f = b
    for l in linhas:
        X0, Y0 = min(p['x'] for p in l), min(p['y'] for p in l); X1, Y1 = max(p['x'] + p['w'] for p in l), max(p['y'] + p['h'] for p in l); q = (Y1 - Y0) * .45
        if x >= X0 - q and x + w <= X1 + q and y >= Y0 - q and y + h <= Y1 + q: return True
    return False
blocos = sorted([b for b in blocos if not eTexto(b)], key=lambda b: -b[5]); grandes = []
for b in blocos:
    if any((g[0][b[0] > 0]).mean() > .8 for g in grandes): continue
    grandes.append(b)
# manchas vizinhas da mesma figura (estrelinhas do foguete, por exemplo) andam juntas
soltas = [b for b in ([(lb == i).astype(np.uint8), *st[i][:4], int(st[i][4])] for i in range(1, n) if st[i][4] >= 12)]
def salva(nome, x, y, w, h, m, suave=True):
    al = cv2.GaussianBlur(m.astype(np.float32), (0, 0), .7) if suave else m.astype(np.float32); al = np.minimum(1, al * 1.0) * (A / 255.); o = np.dstack([cor, (al * 255).round().astype(np.uint8)])[y:y + h, x:x + w]
    ok, b = cv2.imencode('.png', o); b.tofile(os.path.join(saida, nome)); return nome
partes = []; lidas = [l for l in linhas if not any(sum(dentro(p, g[0]) for p in l) > len(l) / 2 for g in grandes)]
def caixaL(l): return min(p['x'] for p in l), min(p['y'] for p in l), max(p['x'] + p['w'] for p in l), max(p['y'] + p['h'] for p in l)
for g in grandes:
    m, x, y, w, h, f = g
    for s in soltas:
        if s[5] < f * .1 and not s[0][m > 0].any() and s[1] > x - w * .25 and s[1] + s[3] < x + w * 1.25 and s[2] > y - h * .25 and s[2] + s[4] < y + h * 1.25 and max(s[3], s[4]) < max(w, h) * .25 and s[5] > .25 * s[3] * s[4]:
            cx, cy = s[1] + s[3] / 2, s[2] + s[4] / 2
            if not any(X0 - 8 < cx < X1 + 8 and Y0 - (Y1 - Y0) * .4 < cy < Y1 + (Y1 - Y0) * .4 for X0, Y0, X1, Y1 in map(caixaL, lidas)): m = m | s[0]
    ys, xs = np.where(m > 0); x0, x1, y0, y1 = max(0, xs.min() - 3), min(W, xs.max() + 4), max(0, ys.min() - 3), min(H, ys.max() + 4); i = len(partes) + 1; ocup |= m
    partes.append(dict(tipo='imagem', src=salva(f'{pre}_img{i}.png', x0, y0, x1 - x0, y1 - y0, m), x=int(x0), y=int(y0), w=int(x1 - x0), h=int(y1 - y0)))

# 4. textos: junta linhas do mesmo paragrafo, mede cor de cada palavra e guarda a tinta original
def pintada(p):
    x0, y0, x1, y1 = [int(round(v)) for v in (max(0, p['x'] - 2), max(0, p['y'] - 2), min(W, p['x'] + p['w'] + 2), min(H, p['y'] + p['h'] + 2))]; d = dif[y0:y1, x0:x1]; c = cor[y0:y1, x0:x1]
    if not d.size or d.max() < 16: return None
    v = c[d > max(20, np.percentile(d, 97) * .82)]; return np.median(v, 0)[::-1] if len(v) else None
T = []
for l in lidas:
    for p in l: p['c'] = pintada(p)
    l = [p for p in l if p['c'] is not None]
    if not l or not any(ch.isalnum() for p in l for ch in p['t']): continue
    x0, y0, x1, y1 = caixaL(l); T.append(dict(ps=[l], b=[x0, y0, x1, y1], h=y1 - y0))
T.sort(key=lambda t: t['b'][1]); G = []
for t in T:
    for g in G:
        u = g['ult']; gap = t['b'][1] - u[3]; cen = abs((t['b'][0] + t['b'][2]) / 2 - (u[0] + u[2]) / 2) < .25 * t['h'] + 4; esq = abs(t['b'][0] - u[0]) < .2 * t['h'] + 2; mesma = np.abs(np.median([p['c'] for p in t['ps'][0]], 0) - np.median([p['c'] for p in g['ps'][-1]], 0)).max() < 40
        if -.3 * t['h'] < gap < .7 * max(t['h'], g['h']) and .72 < t['h'] / g['h'] < 1.4 and (cen or esq) and mesma: g['ps'].append(t['ps'][0]); g['ult'] = t['b']; g['b'] = [min(g['b'][0], t['b'][0]), min(g['b'][1], t['b'][1]), max(g['b'][2], t['b'][2]), max(g['b'][3], t['b'][3])]; g['al'] = 'centro' if cen else 'esquerda'; break
    else: G.append(dict(ps=[t['ps'][0]], b=t['b'], ult=t['b'], h=t['h'], al='centro'))
hexa = lambda c: '#%02x%02x%02x' % tuple(int(round(v)) for v in c)
nt, lt, stt, ct = cv2.connectedComponentsWithStats((dif > 34).astype(np.uint8), 8)
for g in G:
    ws = [p for l in g['ps'] for p in l]; C = np.array([p['c'] for p in ws]); a0 = C[0]; far = np.abs(C - a0).max(1) > 45; c2 = None
    if far.any() and not far.all():        # cor de destaque = a mais colorida das duas
        sat = lambda c: float(np.max(c) - np.min(c)); A1, B1 = np.median(C[~far], 0), np.median(C[far], 0)
        if sat(A1) > sat(B1): far = ~far; A1, B1 = B1, A1
        c1, c2 = A1, B1
    else: c1 = np.median(C, 0); far = np.zeros(len(ws), bool)
    j = 0; tx = []
    for l in g['ps']:
        s, on = '', False
        for p in l:
            d = bool(far[j]); j += 1; w = p['t']; p['t'] = w[0] + w[1:].lower() if any(c.islower() for c in w) and any(c.isupper() for c in w[1:]) and '-' not in w else w; s += ('*' if on and not d else '') + (' ' if s else '') + ('*' if d and not on else '') + p['t']; on = d
        tx.append(s + ('*' if on else ''))
    # enfeite fraco do fundo que encosta na letra nao entra: o corte sobe com o contraste do proprio texto
    if tem:
        X, Y, x, y = [int(v) for v in (max(0, g['b'][0]), max(0, g['b'][1]), g['b'][2] + 1, g['b'][3] + 1)]; z = dif[Y:y, X:x]; forte = float(np.percentile(z[z > 34], 80)) if (z > 34).any() else 34
        nt, lt, stt, ct = cv2.connectedComponentsWithStats((dif > max(34, forte * .38)).astype(np.uint8), 8)
    q = g['h'] * .35; x0, y0, x1, y1 = [int(round(v)) for v in (max(0, g['b'][0] - q), max(0, g['b'][1] - q), min(W, g['b'][2] + q), min(H, g['b'][3] + q))]; m = np.zeros((H, W), np.uint8)
    for c in np.unique(lt[y0:y1, x0:x1]):
        if not c: continue
        X, Y, w, h, ar = stt[c]
        if h <= max(3, g['h'] * .12) and w > g['h'] * .9: continue                          # filete, nao letra
        if X + w < g['b'][0] or X > g['b'][2] or Y + h < g['b'][1] - g['h'] * .12 or Y > g['b'][3] + g['h'] * .12: continue
        if X >= x0 - 2 and Y >= y0 - 2 and X + w <= x1 + 2 and Y + h <= y1 + 2: m[Y:Y + h, X:X + w] |= (lt[Y:Y + h, X:X + w] == c).astype(np.uint8)
        else: sub = m[int(g['b'][1]):int(g['b'][3]) + 2, int(g['b'][0]):int(g['b'][2]) + 2]; sub |= ((lt == c)[int(g['b'][1]):int(g['b'][3]) + 2, int(g['b'][0]):int(g['b'][2]) + 2]).astype(np.uint8)
    m &= 1 - np.minimum(1, ocup)
    if m.sum() < 8: continue
    ys, xs = np.where(m > 0); X0, X1, Y0, Y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1; b = [max(0, X0 - 4), max(0, Y0 - 4), min(W, X1 + 4), min(H, Y1 + 4)]
    li = []; cy = [(caixaL(l)[1] + caixaL(l)[3]) / 2 for l in g['ps']]; D = {}
    for c in np.unique(lt[m > 0]): X, Y, w, h, ar = stt[c]; D.setdefault(int(np.argmin([abs(ct[c][1] - v) for v in cy])), []).append((max(X, X0), max(Y, Y0), min(X + w, X1), min(Y + h, Y1)))
    for n_ in range(len(cy)): v = D.get(n_); li.append([int(z) for z in (min(q_[0] for q_ in v), min(q_[1] for q_ in v), max(q_[2] for q_ in v) - min(q_[0] for q_ in v), max(q_[3] for q_ in v) - min(q_[1] for q_ in v))] if v else [int(g['b'][0]), int(caixaL(g['ps'][n_])[1]), int(g['b'][2] - g['b'][0]), int(g['h'])])
    zona = cv2.dilate(m, np.ones((5, 5))); i = len(partes) + 1; nome = f'{pre}_txt{i}.png'; sl = np.s_[b[1]:b[3], b[0]:b[2]]
    # tinta: transparencia pela diferenca com o fundo, sem levar o fundo junto
    if tem:
        W2 = np.zeros((H, W), np.uint8)
        alvo = np.empty((H, W, 3), np.float32); alvo[:] = c1[::-1]
        if c2 is not None:
            for p, d in zip(ws, far):
                if d: alvo[max(0, int(p['y'] - q)):int(p['y'] + p['h'] + q), max(0, int(p['x'] - g['h'] * .06)):int(p['x'] + p['w'] + g['h'] * .08)] = c2[::-1]
        v = alvo - liso; al = np.clip(((cor - liso) * v).sum(2) / np.maximum(1, (v * v).sum(2)), 0, 1) * zona * (A / 255.); al[al < .03] = 0; px = np.clip(liso + (cor - liso) / np.maximum(al, .15)[..., None], 0, 255)
    else: al = (A / 255.) * zona; px = cor
    ok, e = cv2.imencode('.png', np.dstack([px, al * 255]).round().astype(np.uint8)[sl]); e.tofile(os.path.join(saida, nome)); ocup |= m
    partes.append(dict(tipo='texto', src=nome, t='\n'.join(tx), x=b[0], y=b[1], w=b[2] - b[0], h=b[3] - b[1], li=li, cor=hexa(c1), **({'cor2': hexa(c2)} if c2 is not None else {}), al=g['al'], n=len(tx)))

# 5. fundo sem as partes
R = dict(w=W, h=H, fundo=None, L=partes)
if partes:
    el = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n)); tira = cv2.dilate(ocup, el(9)) > 0
    if tem:                                    # a sombra em volta sai junto; enfeite que passa perto fica
        perto = cv2.dilate(ocup, el(45)) > 0; duro = cv2.dilate((dif > 16).astype(np.uint8), el(3)) > 0; tira |= perto & ~duro & cheio; limpo = cheio & ~(tira | perto | duro)
        if limpo.sum() < 50: limpo = cheio & ~tira
        r = enche(cor, limpo); f = np.where(tira[..., None], r, cor); fa = np.where(tira, enche(np.dstack([A] * 3), limpo)[:, :, 0], A); o = np.dstack([f, fa]).round().clip(0, 255).astype(np.uint8)
        # sombra que cada parte fazia no fundo: volta desenhada, e assim acompanha a parte
        for q in partes:
            z = np.zeros((H, W), np.uint8); z[q['y']:q['y'] + q['h'], q['x']:q['x'] + q['w']] = 1; m = ocup & z; anel = (cv2.dilate(m, el(17)) > 0) & ~(cv2.dilate(ocup, el(5)) > 0) & tira
            if anel.sum() > 30: s = float(np.median(1 - (cor[anel].mean(1) + 1) / (r[anel].mean(1) + 1))); q.update({'sombra': round(min(.8, s * 1.6), 2)} if s > .06 else {})
    else: o = im.copy(); o[tira] = 0
    ok, b = cv2.imencode('.png', o); R['fundo'] = f'{pre}_fundo.png'; b.tofile(os.path.join(saida, R['fundo']))
print(json.dumps(R, ensure_ascii=False))
