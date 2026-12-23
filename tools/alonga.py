# Alonga uma música repetindo um trecho, com a emenda na batida. Não muda velocidade nem tom.
# uso: python alonga.py <musica> <saida.wav> <segundos> [emenda só depois deste segundo]      imprime um JSON {dur, de, para, vezes, nota}
import sys, json, subprocess, numpy as np
def le(arq, sr, ch): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', arq, '-vn', '-ac', str(ch), '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, ch)
SR, H, N = 22050, 512, 2048
def traços(x):
    n = 1 + max(0, len(x) - N) // H; w = np.hanning(N).astype(np.float32); f = np.fft.rfftfreq(N, 1 / SR); S = np.empty((n, N // 2 + 1), np.float32)
    for a in range(0, n, 2000):
        b = min(n, a + 2000); S[a:b] = np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, N)[a * H:(b - 1) * H + 1:H] * w, axis=1))
    mel = lambda q: 2595 * np.log10(1 + q / 700); p = np.linspace(mel(40), mel(10000), 42); m = mel(f); B = np.clip(np.minimum((m[None] - p[:-2, None]) / (p[1:-1] - p[:-2])[:, None], (p[2:, None] - m[None]) / (p[2:] - p[1:-1])[:, None]), 0, None)
    M = np.log1p(20 * (S @ B.T.astype(np.float32))); C = np.zeros((n, 12), np.float32); k = np.where((f > 60) & (f < 4000))[0]; np.add.at(C.T, np.round(12 * np.log2(f[k] / 440)).astype(int) % 12, S[:, k].T); return M, C / (np.linalg.norm(C, axis=1, keepdims=True) + 1e-6)
def batidas(M):
    o = np.clip(np.diff(M, axis=0, prepend=M[:1]), 0, None).sum(1); o = np.convolve(o, np.hanning(5) / 2, 'same'); o = o - np.convolve(o, np.ones(86) / 86, 'same'); o = np.clip(o, 0, None) / (o.std() + 1e-6)
    r = SR / H; ac = np.fft.irfft(np.abs(np.fft.rfft(o, 2 * len(o))) ** 2)[:int(r * 2)]; lag = np.arange(1, len(ac)); peso = np.exp(-.5 * (np.log2(60 * r / lag / 110) / .9) ** 2); T = 1 + int(np.argmax((ac[1:] * peso)[int(r * .28) - 1:int(r * 1.3)])) + int(r * .28) - 1
    s = o.copy(); de = np.full(len(o), -1)
    for i in range(T, len(o)):
        a = np.arange(max(0, i - 2 * T), i - T // 2); q = s[a] - 100 * np.log((i - a) / T) ** 2; j = int(np.argmax(q))
        if q[j] > 0: s[i] = o[i] + q[j]; de[i] = a[j]
    i = len(o) - T + int(np.argmax(s[-T:])); L = []
    while i >= 0: L.append(i); i = de[i]
    return np.array(L[::-1]), T
def emendas(M, C, b, dur):
    """todas as voltas possíveis (de b[j] para b[i]), com a nota de semelhança em volta da emenda"""
    n = len(b) - 1; A = np.stack([np.concatenate([M[b[i]:b[i + 1]].mean(0), M[b[i]:b[i] + max(1, (b[i + 1] - b[i]) // 3)].mean(0)]) for i in range(n)]); A = (A - A.mean(0)) / (A.std(0) + 1e-6); A /= np.linalg.norm(A, axis=1, keepdims=True) + 1e-6
    K = np.stack([C[b[i]:b[i + 1]].mean(0) for i in range(n)]); K -= K.mean(0); K /= np.linalg.norm(K, axis=1, keepdims=True) + 1e-6; S = .55 * A @ A.T + .45 * K @ K.T; E = M.mean(1); en = np.array([E[b[i]:b[i + 1]].mean() for i in range(n)]); en /= en.max() + 1e-6; R = []
    for i in range(4, n - 5):
        for j in range(i + 8, n - 4, 4):
            d = [S[i + k, j + k] for k in range(-4, 4)]; t = (b[j] - b[i]) * H / SR
            if t < 4 or b[j] * H / SR > dur - 1: continue
            R.append((float(np.mean(d)) * .7 + float(np.min(d)) * .3 - .6 * abs(en[i] - en[j - 1]) - (.05 if (j - i) % 16 else 0), i, j, t))
    return sorted(R, reverse=True)
def faz(arq, alvo, de=0):
    x = le(arq, 48000, 2); m = le(arq, SR, 1)[:, 0]; dur = len(x) / 48000
    if alvo <= dur: return x, dict(dur=dur, vezes=0, nota=1)
    if dur < 12: raise SystemExit('Música curta demais para alongar.')
    M, C = traços(m); b, T = batidas(M); b = b[b > 0]
    if len(b) < 24: raise SystemExit('Não achei a batida desta música.')
    R = [r for r in emendas(M, C, b, dur) if not de or b[r[2]] * H / SR > de + .5]   # antes disso o bloco não toca
    if not R: raise SystemExit('Não achei um trecho que se repita bem.')
    topo = R[0][0]; falta = alvo - dur; best = max(R[:400], key=lambda r: r[0] - .05 * (np.ceil(falta / r[3]) - 1) - .0015 * (np.ceil(falta / r[3]) * r[3] - falta)); _, i, j, t = best; v = int(np.ceil(falta / t))
    P = lambda k: int(b[k] * H * 48000 / SR + N / 2 * 48000 / SR - 1200); q, p = P(j), P(i); w = 2400; g = x[q - w:q + w].mean(1); lo = p - w - 1900; s = x[max(0, lo):p + w + 1900].mean(1); n = len(s) - len(g) + 1
    ac = np.fft.irfft(np.fft.rfft(s, 1 << 15) * np.conj(np.fft.rfft(g, 1 << 15)))[:n]; e = np.sqrt(np.convolve(s ** 2, np.ones(len(g)), 'valid')) * np.linalg.norm(g) + 1e-6; c = ac / e; p = max(0, lo) + int(np.argmax(c)) + w; F = 960   # acerta a emenda na amostra e cruza 40 ms
    r = float(c.max()); u = np.linspace(0, 1, 2 * F, dtype=np.float32)[:, None]; k = max(0., min(1., r)); a1, a2 = 1 - u, u; ga = np.sqrt(a1 ** 2 + a2 ** 2 + 2 * k * a1 * a2); a1, a2 = a1 / ga, a2 / ga
    cruza = x[q - F:q + F] * a1 + x[p - F:p + F] * a2; L = [x[:q - F]]
    for z in range(v): L += [cruza, x[p + F:q - F] if z < v - 1 else x[p + F:]]
    y = np.concatenate(L); return y, dict(dur=len(y) / 48000, de=float(q / 48000), para=float(p / 48000), vezes=v, nota=round(float(best[0]), 3), topo=round(float(topo), 3), batida=round(float(60 * SR / H / T), 1), onda=round(r, 2))
if __name__ == '__main__':
    y, r = faz(sys.argv[1], float(sys.argv[3]), float(sys.argv[4]) if len(sys.argv) > 4 else 0); subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', '-', '-c:a', 'pcm_s16le', sys.argv[2]], input=np.clip(y, -1, 1).astype(np.float32).tobytes(), check=True); print(json.dumps(r))
