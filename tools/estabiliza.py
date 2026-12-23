"""Mede o movimento da câmera quadro a quadro: estabiliza.py <video> <saida.json> [inicio_s quadros]
Saída: {m: [[x, y, giro, escala]] = quanto a imagem andou desde o quadro anterior (x e y em 1080 de largura, giro em radianos, escala em log), c: [quadros onde a cena corta]}.
O fundo manda: a pessoa que se mexe na frente só conta quando não há detalhe suficiente em volta dela."""
import sys, json, subprocess, threading
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2
vid, sai = sys.argv[1:3]; ini, nq = (float(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (0, 0)
FPS = 30; cv2.setNumThreads(1)
i = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', vid], capture_output=True, text=True).stdout)['streams'][0]
W, H = i['width'], i['height']; k = 960 / max(W, H); w, h = round(W * k / 2) * 2, round(H * k / 2) * 2; U = (1080 if W < H else 1920) / w
def abre(hw):
    return subprocess.Popen(['ffmpeg', '-v', 'error', *(['-hwaccel', 'cuda'] if hw else []), *(['-ss', str(ini)] if nq else []), '-i', vid, *(['-frames:v', str(nq)] if nq else []), '-an', '-vf', f'scale={w}:{h}:flags=area,format=gray', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
# em volta da pessoa: topo e laterais
FUNDO = np.full((h, w), 255, np.uint8); FUNDO[int(h * .13):, int(w * .2):int(w * .8)] = 0; TUDO = np.full((h, w), 255, np.uint8)
LK = dict(winSize=(21, 21), maxLevel=4, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, .005))
def ajusta(a, b, mask, minimo):
    p = cv2.goodFeaturesToTrack(a, 180, .008, 12, mask=mask)
    if p is None or len(p) < minimo: return None
    q, s, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, **LK); v, s2, _ = cv2.calcOpticalFlowPyrLK(b, a, q, None, **LK)
    bom = (s[:, 0] == 1) & (s2[:, 0] == 1) & (np.hypot(*(v - p)[:, 0].T) < .5)
    if bom.sum() < minimo: return None
    c = np.array([w / 2, h / 2], np.float32); M, inl = cv2.estimateAffinePartial2D(p[bom, 0] - c, q[bom, 0] - c, method=cv2.RANSAC, ransacReprojThreshold=.8, maxIters=800, confidence=.995, refineIters=15)
    if M is None or inl.sum() < minimo or inl.mean() < .45: return None
    e = float(np.hypot(M[0, 0], M[1, 0])); g = float(np.arctan2(M[1, 0], M[0, 0]))
    return None if abs(np.log(e)) > .06 or abs(g) > .1 or np.hypot(M[0, 2], M[1, 2]) > .12 * w else (float(M[0, 2]) * U, float(M[1, 2]) * U, g, float(np.log(e)))
# parede lisa: sem pontos para seguir, alinha as linhas e sombras do próprio fundo (metade do tamanho, só acima dos ombros)
LISO = np.zeros((h // 2, w // 2), np.uint8); LISO[4:int(h * .26), 4:-4] = 255; LISO[int(h * .09):, int(w * .14):int(w * .36)] = 0; LISO[:int(h * .2)] = np.where(LISO[:int(h * .2)] > 0, 255, 0)
def alinha(a, b, ini):
    a, b = (cv2.resize(x, (w // 2, h // 2), interpolation=cv2.INTER_AREA) for x in (a, b)); melhor = None
    e = ini[3] if ini else 0.0
    if e: a = cv2.warpAffine(a, np.array([[np.exp(e), 0, w / 4 * (1 - np.exp(e))], [0, np.exp(e), h / 4 * (1 - np.exp(e))]], np.float32), (w // 2, h // 2), borderMode=cv2.BORDER_REPLICATE)
    for g in ([ini, None] if ini else [None]):
        M = np.eye(2, 3, dtype=np.float32); cx, cy = w / 4, h / 4
        if g: x, y, r, _ = g; x, y = x / U / 2, y / U / 2; c, k = np.cos(r), np.sin(r); M[:] = [[c, -k, cx + x - c * cx + k * cy], [k, c, cy + y - k * cx - c * cy]]
        try: cc, M = cv2.findTransformECC(a, b, M, cv2.MOTION_EUCLIDEAN, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 60, 1e-5), LISO, 9)
        except cv2.error: continue
        if melhor is None or cc > melhor[0]: melhor = cc, M
    if melhor is None or melhor[0] < .9: return None
    M = melhor[1]; x = M[0, 0] * cx + M[0, 1] * cy + M[0, 2] - cx; y = M[1, 0] * cx + M[1, 1] * cy + M[1, 2] - cy; g = float(np.arctan2(M[1, 0], M[0, 0]))
    return None if abs(g) > .1 or np.hypot(x, y) > .06 * w else (float(x) * 2 * U, float(y) * 2 * U, g, e)
def mede(a, b):
    r = ajusta(a, b, FUNDO, 14)
    if r: return r
    t = ajusta(a, b, TUDO, 20); return alinha(a, b, t) or t
def le(hw):
    p = abre(hw); R, mini, ant, vagas = [], [], None, threading.Semaphore(48)
    with ThreadPoolExecutor(6) as ex:
        while True:
            b = p.stdout.read(w * h)
            if len(b) < w * h: break
            f = np.frombuffer(b, np.uint8).reshape(h, w); mini.append(cv2.resize(f, (45, 80), interpolation=cv2.INTER_AREA).astype(np.float32))
            if ant is not None: vagas.acquire(); j = ex.submit(mede, ant, f); j.add_done_callback(lambda _: vagas.release()); R.append(j)
            ant = f
    p.wait(); return [(0, 0, 0, 0)] + [j.result() for j in R] if mini else [], mini
R, mini = le(True)
if not R: R, mini = le(False)
if not R: raise SystemExit('Não consegui ler o vídeo.')
n = len(R); dif = np.array([0] + [float(np.abs(a - b).mean()) for a, b in zip(mini, mini[1:])]); med = np.array([np.median(dif[max(0, j - 15):j + 16]) for j in range(n)])
cortes = [j for j in range(1, n) if dif[j] > max(5, 4 * med[j]) and (R[j] is None or dif[j] > 14)]
falhas = [j for j in range(n) if R[j] is None]; M = np.array([r or (np.nan,) * 4 for r in R]); M[cortes] = 0
for e in range(4):                                 # onde não deu para medir, continua o movimento dos vizinhos
    g = ~np.isnan(M[:, e]); M[:, e] = np.interp(np.arange(n), np.flatnonzero(g), M[g, e]) if g.any() else 0
json.dump({'m': [[round(float(x), 2), round(float(y), 2), round(float(a), 6), round(float(s), 6)] for x, y, a, s in M], 'c': cortes, 'mediu': round(1 - len(set(falhas) - set(cortes)) / n, 3)}, open(sai, 'w'), separators=(',', ':')); print(n, 'quadros', len(cortes), 'cortes', len(falhas), 'falhas')
