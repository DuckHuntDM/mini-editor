"""Acha o rosto ao longo de um vídeo: rosto.py <video> <saida.json> [inicio_s quadros]
Saída: {passo, p: [[x, y] a cada `passo` quadros, em 1080 de largura x proporcional], c: [quadros onde a cena corta], t: [lado do rosto em cada ponto]}; p = null se não houver rosto."""
import sys, os, json, subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2
if not hasattr(cv2, 'CascadeClassifier'): raise SystemExit(f'A versão {cv2.__version__} do OpenCV não traz o detector de rosto que o editor usa. Feche o editor, rode no terminal:  "{sys.executable}" -m pip install "opencv-python>=4.6,<5"  e abra de novo.')
vid, sai = sys.argv[1:3]; ini, nq = (float(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (0, 0)
PASSO, FPS = 5, 30; cv2.setNumThreads(1)
i = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', vid], capture_output=True, text=True).stdout)['streams'][0]
W, H = i['width'], i['height']; k = 480 / max(W, H); w, h = round(W * k / 2) * 2, round(H * k / 2) * 2
def abre(hw):
    return subprocess.Popen(['ffmpeg', '-v', 'error', *(['-hwaccel', 'cuda'] if hw else []), *(['-ss', str(ini)] if nq else []), '-i', vid, *(['-t', str(nq / FPS)] if nq else []), '-an', '-vf', f"select='not(mod(n,{PASSO}))',scale={w}:{h}:flags=area,format=gray", '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
D = os.path.dirname(cv2.__file__) + '/data/'; minimo = int(min(w, h) * .13)
import threading; loc = threading.local()
def anda(ant, f, x, y, a, b):                      # quanto testa, olhos e nariz andaram desde a imagem anterior
    if ant is None: return (np.nan, np.nan)
    m = np.zeros_like(f); m[max(0, int(y + b * .15)):int(y + b * .62), max(0, int(x + a * .18)):int(x + a * .82)] = 255; p = cv2.goodFeaturesToTrack(f, 60, .01, 3, mask=m)
    if p is None or len(p) < 8: return (np.nan, np.nan)
    o = dict(winSize=(21, 21), maxLevel=3); q, s, _ = cv2.calcOpticalFlowPyrLK(f, ant, p, None, **o); v, s2, _ = cv2.calcOpticalFlowPyrLK(ant, f, q, None, **o); bom = (s[:, 0] == 1) & (s2[:, 0] == 1) & (np.hypot(*(v - p)[:, 0].T) < .7)
    return tuple(float(z) for z in np.median((p - q)[bom][:, 0], 0)) if bom.sum() >= 8 else (np.nan, np.nan)
def acha(f, ant):
    if not hasattr(loc, 'c'): loc.c = [cv2.CascadeClassifier(D + n) for n in ('haarcascade_frontalface_default.xml', 'haarcascade_profileface.xml')]
    r = [(*b, 1.0) for b in loc.c[0].detectMultiScale(f, 1.12, 5, minSize=(minimo, minimo))]
    if not r: r = [(*b, .6) for b in loc.c[1].detectMultiScale(f, 1.12, 5, minSize=(minimo, minimo))] + [(w - b[0] - b[2], *b[1:], .6) for b in loc.c[1].detectMultiScale(cv2.flip(f, 1), 1.12, 5, minSize=(minimo, minimo))]
    return [(x + a / 2, y + b / 2, a, *anda(ant, f, x, y, a, b)) for x, y, a, b, _ in r]
def tudo(hw):
    p = abre(hw); R, mini, pend, fa = [], [], [], None
    with ThreadPoolExecutor(6) as ex:
        while True:
            b = p.stdout.read(w * h)
            if len(b) < w * h: break
            f = np.frombuffer(b, np.uint8).reshape(h, w); mini.append(cv2.resize(f, (45, 80), interpolation=cv2.INTER_AREA).astype(np.float32)); pend.append(ex.submit(acha, f, fa)); fa = f
            if len(pend) > 200: R += [q.result() for q in pend[:100]]; pend = pend[100:]
        R += [q.result() for q in pend]
    p.wait(); return R, mini
R, mini = tudo(True)
if not R: R, mini = tudo(False)
if not R: raise SystemExit('Não consegui ler o vídeo.')
n = len(R); dif = np.array([0] + [float(np.abs(a - b).mean()) for a, b in zip(mini, mini[1:])])
# em cada instante fica o rosto mais perto do caminho; no começo e depois de um corte, o maior
med = np.array([np.median(dif[max(0, j - 15):j + 16]) for j in range(n)]); salto = dif > np.maximum(5, 3 * med)
P = np.full((n, 2), np.nan); V = np.full((n, 2), np.nan); TA = np.full(n, np.nan); ant, visto = None, -99
for j, c in enumerate(R):
    if not c: continue
    if ant is None or j - visto > 12: m = max(c, key=lambda q: q[2])
    else:
        m = min(c, key=lambda q: np.hypot(q[0] - ant[0], q[1] - ant[1]))
        if np.hypot(m[0] - ant[0], m[1] - ant[1]) > .16 * w * max(1, (j - visto) / 3): continue
    ant, visto = m, j; P[j] = m[:2]; V[j] = m[3:5]; TA[j] = m[2]
for j in range(n):                                 # tira o que ficou longe do caminho (mão ou estampa confundida com rosto)
    v = P[max(0, j - 15):j + 16]; m = np.nanmedian(v, 0) if (~np.isnan(v[:, 0])).any() else None
    if m is not None and np.hypot(*(P[j] - m)) > .3 * w: P[j] = np.nan
ok = ~np.isnan(P[:, 0]); f = 1080 / w if w < h else 1920 / w
if ok.sum() < max(3, n * .05): json.dump({'passo': PASSO, 'p': None, 'c': [], 'achou': round(float(ok.mean()), 3)}, open(sai, 'w')); print('sem rosto'); sys.exit()
# corte de cena: a imagem muda de repente e o rosto muda bastante de lugar (mão passando na frente não conta)
def mudou(j):
    a, b = P[max(0, j - 3):j], P[j:j + 3]; a, b = a[~np.isnan(a[:, 0])], b[~np.isnan(b[:, 0])]
    return len(a) and len(b) and np.hypot(*(np.median(a, 0) - np.median(b, 0))) > .06 * w
cortes = []
for j in range(1, n):
    if salto[j] and mudou(j) and (not cortes or j - cortes[-1] > 3): cortes.append(j)
for a, b in zip([0] + cortes, cortes + [n]):       # preenche as falhas e tira tremidas de um quadro, sem passar por cima do corte
    v = ok[a:b]; t = np.arange(a, b)
    if v.any():
        for e in (0, 1): P[a:b, e] = np.interp(t, t[v], P[a:b, e][v])
        q = np.pad(P[a:b], ((2, 2), (0, 0)), 'edge'); P[a:b] = np.median([q[s:s + b - a] for s in range(5)], 0)
        # a caixa do rosto muda de tamanho sozinha (mão no queixo): o movimento vem das imagens e a caixa só corrige devagar
        d = np.diff(P[a:b], axis=0, prepend=P[a:a + 1]); u = V[a:b].copy(); u[~v] = np.nan; u[0] = 0; F = np.cumsum(np.where(np.isnan(u), d, u), 0); C = P[a:b] - F
        def janela(X, r, fn): Q = np.pad(X, ((r, r), (0, 0)), 'edge'); return fn(np.lib.stride_tricks.sliding_window_view(Q, 2 * r + 1, 0), -1)
        P[a:b] = F + janela(janela(C, 12, np.median), 8, np.mean)
g = ~np.isnan(P[:, 0]); t = np.arange(n)
def tamanho():                                     # lado do rosto em cada ponto: mediana de ~5 s, porque a caixa varia sozinha
    TA[~ok] = np.nan; r = [np.nanmedian(TA[max(0, j - 15):j + 16]) if (~np.isnan(TA[max(0, j - 15):j + 16])).any() else np.nan for j in range(n)]; r = np.array(r); v = ~np.isnan(r); return (np.interp(t, t[v], r[v]) * f).round(1).tolist()
for e in (0, 1): P[:, e] = np.interp(t, t[g], P[g, e])
json.dump({'passo': PASSO, 'p': (P * f).round(1).tolist(), 'c': [j * PASSO for j in cortes], 'achou': round(float(ok.mean()), 3), 't': tamanho()}, open(sai, 'w')); print(n, 'pontos', f'{ok.mean():.0%}', len(cortes), 'cortes')
