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
from semi_face import SemiPerson, eyes, lashes, mouth, skin_paint
from semi_hair import Head, Locks, braid, grow, lock_picture, unit
from semi_thin import thin
from wear import joint, smooth

TEAL, DEEP, CREAM, OCHRE, RUST, BARK, MOSS = 0x1f6468, 0x143f48, 0xefe4cd, 0xd59a35, 0xb4472e, 0x5b3a26, 0x6f8246
AZ, EL = 0.8, 0.86  # where the ears stand
REED, STRAW = 0x9a7433, 0xe2bf72


def skin(p, hidden, tone, look, deep=0.45, arms=False):
    s = p.skin_part(hidden, people.opening(p, deep, arms), None)
    wear.skin_look(s, {look.pop('from'): 1}, (1, 1, 1), (skin_paint(p, tone, look),), 0.0)
    s.look.pop('normal')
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
        details={'head/head-oval': 0.4, 'chin/chin-triangle': 0.5, 'chin/chin-width-decr': 0.4, 'nose/nose-scale-horiz-decr': 0.5, 'nose/nose-hump-decr': 0.5, 'nose/nose-point-up': 0.3,
                 'mouth/mouth-scale-horiz-decr': 0.35, 'mouth/mouth-lowerlip-volume-decr': 0.6, 'mouth/mouth-upperlip-volume-decr': 0.3, 'eyes/*eye-height2-incr': 0.8, 'eyes/*eye-height1-incr': 0.4, 'eyes/*eye-height3-incr': 0.6, 'neck/neck-scale-horiz-decr': 0.3},
        face=dict(), faces={'jaw': 0.8, 'round': 0.8}))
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
    grid, flat, round_, centre = sw.gown(p, None, fitted, waist + 0.1, hem, 1.0, n=8, deep=0.11, full=0.12)
    sw.skirt_bones(p, waist, hem)  # first of her own bones; the rest come with the hair
    half = round_.max() / 2
    flat = np.stack([np.abs(flat[..., 0]) * half, flat[..., 1]], 2)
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
    none = np.zeros(grid.shape[:2] + (len(p.rig.names),))
    none[..., p.rig.index['root']] = 1
    body_w = none * (1 - smooth(grid[..., 1:2], waist - 0.5, waist)) + 0
    spine = np.zeros_like(none)
    spine[..., p.rig.index['spine04']] = 1
    body_w = body_w + spine * smooth(grid[..., 1:2], waist - 0.5, waist)
    later = []  # pieces that need all her bones to be there
    p.late = later
    later.append(lambda: sw.grid_piece('skirt', grid, flat, body_w, skirt, closed=True, own=sw.skirt_weights(p, grid), room=0.9, hem=0.06))

    def legs(u, v):
        return sw.knit(u, v, 0x38423f)
    r = d.rough
    leg, _ = r.limb(('upperleg01', 'lowerleg01', 'foot'), radius=0.8)
    pieces.append(sw.shell(r, 'tights', r.over(0.03, 1), np.minimum(d.hip - 0.5 - r.points[:, 1], r.points[:, 1] - d.foot + 0.5), leg, legs, turn=2 * np.pi * 0.8, hem=0, room=0.45))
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
    pieces.append(sw.grid_piece('sash', g, f, sw.near(p, g, [d.fit]), sash, closed=True))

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
    g, f = sw.mantle(p, over + pieces_fit(pieces), lambda a: 0.6 + 0.02 * np.cos(a), lambda a: 0.95 + 0.28 * max(0, np.cos(a)) ** 3 + 0.12 * max(0, -np.cos(a)), lift=0.1)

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
    s = skin(p, set(boots.hidden), 0xf3cdb4, {'from': 'young_caucasian_female/young_lightskinned_female_diffuse.png', 'brow': dict(colour=0x6b4230, thick=0.02), 'lips': 0xdb9086})
    mouth(p)
    eyes(p, 0xb98a2e, 0x3c4a22, 0xf2d878)
    lashes(p)
    head = Head(p, over + pieces_fit(pieces))
    line_ = tail_line(d, grid)
    finish(p, head, s, line_, pieces)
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


pieces_fit = lambda pieces: []


def tail_line(d, grid, scale=1.0):
    """How a tail hangs when nothing moves it: out at the back of the hips, down, and up again at the end."""
    y = d.hip + 0.35
    back = np.interp(y, grid[::-1, 0, 1], grid[::-1, 0, 2]) if grid is not None else d.cloth.points[np.abs(d.cloth.points[:, 1] - y) < 0.2][:, 2].min()
    o = np.array([0, y, back + 0.25])
    return o + np.array([[0, 0, 0], [0, -0.12, -0.42], [0.03, -0.62, -1.0], [0.1, -1.7, -1.55], [0.2, -3.0, -1.85], [0.3, -4.3, -2.1], [0.38, -5.2, -2.75], [0.42, -5.35, -3.6], [0.42, -4.8, -4.3], [0.4, -4.0, -4.6]]) * scale


def finish(p, head, skin_, line_, pieces, az=AZ, el=EL):
    """All their own bones, and the cloth that hangs on them."""
    hair.plan(p, head, line_, az, el)
    hair.grip(p, skin_)
    pieces += [f() for f in getattr(p, 'late', [])]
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
    L.done(p, look, head)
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
    T.done(p, look, head)
    at = mid[-2] + n[-2] * 0.07
    hw = hair.hangs(p, head, at[None])[0]
    sw.toggle(p, at - n[-2] * 0.05, way[-1], n[-1], 0.3, 0.125, (RUST, CREAM, TEAL), weights=hw, sides=10)


PEOPLE = {'cat-woman': woman}


LEAST = {'tail': 0.72, 'fur': 0.7, 'tufts': 0.75, 'inner': 0.6, 'hair': 0.55, 'lashes': 0.9, 'eyes': 0.85, 'skin': 0.5}
# Triangles that are enough for each part, by its name.
ENOUGH = {'skin': 8000, 'teeth': 700, 'tongue': 200, 'shoes': 1300, 'dress': 2200, 'sleeves': 2200, 'cuffs': 400, 'tights': 700, 'skirt': 3000, 'collar': 800, 'sash': 700}


def build(name):
    p = PEOPLE[name]()
    p.shade()
    for i, q in enumerate(p.parts):
        low = LEAST.get(q.name, 0.22)
        q.shade = low + (1 - low) * q.shade
        if q.name in ENOUGH:
            dear = None
            if q.morphs:  # where the face moves most it needs its points
                much = np.max([np.linalg.norm(d, axis=1) for d in q.morphs.values()], 0)
                dear = 1 + 40 * np.clip(much / 0.1, 0, 1) if q.name == 'skin' else None
            p.parts[i] = thin(q, ENOUGH[q.name], dear)
    return p
