"""Who the four cat people of the `semi` style are: body, face, hair, fur and clothes. They are invented, and so are
their clothes: river and forest folk, who weave reeds, oil leather and paint wood."""
import numpy as np

import mh
import paint
import people
import semi_hair as hair
import semi_wear as sw
import wear
from paint import rgb
from semi_face import SemiPerson, even, eyes, lashes, mouth, mouth_at, skin_paint
from semi_hair import Head, Locks, braid, grow, lies, lock_picture, unit
from semi_thin import thin
from wear import joint, smooth

TEAL, DEEP, CREAM, OCHRE, RUST, BARK, MOSS = 0x1f6468, 0x143f48, 0xefe4cd, 0xd59a35, 0xb4472e, 0x5b3a26, 0x6f8246
# A child's slender neck, shoulders and limbs.
SLIGHT = {'neck/neck-scale-horiz-decr': 0.9, 'neck/neck-scale-depth-decr': 0.7, 'torso/torso-scale-horiz-decr': 0.75, 'armslegs/*lowerleg-fat-decr': 0.8, 'armslegs/*lowerleg-muscle-decr': 0.6,
          'armslegs/*upperarm-shoulder-muscle-decr': 0.8, 'armslegs/*lowerleg-scale-horiz-decr': 0.4, 'armslegs/*upperarm-fat-decr': 0.5}
SOFT = {'cheek/*cheek-volume-incr': 0.5, 'cheek/*cheek-bones-decr': 0.5, 'eyes/*eye-bag-decr': 1.0, 'mouth/mouth-lowerlip-volume-decr': 1.0, 'mouth/mouth-upperlip-volume-decr': 0.8, 'mouth/mouth-lowerlip-height-decr': 0.8, 'mouth/mouth-laugh-lines-out': 0.5}
AZ, EL = 0.8, 0.86  # where the ears stand
REED, STRAW = 0x9a7433, 0xe2bf72


def skin(p, hidden, tone, look, deep=0.45, arms=False):
    s = p.skin_part(hidden, people.opening(p, deep, arms), None)
    wear.skin_look(s, {look.pop('from'): 1}, (1, 1, 1), (skin_paint(p, tone, look),), 0.0)
    s.look.pop('normal')
    even(p, s)
    return s


def face(p, hidden, tone, look, colours, slit=0.62, lash='adult', lash_colour=0x21151a, arms=False):
    s = skin(p, hidden, tone, look, arms=arms)
    mouth(p)
    eyes(p, *colours, slit)
    lashes(p, lash_colour, lash)
    return s


def scalp(p, skin_, head, colour, low=(0.62, 0.34, 0.1, -0.55)):
    """The skin under the hair is as dark as its roots."""
    q = skin_.points - head.c
    az = np.abs(np.arctan2(q[:, 0], q[:, 2]))
    line_ = np.interp(az, [0, 0.9, 1.5, 2.6], low)
    on = smooth(q[:, 1], line_ - 0.05, line_ + 0.1) * np.array([p.rig.names[i].startswith(('head', 'neck', 'temporalis', 'special', 'levator', 'oculi', 'orbicularis')) for i in skin_.weights.argmax(1)])
    skin_.tint = skin_.tint * (1 - on[:, None]) + (rgb(colour) / 255)[None] * on[:, None]


def shoes(p, leather, folder='shoes03', socks=0x3a3532):
    s = mh.Fitted(f'clothes/{folder}')
    p.fitted('shoes', s, wear.cloth(s, {None: dict(colour=leather, folds=0.5, fine=0.5, weave='leather', tight=2, bump=0.5)}, 512, 'shoes'))
    return s


def piping(p, piece, thick, colour, which=None, look='leather', lift=0.0):
    """A rounded edge along the borders of a piece."""
    for i, (ring, w) in enumerate(zip(piece.loops, piece.loop_weights)):
        if which is not None and not which(ring.mean(0)):
            continue
        line = np.r_[ring, ring[:1]]
        w = np.r_[w, w[:1]]
        for _ in range(2):
            line[1:-1] = (line[:-2] + line[1:-1] * 2 + line[2:]) / 4
        sw.cord(p, line, thick, colour, weights=w, look=wear.made(look), sides=6)


def vine(w, x, v, step, low, long, wide, lean, colour=STRAW):
    """Pairs of leaves that climb along x = 0."""
    a, _ = sw.tiled(v, step)
    far = np.full(np.shape(x), 9.0)
    for s in (1, -1):
        for k in (-1, 0, 1):
            m, n = sw.turned(x * s - 0.01, a + low + k * step, lean)
            far = np.minimum(far, sw.leaf(m, n, long, wide))
    w.sewn(far, colour)


def hips(p, grid, waist):
    """Weights for what goes round the waist: with the hips below it and the back above."""
    w = np.zeros(grid.shape[:-1] + (len(p.rig.names),))
    up = smooth(grid[..., 1], waist - 0.5, waist + 0.4)
    w[..., p.rig.index['root']], w[..., p.rig.index['spine04']] = 1 - up, up
    return w


class Dressed:
    """What every one of them needs to be cut for: the covered body and its measures."""

    def __init__(self, p):
        self.p = p
        self.cloth = c = sw.Cloth(p)
        self.rough = sw.Cloth(p, False)
        self.fit = people.tights(p)
        self.neck, self.waist, self.hip = joint(p, 'neck01'), joint(p, 'spine04')[1], joint(p, 'upperleg01.L')[1]
        self.knee, self.foot = joint(p, 'lowerleg01.L')[1], joint(p, 'foot.L')[1]
        q = c.points
        self.centre = lambda h: np.interp(h, [self.hip, self.neck[1]], [joint(p, 'upperleg01.L')[2], self.neck[2]])
        a = np.arctan2(q[:, 0], q[:, 2] - self.centre(q[:, 1]))
        self.body = np.stack([np.abs(a) * 1.4, q[:, 1]], 1)
        self.arm_on = c.soft(c.arm[:, None], 3)[:, 0]
        self.sleeve, _ = c.limb(('upperarm01', 'lowerarm01', 'wrist'))
        self.leg, _ = c.limb(('upperleg01', 'lowerleg01', 'foot'), radius=0.8)
        self.leg_end = -(np.linalg.norm(joint(p, 'upperleg01.L') - joint(p, 'lowerleg01.L')) + np.linalg.norm(joint(p, 'lowerleg01.L') - joint(p, 'foot.L')))  # where the ankle is in the flat of a leg
        self.knee_at = -np.linalg.norm(joint(p, 'upperleg01.L') - joint(p, 'lowerleg01.L'))
        self.along = -self.sleeve[:, 1]
        self.elbow = np.linalg.norm(joint(p, 'upperarm01.L') - joint(p, 'lowerarm01.L'))
        self.wrist = self.elbow + np.linalg.norm(joint(p, 'lowerarm01.L') - joint(p, 'wrist.L'))

    def collar(self, high=0.1, slope=0.45):
        """More than 0 below the line of a round collar."""
        q = self.cloth.points
        return self.neck[1] + high - (q[:, 2] - self.neck[2]) * slope - q[:, 1]


def woman():
    """The scout and leader of the watch, in the dress she wears for the river festival."""
    p = SemiPerson('cat-woman', dict(
        gender='female', years=23, races={'caucasian': 0.55, 'asian': 0.45}, muscle=0.5, weight=0.4, height=0.55, proportions=0.95, tall=1.7, arms=(13, 4, 20),
        mood={'mouth-corner-puller': 0.3},
        details={**SOFT, 'head/head-oval': 0.4, 'chin/chin-prominent-incr': 0.6, 'chin/chin-height-incr': 0.2, 'chin/chin-triangle': 0.5, 'chin/chin-width-decr': 0.4, 'nose/nose-scale-horiz-decr': 0.5, 'nose/nose-hump-decr': 0.5, 'nose/nose-point-up': 0.3,
                 'mouth/mouth-scale-horiz-decr': 0.35,  'eyes/*eye-height2-incr': 0.8, 'eyes/*eye-height1-incr': 0.4, 'eyes/*eye-height3-incr': 0.6, 'neck/neck-scale-horiz-decr': 0.3},
        face=dict(jaw=0.2), faces={'jaw': 1.3, 'round': 0.8}))
    d = Dressed(p)
    c = d.cloth
    boots = shoes(p, 0x5a3a26)
    # ---- the dress
    pieces = []
    top = c.over(0.045 + 0.02 * smooth(c.points[:, 1], d.neck[1] - 1.4, d.neck[1]), 7)
    waist = d.waist + 0.12

    def bodice(u, v):
        w = sw.Work(u, v, sw.wool(u, v, TEAL))
        w.h = w.h + 0.03 * sw.folds(u, v, 1.1, 50, 0.3) * smooth(np.abs(v - waist), 1.6, 0.2)
        # A panel down the front, with leaves climbing along its edges.
        x = u - 0.36
        w.lay(smooth(-x, -0.01, 0.01), sw.linen(u, v, DEEP), 0.01)
        w.sewn(sw.line(x, 0.03), OCHRE)
        vine(w, u, v, 0.3, 0.1, 0.25, 0.1, 0.9)
        w.sewn(sw.line(u, 0.012), OCHRE)
        w.stitches(u - 1.55 - 0.1 * np.sin(v), v, DEEP)
        return w.done()
    pieces.append(sw.shell(c, 'dress', top, np.minimum.reduce([0.5 - d.arm_on, d.collar(0.16), c.points[:, 1] - waist + 0.45]), d.body, bodice))
    wide = c.over(0.06 + 0.3 * smooth(d.along, d.elbow + 0.1, d.wrist), 5)

    def sleeve(u, v):
        w = sw.Work(u, v, sw.wool(u, v, TEAL))
        w.h = w.h + 0.035 * sw.folds(v * 1.3, u, 1.0, 52, 0.5)
        end = v + d.wrist - 0.25
        w.lay(smooth(0.62 - end, -0.01, 0.01), sw.linen(u, v, DEEP), 0.008)
        sw.river(w, -d.wrist + 0.33, (OCHRE, CREAM, OCHRE, STRAW), 0.52)
        w.sewn(sw.line(end - 0.62, 0.025), RUST)
        return w.done()
    pieces.append(sw.shell(c, 'sleeves', wide, np.minimum(d.arm_on - 0.5, d.wrist - 0.25 - d.along), d.sleeve, sleeve, turn=2 * np.pi * 0.55))

    def cuff(u, v):
        w = sw.Work(u, v, sw.linen(u, v, CREAM))
        w.h = w.h + 0.03 * sw.folds(u, v, 2.4, 54)
        w.stitches(v + d.wrist + 0.02, u, OCHRE)
        return w.done()
    pieces.append(sw.shell(c, 'cuffs', c.over(0.04, 4), np.minimum(d.along - d.wrist + 0.75, d.wrist + 0.08 - d.along), d.sleeve, cuff, turn=2 * np.pi * 0.55))

    hem = d.foot + 0.05
    fitted = [d.fit]
    grid, flat, round_, centre = sw.gown(p, fitted, waist + 0.1, hem, 1.0, n=8, deep=0.11, full=0.12)
    sw.skirt_bones(p, waist, hem)  # first of her own bones; the rest come with the hair
    half = round_.max() / 2
    flat = flat * [half, 1]
    rows = flat[:, 0, 1]

    def skirt(u, v):
        x = u * np.interp(v, rows[::-1], (round_ / round_.max())[::-1])
        w = sw.Work(u, v, sw.wool(x, v, TEAL))
        w.h = w.h + 0.03 * sw.folds(u, v, 0.55, 56)
        w.shade(1 - 0.12 * smooth(v, hem + 2.5, hem + 0.2))
        # The panel goes on down the front and opens like a path.
        edge = 0.36 + 0.42 * smooth(waist - v, 0, waist - hem)
        y = v - hem
        w.lay(smooth(edge - x, -0.01, 0.01), sw.linen(x, v, DEEP), 0.01)
        w.sewn(sw.line(x - edge, 0.035), OCHRE)
        w.sewn(sw.line(x - edge - 0.1, 0.014), STRAW)
        a, k = sw.tiled(v, 0.42)
        big = edge / 0.45
        vine(w, x, v, 0.42, 0.14, 0.3 * big, 0.12 * big, 0.95)
        w.sewn(sw.line(x, 0.014), OCHRE)
        w.sewn(sw.dot(x - edge * 0.72, a - 0.05, 0.035), RUST)
        out = smooth(x - edge, 0.12, 0.14)
        border = sw.Work(u, v, sw.linen(x, v, DEEP))
        sw.river(border, hem + 0.22, (0x69b3ae, CREAM, OCHRE, STRAW), 1.25)
        b, k = sw.tiled(x, 1.55, 0.5)
        border.sewn(sw.fish(b * np.where(k % 2, 1, -1), y - 1.98, 0.62), RUST)
        b, k = sw.tiled(x, 1.55)
        border.sewn(sw.dot(b, y - 1.98, 0.05), OCHRE)
        border.sewn(sw.line(y - 2.32, 0.035), OCHRE)
        border.sewn(sw.line(y - 1.68, 0.018), OCHRE)
        w.lay(out * smooth(2.36 - y, -0.01, 0.01), border.done())
        w.sewn(sw.line(y - 0.04, 0.05), RUST)
        return w.done()
    body_w = hips(p, grid, waist)
    later = []  # pieces that need all her bones to be there
    p.late = later
    later.append(lambda: sw.grid_piece('skirt', grid, flat, body_w, skirt, closed=True, own=sw.skirt_weights(p, grid), room=0.9, hem=0.06))

    def legs(u, v):
        return sw.knit(u, v, 0x38423f)
    r = d.rough
    leg, _ = r.limb(('upperleg01', 'lowerleg01', 'foot'), radius=0.8)
    pieces.append(sw.shell(r, 'tights', r.over(0.05 + 0.06 * smooth(-r.points[:, 1], -d.foot - 1.4, -d.foot - 0.7), 1), np.minimum.reduce([d.hip - 2.6 - r.points[:, 1], r.points[:, 1] - d.foot - 0.1, 0.5 - r.arm]), leg, legs, turn=2 * np.pi * 0.8, hem=0, room=0.45))
    slimmer(p, d, pieces[-1], 0.5, -2.2)
    over = [boots_part(p), *fit_of(pieces)]
    # ---- the sash
    g, f = sw.band(p, over, waist + 0.42, waist - 0.5, lift=0.06, rows=9, puff=0.05)
    wrap = np.linspace(0, 1, 9)[:, None]
    g[..., [0, 2]] *= 1 + 0.018 * np.sin(wrap * 21 + np.sin(np.linspace(-np.pi, np.pi, 97) * 2)[None] * 1.5)[..., None]
    g[:, -1] = g[:, 0]

    def sash(u, v):
        w = sw.Work(u, v, sw.linen(u, v, RUST))
        w.h = w.h + 0.05 * sw.folds(v * 1.2, u * 0.4, 2.6, 58, 0.25)
        w.shade(0.86 + 0.2 * sw.folds(v * 1.2, u * 0.4, 2.6, 58, 0.25))
        return w.done()
    pieces.append(sw.grid_piece('sash', g, f, hips(p, g, waist), sash, closed=True))

    def sash_end(u, v):
        w = sw.Work(u, v, sw.linen(u, v, RUST))
        w.h = w.h + 0.03 * sw.folds(u, v, 2.2, 60)
        for y, half_, col in ((0.1, 0.03, OCHRE), (0.2, 0.012, CREAM), (0.62, 0.012, CREAM), (0.72, 0.03, OCHRE)):
            w.sewn(sw.line(v - y, half_), col)
        b, k = sw.tiled(u, 0.34)
        w.sewn(sw.fish(b, v - 0.41, 0.36), CREAM)
        return w.done()
    ang = np.linspace(-np.pi, np.pi, grid.shape[1])
    for n, (at, long, off) in enumerate(((0.52, 3.3, 0.1), (0.68, 2.6, 0.05))):
        y = np.linspace(waist - 0.3, waist - 0.3 - long, 14)
        half_ = np.linspace(0.18, 0.34, 14)
        e = np.linspace(-1, 1, 7)
        q = np.zeros((14, 7, 3))
        for i, h in enumerate(y):
            row = np.stack([np.interp(h, grid[::-1, j, 1], np.hypot(grid[::-1, j, 0], grid[::-1, j, 2] - centre(h)[1])) for j in range(grid.shape[1])])
            a = at + 0.1 * np.sin(i * 0.2) * n + e * half_[i] / max(row.mean(), 1)
            rr = np.interp(a, ang, row) + off + 0.03 * np.sin(e * 5 + i * 0.3) + 0.03
            q[i] = np.stack([np.sin(a) * rr, np.full(7, h) - 0.05 * np.abs(e) * (i == 13), np.cos(a) * rr + centre(h)[1]], 1)
        ff = np.stack([e[None] * np.repeat(half_[:, None], 7, 1), np.repeat((y - y[-1])[:, None], 7, 1)], 2)

        def make(q=q, ff=ff, n=n):
            bw = np.zeros(q.shape[:2] + (len(p.rig.names),))
            bw[..., p.rig.index['root']] = 1
            own = sw.skirt_weights(p, q)
            fringe = []
            for j in range(9):
                t = j / 8 * 6
                o = q[-1, int(t)] * (1 - t % 1) + q[-1, min(6, int(t) + 1)] * (t % 1)
                x = np.linspace(0, 1, 4)[:, None]
                ln = o + [0, -0.3, 0] * x + np.array([0.02 * np.sin(j * 9), 0, 0.02]) * x
                sw.cord(p, ln, np.array([0.03, 0.035, 0.03, 0.022]), OCHRE if j % 3 else CREAM, weights=np.repeat(bw[-1, :1], 4, 0), own=np.repeat(own[-1, int(t)][None], 4, 0), sides=5)
            return sw.grid_piece(f'sash-end{n}', q, ff, bw, sash_end, own=own, key='sash-end', hem=0.03)
        later.append(make)
    # ---- the reed collar
    g, f = sw.mantle(p, over, lambda a: 0.6 + 0.02 * np.cos(a), lambda a: 0.95 + 0.28 * max(0, np.cos(a)) ** 3 + 0.12 * max(0, -np.cos(a)), lift=0.1)

    def collar(u, v):
        w = sw.Work(u, v, sw.reed(u, v, REED, STRAW, 0.17))
        return w.done()
    flat_ = np.stack([np.abs(f[..., 0]), f[..., 1]], 2)
    cw = sw.near(p, g, [d.fit], 12)
    pieces.append(sw.grid_piece('collar', g, flat_, cw, collar, closed=True, hem=0.06))
    for row, thick, col in ((0, 0.055, BARK), (-1, 0.06, BARK)):
        sw.cord(p, g[row], thick, col, weights=cw[row], look=wear.made('leather'), sides=7)
    for i, a in enumerate(range(8, 97, 8)):
        o = g[-1, a] + [0, -0.12, 0]
        pts, ff, uv = wear.ball(o + unit(g[-1, a] - [0, g[-1, a][1], 0]) * 0.05, [0.065, 0.085, 0.065], 4)
        sw.small(p, 'bead', pts, ff, uv, wear.made('leather'), rgb((RUST, TEAL, CREAM)[i % 3]) / 205, weights=cw[-1, a])
    front = (g[-1, 48] + g[0, 48]) / 2
    sw.toggle(p, g[3, 48] + [0, 0, 0.02], [1, 0, 0], unit(np.array([0, 0.6, 1.0])), 0.46, 0.075, weights=cw[3, 48])
    # ---- her horn, on a cord from the sash
    a = -0.85
    hip = np.array([np.sin(a) * 1.5, waist - 0.55, np.cos(a) * 1.5 + 0.0])
    row = np.hypot(grid[3, :, 0], grid[3, :, 2] - centre(grid[3, 0, 1])[1])
    hip[[0, 2]] = np.array([np.sin(a), np.cos(a)]) * (np.interp(a, ang, row) + 0.2) + [0, centre(hip[1])[1]]
    t = np.linspace(0, 1, 15)
    side = np.array([np.cos(a), 0, -np.sin(a)])
    horn = hip + np.outer(0.75 * np.sin(t * 2.3) - 0.35, side) + np.outer(-0.95 * (1 - np.cos(t * 2.3)) * 0.55, [0, 1, 0]) + np.outer(0.05 * np.sin(t * 3), [np.sin(a), 0, np.cos(a)])
    th = np.interp(t, [0, 0.1, 0.5, 0.92, 1], [0.045, 0.05, 0.1, 0.185, 0.21])
    pts, ff, uv = wear.tube(horn, th, 12)
    bands = np.where((t > 0.86) | ((t > 0.1) & (t < 0.2)), 1, 0) + np.where((t > 0.6) & (t < 0.7), 2, 0)
    tint = np.repeat(np.array([rgb(x) / 205 for x in (0xd9c49a, 0xa97a35, RUST)])[bands], 13, 0)
    hw = np.zeros(len(p.rig.names))
    hw[p.rig.index['root']] = 1
    sw.small(p, 'horn', pts, ff, uv, wear.made('leather'), tint, weights=hw)
    for e in (1, 12):
        x = np.linspace(0, 1, 7)[:, None]
        ln = horn[e] * (1 - x) + (hip + [0, 0.5, 0]) * x + np.array([np.sin(a), 0, np.cos(a)]) * 0.12 * np.sin(np.pi * x)
        sw.cord(p, ln, 0.022, STRAW, weights=np.repeat(hw[None], 7, 0), sides=5)
    # ---- her head
    s = face(p, set(boots.hidden), 0xf3cdb4, {'from': 'young_caucasian_female/young_lightskinned_female_diffuse.png', 'brow': dict(colour=0x6b4230, thick=0.02, sad=0.02), 'lips': 0xdb9086}, (0xc4842c, 0x54371c, 0xf6d27c))
    head = Head(p, over)
    line_ = tail_line(d, grid)
    o = head.neck
    finish(p, head, s, line_, pieces, [('hairB', 'chest', o + [0, 0.1, -0.5]), ('hairL', 'chest', o + [0.8, 0.0, 0.5])])
    dark, mid, lit = 0x26130f, 0x623524, 0xa8704c
    scalp(p, s, head, 0x3a2018)
    look = {'name': 'locks', 'colour': lock_picture(dark, mid, lit)}
    long_hair(p, head, look)
    hair.ears(p, head, [(0, 0x6e3e2a), (0.55, 0x6a3a27), (0.85, 0x3b2018), (1, 0x2a1713)], az=AZ, el=EL, tall=1.02, wide=0.9, tuft=0xf0dcc4)
    hair.tail(p, line_, [(0, mid), (0.55, 0x80482e), (0.78, 0x5a3022), (0.86, 0x2f1a14), (1, 0x241310)], rings=((0.66, 0.7, 0x4a281c),))
    slot(p, line_, grid, centre)
    return p


def boots_part(p):
    return next(q for q in p.parts if q.name == 'shoes')


class Shape:
    def __init__(self, q):
        self.points, self.weights = q.points, q.weights
        self.tris = np.array([[c[0] for c in t] for t in hair.triangles(q.faces)])


def fit_of(pieces):
    return [Shape(q) for q in pieces if q.name in ('dress', 'sleeves', 'shirt', 'vest', 'coat')]


def tail_line(d, grid, scale=1.0):
    """How a tail hangs when nothing moves it: out at the back of the hips, down, and up again at the end."""
    y = d.hip + 0.35
    k = grid[0, :, 2].argmin() if grid is not None else 0
    back = np.interp(y, grid[::-1, k, 1], grid[::-1, k, 2]) if grid is not None else d.cloth.points[np.abs(d.cloth.points[:, 1] - y) < 0.2][:, 2].min()
    o = np.array([0, y, back + 0.25])
    return o + np.array([[0, 0, 0], [0, -0.12, -0.42], [0.03, -0.62, -1.0], [0.1, -1.7, -1.55], [0.2, -3.0, -1.85], [0.3, -4.3, -2.1], [0.38, -5.2, -2.75], [0.42, -5.35, -3.6], [0.42, -4.8, -4.3], [0.4, -4.0, -4.6]]) * scale


def finish(p, head, skin_, line_, pieces, swings=(), az=AZ, el=EL):
    """All their own bones, and the cloth that hangs on them."""
    hair.plan(p, head, line_, az, el, list(swings))
    hair.grip(p, skin_)
    pieces += [f() for f in getattr(p, 'late', [])]
    of = {q.name: q for q in pieces}
    for under, over in (('dress', 'vest'), ('shirt', 'vest'), ('shirt', 'coat')):
        if under in of and over in of:
            sw.hide(of[under], of[over])
    if 'trousers' in of:
        hip = joint(p, 'upperleg01.L')[1]
        sw.hide(of['trousers'], of['skirt'], lambda q: q[:, 1] > hip - 0.5, 0.7)
    for q in pieces:
        if q.own is not None and q.own.shape[1] < len(p.extra):
            q.own = np.pad(q.own, ((0, 0), (0, len(p.extra) - q.own.shape[1])))
    sw.sew(p, pieces)
    for q in p.parts:
        if q.own is not None and q.own.shape[1] < len(p.extra):
            q.own = np.pad(q.own, ((0, 0), (0, len(p.extra) - q.own.shape[1])))


def slot(p, line_, grid, centre, colour=BARK):
    """The bound hole that the tail comes out of."""
    o, way = line_[1] * 0.75 + line_[0] * 0.25, unit(line_[1] - line_[0])
    x = np.array([1.0, 0, 0])
    y = np.cross(way, x)
    a = np.linspace(0, 2 * np.pi, 21)
    ring = o + (np.outer(np.cos(a), x) * 0.27 + np.outer(np.sin(a), y) * 0.27)
    w = np.zeros((21, len(p.rig.names)))
    w[:, p.rig.index['root']] = 1
    sw.cord(p, ring, 0.07, colour, weights=w, look=wear.made('leather'), sides=7)


def long_hair(p, head, look):
    """Parted at one side, swept over the brow, loose down the back, and one braid over the left shoulder."""
    L = Locks(3)
    r = np.random.default_rng(12)
    c = head.c

    def aside(s, back):
        """To the side of the head first, so that nothing falls over the face, and then down."""
        def flow(q, t):
            front = smooth(q[2], c[2] - 0.1, c[2] + 0.5) * (1 - smooth(abs(q[0]), 0.7, 1.0))
            return np.array([s * (2.6 * front + 0.5 * max(0, 1 - 3 * t)), -0.5 - 2.0 * t * (1 - front) + 0.3 * front, back * max(0, 1 - t * 2) - 0.8 * front])
        return flow
    # Under: wide locks that cover the head, and hang down the back.
    for ring, (el, n, long) in enumerate(((0.1, 11, 3.0), (0.5, 11, 3.5), (0.95, 9, 3.9))):
        for i in range(n):
            az = np.pi + (i / (n - 1) * 2 - 1) * (1.6 + 0.05 * ring)
            line_, outs = grow(head, az, el, long * (0.92 + 0.16 * r.random()), lambda q, t: np.array([-np.sign(q[0]) * 0.15 * t, -1.4, -0.3 * max(0, 1 - 3 * t)]), off=0.03 + 0.03 * ring, steps=10, stiff=1.2, weight=2.0, curl=0.08, seed=i + ring * 40)
            L.add(line_, outs, 0.72 + 0.1 * r.random(), arch=0.18, tip=0.1, tint=0.66 + 0.09 * ring, root=0.8)
    # Over the crown from the parting, to both sides and back.
    for i in range(22):
        k = (i + 0.5) / 22
        a = np.radians(64 + 86 * k)  # from the brow over the crown
        for s in (1, -1):
            o = c + [0.24 * (1 - k) + s * 0.04, np.sin(a), np.cos(a)]
            d = unit(o - c)
            long = (2.9 + 0.9 * k) * (0.94 + 0.12 * r.random())
            line_, outs = grow(head, np.arctan2(d[0], d[2]), np.arcsin(d[1]), long, aside(s, -0.6 - 0.4 * k), off=0.11 + 0.035 * r.random(), steps=12, stiff=1.3, weight=1.8, rise=0.04, curl=0.1, seed=100 + i * 2 + (s > 0))
            L.add(line_, outs, 0.44 + 0.14 * r.random(), arch=0.28, tint=0.9 + 0.14 * r.random(), root=0.45, tip=0.07)
    # The fringe falls over the brow to both sides of the parting.
    for i, (az, el, s, long, wide) in enumerate([(0.2, 1.0, -0.2, 1.26, 0.28), (0.12, 1.02, -0.42, 1.2, 0.32), (0.0, 1.02, -0.62, 1.36, 0.34), (-0.15, 1.02, -0.8, 1.36, 0.36), (-0.32, 1.0, -0.85, 1.52, 0.34),
                                                 (0.3, 1.0, 0.4, 1.3, 0.3), (0.42, 0.98, 0.7, 1.36, 0.34), (0.54, 0.96, 0.8, 1.52, 0.32), (0.06, 1.06, -0.35, 1.2, 0.16), (0.34, 1.04, 0.3, 1.14, 0.16)]):
        flow = lambda q, t, s=s: np.array([s * (0.9 - 0.25 * t), -1.0 - 0.5 * t, 0.6 * (1 - t) ** 2 - 0.1])
        line_, outs = grow(head, az, el, long, flow, off=0.15, steps=10, stiff=1.5, weight=0.5, rise=0.1, flick=np.array([s * 0.35, 0.0, 0.0]), seed=300 + i)
        L.add(line_, outs, wide, arch=0.3, tint=1.0 + 0.06 * r.random(), root=0.5, tip=0.03)
    # Long ones beside the face, down to the collarbone.
    for s in (1, -1):
        for i in range(8):
            flow = lambda q, t, s=s: np.array([s * (1.5 * max(0, 1 - 2.5 * t) * (abs(q[0]) < 0.75) + 0.3 - 0.45 * t), -1.6, 0.1 - 0.2 * t])
            line_, outs = grow(head, s * (0.6 + 0.145 * i), 0.66 - 0.045 * i, (1.7 + 0.2 * i) * (0.9 + 0.2 * r.random()), flow, off=0.13 + 0.02 * (i % 2), steps=12, stiff=1.3, weight=1.6, rise=0.05, curl=0.1, seed=330 + i + 20 * (s > 0))
            L.add(line_, outs, 0.34, arch=0.32, tint=0.98 + 0.08 * r.random(), root=0.6, tip=0.05)
    q = L.done(p, look, head)
    o = head.neck
    hair.swing(p, q, 'hairB', smooth(o[1] + 0.3 - q.points[:, 1], 0, 2.2) * smooth(o[2] + 0.1 - q.points[:, 2], 0, 0.4))
    # The braid, from behind her left ear to the front of the shoulder.
    start = head.at(1.35, -0.1, 0.12)
    o = head.neck
    pts = np.array([start, start + [0.12, -0.5, 0.02], [0.8, o[1] + 0.1, o[2] + 0.55], [0.82, o[1] - 0.7, o[2] + 1.15], [0.78, o[1] - 1.6, o[2] + 1.5], [0.74, o[1] - 2.7, o[2] + 1.55]])
    from semi_face import curve
    line_ = curve(pts, 30)
    fixed, outs = [], []
    for q in line_:
        q, n = head.out(q, 0.16)
        fixed.append(q), outs.append(unit(n + [0.2, 0, 0.5]))
    b, mid, way, n = braid(p, head, np.array(fixed), np.array(outs), 0.42, look, 6)
    T = Locks(9)
    x = np.linspace(0, 1, 6)[:, None]
    for i in range(7):
        w = unit(way[-1] + r.normal(0, 0.2, 3))
        T.add(mid[-1] + n[-1] * 0.08 + w * 0.5 * x * (0.8 + 0.4 * r.random()), np.tile(unit(n[-1] + r.normal(0, 0.4, 3)), (6, 1)), 0.2)
    q = T.done(p, look, head)
    at = mid[-2] + n[-2] * 0.07
    hw = hair.hangs(p, head, at[None])[0]
    for part in (b, q, sw.toggle(p, at - n[-2] * 0.05, way[-1], n[-1], 0.3, 0.125, (RUST, CREAM, TEAL), weights=hw, sides=10)):
        hair.swing(p, part, 'hairL', smooth(o[1] - part.points[:, 1], 0, 1.4))



# ---- hair that is short, or tied

def line_of_hair(az, front=0.74, side=0.0, back=-0.62):
    return np.interp(np.abs(az), [0, 0.75, 1.0, 1.3, 1.7, 2.3, np.pi], [front, front - 0.06, side + 0.3, side - 0.25, side - 0.3, back + 0.06, back])


def tousled(p, head, look, count, long, wide, whorl=(0.25, 1.25), lift=0.1, wild=0.35, fringe=(), back=None, seed=5, front=0.74, steps=8, under=0.7, stiff=1.3, weight=1.0, sides=0.95):
    """Short locks that grow out from a whorl at the crown. `long` is a function of the way round, 0 in front."""
    L = Locks(seed)
    r = np.random.default_rng(seed)
    w = head.way(*whorl)
    gold = np.pi * (3 - 5 ** 0.5)
    for layer, (n, off, tint) in enumerate(((count // 2, 0.04, under), (count, lift, 1.0))):
        for i in range(n * 2):
            d = np.array([0, 1.0, 0])
            y = 1 - (i + 0.5) / n
            x = np.sqrt(max(0, 1 - y * y))
            d = np.array([x * np.sin(i * gold), y, x * np.cos(i * gold)])
            az, el = np.arctan2(d[0], d[2]), np.arcsin(y)
            if el < line_of_hair(az, front):
                continue
            if layer and min(np.hypot(*(np.array([(az - s * AZ) * np.cos(el), el - EL]))) for s in (1, -1)) < 0.2:
                continue  # an ear stands here
            own_ = r.normal(0, wild, 3) * (0.5 if abs(az) > 1.7 else 1)

            def flow(q, t, own_=own_, off=off, layer=layer):
                e = unit(q - head.c)
                out = unit(e - w * (e @ w) + 1e-6)
                return out + own_ * (0.5 + t) + lies(head, q, off + (0.06 + 0.16 * t) * (1 + layer))
            behind = smooth(abs(az), 1.5, 2.0) * smooth(0.75 - el, 0, 0.3)  # longer and softer there
            l = (1 + 0.45 * behind) * long(abs(az)) * (0.8 + 0.4 * r.random()) * (1.1 if layer else 1)
            line_, outs = grow(head, az, el, l, flow, off=off + 0.05 * r.random() * layer, steps=steps, stiff=stiff, weight=weight * (1 + 1.3 * behind), rise=0.06 * layer, seed=i, flick=(lambda q, b=behind: unit(q - head.c) * 0.2 * (1 - b)) if layer else None)
            L.add(line_, outs, wide * (0.85 + 0.4 * r.random()) * (1 if layer else 1.3), arch=0.3 - 0.1 * behind, tint=tint * (0.94 + 0.12 * r.random()), root=0.6 + 0.2 * behind, tip=0.04, belly=0.35 + 0.2 * behind)
    for s in (1, -1):  # before the place where other people have their ears
        for i in range(5):
            flow = lambda q, t, s=s: np.array([s * 0.15, -1.5, -0.1]) + lies(head, q, 0.2)
            line_, outs = grow(head, s * (0.84 + 0.09 * i), 0.66 - 0.05 * i, sides * (0.85 + 0.25 * r.random()), flow, off=0.12 + 0.02 * (i % 2), steps=7, stiff=1.3, weight=1.3, curl=0.12, seed=70 + i)
            L.add(line_, outs, 0.27, arch=0.3, tint=0.94 + 0.1 * r.random(), root=0.65, tip=0.04)
    for i, (az, el, s, l, wd) in enumerate(fringe):
        flow = lambda q, t, s=s: np.array([s * (0.8 + 0.2 * t), -1.0 - 0.4 * t, 0.6 * (1 - t) ** 2 - 0.1])
        line_, outs = grow(head, az, el, l, flow, off=0.15, steps=8, stiff=1.5, weight=0.5, rise=0.1, flick=np.array([s * 0.5, 0, 0.1]), seed=300 + i)
        L.add(line_, outs, wd, arch=0.3, tint=1.0 + 0.08 * r.random(), root=0.5, tip=0.03)
    return L


def bunches(p, head, look, colours, long=1.5):
    """Combed from a parting in the middle to two bunches low at the sides, with a fringe."""
    L = Locks(6)
    r = np.random.default_rng(8)
    c = head.c
    ties = {s: head.at(s * 1.95, -0.22, 0.2) for s in (1, -1)}
    for layer, (off, n, tint) in enumerate(((0.04, 15, 0.72), (0.1, 17, 1.0))):
        for s in (1, -1):
            for i in range(n):
                k = (i + 0.5) / n
                a = np.radians(50 + 150 * k)
                o = np.array([s * (0.05 + 0.02 * layer), np.sin(a), np.cos(a)])
                az, el = np.arctan2(o[0], o[2]), np.arcsin(unit(o)[1])
                start = head.at(az, el, off)
                # Over the head, straight to the tie.
                e = unit(ties[s] - c)
                t = np.linspace(0, 1, 11)[:, None]
                way = unit(unit(start - c) * (1 - t) + e * t + np.array([s * 0.55, 0, 0.35 * (1 - k)]) * np.sin(np.pi * t) * 0.9)
                line_ = np.array([c + d * (head.far(d) + off + 0.04 * np.sin(np.pi * x) + 0.02 * r.random()) for d, x in zip(way, t[:, 0])])
                line_[-1] = ties[s] + r.normal(0, 0.04, 3)
                L.add(line_, way, 0.36 + 0.06 * layer, arch=0.24, tint=tint * (0.95 + 0.1 * r.random()), root=0.5, tip=0.35)
    for s in (1, -1):
        for i in range(8):  # from the temples, over where other people have their ears
            a0, e0 = s * (0.82 + 0.06 * i), 0.72 - 0.125 * i
            e = unit(ties[s] - c)
            t = np.linspace(0, 1, 9)[:, None]
            way = unit(unit(head.at(a0, e0) - c) * (1 - t) + e * t)
            L.add(np.array([c + d * (head.far(d) + 0.07 + 0.012 * i + 0.03 * np.sin(np.pi * x)) for d, x in zip(way, t[:, 0])]), way, 0.3, arch=0.24, tint=0.9 + 0.1 * r.random(), root=0.6, tip=0.4)
        for i in range(4):
            flow = lambda q, t, s=s: np.array([s * 0.1, -1.5, 0.15])
            line_, outs = grow(head, s * (0.86 + 0.09 * i), 0.5 - 0.06 * i, 1.25 + 0.12 * (i % 2), flow, off=0.15, steps=9, stiff=1.3, weight=1.4, curl=0.1, seed=70 + i)
            L.add(line_, outs, 0.26, arch=0.3, tint=1.0, root=0.6, tip=0.04)
    loose = {}
    for s in (1, -1):
        o = ties[s]
        loose[s] = L.n
        for i in range(20):
            a = i * 2.4
            out = np.array([s * (0.5 + 0.5 * np.cos(a)), 0.1, np.sin(a) * 0.9])
            f = (i % 4 + 1) / 4
            t = np.linspace(0, 1, 9)
            l = long * (0.75 + 0.35 * r.random())
            line_ = o + np.outer(np.sin(np.minimum(t * 1.9, np.pi * 0.72)) * 0.34 * f, out) + np.outer(0.1 * np.sin(t * 3) - l * t ** 1.25, [0, 1, 0]) + np.outer(0.12 * t, [s, 0, 0.3])
            ns = unit(np.outer(np.ones(9), out) + [0, 0.15, 0])
            fixed = np.array([head.out(q, 0.08)[0] for q in line_])
            L.add(fixed, ns, 0.3, arch=0.3, tint=0.9 + 0.16 * r.random(), root=0.35, tip=0.05)
    for i, (az, el, s, l, wd) in enumerate([(0.03, 1.0, 0.12, 1.08, 0.28), (-0.14, 1.0, -0.12, 1.12, 0.3), (0.2, 1.0, 0.25, 1.12, 0.3), (-0.3, 0.98, -0.35, 1.16, 0.3), (0.36, 0.98, 0.4, 1.16, 0.3), (-0.46, 0.94, -0.5, 1.3, 0.28), (0.52, 0.94, 0.55, 1.3, 0.28),
                                           (-0.06, 1.06, 0.1, 0.95, 0.16), (0.12, 1.06, -0.1, 0.95, 0.16), (-0.66, 0.84, -0.3, 1.5, 0.22), (0.72, 0.84, 0.3, 1.5, 0.22)]):
        flow = lambda q, t, s=s: np.array([s * (0.9 - 0.2 * t), -1.0 - 0.5 * t, 0.6 * (1 - t) ** 2 - 0.1])
        line_, outs = grow(head, az, el, l, flow, off=0.14, steps=9, stiff=1.5, weight=0.5, rise=0.1, seed=300 + i)
        L.add(line_, outs, wd, arch=0.3, tint=1.0 + 0.06 * r.random(), root=0.55, tip=0.04)
    q = L.done(p, look, head)
    for s, x in ((1, 'L'), (-1, 'R')):
        on = (np.arange(len(q.points)) >= loose[s]) & (np.arange(len(q.points)) < loose[s] + 20 * 45)
        q.weights[on] = hair.bone(p, 'head', on.sum())
        hair.swing(p, q, f'hair{x}', on * smooth(ties[s][1] + 0.1 - q.points[:, 1], 0, 0.5))
    for s in (1, -1):
        o = ties[s] + np.array([s * 0.05, -0.05, 0])
        sw.toggle(p, o + np.array([s * 0.1, 0.02, 0.05]), [0.1, 0.35, 1.0], [s, 0, 0.1], 0.42, 0.09, colours, weights=hair.hangs(p, head, o[None])[0])


# ---- more to wear

def off_arms(p, w):
    """A strap lies on the shoulder and stays there when the arm goes up."""
    w = w.copy()
    arm = [i for i, b in enumerate(p.rig.names) if b.startswith(('upperarm', 'lowerarm', 'shoulder', 'wrist', 'metacarpal', 'finger'))]
    w[..., p.rig.index['spine01']] += w[..., arm].sum(-1)
    w[..., arm] = 0
    return w


def slimmer(p, d, piece, much=0.42, low=0.15):
    """Tights that a skirt hides are drawn in over the thigh, so that they stay under it whatever the legs do."""
    q = piece.points
    hip, knee = joint(p, 'upperleg01.L'), joint(p, 'lowerleg01.L')
    t = np.clip((hip[1] - q[:, 1]) / (hip[1] - knee[1]), 0, 1)
    c = np.stack([np.sign(q[:, 0]) * (hip[0] + (knee[0] - hip[0]) * t), q[:, 1], hip[2] + (knee[2] - hip[2]) * t], 1)
    k = much * smooth(q[:, 1], knee[1] + low, knee[1] + low + 1.15)
    piece.points = q + (c - q) * k[:, None]
    return piece


def sling(p, over, side, high, low, wide=0.1, colour=BARK, lift=0.07):
    """A strap from one shoulder across chest and back to the other hip. `side` is where the hip is: 1 for the left."""
    neck = joint(p, 'neck01')
    top, far = neck[1] - high, 0.78
    k = np.linspace(0, 1, 15)
    end = np.array([side * 1.25, low])
    down = np.stack([-side * far + (end[0] + side * far) * k, top + (end[1] - top) * k], 1)
    f, b = wear.surface(over, down, 2, 1), wear.surface(over, down[::-1], 2, -1)
    o = wear.surface(over, np.stack([np.full(5, -side * far), np.linspace(b[-1, 2], f[0, 2], 7)[1:-1]], 1), 1, 1)
    line_ = np.concatenate([b, o, f])
    for _ in range(4):
        line_[1:-1] = (line_[:-2] + line_[1:-1] * 2 + line_[2:]) / 4
    way = unit(np.gradient(line_, axis=0))
    out = line_ - [0, neck[1] - 1.9, neck[2]]
    out[:, 0] *= 0.5
    out = unit(out - way * (out * way).sum(1)[:, None])
    across = np.cross(way, out)
    g = line_[:, None] + across[:, None] * (np.array([-1, 0, 1]) * wide)[None, :, None] + out[:, None] * lift
    wear.sheet(p, 'strap', g, wear.made('leather'), colour, 1.5, weights=off_arms(p, sw.near(p, g, [*over], 8)), hem=0.04)
    return line_, out


def basket(p, at, out, size, weights, own, painted_name='basket', lid_=True):
    """A small basket of split reeds, flat on the side where it hangs."""
    w, h, deep = size
    out = unit(np.array(out, float))
    side = np.cross([0, 1.0, 0], out)
    a = np.linspace(-np.pi, np.pi, 25)
    prof = np.array([[0.0, 0.0], [0.86, 0.0], [0.95, 0.12], [1.0, 0.5], [0.92, 0.86], [0.96, 1.0], [0.9, 1.06], [0.45, 1.12], [0.0, 1.14]])
    g = np.zeros((len(prof), 25, 3))
    for i, (r, y) in enumerate(prof):
        flat_back = np.maximum(np.cos(a), -0.35)
        g[i] = at + np.outer(np.sin(a) * r * w / 2, side) + np.outer(flat_back * r * deep, out) + [0, (y - 1) * h, 0]
    far = np.r_[0, np.cumsum(np.hypot(np.diff(prof[:, 0]) * w / 2, np.diff(prof[:, 1]) * h))]
    flat_ = np.stack([np.repeat((a * w / 2.4)[None], len(prof), 0), np.repeat(far[:, None], 25, 1)], 2)
    ww = np.tile(weights, (len(prof), 25, 1))
    oo = np.tile(own, (len(prof), 25, 1)) if own is not None else None

    def painted(u, v):
        return sw.Work(u, v, sw.reed(u, v, REED, STRAW, 0.12)).done()
    q = sw.grid_piece(painted_name, g, flat_, ww, painted, closed=True, hem=0, own=oo)
    rim = g[5] + 0
    sw.cord(p, rim, 0.05, BARK, weights=ww[5], own=oo[5] if own is not None else None, look=wear.made('leather'), sides=6)
    sw.toggle(p, at + out * deep * 1.02 + [0, -0.12, 0], [0, 1, 0], out, 0.3, 0.06, weights=weights, own=own, sides=7)
    return q


def trousers(p, d, colour, bag=0.16, end=0.9, patch=None, weave=sw.wool):
    """Loose trousers, gathered where they go into the boots, `end` over the ankle."""
    c = d.cloth
    q = c.points
    knee, foot = d.knee, d.foot
    lift = 0.07 + bag * smooth(q[:, 1], foot + end, foot + end + 1.0) * (1 - smooth(q[:, 1], d.hip - 0.6, d.hip + 0.6))

    def painted(u, v):
        y = v - d.leg_end
        w = sw.Work(u, v, weave(u, v, colour))
        w.h = w.h + 0.035 * sw.folds(v * 0.8, u, 0.9, 70, 0.6)
        w.stitches(np.abs(u) - 1.25, v, BARK)
        if patch is not None:
            at_knee = np.maximum(np.abs(u + 0.05) - 0.42, np.abs(v - d.knee_at) - 0.45)
            w.lay(smooth(-at_knee, -0.01, 0.01), sw.linen(u, v, patch), 0.02)
            w.stitches(at_knee + 0.06, u + v, CREAM)
        return w.done()
    piece = sw.shell(c, 'trousers', c.over(lift, 5), np.minimum.reduce([0.5 - d.arm_on, d.waist + 0.2 - q[:, 1], q[:, 1] - foot - end]), d.leg, painted, turn=2 * np.pi * 0.8)
    # Over the joint they stay with the hips, as what is worn over them does, or a lap would come through it.
    w = piece.weights
    stay = smooth(piece.points[:, 1], d.hip - 0.35, d.hip + 0.3)[:, None]
    root = np.zeros(w.shape[1])
    root[p.rig.index['root']] = 1
    leg = [i for i, b in enumerate(p.rig.names) if b.startswith(('upperleg', 'lowerleg'))]
    moved = w[:, leg].sum(1, keepdims=True) * stay
    w[:, leg] *= 1 - stay
    piece.weights = w + moved * root
    return piece


def shafts(p, d, colour, tall=2.2, straps=True):
    """The upper part of high boots, with a turned edge and a strap."""
    c = d.cloth
    q = c.points

    def painted(u, v):
        w = sw.Work(u, v, sw.leather(u, v, colour))
        w.h = w.h + 0.03 * sw.folds(v, u, 1.2, 74, 0.2)
        w.stitches(np.abs(u) - 0.02, v, STRAW)
        y = v - (d.leg_end + tall)
        w.lay(smooth(y + 0.45, -0.01, 0.01), sw.leather(u, v, colour + 0x141008), 0.03)
        w.stitches(y + 0.37, u, STRAW)
        return w.done()
    piece = sw.shell(c, 'shafts', c.over(0.13 + 0.07 * smooth(q[:, 1], d.foot + tall - 0.9, d.foot + tall), 4), np.minimum(q[:, 1] - d.foot - 0.02, d.foot + tall - q[:, 1]), d.leg, painted, turn=2 * np.pi * 0.8, hem=0.07)
    if straps:
        for s, side in ((1, 'L'), (-1, 'R')):
            o = joint(p, f'foot.{side}') + [0, tall * 0.55, 0]
            o[2] = (d.cloth.points[(np.abs(q[:, 1] - o[1]) < 0.15) & (d.cloth.side == s)][:, 2].min() + d.cloth.points[(np.abs(q[:, 1] - o[1]) < 0.15) & (d.cloth.side == s)][:, 2].max()) / 2
            w = np.zeros(len(p.rig.names))
            w[p.rig.index[f'lowerleg01.{side}']] = 1
            a = np.linspace(0, 2 * np.pi, 19)
            part = [Shape(piece)]
            dirs = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
            r = np.array([0.0] * 19)
            near_ = piece.points[(np.sign(piece.points[:, 0]) == s) & (np.abs(piece.points[:, 1] - o[1]) < 0.25)]
            o[0] = (near_[:, 0].min() + near_[:, 0].max()) / 2
            flat_ = near_ - o
            an, rr = np.arctan2(flat_[:, 0], flat_[:, 2]), np.hypot(flat_[:, 0], flat_[:, 2])
            r = np.array([rr[np.abs(np.angle(np.exp(1j * (an - x)))) < 0.35].max() for x in a])
            ring = o + dirs * (r + 0.03)[:, None]
            sw.cord(p, ring, 0.045, BARK, weights=np.tile(w, (19, 1)), look=wear.made('leather'), sides=5)
            sw.toggle(p, o + np.array([s * (r[5] + 0.05), 0, 0]), [0, 1, 0.2], [s, 0, 0], 0.26, 0.06, weights=w, sides=7)
    return piece


def shirt(p, d, colour, end, puff=0.14, fine=None, name='sleeves', border=None, gathered=True):
    """Sleeves down to `end` along the arm, loose and gathered there."""
    c = d.cloth
    lift = 0.06 + puff * np.sin(np.pi * np.clip((d.along - 0.3) / (end - 0.3), 0, 1)) ** 0.8 * (0.35 + 0.65 * smooth(d.along, d.elbow * 0.6, end))

    def painted(u, v):
        w = sw.Work(u, v, (fine or sw.linen)(u, v, colour))
        w.h = w.h + 0.04 * sw.folds(u, v, 1.3, 62, 0.25) * smooth(np.abs(v + end * 0.5), 0, end * 0.5) + 0.02 * sw.folds(v, u, 1.0, 63, 0.5)
        y = v + end
        w.lay(smooth(0.2 - y, -0.01, 0.01), (fine or sw.linen)(u, v, border or colour), 0.02)
        w.stitches(y - 0.24, u, border or BARK)
        return w.done()
    piece = sw.shell(c, name, c.over(lift, 5), np.minimum(d.arm_on - 0.5, end - d.along), d.sleeve, painted, turn=2 * np.pi * 0.55)
    return piece


def girl():
    """Finds things: an ochre dress to the knee, a cream pinafore with fish along its hem, thick tights, and a basket for
    what she found."""
    p = SemiPerson('cat-girl', dict(
        gender='female', years=9, races={'caucasian': 0.4, 'asian': 0.35, 'african': 0.25}, height=0.5, weight=0.28, muscle=0.35, tall=1.3, arms=(15, 4, 20), astride=1.0,
        mood={'mouth-corner-puller': 0.8}, details={**SLIGHT, **SOFT, 'head/head-round': 0.4, 'nose/nose-scale-horiz-decr': 0.3, 'mouth/mouth-scale-horiz-decr': 0.2, 'eyes/*eye-height2-incr': 0.5, 'eyes/*eye-height3-incr': 0.4},
        face=dict(open=(0.115, 0.1), ball=(1.74, 2.3, 1.0), jaw=0.1, cheeks=0.08, head=1.17, sheet=(0.95, 1.1, 0.84, 0.72)), faces={'jaw': 1.3, 'round': 0.8}))
    d = Dressed(p)
    c = d.cloth
    boots = shoes(p, 0x6a4128, 'shoes01')
    pieces = []
    q = c.points
    waist = d.waist + 0.25
    under = c.over(0.06, 8)

    def dots(w, u, v, colour, step=0.34):
        b, k = sw.tiled(v, step)
        a_, _ = sw.tiled(u, step, 0.0)
        a2, _ = sw.tiled(u, step, 0.5)
        return w.sewn(sw.dot(np.where(k % 2, a2, a_), b, 0.03), colour)

    def bodice(u, v):
        w = sw.Work(u, v, sw.linen(u, v, OCHRE))
        return dots(w, u, v, CREAM).done()
    pieces.append(sw.shell(c, 'dress', under, np.minimum.reduce([0.5 - d.arm_on, d.collar(0.12), q[:, 1] - waist + 0.3]), d.body, bodice, key='bodice'))

    def sleeve(u, v):
        w = sw.Work(u, v, sw.linen(u, v, OCHRE))
        w.h = w.h + 0.04 * sw.folds(u, v, 1.4, 62, 0.25)
        dots(w, u, v, CREAM)
        y = v + d.wrist - 0.1
        w.lay(smooth(0.24 - y, -0.01, 0.01), sw.linen(u, v, RUST), 0.02)
        w.sewn(sw.line(y - 0.12, 0.014), CREAM)
        return w.done()
    lift = 0.06 + 0.09 * np.sin(np.pi * np.clip((d.along - 0.2) / (d.wrist - 0.3), 0, 1)) ** 0.8
    pieces.append(sw.shell(c, 'sleeves', c.over(lift, 5), np.minimum(d.arm_on - 0.5, d.wrist - 0.1 - d.along), d.sleeve, sleeve, turn=2 * np.pi * 0.55))
    hem = d.knee - 0.75
    sw.skirt_bones(p, waist, hem)
    # The pinafore: a bib with wide straps, and a full skirt.
    vest = c.over(0.1, 9)
    front = q[:, 2] > d.centre(q[:, 1])
    deep = d.neck[1] - 0.62 - q[:, 1]
    x = np.abs(q[:, 0])
    # Square in front and behind, between the two straps.
    square = np.maximum(deep, x - 0.4)

    def bib(u, v):
        w = sw.Work(u, v, sw.linen(u, v, CREAM))
        y = v - (d.neck[1] - 0.62)
        w.sewn(sw.line(y + 0.14, 0.02) + 9 * (u > 0.62), RUST)
        for k, col in ((0.0, RUST), (0.42, TEAL)):
            w.sewn(sw.leaf(*sw.turned(u - k, y + 0.62, 0.0), 0.3, 0.13) if k == 0 else sw.leaf(*sw.turned(u - 0.06, y + 0.68, -0.9), 0.3, 0.1), col)
        w.sewn(np.maximum(np.abs(u) - 0.014, np.maximum(y + 0.62, -(y + 0.95))), TEAL)
        w.stitches(y + 0.06 + 9 * (u > 0.62), u, OCHRE)
        return w.done()
    pieces.append(sw.shell(c, 'vest', vest, np.minimum.reduce([0.44 - d.arm_on, square, d.collar(0.0), q[:, 1] - waist + 0.3]), d.body, bib, hem=0.06))
    grid, flat, round_, centre = sw.gown(p, [d.fit], waist + 0.12, hem + 0.55, 0.5, n=9, deep=0.1, full=0.26, cols=89, rows=16, lift=0.1)
    half = round_.max() / 2
    rows = flat[:, 0, 1]
    low = hem + 0.55

    def over_skirt(u, v):
        xx = u * np.interp(v, rows[::-1], (round_ / round_.max())[::-1])
        w = sw.Work(u, v, sw.linen(xx, v, CREAM))
        w.h = w.h + 0.05 * sw.folds(u, v, 1.1, 56) * smooth(v, low, waist)
        y = v - low
        w.sewn(sw.line(y - 0.1, 0.03), RUST)
        w.sewn(sw.line(y - 0.19, 0.012), OCHRE)
        b, k = sw.tiled(xx, 0.66, 0.5)
        w.sewn(sw.fish(np.where(k % 2, b, -b), y - 0.42, 0.5), TEAL)
        b, k = sw.tiled(xx, 0.66)
        w.sewn(sw.dot(b, y - 0.42, 0.035), OCHRE)
        w.sewn(sw.line(y - 0.66 - 0.03 * np.sin(xx * 9.5), 0.016), TEAL)
        # A pocket at each side, with a pale seam.
        pk = np.maximum(np.abs(xx - 0.95) - 0.34, np.abs(v - (waist - 1.15)) - 0.34)
        pk = np.maximum(pk, np.hypot(np.maximum(np.abs(xx - 0.95) - 0.16, 0), np.minimum(v - (waist - 1.28), 0)) - 0.2)
        w.lay(smooth(-pk, -0.01, 0.01), sw.linen(xx, v, 0xe0cfa8), 0.02)
        w.stitches(pk + 0.045, xx + v, RUST)
        w.sewn(np.maximum(pk + 0.02, sw.line(v - (waist - 0.88), 0.03)), RUST)
        return w.done()
    later = p.late = []
    later.append(lambda: sw.grid_piece('skirt', grid, flat * [half, 1], hips(p, grid, waist), over_skirt, closed=True, own=sw.skirt_weights(p, grid), hem=0.06))
    grid2, flat2, round2, _ = sw.gown(p, [d.fit], low + 1.2, hem, 0.28, n=9, deep=0.09, full=0.0, cols=65, rows=7, lift=0.3, seed=1)

    def skirt(u, v):
        w = sw.Work(u, v, sw.linen(u, v, OCHRE))
        dots(w, u, v - hem - 0.3, CREAM)
        w.sewn(sw.line(v - hem - 0.07, 0.035), RUST)
        return w.done()
    later.append(lambda: sw.grid_piece('under', grid2, flat2 * [round2.max() / 2, 1], hips(p, grid2, waist), skirt, closed=True, own=sw.skirt_weights(p, grid2), hem=0.05))

    def legs(u, v):
        w = sw.Work(u, v, sw.knit(u, v, 0x55683f))
        return w.done()
    r = d.rough
    leg, _ = r.limb(('upperleg01', 'lowerleg01', 'foot'), radius=0.8)
    pieces.append(sw.shell(r, 'tights', r.over(0.05 + 0.06 * smooth(-r.points[:, 1], -d.foot - 1.4, -d.foot - 0.7), 1), np.minimum.reduce([d.hip - 1.35 - r.points[:, 1], r.points[:, 1] - d.foot - 0.1, 0.5 - r.arm]), leg, legs, turn=2 * np.pi * 0.8, hem=0))
    slimmer(p, d, pieces[-1], 0.5)
    over = [boots_part(p), *fit_of(pieces)]
    # A cord round the waist, tied in front.
    g, _ = sw.band(p, over, waist + 0.1, waist, lift=0.09, rows=2, puff=0)
    for row in (0, 1):
        sw.cord(p, g[row], 0.05, TEAL, weights=hips(p, g[row], waist), sides=6, tile=0.3)
    tie = g[0, 48] + [0, -0.05, 0.05]
    sw.toggle(p, tie, [1, 0.1, 0], [0, 0, 1], 0.34, 0.07, (RUST, CREAM, TEAL), weights=hips(p, tie[None], waist)[0])
    line_, _ = sling(p, over, -1, 0.3, d.hip + 0.55)
    at = np.array([-1.72, d.hip + 0.35, centre(d.hip)[1] + 0.05])
    later.append(lambda: basket(p, at, [-1, 0, 0.12], (1.05, 0.72, 0.36), hips(p, at[None], waist + 9)[0], None))
    # What she found today: a feather and a reed mace stand out of the basket.
    hw = np.zeros(len(p.rig.names))
    hw[p.rig.index['root']] = 1
    o = at + [-0.1, 0.1, 0.2]
    t = np.linspace(0, 1, 7)[:, None]
    F = Locks(2)
    F.add(o + t * [-0.25, 0.85, 0.2], np.tile(unit(np.array([-1, 0.1, 0.4])), (7, 1)), 0.24, arch=0.12, root=0.25, tip=0.05)
    s = face(p, set(boots.hidden), 0xe3b08c, {'from': 'young_caucasian_female/young_lightskinned_female_diffuse.png', 'smile': 0.1, 'brow': dict(colour=0x33241f, thick=0.02, up=0.35, arch=0.035, sad=0.045), 'lips': 0xcd7f70, 'rosy': 1.0},
             (0x3f9a86, 0x1b4548, 0xaee8c4), 0.66, 'child')
    head = Head(p, over)
    tl = tail_line(d, grid, 0.74)
    finish(p, head, s, tl, pieces, [(f'hair{x}', 'head', head.at(k * 1.95, -0.22, 0.2)) for x, k in (('L', 1), ('R', -1))])
    f = F.done(p, hair.tuft_look(0xe9eef0), head, 'feather')
    f.weights = np.tile(hw, (len(f.points), 1))
    sw.small(p, 'mace', *wear.tube(o + [0.02, 0, -0.25] + np.linspace(0, 1, 8)[:, None] * [-0.12, 0.95, -0.1], np.array([0.02, 0.02, 0.02, 0.02, 0.07, 0.07, 0.07, 0.015]), 7), wear.made('leather'), rgb(0x8a5a34) / 205, weights=hw)
    dark, mid, lit = 0x151013, 0x382a2b, 0x7d6159
    scalp(p, s, head, 0x241b1c)
    bunches(p, head, {'name': 'locks', 'colour': lock_picture(dark, mid, lit)}, (RUST, CREAM, OCHRE), 1.35)
    hair.ears(p, head, [(0, 0x40302f), (0.6, 0x382a2a), (0.85, 0x1d1517), (1, 0x171113)], az=AZ, el=EL, tall=0.9, wide=0.86, tuft=0xf3e6d8)
    hair.tail(p, tl, [(0, 0x40302f), (0.72, 0x3a2b2b), (0.8, 0xf1e6d8), (1, 0xfbf3e8)], thick=(0.16, 0.28, 0.34, 0.12))
    slot(p, tl, grid, centre, RUST)
    return p


def boy():
    """Going to be a fisherman: a striped jersey under an oiled waistcoat, patched trousers, boots, and a creel with a float."""
    p = SemiPerson('cat-boy', dict(
        gender='male', years=9, races={'caucasian': 0.75, 'asian': 0.25}, height=0.5, weight=0.28, muscle=0.35, tall=1.33, arms=(15, 4, 20), astride=2.0,
        mood={'mouth-corner-puller': 0.45}, details={**SLIGHT, **SOFT, 'head/head-round': 0.35, 'nose/nose-scale-horiz-decr': 0.2, 'mouth/mouth-scale-horiz-decr': 0.1, 'eyes/*eye-height2-incr': 0.5, 'eyes/*eye-height3-incr': 0.4},
        face=dict(open=(0.11, 0.092), ball=(1.72, 2.2, 1.0), jaw=0.12, cheeks=0.06, head=1.17, sheet=(0.9, 1.2, 0.8, 0.9)), faces={'jaw': 1.3, 'round': 0.8}))
    d = Dressed(p)
    c = d.cloth
    q = c.points
    boots = shoes(p, 0x5d4630, 'shoes03')
    pieces = [trousers(p, d, 0x8a6844, 0.1, 0.95, patch=TEAL)]

    def striped(along):
        def painted(u, v):
            w = sw.Work(u, v, sw.knit(u, v, CREAM, 11))
            b, _ = sw.tiled(v if along else v, 0.42)
            w.lay(smooth(0.085 - np.abs(b), -0.008, 0.008), sw.knit(u, v, RUST, 11))
            return w.done()
        return painted
    pieces.append(sw.shell(c, 'shirt', c.over(0.05, 8), np.minimum.reduce([0.5 - d.arm_on, d.collar(0.22), q[:, 1] - d.hip - 0.3]), d.body, striped(1)))
    end = d.wrist - 0.12
    pieces.append(sw.shell(c, 'sleeves', c.over(0.05 + 0.05 * smooth(d.along, 0.5, end - 0.5) * (1 - smooth(d.along, end - 0.5, end)), 5), np.minimum(d.arm_on - 0.5, end - d.along), d.sleeve, striped(0), turn=2 * np.pi * 0.55, key='arm'))
    x, front = np.abs(q[:, 0]), q[:, 2] > d.centre(q[:, 1])
    vee = d.neck[1] - 0.2 - q[:, 1] + np.where(front, 1.1 * x - 0.55 + 0.35, 0.0)
    bottom = d.waist - 0.1

    def waistcoat(u, v):
        w = sw.Work(u, v, sw.leather(u, v, 0x2c5a66))
        w.h = w.h + 0.03 * sw.folds(v, u, 0.5, 80, 0.4)
        w.stitches(u - 0.2, v, STRAW)
        w.stitches(u - 1.62, v, STRAW)
        return w.done()
    coat = sw.shell(c, 'vest', c.over(0.11 + 0.04 * smooth(-q[:, 1], -d.waist, -d.hip), 10), np.minimum.reduce([0.32 - d.arm_on, vee, q[:, 1] - bottom, np.where(front, x - 0.03, 9)]), d.body, waistcoat, hem=0.08)
    pieces.append(coat)
    # Its lower part is cut full, to climb in, with two deep pockets.
    edge = d.hip - 1.25
    waist = d.waist + 0.1
    sw.skirt_bones(p, waist, edge)
    grid, flat, round_, centre = sw.gown(p, [Shape(pieces[0]), Shape(coat)], waist, edge, 0.3, n=7, deep=0.05, full=0.08, cols=73, rows=9, lift=0.03, gap=0.05)
    half = round_.max() / 2

    def smock(u, v):
        w = sw.Work(u, v, sw.leather(u, v, 0x2c5a66))
        w.h = w.h + 0.035 * sw.folds(u, v, 0.8, 82) * smooth(v, edge, waist)
        w.stitches(v - edge - 0.12, u, STRAW)
        w.stitches(u - 0.2, v, STRAW)
        mid = (edge + waist) / 2 - 0.05
        pk = np.maximum(np.abs(u - 0.95) - 0.36, np.abs(v - mid) - 0.36)
        w.lay(smooth(-pk, -0.01, 0.01), sw.leather(u, v, 0x24505c), 0.025)
        w.stitches(pk + 0.05, u + v, STRAW)
        w.lay(smooth(-np.maximum(pk + 0.0, np.abs(v - mid - 0.26) - 0.11), -0.01, 0.01), sw.leather(u, v, 0x34707f), 0.03)
        return w.done()
    pieces.append(shafts(p, d, 0x5d4630, 1.45))
    over = [boots_part(p), *fit_of(pieces)]
    for i in range(3):
        y = d.waist + 1.5 - i * 0.55
        o = wear.surface([Shape(coat)], np.array([[0.14, y], [-0.14, y]]), 2, 1).mean(0)
        sw.toggle(p, o + [0, 0, 0.02], [1, 0.05, 0], [0, 0, 1], 0.4, 0.07, ((RUST, CREAM, OCHRE), (OCHRE, CREAM, TEAL), (RUST, CREAM, OCHRE))[i], weights=sw.near(p, o[None], [Shape(coat)])[0])
    s = face(p, set(boots.hidden), 0xefbf9d, {'from': 'young_caucasian_male/young_lightskinned_male_diffuse.png', 'smile': 0.115, 'brow': dict(colour=0x8a5c30, thick=0.024, up=0.34, arch=0.03, sad=0.02), 'lips': 0xd28a78, 'rosy': 1.1, 'more': (freckled,)},
             (0x4f7fc0, 0x24375e, 0xb4dcf2), 0.66, 'boy', 0x3a2618)
    wear.scarf(p, OCHRE, [Shape(x_) for x_ in pieces if x_.name in ('shirt', 'vest')], low=-0.14, full=0.13)
    sling(p, over, 1, 0.3, d.hip + 0.5)
    hw = np.zeros(len(p.rig.names))
    hw[p.rig.index['root']] = 1
    at = np.array([1.75, d.hip + 0.35, 0.1])
    p.late = [lambda: basket(p, at, [1, 0, 0.1], (1.15, 0.85, 0.42), hw, None),
              lambda: sw.grid_piece('skirt', grid, flat * [half, 1], hips(p, grid, waist), smock, own=sw.skirt_weights(p, grid), hem=0.06)]
    g, _ = sw.band(p, over, waist + 0.06, waist - 0.06, lift=0.1, rows=2, puff=0)
    for row in (0, 1):
        sw.cord(p, g[row], 0.055, 0xc9a566, weights=hips(p, g[row], waist), sides=6, tile=0.2)
    # A painted float that swings from the strap.
    o = at + [0.42, -0.35, 0.42]
    sw.cord(p, np.array([o + [0, 0.5, -0.1], o + [0.03, 0.25, 0], o]), 0.018, STRAW, weights=np.tile(hw, (3, 1)), sides=4)
    k = np.array([0, 0.05, 0.2, 0.36, 0.4, 0.55, 0.6, 0.8, 1])
    pts, ff, uv = wear.tube(o + np.outer(-k * 0.42, [0, 1, 0]), 0.11 * np.array([0.15, 0.4, 0.85, 1, 1, 0.95, 0.9, 0.4, 0.1]), 9)
    sw.small(p, 'float', pts, ff, uv, wear.made('leather'), np.repeat(np.array([rgb(x_) / 205 for x_ in (BARK, RUST, RUST, RUST, CREAM, CREAM, TEAL, TEAL, BARK)]), 10, 0), weights=hw)
    head = Head(p, over)
    tl = tail_line(d, grid, 0.74)
    finish(p, head, s, tl, pieces, [('hairB', 'head', head.at(np.pi, 0.0, 0.0))])
    dark, mid, lit = 0x5a3a1c, 0xa67338, 0xe8c27c
    scalp(p, s, head, 0x8a6030)
    look = {'name': 'locks', 'colour': lock_picture(dark, mid, lit)}
    L = tousled(p, head, look, 88, lambda a: 0.9 if a < 1.6 else 0.86, 0.28, whorl=(0.5, 1.2), wild=0.36, weight=1.3, steps=7,
                fringe=[(0.3, 1.02, 0.5, 1.05, 0.34), (0.1, 1.04, 0.35, 1.0, 0.34), (-0.1, 1.04, -0.15, 1.02, 0.34), (-0.3, 1.0, -0.45, 1.1, 0.34), (-0.5, 0.96, -0.6, 1.15, 0.32), (0.5, 0.96, 0.7, 1.15, 0.32), (0.0, 1.1, 0.6, 0.85, 0.22), (-0.2, 1.1, -0.6, 0.85, 0.22)], seed=15)
    q = L.done(p, look, head)
    hair.swing(p, q, 'hairB', 0.9 * smooth(head.c[1] + 0.1 - q.points[:, 1], 0, 1.3) * smooth(head.c[2] - q.points[:, 2], -0.2, 0.3))
    hair.ears(p, head, [(0, 0xb07c40), (0.6, 0xa36f36), (0.85, 0x6a431f), (1, 0x4a2d16)], az=AZ, el=EL, tall=0.92, wide=0.88, tuft=0xfbefdc)
    hair.tail(p, tl, [(0, 0xb07c40), (0.8, 0xa87438), (0.88, 0x5c3a1c), (1, 0x43290f + 0x000005)], thick=(0.16, 0.28, 0.34, 0.12), rings=((0.3, 0.36, 0x6e4722), (0.46, 0.52, 0x6e4722), (0.62, 0.68, 0x6e4722)))
    slot(p, tl, grid, centre)
    return p


def freckled(c, x, y, z, on, eye, m, sx):
    r = np.random.default_rng(4)
    for i in range(26):
        a, b = r.normal(0, 0.27), eye[1] - 0.27 + r.normal(0, 0.045)
        k = np.exp(-(((x * sx - a) ** 2 + (y - b) ** 2) / (0.009 + 0.005 * r.random()) ** 2)) * on * (z > eye[2] - 0.4) * 0.4
        c = c * (1 - k[..., None] * (1 - np.array([0.72, 0.5, 0.4])))
    return c


def man():
    """The ferryman, who makes boats and saddles: a long sleeveless coat of oiled cloth, a shirt rolled up to work, and his rope."""
    p = SemiPerson('cat-man', dict(
        gender='male', years=27, races={'caucasian': 0.5, 'asian': 0.2, 'african': 0.3}, muscle=0.66, weight=0.45, height=0.6, proportions=0.95, tall=1.82, arms=(14, 3, 20), astride=2.5,
        mood={'mouth-corner-puller': 0.3}, details={'head/head-oval': 0.3, 'nose/nose-scale-horiz-decr': 0.3, 'nose/nose-hump-decr': 0.3, 'chin/chin-width-decr': 0.2, 'chin/chin-prominent-incr': 0.4, 'eyes/*eye-height2-incr': 0.5, 'eyes/*eye-height3-incr': 0.3, **SOFT},
        face=dict(open=(0.095, 0.064), ball=(1.62, 1.88, 1.0), jaw=0.16, cheeks=0.01, short=0.16, mouth=0.8, lips=0.45, nose=0.74, nose_out=0.84, head=1.04, slant=0.16), faces={'jaw': 1.3, 'round': 0.75}))
    d = Dressed(p)
    c = d.cloth
    q = c.points
    boots = shoes(p, 0x4a3324, 'shoes03')
    pieces = [slimmer(p, d, trousers(p, d, 0x6b5c48, 0.08, 1.9), 0.13)]
    x, front = np.abs(q[:, 0]), q[:, 2] > d.centre(q[:, 1])

    def body(u, v):
        w = sw.Work(u, v, sw.linen(u, v, CREAM))
        w.h = w.h + 0.03 * sw.folds(u, v, 0.9, 84, 0.3)
        w.stitches(u - 0.16, v, OCHRE)
        return w.done()
    pieces.append(sw.shell(c, 'shirt', c.over(0.05, 10), np.minimum.reduce([0.5 - d.arm_on, d.collar(0.2), q[:, 1] - d.waist, np.where(q[:, 2] > d.centre(q[:, 1]), 0.62, -1) + 2 * (q[:, 1] > d.neck[1] - 1.1) + 2 * (d.arm_on > 0.15) - np.abs(q[:, 0]) * (d.arm_on < 0.15)]), d.body, body))
    end = d.wrist - 0.16

    def rolled(u, v):
        w = sw.Work(u, v, sw.linen(u, v, CREAM))
        w.h = w.h + 0.04 * sw.folds(v, u, 0.9, 86, 0.5)
        y = v + end
        w.lay(smooth(0.42 - y, -0.01, 0.01), sw.linen(u, v, 0xe3d6ba), 0.04)
        w.h = w.h + 0.03 * np.abs(np.sin(y * 15)) * (y < 0.42)
        return w.done()
    pieces.append(sw.shell(c, 'sleeves', c.over(0.08 + 0.1 * smooth(d.along, 0.8, end), 5), np.minimum(d.arm_on - 0.5, end - d.along), d.sleeve, rolled, turn=2 * np.pi * 0.55, hem=0.08))
    SLATE, INK = 0x35506e, 0x22344c
    waist = d.waist + 0.15
    vee = d.neck[1] + 0.05 - q[:, 1] + np.where(front, 1.1 * x - 0.3, 0.0)

    def coat_(u, v):
        w = sw.Work(u, v, sw.leather(u, v, SLATE, 0.6))
        w.g = w.g * 0.5
        w.lay(smooth(0.42 - u, -0.01, 0.01), sw.linen(u, v, INK), 0.012)
        w.sewn(sw.line(u - 0.42, 0.022), OCHRE)
        a, k = sw.tiled(v, 0.5)
        w.sewn(sw.line(u - 0.27 - 0.05 * np.sin(v * 2 * np.pi / 0.5), 0.02), 0x86b4c8)
        w.sewn(sw.dot(u - 0.27 + 0.0, a + 0.125, 0.0) + 0.0, CREAM)
        w.stitches(u - 1.7, v, INK)
        return w.done()
    coat = sw.shell(c, 'coat', c.over(0.17, 10), np.minimum.reduce([0.34 - d.arm_on, vee, q[:, 1] - waist + 0.35, np.where(front, x - 0.12, 9)]), d.body, coat_, hem=0.08)
    pieces.append(coat)
    hem = d.knee - 0.1
    sw.skirt_bones(p, waist, hem)
    grid, flat, round_, centre = sw.gown(p, [Shape(pieces[0]), Shape(coat)], waist + 0.05, hem, 0.55, n=6, deep=0.07, full=0.05, cols=81, rows=18, lift=0.06, gap=0.12)
    rows = flat[:, 0, 1]
    half = round_.max() / 2

    def tails(u, v):
        xx = u * np.interp(v, rows[::-1], (round_ / round_.max())[::-1])
        w = sw.Work(u, v, sw.leather(xx, v, SLATE, 0.6))
        w.g = w.g * 0.5
        w.h = w.h + 0.03 * sw.folds(u, v, 0.6, 88)
        y = v - hem
        k = xx - 0.15
        w.lay(smooth(0.42 - k, -0.01, 0.01), sw.linen(xx, v, INK), 0.012)
        w.sewn(sw.line(k - 0.42, 0.022), OCHRE)
        w.sewn(sw.line(k - 0.25 - 0.05 * np.sin(v * 2 * np.pi / 0.5), 0.02), 0x86b4c8)
        border = sw.Work(u, v, sw.linen(xx, v, INK))
        sw.river(border, hem + 0.1, (0x86b4c8, CREAM, OCHRE, STRAW), 0.8)
        border.sewn(sw.line(y - 1.05, 0.025), OCHRE)
        w.lay(smooth(k - 0.44, -0.01, 0.01) * smooth(1.08 - y, -0.01, 0.01), border.done())
        return w.done()
    p.late = [lambda: sw.grid_piece('skirt', grid, flat * [half, 1], hips(p, grid, waist), tails, closed=False, own=sw.skirt_weights(p, grid), hem=0.07)]
    pieces.append(shafts(p, d, 0x4a3324, 2.6))
    over = [boots_part(p), *fit_of(pieces)]
    # A wide belt with a brass ring.
    g, f = sw.band(p, over, waist + 0.22, waist - 0.22, lift=0.06, rows=5, puff=0.02)

    def belt(u, v):
        w = sw.Work(u, v, sw.leather(u, v, BARK))
        for e in (0.16, -0.16):
            w.stitches(v - waist - e, u, STRAW)
        b, _ = sw.tiled(u, 0.5)
        w.sewn(np.abs(np.hypot(b, v - waist) - 0.07) - 0.014, 0x8a5c38)
        return w.done()
    pieces.append(sw.grid_piece('belt', g, f, hips(p, g, waist), belt, closed=True))
    o = g[2, 48] + [0, 0, 0.05]
    a = np.linspace(0, 2 * np.pi, 21)
    ring = o + np.stack([np.cos(a) * 0.2, np.sin(a) * 0.2, 0 * a], 1)
    sw.cord(p, ring, 0.035, 0xc9953c, weights=hips(p, ring, waist), look=wear.made('leather'), sides=7)
    # The reed collar of his folk, and over it a coil of rope from shoulder to hip.
    g, f = sw.mantle(p, over, lambda a_: 0.68 + 0.02 * np.cos(a_), lambda a_: 0.95 + 0.1 * max(0, -np.cos(a_)) + 0.15 * max(0, np.cos(a_)), lift=0.1)
    cw = sw.near(p, g, [d.fit], 12)
    pieces.append(sw.grid_piece('collar', g, np.stack([np.abs(f[..., 0]), f[..., 1]], 2), cw, lambda u, v: sw.Work(u, v, sw.reed(u, v, REED, STRAW, 0.17)).done(), closed=True, hem=0.06))
    for row in (0, -1):
        sw.cord(p, g[row], 0.06, BARK, weights=cw[row], look=wear.made('leather'), sides=6)
    wrap_ = [Shape(pieces[-1]), *over]
    for i, (high, low_, off) in enumerate(((0.35, d.hip + 0.45, 0.13), (0.42, d.hip + 0.25, 0.17), (0.3, d.hip + 0.62, 0.17))):
        rope(p, wrap_, 1, high, low_, 0.085, off, 0.78 + 0.14 * (i - 1))
    s = face(p, set(boots.hidden), 0xcf9870, {'from': 'young_caucasian_male/young_lightskinned_male_diffuse.png', 'brow': dict(colour=0x2b2a2f, thick=0.03, up=0.3, arch=0.03), 'lips': 0xb87560, 'rosy': 0.55, 'shade': (196, 140, 122)},
             (0x5b9fb5, 0x1f3b4e, 0xc4eef0), 0.58, 'man', 0x1a1518)
    head = Head(p, over)
    tl = tail_line(d, grid, 1.05)
    finish(p, head, s, tl, pieces, [('hairB', 'head', head.at(np.pi, 0.0, 0.0))])
    dark, mid, lit = 0x131419, 0x30323c, 0x7b8292
    scalp(p, s, head, 0x2c2d35)
    look = {'name': 'locks', 'colour': lock_picture(dark, mid, lit)}
    L = tousled(p, head, look, 74, lambda a_: 1.0 if a_ < 1.5 else 1.25, 0.32, whorl=(0.35, 1.15), wild=0.28, seed=25, front=0.8, weight=1.7, steps=7,
                fringe=[(0.34, 1.02, 0.75, 1.35, 0.32), (0.18, 1.04, 0.5, 1.2, 0.28), (0.04, 1.06, -0.75, 1.15, 0.32), (-0.14, 1.04, -0.85, 1.35, 0.34), (-0.34, 1.0, -0.8, 1.5, 0.34), (0.52, 0.96, 0.7, 1.45, 0.32), (-0.54, 0.96, -0.6, 1.5, 0.3)])
    q = L.done(p, look, head)
    hair.swing(p, q, 'hairB', 0.9 * smooth(head.c[1] + 0.1 - q.points[:, 1], 0, 1.3) * smooth(head.c[2] - q.points[:, 2], -0.2, 0.3))
    hair.ears(p, head, [(0, 0x4a4b56), (0.6, 0x3d3e49), (0.85, 0x1e1f27), (1, 0x17181e)], az=AZ, el=EL, tall=1.05, wide=0.92, tuft=0xdcdfe6)
    hair.tail(p, tl, [(0, 0x4a4b56), (0.6, 0x42434e), (0.8, 0x23242c), (1, 0x191a20)], thick=(0.22, 0.38, 0.45, 0.15))
    slot(p, tl, grid, centre)
    return p


def rope(p, over, side, high, low, thick, lift, far):
    """One turn of a coil of rope, over a shoulder and under the other arm, all the way round."""
    neck = joint(p, 'neck01')
    top = neck[1] - high
    k = np.linspace(0, 1, 15)
    down = np.stack([-side * far + side * (1.2 + far) * k, top + (low - top) * k], 1)
    f, b = wear.surface(over, down, 2, 1), wear.surface(over, down[::-1], 2, -1)
    o = wear.surface(over, np.stack([np.full(5, -side * far), np.linspace(b[-1, 2], f[0, 2], 7)[1:-1]], 1), 1, 1)
    hip = np.array([side * 1.62, low - 0.1, (f[-1, 2] + b[0, 2]) / 2])
    line_ = np.concatenate([b, o, f, hip[None], b[:1]])
    for _ in range(4):
        line_[1:-1] = (line_[:-2] + line_[1:-1] * 2 + line_[2:]) / 4
    out = line_ - [0, neck[1] - 1.9, neck[2]]
    out[:, 0] *= 0.6
    line_ = line_ + unit(out) * lift
    t = np.linspace(0, 1, 36)
    at = np.linspace(0, 1, len(line_))
    line_ = np.stack([np.interp(t, at, line_[:, i]) for i in range(3)], 1)
    sw.cord(p, line_, thick * (1 + 0.1 * np.sin(np.arange(36) * 2.1)), 0xc9a566, weights=off_arms(p, sw.near(p, line_, [q for q in over if q.name != 'shoes'] if hasattr(over[0], 'name') else over, 10)), sides=6, tile=0.18)


PEOPLE = {'cat-girl': girl, 'cat-woman': woman, 'cat-boy': boy, 'cat-man': man}


LEAST = {'under': 0.35, 'tail': 0.72, 'fur': 0.7, 'tufts': 0.75, 'inner': 0.85, 'hair': 0.55, 'lashes': 0.9, 'eyes': 0.85, 'skin': 0.68, 'teeth': 0.95, 'tongue': 0.95}
# Triangles that are enough for each part, by its name.
ENOUGH = {'skin': 8000, 'teeth': 700, 'tongue': 120, 'shoes': 1300, 'dress': 2200, 'sleeves': 2200, 'cuffs': 400, 'tights': 700, 'skirt': 3000, 'under': 700, 'trousers': 2600, 'shafts': 1100, 'shirt': 1500, 'vest': 2200, 'coat': 2200, 'collar': 800, 'sash': 700}


def build(name):
    p = PEOPLE[name]()
    p.shade()
    for i, q in enumerate(p.parts):
        low = LEAST.get(q.name, 0.22)
        q.shade = low + (1 - low) * q.shade
        if q.name == 'skin':  # the lids are folded away while the eyes are open, and mustn't be dark when they shut
            eye = wear.joint(p, 'eye.L')
            near = 1 - smooth(np.linalg.norm(np.c_[np.abs(q.points[:, 0]), q.points[:, 1:]] - eye, axis=1), 0.3, 0.45)
            q.shade = q.shade + (1 - q.shade) * near
        if q.name in ENOUGH:
            dear = None
            if q.morphs:  # where the face moves most it needs its points
                much = np.max([np.linalg.norm(d, axis=1) for d in q.morphs.values()], 0)
                dear = np.ones(len(much))
                if q.name == 'skin':
                    eye, m = wear.joint(p, 'eye.L'), mouth_at(p)
                    x, y = np.abs(q.points[:, 0]), q.points[:, 1]
                    fine = np.minimum(np.hypot(x - eye[0], y - eye[1]), np.hypot(x / 1.3, y - m[1] - 0.05))
                    dear = 1 + 30 * np.clip(much / 0.1, 0, 1) + 400 * (fine < 0.24) * (q.points[:, 2] > eye[2] - 0.3)
                    dear[q.points[:, 2] < eye[2] - 0.75] = 0.3
                    dear[(y > eye[1] + 0.1) & (q.points[:, 2] < eye[2] - 0.45)] = 0.02  # under the hair
            # Cloth whose two halves share one picture is folded along the middle: that line stays.
            middle = np.abs(q.points[:, 0]) < 0.004 if q.name in ('dress', 'skirt', 'collar', 'under', 'shirt', 'vest', 'coat') else None
            p.parts[i] = thin(q, ENOUGH[q.name], dear, hold=middle)
    return p
