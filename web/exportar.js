// Exporta quadro a quadro com WebCodecs (placa de vídeo) e manda para o servidor juntar o áudio.
import { Input, UrlSource, ALL_FORMATS, VideoSampleSink, Output, Mp4OutputFormat, StreamTarget, CanvasSource } from '/lib/mediabunny.mjs';
import { Cena } from './cena.js'; import { naFonte, vazioEm } from './partes.js'; import { FORMATOS, limpa } from './formatos.js';

class Leitor {                                 // lê um vídeo em ordem e devolve o quadro válido no instante pedido
  constructor(url) { this.url = url; }
  async abre() { this.inp = new Input({ source: new UrlSource(this.url), formats: ALL_FORMATS }); const v = await this.inp.getPrimaryVideoTrack(); if (!v) throw new Error('Sem vídeo: ' + this.url); if (!await v.canDecode()) throw new Error('O navegador não decodifica este vídeo: ' + this.url); this.sink = new VideoSampleSink(v); }
  async em(t) {
    if (!this.sink) await this.abre(); t += 1e-3; if (!this.it || t < this.ult - .02) { await this.solta(); this.it = this.sink.samples(t); this.prox = (await this.it.next()).value; } this.ult = t;
    let trocou = false; while (this.prox && (this.prox.timestamp <= t || !this.cur)) { this.cur?.close(); this.cur = this.prox; this.prox = (await this.it.next()).value; trocou = true; }
    if (trocou) { this.vf?.close(); this.vf = this.cur.toVideoFrame(); } return this.vf || null;
  }
  async solta() { await this.it?.return?.(); this.it = null; this.cur?.close(); this.prox?.close(); this.vf?.close(); this.cur = this.prox = this.vf = null; }
  async fecha() { await this.solta(); this.inp?.dispose?.(); this.sink = null; }
}
export const tempoClipe = (i, t, dur) => { let x = (i.in || 0) + (t - i.s) * (i.vel || 1); return dur ? ((x % dur) + dur) % dur : x; };

export async function exportar({ dir, P, trk, base, midia, api, progresso, sinal, de = 0, ate, op, ficha }) {
  op = limpa(op || { fmt: 'alta', mbps: (P.bitrate || 16e6) / 1e6 }); const F = FORMATOS[op.fmt], fps = P.fps, N = Math.round((ate ?? base.dur) * fps), I0 = Math.round(de * fps), cv = new OffscreenCanvas(P.w, P.h), ctx = cv.getContext('2d', { alpha: false }), cena = Object.assign(new Cena(P), { durDe: i => i.tipo === 'video' ? midia(i)?.dur : 0 }), bl = new Leitor(base.url), L = new Map();
  const { id } = await api('POST', '/api/exp/inicio', { dir, dur: (N - I0) / fps, de, parcial: de > 0 || ate != null, P, op, ficha }); let out;
  if (F.som) try { progresso?.(.5, null); return await api('POST', '/api/exp/fim?id=' + id); } catch (e) { await api('POST', '/api/exp/cancela?id=' + id).catch(() => { }); throw e; } finally { await bl.fecha(); }
  try {
    const alvo = new StreamTarget(new WritableStream({ async write(c) { const r = await fetch(`/api/exp/parte?id=${id}&pos=${c.position}`, { method: 'POST', headers: { 'x-editor': '1' }, body: c.data }); if (!r.ok) throw new Error('Falha ao gravar no disco'); } }), { chunked: true, chunkSize: 8 << 20 });
    const kr = op.alt && Math.min(P.w, P.h) > op.alt ? op.alt / Math.min(P.w, P.h) : 1, par = v => Math.round(v * kr / 2) * 2, cv2 = kr < 1 ? new OffscreenCanvas(par(P.w), par(P.h)) : cv, c2 = kr < 1 ? cv2.getContext('2d', { alpha: false }) : null; if (c2) c2.imageSmoothingQuality = 'high';
    out = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: alvo });
    const fonte = new CanvasSource(cv2, { codec: 'avc', bitrate: F.conv ? 80e6 : op.mbps * 1e6, keyFrameInterval: 1, latencyMode: 'quality' }); out.addVideoTrack(fonte, { frameRate: fps }); await out.start();
    const t0 = performance.now(), R = F.conv ? .35 : 1;      // R: parte do progresso que é desenhar; o resto é compactar
    for (let n = I0; n < N; n++) {
      if (sinal?.aborted) throw new DOMException('Cancelado', 'AbortError'); const t = n / fps, q = new Map([['base', vazioEm(P, t) ? null : await bl.em(naFonte(P, t))]]);
      for (const i of P.itens) {
        if (i.oculto || i.tipo === 'grafico') continue; const on = t >= i.s - 1e-4 && t < i.e - 1e-4;
        if (!on) { if (L.has(i.id) && t > i.e) { await L.get(i.id).fecha(); L.delete(i.id); } continue; }
        const m = midia(i); if (!m) throw new Error('Mídia não carregada: ' + i.src);
        if (i.tipo === 'imagem') q.set(i.id, m.img); else { let l = L.get(i.id); if (!l) L.set(i.id, l = new Leitor(m.url)); q.set(i.id, await l.em(tempoClipe(i, t, m.dur))); }
      }
      cena.desenha(ctx, P, trk, t, i => q.get(i === 'base' ? 'base' : i.id)); c2?.drawImage(cv, 0, 0, cv2.width, cv2.height); await fonte.add((n - I0) / fps, 1 / fps);
      if (n % 10 === 0) { const f = (n - I0) / (N - I0), s = (performance.now() - t0) / 1000; progresso?.(f * R, f > .02 ? (s / f - s) + (R < 1 ? s / f * (1 - R) / R : 0) : null); }
    }
    await out.finalize(); progresso?.(F.conv ? R : 1, F.conv ? null : 0); if (!F.conv) return await api('POST', '/api/exp/fim?id=' + id);
    const t1 = performance.now(), v = setInterval(async () => { const { f } = await api('GET', '/api/exp/estado?id=' + id).catch(() => ({})); if (f > 0 && f < 1) progresso?.(R + (1 - R) * f, f > .03 ? (performance.now() - t1) / 1000 * (1 / f - 1) : null); }, 500), larga = () => api('POST', '/api/exp/cancela?id=' + id).catch(() => { });
    sinal?.addEventListener('abort', larga); try { return await api('POST', '/api/exp/fim?id=' + id); } catch (e) { throw sinal?.aborted ? new DOMException('Cancelado', 'AbortError') : e; } finally { clearInterval(v); sinal?.removeEventListener('abort', larga); }
  } catch (e) { await out?.cancel?.().catch(() => { }); await api('POST', '/api/exp/cancela?id=' + id).catch(() => { }); throw e; }
  finally { await bl.fecha(); for (const l of L.values()) await l.fecha(); }
}
