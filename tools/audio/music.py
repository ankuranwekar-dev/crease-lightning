"""Plays the game's own tunes (written in tools/audio/tunes.json) on a General MIDI orchestra: FluidR3 GM, MIT licence.
music.py tunes.json outdir soundfont.  Writes loop-ready WAV files: 0.25 s before the loop, the loop, 0.25 s after."""
import json, os, random, re, subprocess, sys
import numpy as np, soundfile as sf
from midiutil import MIDIFile
T, O, SF = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3]; os.makedirs(O, exist_ok=True); SR = 44100
N = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
def num(n): m = re.match(r'([A-G]#?)(\d)$', n); return N[m[1]] + (int(m[2]) + 1) * 12
def parse(p):
    s, out = 0, []
    for q in p.replace('|', ' ').split():
        a, b = q.split('.'); b = int(b)
        if a != '-': out.append((s, b, [num(x) for x in a.split('+')]))
        s += b
    return out, s
K, S, H, OH, CR, T1, T2, T3, CL, RS, TB, SH = 36, 38, 42, 46, 49, 50, 47, 43, 39, 37, 54, 70
BEAT = {  # one bar of sixteenths: (step, drum, velocity)
    'rock': [(0, K, 118), (3, K, 80), (4, S, 116), (7, K, 78), (8, K, 108), (10, K, 100), (12, S, 118)] + [(i, H, 86 if i % 4 == 0 else 62) for i in range(0, 16, 2)] + [(14, OH, 74)],
    'drive': [(0, K, 120), (4, S, 118), (6, K, 96), (8, K, 112), (12, S, 120), (15, S, 58)] + [(i, H, 84 if i % 4 == 0 else 58) for i in range(16)],
    'funk': [(0, K, 104), (3, K, 78), (4, S, 100), (7, S, 40), (9, S, 42), (10, K, 98), (12, S, 104), (15, K, 66)] + [(i, H, 78 if i % 4 == 0 else 46 + 12 * (i % 2 == 0)) for i in range(16)] + [(2, SH, 40), (6, SH, 46), (10, SH, 40), (14, SH, 46)],
    'soft': [(0, K, 84), (4, RS, 72), (10, K, 70), (12, RS, 76)] + [(i, H, 52 if i % 4 == 0 else 34) for i in range(0, 16, 2)] + [(i, SH, 30) for i in range(1, 16, 2)],
    'march': [(0, K, 116), (2, S, 74), (3, S, 80), (4, S, 104), (6, S, 72), (8, K, 108), (10, S, 74), (11, S, 80), (12, S, 108), (14, S, 86), (15, S, 90)],
}
FILL = [(8, T1, 104), (9, T1, 90), (10, T2, 108), (11, T2, 94), (12, T3, 112), (13, T3, 98), (14, S, 118), (15, S, 122)]
# program numbers: 29 overdrive guitar, 28 muted, 33 finger bass, 34 pick bass, 48 strings, 61 brass, 56 trumpet, 60 horn, 4 e-piano, 11 vibes, 26 jazz guitar, 73 flute, 81 saw lead, 47 timpani, 14 bells, 52 choir, 18 organ
STYLE = {
    'title': dict(beat='rock', lead=[(61, 0, 106), (56, 0, 92)], lead2=[(61, 0, 104), (29, 0, 84), (48, 12, 74)], bass=34, power=29, pad=[(48, 12, 62)], form='iAB'),
    'menu': dict(beat='funk', lead=[(26, 0, 92)], lead2=[(11, 12, 88), (26, 0, 60)], bass=33, chop=4, pad=[(89, 12, 44)], form='iAB'),
    'prematch': dict(beat='drive', lead=[(61, 0, 110), (56, 0, 98), (60, -12, 84)], bass=34, power=29, pad=[(48, 12, 72)], timp=1, form='A'),
    'innings': dict(beat='soft', lead=[(4, 0, 84)], lead2=[(73, 12, 80), (4, 0, 56)], bass=33, chop=26, pad=[(48, 12, 46)], form='AB'),
    'worldcup': dict(beat='march', lead=[(60, 0, 100), (61, 0, 84)], lead2=[(56, 0, 98), (48, 12, 84), (61, 0, 80)], bass=43, pad=[(48, 12, 66), (52, 12, 48)], timp=1, form='AB'),
    'win': dict(beat='drive', lead=[(61, 0, 114), (56, 12, 92)], bass=34, power=29, pad=[(48, 12, 70)], timp=1, form='A'),
    'loss': dict(beat=None, lead=[(71, 0, 80)], bass=43, pad=[(48, 12, 60)], form='A'),
    'trophy': dict(beat='march', lead=[(56, 0, 108), (61, 0, 100)], lead2=[(61, 0, 104), (48, 12, 92), (56, 0, 96)], bass=43, pad=[(48, 12, 76), (52, 12, 66)], timp=1, bells=14, form='AB'),
}
idx = {}
for name, t in T.items():
    st, rng = STYLE[name], random.Random(name); (lead, n), (bass, _), (pad, _) = parse(t['lead']), parse(t['bass']), parse(t['pad']); bars = n // 16; q = 0.25; reps = 2 if t['loop'] else 1
    m = MIDIFile(16, ticks_per_quarternote=960); m.addTempo(0, 0, t['bpm']); chans = [c for c in range(16) if c != 9]; ci = iter(chans)
    def ch(prog, pan=64, rev=50, volu=100):
        c = next(ci); m.addProgramChange(c, c, 0, prog); m.addControllerEvent(c, c, 0, 10, pan); m.addControllerEvent(c, c, 0, 91, rev); m.addControllerEvent(c, c, 0, 7, volu); return c
    hum = lambda a=0.012: max(0.0, rng.gauss(0, a))
    def note(c, p, at, ln, v): m.addNote(c, c, p, max(0, at * q + hum()), max(0.05, ln * q), max(1, min(127, int(v + rng.gauss(0, 4)))))
    L1 = [(ch(p, 52 + 12 * i, 62), o, v) for i, (p, o, v) in enumerate(st['lead'])]; L2 = [(ch(p, 58 + 10 * i, 62), o, v) for i, (p, o, v) in enumerate(st.get('lead2', []))] or L1; B = ch(st['bass'], 64, 20, 108); P = [(ch(p, 40 + 48 * i, 80, 92), o, v) for i, (p, o, v) in enumerate(st['pad'])]
    G = [ch(st['power'], 26, 30, 74), ch(st['power'], 102, 30, 74)] if 'power' in st else []; C = ch(st['chop'], 84, 40, 84) if 'chop' in st else None; TI = ch(47, 64, 70) if st.get('timp') else None; BE = ch(st['bells'], 80, 80, 70) if 'bells' in st else None
    m.addControllerEvent(9, 9, 0, 91, 34); m.addControllerEvent(9, 9, 0, 7, 104); at = 0
    for rep in range(reps):
        for sec in st['form']:
            nb = bars if sec != 'i' else min(4, bars); end = at + nb * 16; LL = {'A': L1, 'B': L2, 'i': []}[sec]
            for s, l, f in lead:
                for c, o, v in LL:
                    for p in f: note(c, p + o, at + s, l * (0.94 if l > 2 else 0.82), v + (6 if s % 16 == 0 else 0))
                    if sec == 'B' and l >= 4 and c == LL[-1][0]:  # a third above on the long notes, from the chord
                        ch_ = next((x for a, b, x in pad if a <= s < a + b), None)
                        if ch_: up = min(((x - f[0]) % 12 or 12) for x in ch_ if (x - f[0]) % 12 in (3, 4)) if any((x - f[0]) % 12 in (3, 4) for x in ch_) else None; up and note(c, f[0] + o + up, at + s, l * .9, v - 14)
            for s, l, f in bass:
                if s < nb * 16: note(B, f[0], at + s, l * .9, 100 if s % 8 == 0 else 88)
            for s, l, f in pad:
                if s >= nb * 16: continue
                for c, o, v in P:
                    for p in f: note(c, p + o - (12 if p + o > 76 else 0), at + s, l * .98, v)
                root = min(f)
                for g in G:
                    r = root - 12 if root > 51 else root
                    if sec == 'i' or name in ('title',):
                        for e in range(0, l, 2): [note(g, p, at + s + e, 1.3 if e % 8 not in (0, 6) else 1.9, 84 if e % 8 in (0, 6) else 60) for p in (r, r + 7)]
                    else: [note(g, p, at + s, l * .96, 84) for p in (r, r + 7, r + 12)]
                if C is not None:
                    for e in ([2, 6, 7, 10, 14] if st['beat'] == 'funk' else [0, 6, 8, 14]):
                        if e < l: [note(C, p + (12 if p < 55 else 0), at + s + e, .8 if st['beat'] == 'funk' else 3, 66) for p in f]
                if TI is not None: note(TI, root - 12 if root > 47 else root, at + s, 4, 96); l >= 16 and [note(TI, root - 12 if root > 47 else root, at + s + 14 + k, 1, 70 + 10 * k) for k in range(2)]
                if BE is not None: [note(BE, p + 24, at + s + 2 * i, 4, 60) for i, p in enumerate(sorted(f) * 2)]
            if st['beat']:
                for b in range(nb):
                    last = b == nb - 1; pat = [x for x in BEAT[st['beat']] if not (last and x[0] >= 8)] + (FILL if last and st['beat'] != 'soft' else [])
                    if b == 0 and st['beat'] not in ('soft', 'funk'): pat = pat + [(0, CR, 104)]
                    for s, d, v in pat: m.addNote(9, 9, d, max(0, (at + b * 16 + s) * q + hum(.006)), .2, max(1, min(127, int(v + rng.gauss(0, 5)))))
            at = end
    if not t['loop'] and st['beat']: m.addNote(9, 9, CR, at * q, 1, 116); m.addNote(9, 9, K, at * q, 1, 118); [m.addNote(B, B, bass[0][2][0], at * q, 4, 100)]
    f = f'{O}/{name}.mid'; m.writeFile(open(f, 'wb')); w = f'{O}/{name}.raw.wav'
    subprocess.run(['fluidsynth', '-ni', '-g', '0.55', '-r', str(SR), '-R', '1', '-C', '1', '-F', w, SF, f], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    a, _ = sf.read(w); one = at / reps * q * 60 / t['bpm']; pre = 0.25
    if t['loop']: i0 = int((one - pre) * SR); a = a[i0:i0 + int((one + 2 * pre) * SR)]
    else: a = a[:int((one + 3.2) * SR)]; fd = int(1.6 * SR); a[-fd:] *= np.linspace(1, 0, fd)[:, None] ** 1.5
    a = a / np.abs(a).max() * .9; sf.write(f'{O}/{name}.wav', a, SR, subtype='PCM_16'); os.remove(w); idx[name] = dict(loop=[pre, pre + one] if t['loop'] else None, len=len(a) / SR); print(name, round(one, 2), 's')
json.dump(idx, open(f'{O}/index.json', 'w'))
