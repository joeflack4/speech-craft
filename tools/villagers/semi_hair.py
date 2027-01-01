"""Hair in locks, ears and tails for the `semi` cat people: all of it modelled here."""
import numpy as np

import paint
import wear
from make import Part, normals, triangles
from paint import rgb
from wear import smooth

LAYERS = 6  # of fur, one over the other (villager-semi.ts counts on it)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


class Head:
    """The shape that hair lies on: the skull, and below it the neck and shoulders in their clothes."""

    def __init__(self, p, over, lift=0.1):
        skin = next(q for q in p.parts if q.name == 'skin')
        self.p = p
        eye = wear.joint(p, 'eye.L')
        q = skin.points
        k = q[:, 1] > eye[1] + 0.2
        self.c = np.array([0, eye[1] + 0.22, (q[k, 2].max() + q[k, 2].min()) / 2])
        self.top = q[:, 1].max()
        self.az, self.el = np.linspace(-np.pi, np.pi, 73), np.linspace(-1.2, np.pi / 2, 40)
        self.r = np.stack([wear.rays(self.c, self.way(self.az, e), [skin]) for e in self.el])
        self.r = np.where(self.r > 0, self.r, np.median(self.r))
        # The highest cloth at each place, to hang over.
        self.cell = 0.16
        self.lo = np.array([-3.2, -3.0])
        self.high = np.full((40, 40), -9.0)
        for o in over:
            a = o.points[o.tris]
            for w in ((1, 0, 0), (0, 1, 0), (0, 0, 1), (1 / 3, 1 / 3, 1 / 3), (.5, .5, 0), (0, .5, .5), (.5, 0, .5)):
                pts = (a * np.array(w)[None, :, None]).sum(1)
                i = ((pts[:, [0, 2]] - self.lo) / self.cell).astype(int).clip(0, 39)
                np.maximum.at(self.high, (i[:, 0], i[:, 1]), pts[:, 1])
        self.lift = lift
        self.neck = wear.joint(p, 'neck01')
        self.ys = np.linspace(self.neck[1] - 4.2, self.neck[1] + 1.0, 30)
        self.mid = self.neck[2] + 0.1
        self.turns = np.linspace(-np.pi, np.pi, 49)
        self.ring = wear.around(over + [skin], self.ys, self.turns, lambda y: np.array([0, self.mid]), rig=p.rig)
        self.ring = np.where(self.ring > 0, self.ring, 0.5)

    @staticmethod
    def way(az, el):
        az, el = np.broadcast_arrays(np.asarray(az, float), np.asarray(el, float))
        return np.stack([np.sin(az) * np.cos(el), np.sin(el), np.cos(az) * np.cos(el)], -1)

    def far(self, d):
        """How far out the skull is, that way."""
        az, el = np.arctan2(d[0], d[2]), np.arcsin(np.clip(d[1], -1, 1))
        i, j = np.interp(el, self.el, np.arange(len(self.el))), np.interp(az, self.az, np.arange(len(self.az)))
        a, b = min(int(i), len(self.el) - 2), min(int(j), len(self.az) - 2)
        u, v = i - a, j - b
        r = self.r
        return (r[a, b] * (1 - v) + r[a, b + 1] * v) * (1 - u) + (r[a + 1, b] * (1 - v) + r[a + 1, b + 1] * v) * u

    def at(self, az, el, off=0.0):
        d = self.way(az, el)
        return self.c + d * (self.far(d) + off)

    def out(self, q, off):
        """The nearest place that isn't inside anything, and the way out there."""
        d = q - self.c
        r = np.linalg.norm(d)
        n = d / max(r, 1e-6)
        if q[1] > self.c[1] - 0.95:
            need = self.far(n) + off
            if r < need:
                q = self.c + n * need
        if q[1] < self.neck[1] + 0.95:
            mid = np.array([0, self.mid])
            flat = q[[0, 2]] - mid
            rho = np.hypot(*flat)
            k = np.interp(np.arctan2(flat[0], flat[1]), self.turns, np.arange(49))
            a = min(int(k), 47)
            row = self.ring[:, a] * (1 - k + a) + self.ring[:, a + 1] * (k - a)
            need = np.interp(q[1], self.ys, row) + off + self.lift * (q[1] < self.neck[1] + 0.1)
            if rho < need:
                i = ((q[[0, 2]] - self.lo) / self.cell).astype(int).clip(0, 39)
                up = self.high[i[0], i[1]] + off + self.lift - q[1]
                if up < need - rho:
                    q = q + [0, max(up, 0), 0]
                    n = np.array([0, 1.0, 0])
                else:
                    q = q.copy()
                    q[[0, 2]] = mid + flat / max(rho, 1e-6) * need
                    n = np.array([flat[0], 0.2, flat[1]]) / max(rho, 1e-6)
        return q, n / np.linalg.norm(n)


def grow(head, az, el, long, flow, off=0.05, steps=13, stiff=2.4, weight=0.8, rise=0.0, start=None, curl=0.0, flick=None, seed=0):
    """A lock from its root: it lies along `flow(place, t)`, is pulled down by its weight, and goes round what is in the way."""
    q = head.at(az, el, off) if start is None else np.array(start, float)
    way = unit(np.asarray(flow(q, 0.0), float))
    line, outs = [], []
    ds = long / (steps - 1)
    ph = np.random.default_rng(seed).random() * 6.28
    for i in range(steps):
        t = i / (steps - 1)
        q, n = head.out(q, off + rise * np.sin(np.pi * min(1, t * 1.3)) ** 0.8)
        line.append(q)
        outs.append(n)
        way = unit(way * stiff + np.asarray(flow(q, t), float) * 0.9 + np.array([0, -1.0, 0]) * weight * (0.35 + t))
        if curl:
            side = np.cross(way, n)
            way = unit(way + side * curl * np.cos(t * 9 + ph) + n * curl * 0.6 * np.sin(t * 9 + ph))
        if flick is not None and t > 0.62:
            way = unit(way + np.asarray(flick(q) if callable(flick) else flick, float) * (t - 0.62) * 2.6)
        q = q + way * ds
    line = np.array(line)
    for _ in range(2):
        line[1:-1] = (line[:-2] + line[1:-1] * 2 + line[2:]) / 4
    return line, np.array(outs)


def lies(head, q, off, hard=5.0):
    """The pull back to the head of a place that is further off than `off`."""
    e = unit(q - head.c)
    return -e * np.clip((np.linalg.norm(q - head.c) - head.far(e) - off) * hard, 0, 1.6)


class Locks:
    """Gathers locks into one mesh."""
    ACROSS = np.array([-1, -0.5, 0, 0.5, 1])

    def __init__(self, seed=1):
        self.points, self.uv, self.faces, self.ns, self.tint, self.grids = [], [], [], [], [], []
        self.r = np.random.default_rng(seed)
        self.n = 0

    def add(self, line, outs, wide, arch=0.32, tip=0.06, root=0.55, tint=1.0, belly=0.35, twist=0.0, across_=ACROSS):
        """`wide` is how wide the lock is at its widest; it narrows to `tip` of that."""
        m = len(line)
        t = np.linspace(0, 1, m)
        way = unit(np.gradient(line, axis=0))
        n = unit(outs - way * (outs * way).sum(1)[:, None])
        for _ in range(2):
            n[1:-1] = unit(n[:-2] + n[1:-1] * 2 + n[2:])
        across = unit(np.cross(way, n))
        if twist:
            a = twist * t
            n, across = n * np.cos(a)[:, None] + across * np.sin(a)[:, None], across * np.cos(a)[:, None] - n * np.sin(a)[:, None]
        w = wide / 2 * np.interp(t, [0, belly, 0.7, 1], [root, 1, 0.74, tip])
        k, many = across_, len(across_)
        pts = line[:, None] + across[:, None] * (k[None] * w[:, None])[..., None] + n[:, None] * ((1 - k[None] ** 2) * w[:, None] * arch * 2 - w[:, None] * arch)[..., None]
        ns = unit(n[:, None] + across[:, None] * (k * 0.85)[None, :, None])
        u = (self.r.integers(4) + 0.5 + k * 0.47) / 4
        uv = np.stack([np.tile(u, (m, 1)), np.repeat((0.01 + 0.98 * t)[:, None], many, 1)], 2)
        base = self.n
        self.grids.append((base, m, many))
        for i in range(m - 1):
            for j in range(many - 1):
                self.faces.append([(base + a, base + a) for a in (i * many + j, i * many + j + 1, (i + 1) * many + j + 1, (i + 1) * many + j)])
        self.points.append(pts.reshape(-1, 3)), self.uv.append(uv.reshape(-1, 2)), self.ns.append(ns.reshape(-1, 3))
        self.tint.append(np.ones((m * many, 3)) * tint)
        self.n += m * many

    def done(self, p, look, head, name='hair'):
        pts = np.concatenate(self.points)
        q = Part(name, pts, self.faces, np.concatenate(self.uv), hangs(p, head, pts), look, tint=np.concatenate(self.tint), normal=np.concatenate(self.ns))
        q.grids = self.grids
        p.parts.append(q)
        return q


def swing(p, part, name, much):
    """Some of the hair swings on a bone of its own: `much` of it, for each point."""
    if part.own is None:
        part.own = np.zeros((len(part.points), len(p.extra)))
    part.own[:, place_of(p, name)] = much


def hangs(p, head, pts):
    """Hair goes with the head, and what lies on the shoulders with the chest."""
    w = np.zeros((len(pts), len(p.rig.names)))
    y = smooth(pts[:, 1], head.neck[1] - 0.2, head.neck[1] + 1.0)
    w[:, p.rig.index['head']], w[:, p.rig.index['spine01']] = y, 1 - y
    return w


def lock_picture(dark, mid, lit, tipped=None, size=(1024, 768), seed=5):
    """Four locks side by side, roots at the top: fine strands in a few tones, with split ends cut out."""
    wide, tall = size
    r = np.random.default_rng(seed)
    one = wide // 4
    out = np.zeros((tall, wide, 4))
    y, x = np.mgrid[0:tall, 0:one]
    line = lambda s: (lambda a: a / a.std())(paint.blur(np.tile(r.standard_normal((1, one * 3)), (2, 1)), s)[0, one:2 * one])
    for q in range(4):
        col, broad, cut = line(1.0 * wide / 1024), line(9.0 * wide / 1024), line(3.5 * wide / 1024)
        ph, ph2 = r.random() * 6.28, r.random() * 6.28
        t = y / tall
        at = (x + 5 * wide / 1024 * np.sin(t * 5 + ph) * t).clip(0, one - 1).astype(int)
        k = np.clip(0.5 + 0.08 * col[at] + 0.09 * broad[at] + 0.1 * np.sin(t * 7 + ph2), 0, 1)
        # Darker at the roots and the sides of the lock, lighter towards the ends.
        side = np.abs((x + 0.5) / one * 2 - 1)
        k = k * (0.55 + 0.45 * smooth(t, 0, 0.3)) * (1 - 0.2 * smooth(side, 0.55, 1)) + 0.18 * smooth(t, 0.45, 1)
        k = np.clip(k, 0, 1)[..., None]
        c = np.where(k < 0.5, rgb(dark) * (1 - 2 * k) + rgb(mid) * 2 * k, rgb(mid) * (2 - 2 * k) + rgb(lit) * (2 * k - 1))
        if tipped is not None:
            e = smooth(t + 0.03 * col[at], 0.72, 0.95)[..., None]
            c = c * (1 - e) + (rgb(tipped) * (0.75 + 0.5 * k)) * e
        ends = 0.99 - 0.07 * np.abs(cut) - 0.26 * side ** 2
        edge = 0.965 - 0.05 * (1 + np.sin(t * 11 + ph)) * smooth(t, 0.2, 0.6)
        a = smooth(ends - t + 0.07 * (np.abs(cut) - np.abs(cut[at])), 0.0, 0.02) * smooth(edge - side, 0, 0.03)
        out[:, q * one:(q + 1) * one, :3] = c
        out[:, q * one:(q + 1) * one, 3] = a * 255
    return paint.image(out)


def braid(p, head, line, outs, wide, look, turns=7, tint=1.0, sides=8, own=None):
    """Three strands that go over and under each other along a line."""
    k = np.linspace(0, 1, turns * 6 + 1)
    far = np.linspace(0, 1, len(line))
    mid = np.stack([np.interp(k, far, line[:, i]) for i in range(3)], 1)
    n = np.stack([np.interp(k, far, outs[:, i]) for i in range(3)], 1)
    for _ in range(6):
        mid[1:-1] = (mid[:-2] + mid[1:-1] * 2 + mid[2:]) / 4
        n[1:-1] = (n[:-2] + n[1:-1] * 2 + n[2:]) / 4
    way = unit(np.gradient(mid, axis=0))
    n = unit(n - way * (n * way).sum(1)[:, None])
    across = np.cross(way, n)
    w = wide / 2 * np.interp(k, [0, 0.15, 0.6, 1], [0.8, 1, 0.9, 0.55])[:, None]
    bits = []
    for s in range(3):
        a = k * turns * np.pi * 2 / 1.5 + s * np.pi * 2 / 3
        path = mid + across * np.sin(a)[:, None] * w * 0.52 + n * (np.sin(2 * a)[:, None] * w * 0.3 + w * 0.3)
        bits.append(wear.tube(path, w[:, 0] * 0.56, sides, tile=3.0))
    pts, f, uv = wear.join(bits)
    uv = np.stack([(uv[:, 0] * 0.9 + 0.05) / 4, 0.1 + 0.55 * np.abs((uv[:, 1] * 0.6) % 2 - 1)], 1)
    q = Part('hair', pts, f, uv, hangs(p, head, pts), look, tint=np.ones((len(pts), 3)) * tint)
    p.parts.append(q)
    return q, mid, way, n


# ---- fur

def fur_picture(size=512, seed=4):
    """Fur seen from above: how high each hair is (the alpha), and its shade. It repeats; the hairs run down."""
    r = np.random.default_rng(seed)
    spots = np.zeros((size, size))
    n = 2600
    spots[r.integers(0, size, n), r.integers(0, size, n)] = 0.45 + 0.55 * r.random(n)
    tall = np.zeros_like(spots)
    for dy in range(-9, 10):  # each hair is a short streak
        for dx in range(-3, 4):
            fall = max(0, 1 - (abs(dx) / 3.6) ** 1.4 - (abs(dy) / 10.5) ** 2)
            tall = np.maximum(tall, np.roll(np.roll(spots, dy, 0), dx, 1) * fall ** 0.7)
    shade = 0.86 + 0.12 * paint.noise(size, 9, 31) + 0.09 * paint.noise(size, 60, 32) + 0.06 * (tall - 0.4)
    return paint.image(np.dstack([np.repeat((shade * 205)[..., None], 3, 2), 255 * tall]))


_looks = {}


def fur_look():
    if 'fur' not in _looks:
        _looks['fur'] = {'name': 'fur', 'colour': fur_picture()}
    return _looks['fur']


def tuft_look(colour):
    if colour not in _looks:
        c = rgb(colour)
        h = lambda v: sum(int(min(255, x)) << s for x, s in zip(v, (16, 8, 0)))
        _looks[colour] = {'name': 'tufts', 'colour': lock_picture(h(c * 0.72), h(c * 0.93), h(c * 1.06), size=(256, 128))}
    return _looks[colour]


def furry(pts, faces, uv, long, comb, normal=None, layers=LAYERS):
    """Layers of a shape one over the other, each a little shorter of hairs: the number of a layer is in its texture place."""
    tris = np.array([[c[0] for c in t] for t in triangles(faces)])
    n = normals(pts, tris) if normal is None else normal
    long = np.broadcast_to(long, len(pts))[:, None]
    P, F, U, N = [], [], [], []
    for i in range(layers):
        k = i / (layers - 1)
        P.append(pts + (n * k * 0.8 + comb * k ** 2) * long)
        N.append(n)
        U.append(uv + [16 * i, 0])
        F += [[(a + i * len(pts), b + i * len(uv)) for a, b in f] for f in faces]
    return np.concatenate(P), F, np.concatenate(U), np.concatenate(N)


def tinted(s, stops):
    """A colour for each of `s` (0 to 1) out of a list of (place, colour)."""
    at = [a for a, _ in stops]
    c = np.array([rgb(b) / 205 for _, b in stops])
    return np.stack([np.interp(s, at, c[:, i]) for i in range(3)], 1)


def ears(p, head, colours, inner=0xf29c8c, tall=1.0, wide=0.86, az=0.66, el=0.92, turn=0.32, lean=0.3, tuft=0xf3e6d3, long=0.075, layers=LAYERS, tipped=True):
    """Two ears high on the head, each on its own bone. `colours` go from the base to the tip."""
    r = np.random.default_rng(21)
    for s, side in ((1, 'L'), (-1, 'R')):
        base = head.at(az * s, el, -0.13)
        up = unit(np.array([s * lean, 1.0, -0.12]))
        front = np.array([np.sin(turn) * s, 0.0, np.cos(turn)])
        front = unit(front - up * (front @ up))
        across = np.cross(up, front)  # towards the left of the one who wears it
        rows, cols = 9, 11
        h = np.linspace(0, 1, rows)
        a = np.linspace(-1, 1, cols)

        def shape(grow_):
            g = np.zeros((rows, cols, 3))
            for i, t in enumerate(h):
                w = wide / 2 * (1 - t ** 1.55) ** 0.82 * (1 + 0.1 * np.sin(np.pi * t)) + 0.012
                deep = wide * 0.42 * (1 - t) ** 0.8 + 0.01
                th = a * 1.95
                # A cup that is open in front; its tip leans out a little.
                x = np.sin(th) * (w + grow_)
                z = -np.cos(th) * (deep + grow_) + deep * 0.35 - 0.16 * t * t + 0.1 * np.sin(np.pi * t)
                g[i] = base + up * (t * (tall + grow_)) + across * (x[:, None] + s * 0.1 * t * t) + front * z[:, None]
            return g
        outer, inside = shape(0.0), shape(-0.045)
        at = lambda i, j: i * cols + j
        quads = [[at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)] for i in range(rows - 1) for j in range(cols - 1)]
        pts = outer.reshape(-1, 3)
        tri = np.array([t for q in quads for t in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))])
        if (normals(pts, tri) * (pts - (base + up * tall * 0.4 + front * 0.25))).sum() < 0:
            quads = [q[::-1] for q in quads]
        uv = np.stack([np.tile(a * 1.1, rows), np.repeat(1 - h * 1.5, cols)], 1)
        hair = long * np.repeat(np.interp(h, [0, 0.8, 1], [1.2, 0.9, 0.5]), cols)
        P, F, U, N = furry(pts, [[(v, v) for v in q] for q in quads], uv, hair, up * 0.9, layers=layers)
        shade = np.tile(np.repeat(h, cols), layers)
        edge = np.tile(np.tile(np.abs(a), rows), layers)
        tint = tinted(np.clip(shade + 0.08 * (edge > 0.8), 0, 1), colours) * (0.62 + 0.38 * np.repeat(np.linspace(0, 1, layers), len(pts)))[:, None]
        q = Part('fur', P, F, U, bone(p, 'head', len(P)), fur_look(), tint=tint, normal=N)
        q.own = own(p, f'ear{side}', len(P))
        p.parts.append(q)
        # The inside: skin, darker deep down, fur at its edges.
        ip = inside.reshape(-1, 3)
        k = np.repeat(h, cols)
        e = np.tile(np.abs(a), rows)
        c = (rgb(inner) / 205) * (0.74 + 0.26 * smooth(k, 0.05, 0.6) + 0.1 * smooth(e, 0.4, 1))[:, None]
        rim = smooth(e, 0.8, 1)[:, None]
        q = Part('inner', ip, [[(v, v) for v in t[::-1]] for t in quads], uv * 0 + [0.3, 0.3], bone(p, 'head', len(ip)), fur_look(), tint=c * (1 - rim) + tinted(k, colours) * rim)
        q.own = own(p, f'ear{side}', len(ip))
        p.parts.append(q)
        # Long soft hairs that grow from the front edges over the opening.
        tl = Locks(30 + s)
        x = np.linspace(0, 1, 4)[:, None]
        few = np.array([-1.0, 1.0])
        for i in range(44):
            t = 0.03 + 0.55 * r.random()
            row = t * (rows - 1)
            j = cols - 1 if i % 2 else 0
            o = outer[int(row), j] * (1 - row % 1) + outer[int(row) + 1, j] * (row % 1)
            l = 0.46 * (1 - 0.5 * t) * (0.7 + 0.6 * r.random())
            way = unit(unit(base + up * (t * tall + 0.25) + front * 0.02 - o) * (1.1 + 0.3 * r.random()) + up * (0.7 + 0.5 * r.random()) + front * 0.25)
            tl.add(o - front * 0.03 + way * l * x + up * 0.1 * l * x ** 2, np.tile(front + r.normal(0, 0.2, 3), (4, 1)), 0.06, arch=0.1, across_=few)
        if tipped:
            for i in range(9):
                way = unit(up + r.normal(0, 0.16, 3))
                tl.add(base + up * tall * 0.9 + across * s * 0.09 + front * -0.1 + way * 0.3 * x * (0.7 + 0.5 * r.random()), np.tile(front, (4, 1)), 0.07, arch=0.1, across_=few, tint=np.minimum(1, rgb(colours[-1][1]) / rgb(tuft)))
        q = tl.done(p, tuft_look(tuft), head, 'tufts')
        q.weights, q.own = bone(p, 'head', len(q.points)), own(p, f'ear{side}', len(q.points))


def bone(p, name, n):
    w = np.zeros((n, len(p.rig.names)))
    w[:, p.rig.index[name]] = 1
    return w


def own(p, name, n):
    w = np.zeros((n, len(p.extra)))
    w[:, place_of(p, name)] = 1
    return w


def place_of(p, name):
    return [b for b, _, _ in p.extra].index(name)


TAIL = 8


def plan(p, head, line, az=0.66, el=0.92, swings=()):
    """The bones that only cats have: ears, a chain down the tail, and the closing of each hand."""
    for s, side in ((1, 'L'), (-1, 'R')):
        p.extra.append((f'ear{side}', 'head', head.at(az * s, el, -0.05)))
    far = along(line)
    for i, t in enumerate(np.linspace(0, 1, TAIL + 1)[:-1]):
        p.extra.append((f'tail{i}', f'tail{i - 1}' if i else 'hips', np.array([np.interp(t, far, line[:, a]) for a in range(3)])))
    for side in 'LR':
        for name, up, n in ((f'grip{side}', f'hand{side}', 1), (f'curl{side}', f'grip{side}', 2)):
            p.extra.append((name, up, np.mean([wear.joint(p, f'finger{f}-{n}.{side}') for f in (2, 3, 4, 5)], 0)))
    p.extra += swings


def along(line):
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    return far / far[-1]


def grip(p, skin):
    """The fingers close together round what a hand holds."""
    skin.own = np.zeros((len(skin.points), len(p.extra)))
    for i, b in enumerate(p.rig.names):
        if b.startswith('finger') and b[6] != '1':
            skin.own[:, place_of(p, f"{'grip' if b[8] == '1' else 'curl'}{b[-1]}")] += skin.weights[:, i]


def tail(p, line, colours, thick=(0.2, 0.36, 0.42, 0.14), long=(0.06, 0.16, 0.26, 0.3), sides=12, rows=24, layers=LAYERS, rings=()):
    """A tail of fur along `line`, on its own chain of bones. `colours` go from the root to the tip."""
    k = np.linspace(0, 1, rows)
    far = along(line)
    mid = np.stack([np.interp(k, far, line[:, i]) for i in range(3)], 1)
    for _ in range(3):
        mid[1:-1] = (mid[:-2] + mid[1:-1] * 2 + mid[2:]) / 4
    r = np.interp(k, [0, 0.45, 0.82, 1], thick)
    r[-3:] *= [0.95, 0.72, 0.12]
    pts, f, uv = wear.tube(mid, r, sides)
    ring = lambda a: np.repeat(a, sides + 1, 0)
    size = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
    uv = np.stack([uv[:, 0] * 2, -ring(k) * size / 1.1], 1)
    way = ring(unit(np.gradient(mid, axis=0)))
    out = unit(pts - ring(mid))
    P, F, U, N = furry(pts, f, uv, ring(np.interp(k, [0, 0.35, 0.8, 1], long)), way, normal=unit(out + way * ring(smooth(k, 0.9, 1))[:, None] * 2), layers=layers)
    at = np.tile(ring(k), layers)
    tint = tinted(at, colours)
    for a, b, c in rings:
        on = (smooth(at, a - 0.015, a + 0.01) * (1 - smooth(at, b - 0.01, b + 0.015)))[:, None]
        tint = tint * (1 - on) + rgb(c) / 205 * on
    tint = tint * (0.74 + 0.26 * np.repeat(np.linspace(0, 1, layers), len(pts)))[:, None]
    q = Part('tail', P, F, U, bone(p, 'root', len(P)), fur_look(), tint=tint, normal=N)
    q.own = np.zeros((len(P), len(p.extra)))
    place = np.clip(at * TAIL - 0.5, 0, TAIL - 1)  # the middle of each bone's stretch holds to it
    for i in range(TAIL):
        q.own[:, place_of(p, f'tail{i}')] = np.clip(1 - np.abs(place - i), 0, 1)
    p.parts.append(q)
    return q
