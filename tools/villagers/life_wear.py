"""Clothes for the lifelike cat people, cut and sewn here: loose cloth over the body's own shape, so that it bends where
they do, with seams, folds, patches and wear painted from where each place is. Nothing here is from MakeHuman's wardrobe
but the soles they stand on."""
import numpy as np

import mh
import paint
import wear
from life_body import EXTRA, ROUND, bone, noise3, raster, wide
from life_fur import mix, unit
from make import Part, normals
from paint import rgb
from wear import joint, smooth

KINDS = ('wool', 'linen', 'knit', 'waxed', 'leather', 'rope')


class Bolt:
    """One picture for all somebody has on. Each piece of cloth asks for room on it, and paints itself there."""

    def __init__(self, size=1536):
        self.size, self.pieces, self.looks = size, [], {}

    def look(self, kind):
        return self.looks.setdefault(kind, {'name': kind})

    def piece(self, part, ids, wide_, tall, paint_, fine=1.0):
        """`part.uv[ids]` are decimetres on the cloth, from 0 to `wide_` and `tall`. `paint_(x, y, q)` gives a colour (0 to 255)
        and a height (decimetres) for places on it."""
        self.pieces.append([part, np.asarray(ids), wide_, tall, paint_, fine])

    def cut(self):
        """Finds room for everything as large as it can be, and paints it."""
        def pack(d):
            x = y = row = 0
            out = []
            for i in sorted(range(len(self.pieces)), key=lambda i: -self.pieces[i][3] * self.pieces[i][5]):
                _, _, w, h, _, f = self.pieces[i]
                pw, ph = int(w * d * f) + 8, int(h * d * f) + 8
                if pw > self.size:
                    return None
                if x + pw > self.size:
                    x, y, row = 0, y + row, 0
                out.append((i, x + 4, y + 4))
                x, row = x + pw, max(row, ph)
                if y + row > self.size:
                    return None
            return out
        d = 200.0
        while not (place := pack(d)):
            d *= 0.98
        colour, height, good = np.zeros((self.size, self.size, 3)), np.full((self.size, self.size, 2), [0.0, 0.0]), np.zeros((self.size, self.size), bool)
        for i, px, py in place:
            part, ids, w, h, paint_, f = self.pieces[i]
            k = d * f
            x0, y0, x1, y1 = px - 3, py - 3, px + int(w * k) + 4, py + int(h * k) + 4
            X, Y = np.meshgrid((np.arange(x0, x1) + 0.5 - px) / k, (np.arange(y0, y1) + 0.5 - py) / k)
            on = np.zeros(len(part.uv), bool)
            on[ids] = True
            use = [j for j, c in enumerate(part.corners) if all(on[t] for _, t in c)]
            uv = np.array([[part.uv[c[1]] * k + [px - x0, py - y0] for c in part.corners[j]] for j in use])
            q, _ = raster(uv, part.points[part.tris[use]], X.shape)
            c, z = paint_(X, Y, q)
            view = (slice(y0, y1), slice(x0, x1))
            colour[view], good[view] = c, True
            n = np.stack([-np.gradient(z, axis=1) * k, np.gradient(z, axis=0) * k], -1)
            height[view] = n
            part.uv = part.uv.astype(float)
            part.uv[ids] = (part.uv[ids] * k + [px, py]) / self.size
        n = np.dstack([height, np.ones((self.size, self.size))])
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        im, nm = paint.image(paint.spread(colour, good, 4)), paint.image(n * 127.5 + 127.5)
        for l in self.looks.values():
            l['colour'], l['normal'] = im, nm
        print('cloth:', round(d), 'dots to a decimetre')


# ---- how cloth is painted

def dyed(colour, seed=0, uneven=0.08, faded=0.12):
    """Cloth that was dyed by hand and has been out in the sun and the rain."""
    c = rgb(colour)

    def put(x, y, q):
        n = uneven * noise3(q, 0.7, seed) + uneven * 0.7 * noise3(q, 3, seed + 1) + uneven * 0.4 * noise3(q, 12, seed + 2)
        pale = faded * smooth(noise3(q, [0.8, 0.5, 0.8], seed + 3), 0.05, 0.8)
        grey = c.mean()
        return (c + (grey * 1.35 - c) * pale[..., None]) * (1 + n)[..., None]
    return put


def stitch(d, along, step=0.045, far=0.05):
    """A row of stitches beside a line: how much thread shows at a distance `d` from it."""
    return np.exp(-((d - far) / 0.009) ** 2) * smooth(np.sin(along / step * np.pi), -0.1, 0.3)


def seam(d):
    """Two pieces sewn together: a groove with a little swelling at each side."""
    return -0.02 * np.exp(-(d / 0.018) ** 2) + 0.012 * np.exp(-((np.abs(d) - 0.06) / 0.035) ** 2)


def ridges(a, s, seed, often=1.0, slant=0.8):
    """Folds that run across a tube, pushed together: a height from 0 to 1."""
    w = 0.5 * noise3(np.stack([np.cos(a) * 0.8, np.sin(a) * 0.8, s * 0.5 + seed], -1), 1, seed)
    at = lambda k, n: noise3(np.stack([np.cos(a) * 0.55, np.sin(a) * 0.55, s * often * k + slant * 0.3 * np.sin(a + n) + w], -1), [1, 1, 1.5], seed + n)
    return np.clip((1 - np.abs(at(1.0, 1)) * 1.6), 0, 1) ** 2 * 0.65 + np.clip((1 - np.abs(at(1.9, 2)) * 1.7), 0, 1) ** 2 * 0.35


def long_folds(a, s, seed, count=7):
    w = noise3(np.stack([np.cos(a), np.sin(a), s * 0.35 + seed], -1), 1.3, seed)
    return 0.5 + 0.5 * np.sin(a * count + w * 3)


# ---- cloth on the body's own shape

def tights(p):
    _, _, faces, groups = mh.base()
    f = [[v for v, _ in x] for x, g in zip(faces, groups) if g == 'helper-tights']
    used = np.unique(f)
    index = np.full(used.max() + 1, -1)
    index[used] = np.arange(len(used))
    pts = p.posed[used]
    f = index[np.array(f)]
    tri = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    return pts, f, normals(pts, tri), p.rig.weights[used]


def limbs(p):
    """Lines down the middle of each limb: for cloth, where a place is round it and along it."""
    out = {}
    for s, x in (('L', 1), ('R', -1)):
        out[f'arm{s}'] = [joint(p, f'upperarm01.{s}') + [0, 0.2, 0], joint(p, f'lowerarm01.{s}'), joint(p, f'wrist.{s}')]
        out[f'leg{s}'] = [joint(p, f'upperleg01.{s}') + [0, 0.9, 0], joint(p, f'lowerleg01.{s}'), joint(p, f'foot.{s}')]
    return out


def along(line, q):
    """Round a limb (0 is its back) and along it, and how far from its middle."""
    line = np.array(line)
    best = None
    start = 0
    for i, (a, b) in enumerate(zip(line[:-1], line[1:])):
        d = b - a
        l = np.linalg.norm(d)
        d = d / l
        t = (q - a) @ d
        k = np.clip(t, 0 if i else -9, l if i < len(line) - 2 else 99)
        off = q - a - k[..., None] * d
        r = np.linalg.norm(off, axis=-1)
        front = unit(np.array([0, 0, 1.0]) - d * d[2])
        side = np.cross(d, front)
        ang = np.arctan2(off @ side, -(off @ front))
        here = np.stack([ang, start + k, r], -1)
        if best is None:
            best = here
        else:
            bend = t[..., None] > 0
            best = np.where(bend, here, best)
        start += l
    return best


def sewn(p, bolt, name, kind, keep, loose, paint_, hem=(), relax=10, least=0.035, thick=0.05, sub=True, shape=None, sleeves=True, legs=True, fine=1.0):
    """A garment: the body's shape let out by `loose(q, n, where)`, smoothed as cloth smooths over hollows, kept where
    `keep(q, where)` says and cut straight at each plane of `hem` (a point and a direction: the cloth is on the side it points to; and for which places (and limbs), if not all).
    Or a function that says how far inside each place is, and None."""
    pts, quads, nrm, w = tights(p)
    names = p.rig.names
    belongs = np.array([0 if names[i].startswith(('upperarm', 'lowerarm', 'wrist', 'finger')) else 1 if names[i].startswith(('upperleg', 'lowerleg', 'foot', 'toe')) else 2 for i in w.argmax(1)])
    at = pts + nrm * loose(pts, nrm, belongs)[:, None]
    # Cloth spans hollows.
    a, b = np.concatenate([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]]).T
    count = np.maximum(np.bincount(np.r_[a, b], minlength=len(pts)), 1)[:, None]
    for _ in range(relax):
        s = np.zeros_like(at)
        np.add.at(s, a, at[b])
        np.add.at(s, b, at[a])
        at = at + 0.5 * (s / count - at)
        short = np.maximum(least - ((at - pts) * nrm).sum(1), 0)
        at = at + nrm * short[:, None]
    if sub:
        at, quads, w, pts, belongs = finer(at, quads, w, pts, belongs)
        # Rounding draws cloth in where it goes over a shoulder: let it out again.
        n = normals(pts, np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]))
        at = at + n * np.maximum(least - ((at - pts) * n).sum(1), 0)[:, None]
    good = keep(at, belongs)
    if not legs:  # it ends at the hips, and is all of one piece there
        belongs = np.where(belongs == 1, 2, belongs)
    f = [list(q) for q in quads if good[q].all()]
    for o, d, *only in hem:
        f, at, w, belongs = clip(f, at, w, belongs, o if callable(o) else np.array(o, float), unit(np.array(d, float)) if d is not None else None, only[0] if only else None)
    used = np.unique([v for q in f for v in q])
    index = np.full(len(at), -1)
    index[used] = np.arange(len(used))
    f, at, w, belongs = [[int(index[v]) for v in q] for q in f], at[used], w[used], belongs[used]
    line = limbs(p)
    # Each face belongs to one piece: an arm, a leg or the body, unrolled round its own middle.
    mid = np.array([at[q].mean(0) for q in f])
    which = np.array([0 if (belongs[q] == 0).mean() >= 0.5 else 1 if (belongs[q] == 1).mean() >= 0.5 else 2 for q in f])
    faces, uv, grain, pieces = [], [], [], []
    spine = joint(p, 'spine03')
    for kind_, tag in ((0, 'arm'), (1, 'leg'), (2, 'body')):
        for s, x in ((('L', 1), ('R', -1)) if kind_ < 2 else (('', 0),)):
            mine = [f[i] for i in np.nonzero((which == kind_) & ((mid[:, 0] * x > 0) if x else True))[0]]
            if not len(mine):
                continue
            ids = np.unique([v for q in mine for v in q])
            if kind_ < 2:
                c = along(line[f'{tag}{s}'], at)
            else:
                c = np.stack([np.arctan2(at[:, 0], -(at[:, 2] - spine[2])), -at[:, 1], np.hypot(at[:, 0], at[:, 2] - spine[2])], 1)
            r = np.percentile(c[ids, 2], 75)
            y0 = c[ids, 1].min()
            # The seam is where a turn is complete: points there get a place at both ends.
            key = {}
            start = len(uv)
            for q in mine:
                ang = c[q, 0]
                if ang.max() - ang.min() > np.pi:
                    ang = np.where(ang < 0, ang + 2 * np.pi, ang)
                row = []
                for v, g in zip(q, ang):
                    k = (v, round(g, 4))
                    if k not in key:
                        key[k] = len(uv)
                        uv.append([(g + np.pi) * r, c[v, 1] - y0])
                    row.append((int(v), key[k]))
                faces.append(row)
            ids2 = np.arange(start, len(uv))
            u = np.array(uv[start:])
            pieces.append((ids2, tag + s, r, y0, u[:, 0].max(), u[:, 1].max()))
    if not sleeves:  # what has none stays on the body when an arm goes up
        w = w.copy()
        for side in 'LR':
            arm = [i for i, n in enumerate(p.rig.names) if n.startswith(('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')) and n.endswith(side)]
            w[:, p.rig.index['spine01']] += w[:, arm].sum(1) * 0.7
            w[:, p.rig.index[f'clavicle.{side}']] += w[:, arm].sum(1) * 0.3
            w[:, arm] = 0
    part = Part(name, at, faces, np.array(uv), w, bolt.look(kind))
    tri = part.tris
    if shape:
        part.points = shape(part.points, part.normal)
        part.normal = normals(part.points, tri)
    part.grain = part.uv.copy()
    for ids2, tag, r, y0, wd, hd in pieces:
        bolt.piece(part, ids2, wd + 0.02, hd + 0.02, (lambda tag, r, y0: lambda x, y, q: paint_(tag, x / r - np.pi, y, y + y0, q))(tag, r, y0), fine)
    p.parts.append(part)
    lining(p, part, bolt, kind, thick)
    return part


def clip(faces, at, w, belongs, o, d, only):
    """Cuts cloth straight along a plane, and keeps the side `d` points to. Or `o` says how far inside each place is."""
    far = o(at) if callable(o) else (at - o) @ d
    far = np.where(np.abs(far) < 0.015, 0, far)  # no slivers
    if only is not None:
        far = np.where(only(at, belongs), far, 1.0)
    new, a0, a1, share = {}, [], [], []
    out = []
    for f in faces:
        g = [far[v] for v in f]
        if max(g) <= 0:
            continue
        if min(g) >= 0:
            out.append(f)
            continue
        q = []
        for v, n, x, y in zip(f, f[1:] + f[:1], g, g[1:] + g[:1]):
            if x >= 0:
                q.append(v)
            if x * y < 0:
                k = (min(v, n), max(v, n))
                if k not in new:
                    new[k] = len(at) + len(a0)
                    a0.append(v), a1.append(n), share.append(x / (x - y))
                q.append(new[k])
        if len(q) > 2:
            out.append(q)
    if a0:
        s = np.array(share)[:, None]
        more = lambda t: np.concatenate([t, t[a0] * (1 - s) + t[a1] * s])
        at, w, belongs = more(at), more(w), np.concatenate([belongs, belongs[a0]])
    return out, at, w, belongs


def armhole(p, side, low=1.0, wide_=0.95, deep=0.5, out=0.12):
    """An egg round the shoulder, for a garment without sleeves."""
    c = joint(p, f'upperarm01.{side}') + [out if side == 'L' else -out, -0.22, 0]
    r = np.array([deep, low, wide_]) * p.build
    s = 1 if side == 'L' else -1
    return lambda q: np.minimum((np.linalg.norm((q - c) / r, axis=1) - 1) * deep, np.where(q[:, 1] > c[1] - 1.25 * p.build, 1.5 * p.build - q[:, 0] * s, 9))


def finer(at, quads, w, pts, belongs):
    """Four faces for each, rounded."""
    edge = {}
    new_at, new_w, new_p, new_b = [], [], [], []
    n = len(at)
    sides = np.concatenate([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]])
    lo = np.sort(sides, 1)
    u, back = np.unique(lo, axis=0, return_inverse=True)
    mid = back.reshape(4, -1).T + n
    centre = np.arange(len(quads)) + n + len(u)
    both = lambda a: np.concatenate([a, a[u].mean(1), a[quads].mean(1)])
    A = both(at)
    # The corners move towards their neighbours, which rounds the shape off.
    near, cnt = np.zeros_like(at), np.zeros(n)
    for k in range(2):
        np.add.at(near, u[:, k], A[n:n + len(u)])
        np.add.at(cnt, u[:, k], 1)
    A[:n] = at * 0.5 + near / np.maximum(cnt, 1)[:, None] * 0.5
    face_mid = A[n + len(u):]
    em, ec = np.zeros((len(u), 3)), np.zeros(len(u))
    for k in range(4):
        np.add.at(em, mid[:, k] - n, face_mid)
        np.add.at(ec, mid[:, k] - n, 1)
    A[n:n + len(u)] = A[n:n + len(u)] * 0.5 + em / ec[:, None] * 0.5
    b = np.concatenate([belongs, belongs[u[:, 0]], belongs[quads[:, 0]]])
    q = np.concatenate([np.stack([quads[:, k], mid[:, k], centre, mid[:, k - 1]], 1) for k in range(4)])
    return A, q, both(w), both(pts), b


def border(tris):
    """The open edges of a shape, each with the way round its face has it."""
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    key = np.sort(e, 1)
    _, back, count = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    return e[count[back.ravel()] == 1]


def lining(p, part, bolt, kind, thick):
    """Turns the edges in, so that cloth has a thickness and no one looks through its back."""
    e = border(part.tris)
    tx = {v: t for f in part.faces for v, t in f}
    ids = np.unique(e)
    index = {v: i for i, v in enumerate(ids)}
    n = part.normal[ids]
    m = len(ids)
    pts = np.concatenate([part.points[ids], part.points[ids] - n * thick, part.points[ids] - n * thick * 1.6])
    # A little up the inside.
    inner = np.zeros((m, 3))
    cnt = np.zeros(m)
    for a, b, c in part.tris:
        for v, o1, o2 in ((a, b, c), (b, a, c), (c, a, b)):
            if v in index:
                inner[index[v]] += part.points[o1] + part.points[o2] - 2 * part.points[v]
                cnt[index[v]] += 2
    pts[2 * m:] += unit(inner) * 0.1
    uv = np.concatenate([part.uv[[tx[v] for v in ids]]] * 3)
    faces = []
    for a, b in e:
        i, j = index[a], index[b]
        faces.append([(j, j), (i, i), (i + m, i + m), (j + m, j + m)])
        faces.append([(j + m, j + m), (i + m, i + m), (i + 2 * m, i + 2 * m), (j + 2 * m, j + 2 * m)])
    q = Part(part.name, pts, faces, uv, np.concatenate([part.weights[ids]] * 3), part.look, tint=np.repeat([[0.9], [0.8], [0.55]], m, 0) * np.ones(3))
    q.grain = uv.copy()
    q.of = (part, np.concatenate([[tx[v] for v in ids]] * 3))  # gets its place in the picture from the cloth it edges
    p.parts.append(q)


def settle(p):
    """After the cloth is cut: edges follow the cloth they belong to."""
    for q in p.parts:
        if hasattr(q, 'of'):
            q.uv = q.of[0].uv[q.of[1]]


# ---- cloth made from rows of points: skirts, belts, bands, aprons

def panel(p, bolt, name, kind, grid, paint_, weights=None, near=None, wrap=False, thick=0.045, fine=1.0, outward=None, judge=0):
    """A piece of cloth from a grid (rows, columns, 3). `paint_(u, v, x, y, q)`: shares of its width and height, and decimetres."""
    rows, cols = grid.shape[:2]
    if weights is None:
        cloud, ws = np.concatenate([a.points for a in near]), np.concatenate([wide(p, a.weights) for a in near])
        flat = grid.reshape(-1, 3)
        from scipy.spatial import cKDTree
        d, k = cKDTree(cloud).query(flat, 8)
        s = 1 / (d ** 2 + 0.01)
        weights = (ws[k] * (s / s.sum(1, keepdims=True))[..., None]).sum(1)
        weights = weights.reshape(rows, cols, -1)
        for _ in range(3):
            e = np.pad(weights, ((1, 1), (1, 1), (0, 0)), mode='edge')
            weights = (e[:-2, 1:-1] + e[2:, 1:-1] + e[1:-1, :-2] + e[1:-1, 2:] + weights) / 5
    if wrap:
        weights[:, -1] = weights[:, 0]
    su, sv = np.linalg.norm(np.diff(grid, axis=1), axis=2).mean(0), np.linalg.norm(np.diff(grid, axis=0), axis=2).mean(1)
    u, v = np.r_[0, np.cumsum(su)], np.r_[0, np.cumsum(sv)]
    U, V = np.meshgrid(u, v)
    faces = []
    for r in range(rows - 1):
        for c in range(cols - 1):
            q = [r * cols + c, (r + 1) * cols + c, (r + 1) * cols + c + 1, r * cols + c + 1]
            faces.append([((i - cols + 1 if wrap and i % cols == cols - 1 else i), i) for i in q])
    pts = grid.reshape(-1, 3)
    tri = np.array([[f[0][0], f[1][0], f[2][0]] for f in faces])
    mid = outward if outward is not None else np.array([0, 0, joint(p, 'spine03')[2]])
    d = pts - mid
    d[:, 1] = 0
    if (normals(pts, tri) * d)[judge * cols:].sum() < 0:  # `judge`: the row from which on its outside is out
        faces = [f[::-1] for f in faces]
    part = Part(name, pts, faces, np.stack([U, V], -1).reshape(-1, 2), weights.reshape(rows * cols, -1), bolt.look(kind))
    if wrap:
        part.normal[np.arange(rows) * cols + cols - 1] = part.normal[np.arange(rows) * cols]
    part.grain = part.uv.copy()
    part.grid = grid
    bolt.piece(part, np.arange(len(pts)), u[-1], v[-1], lambda x, y, q: paint_(x / u[-1], y / v[-1], x, y, q), fine)
    p.parts.append(part)
    if thick:
        lining(p, part, bolt, kind, thick)
    return part


def body_round(p):
    c0 = (joint(p, 'upperleg01.L') + joint(p, 'upperleg01.R')) / 2
    top = joint(p, 'spine03')
    return lambda h: np.array([0, c0[2] + (top[2] - c0[2]) * np.clip((h - c0[1]) / (top[1] - c0[1]), 0, 1)])


def skirt(p, bolt, over, waist, hem, flare, paint_, kind='wool', folds=(9, 0.12), cols=73, rows=20, lift=0.07, seed=1, gather=0.06, name='skirt', thick=0.05, fine=1.0):
    """A skirt on eight strings of bones, so that it can sit, walk and swing. Its folds are deep enough to open when a knee comes up."""
    centre = body_round(p)
    angles = np.linspace(0, 2 * np.pi, cols)
    k = np.linspace(0, 1, rows)
    heights = waist + (hem - waist) * k
    knee = joint(p, 'lowerleg01.L')[1] + p.k
    r = wear.around(over, np.maximum(heights, knee), angles, centre, rig=p.rig)
    r[:, -1] = r[:, 0]
    r = np.maximum.accumulate(wear.soften(r, 6), 0)
    ph = np.random.default_rng(seed).random(4) * 6.28
    f = np.sin(angles * folds[0] + ph[0] + 0.7 * np.sin(angles * 2 + ph[1])) * 0.6 + np.sin(angles * (folds[0] * 2 - 3) + ph[2]) * 0.25 + np.sin(angles * 5 + ph[3]) * 0.3
    f = (f - f.min()) / (f.max() - f.min())
    r = r + lift + flare * k[:, None] ** 1.1 + folds[1] * f[None] * (gather + k[:, None]) ** 0.8 * 2
    r[0] -= 0.2 * p.k  # its top turns in under the belt
    grid = np.stack([np.sin(angles)[None] * r, np.repeat(heights[:, None], cols, 1), np.cos(angles)[None] * r], 2)
    grid[..., 2] += np.array([centre(h)[1] for h in heights])[:, None]
    hip, kn = joint(p, 'upperleg01.L')[1] + 0.75 * p.k, joint(p, 'lowerleg01.L')[1] + 0.3 * p.k
    for i in range(ROUND):
        a = i / ROUND * 2 * np.pi
        for h, t in ((hip, 'a'), (kn, 'b')):
            rr = np.interp(h, heights[::-1], r[::-1, int(round(i / ROUND * (cols - 1)))]) * (0.75 if t == 'a' else 0.97)
            p.spots[f'hang{i}{t}'] = np.array([np.sin(a) * rr, h, np.cos(a) * rr + centre(h)[1]])
    p.skirt_angles = ROUND
    w = np.zeros((rows, cols, len(p.rig.names) + len(EXTRA)))
    t = (angles / (2 * np.pi) * ROUND) % ROUND
    lo = np.floor(t).astype(int) % ROUND
    m = smooth(t - np.floor(t), 0, 1)
    top = smooth(hip + 0.05 * p.k - heights, 0, 0.8 * p.k)
    low = smooth(kn + 0.5 * p.k - heights, 0, p.k)
    for c in range(cols):
        for j, s in ((lo[c], 1 - m[c]), ((lo[c] + 1) % ROUND, m[c])):
            w[:, c, bone(p, f'hang{j}a')] += s * top * (1 - low)
            w[:, c, bone(p, f'hang{j}b')] += s * top * low
    above = 1 - top
    rise = smooth(heights, hip + 0.3 * p.k, joint(p, 'spine04')[1] + 0.5 * p.k)
    w[..., bone(p, 'root')] += (above * (1 - rise * 0.6))[:, None]
    # A skirt that starts high goes with the chest up there.
    high = smooth(heights, joint(p, 'spine04')[1] + 0.3 * p.k, joint(p, 'spine02')[1])
    w[..., bone(p, 'spine04')] += (above * rise * 0.6 * (1 - high))[:, None]
    w[..., bone(p, 'spine02')] += (above * rise * 0.6 * high)[:, None]
    part = panel(p, bolt, name, kind, grid, paint_, weights=w, wrap=True, thick=thick, fine=fine)
    part.centre, part.folds = centre, f
    return part


def belt(p, bolt, over, at, kind='leather', half=0.17, lift=0.05, paint_=None, colour=0x5d3d26, tilt=0.0, cols=65, name='belt', fine=1.2):
    a = np.linspace(0, 2 * np.pi, cols)
    centre = body_round(p)
    hs = np.linspace(half, -half, 4)
    r = np.stack([np.diag(wear.around(over, at + h + tilt * np.sin(a), a, centre, rig=p.rig)) for h in hs]) if tilt else wear.around(over, at + hs, a, centre, rig=p.rig)
    r = wear.soften(r, 3)
    r = r.max(0)[None] * 0.7 + r * 0.3 + lift
    r[:, -1] = r[:, 0]
    y = at + hs[:, None] + tilt * np.sin(a)[None]
    g = np.stack([np.sin(a)[None] * r, np.broadcast_to(y, r.shape), np.cos(a)[None] * r + centre(at)[1]], 2)
    return panel(p, bolt, name, kind, g, paint_ or strap_paint(colour), near=over, wrap=True, thick=0.05, fine=fine)


def strap_paint(colour, seed=5, holes=0):
    """Oiled leather: dark at the edges, polished where it is handled, stitched along both sides."""
    c = rgb(colour)

    def put(u, v, x, y, q):
        wide_ = y.max()
        d = np.minimum(y, wide_ - y)
        n = 0.08 * noise3(q, 3, seed) + 0.07 * noise3(q, 14, seed + 1) + 0.05 * noise3(q, 40, seed + 2)
        col = np.broadcast_to(c, q.shape) * (1 + n)[..., None] * (0.68 + 0.38 * smooth(d, 0, 0.05))[..., None]
        s = stitch(d, x, 0.05, 0.05)
        z = -0.012 * np.exp(-((d - 0.05) / 0.02) ** 2) + 0.012 * s + 0.004 * noise3(q, 20, seed + 3)
        return mix(col, c * 1.9, s * 0.6), z
    return put


def around_band(p, bolt, name, kind, line, radius, paint_, weights_from, sides=17, thick=0.03, fine=1.0, squash=1.0):
    """A band, cuff or boot leg: rows of rings along a line, `radius` for each ring (or each ring and side)."""
    line = np.asarray(line, float)
    way = unit(np.gradient(line, axis=0))
    a = np.linspace(0, 2 * np.pi, sides)
    grid = np.zeros((len(line), sides, 3))
    radius = np.asarray(radius, float)
    for i, (c, d) in enumerate(zip(line, way)):
        front = unit(np.array([0, 0, 1.0]) - d * d[2])
        side = np.cross(d, front)
        rr = radius[i] if radius.ndim == 2 else np.full(sides, radius[i])
        grid[i] = c + np.outer(np.sin(a) * rr, side) - np.outer(np.cos(a) * rr * squash, front)
    return panel(p, bolt, name, kind, grid, paint_, near=weights_from, wrap=True, thick=thick, fine=fine, outward=line.mean(0) * [1, 0, 1])


def thing(p, bolt, name, kind, pts, faces, uv, to, colour, near=None, tint_by=None):
    """Something small and solid. It takes its colour itself, from a plain corner of the picture."""
    if near is not None:
        w = np.repeat(close_weights(p, pts.mean(0)[None], near), len(pts), 0)
    else:
        w = np.zeros((len(pts), len(p.rig.names) + len(EXTRA)))
        w[:, bone(p, to)] = 1
    q = Part(name, pts, faces, np.array(uv, float), w, bolt.look(kind) if bolt else {'name': kind, 'colour': wear.PLAIN}, tint=np.ones((len(pts), 3)) * rgb(colour) / 255)
    q.grain = q.uv.copy()
    if bolt:
        q.plain = True
    p.parts.append(q)
    return q


def plain(p, bolt):
    """Room for the small things: white cloth with a little unevenness."""
    parts = [q for q in p.parts if getattr(q, 'plain', False)]
    if not parts:
        return
    spot = Part('spot', np.array([[0, 0, 0], [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0.0]]), [[(0, 0), (1, 1), (2, 2), (3, 3)]], np.array([[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]]), np.ones((4, 1)), None)
    bolt.piece(spot, range(4), 0.5, 0.5, lambda x, y, q: (np.full(x.shape + (3,), 235.0) * (1 + 0.06 * noise3(q * 1, 20, 9))[..., None], 0 * x))
    return spot, parts


def finish(p, bolt):
    got = plain(p, bolt)
    bolt.cut()
    if got:
        spot, parts = got
        lo, hi = spot.uv.min(0), spot.uv.max(0)
        for q in parts:
            q.uv = lo + (hi - lo) * (0.1 + 0.8 * np.abs((q.uv * 0.5) % 2 - 1))
    settle(p)


def tail_sleeve(p, bolt, tail, kind, paint_, over, long=0.55, name='sleeve'):
    """Where the tail leaves the cloth: a short sewn sleeve with a turned edge, that the tail comes out of."""
    line, r = tail.line, tail.thick
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    at = np.linspace(0.02, long + 0.18, 7)
    c = np.stack([np.interp(at, far, line[:, i]) for i in range(3)], 1)
    rr = np.interp(at, far, r) + np.interp(at, [0, 0.3, long * 0.8, long + 0.18], [0.3, 0.15, 0.07, 0.085])
    part = around_band(p, bolt, name, kind, c, rr, paint_, [tail], sides=19, thick=0.05)
    w = np.zeros_like(part.weights)
    k = smooth(np.repeat(at, 19), 0.15, long + 0.25)
    w[:, bone(p, 'root')] = 1 - k
    w += wide(p, tail.weights)[wear_near(tail.points, part.points)] * k[:, None]
    part.weights = w / w.sum(1, keepdims=True)
    for q in p.parts:
        if hasattr(q, 'of') and q.of[0] is part:
            ids = wear_near(part.points, q.points)
            q.weights = part.weights[ids]
    return part


def only(p, part, limb):
    """The part of a garment that is on the arms, or on the legs: for what is fixed to it there."""
    which = {'arm': ('upperarm', 'lowerarm', 'wrist'), 'leg': ('upperleg', 'lowerleg', 'foot')}[limb]
    on = part.weights[:, [i for i, n in enumerate(p.rig.names) if n.startswith(which)]].sum(1) > 0.5
    some = type('Some', (), {})()
    index = np.cumsum(on) - 1
    some.points, some.weights, some.tris = part.points[on], part.weights[on], index[part.tris[on[part.tris].all(1)]]
    return some


def under(p, part, cover, gap=0.06, near=0.35):
    """Presses cloth in where other cloth lies over it, so that it never comes through."""
    from scipy.spatial import cKDTree
    d, k = cKDTree(cover.points).query(part.points)
    off = part.points - cover.points[k]
    n = cover.normal[k]
    out = (off * n).sum(1)
    arm = part.weights[:, [i for i, b in enumerate(p.rig.names) if b.startswith(('upperarm02', 'lowerarm'))]].sum(1)  # a sleeve only hangs beside it
    beside = np.linalg.norm(off - out[:, None] * n, axis=1)
    part.points = part.points - n * (np.maximum(out + gap, 0) * (1 - smooth(beside, near * 0.5, near)) * (1 - smooth(out, 0.2, 0.4)) * (1 - arm))[:, None]
    part.normal = normals(part.points, part.tris)


def tuck(p, part, low, much=0.45):
    """Draws in what a skirt covers, above `low`, so that no hip comes through it when they sit."""
    # Above the joint it stays with the hips.
    names = p.rig.names
    legs = [i for i, n in enumerate(names) if n.startswith(('upperleg', 'lowerleg'))]
    hip = joint(p, 'upperleg01.L')[1]
    w = part.weights.copy()
    stay = smooth(part.points[:, 1], hip - 0.1 * p.k, hip + 0.45 * p.k)
    w[:, names.index('root')] += w[:, legs].sum(1) * stay
    w[:, legs] *= (1 - stay)[:, None]
    part.weights = w
    q = part.points
    top = q[:, 1].max()
    part.points = q - part.normal * (smooth(q[:, 1], low, low + 0.6 * p.k) * much * p.k)[:, None]


def close_weights(p, q, parts):
    """The weights of whatever cloth is nearest to each place."""
    return np.concatenate([wide(p, a.weights) for a in parts])[wear_near(np.concatenate([a.points for a in parts]), q)]


def wear_near(cloud, q):
    from scipy.spatial import cKDTree
    return cKDTree(cloud).query(q)[1]


def boots(p, bolt, top, colour, over, folder='shoes01', socks=None, cuff=0.0, loose=0.13):
    """Soft boots: the pack's shoe for a sole and a toe, with a leg of oiled leather that wrinkles at the ankle."""
    s = mh.Fitted(f'clothes/{folder}')
    from make import islands
    isl = islands(s.faces)
    look = wear.cloth(s, {None: dict(colour=colour, folds=0.6, fine=0.5)}, 512, 'shoes')
    lo = s.at(p.body)
    keep = [f for i in isl for f in i if i not in isl[2:4]]
    part = p.fitted('shoes', s, look, [s.faces[f] for f in keep])
    part.grain = part.uv * 6
    for side in 'LR':
        ankle, knee = joint(p, f'foot.{side}'), joint(p, f'lowerleg01.{side}')
        d = unit(knee - ankle)
        a = np.linspace(0, 2 * np.pi, 21)
        hs = np.linspace(-0.28 * p.k, top, 11)
        mine = [type('T', (), {'points': q.points, 'tris': q.tris})() for q in over]
        line = ankle + np.outer(hs, d)
        front = unit(np.array([0, 0, 1.0]) - d * d[2])
        sd = np.cross(-d, front)
        rr = []
        for c in line:
            dirs = np.outer(np.sin(a), sd) - np.outer(np.cos(a), front)
            hit = wear.rays(c, dirs, mine)
            rr.append(np.where(hit > 1.2 * p.k, 0.5 * p.k, hit))
        rr = np.array(rr)
        rr = np.where(rr <= 0.05, 0.42 * p.k, rr)
        rr[:, -1] = rr[:, 0]
        for _ in range(3):
            rr = (np.roll(rr[:, :-1], 1, 1) + rr[:, :-1] + np.roll(rr[:, :-1], -1, 1)) / 3
            rr = np.c_[rr, rr[:, 0]]
        rr = rr + loose + 0.03 * smooth(hs, top - 0.4, top)[:, None]
        rr[0] = np.minimum(rr[0], rr[1])
        wr = 0.035 * np.sin(hs * 9)[:, None] * np.exp(-((hs - 0.5) / 0.55) ** 2)[:, None] * (1 + 0.5 * np.sin(a * 2 + 1))[None]
        around_band(p, bolt, 'boot', 'leather', line[::-1], (rr + wr)[::-1], boot_paint(colour), over, sides=21, thick=0.05)
    return part


def boot_paint(colour, seed=11):
    c = rgb(colour)

    def put(u, v, x, y, q):
        n = 0.09 * noise3(q, 2, seed) + 0.08 * noise3(q, 9, seed + 1) + 0.06 * noise3(q, 30, seed + 2)
        col = np.broadcast_to(c, q.shape) * (1 + n)[..., None]
        fold = ridges(u * 6.28, y, seed, 2.2) * smooth(v, 0.35, 0.8)
        col = col * (0.85 + 0.3 * fold * smooth(v, 0.3, 0.7))[..., None]
        back = np.abs(u - 0.5)  # a seam down the front, laced
        s = stitch(np.minimum(y, 9), x, 0.05, 0.07)
        side = np.minimum(np.abs(u - 0.25), np.abs(u - 0.75)) * x.max()
        z = 0.035 * fold + seam(side) + 0.01 * s
        return mix(col, c * 1.7, np.clip(s + stitch(side, y), 0, 1) * 0.5) * (1 - 0.25 * np.exp(-(side / 0.02) ** 2))[..., None], z
    return put
