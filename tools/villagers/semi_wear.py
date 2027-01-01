"""Clothes for the `semi` cat people, cut and painted here.

A garment is a set of pieces. Each piece knows where it lies flat, in decimetres, and is painted there by a function of
that place, which gives its colour, how high the cloth stands (for the normal map) and how much it shines. `sew` lays
all pieces of a person out on one picture.
"""
import numpy as np

import mh
import paint
import wear
from make import Part, normals, triangles
from paint import rgb
from semi_hair import unit
from wear import joint, smooth


# ---- cloth seen flat: every function takes places in decimetres

_noise = {}


def noise(u, v, over, seed=0, cells=8):
    """Smooth blotches from -1 to 1, `cells` of them in every `over` decimetres."""
    if (seed, cells) not in _noise:
        _noise[seed, cells] = paint.noise(512, cells, 900 + seed)
    n = _noise[seed, cells]
    x, y = (u / over * 512) % 512, (v / over * 512) % 512
    i, j = np.floor(y).astype(int) % 512, np.floor(x).astype(int) % 512
    fy, fx = y % 1, x % 1
    i2, j2 = (i + 1) % 512, (j + 1) % 512
    return (n[i, j] * (1 - fx) + n[i, j2] * fx) * (1 - fy) + (n[i2, j] * (1 - fx) + n[i2, j2] * fx) * fy


def threads(u, v, n=26):
    """Woven linen, `n` threads in a decimetre: its heights, 0 to 1."""
    wob = noise(u, v, 4, 1, 20) * 0.9
    a, b = u * n + wob, v * n + wob
    over = (np.floor(a) + np.floor(b)) % 2
    return np.where(over > 0, np.abs(np.sin(a * np.pi)), np.abs(np.sin(b * np.pi)))


def linen(u, v, colour, worn=1.0, n=22):
    h = threads(u, v, n)
    s = 0.93 + 0.09 * h + worn * (0.05 * noise(u, v, 9, 2, 6) + 0.035 * noise(u, v, 2.5, 3, 30))
    return rgb(colour) * s[..., None], h * 0.006, np.full(u.shape, 0.05)


def wool(u, v, colour, worn=1.0):
    d = 0.5 + 0.5 * np.sin((u * 0.9 + v) * 2 * np.pi * 9 + noise(u, v, 5, 4, 14))
    s = 0.95 + 0.06 * d + worn * (0.05 * noise(u, v, 8, 5, 7) + 0.05 * noise(u, v, 1.6, 6, 60))
    return rgb(colour) * s[..., None], d * 0.005 + 0.004 * noise(u, v, 1.6, 6, 60), np.full(u.shape, 0.03)


def knit(u, v, colour, n=9):
    a = u * n
    lean = np.abs(a % 1 - 0.5) * 2
    s = (v * n * 1.15 + lean * 0.75) % 1
    h = np.sqrt(np.clip(1 - (2 * s - 1) ** 2, 0, 1)) * np.sqrt(np.clip(1 - (np.abs(lean - 0.5) * 2) ** 4, 0, 1))
    return rgb(colour) * (0.74 + 0.3 * h + 0.03 * noise(u, v, 6, 7, 8))[..., None], h * 0.025, np.full(u.shape, 0.03)


def leather(u, v, colour, worn=1.0):
    grain = noise(u, v, 2.2, 8, 50)
    broad = noise(u, v, 7, 9, 7)
    scratch = smooth(noise(u * 0.4 + v * 0.2, v, 3, 10, 60), 0.75, 1)
    s = 0.93 + 0.07 * grain + worn * (0.13 * broad + 0.16 * scratch)
    return rgb(colour) * s[..., None], 0.006 * grain + 0.008 * broad, np.clip(0.5 + 0.25 * broad, 0, 1)


def reed(u, v, colour, lit, wide=0.15):
    """Split reeds woven over and under each other, on the slant."""
    a, b = (u + v) / np.sqrt(2) / wide, (u - v) / np.sqrt(2) / wide
    i, j = np.floor(a), np.floor(b)
    over = (i + j) % 2
    across, run = np.where(over > 0, a % 1, b % 1), np.where(over > 0, b % 1, a % 1)
    h = np.sqrt(np.clip(1 - ((across - 0.5) / 0.47) ** 2, 0, 1)) * (0.45 + 0.55 * np.sin(np.pi * run))
    key = np.where(over > 0, i * 7.3, j * 11.1 + 3)
    own = np.sin(key * 12.9898) * 43758.5453 % 1
    fibre = np.sin(across * 30 + own * 20) * 0.5 + 0.5
    k = np.clip(0.25 + 0.5 * own + 0.25 * fibre, 0, 1)[..., None]
    c = rgb(colour) * (1 - k) + rgb(lit) * k
    return c * (0.42 + 0.62 * h)[..., None], h * 0.055, 0.25 * h


def folds(u, v, n, seed, lean=0.0):
    """Long soft folds that run down the cloth, `n` to a decimetre."""
    a = u + lean * v + 0.35 * noise(u, v * 0.35, 9, seed, 4)
    return 0.5 + 0.5 * np.sin(a * 2 * np.pi * n + 1.5 * noise(u, v * 0.3, 7, seed + 1, 4))


class Work:
    """A piece being painted: layers go on one after another."""

    def __init__(self, u, v, base):
        self.u, self.v = u, v
        self.c, self.h, self.g = (np.array(x, float) for x in base)

    def lay(self, on, other, high=0.0):
        """Covers part of it with something else, `high` above it. `on` is 0 to 1."""
        on = np.clip(on, 0, 1)
        c, h, g = other
        self.c = self.c * (1 - on[..., None]) + c * on[..., None]
        self.h = self.h * (1 - on) + (self.h * 0.2 + h + high) * on
        self.g = self.g * (1 - on) + g * on
        return self

    def sewn(self, far, colour, high=0.018, run=None):
        """Embroidery: `far` is how far a place is outside the figure (less than 0 inside), in decimetres."""
        on = smooth(-far, -0.006, 0.006)
        a = (self.u * 0.8 + self.v) if run is None else run
        silk = 0.5 + 0.5 * np.sin(a * 2 * np.pi * 26 + noise(self.u, self.v, 2, 20, 30) * 2)
        body = np.sqrt(np.clip(-far / 0.05, 0, 1))
        c = rgb(colour) * (0.84 + 0.22 * silk)[..., None]
        return self.lay(on, (c, high * body + 0.006 * silk, np.full(far.shape, 0.35)))

    def stitches(self, far, along, colour, every=0.1, wide=0.016):
        """A line of stitches where `far` is 0."""
        k = (along / every) % 1
        d = np.hypot(far / wide, np.maximum(0, np.abs(k - 0.5) - 0.28) * every / wide)
        on = 1 - smooth(d, 0.7, 1.15)
        dip = np.exp(-(far / 0.03) ** 2) * 0.012
        self.h = self.h - dip
        return self.lay(on, (rgb(colour) * np.ones(self.c.shape), np.full(far.shape, 0.008), np.full(far.shape, 0.1)))

    def shade(self, much):
        self.c = self.c * np.asarray(much)[..., None]
        return self

    def done(self):
        return self.c, self.h, self.g


# ---- figures, as how far a place is outside them

def leaf(x, y, long, wide):
    """A leaf that points up from 0, 0."""
    t = np.clip(y / long, 0, 1)
    half = wide * np.sin(np.pi * t ** 0.8) * 0.5
    return np.where((y < 0) | (y > long), np.hypot(x, np.minimum(np.abs(y), np.abs(y - long))), np.abs(x) - half)


def turned(x, y, a):
    c, s = np.cos(a), np.sin(a)
    return x * c + y * s, -x * s + y * c


def tiled(u, step, shift=0.0):
    k = np.floor(u / step + 0.5 + shift)
    return u - (k - shift) * step, k


def dot(x, y, r):
    return np.hypot(x, y) - r


def line(y, half):
    return np.abs(y) - half


def fish(x, y, size=1.0):
    """A little fish that swims towards +x."""
    x, y = x / size, y / size
    body = np.hypot(x / 1.0, y / 0.5) - 0.26
    tail = np.maximum(np.abs(y) - (-(x + 0.2)) * 0.75, np.maximum(-(x + 0.44), x + 0.22))
    return np.minimum(body * 0.6, tail) * size


def river(w, v0, colours, size=1.0):
    """A border that runs along u at height v0 and is 1.1 * size high: ripples below, reeds and leaves above."""
    u, v = w.u, (w.v - v0) / size
    a, b, c, d = colours
    for off, col in ((0.0, a), (0.13, b)):
        w.sewn(line(v - 0.16 - off - 0.055 * np.sin(u / size * 2 * np.pi / 0.62 + off * 9), 0.026) * size, col, run=v * size)
    w.sewn(line(v, 0.03) * size, c)
    w.sewn(line(v - 0.46, 0.014) * size, c)
    x, k = tiled(u / size, 0.62)
    odd = k % 2
    stem = np.maximum(np.abs(x - 0.02 * np.sin(v * 8)) - 0.012, np.maximum(0.46 - v, v - 0.98))
    w.sewn(stem * size, d)
    for side, up in ((1, 0.52), (-1, 0.6), (1, 0.7)):
        p, q = turned(x * side, v - up, 0.62)
        w.sewn(leaf(p, q, 0.25, 0.085) * size, d, run=(x + v * 2) * size)
    w.sewn((np.hypot(x / 0.045, (v - 1.0) / 0.09) - 1) * 0.045 * size, np.int64(a) if odd.size else a)
    x, k = tiled(u / size, 0.62, 0.5)
    w.sewn(dot(x, v - 0.62, 0.032) * size, b)
    return w


# ---- pieces

class Piece:
    def __init__(self, name, points, faces, flat, weights, painted, key=None, own=None, room=1.0):
        """`flat` has a place in decimetres for each texture point; pieces with one `key` share their cloth."""
        self.name, self.points, self.faces, self.flat, self.weights, self.painted = name, points, faces, flat, weights, painted
        self.key, self.own, self.room = key or name, own, room


def sew(p, pieces, size=2048, name='cloth'):
    """Lays the pieces out on one picture, as large as they fit, paints them, and puts them on."""
    groups = {}
    for q in pieces:
        g = groups.setdefault(q.key, [q, q.flat.min(0), q.flat.max(0)])
        g[1], g[2] = np.minimum(g[1], q.flat.min(0)), np.maximum(g[2], q.flat.max(0))
    order = sorted(groups.values(), key=lambda g: -(g[2] - g[1])[1] * g[0].room)
    edge = 5

    def lay(dense):
        # Each on the lowest free place, as a wall is built.
        sky = np.zeros(size, int)
        put = []
        for q, lo, hi in order:
            w, h = (np.ceil((hi - lo) * dense * q.room).astype(int) + 2 * edge)
            if w > size:
                return None
            run = np.lib.stride_tricks.sliding_window_view(sky, w).max(1)
            x = int(run.argmin())
            y = int(run[x])
            if y + h > size:
                return None
            sky[x:x + w] = y + h
            put.append((x, y, w, h))
        return put
    low, high = 10.0, 400.0
    for _ in range(18):
        mid = (low + high) / 2
        low, high = (mid, high) if lay(mid) else (low, mid)
    put = lay(low)
    colour = np.ones((size, size, 4)) * 128
    bump = np.full((size, size, 3), [127.5, 127.5, 255.0])
    look = {'name': name}
    at = {}
    for (q, lo, hi), (x, y, w, h) in zip(order, put):
        d = low * q.room
        ys, xs = np.mgrid[0:h, 0:w]
        u, v = lo[0] + (xs + 0.5 - edge) / d, hi[1] - (ys + 0.5 - edge) / d
        c, high_, gloss = q.painted(u, v)
        colour[y:y + h, x:x + w, :3] = c
        colour[y:y + h, x:x + w, 3] = np.clip(gloss, 0, 1) * 200 + 40  # not 0, or the picture would forget the colour
        g1, g0 = np.gradient(high_ * d)
        n = np.dstack([-g0, g1, np.ones_like(g0)])
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        bump[y:y + h, x:x + w] = n * 127.5 + 127.5
        at[q.key] = lambda f, lo=lo, hi=hi, x=x, y=y, d=d: np.stack([(f[:, 0] - lo[0]) * d + edge + x, (hi[1] - f[:, 1]) * d + edge + y], 1) / size
    look['colour'], look['normal'] = paint.image(colour), paint.image(bump)
    print(f'  {p.name}: {len(put)} pieces of cloth at {low:.0f} dots a decimetre')
    for q in pieces:
        part = Part(q.name, q.points, q.faces, at[q.key](q.flat), q.weights, look)
        part.own = q.own
        p.parts.append(part)
    return look


# ---- shells: cloth that follows the body, from MakeHuman's helper for tights (never written as it is)

class Cloth:
    """The covered body, twice as fine as the helper (or as it is) and a little smoother."""

    def __init__(self, p, fine=True):
        points, _, faces, groups = mh.base()
        f = [x for x, g in zip(faces, groups) if g == 'helper-tights']
        tris = np.array([[v for v, _ in t] for t in triangles(f)])
        used, tris = np.unique(tris, return_inverse=True)
        tris = tris.reshape(-1, 3)
        # Halve the sides of the squares, not of the triangles.
        quads = []
        where = {v: i for i, v in enumerate(used)}
        pts, w = [*p.posed[used]], [*p.rig.weights[used]]
        mids = {}

        def mid(ids):
            k = tuple(sorted(ids))
            if k not in mids:
                mids[k] = len(pts)
                pts.append(np.mean([pts[i] for i in k], 0)), w.append(np.mean([w[i] for i in k], 0))
            return mids[k]
        for face in f:
            ids = [where[v] for v, _ in face]
            if not fine:
                quads.append(ids if len(ids) == 4 else ids + ids[-1:])
                continue
            c = mid(ids)
            n = len(ids)
            for i in range(n):
                quads.append((ids[i], mid((ids[i], ids[(i + 1) % n])), c, mid((ids[i - 1], ids[i]))))
        self.points, self.weights = np.array(pts), np.array(w)
        self.tris = np.array([t for a, b, c, d in quads for t in ((a, b, c), (a, c, d)) if len(set(t)) == 3])
        self.normal = normals(self.points, self.tris)
        e = np.concatenate([self.tris[:, [0, 1]], self.tris[:, [1, 2]], self.tris[:, [2, 0]]])
        self.edges = np.unique(np.r_[e, e[:, ::-1]], axis=0)
        self.count = np.bincount(self.edges[:, 0], minlength=len(pts))[:, None]
        self.p = p
        names = p.rig.names
        part = lambda *starts: sum(self.weights[:, i] for i, b in enumerate(names) if b.startswith(starts))
        self.arm = part('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal', 'hand')
        self.side = np.where(self.points[:, 0] >= 0, 1, -1)
        self.points = self.soft(self.points, 1)
        # Cloth falls straight between the hips.
        hip, seat = joint(p, 'upperleg01.L'), self.points
        on = (1 - smooth(np.abs(seat[:, 0]), 0.5, 0.85)) * (1 - smooth(np.abs(seat[:, 1] - hip[1] + 0.1), 0.55, 1.1)) * (self.arm < 0.5)
        for _ in range(60 if fine else 20):
            self.points = self.points + (self.soft(self.points, 1) - self.points) * on[:, None]
        self.normal = normals(self.points, self.tris)

    def soft(self, q, rounds):
        for _ in range(rounds):
            s = np.zeros_like(q)
            np.add.at(s, self.edges[:, 0], q[self.edges[:, 1]])
            q = q * 0.4 + s / self.count * 0.6
        return q

    def over(self, lift, rounds=6):
        """Cloth `lift` off the body, which spans its hollows and never goes nearer than that."""
        lift = np.broadcast_to(lift, len(self.points))
        q = self.points + self.normal * lift[:, None]
        for _ in range(rounds):
            q = self.soft(q, 1)
            near = ((q - self.points) * self.normal).sum(1)
            q = q + self.normal * np.maximum(0, lift - near)[:, None]
        return q

    def limb(self, bones, mirror=True, radius=0.55):
        """Flat places for a sleeve or a leg: how far round and how far along it, the same for left and right."""
        flat = np.zeros((len(self.points), 2))
        mid = np.zeros((len(self.points), 3))
        for s, side in ((1, 'L'), (-1, 'R')):
            j = np.array([joint(self.p, f'{b}.{side}') for b in bones])
            on = self.side == s
            q = self.points[on]
            best, t, c = np.full(len(q), 1e9), np.zeros(len(q)), np.zeros((len(q), 3))
            done = 0.0
            for k, (a, b) in enumerate(zip(j[:-1], j[1:])):
                d = b - a
                l = np.linalg.norm(d)
                x = ((q - a) @ d) / l / l
                x = np.clip(x, -9 if k == 0 else 0, 9 if k == len(j) - 2 else 1)
                far = np.linalg.norm(q - a - x[:, None] * d, axis=1)
                new = far < best
                best[new], t[new], c[new] = far[new], (done + x * l)[new], (a + x[:, None] * d)[new]
                done += l
            way = unit(j[-1] - j[0])
            front = unit(np.array([0, 0, 1.0]) - way * way[2])
            out = np.cross(way, front) * -s  # away from the body
            r = q - c
            flat[on] = np.stack([np.arctan2(r @ out, r @ front) * radius, -t], 1)
            mid[on] = c
        return flat, mid


def shell(cloth, name, points, field, flat, painted, turn=None, hem=0.05, key=None, room=1.0, own=None):
    """Cuts a piece out of cloth that follows the body: what has `field` over 0, with a clean edge. `turn` is how far it is
    round in the flat, for the seam where the two ends meet."""
    p = cloth.p
    data = np.concatenate([points, cloth.weights, flat] + ([own] if own is not None else []), 1)
    flat_at = 3 + cloth.weights.shape[1]
    tri, f = cloth.tris, field
    tri = tri[(f[tri] > 0).any(1)]
    out, tris, cut = [], [], {}
    index = {}

    def corner(i):
        if i not in index:
            index[i] = len(out)
            out.append(data[i])
        return index[i]

    def between(i, j):
        k = (min(i, j), max(i, j))
        if k not in cut:
            a, b = k
            t = f[a] / (f[a] - f[b])
            da, db = data[a], data[b].copy()
            if turn:
                db[flat_at] += turn * np.round((da[flat_at] - db[flat_at]) / turn)
            cut[k] = len(out)
            out.append(da + (db - da) * t)
        return cut[k]
    for t in tri:
        on = f[t] > 0
        if on.all():
            tris.append([corner(i) for i in t])
            continue
        poly = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            if on[a]:
                poly.append(corner(t[a]))
            if on[a] != on[b]:
                poly.append(between(t[a], t[b]))
        tris += [[poly[0], poly[i], poly[i + 1]] for i in range(1, len(poly) - 1)]
    out = np.array(out)
    tris = np.array([t for t in tris if len(set(t)) == 3])
    pts, w, fl = out[:, :3], out[:, 3:flat_at], out[:, flat_at:flat_at + 2]
    ow = out[:, flat_at + 2:] if own is not None else None
    # Texture places belong to corners, for a seam has two.
    places, known, faces = [], {}, []
    for t in tris:
        u = fl[t, 0].copy()
        if turn and u.max() - u.min() > turn / 2:
            u[u < 0] += turn
        ids = []
        for i, x in zip(t, u):
            k = (i, round(x, 5))
            if k not in known:
                known[k] = len(places)
                places.append([x, fl[i, 1]])
            ids.append((int(i), known[k]))
        faces.append(ids)
    n = normals(pts, tris)
    loops = borders(tris)
    if hem:
        m, k = len(pts), len(places)
        rim = np.array([i for l in loops for i in l])
        first = {}
        for c in (c for face in faces for c in face):
            first.setdefault(c[0], c[1])
        new = {i: m + 2 * a for a, i in enumerate(dict.fromkeys(rim))}
        add = np.array([x for i in new for x in (pts[i], pts[i] - n[i] * hem)])
        places += [q for i in new for q in (places[first[i]], places[first[i]])]
        ids = np.repeat(list(new), 2)
        pts, w = np.concatenate([pts, add]), np.concatenate([w, w[ids]])
        ow = np.concatenate([ow, ow[ids]]) if ow is not None else None
        of = lambda v: k + v - m
        for l in loops:
            for a, b in zip(l, l[1:] + l[:1]):
                x, y = new[a], new[b]
                u = [places[of(x)][0], places[of(y)][0]]
                if turn and abs(u[0] - u[1]) > turn / 2:
                    places += [[places[of(y)][0] + turn * np.sign(u[0] - u[1]), places[of(y)][1]]]
                    z = len(places) - 1
                    faces.append([(y, z), (x, of(x)), (x + 1, of(x)), (y + 1, z)])
                else:
                    faces.append([(y, of(y)), (x, of(x)), (x + 1, of(x)), (y + 1, of(y))])
    q = Piece(name, pts, faces, np.array(places), w, painted, key, ow, room)
    q.loops = [pts[l] for l in loops]
    q.loop_weights = [w[l] for l in loops]
    return q


def borders(tris):
    """The edges of a cut piece, each as a ring of points in order."""
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    have = {(a, b) for a, b in e.tolist()}
    after = {a: b for a, b in have if (b, a) not in have}
    rings = []
    while after:
        a, b = after.popitem()
        ring = [a]
        while b != a and b in after:
            ring.append(b)
            b = after.pop(b)
        if b == a and len(ring) > 5:
            rings.append(ring)
    return rings


# ---- grids: skirts, collars, bands

def grid_piece(name, grid, flat, weights, painted, closed=False, hem=0.05, key=None, own=None, room=1.0, back=True):
    """A piece from rows and columns of points, with turned-in edges. `flat` has a place for each of them."""
    rows, cols = grid.shape[:2]
    pts = grid.reshape(-1, 3).copy()
    at = lambda r, c: r * cols + c
    faces = []
    for r in range(rows - 1):
        for c in range(cols - 1):
            f = [(at(r, c),) * 2, (at(r + 1, c),) * 2, (at(r + 1, c + 1),) * 2, (at(r, c + 1),) * 2]
            if closed and c == cols - 2:
                f[2], f[3] = (at(r + 1, 0), at(r + 1, c + 1)), (at(r, 0), at(r, c + 1))
            faces.append(f)
    tri = np.array([[c[0] for c in t] for t in triangles(faces)])
    n = normals(pts, tri)
    mid = np.array([0, pts[:, 1].mean() - 0.3, 0.0])
    if ((pts - mid) * n).sum() < 0:
        faces, n = [f[::-1] for f in faces], -n
        flip = True
    else:
        flip = False
    fl, w = flat.reshape(-1, 2), weights.reshape(rows * cols, -1)
    ow = own.reshape(rows * cols, -1) if own is not None else None
    P, U, W, O = [pts], [fl], [w], [ow]
    edges = [[at(0, c) for c in range(cols)], [at(rows - 1, c) for c in range(cols)][::-1]]
    if not closed:
        edges += [[at(r, 0) for r in range(rows)][::-1], [at(r, cols - 1) for r in range(rows)]]
    for ids in edges if hem else []:
        k, m = sum(len(x) for x in P), len(ids)
        P += [pts[ids], pts[ids] - n[ids] * hem]
        U += [fl[ids], fl[ids]]
        W += [w[ids], w[ids]]
        O += [ow[ids], ow[ids]] if ow is not None else []
        for i in range(m - 1):
            f = [(k + i,) * 2, (k + i + 1,) * 2, (k + m + i + 1,) * 2, (k + m + i,) * 2]
            faces.append(f if not flip else f[::-1])
    q = Piece(name, np.concatenate(P), faces, np.concatenate(U), np.concatenate(W), painted, key, np.concatenate(O) if ow is not None else None, room)
    q.loops = [pts[ids] for ids in edges]
    return q


def hide(under, over, where=None, near_=0.34, edge=0.28):
    """Takes out of a piece what another covers, but for a strip along that one's borders: it could only come through."""
    from scipy.spatial import cKDTree
    on = cKDTree(over.points).query(under.points)[0] < near_
    on &= cKDTree(np.concatenate(over.loops)).query(under.points)[0] > edge
    if where is not None:
        on &= where(under.points)
    under.faces = [f for f in under.faces if not all(on[v] for v, _ in f)]


def near(p, points, parts, k=6):
    """Weights for points, from the cloth or skin that is nearest. `parts` have points and weights."""
    flat = points.reshape(-1, 3)
    cloud = np.concatenate([q.points for q in parts])
    ws = np.concatenate([q.weights for q in parts])
    from scipy.spatial import cKDTree
    d, i = cKDTree(cloud).query(flat, k)
    s = 1 / (d ** 2 + 0.01)
    s /= s.sum(1, keepdims=True)
    return (ws[i] * s[..., None]).sum(1).reshape(points.shape[:-1] + (-1,))


PANELS = 8


def skirt_bones(p, waist, hem, knee=None):
    """Bones for a skirt, which only these people have: two one below the other, eight times round. They lie on the line
    that hangs from the hips, and the game moves them with the legs."""
    c = (joint(p, 'upperleg01.L') + joint(p, 'upperleg01.R')) / 2
    knee = joint(p, 'lowerleg01.L')[1] if knee is None else knee
    for i in range(PANELS):
        a = i / PANELS * 2 * np.pi
        out = np.array([np.sin(a) * 1.0, 0, np.cos(a) * 0.75])
        p.extra.append((f'skirt{i}', 'hips', c + out * 0.8 + [0, 0.05, 0]))
        p.extra.append((f'hem{i}', f'skirt{i}', np.array([c[0], knee, c[2]]) + out * 1.25))


def skirt_weights(p, points):
    """How much of each skirt bone a place has; the rest stays with the hips."""
    names = [b for b, _, _ in p.extra]
    c = (joint(p, 'upperleg01.L') + joint(p, 'upperleg01.R')) / 2
    knee = joint(p, 'lowerleg01.L')[1]
    q = points.reshape(-1, 3)
    w = np.zeros((len(q), len(names)))
    a = (np.arctan2(q[:, 0], (q[:, 2] - c[2]) / 0.8) / (2 * np.pi) * PANELS) % PANELS
    i = np.floor(a).astype(int) % PANELS
    k = a - np.floor(a)
    k = k * k * (3 - 2 * k)
    on = smooth(c[1] + 0.42 - q[:, 1], 0, 0.72)
    low = smooth(knee + 0.7 - q[:, 1], 0, 1.4)
    r = np.arange(len(q))
    for j, share in ((i, 1 - k), ((i + 1) % PANELS, k)):
        w[r, [names.index(f'skirt{x}') for x in j]] += share * on * (1 - low)
        w[r, [names.index(f'hem{x}') for x in j]] += share * on * low
    return w.reshape(points.shape[:-1] + (-1,))


def gown(p, tris_of, waist, hem, flare, n=9, deep=0.1, cols=113, rows=26, lift=0.05, seed=1, full=0.25, gap=0.0):
    """The shape of a skirt from `waist` to `hem`: rows and columns of points, and the same flat."""
    c0 = (joint(p, 'upperleg01.L') + joint(p, 'upperleg01.R')) / 2
    top = joint(p, 'spine03')
    centre = lambda h: np.array([0, c0[2] + (top[2] - c0[2]) * np.clip((h - c0[1]) / (top[1] - c0[1]), 0, 1)])
    a = np.linspace(-np.pi, np.pi, cols) if not gap else np.linspace(gap, 2 * np.pi - gap, cols)  # from the back all the way round, or open in front
    k = np.linspace(0, 1, rows) ** 0.9
    y = waist + (hem - waist) * k
    low = joint(p, 'lowerleg01.L')[1] + 1
    r = wear.around(tris_of, np.maximum(y, low), a, centre, rig=p.rig)
    if not gap:
        r[:, -1] = r[:, 0]
    r = np.maximum.accumulate(wear.soften(r, 6, not gap), 0)
    rng = np.random.default_rng(seed)
    ph = rng.random(6) * 6.28
    f = np.sin(a * n + ph[0] + 0.9 * np.sin(a * 2 + ph[1])) * 0.6 + np.sin(a * (n * 2 - 3) + ph[2]) * 0.28 + np.sin(a * 4 + ph[3]) * 0.3
    f = (f - f.min()) / (f.max() - f.min())
    g = k[:, None]
    r = r + lift + flare * g ** 1.1 + full * smooth(g, 0, 0.22) + deep * f[None] * smooth(g, 0.02, 0.9) * 2
    # Round at the hem, however the legs stand.
    r = r + (r.mean(1, keepdims=True) - r) * 0.35 * g
    grid = np.stack([np.sin(a)[None] * r, np.repeat(y[:, None], cols, 1), np.cos(a)[None] * r], 2)
    grid[..., 2] += np.array([centre(h)[1] for h in y])[:, None]
    flat = np.stack([np.repeat((np.minimum(np.abs(a), 2 * np.pi - np.abs(a)) / np.pi)[None], rows, 0), np.repeat(y[:, None], cols, 1)], 2)
    round_ = np.linalg.norm(np.diff(grid, axis=1), axis=2).sum(1)
    return grid, flat, round_, centre


def mantle(p, over, start, long, cols=97, rows=10, lift=0.07, top=0.1, dip=0.0):
    """Something that lies on the shoulders round the neck: from `start` out of the middle, `long` (a function of the way
    round, 0 in front) down over what is there. Returns points and the same flat."""
    neck = joint(p, 'neck01')
    c = np.array([0, neck[1] - 2.0, neck[2] + 0.08])
    a = np.linspace(-np.pi, np.pi, cols)
    th = np.radians(np.linspace(3, 125, 60))
    r0 = np.stack([wear.rays(c, np.stack([np.sin(t) * np.sin(a), np.full(cols, np.cos(t)), np.sin(t) * np.cos(a)], 1), over) for t in th])
    rho, y = r0 * np.sin(th)[:, None], c[1] + r0 * np.cos(th)[:, None]
    line = np.zeros((rows, cols, 2))
    for j in range(cols):
        ok = (r0[:, j] > 0) & (rho[:, j] >= start(a[j]))
        q, h = np.maximum.accumulate(rho[ok, j]), y[ok, j]
        far = np.r_[0, np.cumsum(np.hypot(np.diff(q), np.diff(h)))]
        t = np.linspace(0, long(a[j]), rows)
        line[:, j, 0], line[:, j, 1] = np.interp(t, far, q), np.interp(t, far, h)
    line[:, -1] = line[:, 0]
    for _ in range(8):
        g = line[:, :-1]
        s = (np.roll(g, 1, 1) + g * 2 + np.roll(g, -1, 1)) / 4
        s[1:-1] = (s[:-2] + s[1:-1] * 2 + s[2:]) / 4
        line[:, :-1] = s
        line[:, -1] = line[:, 0]
    k = np.linspace(0, 1, rows)[:, None]
    q = line[..., 0] + lift * (0.5 + 0.5 * k)
    h = line[..., 1] + lift * 0.9 + top * (1 - smooth(k, 0, 0.35))
    grid = np.stack([np.sin(a) * q, h, np.cos(a) * q + c[2]], 2)
    grow = np.linalg.norm(np.diff(grid, axis=0), axis=2).mean(1)
    flat = np.stack([np.repeat((a * q.max())[None], rows, 0), -np.repeat(np.r_[0, np.cumsum(grow)][:, None], cols, 1)], 2)
    return grid, flat


def band(p, over, high, low, lift=0.05, cols=97, rows=5, puff=0.03, tilt=0.0):
    """A belt or a sash: a ring of cloth round the waist."""
    c = joint(p, 'spine04')
    a = np.linspace(-np.pi, np.pi, cols)
    y = np.linspace(high, low, rows)
    r = wear.soften(wear.around(over, y, a, lambda h: np.array([0, c[2]]), rig=p.rig), 4)
    r = r * 0.5 + r.max(0)[None] * 0.5 + lift + puff * np.sin(np.pi * np.linspace(0, 1, rows))[:, None]
    r[:, -1] = r[:, 0]
    grid = np.stack([np.sin(a)[None] * r, y[:, None] + tilt * np.sin(a)[None], np.cos(a)[None] * r + c[2]], 2)
    flat = np.stack([np.repeat((a * r.mean())[None], rows, 0), np.repeat(y[:, None], cols, 1)], 2)
    return grid, flat


# ---- small things

def toggle(p, at, way, out, long=0.3, thick=0.06, colours=(0xb23c2c, 0xe9dcc0, 0x2c6a6a), weights=None, own=None, sides=9):
    """A wooden toggle with painted rings, on a loop of cord."""
    way, out = unit(np.asarray(way, float)), unit(np.asarray(out, float))
    k = np.array([0, 0.02, 0.1, 0.22, 0.24, 0.36, 0.38, 0.62, 0.64, 0.76, 0.78, 0.9, 0.98, 1])
    r = thick * np.interp(k, [0, 0.03, 0.14, 0.44, 0.5, 0.56, 0.86, 0.97, 1], [0.15, 0.7, 0.95, 1.05, 0.9, 1.05, 0.95, 0.7, 0.15])
    line = at + out * thick * 0.7 + way * ((k - 0.5) * long)[:, None]
    pts, f, uv = wear.tube(line, r, sides)
    a, b, c = colours
    ring = [a, a, a, a, b, b, c, c, b, b, a, a, a, a]
    tint = np.repeat(np.array([rgb(x) / 205 for x in ring]), sides + 1, 0)
    return small(p, 'toggle', pts, f, uv, wear.made('leather'), np.minimum(tint, 1.15), weights, own)


def small(p, name, pts, f, uv, look, tint, weights=None, own=None, at=None, parts=None):
    w = np.repeat(near(p, np.mean(pts, 0)[None], parts), len(pts), 0) if weights is None else np.repeat(np.asarray(weights).reshape(1, -1), len(pts), 0)
    q = Part(name, pts, f, uv, w, look, tint=np.ones((len(pts), 3)) * tint)
    if own is not None:
        q.own = np.repeat(np.asarray(own).reshape(1, -1), len(pts), 0)
    p.parts.append(q)
    return q


def cord(p, line, thick, colour, weights=None, own=None, sides=6, look=None, parts=None, name='cord', tile=0.6):
    """A cord or a rope along a line; every point has weights of its own from what is near."""
    pts, f, uv = wear.tube(line, thick, sides, tile=tile)
    w = near(p, np.repeat(np.asarray(line), sides + 1, 0), parts) if weights is None else np.repeat(weights, sides + 1, 0)
    q = Part(name, pts, f, uv, w, look or wear.made('linen'), tint=np.ones((len(pts), 3)) * rgb(colour) / 205)
    if own is not None:
        q.own = np.repeat(own, sides + 1, 0)
    p.parts.append(q)
    return q
