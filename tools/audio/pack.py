"""Packs the finished sounds for the web: public/snd/pcm.wav, {fx,music,vb,vd}.mp3 and index.json.
Impacts stay as plain 16-bit samples (no decoder delay); everything longer is MP3. pack.py fxdir musicdir linedir list.json outdir"""
import glob, hashlib, json, os, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, soundfile as sf, pyloudnorm as pl
from scipy import signal as sg
F, M, L, LIST, O = sys.argv[1:6]; os.makedirs(O, exist_ok=True); PR = 32000
def mp3(a, sr, args): r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(sr), '-ac', str(1 if a.ndim == 1 else 2), '-i', '-', '-c:a', 'libmp3lame', *args, '-f', 'mp3', '-'], input=(np.clip(a, -1, 1) * 32767).astype('<i2').tobytes(), capture_output=True, check=True); return r.stdout
def fnv(s): h = 0x811c9dc5; [h := ((h ^ b) * 0x01000193) & 0xffffffff for b in s.encode('utf-8')]; return h
IM = ('bat', 'soft', 'edge', 'toe', 'bounce', 'pad', 'glove', 'stumps', 'step', 'swish', 'rope', 'coin', 'move', 'ok', 'back', 'tick', 'bad', 'gun', 'wipe')
idx = dict(rate=PR, pcm={}, fx={}, music={}, B={}, D={}); blob = bytearray()
for f in sorted(glob.glob(f'{F}/*.wav')):
    n = os.path.basename(f)[:-4]; a, sr = sf.read(f)
    if n.rstrip('0123456789') in IM:
        a = sg.resample_poly(a.mean(1), 320, 441); e = np.maximum.accumulate(np.abs(a[::-1]))[::-1]; k = max(800, int((e > .0016 * e[0]).sum())); a = a[:k]; w = min(k, 900); a[-w:] *= np.linspace(1, 0, w); a *= .97 / max(1, np.abs(a).max() / .97) if np.abs(a).max() > .97 else 1
        idx['pcm'][n] = [44 + len(blob), len(a)]; blob += (a * 32767).astype('<i2').tobytes()
open(f'{O}/pcm.wav', 'wb').write(b'RIFF' + struct.pack('<I', 36 + len(blob)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, PR, PR * 2, 2, 16) + b'data' + struct.pack('<I', len(blob)) + blob); blob = bytearray()
for f in sorted(glob.glob(f'{F}/*.wav')):
    n = os.path.basename(f)[:-4]
    if n in idx['pcm']: continue
    a, sr = sf.read(f); one = n.rstrip('0123456789') in ('yes', 'no', 'two', 'catch', 'over', 'ump', 'field'); b = mp3(a.mean(1) if one else a, sr, ['-b:a', '64k'] if one else ['-b:a', '112k']); idx['fx'][n] = [len(blob), len(b)]; blob += b
open(f'{O}/fx.mp3', 'wb').write(blob); print('fx', len(blob) // 1024, 'KB')
mi = json.load(open(f'{M}/index.json')); blob = bytearray()
for n, i in mi.items():
    a, sr = sf.read(f'{M}/{n}.wav'); l = pl.Meter(sr).integrated_loudness(a); a = a * 10 ** ((-19 - l) / 20); a = np.tanh(a / .9) * .9 if np.abs(a).max() > .9 else a; b = mp3(a, sr, ['-b:a', '112k']); idx['music'][n] = [len(blob), len(b)] + ([round(x, 4) for x in i['loop']] if i['loop'] else []); blob += b
open(f'{O}/music.mp3', 'wb').write(blob); print('music', len(blob) // 1024, 'KB')
def clip(c):
    a, sr = sf.read(f"{L}/{hashlib.md5((c['v'] + c['s']).encode()).hexdigest()[:12]}.wav"); e = np.abs(sg.sosfiltfilt(sg.butter(2, 30, fs=sr, output='sos'), np.abs(a))); on = np.flatnonzero(e > .012 * e.max()); a = a[max(0, on[0] - int(.015 * sr)):on[-1] + int(.05 * sr)]
    a = sg.sosfilt(sg.butter(2, 95, 'high', fs=sr, output='sos'), a); a = a + sg.sosfilt(sg.butter(1, 2800, 'high', fs=sr, output='sos'), a) * .35  # a lip microphone: less boom, more edge
    b = a if len(a) > .45 * sr else np.pad(a, (0, int(.45 * sr) - len(a))); l = pl.Meter(sr, block_size=.4).integrated_loudness(b); l = max(l, -45); a = a * 10 ** ((-16.5 - l) / 20); t = np.abs(a).max(); a = np.tanh(a / .8) * .8 if t > .8 else a; n = int(.01 * sr); a[:n] *= np.linspace(0, 1, n); a[-n:] *= np.linspace(1, 0, n)
    return c, mp3(a, sr, ['-b:a', '40k', '-write_xing', '1']), len(a) / sr
with ThreadPoolExecutor(2) as ex: R = list(ex.map(clip, json.load(open(LIST))))
for v in 'BD':
    blob = bytearray(); seen = set()
    for c, b, d in R:
        if c['v'] != v: continue
        h = fnv(c['s']).to_bytes(4, 'big').hex(); assert h not in seen; seen.add(h); idx[v][h] = [len(blob), len(b), round(d, 2)]; blob += b
    open(f'{O}/v{v.lower()}.mp3', 'wb').write(blob); print('voice', v, len(blob) // 1024, 'KB', len(seen))
json.dump(idx, open(f'{O}/index.json', 'w'), separators=(',', ':')); print('index', os.path.getsize(f'{O}/index.json') // 1024, 'KB')
