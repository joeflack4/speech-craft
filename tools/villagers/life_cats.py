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
from make import OUT
from paint import rgb
from wear import joint, smooth


def skin(p, coat, skins, tint, arms=True, deep=0.75, ruff=0.0, temple=1.0, **painting):
    """The skin that shows, painted, with its pelt."""
    seen = people.opening(p, deep, arms)
    s = p.skin_part([], seen, None)
    fur.pelt(p, s, coat, ruff, temple)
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
    return a + (b - a) * share, unit(a - b), lambda q: (q[:, 0] * s > 1.2 * p.build) & (q[:, 1] < joint(p, 'upperarm01.L')[1] - 0.6)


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


def build_of(p):
    """How wide somebody is beside a grown woman."""
    return joint(p, 'upperarm01.L')[0] / 1.51


# ---- Sorrel, or Isolde: the scout who leads the night watch

def woman():
    """A tortoiseshell. A moss-green working dress laced in front, a waxed half apron, rolled linen sleeves, a madder kerchief,
    boots, and on her belt the small lantern of the night watch."""
    p = body.Cat('life-cat-woman', dict(
        gender='female', years=29, races={'caucasian': 0.4, 'african': 0.35, 'asian': 0.25}, muscle=0.62, weight=0.47, height=0.55, proportions=0.7, tall=1.7, arms=(11, 3, 20), astride=1.6,
        mood={'mouth-corner-puller': 0.3, 'eyebrows-*-up': 0.1}, shape=[body.bridge(1.0), body.muzzle(0.8)],
        details={'nose/nose-width1-incr': 0.55, 'nose/nose-width2-incr': 0.35, 'nose/nose-hump-decr': 0.5, 'nose/nose-scale-vert-decr': 0.3, 'nose/nose-point-up': 0.2,
                 'eyes/*eye-corner2-up': 0.55, 'eyes/*eye-scale-incr': 0.4, 'eyes/*eye-trans-out': 0.2, 'cheek/*cheek-bones-incr': 0.35, 'head/head-triangular': 0.25, 'chin/chin-width-decr': 0.2, 'mouth/mouth-scale-horiz-incr': 0.15}))
    p.build = build_of(p)
    coat = fur.tortoiseshell(0x2e221d, 0xa8602f, 0xe9d8bd)
    pelt = fur_look(0.6)
    bolt = cloth.Bolt(1024)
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
        return np.where(b == 0, 0.1 + 0.13 * t, 0.06)
    shirt = cloth.sewn(p, bolt, 'shirt', 'linen', lambda q, b: (b == 0) | ((b == 2) & (q[:, 1] > neck[1] - 1.75)), shirt_loose, shirt_paint,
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
    bodice = cloth.sewn(p, bolt, 'bodice', 'wool', lambda q, b: (b == 2) | (q[:, 1] > joint(p, 'upperarm01.L')[1] - 0.9) & (np.abs(q[:, 0]) < 1.6), lambda q, n, b: np.full(len(q), 0.12), bodice_paint,
                        hem=[((0, waist - 0.28, 0), (0, 1, 0)), ((0, neck[1] - 0.16, neck[2]), (0, -1, -0.5)), ((1.22 * p.build, neck[1] - 1, 0), (-1, -0.1, 0)), ((-1.22 * p.build, neck[1] - 1, 0), (1, -0.1, 0))], relax=40, least=0.07)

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

    s = skin(p, coat, {'young_african_female/young_darkskinned_female_diffuse.png': 0.4, 'young_caucasian_female/young_lightskinned_female_diffuse.png': 0.6}, (1.07, 1.0, 0.94), freckles=0.5)
    fur.pelt_shells(p, s, pelt)
    fur.eyes(p, 0x6f8a3c, 0xd29a34)
    fur.face(p, None, 0x2c1a12, 'eyebrow001', 'eyelashes02')
    fur.ears(p, s, coat, pelt, 0xc98f78, tall=1.15, wide_=0.46, pale=0xe3cfb0)
    t = fur.tail(p, coat, pelt, back=shape.points[(np.abs(shape.points[:, 0]) < 0.15) & (np.abs(shape.points[:, 1] - joint(p, 'spine05')[1] - 0.5) < 0.2)][:, 2].min())
    cloth.tail_sleeve(p, bolt, t, 'wool', lambda u, v, x, y, q: (wool(x, y, q) * (1 - 0.25 * smooth(v, 0.8, 0.9))[..., None], 0.02 * long_folds(u * 6.28, y, 3, 9) - 0.03 * np.exp(-((v - 0.8) / 0.04) ** 2)), None)
    hair_woman(p, s, coat)
    cloth.finish(p, bolt)
    return p


def hair_woman(p, s, coat):
    """Thick hair to the shoulders, parted at one side and swept back behind the ears, with two thin plaits."""
    r = np.random.default_rng(12)
    skull = fur.Skull(p, [s] + [q for q in p.parts if q.name in ('shirt', 'bodice', 'kerchief')], 2)
    z = p.head_size
    share, line = scalp(p, s)
    part = np.array([0.22 * z, 0, 0])

    def field(roots):
        side = np.sign(roots[:, 0] - part[0] + 0.02 * r.normal(size=len(roots)))
        h = fur.head_at(p, roots)
        front = smooth(h[:, 2], -0.9, -0.2)

        def go(at, t, n):
            g = fur.head_at(p, at)
            out = np.stack([side * (0.95 - 0.5 * t) * (0.5 + 0.6 * front), 0.12 - 1.5 * smooth(t, 0.0, 0.45) * np.ones(len(at)), -1.0 * front * (1 - 0.6 * t) - 0.3 * (1 - front)], 1)
            # Below the ears it falls straight and turns in a little.
            low = smooth(-g[:, 1], -0.25, 0.45)[:, None]
            fall = np.stack([-0.2 * np.sign(at[:, 0]), np.full(len(at), -1.0), 0.12 - 0.1 * np.abs(at[:, 0])], 1)
            return out * (1 - low) + fall * low
        return go
    loose = fur.hanging(p)
    for count, width, lift, low, high, columns in ((300, 0.36, 0.05, 1.7, 1.95, (3, 4)), (430, 0.25, 0.1, 1.6, 2.0, (2, 8)), (170, 0.1, 0.13, 1.4, 2.0, (0, 8))):
        roots = fur.roots_on(p, s, share, count, r)
        h = fur.head_at(p, roots)
        c = coat(h, 'hair')
        # All to about the same line, whatever height it starts from.
        length = z * (0.55 + smooth(h[:, 1], -0.7, 0.8) * (low - 0.55) + (high - low) * r.random(count))
        fur.lay(p, skull, roots, field(roots), length, lift * (0.7 + 0.6 * r.random(count)), width, c * 0.66, c * (1.05 + 0.25 * r.random((count, 1))), r, segs=8, bump=0.35, cling=0.35, loose=loose, stiff=0.3, taper=0.5, columns=columns, jitter=0.07)


def scalp(p, s, low=0.0):
    """Where hair grows on the head (0 to 1 for each point of the skin), and how far over the forehead it starts."""
    h = fur.head_at(p, s.points)
    a = np.abs(np.arctan2(h[:, 0], h[:, 2] + 0.95))
    line = np.interp(a, [0, 0.4, 0.75, 1.0, 1.25, 1.5, 1.9, 2.4, 3.2], [0.74, 0.71, 0.56, 0.34, 0.08, -0.2, -0.38, -0.6, -0.72]) + low + 0.05 * noise3(h, 2.5, 8)
    on = smooth(h[:, 1] - line, -0.03, 0.12)
    head = np.array([p.rig.names[i].startswith(('head', 'neck', 'temporalis', 'special')) for i in s.weights[:, :len(p.rig.names)].argmax(1)])
    return on * head, line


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
        col = mix(col, rgb(0xd8c596), crack * 0.45)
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
    w = cloth.wide(p, wear.near_weights(q, [over]))
    part = cloth.thing(p, None, 'cord', 'cord', q, f, u, 'root', colour)
    part.weights = w


def kerchief(p, bolt, over, colour, low=0.0, full=0.16, seed=4):
    """A kerchief round the neck, loose in front, its ends knotted at one side."""
    neck = joint(p, 'neck01')
    cols = 41
    a = np.linspace(0, 2 * np.pi, cols)
    hs = np.linspace(0.3, -0.34, 9)
    c = np.array([0, neck[2] + 0.1])
    rows, ys = [], []
    skin_ = people.tights(p)
    for h in hs:
        y = neck[1] + low + 0.08 + h * (1 + 0.35 * np.cos(a)) - 0.34 * np.cos(a)
        d = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
        r = np.array([wear.rays(np.array([0, y_, c[1]]), d_[None], over + [skin_])[0] for y_, d_ in zip(y, d)])
        rows.append(np.clip(np.where(r > 0, r, 0.6), 0.45, 1.05)), ys.append(y)
    r = wear.soften(np.array(rows), 4)
    k = np.linspace(0, 1, 9)
    fold = 0.045 * np.sin(k[:, None] * 15 + a[None] * 2) + 0.03 * np.sin(a[None] * 5 + k[:, None] * 6)
    r = r + full * np.sin(np.pi * np.clip(k * 1.02 + 0.03, 0, 1))[:, None] ** 0.6 + fold + 0.03
    r[:, -1] = r[:, 0]
    grid = np.stack([np.sin(a)[None] * r, np.array(ys), np.cos(a)[None] * r + c[1]], 2)
    grid[:, -1] = grid[:, 0]
    dye = dyed(colour, seed, 0.08, 0.14)

    def put(u, v, x, y, q):
        h = ridges(u * 12, y * 1.4 + u * 1.5, seed, 1.6)
        col = dye(x, y, q)
        dots = smooth(0.035 - np.hypot((x % 0.3) - 0.15, ((y + 0.15 * (np.floor(x / 0.3) % 2)) % 0.3) - 0.15), 0, 0.015)
        col = mix(col, rgb(0xe6d5ae), dots * 0.8)
        return col * (0.72 + 0.42 * h)[..., None], 0.07 * h
    near = [q for q in over]
    cloth.panel(p, bolt, 'kerchief', 'linen', grid, put, near=near, wrap=True, thick=0.05)


CATS = {'cat-woman': woman}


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
        p.shade()
        p.write(os.path.join(out, f'life-{name}.glb'))


if __name__ == '__main__':
    main()
