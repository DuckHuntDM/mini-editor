// Exporta quadro a quadro com WebCodecs (placa de vídeo) e manda para o servidor juntar o áudio.
import { Input, UrlSource, ALL_FORMATS, VideoSampleSink, Output, Mp4OutputFormat, StreamTarget, CanvasSource } from '/lib/mediabunny.mjs';
import { Cena } from './cena.js'; import { naFonte, vazioEm } from './partes.js';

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

export async function exportar({ dir, P, trk, base, midia, api, progresso, sinal, de = 0, ate }) {
  const fps = P.fps, N = Math.round((ate ?? base.dur) * fps), I0 = Math.round(de * fps), cv = new OffscreenCanvas(P.w, P.h), ctx = cv.getContext('2d', { alpha: false }), cena = new Cena(P), bl = new Leitor(base.url), L = new Map();
  const { id } = await api('POST', '/api/exp/inicio', { dir, dur: (N - I0) / fps, de, parcial: de > 0 || ate != null }); let out;
  try {
    const alvo = new StreamTarget(new WritableStream({ async write(c) { const r = await fetch(`/api/exp/parte?id=${id}&pos=${c.position}`, { method: 'POST', headers: { 'x-editor': '1' }, body: c.data }); if (!r.ok) throw new Error('Falha ao gravar no disco'); } }), { chunked: true, chunkSize: 8 << 20 });
    out = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: alvo });
    const fonte = new CanvasSource(cv, { codec: 'avc', bitrate: P.bitrate || 16e6, keyFrameInterval: 1, latencyMode: 'quality' }); out.addVideoTrack(fonte, { frameRate: fps }); await out.start();
    const t0 = performance.now();
    for (let n = I0; n < N; n++) {
      if (sinal?.aborted) throw new DOMException('Cancelado', 'AbortError'); const t = n / fps, q = new Map([['base', vazioEm(P, t) ? null : await bl.em(naFonte(P, t))]]);
      for (const i of P.itens) {
        if (i.oculto || i.tipo === 'grafico') continue; const on = t >= i.s - 1e-4 && t < i.e - 1e-4;
        if (!on) { if (L.has(i.id) && t > i.e) { await L.get(i.id).fecha(); L.delete(i.id); } continue; }
        const m = midia(i); if (!m) throw new Error('Mídia não carregada: ' + i.src);
        if (i.tipo === 'imagem') q.set(i.id, m.img); else { let l = L.get(i.id); if (!l) L.set(i.id, l = new Leitor(m.url)); q.set(i.id, await l.em(tempoClipe(i, t, m.dur))); }
      }
      cena.desenha(ctx, P, trk, t, i => q.get(i === 'base' ? 'base' : i.id)); await fonte.add((n - I0) / fps, 1 / fps);
      if (n % 10 === 0) { const f = (n - I0) / (N - I0), s = (performance.now() - t0) / 1000; progresso?.(f, f > .02 ? s / f - s : null); }
    }
    await out.finalize(); progresso?.(1, 0); return await api('POST', '/api/exp/fim?id=' + id);
  } catch (e) { await out?.cancel?.().catch(() => { }); await api('POST', '/api/exp/cancela?id=' + id).catch(() => { }); throw e; }
  finally { await bl.fecha(); for (const l of L.values()) await l.fecha(); }
}
