"""Acha os rostos de um clipe e devolve máscaras de blur editáveis: borrar.py <clipe> <saida.json> <inicio_s> <duracao_s>
Saída: [{a, b, k: [[t, cx, cy, larg, alt], ...]}] com tempo em segundos do arquivo e medidas de 0 a 1 do quadro. Só enquanto o rosto aparece."""
import sys, os, json, subprocess
import numpy as np, cv2
src, sai, ini, dur = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
FPS, PAD, FORTE, FOLGA = 30, 1.5, .68, 6
AQUI = os.path.dirname(os.path.abspath(__file__)); w, h = map(int, subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation', '-of', 'json', src], capture_output=True, text=True).stdout and (lambda s: (lambda r: (s['height'], s['width']) if abs(r) in (90, 270) else (s['width'], s['height']))(int(next((x['rotation'] for x in s.get('side_data_list', []) if 'rotation' in x), 0))))(json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation', '-of', 'json', src], capture_output=True, text=True).stdout)['streams'][0]))
e = min(1, 960 / max(w, h)); W, H = round(w * e / 2) * 2, round(h * e / 2) * 2
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-ss', str(ini), '-t', str(dur), '-i', src, '-an', '-vf', f'fps={FPS},scale={W}:{H}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
# duas escalas: a menor acha rosto grande, a maior acha rosto pequeno
det = []
for lado in (384, 896):
    s = lado / max(W, H); a, b = int(W * s), int(H * s); det.append((s, a, b, cv2.FaceDetectorYN.create(AQUI + '/assets/yunet.onnx', '', (a, b), .35, .3, 60)))
CAND, G, corte, mini = [], [], [], None
while True:
    b = p.stdout.read(W * H * 3)
    if len(b) < W * H * 3: break
    f = np.frombuffer(b, np.uint8).reshape(H, W, 3); D = []
    for s, a, c, d in det:
        r = d.detect(cv2.resize(f, (a, c), interpolation=cv2.INTER_AREA))[1]
        for q in (r if r is not None else []): x, y, l, t = q[:4] / s; D.append((x + l / 2, y + t / 2, l, t, float(q[-1])))
    CAND.append(sorted(D, key=lambda d: -d[4])); g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY); G.append(cv2.resize(g, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA))
    m = cv2.resize(f, (24, 24), interpolation=cv2.INTER_AREA).astype(np.float32); corte.append(mini is not None and np.abs(m - mini).mean() > 28); mini = m
n = len(G)
if not n: sys.exit('Não consegui ler este clipe.')
cena = np.cumsum(corte); tr = []                      # trilhas: {quadro: (cx, cy, larg, alt)}. Só detecção forte abre trilha; a fraca apenas continua
def passa(ordem):
    for k in ordem:
        D = []
        for d in CAND[k]:
            if all(np.hypot(d[0] - o[0], d[1] - o[1]) > .45 * max(d[2], o[2]) for o in D): D.append(d)
        for d in D:
            best = None
            for t in tr:
                if k in t:
                    if np.hypot(t[k][0] - d[0], t[k][1] - d[1]) < .5 * max(t[k][2], d[2]): best = (0, None); break
                    continue
                us = [u for u in t if abs(u - k) <= 24 and cena[u] == cena[k]]
                if not us: continue
                u = min(us, key=lambda u: abs(u - k)); c = t[u]; dist = np.hypot(c[0] - d[0], c[1] - d[1])
                if dist < (.7 + .06 * abs(u - k)) * max(c[2], d[2]) and .55 < d[2] / c[2] < 1.8 and (best is None or dist < best[0]): best = (dist, t)
            if best:
                if best[1] is not None: best[1][k] = d[:4]
            elif d[4] >= FORTE: tr.append({k: d[:4]})
passa(range(n)); passa(range(n - 1, -1, -1))          # a volta pega o começo da cena, antes da primeira detecção forte
def estende(t, k, passo, maximo):
    """o detector perde o rosto quando ele vira: segue os pontos da cabeça por mais um pouco, sem passar de um corte"""
    x, y, l, a = t[k]
    for _ in range(maximo):
        q = k + passo
        if not 0 <= q < n or cena[q] != cena[k] or q in t: return
        m = np.zeros_like(G[k]); cv2.ellipse(m, (int(x / 2), int(y / 2)), (max(3, int(l / 4)), max(3, int(a / 4))), 0, 0, 360, 255, -1); P = cv2.goodFeaturesToTrack(G[k], 40, .01, 3, mask=m)
        if P is not None and len(P) >= 5:
            N, s, _ = cv2.calcOpticalFlowPyrLK(G[k], G[q], P, None, winSize=(21, 21), maxLevel=3); s = s[:, 0] == 1
            if s.sum() >= 5: d = np.median((N - P)[s][:, 0], 0) * 2; x, y = x + float(d[0]), y + float(d[1])
        if not (-l / 2 < x < W + l / 2 and -a / 2 < y < H + a / 2): return
        t[q] = (x, y, l, a); k = q
def simplifica(K, tol):                               # tira as chaves que a reta entre as vizinhas já explica
    if len(K) < 3: return K
    A, B = K[0], K[-1]; u = (K[1:-1, :1] - A[0]) / (B[0] - A[0]); d = np.abs(K[1:-1, 1:] - (A[1:] + (B[1:] - A[1:]) * u)).max(1); i = int(d.argmax())
    return np.array([A, B]) if d[i] <= tol else np.vstack([simplifica(K[:i + 2], tol)[:-1], simplifica(K[i + 1:], tol)])
R = []
for t in tr:
    if len(t) < 3 and n > 10: continue
    ks = sorted(t); estende(t, ks[-1], 1, 12); estende(t, ks[0], -1, 12); ks = sorted(t); q = np.arange(ks[0], ks[-1] + 1)
    K = np.column_stack([ini + q / FPS] + [np.interp(q, ks, [t[k][c] for k in ks]) / v * z for c, v, z in ((0, W, 1), (1, H, 1), (2, W, PAD), (3, H, PAD))])
    for c in (3, 4): K[:, c] = np.maximum(K[:, c], np.convolve(np.pad(K[:, c], 3, 'edge'), np.ones(7) / 7, 'valid'))
    lim_a = next((k for k in range(ks[0], -1, -1) if cena[k] != cena[ks[0]]), -1) + 1; lim_b = next((k for k in range(ks[-1], n) if cena[k] != cena[ks[-1]]), n)
    a, b = max(lim_a, ks[0] - FOLGA), min(lim_b, ks[-1] + 1 + FOLGA)
    R.append(dict(a=round(ini + a / FPS, 3), b=round(ini + b / FPS, 3), k=[[round(float(v), 4) for v in x] for x in simplifica(K, .012)]))
R.sort(key=lambda r: r['a']); json.dump(R, open(sai, 'w'))
