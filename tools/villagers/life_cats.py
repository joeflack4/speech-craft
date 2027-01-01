"""The four lifelike cat people of the test room, and how to make their files:

    python tools/villagers/life_cats.py [--out folder] [cat-girl cat-woman cat-boy cat-man]

They are invented. Everybody is written fully dressed (see make.py), in clothes cut by life_wear.py.
"""
import os
import sys
import zlib

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import life_body as body
import life_fur as fur
import life_wear as cloth
import mh
import paint
import people
import wear
from life_body import noise3
from life_fur import mix, unit
from life_wear import dyed, long_folds, ridges, seam, stitch
from life_thin import thin
from make import OUT
from paint import rgb
from wear import joint, smooth


def skin(p, coat, skins, tint, arms=True, deep=0.75, ruff=0.0, temple=1.0, **painting):
    """The skin that shows, painted, with its pelt."""
    seen = people.opening(p, deep, arms)
    s = p.skin_part([], seen, None)
    h = fur.head_at(p, s.points)
    face_ = smooth(h[:, 2], -0.9, -0.5) * smooth(h[:, 1], -1.5, -1.2) * smooth(0.6 - h[:, 1], 0, 0.2)
    thin(s, 9000, 0.35 + 6 * face_, [s.morphs[m] for m in ('jaw', 'blink', 'smile', 'round')])
    hair, _ = scalp(p, s)
    fur.pelt(p, s, coat, ruff, temple, scalp=hair)
    wear.skin_look(s, skins, tint, (fur.skin_paint(p, coat, **painting),), 0.03, (1024, 1536))
    s.look['quality'] = 86
    return s


def fur_look(root=0.55, name='fur'):
    """`root`: how bright a hair is at its foot beside its tip."""
    return {'name': name, 'extras': {'root': root}}


def sleeve_cut(p, share, side, past=0.0):
    """The plane that ends a sleeve, at a share of the forearm."""
    a, b = joint(p, f'lowerarm01.{side}'), joint(p, f'wrist.{side}')
    s = 1 if side == 'L' else -1
    return a + (b - a) * share, unit(a - b), lambda q: (q[:, 0] * s > 1.2 * p.build) & (q[:, 1] < joint(p, 'upperarm01.L')[1] - 0.6 * p.k)


def sleeveless(p):
    """The body, and as much of the arms as an armhole is cut from."""
    l, r = joint(p, 'upperarm01.L'), joint(p, 'upperarm01.R')
    return lambda q, b: (b == 2) | (b == 0) & (np.minimum(np.linalg.norm(q - l, axis=1), np.linalg.norm(q - r, axis=1)) < 1.3 * p.build)


def rolled(p, bolt, over, share, colour, width=0.5, fat=0.06, seed=3):
    """A sleeve rolled up: three soft turns."""
    for side in 'LR':
        a, b = joint(p, f'lowerarm01.{side}'), joint(p, f'wrist.{side}')
        d = unit(b - a)
        at = a + (b - a) * share
        hs = np.linspace(-width / 2, width / 2, 9)
        line = at + np.outer(hs, d)
        front = unit(np.array([0, 0, 1.0]) - d * d[2])
        sd = np.cross(d, front)
        an = np.linspace(0, 2 * np.pi, 17)
        r = np.array([wear.rays(c, np.outer(np.sin(an), sd) - np.outer(np.cos(an), front), over) for c in line])
        r = np.where((r > 0.1) & (r < 0.9), r, np.median(r[(r > 0.1) & (r < 0.9)]))
        r = np.full_like(r, 1) * (r.mean(0) * 0.5 + r.mean() * 0.5) + fat * (0.6 + 0.9 * np.abs(np.sin(np.linspace(0.25, 2.9, 9) * 1.5)))[:, None]
        r += 0.018 * np.sin(an * 3 + hs[:, None] * 6)
        r[:, -1] = r[:, 0]
        dye = dyed(colour, seed)

        def put(u, v, x, y, q):
            turn = np.abs(((v * 3 + 0.12 * np.sin(u * 12.56)) % 1) - 0.5) * 2
            return dye(x, y, q) * (1 - 0.35 * smooth(turn, 0.75, 1))[..., None], 0.04 * np.sqrt(np.clip(1 - turn ** 2, 0, 1)) + 0.012 * noise3(q, 5, seed)
        cloth.around_band(p, bolt, 'cuff', 'linen', line, r, put, over, sides=17, thick=0.05)


# A child's head is large beside the rest.
HEAD = {'head/head-scale-horiz-incr': 0.25, 'head/head-scale-vert-incr': 0.2, 'head/head-scale-depth-incr': 0.25, 'neck/neck-scale-horiz-decr': 0.3, 'neck/neck-scale-depth-decr': 0.3}


# ---- Sorrel, or Isolde: the scout who leads the night watch

def woman():
    """A tortoiseshell. A moss-green working dress laced in front, a waxed half apron, rolled linen sleeves, a madder kerchief,
    boots, and on her belt the small lantern of the night watch."""
    p = body.Cat('life-cat-woman', dict(
        gender='female', years=26, races={'caucasian': 0.4, 'african': 0.35, 'asian': 0.25}, muscle=0.52, weight=0.47, height=0.55, proportions=0.7, tall=1.7, arms=(11, 3, 20), astride=1.6,
        mood={'mouth-corner-puller': 0.42, 'eyebrows-*-up': 0.1, 'eyebrows-*-inner-up': 0.3}, shape=[body.bridge(1.0), body.muzzle(0.8)],
        details={'nose/nose-width1-incr': 0.55, 'nose/nose-width2-incr': 0.35, 'nose/nose-hump-decr': 0.5, 'nose/nose-scale-vert-decr': 0.3, 'nose/nose-point-up': 0.2,
                 'eyes/*eye-corner2-up': 0.8, 'eyes/*eye-scale-incr': 0.7, 'eyes/*eye-trans-out': 0.25, 'cheek/*cheek-bones-incr': 0.4, 'cheek/*cheek-volume-incr': 0.25, 'head/head-invertedtriangular': 0.45, 'chin/chin-width-decr': 0.35, 'head/head-scale-horiz-decr': 0.1, 'mouth/mouth-scale-horiz-incr': 0.15,
                 'armslegs/*upperarm-fat-decr': 0.5, 'armslegs/*upperarm-shoulder-muscle-decr': 0.6, 'torso/torso-scale-horiz-decr': 0.2}))
    coat = fur.tortoiseshell(0x2e221d, 0xa8602f, 0xe9d8bd)
    pelt = fur_look(0.6)
    bolt = cloth.Bolt()
    moss, oat, bark, madder, wax = 0x5d6840, 0xd9ccb0, 0x4a3a30, 0x9a4632, 0xa8874f
    neck, hip = joint(p, 'neck01'), joint(p, 'upperleg01.L')[1]
    waist = joint(p, 'spine04')[1] + 0.35

    # Thick stockings, all the way up.
    def legs_paint(tag, a, x, s, q):
        k = dyed(bark, 1)(a, x, q)
        rib = 0.5 + 0.5 * np.cos(a * 30)
        return k * (0.85 + 0.15 * rib)[..., None], 0.012 * rib
    legs = cloth.sewn(p, bolt, 'stockings', 'knit', lambda q, b: (b == 1) | (b == 2), lambda q, n, b: np.full(len(q), 0.05), legs_paint,
                      hem=[((0, joint(p, 'foot.L')[1] + 0.3, 0), (0, 1, 0)), ((0, waist - 0.2, 0), (0, -1, 0))], relax=3, sub=False, fine=0.45)

    # The shirt: what shows of it.
    linen = dyed(oat, 7, 0.05, 0.06)
    arm_l = np.linalg.norm(joint(p, 'lowerarm01.L') - joint(p, 'upperarm01.L')) + 0.2

    def shirt_paint(tag, a, x, s, q):
        c = linen(a, x, q)
        if tag.startswith('arm'):
            amp = 0.25 + 0.75 * np.exp(-((s - arm_l) / 0.9) ** 2)
            h = ridges(a, s, 3, 1.5) * amp
            z = 0.1 * h + seam(a * 0.5 - 0.1)
        else:
            h = long_folds(a, s, 4, 9) * 0.5
            z = 0.05 * h + seam((a) * 0.9)
        return c * (0.82 + 0.3 * h)[..., None], z
    def shirt_loose(q, n, b):
        t = smooth(joint(p, 'upperarm01.L')[1] - q[:, 1], 0, 2.6)
        return np.where(b == 0, 0.06 + 0.14 * t, 0.04)
    shirt = cloth.sewn(p, bolt, 'shirt', 'linen', lambda q, b: (b == 0) | ((b == 2) & (q[:, 1] > neck[1] - 2.5)), shirt_loose, shirt_paint,
                       hem=[sleeve_cut(p, 0.4, 'L'), sleeve_cut(p, 0.4, 'R'), ((0, neck[1] - 0.02, neck[2]), (0, -1, -0.42))], relax=6)
    rolled(p, bolt, [shirt], 0.36, oat)

    # The dress: a bodice laced in front, and a full skirt to the calf.
    wool = dyed(moss, 11, 0.07, 0.16)

    def bodice_paint(tag, a, x, s, q):
        c = wool(a, x, q)
        front = np.abs(a) - np.pi  # 0 in the middle of the front
        across = np.abs(q[..., 0])
        in_front = q[..., 2] > 0.3
        h = ridges(a * 0.6, s, 12, 0.8) * smooth(-q[..., 1] + waist + 1.2, 0, 1.1)
        side = np.minimum(np.abs(np.abs(a) - 1.35), 9) * 1.1
        princess = np.where(in_front, np.abs(across - 0.62), 9)
        z = 0.06 * h + seam(side) + seam(princess)
        st = np.maximum(stitch(side, q[..., 1]), stitch(princess, q[..., 1]))
        slit = np.where(in_front, across, 9)
        c = c * (0.85 + 0.25 * h)[..., None]
        c = mix(c, rgb(oat) * 0.8, smooth(0.10 - slit, 0, 0.03) * (q[..., 1] > waist + 0.35))
        z = z - 0.03 * smooth(0.11 - slit, 0, 0.03) + 0.03 * np.exp(-((slit - 0.17) / 0.05) ** 2)
        st = np.maximum(st, stitch(np.abs(slit - 0.13), q[..., 1]))
        return mix(c, rgb(0xcdbb8a), st * 0.55), z + 0.008 * st
    bodice = cloth.sewn(p, bolt, 'bodice', 'wool', sleeveless(p), lambda q, n, b: np.full(len(q), 0.17), bodice_paint,
                        hem=[((0, waist - 0.28, 0), (0, 1, 0)), ((0, neck[1] - 0.16, neck[2]), (0, -1, -0.5)), (cloth.armhole(p, 'L'), None), (cloth.armhole(p, 'R'), None)], relax=40, least=0.14)

    def skirt_paint(u, v, x, y, q):
        c = wool(x, y, q)
        a = u * 2 * np.pi
        h = long_folds(a, y, 14, 9) * (0.3 + 0.7 * v)
        up = y.max() - y
        # A woven band near the hem: two lines and a row of small waves, like the river.
        band = smooth(up, 0.36, 0.38) * smooth(0.86 - up, 0, 0.02)
        river = smooth(0.05 - np.abs(up - 0.61 - 0.09 * np.sin(x * 2 * np.pi / 0.42)), 0, 0.02)
        lines = np.maximum(smooth(0.03 - np.abs(up - 0.4), 0, 0.01), smooth(0.03 - np.abs(up - 0.82), 0, 0.01))
        c = mix(c, rgb(madder) * (1 + 0.1 * noise3(q, 9, 5))[..., None], band * 0.95)
        c = mix(c, rgb(0xd9bd78), np.maximum(river, lines) * band)
        mud = smooth(0.9 - up + 0.5 * noise3(q, 1.6, 6), 0, 1.1) * 0.35
        c = mix(c, rgb(0x6b5a44), mud)
        # A mend on the left knee, in another wool.
        px, py = (u - 0.085) * x.max(), y - y.max() * 0.53
        patch = smooth(0.42 - np.maximum(np.abs(px + 0.05 * py), np.abs(py) * 0.86), 0, 0.02)
        edge = np.abs(np.maximum(np.abs(px + 0.05 * py), np.abs(py) * 0.86) - 0.38)
        c = mix(c, dyed(0x74603c, 8)(x, y, q), patch)
        st = stitch(edge, px + py, 0.09, 0.0) * patch
        c = mix(c, rgb(0xd9ccb0), st * 0.9)
        return c * (0.8 + 0.3 * h)[..., None], 0.05 * h + 0.014 * patch + 0.01 * (band + st) + 0.02 * np.exp(-((up - 0.16) / 0.03) ** 2) * -1
    shape = people.tights(p)
    dress = cloth.skirt(p, bolt, [shape], waist, joint(p, 'foot.L')[1] + 1.55, 0.55, skirt_paint, folds=(9, 0.13))

    # The half apron, of waxed cloth, cracked pale where it folds.
    apron(p, bolt, dress, waist + 0.12, hip - 2.3, 1.25, wax)
    b1 = cloth.belt(p, bolt, [dress, bodice, *[q for q in p.parts if q.name == 'apron']], waist + 0.05, colour=0x54351f, half=0.19)
    buckle(p, b1, 0xb08d4a)
    lantern(p, bolt, b1, 0.95)
    pouch(p, bolt, b1, -1.0, 0x6d4527)
    lacing(p, bodice, [waist + 0.55, neck[1] - 1.05], 0x8a6a42)
    kerchief(p, bolt, [shirt, bodice], madder)
    boots_ = cloth.boots(p, bolt, 2.35, 0x4d3222, [legs])

    s = skin(p, coat, {'young_african_female/young_darkskinned_female_diffuse.png': 0.4, 'young_caucasian_female/young_lightskinned_female_diffuse.png': 0.6}, (1.07, 1.0, 0.94))
    fur.pelt_shells(p, s, pelt)
    fur.eyes(p, 0x6f8a3c, 0xd29a34, big=1.18, slit=0.52)
    fur.face(p, 0x2c1a12, 'eyebrow001', 'eyelashes02')
    fur.ears(p, s, coat, pelt, 0xc98f78, tall=1.15, wide_=0.46, pale=0xe3cfb0)
    tail(p, bolt, coat, pelt, 'wool', wool, shape)
    hair_woman(p, s, coat)
    cloth.finish(p, bolt)
    return p


def tail(p, bolt, coat, pelt, kind, dye, shape, height=0.5, **more):
    """The tail, and the short sleeve in the back of the clothes that it comes out of."""
    y = joint(p, 'spine05')[1] + height * p.k
    q = shape.points
    back = q[(np.abs(q[:, 0]) < 0.15) & (np.abs(q[:, 1] - y) < 0.2)][:, 2].min()
    t = fur.tail(p, coat, pelt, height=height * p.k, back=back, **more)

    def put(u, v, x, y, q):
        return dye(x, y, q) * (1 - 0.25 * smooth(v, 0.8, 0.9))[..., None], 0.02 * long_folds(u * 6.28, y, 3, 9) - 0.03 * np.exp(-((v - 0.8) / 0.04) ** 2)
    cloth.tail_sleeve(p, bolt, t, kind, put, None, long=0.55 * p.k)
    return t


def hair_woman(p, s, coat):
    """Thick hair to the shoulders, parted at one side and swept back behind the ears, with two thin plaits."""
    r = np.random.default_rng(12)
    skull = fur.Skull(p, [s, *[q for q in p.parts if q.name == 'kerchief']], 2)
    z = p.head_size
    share, _ = scalp(p, s)

    def field(roots):
        side = np.sign(roots[:, 0] - 0.2 * z + 0.04 * r.normal(size=len(roots)))
        g0 = fur.head_at(p, roots)
        ahead = smooth(g0[:, 2], -0.95, -0.3)
        wave = r.random(len(roots)) * 6

        def go(at, t, n):
            g = fur.head_at(p, at)
            # Up and back from the forehead, then down the sides.
            turn = smooth(t, 0.0, 0.4)
            out = np.stack([side * (0.75 - 0.35 * turn + 0.9 * ahead * (1 - t)), (0.45 - 1.55 * turn) * np.ones(len(at)), (-1.0 * (1 - turn) - 0.1 * turn) * (0.5 + 0.5 * ahead)], 1)
            low = smooth(-g[:, 1], -0.5, 0.25)[:, None]
            # Waves, and the ends turn in.
            fall = np.stack([0.1 * np.sin(t * 7 + wave) - 0.16 * np.sign(at[:, 0]), np.full(len(at), -1.0), 0.16 * np.sin(t * 6 + wave) - 0.02], 1)
            return out * (1 - low) + fall * low
        return go
    for count, width, lift, low, high, columns, where in ((250, 0.36, 0.06, 1.6, 1.75, (3, 4), share), (340, 0.28, 0.13, 1.55, 1.8, (2, 8), share), (190, 0.17, 0.14, 1.4, 1.85, (1, 8), share)):
        roots = fur.roots_on(p, s, where, count, r)
        h = fur.head_at(p, roots)
        c = coat(h, 'hair')
        # All to about the same line, whatever height it starts from.
        length = z * (0.5 + smooth(h[:, 1], -0.7, 0.8) * (low - 0.5) + (high - low) * r.random(count))
        fur.lay(p, skull, roots, field(roots), length, lift * (0.6 + 0.8 * r.random(count)), width, c * 0.72, c * (1.1 + 0.25 * r.random((count, 1))), r, segs=7, bump=0.9, cling=0.4, loose=fur.hanging(p), stiff=0.15, taper=0.55, columns=columns, jitter=0.07)


def scalp(p, s, low=0.0):
    """Where hair grows on the head (0 to 1 for each point of the skin), and how far over the forehead it starts."""
    h = fur.head_at(p, s.points)
    a = np.abs(np.arctan2(h[:, 0], h[:, 2] + 0.95))
    line = np.interp(a, [0, 0.4, 0.75, 1.0, 1.25, 1.5, 1.9, 2.4, 3.2], [0.64, 0.6, 0.45, 0.2, -0.12, -0.42, -0.5, -0.62, -0.72]) + low + 0.05 * noise3(h, 2.5, 8)
    on = smooth(h[:, 1] - line, -0.03, 0.12)
    head = np.array([p.rig.names[i].startswith(('head', 'neck', 'temporalis', 'special')) for i in s.weights[:, :len(p.rig.names)].argmax(1)])
    return on * head, line


# ---- Corin, or Bram: who makes saddles and boats, or is the ferryman

def man():
    """A smoke: nearly black, silver at the roots, with a ruff along the jaw. A slate fisherman's jersey in cables, high waxed
    trousers on braces, tall boots, and a coil of ferry rope over the shoulder."""
    p = body.Cat('life-cat-man', dict(
        gender='male', years=36, races={'african': 0.75, 'caucasian': 0.25}, muscle=0.66, weight=0.54, height=0.6, proportions=0.65, tall=1.82, arms=(13, 3, 20), astride=2.0,
        mood={'mouth-corner-puller': 0.5, 'eyebrows-*-inner-up': 0.6, 'eyebrows-*-up': 0.3}, shape=[body.bridge(1.1), body.muzzle(0.9)],
        details={'nose/nose-width1-incr': 0.5, 'nose/nose-width2-incr': 0.2, 'nose/nose-hump-decr': 0.4, 'nose/nose-scale-horiz-decr': 0.25, 'eyes/*eye-corner2-up': 0.6, 'eyes/*eye-scale-incr': 0.8, 'eyes/*eye-height2-incr': 0.3, 'eyes/*eye-trans-out': 0.2,
                 'cheek/*cheek-bones-incr': 0.4, 'head/head-invertedtriangular': 0.25, 'mouth/mouth-scale-vert-decr': 0.25}))
    coat = fur.smoke(0x35343b, 0xb9b7ba)
    pelt = fur_look(1.15)
    bolt = cloth.Bolt()
    slate, wax, oat = 0x55687a, 0xa07a42, 0xcfc3a8
    neck, waist = joint(p, 'neck01'), joint(p, 'spine04')[1]
    arm_l = np.linalg.norm(joint(p, 'lowerarm01.L') - joint(p, 'upperarm01.L')) + 0.2
    wool, duck = dyed(slate, 31, 0.07, 0.1), dyed(wax, 35, 0.08, 0.1)

    def jersey_paint(tag, a, x, s, q):
        c = wool(a, x, q)
        if tag.startswith('arm'):
            across, h = np.abs(np.abs(a) - np.pi) * 0.7, ridges(a, s, 36, 1.3) * (0.2 + 0.8 * np.exp(-((s - arm_l) / 0.9) ** 2))
            cable = [(0.0, 0.16)]
        else:
            across, h = np.abs(q[..., 0]), ridges(a, s, 37, 0.7) * 0.4
            cable = [(0.0, 0.2), (0.62, 0.17), (1.12, 0.14)]
        z, dark = 0.07 * h, 0 * x
        for at, w in cable:  # two ropes of stitches that cross over each other
            d = (across - at) / w
            t = s * 2 * np.pi / 0.8 + at * 9
            on = np.abs(d) < 1.25
            one, two = np.exp(-((d - 0.5 * np.sin(t)) / 0.36) ** 2) * (1.0 + 0.25 * np.cos(t)), np.exp(-((d + 0.5 * np.sin(t)) / 0.36) ** 2) * (1.0 - 0.25 * np.cos(t))
            z = z + 0.06 * np.maximum(one, two) * on
            dark = np.maximum(dark, on * (1 - np.clip(np.maximum(one, two) * 1.5, 0, 1)))
        return c * (0.88 + 0.2 * h - 0.28 * dark)[..., None], z
    jersey = cloth.sewn(p, bolt, 'shirt', 'knit', lambda q, b: (b == 0) | (b == 2), lambda q, n, b: np.where(b == 0, 0.12, 0.07), jersey_paint,
                        hem=[sleeve_cut(p, 0.55, 'L'), sleeve_cut(p, 0.55, 'R'), ((0, neck[1] + 0.05, neck[2]), (0, -1, -0.3)), ((0, neck[1] - 2.3, 0), (0, 1, 0), lambda q: np.abs(q[:, 0]) < 1.3 * p.build)], relax=10, least=0.06)

    def rib(u, v, x, y, q):
        r = 0.5 + 0.5 * np.cos(u * np.pi * 2 * 34)
        return wool(x, y, q) * (0.72 + 0.3 * r)[..., None], 0.05 * r
    cuffs(p, bolt, [jersey], 0.53, rib)
    collar(p, bolt, [jersey], rib)

    def duck_paint(tag, a, x, s, q):
        c = duck(a, x, q)
        knee = np.linalg.norm(joint(p, 'lowerleg01.L') - joint(p, 'upperleg01.L')) + 0.9
        if tag.startswith('leg'):
            h = ridges(a, s, 38, 1.1) * (0.3 + 0.7 * np.exp(-((s - knee) / 0.8) ** 2) + 0.6 * smooth(s, knee + 1.6, knee + 3))
            side = np.minimum(np.abs(np.abs(a) - 1.57), 9) * 0.8
        else:
            h = ridges(a, s, 39, 0.8) * 0.5
            side = np.where(q[..., 2] > 0, np.abs(q[..., 0]), 9)
        st = stitch(side, s, 0.06, 0.06)
        c = mix(c, rgb(0xd6bd86), smooth(h, 0.55, 0.95) * 0.3)
        wet = smooth(s - knee - 1.0 + 0.5 * noise3(q, 1.5, 40), 0, 1.4) * 0.35 if tag.startswith('leg') else 0 * x
        c = mix(c, rgb(0x5d4528), wet)
        return mix(c * (0.84 + 0.26 * h)[..., None], rgb(0xe2cf9c), st * 0.7), 0.1 * h + seam(side)
    boot = 2.9
    brown = dyed(0x4f4238, 41, 0.07, 0.08)
    duck, leather_duck = brown, duck
    trousers = cloth.sewn(p, bolt, 'trousers', 'wool', lambda q, b: (b == 1) | (b == 2), lambda q, n, b: np.where(b == 1, 0.2, 0.12), duck_paint,
                          hem=[((0, joint(p, 'foot.L')[1] + boot - 0.5, 0), (0, 1, 0)), ((0, waist - 0.1, 0), (0, -1, 0))], relax=20, least=0.1, fine=0.8)
    shape = people.tights(p)

    def jerkin_paint(tag, a, x, s, q):
        h = 0.6 * ridges(a * 0.6, s, 42, 0.7)
        f = np.where(q[..., 2] > 0, q[..., 0] - 0.16, 9)
        side = np.abs(np.abs(a) - 1.4) * 1.2
        yoke = np.abs(q[..., 1] - neck[1] + 1.5 + 0.12 * np.cos(a * 2))
        st = np.maximum(np.maximum(stitch(side, s, 0.06), stitch(yoke, a * 1.3, 0.06)), stitch(np.abs(f + 0.1), s, 0.06, 0.0))
        n = 0.07 * noise3(q, 6, 43) + 0.05 * noise3(q, 25, 44)
        c = leather_duck(a, x, q) * (1 + n)[..., None]
        c = mix(c, rgb(0xd6bd86), smooth(h, 0.4, 0.62) * 0.3)
        c = mix(c, rgb(0x5d4528), smooth(noise3(q, 0.9, 45), 0.15, 0.9) * 0.35)
        over_ = np.exp(-(f / 0.02) ** 2)
        return mix(c * (0.86 + 0.24 * h)[..., None] * (1 - 0.45 * over_)[..., None], rgb(0xe6d3a2), st * 0.75), 0.06 * h + seam(side) + 0.02 * smooth(-f, 0, 0.02) + 0.012 * smooth(1.5 - neck[1] + q[..., 1], 0, 0.02) * 0
    jerkin = cloth.sewn(p, bolt, 'bodice', 'waxed', sleeveless(p), lambda q, n, b: np.full(len(q), 0.25), jerkin_paint,
                        hem=[((0, waist - 0.25, 0), (0, 1, 0)), ((0, neck[1] - 0.2, neck[2]), (0, -1, -0.65)), (cloth.armhole(p, 'L', low=1.05), None), (cloth.armhole(p, 'R', low=1.05), None)], relax=30, least=0.22)

    def jerkin_skirt(u, v, x, y, q):
        h = long_folds(u * 2 * np.pi, y, 46, 8) * (0.35 + 0.65 * v)
        d = np.minimum(u, 1 - u) * x.max() - 0.16 * (u < 0.5)
        up = y.max() - y
        n = 0.07 * noise3(q, 6, 43) + 0.05 * noise3(q, 25, 44)
        c = leather_duck(x, y, q) * (1 + n)[..., None]
        c = mix(c, rgb(0x5d4528), smooth(0.7 - up + 0.4 * noise3(q, 2, 47), 0, 0.9) * 0.4)
        st = stitch(np.abs(up - 0.14), x, 0.06, 0.0)
        for m in (0.17, 0.83):  # pockets with flaps
            e = np.maximum(np.abs(u - m) * x.max() - 0.5, np.abs(v - 0.42) * y.max() - 0.2)
            st = np.maximum(st, stitch(-e, x + y, 0.06, 0.05) * (e < 0))
            c = c * (1 - 0.35 * np.exp(-(e / 0.02) ** 2))[..., None]
        return mix(c * (0.82 + 0.28 * h)[..., None], rgb(0xe6d3a2), st * 0.75), 0.05 * h - 0.02 * np.exp(-((up - 0.17) / 0.03) ** 2)
    lower = cloth.skirt(p, bolt, [shape, trousers], waist + 0.12, joint(p, 'upperleg01.L')[1] - 1.75, 0.3, jerkin_skirt, kind='waxed', folds=(8, 0.1), rows=11, cols=65, lift=0.1)
    toggles(p, bolt, [jerkin], np.linspace(waist + 0.65, neck[1] - 1.05, 4))
    b1 = cloth.belt(p, bolt, [jerkin, lower], waist + 0.1, colour=0x5b3a22, half=0.24)
    buckle(p, b1, 0x9c9a92, 0.25)
    pouch(p, bolt, b1, -1.15, 0x6b4a2c, (0.4, 0.5, 0.2))
    awls(p, bolt, b1, 0.85)
    coil(p, bolt, [jersey, jerkin], 0xc9b283)
    legs = type('T', (), {'points': shape.points, 'tris': shape.tris[(shape.points[shape.tris][:, :, 1] < joint(p, 'lowerleg01.L')[1]).all(1)]})()
    legs.weights = shape.weights
    cloth.boots(p, bolt, boot, 0x3d2c22, [legs], loose=0.24)

    s = skin(p, coat, {'middleage_african_male/middleage_darkskinned_male_diffuse.png': 0.8, 'young_caucasian_male/young_lightskinned_male_diffuse.png': 0.2}, (1.05, 0.98, 0.94), ruff=1.0, nose=(0.72, 0.64, 0.64))
    fur.pelt_shells(p, s, pelt)
    fur.eyes(p, 0x9a7c3c, 0xd0ae62, big=1.16, slit=0.52)
    fur.face(p, 0x17151a, 'eyebrow012', 'eyelashes01')
    fur.ears(p, s, coat, pelt, 0x8d6258, tall=1.1, wide_=0.48, el=0.84, pale=0xb8b3b0, seed=8)
    tail(p, bolt, coat, pelt, 'waxed', leather_duck, shape, long=8.6, thick=0.38, fluff=0.15, bush=1.15)
    hair_man(p, s, coat)
    cloth.finish(p, bolt)
    return p


def hair_man(p, s, coat):
    """A mane, combed back and tied low, and a short beard that runs into the ruff."""
    r = np.random.default_rng(22)
    z = p.head_size
    skull = fur.Skull(p, [s], 1)
    share, _ = scalp(p, s)
    tie = skull.c + np.array([0, -0.42, -1.0]) * z
    silver = rgb(0xc4c2c6)

    def back(at, t, n):
        to = tie - at
        return unit(to) * (0.5 + 1.1 * t) + np.stack([0.12 * np.sign(at[:, 0]), np.full(len(at), 0.55 * (1 - t) ** 2), np.full(len(at), -0.6 * (1 - t))], 1)
    for count, width, lift, far, columns in ((300, 0.34, 0.06, 1.0, (3, 4)), (360, 0.26, 0.12, 1.0, (2, 8)), (120, 0.14, 0.14, 0.97, (1, 8))):
        roots = fur.roots_on(p, s, share, count, r)
        h = fur.head_at(p, roots)
        c = coat(h, 'hair')
        length = np.linalg.norm(roots - tie, axis=1) * 1.13 * far
        # Silver shows at the roots and in a few whole locks.
        grey = (r.random(count) < 0.13)[:, None]
        tip = np.where(grey, silver * 0.8, c * (1.15 + 0.3 * r.random((count, 1))))
        fur.lay(p, skull, roots, back, length, lift * (0.6 + 0.8 * r.random(count)), width, mix(c, silver, np.full(count, 0.4)), tip, r, segs=7, bump=0.5, cling=0.5, stiff=0.1, taper=0.35, columns=columns, jitter=0.06)
    # The tail of hair below the tie.
    put = [(tie + r.normal(0, 0.07, 3) * [1, 0.5, 0.6], unit(np.array([r.normal(0, 0.16), -1, -0.22 + r.normal(0, 0.12)])), (1.0 + 0.6 * r.random()) * z) for _ in range(42)]
    q = fur.ribbons(p, put, 0.24 * z, coat(np.array([[0.0, 0, 0]]), 'hair')[0] * 1.2, 'head', r, np.array([0, 0.1, -1.0]), bend=0.12, columns=(2, 8))
    q.weights = cloth.wide(p, fur.hanging(p)(q.points))
    a = np.linspace(0, 2 * np.pi, 13)
    ring = tie + np.stack([np.cos(a) * 0.17, 0.02 * np.sin(a), np.sin(a) * 0.13 - 0.02], 1)
    ring[-1] = ring[0]
    q, f, u = wear.tube(ring, 0.055, 6)
    cloth.thing(p, None, 'cord', 'cord', q, f, u, 'head', 0x8a5a33)
    beard(p, s, coat, r)


def beard(p, s, coat, r):
    z = p.head_size
    on = wear.beard_region(p, s, 0.0) * (s.points[:, 2] > joint(p, 'eye.L')[2] - 0.75)
    eye, m = wear.face_region(p, s)
    roots_n = 900
    s.tint = s.tint * (1 - 0.45 * np.clip(on, 0, 1))[:, None]
    tri = s.points[s.tris]
    k = on[s.tris].mean(1) * np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    pick = r.choice(len(tri), roots_n, p=k / k.sum())
    b = r.dirichlet([1, 1, 1], roots_n)
    at = (tri[pick] * b[..., None]).sum(1)
    n = unit((s.normal[s.tris[pick]] * b[..., None]).sum(1))
    lip = (np.abs(at[:, 0]) < 0.38 * z) & (at[:, 1] > m[1] + 0.03)
    way = np.where(lip[:, None], np.stack([np.sign(at[:, 0]) * 1.2, np.full(roots_n, -0.5), 0.1 * at[:, 0] ** 0], 1), np.stack([-at[:, 0] * 0.5, np.full(roots_n, -1.0), np.full(roots_n, -0.05)], 1))
    put = []
    for i in range(roots_n):
        d = unit(way[i] + r.normal(0, 0.2, 3))
        d = unit(d - n[i] * min(0, d @ n[i]) + n[i] * 0.22)
        put.append((at[i] - n[i] * 0.01, d, z * (0.14 if lip[i] else 0.2 + 0.1 * r.random())))
    c = coat(np.array([[0.0, 0, 0]]), 'hair')[0]
    q = fur.ribbons(p, put, 0.085 * z, c * 1.15, 'head', r, np.array([0, 0.0, 1.0]), bend=0.12, rows=(0, 0.5, 1), facings=n)
    root = np.repeat(s.tris[pick, b.argmax(1)], 6)
    q.weights = cloth.wide(p, s.weights[root])
    q.morphs = {k: d[root] for k, d in s.morphs.items()}


# ---- Pella, or Minna: who finds things, climbs things and keeps a list of the birds

def girl():
    """A brown tabby. A woollen dress made of patches over thick striped leggings, two short plaits, small boots, and a satchel
    with a jay's feather for the list of birds."""
    p = body.Cat('life-cat-girl', dict(
        gender='female', years=8, races={'caucasian': 0.5, 'asian': 0.5}, height=0.5, weight=0.42, tall=1.3, arms=(13, 3, 20), astride=1.0,
        mood={'mouth-corner-puller': 0.35, 'eyebrows-*-up': 0.25, 'eyebrows-*-inner-up': 0.25}, shape=[body.bridge(0.5), body.muzzle(0.25)],
        details={**HEAD, 'head/head-round': 0.3, 'nose/nose-width1-incr': 0.25, 'nose/nose-scale-vert-decr': 0.35, 'nose/nose-scale-horiz-decr': 0.3, 'nose/nose-point-width-decr': 0.3, 'eyes/*eye-corner2-up': 0.45, 'eyes/*eye-scale-incr': 0.8, 'chin/chin-width-decr': 0.3, 'mouth/mouth-scale-horiz-decr': 0.15, 'torso/torso-scale-horiz-decr': 0.35, 'armslegs/*upperarm-fat-decr': 0.3}))
    coat = fur.tabby(0x9a7f5e, 0x3a2b20, 0xe8dcc4)
    pelt = fur_look(0.62)
    bolt = cloth.Bolt()
    madder, cream, slate = 0xa4512f, 0xe3d8bf, 0x4c5b68
    k = p.k
    neck = joint(p, 'neck01')
    waist = joint(p, 'spine04')[1] + 0.3 * k

    wool2 = dyed(slate, 51, 0.06, 0.05)

    def leggings_paint(tag, a, x, s, q):
        rib_ = 0.5 + 0.5 * np.cos(a * 24)
        band = smooth(np.sin(q[..., 1] * 2 * np.pi / 0.62), 0.2, 0.3)
        c = mix(wool2(a, x, q), dyed(0xb9a77c, 52)(a, x, q), band)
        h = ridges(a, s, 53, 1.3) * 0.5
        return c * (0.78 + 0.16 * rib_ + 0.16 * h)[..., None], 0.014 * rib_ + 0.05 * h
    legs = cloth.sewn(p, bolt, 'stockings', 'knit', lambda q, b: (b == 1) | (b == 2), lambda q, n, b: np.full(len(q), 0.06), leggings_paint,
                      hem=[((0, joint(p, 'foot.L')[1] + 0.25, 0), (0, 1, 0)), ((0, waist - 0.1, 0), (0, -1, 0))], relax=4, sub=False, fine=0.75)
    linen = dyed(cream, 54, 0.05, 0.05)
    arm_l = np.linalg.norm(joint(p, 'lowerarm01.L') - joint(p, 'upperarm01.L')) + 0.2

    def jersey_paint(tag, a, x, s, q):
        h = ridges(a, s, 55, 1.8) * (0.25 + 0.75 * np.exp(-((s - arm_l) / 0.7) ** 2)) if tag.startswith('arm') else 0.4 * ridges(a, s, 56, 1)
        return linen(a, x, q) * (0.82 + 0.3 * h)[..., None], 0.07 * h
    shirt = cloth.sewn(p, bolt, 'shirt', 'knit', lambda q, b: (b == 0) | ((b == 2) & (q[:, 1] > neck[1] - 2.1 * k)), lambda q, n, b: np.where(b == 0, 0.08, 0.035), jersey_paint,
                       hem=[sleeve_cut(p, 0.72, 'L'), sleeve_cut(p, 0.72, 'R'), ((0, neck[1] + 0.05, neck[2]), (0, -1, -0.35))], relax=6)

    def rib(u, v, x, y, q):
        r = 0.5 + 0.5 * np.cos(u * np.pi * 2 * 26)
        return linen(x, y, q) * (0.74 + 0.28 * r)[..., None], 0.04 * r
    cuffs(p, bolt, [shirt], 0.7, rib, fat=0.03)
    collar(p, bolt, [shirt], rib, tall=0.3, fat=0.05)

    shades = [dyed(h, 60 + i, 0.07, 0.1) for i, h in enumerate((madder, 0x8a3f2c, 0xb9803a, 0x76523a, 0x8d5a3f))]

    def patches(u, v, x, y, q, turns, tall):
        """Squares of cloth of many coats, sewn edge to edge; nobody measured them."""
        gy = v * tall + 0.14 * np.sin(u * 2 * np.pi * 2)
        row = np.floor(gy)
        gx = u * turns + 0.5 * (row % 2) + 0.07 * np.sin(gy * 5)
        col = np.floor(gx) % turns
        which = ((col * 7 + row * 3 + (col * row) % 5) % 5).astype(int)
        # Most of it is madder; the others are where it was mended.
        which = np.where((col * 5 + row * 11) % 3 == 0, which, 0)
        c = np.choose(which[..., None], [s(x, y, q) for s in shades])
        plaid = which == 2
        c = np.where(plaid[..., None], c * (1 - 0.25 * (np.sin(x * 40) > 0.4))[..., None] * (1 - 0.25 * (np.sin(y * 40) > 0.4))[..., None], c)
        dx, dy = np.minimum(gx % 1, 1 - gx % 1) * x.max() / turns, np.minimum(gy % 1, 1 - gy % 1) * y.max() / tall
        d = np.minimum(dx, dy)
        st = np.maximum(stitch(dx, y, 0.07, 0.045), stitch(dy, x, 0.07, 0.045))
        return c * (1 - 0.3 * np.exp(-(d / 0.02) ** 2))[..., None], st, seam(d)

    def bodice_paint(tag, a, x, s, q):
        u = (a + np.pi) / (2 * np.pi)
        top, low = neck[1], waist - 0.3
        v = np.clip((top - q[..., 1]) / (top - low), 0, 1)
        c, st, z = patches(u, v, x, s, q, 8, 3)
        h = 0.5 * ridges(a, s, 57, 0.9)
        return mix(c * (0.85 + 0.25 * h)[..., None], rgb(0xe3d3a6), st * 0.75), z + 0.05 * h
    bodice = cloth.sewn(p, bolt, 'bodice', 'wool', sleeveless(p), lambda q, n, b: np.full(len(q), 0.15), bodice_paint,
                        hem=[((0, waist - 0.28 * k, 0), (0, 1, 0)), ((0, neck[1] - 0.16, neck[2]), (0, -1, -0.5)), (cloth.armhole(p, 'L', low=1.1), None), (cloth.armhole(p, 'R', low=1.1), None)], relax=24, least=0.12)

    def skirt_paint(u, v, x, y, q):
        c, st, z = patches(u, v, x, y, q, 10, 3)
        h = long_folds(u * 2 * np.pi, y, 58, 11) * (0.4 + 0.6 * v)
        up = y.max() - y
        hem = smooth(0.34 - up, 0, 0.02)
        c = mix(c, dyed(slate, 59)(x, y, q), hem)
        cross = np.exp(-((np.abs((x % 0.16) - 0.08) - np.abs(up - 0.34) * 0.9) / 0.012) ** 2) * (np.abs(up - 0.34) < 0.08)
        return mix(c * (0.8 + 0.3 * h)[..., None], rgb(0xe3d3a6), np.maximum(st * 0.75 * (1 - hem), cross * 0.9)), z * (1 - hem) + 0.05 * h
    shape = people.tights(p)
    dress = cloth.skirt(p, bolt, [shape], waist, joint(p, 'lowerleg01.L')[1] - 0.25, 0.5, skirt_paint, folds=(10, 0.12), rows=15, cols=65, lift=0.08)
    sash(p, bolt, [dress, bodice], waist + 0.02, 0xc9a24a)
    satchel(p, bolt, [bodice, shirt, dress], 0x7a5230)
    boots_ = cloth.boots(p, bolt, 1.15, 0x5a3d2a, [legs], loose=0.1)

    s = skin(p, coat, {'young_caucasian_female/young_lightskinned_female_diffuse.png': 0.75, 'young_african_female/young_darkskinned_female_diffuse.png': 0.25}, (1.06, 1.0, 0.95), freckles=0.35, nose=(0.88, 0.76, 0.74), rim=0.05, lips=(0.95, 0.9, 0.9))
    fur.pelt_shells(p, s, pelt)
    fur.eyes(p, 0x4f8a5a, 0xb9c65a, big=1.16, slit=0.62)
    fur.face(p, 0x4c3826, 'eyebrow001', 'eyelashes01', 0.6)
    fur.ears(p, s, coat, pelt, 0xd69c86, tall=1.02, wide_=0.42, el=0.8, pale=0xeadfca, seed=5)
    tail(p, bolt, coat, pelt, 'wool', shades[0], shape, long=6.3, thick=0.25, fluff=0.09)
    hair_girl(p, s, coat)
    cloth.finish(p, bolt)
    return p


def hair_girl(p, s, coat):
    """A fringe, and the rest drawn back into two short plaits behind the ears."""
    r = np.random.default_rng(32)
    z = p.head_size
    skull = fur.Skull(p, [s], 1)
    share, _ = scalp(p, s)
    h0 = fur.head_at(p, s.points)
    ties = {1: skull.c + np.array([0.72, -0.62, -0.42]) * z, -1: skull.c + np.array([-0.72, -0.62, -0.42]) * z}
    for i in ties:
        off, u, _ = skull.out(ties[i][None])
        ties[i] = ties[i] + u[0] * (0.1 * z - off[0])
    front = smooth(h0[:, 2], -0.62, -0.3)
    for count, width, lift, columns in ((280, 0.3, 0.05, (3, 4)), (340, 0.22, 0.09, (2, 8)), (110, 0.13, 0.12, (1, 8))):
        roots = fur.roots_on(p, s, share, count, r)
        side = np.where(roots[:, 0] + 0.02 * r.normal(size=count) > 0, 1, -1)
        tie = np.stack([ties[i] for i in side])
        c = coat(fur.head_at(p, roots), 'hair')

        def go(at, t, n, tie=tie):
            return unit(tie - at) * (0.5 + 1.2 * t) + np.array([0, 0.35, -0.25]) * (1 - t) ** 2
        fur.lay(p, skull, roots, go, np.linalg.norm(roots - tie, axis=1) * 1.14, lift * (0.6 + 0.8 * r.random(count)), width, c * 0.75, c * (1.05 + 0.25 * r.random((count, 1))), r, segs=7, bump=0.4, cling=0.55, stiff=0.1, taper=0.35, columns=columns, jitter=0.05)
    roots = fur.roots_on(p, s, share * front, 150, r)
    c = coat(fur.head_at(p, roots), 'hair')

    def down(at, t, n):
        return np.stack([at[:, 0] * 0.5 + 0.12, np.full(len(at), 0.15 - 1.2 * smooth(t, 0, 0.4)), np.full(len(at), 0.8 * (1 - t))], 1)
    fur.lay(p, skull, roots, down, z * (0.42 + 0.2 * r.random(150)), 0.1 * (0.5 + r.random(150)), 0.17, c * 0.75, c * 1.2, r, segs=6, bump=0.3, cling=0.5, stiff=0.2, taper=0.6, columns=(1, 8), jitter=0.12)
    for i, tie in ties.items():
        plait(p, tie, i, coat, r)


def plait(p, tie, side, coat, r, long=1.25, thick=0.1):
    """Three strands over and under each other, tied with a bit of wool."""
    z = p.head_size
    t = np.linspace(0, 1, 26)
    line = tie + np.stack([side * (0.16 * np.sin(t * 2.2)), -long * t, 0.28 * t ** 1.4 + 0.02], 1) * z
    w = thick * z * (1 - 0.35 * t)
    bits, shade, comb = [], [], []
    for k in range(3):
        a = t * 2 * np.pi * 2.6 + k * 2 * np.pi / 3
        q = line + np.stack([np.sin(a) * 1.05 * w, 0 * a, np.sin(a * 2) * 0.55 * w], 1)
        pts, f, u = wear.tube(q, w * 0.72 * np.r_[0.6, np.ones(24), 0.7], 7, tile=0.5)
        bits.append((pts, f, u))
        h = np.stack([0.9 * np.sin(k * 2.1 + side) * np.ones(len(pts)), np.repeat(t, 8) * 3, 0.3 * np.ones(len(pts)) * k], 1)
        shade.append(coat(h, 'hair') * 1.1)
        comb.append(np.repeat(unit(np.gradient(q, axis=0)), 8, 0))
    q, f, u = wear.join(bits)
    weights = cloth.wide(p, fur.hanging(p)(q))
    look = {'name': 'plait', 'colour': PLAIT}
    part = cloth.Part('hair', q, f, u, weights, look, tint=np.concatenate(shade) / 255)
    part.comb = np.c_[np.concatenate(comb), np.repeat(np.tile(t, 3), 8)]
    p.parts.append(part)
    put = [(line[-1] + r.normal(0, 0.02, 3), unit(np.array([side * 0.1, -1, 0.15]) + r.normal(0, 0.16, 3)), (0.22 + 0.12 * r.random()) * z) for _ in range(9)]
    e = fur.ribbons(p, put, 0.12 * z, coat(np.array([[0.4, 0, 0.0]]), 'hair')[0], 'head', r, np.array([side * 0.4, 0, 1.0]), bend=0.1)
    e.weights = cloth.wide(p, fur.hanging(p)(e.points))
    for at, c in ((0, 0xc9a24a), (25, 0xa4512f)):
        a = np.linspace(0, 2 * np.pi, 11)
        ring = line[at] + np.stack([np.cos(a), 0 * a, np.sin(a)], 1) * w[at] * 1.25
        ring[-1] = ring[0]
        q, f, u = wear.tube(ring, 0.035 * z, 6)
        b = cloth.thing(p, None, 'cord', 'cord', q, f, u, 'head', c)
        b.weights = cloth.wide(p, fur.hanging(p)(b.points))


PLAIT = paint.image(np.repeat(np.clip(wear.strand_cloth(0x5a5a5a, 0xe0e0e0, 128)[..., :1], 0, 255), 3, 2))


# ---- Tuck, or Jory: who is going to be a fisherman, or is up on every roof

def boy():
    """Sandy all over. An indigo smock with its sleeves rolled, brown trousers with a patched knee rolled over striped socks,
    a rope for a belt, and a string of cork floats across his chest."""
    p = body.Cat('life-cat-boy', dict(
        gender='male', years=8.5, races={'caucasian': 0.7, 'african': 0.3}, height=0.5, weight=0.42, tall=1.33, arms=(12, 3, 20), astride=1.6,
        mood={'mouth-corner-puller': 0.4, 'eyebrows-left-up': 0.45, 'eyebrows-right-up': 0.2, 'eyebrows-*-inner-up': 0.2}, shape=[body.bridge(0.55), body.muzzle(0.25)],
        details={**HEAD, 'head/head-round': 0.2, 'nose/nose-width1-incr': 0.3, 'nose/nose-scale-vert-decr': 0.25, 'nose/nose-scale-horiz-decr': 0.2, 'eyes/*eye-corner2-up': 0.45, 'eyes/*eye-scale-incr': 0.7, 'chin/chin-width-decr': 0.2, 'torso/torso-scale-horiz-decr': 0.3}))
    coat = fur.sandy(0xd3a468, 0xa8642f, 0xf0dfc0)
    pelt = fur_look(0.7)
    bolt = cloth.Bolt()
    indigo, tan = 0x3f5378, 0x7d6346
    k = p.k
    neck, waist = joint(p, 'neck01'), joint(p, 'spine04')[1]
    hip = joint(p, 'upperleg01.L')[1]
    arm_l = np.linalg.norm(joint(p, 'lowerarm01.L') - joint(p, 'upperarm01.L')) + 0.2
    blue, brown = dyed(indigo, 71, 0.08, 0.3), dyed(tan, 73, 0.08, 0.14)
    knee = np.linalg.norm(joint(p, 'lowerleg01.L') - joint(p, 'upperleg01.L')) + 0.9

    def socks_paint(tag, a, x, s, q):
        rib_ = 0.5 + 0.5 * np.cos(a * 24)
        band = smooth(np.sin(q[..., 1] * 2 * np.pi / 0.36), 0.0, 0.15)
        c = mix(dyed(0xddd0b2, 74)(a, x, q), dyed(0x9a4632, 75)(a, x, q), band)
        return c * (0.82 + 0.2 * rib_)[..., None], 0.014 * rib_
    socks = cloth.sewn(p, bolt, 'stockings', 'knit', lambda q, b: (b == 1) & (q[:, 1] < joint(p, 'lowerleg01.L')[1]), lambda q, n, b: np.full(len(q), 0.05), socks_paint,
                       hem=[((0, joint(p, 'foot.L')[1] + 0.2, 0), (0, 1, 0))], relax=3, sub=False, fine=0.8)

    def trousers_paint(tag, a, x, s, q):
        c = brown(a, x, q)
        if tag.startswith('leg'):
            h = ridges(a, s, 76, 1.5) * (0.35 + 0.65 * np.exp(-((s - knee) / 0.6) ** 2))
            side = np.abs(np.abs(a) - 1.57) * 0.6
        else:
            h, side = ridges(a, s, 77, 1) * 0.5, np.where(q[..., 2] > 0, np.abs(q[..., 0]), 9)
        st = stitch(side, s, 0.06, 0.05)
        c = mix(c, rgb(0xb79c72), smooth(h, 0.6, 1) * 0.35)
        z = 0.09 * h + seam(side)
        if tag == 'legR':
            e = np.maximum(np.abs(np.abs(a) - np.pi) * 0.55, np.abs(s - knee) * 0.9) + 0.02 * np.sin(a * 9 + s * 5)
            on = smooth(0.42 - e, 0, 0.02)
            c = mix(c, dyed(0x5c6f52, 78)(a, x, q), on)
            st = np.maximum(st * (1 - on), stitch(0.42 - e, a * 0.5 + s, 0.09, 0.05) * on)
            z = z + 0.014 * on
        return mix(c * (0.84 + 0.26 * h)[..., None], rgb(0xe2d3ae), st * 0.75), z
    low = joint(p, 'foot.L')[1] + 1.55 * k
    trousers = cloth.sewn(p, bolt, 'trousers', 'linen', lambda q, b: (b == 1) | (b == 2), lambda q, n, b: np.where(b == 1, 0.15, 0.1), trousers_paint,
                          hem=[((0, low, 0), (0, 1, 0)), ((0, waist + 0.1, 0), (0, -1, 0))], relax=10, least=0.1)
    turnups(p, bolt, [trousers], low, brown)

    def smock_paint(tag, a, x, s, q):
        c = blue(a, x, q)
        if tag.startswith('arm'):
            h = ridges(a, s, 79, 1.6) * (0.3 + 0.7 * np.exp(-((s - arm_l) / 0.7) ** 2))
            z, st = 0.1 * h, 0 * x
        else:
            h = 0.6 * ridges(a * 0.7, s, 80, 0.8)
            f = np.where(q[..., 2] > 0, np.abs(q[..., 0]), 9)
            # A placket at the throat, and rows of white stitching across the chest like ripples on a pond.
            y = neck[1] - q[..., 1]
            slit = np.exp(-(f / 0.015) ** 2) * (y < 1.1)
            st = stitch(np.where(y < 1.16, np.abs(f - 0.1), 9), y, 0.05, 0.0)
            for i in range(4):
                st = np.maximum(st, stitch(np.abs(y - 1.42 - 0.13 * i - 0.035 * np.sin(q[..., 0] * 9 + i * 1.5)), a * 0.9, 0.07, 0.0) * (np.abs(q[..., 0]) < 1.0) * (f < 9))
            z = 0.06 * h - 0.03 * slit
            c = c * (1 - 0.5 * slit)[..., None]
        return mix(c * (0.82 + 0.3 * h)[..., None], rgb(0xe6e0cf), st * 0.85), z
    smock = cloth.sewn(p, bolt, 'bodice', 'linen', lambda q, b: (b == 0) | (b == 2), lambda q, n, b: np.where(b == 0, 0.1, 0.13), smock_paint,
                       hem=[sleeve_cut(p, 0.3, 'L'), sleeve_cut(p, 0.3, 'R'), ((0, neck[1] - 0.02, neck[2]), (0, -1, -0.42)), ((0, waist - 0.25, 0), (0, 1, 0))], relax=14, least=0.11)

    def tail_paint(u, v, x, y, q):
        h = long_folds(u * 2 * np.pi, y, 81, 9) * (0.4 + 0.6 * v)
        up = y.max() - y
        st = np.maximum(stitch(np.abs(up - 0.16), x, 0.06, 0.0), stitch(np.abs(up - 0.3 - 0.04 * np.sin(x * 9)), x, 0.07, 0.0))
        return mix(blue(x, y, q) * (0.8 + 0.3 * h)[..., None], rgb(0xe6e0cf), st * 0.85), 0.05 * h - 0.02 * np.exp(-((up - 0.19) / 0.03) ** 2)
    shape = people.tights(p)
    lower = cloth.skirt(p, bolt, [shape, trousers], waist + 0.1, hip - 1.0 * k, 0.28, tail_paint, kind='linen', folds=(9, 0.1), rows=9, cols=57, lift=0.07)

    rolled(p, bolt, [smock], 0.26, 0x536a92, width=0.42 * k, fat=0.05)
    rope_belt(p, bolt, [smock, lower], waist + 0.05, 0xcbb487)
    kerchief(p, bolt, [smock], 0xc28b35, full=0.13, seed=9, dots=None)
    floats(p, bolt, [smock], 0x8a4b2c)
    cloth.boots(p, bolt, 0.85, 0x6a4a31, [socks], loose=0.1)

    s = skin(p, coat, {'young_caucasian_male/young_lightskinned_male_diffuse.png': 0.72, 'young_african_male/young_darkskinned_male_diffuse.png': 0.28}, (1.08, 1.0, 0.94), freckles=0.5, nose=(0.86, 0.72, 0.68), rim=0.05, lips=(0.92, 0.86, 0.84))
    fur.pelt_shells(p, s, pelt)
    fur.eyes(p, 0x6a8f8a, 0xc9b04a, big=1.14, slit=0.6)
    fur.face(p, 0x8a5a30, 'eyebrow001', 'eyelashes01', 0.55)
    fur.ears(p, s, coat, pelt, 0xd9a087, tall=1.05, wide_=0.43, el=0.78, out=0.6, pale=0xf3e6cc, seed=6)
    tail(p, bolt, coat, pelt, 'linen', blue, shape, long=6.4, thick=0.25, fluff=0.09, height=0.35)
    hair_boy(p, s, coat)
    cloth.finish(p, bolt)
    return p


def hair_boy(p, s, coat):
    """Short, thick, and never combed: it stands up from the crown every way."""
    r = np.random.default_rng(42)
    z = p.head_size
    skull = fur.Skull(p, [s], 1)
    share, _ = scalp(p, s)
    whorl = skull.c + np.array([0.18, 0.95, -0.35]) * z
    for count, width, lift, long, columns in ((280, 0.28, 0.06, 0.55, (3, 4)), (420, 0.22, 0.13, 0.62, (2, 8)), (220, 0.15, 0.2, 0.6, (1, 8))):
        roots = fur.roots_on(p, s, share, count, r)
        h = fur.head_at(p, roots)
        c = coat(h, 'hair')
        out = unit(roots - whorl)
        ahead = smooth(h[:, 2], -0.9, -0.3)
        turn = r.normal(0, 0.35, (count, 3))

        def go(at, t, n):
            return out * 0.8 + turn + np.stack([0.45 * ahead, 0.35 * ahead - 0.75 * t, 0.25 * ahead], 1) + n * 0.35 * (1 - t)
        fur.lay(p, skull, roots, go, z * long * (0.75 + 0.5 * r.random(count)) * (0.4 + 0.6 * smooth(h[:, 1], -0.45, 0.1)), lift * (0.6 + 0.9 * r.random(count)), width, c * 0.72, c * (1.08 + 0.3 * r.random((count, 1))), r, segs=5, bump=0.5, cling=0.15, stiff=0.2, taper=0.75, columns=columns, jitter=0.16)


# ---- things they carry

def apron(p, bolt, over, top, hem, half, colour, cols=29, rows=14, pocket=True):
    """A half apron that lies on a skirt and swings with it."""
    c = rgb(colour)
    g = over.grid
    heights = g[:, 0, 1]
    ang = np.linspace(-half, half, cols)
    allang = np.linspace(0, 2 * np.pi, g.shape[1])
    hs = np.linspace(min(top, heights[0]), hem, rows)
    centre = body_mid = over.centre
    rad = np.hypot(g[..., 0], g[..., 2] - np.array([centre(h)[1] for h in heights])[:, None])
    wgrid = over.weights.reshape(g.shape[0], g.shape[1], -1)
    grid, w = np.zeros((rows, cols, 3)), np.zeros((rows, cols, wgrid.shape[2]))
    fi = np.interp(hs, heights[::-1], np.arange(len(heights))[::-1])
    fj = (ang % (2 * np.pi)) / (2 * np.pi) * (g.shape[1] - 1)
    for i, h in enumerate(hs):
        a0, a1, k = int(fi[i]), min(int(fi[i]) + 1, len(heights) - 1), fi[i] % 1
        for j in range(cols):
            b0, b1, m = int(fj[j]), min(int(fj[j]) + 1, g.shape[1] - 1), fj[j] % 1
            pick = lambda t: (t[a0, b0] * (1 - m) + t[a0, b1] * m) * (1 - k) + (t[a1, b0] * (1 - m) + t[a1, b1] * m) * k
            rr = pick(rad) + 0.07
            grid[i, j] = [np.sin(ang[j]) * rr, h, np.cos(ang[j]) * rr + centre(h)[1]]
            w[i, j] = pick(wgrid)
    # Its corners are cut off round.
    drop = 0.55 * smooth(np.abs(ang) / half, 0.6, 1) ** 2
    grid[:, :, 1] += (np.linspace(0, 1, rows)[:, None] ** 2) * drop[None]

    def put(u, v, x, y, q):
        n = 0.08 * noise3(q, 1, 21) + 0.07 * noise3(q, 6, 22) + 0.04 * noise3(q, 25, 23)
        col = np.broadcast_to(c, q.shape) * (1 + n)[..., None]
        crack = smooth(noise3(q, [7, 16, 7], 24) + noise3(q, [1.2, 2.5, 1.2], 25) * 0.8, 0.45, 1.0)
        col = mix(col, rgb(0xd8c596), crack * 0.22)
        d = np.minimum(np.minimum(x, x.max() - x), y.max() - y)
        st = stitch(d, x + y, 0.06, 0.09)
        z = 0.02 * np.exp(-(d / 0.1) ** 4) + 0.02 * long_folds(u * 5, y, 26, 2) + 0.01 * crack
        if pocket:
            for px in (0.3, 0.7):
                e = np.maximum(np.abs((u - px) * x.max()) - 0.55, np.abs(y - y.max() * 0.45) - 0.45)
                on = smooth(-e, 0, 0.015)
                z = z + 0.02 * on
                st = np.maximum(st, stitch(-e, x + y, 0.06, 0.05) * (e < 0))
                col = col * (1 - 0.3 * np.exp(-(e / 0.02) ** 2))[..., None]
                mouth = np.exp(-((y - (y.max() * 0.45 - 0.45)) / 0.04) ** 2) * (np.abs((u - px) * x.max()) < 0.55)
                col = col * (1 - 0.45 * mouth)[..., None]
        grime = smooth(noise3(q, 1.1, 27), 0.1, 0.8) * 0.25
        col = mix(col, rgb(0x5a4630), grime)
        return mix(col, rgb(0x6a4a28), st * 0.7), z + 0.008 * st
    cloth.panel(p, bolt, 'apron', 'waxed', grid, put, weights=w, thick=0.04)


def front_of(part, x, y):
    """Where the front of a part is, at a place seen from the front."""
    q = part.points
    return wear.surface([part], np.array([[x, y]]), 2, 1)[0]


def buckle(p, band, colour, half=0.2):
    g = band.grid
    m = g[:, 0].mean(0) + [0, 0, 0.06]
    a = np.linspace(0, 2 * np.pi, 17)
    sq = np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.45 * half * 0.9, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.45 * half * 1.1, 0 * a], 1) + m
    sq[-1] = sq[0]
    q, f, u = wear.join([wear.tube(sq, 0.032, 6), wear.tube(np.array([m + [-half * 0.9, 0, 0.0], m + [0, 0, 0.03], m + [half * 0.95, 0, 0.0]]), 0.022, 5)])
    cloth.thing(p, None, 'metal', 'metal', q, f, u, 'root', colour)


def at_belt(band, angle):
    """A place on a belt, and the ways along it and out of it."""
    g = band.grid
    a = np.linspace(0, 2 * np.pi, g.shape[1])
    mid = g.mean(0)
    at = np.array([np.interp(angle % (2 * np.pi), a, mid[:, i]) for i in range(3)])
    out = unit(np.array([np.sin(angle), 0, np.cos(angle)]))
    return at, np.array([out[2], 0, -out[0]]), out


def turned(profile, sides=10):
    """A shape from a potter's wheel: (radius, height) pairs."""
    line = np.array([[0, h, 0] for _, h in profile], float)
    line += np.linspace(0, 1e-4, len(line))[:, None]
    return wear.tube(line, np.array([max(r, 0.004) for r, _ in profile]), sides)


def lantern(p, bolt, band, angle):
    """The small lantern of the night watch: brass and horn, hung from the belt by a ring."""
    at, along, out = at_belt(band, angle)
    c = at + out * 0.34 - [0, 0.95, 0]
    solid, glow = [], []
    for prof in ([(0, -0.02), (0.2, -0.02), (0.22, 0.0), (0.22, 0.06), (0.17, 0.1)], [(0.17, 0.52), (0.235, 0.53), (0.21, 0.6), (0.1, 0.72), (0.06, 0.74), (0.06, 0.79), (0, 0.8)]):
        q, f, u = turned(prof, 10)
        solid.append((q + c, f, u))
    for i in range(4):
        a = i * np.pi / 2 + 0.4
        o = np.array([np.cos(a), 0, np.sin(a)]) * 0.19
        solid.append(wear.tube(np.array([c + o + [0, 0.05, 0], c + o + [0, 0.3, 0], c + o + [0, 0.55, 0]]), 0.018, 5))
    a = np.linspace(0, 2 * np.pi, 13)
    ring = c + [0, 0.88, 0] + np.outer(np.cos(a), along) * 0.11 + np.outer(np.sin(a), [0, 1, 0]) * 0.1
    solid.append(wear.tube(ring, 0.018, 5))
    q, f, u = wear.join(solid)
    cloth.thing(p, None, 'metal', 'metal', q, f, u, 'root', 0xa98545)
    q, f, u = turned([(0, 0.08), (0.14, 0.08), (0.155, 0.3), (0.14, 0.54), (0, 0.54)], 10)
    cloth.thing(p, None, 'horn', 'horn', q + c, f, u, 'root', 0xf0b45a)
    strap = np.array([at + out * 0.05 + [0, 0.1, 0], at + out * 0.14, at + out * 0.3 - [0, 0.1, 0], c + [0, 0.98, 0]])
    q, f, u = wear.tube(strap, 0.045, 6)
    cloth.thing(p, bolt, 'strap', 'leather', q, f, u, 'root', 0x54351f)


def box(size, bulge=0.12, n=6):
    """A soft box, for pouches: rounder than it is square."""
    q, f, u = wear.ball([0, 0, 0], 1, n)
    k = np.sign(q) * np.abs(q) ** 0.5
    k = k / np.maximum(np.abs(k).max(1, keepdims=True), 1e-6) * (1 - bulge) + q * bulge
    return k * np.array(size), f, u


def pouch(p, bolt, band, angle, colour, size=(0.36, 0.42, 0.17)):
    at, along, out = at_belt(band, angle)
    q, f, u = box(size, 0.45)
    frame = np.stack([along, [0, 1, 0], out])
    c = at + out * (size[2] + 0.04) - [0, 0.34, 0]
    cloth.thing(p, bolt, 'pouch', 'leather', q @ frame + c, f, u * 2, 'root', colour)
    q, f, u = box((size[0] * 1.06, size[1] * 0.5, size[2] * 0.75), 0.5)
    cloth.thing(p, bolt, 'pouch', 'leather', q @ frame + c + out * 0.07 + [0, size[1] * 0.52, 0], f, u * 2, 'root', np.clip(rgb(colour) * 0.8, 0, 255).astype(int) @ [65536, 256, 1])
    q, f, u = wear.ball(c + out * (size[2] + 0.06) + [0, 0.05, 0], [0.045, 0.045, 0.045], 5)
    cloth.thing(p, None, 'metal', 'metal', q, f, u, 'root', 0xb08d4a)


def lacing(p, over, heights, colour, n=6, half=0.15):
    """A cord, crossed up the front."""
    hs = np.linspace(*heights, n)
    bits = []
    pts = {}
    for i, h in enumerate(hs):
        for s in (-1, 1):
            pts[i, s] = front_of(over, s * half, h) + [0, 0, 0.03]
    for i in range(n - 1):
        for s in (-1, 1):
            a, b = pts[i, s], pts[i + 1, -s]
            m = front_of(over, 0, (a[1] + b[1]) / 2) + [0, 0, 0.05 + 0.015 * s]
            bits.append(wear.tube(np.array([a - [0, 0, 0.05], a, m, b, b - [0, 0, 0.05]]), 0.018, 5))
    top = pts[n - 1, 1]
    for s in (-1, 1):  # the bow
        a = front_of(over, 0, hs[-1]) + [0, 0.02, 0.06]
        t = np.linspace(0, 1, 9)
        loop = a + np.stack([s * 0.26 * np.sin(np.pi * t), -0.1 * np.sin(2 * np.pi * t) - 0.08 * np.sin(np.pi * t), 0.03 * np.sin(np.pi * t)], 1)
        bits.append(wear.tube(loop, 0.017, 5))
        end = np.stack([a, a + [s * 0.07, -0.2, 0.02], a + [s * 0.1, -0.45, -0.0]])
        end[1:, 2] = [front_of(over, e[0], e[1])[2] + 0.04 for e in end[1:]]
        bits.append(wear.tube(end, 0.017, 5))
    q, f, u = wear.join(bits)
    w = cloth.close_weights(p, q, [over])
    part = cloth.thing(p, None, 'cord', 'cord', q, f, u, 'root', colour)
    part.weights = w


def kerchief(p, bolt, over, colour, low=0.0, full=0.16, seed=4, dots=0xe6d5ae):
    """A kerchief round the neck, loose in front, its ends knotted at one side."""
    neck = joint(p, 'neck01')
    cols = 41
    a = np.linspace(0, 2 * np.pi, cols)
    hs = np.linspace(0.3, -0.34, 9) * p.k
    c = np.array([0, neck[2] + 0.1])
    rows, ys = [], []
    skin_ = people.tights(p)
    for h in hs:
        y = neck[1] + low + 0.08 + h * (1 + 0.35 * np.cos(a)) - 0.34 * p.k * np.cos(a)
        d = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
        r = np.array([wear.rays(np.array([0, y_, c[1]]), d_[None], over + [skin_])[0] for y_, d_ in zip(y, d)])
        rows.append(np.clip(np.where(r > 0, r, 0.6 * p.k), 0.45 * p.k, 1.05 * p.k)), ys.append(y)
    r = wear.soften(np.array(rows), 4)
    k = np.linspace(0, 1, 9)
    fold = 0.03 * np.sin(k[:, None] * 15 + a[None] * 2) + 0.03 * np.sin(a[None] * 5 + k[:, None] * 6)
    r = r + full * p.k * np.sin(np.pi * np.clip(k * 1.02 + 0.03, 0, 1))[:, None] ** 0.6 + fold + 0.07
    r[:, -1] = r[:, 0]
    grid = np.stack([np.sin(a)[None] * r, np.array(ys), np.cos(a)[None] * r + c[1]], 2)
    grid[:, -1] = grid[:, 0]
    dye = dyed(colour, seed, 0.08, 0.14)

    def put(u, v, x, y, q):
        h = ridges(u * 12, y * 1.4 + u * 1.5, seed, 1.6)
        col = dye(x, y, q)
        spots = smooth(0.035 - np.hypot((x % 0.3) - 0.15, ((y + 0.15 * (np.floor(x / 0.3) % 2)) % 0.3) - 0.15), 0, 0.015)
        col = mix(col, rgb(dots), spots * 0.8) if dots else col
        return col * (0.72 + 0.42 * h)[..., None], 0.07 * h
    near = [q for q in over]
    cloth.panel(p, bolt, 'kerchief', 'linen', grid, put, near=near, wrap=True, thick=0.05)


def cuffs(p, bolt, over, share, paint_, width=0.42, fat=0.05):
    for side in 'LR':
        a, b = joint(p, f'lowerarm01.{side}'), joint(p, f'wrist.{side}')
        d = unit(b - a)
        line = a + (b - a) * share + np.outer(np.linspace(-0.4, 0.6, 6) * width, d)
        r = [max(np.median(wear.rays(c, np.stack([np.sin(t), 0 * t, np.cos(t)], 1), over)[:12]), 0.3) for c in line[:2] for t in [np.linspace(0, 6.28, 13)]]
        cloth.around_band(p, bolt, 'cuff', 'knit', line, np.full(6, min(r)) + fat * np.array([0.3, 1, 1.1, 1.0, 0.8, 0.5]), paint_, over, sides=17, thick=0.05)


def ring_round_neck(p, over, hs, lean, cols=37):
    """How far out things are round the neck: heights, a turn for each column, and where the middle is."""
    neck = joint(p, 'neck01')
    a = np.linspace(0, 2 * np.pi, cols)
    z = neck[2] + 0.1
    rows, ys = [], []
    for h in hs:
        y = neck[1] + h - lean * np.cos(a)
        d = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
        r = np.array([wear.rays(np.array([0, y_, z]), d_[None], over)[0] for y_, d_ in zip(y, d)])
        rows.append(np.clip(np.where(r > 0, r, 0.55 * p.k), 0.42 * p.k, 1.0 * p.k)), ys.append(y)
    return np.array(rows), np.array(ys), a, z


def collar(p, bolt, over, paint_, tall=0.42, fat=0.07):
    """A knitted collar that stands and is turned down once."""
    hs = np.linspace(-0.12, tall, 5) * p.k
    r, y, a, z = ring_round_neck(p, over + [people.tights(p)], hs, 0.2 * p.k)
    r = np.minimum(wear.soften(r, 2), r.min(0) * 1.0 + 0.12)
    up = np.stack([np.sin(a) * (r + fat * 0.6), y, np.cos(a) * (r + fat * 0.6) + z], 2)
    down = np.stack([np.sin(a) * (r[::-1][:4] + fat * np.array([1.2, 1.9, 2.1, 2.0])[:, None]), y[::-1][:4], np.cos(a) * (r[::-1][:4] + fat * np.array([1.2, 1.9, 2.1, 2.0])[:, None]) + z], 2)
    grid = np.concatenate([up, down])
    grid[:, -1] = grid[:, 0]
    cloth.panel(p, bolt, 'collar', 'knit', grid, paint_, near=over, wrap=True, thick=0.03)


def strap_over(p, bolt, over, points, name, kind, paint_, half=0.13, lift=0.05, fine=1.2, cols=3):
    """A strap laid on the clothes along a few places (x, y, and 1 for in front or -1 for behind)."""
    line = []
    for x, y, side in points:
        q = wear.surface(over, np.array([[x, y]]), 2, side)[0]
        line.append(q)
    return ribbon_on(p, bolt, over, np.array(line), name, kind, paint_, half, lift, fine, cols)


def ribbon_on(p, bolt, over, line, name, kind, paint_, half, lift, fine=1.2, cols=3):
    for _ in range(2):
        line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    way = unit(np.gradient(line, axis=0))
    mid = np.array([0, 0, joint(p, 'spine02')[2]])
    out = (line - mid) * [0.6, 0, 1]
    top = smooth(line[:, 1], joint(p, 'neck01')[1] - 1.1 * p.k, joint(p, 'neck01')[1] - 0.45 * p.k)[:, None]
    out = unit(out) * (1 - top) + np.array([0, 1.0, 0]) * top
    out = unit(out - way * (out * way).sum(1, keepdims=True))
    side = np.cross(way, out)
    g = np.stack([line + out * lift + side * half * e for e in np.linspace(-1, 1, cols)], 1)
    return cloth.panel(p, bolt, name, kind, g, paint_, near=over, thick=0.04, fine=fine)


def over_shoulder(p, over, front, behind, x, n=9):
    """A line from a place in front, up over the shoulder at `x`, and down to a place behind. Places are (x, y)."""
    neck = joint(p, 'neck01')[1]
    top = neck - 0.62 * p.k
    f = np.array([(front[0] + (x - front[0]) * t, front[1] + (top - front[1]) * t) for t in np.linspace(0, 1, n)])
    b = np.array([(x + (behind[0] - x) * t, top + (behind[1] - top) * t) for t in np.linspace(0, 1, n)])
    f = wear.surface(over, f, 2, 1)
    b = wear.surface(over, b, 2, -1)
    o = wear.surface(over, np.stack([np.full(5, x), np.linspace(f[-1, 2], b[0, 2], 7)[1:-1]], 1), 1, 1)
    return np.concatenate([f, o, b])


def toggles(p, bolt, over, heights):
    """Horn toggles through loops of cord."""
    for y in heights:
        m = front_of(over[0], 0.16, y)
        line = np.array([[-0.13, 0.02, -0.02], [-0.05, 0.005, 0.0], [0.05, -0.005, 0], [0.13, -0.02, -0.02]]) + m + [0, 0, 0.07]
        q, f, u = wear.tube(line, [0.02, 0.045, 0.045, 0.02], 7)
        cloth.thing(p, None, 'toggle', 'cord', q, f, u, 'root', 0xd9cba6, near=over)
        pts = np.array([[-0.34, y], [-0.2, y + 0.035], [0.05, y + 0.02], [0.16, y], [0.05, y - 0.03], [-0.2, y - 0.045]])
        loop = np.array([front_of(over[0], *q_) for q_ in pts]) + [0, 0, 0.035]
        q, f, u = wear.tube(np.concatenate([loop, loop[:1]]), 0.02, 5)
        cloth.thing(p, None, 'cord', 'cord', q, f, u, 'root', 0x4a3524, near=over)


def rope_paint(colour, seed=12):
    c = rgb(colour)
    return lambda u, v, x, y, q: (np.broadcast_to(c, q.shape) * (0.85 + 0.25 * noise3(q, 9, seed))[..., None], 0 * x)


def rope(p, bolt, line, thick, colour, near, sides=6, to=None):
    q, f, u = wear.tube(line, thick, sides, tile=1)
    part = cloth.thing(p, bolt, 'rope', 'rope', q, f, u * [0.5, 1], to or 'root', colour, None)
    part.grain = u * [1, 1 / max(thick, 0.02) * 0.045 * 6]
    if near:
        part.weights = cloth.close_weights(p, q, near)
    return part


def coil(p, bolt, over, colour):
    """Ferry rope, coiled over one shoulder and under the other arm."""
    r = np.random.default_rng(5)
    hip_ = joint(p, 'spine04')[1]
    base = over_shoulder(p, over, (-1.02, hip_ + 0.85), (-0.95, hip_ + 0.95), 0.72, 13)
    # Closed under the arm.
    t = np.linspace(0, np.pi, 8)[1:-1]
    a, b = base[-1], base[0]
    mid, half = (a + b) / 2, (a - b) / 2
    under = mid + np.outer(np.cos(t), half) + np.outer(np.sin(t), [-0.62, -0.12, 0])
    loop = np.concatenate([base, under])
    for _ in range(3):
        loop = (np.roll(loop, 1, 0) + 2 * loop + np.roll(loop, -1, 0)) / 4
    m = loop.mean(0)
    near = cloth.wear_near(np.concatenate([q.points for q in over]), loop)
    out = unit((loop - m) * [1, 0.35, 1] + [0, 0, 0])
    way = unit(np.roll(loop, -1, 0) - np.roll(loop, 1, 0))
    side = unit(np.cross(way, out))
    for i in range(5):
        k = (i - 2) * 0.105
        line = loop + out * (0.1 + 0.05 * (i % 2) + 0.03 * r.random()) + side * k + np.outer(np.sin(np.linspace(0, 2 * np.pi, len(loop), endpoint=False) * (2 + i % 3) + i), [0.03, 0.03, 0.03])
        line = np.concatenate([line, line[:1]])
        rope(p, bolt, line, 0.058, colour, over, 6)
    # Bound together in one place, in front.
    j = 5
    a = np.linspace(0, 2 * np.pi, 13)
    for d in (-0.07, 0.03):
        ring = loop[j] + out[j] * 0.12 + way[j] * d + np.outer(np.cos(a), side[j]) * 0.33 + np.outer(np.sin(a), out[j]) * 0.13
        ring[-1] = ring[0]
        rope(p, bolt, ring, 0.05, colour, over, 5)


def awls(p, bolt, band, angle):
    """Three tools of a saddle maker in a leather holder."""
    at, along, out = at_belt(band, angle)
    q, f, u = box((0.3, 0.3, 0.09), 0.4)
    frame = np.stack([along, [0, 1, 0], out])
    c = at + out * 0.1 - [0, 0.28, 0]
    cloth.thing(p, bolt, 'pouch', 'leather', q @ frame + c, f, u * 2, 'root', 0x4d3220)
    for i, (w, h) in enumerate(((0.055, 0.3), (0.045, 0.24), (0.05, 0.34))):
        m = c + along * (i - 1) * 0.17 + [0, 0.26, 0]
        q, f, u = turned([(0.02, 0), (w * 0.6, 0.02), (w, h * 0.45), (w * 1.05, h * 0.8), (0, h)], 7)
        cloth.thing(p, bolt, 'handle', 'leather', q + m, f, u, 'root', (0x9a6a3c, 0x7a4a2a, 0xb08a58)[i])


def sash(p, bolt, over, at, colour):
    """A knitted sash, tied at one side with its ends hanging."""
    dye = dyed(colour, 15)

    def put(u, v, x, y, q):
        s = smooth(np.sin(y * 2 * np.pi / 0.11), -0.2, 0.2)
        return dye(x, y, q) * (0.8 + 0.25 * s)[..., None], 0.02 * s + 0.03 * ridges(u * 30, y, 16, 1)
    b = cloth.belt(p, bolt, over, at, 'knit', 0.15 * p.k, 0.05, put, name='belt')
    at_, along, out = at_belt(b, 0.75)
    q, f, u = wear.ball(at_ + out * 0.07, np.array([0.12, 0.12, 0.1]) * p.k, 6)
    cloth.thing(p, bolt, 'knot', 'knit', q, f, u, 'root', colour)
    for d, l in ((-0.07, 1.15), (0.06, 0.95)):
        t = np.linspace(0, 1, 6)
        line = at_ + out * 0.08 + np.outer(t * l * p.k, [0, -1, 0]) + np.outer(t * l * p.k * 0.25, out) + np.outer(d * (0.4 + t), along)
        g = np.stack([line - along * 0.075, line + out * 0.01, line + along * 0.075], 1)
        skirt_ = next(q for q in over if q.name == 'skirt')
        cloth.panel(p, bolt, 'knot', 'knit', g, put, near=[skirt_], thick=0.03, fine=0.8)


def satchel(p, bolt, over, colour):
    """A small satchel on a long strap, with a jay's feather stuck in it."""
    hip_ = joint(p, 'upperleg01.L')[1] + 0.55 * p.k
    line = over_shoulder(p, over, (-0.98 * p.build, hip_ + 0.5), (-0.95 * p.build, hip_ + 0.5), 0.55 * p.build)
    ribbon_on(p, bolt, over, line, 'strap', 'leather', cloth.strap_paint(colour, 9), 0.075, 0.05)
    c = (line[0] + line[-1]) / 2
    x = min(c[0], -1.45 * p.build)
    c = np.array([x - 0.1, hip_ + 0.05, c[2] + 0.1])
    for size, at, shade in (((0.42, 0.34, 0.13), [0, 0, 0], colour), ((0.44, 0.2, 0.15), [0, 0.17, 0], 0x6a4528)):
        q, f, u = box(size, 0.4)
        q = q[:, [2, 1, 0]] * [1, 1, 1]
        cloth.thing(p, bolt, 'pouch', 'leather', q + c + at, f, u * 2, 'root', shade)
    for e in (line[0], line[-1]):  # the ends of its strap
        q, f, u = wear.tube(np.array([e, (e + c + [0, 0.3, 0]) / 2 + [-0.05, 0, 0], c + [0, 0.28, np.sign(e[2] - c[2]) * 0.3]]), 0.04, 5)
        cloth.thing(p, bolt, 'strap', 'leather', q, f, u, 'root', colour)
    q, f, u = wear.ball(c + [-0.16, 0.06, 0], [0.03, 0.05, 0.05], 5)
    cloth.thing(p, None, 'metal', 'metal', q, f, u, 'root', 0xb08d4a)
    # The feather: a quill, and a blade barred blue and black.
    t = np.linspace(0, 1, 12)
    quill = c + [0.0, 0.25, 0.22] + np.stack([-0.1 * t, 0.85 * t, 0.16 * t ** 2], 1)
    w = 0.1 * np.sin(np.pi * np.clip(t * 0.85 + 0.12, 0, 1)) ** 0.7 * (t > 0.15)
    g = np.stack([quill + np.outer(w * e, [0.15, -0.25, 1.0]) for e in (-1, 0, 1)], 1)
    grid = g.reshape(-1, 3)
    faces = [[(i * 3 + j, i * 3 + j), (i * 3 + j + 1, i * 3 + j + 1), (i * 3 + j + 4, i * 3 + j + 4), (i * 3 + j + 3, i * 3 + j + 3)] for i in range(11) for j in range(2)]
    part = cloth.thing(p, None, 'feather', 'cord', grid, faces, np.repeat(t, 3)[:, None] * [0, 1], 'root', 0x6f9cc8)
    bar = np.repeat(np.arange(12) % 2, 3)[:, None]
    part.tint = np.where(bar, rgb(0x5f93c9), rgb(0x2a3444)) / 255
    part.tint[1::3] = rgb(0xd9d4c8) / 255


def rope_belt(p, bolt, over, at, colour):
    a = np.linspace(0, 2 * np.pi, 49)
    centre = cloth.body_round(p)
    for i, d in enumerate((0.045, -0.045)):
        r = wear.soften(wear.around(over, np.array([at + d - 0.02, at + d + 0.02]), a, centre, rig=p.rig), 3).max(0) + 0.03
        r[-1] = r[0]
        line = np.stack([np.sin(a) * r, np.full(49, at + d) + 0.012 * np.sin(a * 3 + i), np.cos(a) * r + centre(at)[1]], 1)
        rope(p, bolt, line, 0.045, colour, over, 6)
    knot = line[4] + [0.02, 0.04, 0.05]
    q, f, u = wear.ball(knot, [0.085, 0.08, 0.07], 6)
    k = cloth.thing(p, bolt, 'rope', 'rope', q, f, u, 'root', colour)
    k.weights = cloth.close_weights(p, q, over)
    for x, l in ((-0.05, 0.62), (0.06, 0.45)):
        t = np.linspace(0, 1, 6)
        rope(p, bolt, knot + np.stack([x * (0.4 + t), -l * t, 0.06 * np.sin(t * 3)], 1), 0.04, colour, over, 5)


def floats(p, bolt, over, colour):
    """Cork floats on a line, slung across the chest."""
    hip_ = joint(p, 'spine04')[1]
    line = over_shoulder(p, over, (-0.8 * p.build, hip_ + 0.45), (-0.78 * p.build, hip_ + 0.5), 0.55 * p.build, 12)
    for _ in range(2):
        line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    mid = np.array([0, 0, joint(p, 'spine02')[2]])
    out = unit((line - mid) * [0.6, 0, 1] + [0, 0.02, 0])
    top = np.arange(len(line))
    up = smooth(line[:, 1], joint(p, 'neck01')[1] - 1.0 * p.k, joint(p, 'neck01')[1] - 0.5 * p.k)[:, None]
    out = unit(out * (1 - up) + np.array([0, 1.0, 0]) * up)
    cord = line + out * 0.05
    a, b = cord[-1], cord[0]
    t = np.linspace(0, np.pi, 7)[1:-1]
    under = (a + b) / 2 + np.outer(np.cos(t), (a - b) / 2) + np.outer(np.sin(t), [-0.3 * p.build, -0.05, 0])
    rope(p, bolt, np.concatenate([cord, under, cord[:1]]), 0.035, 0xd8cba8, over, 5)
    way = unit(np.gradient(line, axis=0))
    for i, j in enumerate((1, 3, 5, 7, 9)):
        d = way[j]
        c = line[j] + out[j] * 0.14
        prof = [(0.05, -0.16), (0.11, -0.13), (0.125, 0), (0.11, 0.13), (0.05, 0.16)]
        q, f, u = turned(prof, 9)
        frame = np.stack([unit(np.cross(d, out[j])), d, out[j]])
        part = cloth.thing(p, bolt, 'cork', 'waxed', q * [1, 1, 1] @ frame + c, f, u, 'root', (colour, 0xb98a58, 0xc4a070, colour, 0xb98a58)[i], near=over)


def turnups(p, bolt, over, low, dye):
    for side in 'LR':
        a, b = joint(p, f'lowerleg01.{side}'), joint(p, f'foot.{side}')
        d = unit(b - a)
        at = a + d * ((low - a[1]) / d[1])
        line = at + np.outer(np.linspace(-0.3, 0.06, 5) * p.k, d)
        t = np.linspace(0, 2 * np.pi, 17)
        front = unit(np.array([0, 0, 1.0]) - d * d[2])
        sd = np.cross(d, front)
        mine = [type('T', (), {'points': q.points, 'tris': q.tris[(q.points[q.tris][:, :, 0] * (1 if side == 'L' else -1) > 0).all(1)]})() for q in over]
        r = wear.rays(line[1], np.outer(np.sin(t), sd) - np.outer(np.cos(t), front), mine)
        r = np.where((r > 0.15) & (r < 1.0 * p.k), r, np.median(r[r > 0.1]))
        r[-1] = r[0]
        rr = r[None] + np.array([0.04, 0.075, 0.085, 0.08, 0.05])[:, None]

        def put(u, v, x, y, q):
            return dye(x, y, q) * 1.25, 0.03 * ridges(u * 6.28, y, 17, 1.5)
        cloth.around_band(p, bolt, 'cuff', 'linen', line, rr, put, over, sides=17, thick=0.05)


CATS = {'cat-girl': girl, 'cat-woman': woman, 'cat-boy': boy, 'cat-man': man}


def trim(p):
    """Fewer triangles in what is small, flat or hardly seen."""
    less = {'teeth': 0.28, 'shoes': 0.5, 'shirt': 0.6, 'bodice': 0.55, 'kerchief': 0.7, 'stockings': 0.7, 'boot': 0.7, 'belt': 0.55, 'metal': 0.8, 'tongue': 0.5, 'skirt': 0.8, 'trousers': 0.55, 'cuff': 0.8, 'rope': 0.8, 'collar': 0.8, 'eyes': 0.7}
    for q in p.parts:
        if q.name in less and len(q.tris) > 60:
            thin(q, int(len(q.tris) * less[q.name]), None, [q.morphs['jaw']] if 'jaw' in q.morphs else [])


def main():
    args = sys.argv[1:]
    out = OUT
    if '--out' in args:
        i = args.index('--out')
        out = args[i + 1]
        del args[i:i + 2]
    os.makedirs(out, exist_ok=True)
    for name in args or CATS:
        np.random.seed(zlib.crc32(name.encode()))
        p = CATS[name]()
        trim(p)
        p.shade()
        for q in p.parts:
            if q.look['name'] in cloth.KINDS:
                q.shade = np.maximum(q.shade, 0.6 if q.name in ('collar', 'kerchief') else 0.35)
            if q.look['name'] == 'hair':
                q.shade = np.maximum(0.3 + 0.7 * q.shade, getattr(q, 'open', 0))
        p.write(os.path.join(out, f'life-{name}.glb'))


if __name__ == '__main__':
    main()
