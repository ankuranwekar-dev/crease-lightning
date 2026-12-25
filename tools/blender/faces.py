"""Face shapes and expressions: offsets of the base mesh, in the figure's metres. Nothing here changes the skull, so every cap and helmet fits every man."""
import numpy as np, os
from mhlib import *
def both(n, w): return [(n.replace('*', s), w) for s in ('l', 'r')]
def ex(n, w): return [(f'expression/units/caucasian/{n}', w)] if '*' not in n else [(f'expression/units/caucasian/{n.replace("*", s)}', w) for s in ('left', 'right')]
# every man: a calmer eye than the base mesh, a little more brow and jaw
REST = ex('eye-*-slit', .10) + ex('eyebrows-*-down', .22) + both('eyes/*-eye-scale-decr', .12) + [('nose/nose-scale-vert-incr', .12), ('chin/chin-width-incr', .15)]
SHAPES = [
    [('head/head-oval', .35), ('mouth/mouth-scale-horiz-decr', .15)],
    [('head/head-square', .55), ('chin/chin-width-incr', .5), ('chin/chin-prominent-incr', .35), ('nose/nose-width2-incr', .3), ('nose/nose-hump-incr', .5), ('eyebrows/eyebrows-trans-down', .35)] + both('cheek/*-cheek-bones-incr', .3),
    [('head/head-round', .55), ('nose/nose-scale-horiz-incr', .45), ('nose/nose-flaring-incr', .5), ('nose/nose-point-width-incr', .5), ('mouth/mouth-upperlip-volume-incr', .55), ('mouth/mouth-lowerlip-volume-incr', .6), ('nose/nose-greek-decr', .4)] + both('cheek/*-cheek-volume-incr', .5),
    [('head/head-rectangular', .5), ('nose/nose-scale-depth-incr', .5), ('nose/nose-hump-incr', .8), ('nose/nose-point-down', .4), ('nose/nose-width1-decr', .4), ('chin/chin-height-incr', .45), ('mouth/mouth-upperlip-volume-decr', .5)] + both('cheek/*-cheek-inner-decr', .6) + both('cheek/*-cheek-volume-decr', .6),
    [('head/head-triangular', .35), ('nose/nose-point-up', .4), ('nose/nose-scale-vert-decr', .4), ('chin/chin-cleft-incr', .6), ('chin/chin-prominent-incr', .4), ('mouth/mouth-scale-horiz-incr', .4), ('eyebrows/eyebrows-angle-up', .4)] + both('cheek/*-cheek-bones-incr', .5),
    [('head/head-fat-incr', .45), ('head/head-oval', .3), ('nose/nose-scale-horiz-incr', .3), ('nose/nose-curve-convex', .5), ('chin/chin-prominent-decr', .3), ('mouth/mouth-lowerlip-volume-incr', .4), ('eyebrows/eyebrows-angle-down', .4)] + both('eyes/*-eye-bag-incr', .5),
]
FEEL = {  # 0 delight, mouth open; 1 effort, teeth set; 2 eyes shut
    'joy': ex('mouth-open', .62) + ex('mouth-corner-puller', .95) + ex('mouth-upward-retraction', .45) + ex('eye-*-slit', .22) + ex('eyebrows-*-up', .45) + both('cheek/*-cheek-trans-up', .35),
    'grit': ex('mouth-part-later', .42) + ex('mouth-retraction', .95) + ex('mouth-upward-retraction', .40) + ex('eye-*-slit', .38) + ex('eyebrows-*-down', .75) + ex('nose-compression', .5),
    'shut': ex('eye-*-closure', 1.12),
}
def offs(lst, n, S):
    d = np.zeros((n, 3))
    for p, w in lst: target(d, p, w)
    return np.stack([d[:, 0], -d[:, 2], d[:, 1]], 1) * .1 * S

def teeth(which, n, g):  # the mouth's own small movements: show the upper teeth in a laugh, keep the tongue in
    d = np.zeros((n, 3)); d[g['helper-tongue'], 1] += .007 if which == 'rest' else 0
    if which == 'joy': d[g['helper-upper-teeth'], 2] -= .0036; d[g['helper-upper-teeth'], 1] -= .001; d[g['helper-tongue'], 2] -= .004
    return d
