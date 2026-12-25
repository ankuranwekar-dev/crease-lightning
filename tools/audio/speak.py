"""Records every commentary clip with the Kokoro speech model (Apache 2.0). Usage: speak.py list.json outdir modeldir"""
import json, sys, os, re, hashlib, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
L, O, M = sys.argv[1:4]
k = Kokoro(f'{M}/kokoro-v1.0.onnx', f'{M}/voices-v1.0.bin')
st = k.get_voice_style
V = {'B': (st('bm_george'), 0.98, 'en-gb'), 'D': (st('bf_emma') * 0.75 + st('bf_isabella') * 0.25, 1.12, 'en-gb')}
os.makedirs(O, exist_ok=True)
for c in json.load(open(L)):
    f = f"{O}/{hashlib.md5((c['v'] + c['s']).encode()).hexdigest()[:12]}.wav"
    if os.path.exists(f): continue
    s = c['s']; s = re.sub(r'\b[A-Z]{3,}\b', lambda m: m.group(0).lower(), s)
    if s.isdigit() or not re.search(r'[.!?,…]$', s): s += ',' if s.isdigit() or s.startswith('for ') is False and len(s) < 26 else '.'
    s = re.sub(r'^OOH', 'Ooh', s)
    v, sp, lang = V[c['v']]
    a, sr = k.create(s, voice=v, speed=sp, lang=lang)
    sf.write(f, a.astype(np.float32), sr, subtype='PCM_16')
print('done')
