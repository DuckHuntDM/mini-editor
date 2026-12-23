"""Tira ruído de fundo e reverberação de um áudio, sem internet (numpy + ffmpeg).
uso: python tratar_audio.py entrada saida.wav ruido(0-1) reverb(0-1)
O tempo não muda: a saída tem as mesmas amostras da entrada."""
import subprocess, sys
import numpy as np
from concurrent.futures import ThreadPoolExecutor

R, N, H = 48000, 2048, 512
JAN = np.sqrt(np.hanning(N + 1)[:-1]).astype(np.float32)
VIES = 1.9                       # o mínimo da energia suavizada fica abaixo da média do ruído; medido com ruído branco
_g = np.logspace(-6, 2, 4000)    # integral exponencial E1, tabelada
_f = np.exp(-_g) / _g; _c = np.concatenate([[0], np.cumsum((_f[1:] + _f[:-1]) / 2 * np.diff(_g))]); E1 = _c[-1] - _c


def stft(x):
    n = 1 + (len(x) - N) // H
    return np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, N)[::H][:n] * JAN, axis=1).astype(np.complex64)


def istft(X, tam):
    q = np.fft.irfft(X, N, axis=1).astype(np.float32) * JAN; y = np.zeros(tam, np.float32)
    for k in range(4):           # quadros de 4 em 4 não se sobrepõem
        b = q[k::4]; y[k * H:k * H + b.size] += b.reshape(-1)
    return y / 2


def minimo(P, r):                # menor valor entre r quadros antes e r depois
    n, w = len(P), 2 * r + 1; t = -(-(n + 2 * r) // w) * w
    Q = np.full((t, P.shape[1]), np.inf, np.float32); Q[r:r + n] = P; B = Q.reshape(-1, w, P.shape[1])
    ida = np.minimum.accumulate(B, 1).reshape(t, -1); volta = np.minimum.accumulate(B[:, ::-1], 1)[:, ::-1].reshape(t, -1)
    return np.minimum(volta[:n], ida[2 * r:2 * r + n]) if t >= n + 2 * r else None


def trata(x, ruido, reverb):     # x: [amostras, canais]
    tam = len(x); z = np.pad(x, ((N, 2 * N), (0, 0))); X = [stft(z[:, c]) for c in range(z.shape[1])]
    P = sum(np.abs(q) ** 2 for q in X) / len(X); n, F = P.shape; S = np.empty_like(P); s = P[0].copy()
    for i in range(n): s = .85 * s + .15 * P[i]; S[i] = s
    A = S.copy(); A[:, 1:-1] = (S[:, :-2] + S[:, 1:-1] + S[:, 2:]) / 3
    A[P.mean(1) < 1e-7] = np.inf                       # silêncio digital não conta como ruído
    Ln = minimo(A, 280); Ln = np.where(np.isfinite(Ln), Ln, 0) * VIES if ruido else np.zeros_like(P)
    Lr = np.zeros_like(P)
    if reverb:                                         # cauda tardia: energia de 50 ms atrás, já decaída
        d, t60 = 5, .25 + .3 * reverb; Lr[d:] = .7 * S[:-d] * np.exp(-6 * np.log(10) * d * H / R / t60)
        if ruido: Lr = np.maximum(Lr - Ln * .2, 0)
    gn, gr = 10 ** (-30 * ruido / 20), 10 ** (-18 * reverb / 20); L = Ln * (1 + 1.2 * max(0, ruido - .5)) + Lr + 1e-12
    piso = np.sqrt((gn ** 2 * Ln + gr ** 2 * Lr + 1e-12) / (Ln + Lr + 1e-12)); G = np.empty_like(P); ant = np.zeros(F, np.float32)
    for i in range(n):                                 # ganho log-MMSE com relação sinal/ruído suavizada
        pos = np.minimum(P[i] / L[i], 1e3); pri = np.maximum(.9 * ant + .1 * np.maximum(pos - 1, 0), 10 ** -(1.2 + .8 * ruido))
        v = pri / (1 + pri); g = np.minimum(v * np.exp(.5 * np.interp(v * pos, _g, E1)), 1); ant = g * g * pos; G[i] = np.maximum(g, piso[i])
    return np.stack([istft(q * G, len(z))[N:N + tam] for q in X], 1)


def le(p):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-vn', '-af', 'aresample=48000:async=1:first_pts=0', '-ac', '2', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).reshape(-1, 2)


def tudo(x, ruido, reverb):
    B, M = 60 * R, 4 * R; y = np.zeros_like(x)         # blocos de 1 minuto, com 4 s de contexto e emenda suave
    ini = list(range(0, max(1, len(x)), B)); C = R // 2
    def bloco(a): i = max(0, a - M); return a, i, trata(x[i:a + B + M], ruido, reverb)
    with ThreadPoolExecutor(3) as ex:
        for a, i, q in ex.map(bloco, ini):
            f = min(a + B + C, len(x)); t = q[a - i:f - i]
            if a: k = min(C, len(t)); r = np.linspace(0, 1, k, dtype=np.float32)[:, None]; y[a:a + k] = y[a:a + k] * (1 - r) + t[:k] * r; y[a + k:f] = t[k:]
            else: y[a:f] = t
    return y


if __name__ == '__main__':
    ent, sai, a, b = sys.argv[1], sys.argv[2], *[min(1., max(0., float(v))) for v in sys.argv[3:5]]
    y = tudo(le(ent), a, b)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(R), '-ac', '2', '-i', '-', '-c:a', 'pcm_s24le', sai], input=np.clip(y, -1, 1).tobytes(), check=True)
