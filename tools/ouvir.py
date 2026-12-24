"""Transcreve uma gravação neste PC, sem enviar nada para a internet. Imprime só o texto.
uso: python ouvir.py <audio>        python ouvir.py --baixar   (baixa o modelo uma vez, cerca de 480 MB)"""
import sys, os, subprocess
MOD = os.environ.get('WHISPER', 'small')
def main():
    try: from faster_whisper import WhisperModel
    except ImportError: sys.exit('FALTA: instale a transcrição com: pip install faster-whisper')
    if sys.argv[1] == '--baixar': WhisperModel(MOD, device='cpu', compute_type='int8'); return print('Modelo pronto.')
    import numpy as np
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True, check=True).stdout
    try: m = WhisperModel(MOD, device='cpu', compute_type='int8', cpu_threads=4, local_files_only=True)
    except Exception: sys.exit('FALTA: baixe o modelo de voz uma vez com: python tools/ouvir.py --baixar')
    seg, _ = m.transcribe(np.frombuffer(b, np.int16).astype(np.float32) / 32768, language='pt', beam_size=5, vad_filter=True, condition_on_previous_text=False,
        initial_prompt='Feedback sobre o Mini Editor: timeline, insert, legenda, transição, preview, keyframe, blur, headline, trilha, fila de exportação.')
    print(' '.join(s.text.strip() for s in seg))
if __name__ == '__main__': main()
