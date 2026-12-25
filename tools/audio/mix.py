"""Builds every sound effect. The crowd is mixed from the many voices of shout.py; bat, ball, pads and stumps are made
from the way those things vibrate (damped modes plus contact noise). mix.py shoutdir outdir"""
import glob, os, sys, json
import numpy as np, soundfile as sf
from scipy import signal as sg
S, O = sys.argv[1:3]; os.makedirs(O, exist_ok=True); SR = 44100; R = np.random.default_rng(96); pick = lambda a: a[R.integers(len(a))]
def load(n): return [sg.resample_poly(sf.read(f)[0], 147, 80) for f in sorted(glob.glob(f'{S}/{n}_*.wav'))]  # 24000 -> 44100
def trim(a, th=.02): i = np.flatnonzero(np.abs(a) > th * np.abs(a).max()); return a[i[0]:i[-1] + 1]
V = {n: [trim(a) / np.sqrt((trim(a) ** 2).mean()) for a in load(n)] for n in ['yeah', 'ooh', 'aww', 'talk', 'howzat', 'yes', 'no', 'two', 'catch', 'bowled', 'field', 'over', 'ump']}
def speedup(a, k): return np.interp(np.arange(0, len(a) - 1, k), np.arange(len(a)), a)
def lp(a, f, o=2): return sg.sosfilt(sg.butter(o, f, 'low', fs=SR, output='sos'), a, axis=0)
def hp(a, f, o=2): return sg.sosfilt(sg.butter(o, f, 'high', fs=SR, output='sos'), a, axis=0)
def bp(a, f, g, o=2): return sg.sosfilt(sg.butter(o, [f, g], 'band', fs=SR, output='sos'), a, axis=0)
def noise(n): return R.standard_normal(n)
def ir(T, lo, hi, pre=0.0, taps=()):  # an open-air stadium: a few late slaps off the stands, then a soft tail
    n = int((T + pre) * SR); t = np.arange(n) / SR; out = np.zeros((n, 2))
    for c in range(2): out[:, c] = bp(noise(n), lo, hi) * np.exp(-6.9 * t / T) * (t > pre) * np.minimum(1, (t - pre) / .05).clip(0)
    out /= np.sqrt((out ** 2).sum(0)); 
    for d, g in taps:
        for c in range(2): out[int((d + .006 * R.random()) * SR), c] += g
    return out
STAD = ir(1.7, 160, 4200, .03, [(.11, .25), (.19, .2), (.31, .12)]); FIELD = ir(.9, 250, 3500, .05, [(.16, .12), (.27, .09)])
def wet(a, h, k, dry=1.0):
    if a.ndim == 1: a = np.stack([a, a], 1)
    w = np.stack([sg.fftconvolve(a[:, c], h[:, c]) for c in range(2)], 1); w[:len(a)] = w[:len(a)] * k + a * dry; w[len(a):] *= k; return w
def fade(a, i=.005, o=.05): a = a.copy(); n, m = int(i * SR), int(o * SR); w = (lambda k: k[:, None] if a.ndim == 2 else k); a[:n] *= w(np.linspace(0, 1, n)); a[-m:] *= w(np.linspace(1, 0, m) ** 1.5); return a
def throng(src, n, dur, onset, pitch=(.8, 1.25), dist=(1400, 5200), stretch=None):
    """n people. onset() gives when each one starts; every voice gets its own pitch, place and distance."""
    out = np.zeros((int((dur + 3) * SR), 2)); cache = [[lp(v, f) for f in dist] for v in src]
    for _ in range(n):
        j = R.integers(len(src)); far = R.random(); a = cache[j][0] * far + cache[j][1] * (1 - far); a = speedup(a, R.uniform(*pitch)); g = (.25 + .75 * (1 - far) ** 2) * R.uniform(.5, 1.2); p = R.random(); i = int(max(0, onset()) * SR)
        if i >= len(out): continue
        e = min(len(a), len(out) - i); out[i:i + e, 0] += a[:e] * g * np.sqrt(1 - p); out[i:i + e, 1] += a[:e] * g * np.sqrt(p)
    return out / np.sqrt(n)
def mass(ref, dur, env, lo=180, hi=5200):  # thousands more, too far off to tell apart: noise with the colour of the voices
    f, P = sg.welch(ref.mean(1), SR, nperseg=4096); n = int(dur * SR); out = np.zeros((n, 2)); fr = np.fft.rfftfreq(n, 1 / SR); mag = np.sqrt(np.interp(fr, f, np.convolve(P, np.ones(24) / 24, 'same')))
    for c in range(2): out[:, c] = np.fft.irfft(np.fft.rfft(noise(n)) * mag, n)
    out = bp(out, lo, hi); out /= np.sqrt((out ** 2).mean()); t = np.arange(n) / SR; return out * env(t)[:, None]
def loud(a, db, peak=.89):  # by perceived level, then a gentle ceiling
    import pyloudnorm as pl; b = a if len(a) > .45 * SR else np.concatenate([a, np.zeros((int(.45 * SR) - len(a),) + a.shape[1:])]); l = pl.Meter(SR, block_size=.4 if len(b) >= .4 * SR else .2).integrated_loudness(b); l = l if np.isfinite(l) else -40
    a = a * 10 ** ((db - l) / 20); m = np.abs(a).max(); return np.tanh(a / peak) * peak if m > peak else a
def out(name, a): sf.write(f'{O}/{name}.wav', np.clip(a, -1, 1), SR, subtype='PCM_16')
def loopable(a, x):  # cross-fade the tail over the head, with a guard at both ends for the decoder
    n = int(x * SR); b = a[:-n].copy(); w = np.linspace(0, 1, n)[:, None]; b[:n] = b[:n] * np.sqrt(w) + a[-n:] * np.sqrt(1 - w); g = int(.25 * SR); return np.concatenate([b[-g:], b, b[:g]])
def air(a, k): return a + hp(a, 1300, 1) * k  # open-air brightness
# --- crowd ---------------------------------------------------------------------------------------------------------------
def bed(dur, talkers, calls, hum, name, db):
    x = 2.0; D = dur + x; t = throng(V['talk'], talkers, D, lambda: R.uniform(-4, D), (.85, 1.18), (900, 3200))[:int(D * SR)]; c = throng(V['yeah'] + V['field'] + V['ooh'], calls, D, lambda: R.uniform(0, D), (.85, 1.2), (900, 2600))[:int(D * SR)] * np.sqrt(calls) * .5
    t /= np.sqrt((t ** 2).mean()); wob = lambda q: hum * (1 + .16 * np.sin(q * .9 + 1) + .1 * np.sin(q * 2.3)); a = t * .8 + c * .16 + mass(t, D, wob, 160, 3600); a = wet(a, STAD, .55)[:int(D * SR)]; out(name, loud(loopable(air(a, .7), x), db))
bed(22, 420, 10, .9, 'bed0', -24); bed(16, 620, 46, 1.6, 'bed1', -21)
def burst(name, src, n, dur, att, dec, spread, k, db, hold=.2, pitch=(.82, 1.3), claps=0):
    on = lambda: abs(R.normal(0, spread)) if R.random() < .75 else R.uniform(0, dur * .45); v = throng(src, n, dur, on, pitch, (1300, 5600))[:int(dur * SR)]
    env = lambda t: (1 - np.exp(-t / att)) * np.where(t < hold, 1, np.exp(-(t - hold).clip(0) / dec)); m = mass(v[:int(1.2 * SR)], dur, env); v /= np.sqrt((v[:int(.8 * SR)] ** 2).mean()); a = v * .75 + m * k
    if claps: c = applause(dur, claps, dur * .3, dur * .5); a += c / np.sqrt((c ** 2).mean()) * .35 * np.minimum(1, np.arange(len(a)) / SR / (dur * .3))[:, None]
    out(name, loud(fade(wet(air(a, 1.3), STAD, .6), .004, min(1.4, dur * .4)), db))
def applause(dur, n, att, dec):
    """n pairs of hands, each with its own pitch and rhythm"""
    N = int(dur * SR); o = np.zeros((N + SR, 2)); bank = []
    for _ in range(46): f = R.uniform(750, 2300); L = int(.035 * SR); t = np.arange(L) / SR; c = bp(noise(L), f * .62, f * 1.6, 1) * np.exp(-t / R.uniform(.004, .009)); bank.append(c / np.abs(c).max())
    for _ in range(n):
        per = R.normal(.235, .03); t0 = abs(R.normal(0, att * .5)); stop = min(dur, att + R.exponential(dec) + .6); c = pick(bank); g = R.uniform(.1, 1) ** 1.6; p = R.random(); q = t0 + R.uniform(0, per)
        while q < stop:
            i = int(q * SR); a = g * R.uniform(.7, 1.1); o[i:i + len(c), 0] += c * a * np.sqrt(1 - p); o[i:i + len(c), 1] += c * a * np.sqrt(p); q += per * R.normal(1, .05)
    return o[:N]
Y = V['yeah']
for i in range(2): burst(f'six{i}', Y, 520, 6.5, .07, 2.7, .28, 1.5, -13, 1.3)
for i in range(2): burst(f'wkt{i}', Y + V['bowled'], 480, 5.5, .035, 2.1, .16, 1.4, -13, .9)
for i in range(3): burst(f'four{i}', Y, 340, 4.6, .12, 1.7, .4, 1.1, -15.5, .7, claps=170)
for i in range(3): burst(f'ooh{i}', V['ooh'], 330, 2.3, .06, .6, .13, .7, -17, .45, (.9, 1.35))
for i in range(3): burst(f'groan{i}', V['aww'], 320, 2.7, .1, .8, .2, .7, -17.5, .5, (.8, 1.1))
for i in range(2): burst(f'gasp{i}', V['ooh'] + V['howzat'], 260, 1.8, .05, .5, .12, .8, -18, .3)
for i in range(3): a = applause(3.4 + i * .5, 110 + 60 * i, .5, .9); out(f'clap{i}', loud(fade(wet(a, STAD, .5), .01, 1.2), -21))
for i in range(2): a = applause(6.5, 520, .8, 2.2); v = throng(Y, 60, 6.5, lambda: R.uniform(.2, 4), (.85, 1.2), (1200, 4000))[:len(a)]; out(f'ovation{i}', loud(fade(wet(a / a.std() + v / v.std() * .4, STAD, .5), .01, 2), -17))
# --- voices on the field: near, dry, with a little ground behind them
for i in range(4):  # the whole cordon goes up together
    n = 7; o = np.zeros((int(2.6 * SR), 2))
    for j in range(n): a = speedup(pick(V['howzat']), R.uniform(.88, 1.12)); a = np.tanh(a * 1.7) / 1.4; k = int(abs(R.normal(0, .07)) * SR); e = min(len(a), len(o) - k); p = R.uniform(.25, .75); g = R.uniform(.4, 1); o[k:k + e, 0] += a[:e] * g * (1 - p); o[k:k + e, 1] += a[:e] * g * p
    out(f'howzat{i}', loud(fade(wet(hp(o, 140), FIELD, .5), .002, .4), -15.5))
for i in range(3):
    o = np.zeros((int(2.2 * SR), 2))
    for j in range(8): a = speedup(pick(V['bowled'] + V['yeah'][5:20]), R.uniform(.9, 1.12)); a = np.tanh(a * 1.6) / 1.4; k = int(R.uniform(0, .25) * SR); e = min(len(a), len(o) - k); p = R.uniform(.2, .8); o[k:k + e, 0] += a[:e] * (1 - p); o[k:k + e, 1] += a[:e] * p
    out(f'joy{i}', loud(fade(wet(hp(o, 140), FIELD, .5), .002, .4), -17))
def near(name, a, db, k=.32): out(name, loud(fade(wet(hp(np.tanh(a * 1.4) / 1.2, 130), FIELD, k), .003, .3), db))
for w, n, d in [('yes', 5, -18), ('no', 5, -17), ('two', 4, -18), ('catch', 4, -18), ('field', 10, -23), ('over', 2, -20), ('ump', 3, -19)]:
    for i in range(n): near(f'{w}{i}', V[w][i % len(V[w])], d, .3 if w != 'field' else .5)
# --- wood, leather and turf -----------------------------------------------------------------------------------------------
def modes(T, fs, seed=0):  # list of (Hz, seconds to die away, level)
    t = np.arange(int(T * SR)) / SR; return sum(g * np.sin(2 * np.pi * f * (1 + R.normal(0, .012)) * t + R.uniform(0, .5)) * np.exp(-t / d) for f, d, g in fs)
def tick(T, lo, hi, tau, g=1.0, contact=.0009):  # the contact itself: noise a millisecond or so long
    n = int(T * SR); t = np.arange(n) / SR; a = bp(noise(n), lo, hi, 1) * np.exp(-t / tau) * (1 - np.exp(-t / contact)); return g * a / np.abs(a).max()
def place(o, a, t):
    i = int(t * SR); e = min(len(a), len(o) - i)
    if e > 0: o[i:i + e] += a[:e]
def hit(name, a, db, k=.22, tail=.3): a = np.concatenate([a, np.zeros(int(tail * SR))]); out(name, loud(fade(wet(a, FIELD, k * .36), .0004, .2), db, .93))
for i in range(5):  # out of the middle: short, woody, with a slap off the stands. Willow blade: bending near 130, 420, 900 Hz, face near 1.3 kHz
    f = R.normal(1, .03); hit(f'bat{i}', modes(.35, [(128 * f, .028, .5), (424 * f, .03, .75), (905 * f, .017, .8), (1330 * f, .012, .9), (2150 * f, .006, .5)]) + tick(.35, 900, 5200, .0035, 1.5), -13.5, .34)
for i in range(4): f = R.normal(.97, .03); hit(f'soft{i}', modes(.3, [(120 * f, .03, .8), (400 * f, .024, .9), (860 * f, .012, .45)]) + tick(.3, 500, 2600, .004, .7), -20, .2)
for i in range(3): f = R.normal(1.05, .04); hit(f'edge{i}', modes(.2, [(940 * f, .007, .5), (2450 * f, .006, .8), (3600 * f, .004, .5)]) + tick(.2, 2200, 8000, .0022, 1.2), -20, .16)
for i in range(3): f = R.normal(.9, .04); hit(f'toe{i}', modes(.3, [(98 * f, .045, 1), (300 * f, .04, .9), (640 * f, .02, .5)]) + tick(.3, 300, 1800, .006, .8), -17, .22)
for i in range(4): f = R.normal(1, .06); hit(f'bounce{i}', modes(.25, [(84 * f, .03, 1), (150 * f, .022, .7)]) + tick(.25, 180, 1100, .008, .7) + tick(.25, 1500, 5000, .003, .12), -21, .12)
for i in range(3): f = R.normal(1, .06); hit(f'pad{i}', modes(.25, [(112 * f, .03, 1), (215 * f, .022, .8)]) + tick(.25, 250, 1500, .009, .9) + tick(.25, 1200, 4000, .004, .35), -16.5, .2)
for i in range(4): f = R.normal(1, .07); hit(f'glove{i}', modes(.2, [(165 * f, .02, .8), (330 * f, .012, .5)]) + tick(.2, 400, 3200, .006, 1.1), -18, .2)
for i in range(3):  # ash stumps 711 mm long ring near 430, 1180 and 2300 Hz; bails higher
    o = np.zeros(int(1.3 * SR)); place(o, modes(.3, [(95, .04, .9), (240, .03, .6)]) + tick(.3, 700, 5000, .004, 1.3), 0)
    for j in range(9): w = R.normal(1, .07); b = R.random() < .35; q = modes(.25, [(2900 * w, .012, .5), (4300 * w, .008, .3)] if b else [(430 * w, .03, .6), (1180 * w, .025, .8), (2300 * w, .014, .5)]) + tick(.25, 1500, 7000, .002, .6); place(o, q * R.uniform(.25, .8) * .82 ** j, .012 + R.exponential(.055) * (j + 1) ** .9)
    hit(f'stumps{i}', o, -13.5, .3)
for i in range(4): n = int(.12 * SR); t = np.arange(n) / SR; a = modes(.12, [(70, .02, 1)]) + bp(noise(n), 200, 1600, 1) * np.exp(-((t - .02) / .016) ** 2) * .55; hit(f'step{i}', a, -30, .05, .1)
for i in range(3): n = int(.26 * SR); t = np.arange(n) / SR; e = np.exp(-((t - .13) / .045) ** 2); f = sg.lfilter([1], [1, -.6], noise(n)); hit(f'swish{i}', (bp(f, 500, 1500, 1) + bp(f, 1500, 4200, 1) * e * .8) * e, -27, .1, .1)
hit('rope', modes(.3, [(74, .05, 1), (140, .03, .5)]) + tick(.3, 200, 1400, .02, .7), -20, .25)
hit('coin', modes(1.0, [(3120, .28, .6), (5230, .2, .5), (7340, .12, .3)]) + tick(1.0, 3000, 9000, .001, .5), -24, .15)
for i, r in enumerate([1, 1.05]):  # a hand drum, for the grounds that dance
    o = np.zeros(int(8.4 * SR)); bar = 60 / 116 / 4
    for b in range(4):
        for s, k in [(0, 1), (3, .5), (4, .8), (6, .55), (8, 1), (10, .6), (11, .5), (12, .85), (14, .6)]: place(o, (modes(.35, [(92 * r, .09, 1), (190 * r, .05, .5)]) if k > .75 else modes(.2, [(310 * r, .035, .8), (560 * r, .02, .5)]) + tick(.2, 1200, 4000, .003, .4)) * k * R.uniform(.85, 1.1), .02 + (b * 16 + s) * bar + R.normal(0, .004))
    a = wet(lp(o, 2600), STAD, .9, .35); out(f'drum{i}', loud(fade(a, .01, 1), -25))
# --- interface ---------------------------------------------------------------------------------------------------------------
def blip(name, notes, db, d=.09, h=(1, .35, .12)): o = np.zeros(int((max(x[0] for x in notes) + .5) * SR)); [place(o, modes(.45, [(f * (j + 1), d / (1 + j), g) for j, g in enumerate(h)]) * (1 - np.exp(-np.arange(int(.45 * SR)) / SR / .002)), t) for t, f in notes]; out(name, loud(fade(np.stack([o, o], 1), .001, .1), db))
blip('move', [(0, 880)], -30, .03); blip('ok', [(0, 659), (.06, 988)], -26, .1); blip('back', [(0, 587), (.06, 392)], -28, .07); blip('tick', [(0, 1568)], -30, .025); blip('bad', [(0, 196), (.09, 175)], -25, .12); blip('gun', [(0, 1175), (.07, 1568)], -31, .06)
n = int(.55 * SR); t = np.arange(n) / SR; w = bp(noise(n), 300, 5000, 1); f = np.exp(-((t - .24) / .11) ** 2); out('wipe', loud(fade(np.stack([w * f * (1 - t / .55), w * f * (t / .55)], 1), .01, .1), -27))
print(len(glob.glob(f'{O}/*.wav')), 'effects')
