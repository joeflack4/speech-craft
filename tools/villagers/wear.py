"""What the villagers have on: looks (textures) for skin, hair and cloth, and the parts that the pack doesn't have."""
import os

import numpy as np

import mh
import paint
from make import Part, islands, normals, triangles
from paint import rgb


# ---- looks

def skin_look(p, skins, tint=(1, 1, 1), paintings=(), rough=0.025, room=(1024, 1344)):
    """One picture with only the skin that shows: each piece is cut out of the pack's picture of a whole person."""
    full = sum(paint.load(f'{mh.ASSETS}/skins/{s}', None, 'RGB') * share for s, share in skins.items())
    size = full.shape[0]
    wide, tall = room
    pieces = []
    for isl in islands(p.faces):
        ids = np.unique([t for i in isl for _, t in p.faces[i]])
        lo, hi = p.uv[ids].min(0), p.uv[ids].max(0)
        pieces.append([ids, isl, lo, (hi - lo) * size])
    scale = [0.95 if i == 0 else min(0.7, 284 / q[3][0]) for i, q in enumerate(pieces)]
    atlas = np.zeros((tall, wide, 3))
    good = np.zeros((tall, wide), bool)
    uv = p.uv.copy()
    x, y, row, edge = 8, 8, 0, 8
    column = 0
    for k, (ids, isl, lo, ext) in enumerate(pieces):
        w, h = (ext * scale[k]).astype(int) + 2
        if k == 0:
            px, py = 8, 8
            column = px + w + 12
            x, y = column, 8
        else:
            if x + w > wide - 7:
                x, y, row = column, y + row + 12, 0
            px, py = x, y
            x += w + 12
            row = max(row, h)
        assert px + w <= wide and py + h <= tall, ('skin does not fit', k, px + w, py + h)
        m = 6
        ys, xs = np.mgrid[py - m:py + h + m, px - m:px + w + m]
        # Between the dots, or a grid would show.
        sx = (lo[0] * size + (xs + 0.5 - px) / scale[k] - 0.5).clip(0, size - 1.001)
        sy = (lo[1] * size + (ys + 0.5 - py) / scale[k] - 0.5).clip(0, size - 1.001)
        ix, iy = sx.astype(int), sy.astype(int)
        fx, fy = (sx - ix)[..., None], (sy - iy)[..., None]
        cut = (full[iy, ix] * (1 - fx) + full[iy, ix + 1] * fx) * (1 - fy) + (full[iy + 1, ix] * (1 - fx) + full[iy + 1, ix + 1] * fx) * fy
        uv[ids] = (np.array([px, py]) + (p.uv[ids] - lo) * size * scale[k]) / [wide, tall]
        here = paint.mask((wide, tall), [[uv[t] for _, t in p.faces[i]] for i in isl], 4)
        view = (slice(py - m, py + h + m), slice(px - m, px + w + m))
        sel = here[view]
        atlas[view][sel] = cut[sel]
        good |= here
    p.uv = uv
    atlas = atlas * np.array(tint)
    atlas = paint.spread(atlas, good)
    light = paint.grey(atlas)
    for f in paintings:
        atlas = f(p, atlas)
    fine = light - paint.blur(light, 5)
    # Level at the edges of the pieces, where two of them meet on the skin.
    edge_ = np.clip(paint.blur(good.astype(float), 5) * 2.2 - 1.15, 0, 1)
    fine = fine * edge_
    atlas = paint.spread(atlas, good)
    # Pores and lines stand out of the picture itself.
    p.look = {'name': 'skin', 'colour': paint.image(atlas), 'normal': paint.image(paint.normal_from(paint.blur(fine, 1.0), rough))}


def strands(thing, dark, lit, power=1.0, size=1024, name='hair'):
    """Hair from the pack in another colour: its own light and dark strands, mapped from `dark` to `lit`."""
    a = paint.load(thing.texture(), size)
    lum, alpha = paint.grey(a), a[..., 3]
    inside = alpha > 128
    lo, hi = np.percentile(lum[inside], [3, 97])
    t = np.clip((lum - lo) / max(hi - lo, 1), 0, 1)[..., None] ** power
    c = rgb(dark) * (1 - t) + rgb(lit) * t
    c = paint.spread(c, inside, 6)
    return {'name': name, 'colour': paint.image(np.dstack([c, alpha])), 'alpha': alpha / 255}


def cloth(thing, colours, size=1024, name='clothes'):
    """A garment in new colours. `colours`: for each group of pieces (numbers as `islands` has them, or None for the
    rest) the colour, how much of the old picture's wear and folds to keep, and a weave."""
    a = paint.load(thing.texture(), size)
    lum = paint.grey(a)
    isl = islands(thing.faces)
    uv = thing.uv * [1, -1] + [0, 1]
    out, good = np.zeros((size, size, 3)), np.zeros((size, size), bool)
    named = {i for k in colours if k is not None for i in k}
    shadow = thing.texture('aomapTexture')
    ao = paint.grey(paint.load(shadow, size)) / 255 if shadow else np.ones((size, size))
    bump = thing.texture('normalmapTexture')
    n = paint.load(bump, size, 'RGB').copy() if bump else np.full((size, size, 3), [127.5, 127.5, 255.0])
    for k, c in colours.items():
        which = k if k is not None else [i for i in range(len(isl)) if i not in named]
        m = paint.mask((size, size), [[uv[t] for _, t in thing.faces[f]] for i in which for f in isl[i]], 5)
        mean = lum[m].mean()
        wide = paint.blur(np.where(m, lum, mean), 14)
        keep = c.get('folds', 0.5)
        shade = 1 + c.get('fine', keep) * (lum - wide) / mean + keep * (wide - mean) / mean
        base = np.ones((size, size, 3)) * rgb(c['colour'])
        if 'stripes' in c:
            base = stripes(thing, [isl[i] for i in which], uv, size, rgb(c['colour']), *c['stripes'])
        if 'weave' in c:
            h, s = paint.weave(c['weave'], 256)
            times = size // 256 * c.get('tight', 1)
            step = (np.arange(size) * c.get('tight', 1)) % 256
            h, s = h[step][:, step], s[step][:, step]
            shade = shade * s
            b = paint.normal_from(h, c.get('bump', 1.2)) - [127.5, 127.5, 255]
            n[m] = (n + b * [1, 1, 0])[m]
        shade = np.clip(shade, 0.25, 1.9) * (0.45 + 0.55 * ao)
        out[m] = (base * shade[..., None])[m]
        good |= m
    n = (n - 127.5) / 127.5
    n[..., 2] = np.maximum(n[..., 2], 0.2)
    n = n / np.linalg.norm(n, axis=2, keepdims=True) * 127.5 + 127.5
    n = np.where(good[..., None], n, [127.5, 127.5, 255])
    return {'name': name, 'colour': paint.image(paint.spread(out, good)), 'normal': paint.image(n)}


def stripes(thing, pieces, uv, size, one, body, other, wide, side=0.07):
    """Level stripes, `wide` decimetres each, that go round the body and round the sleeves."""
    out = np.ones((size, size, 3)) * one
    ys, xs = np.mgrid[0:size, 0:size] / size
    at = thing.at(body)
    for faces in pieces:
        v, t = np.array([c for f in faces for c in thing.faces[f]]).T
        q = at[v]
        middle = np.abs(q[:, 0].mean())
        if middle > 1.6:  # a sleeve: along the arm
            way = q[np.abs(q[:, 0]).argmax()] - q[np.abs(q[:, 0]).argmin()]
            along = q @ (way / np.linalg.norm(way))
            along = along - along.max()
        else:
            along = q[:, 1]
        a = np.c_[uv[t], uv[t] ** 2, uv[t][:, :1] * uv[t][:, 1:], np.ones(len(t))]
        k = np.linalg.lstsq(a, along, rcond=None)[0]
        far = k[0] * xs + k[1] * ys + k[2] * xs ** 2 + k[3] * ys ** 2 + k[4] * xs * ys + k[5]
        on = np.clip(np.sin(far / wide * np.pi) / side + 0.5, 0, 1)[..., None]
        m = paint.mask((size, size), [[uv[j] for _, j in thing.faces[f]] for f in faces], 5)
        out[m] = (out * (1 - on) + rgb(other) * on)[m]
    return out


_weaves = {}


def made(kind):
    """The look of a part made here: a grey weave that repeats. Each part brings its own colour."""
    if kind not in _weaves:
        h, s = paint.weave(kind)
        _weaves[kind] = {'name': kind, 'colour': paint.image(np.repeat((s * 205)[..., None], 3, 2)), 'normal': paint.image(paint.normal_from(h, {'linen': 0.8, 'wool': 1.0, 'knit': 1.6, 'leather': 1.2}[kind]))}
    return _weaves[kind]


# ---- shapes

def around(parts, heights, angles, centre, without=('arm', 'fore', 'hand', 'clav'), rig=None, keep=None):
    """How far out the clothes come, all round a person: one row for each height, one number for each angle. 0 is the
    front and a quarter turn is their left."""
    out = np.zeros((len(heights), len(angles)))
    dirs = np.stack([np.sin(angles), np.cos(angles)], 1)
    tris = []
    for p in parts:
        arm = np.zeros(len(p.points))
        for i, b in enumerate(rig.names):
            if b.startswith(('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')):
                arm += p.weights[:, i]
        t = p.tris[(arm[p.tris] < 0.5).all(1)]
        tris.append(p.points[t])
    tris = np.concatenate(tris)
    for r, h in enumerate(heights):
        y = tris[..., 1] - h
        t = tris[(y.min(1) < 0) & (y.max(1) > 0)]
        if not len(t):
            continue
        segs = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            ya, yb = t[:, a, 1] - h, t[:, b, 1] - h
            cross = ya * yb < 0
            k = np.where(cross, ya / np.where(cross, ya - yb, 1), np.nan)
            segs.append(t[:, a] + (t[:, b] - t[:, a]) * k[:, None])
        s = np.stack(segs, 1)
        good = ~np.isnan(s[..., 0])
        two = good.sum(1) == 2
        s, good = s[two], good[two]
        ends = s[good].reshape(-1, 2, 3)[..., [0, 2]] - np.array(centre(h))
        p0, d = ends[:, 0], ends[:, 1] - ends[:, 0]
        for c, e in enumerate(dirs):
            den = e[0] * d[:, 1] - e[1] * d[:, 0]
            den = np.where(np.abs(den) < 1e-9, 1e-9, den)
            far = (p0[:, 0] * d[:, 1] - p0[:, 1] * d[:, 0]) / den
            on = (p0[:, 0] * e[1] - p0[:, 1] * e[0]) / den
            hit = far[(on >= 0) & (on <= 1) & (far > 0)]
            if len(hit):
                out[r, c] = hit.max()
    return out


def soften(r, rounds=3, wrap=True):
    """Cloth hangs over hollows: a little smoothing that never goes inside."""
    for _ in range(rounds):
        if wrap:
            s = (np.roll(r, 1, 1) + r + np.roll(r, -1, 1)) / 3
        else:
            e = np.pad(r, ((0, 0), (1, 1)), mode='edge')
            s = (e[:, :-2] + r + e[:, 2:]) / 3
        e = np.pad(s, ((1, 1), (0, 0)), mode='edge')
        s = (e[:-2] + s + e[2:]) / 3
        r = np.maximum(r, s)
    return r


def sheet(person, name, grid, look, colour, tile, weights=None, near=None, wrap=False, hem=0.05, shape=None):
    """A piece of cloth from a grid of points (rows, columns, 3), with turned-in edges so that it has some thickness."""
    rows, cols = grid.shape[:2]
    w3 = weights
    if w3 is None:
        cloud = np.concatenate([p.points for p in near])
        ws = np.concatenate([p.weights for p in near])
        flat = grid.reshape(-1, 3)
        w3 = np.zeros((len(flat), ws.shape[1]))
        for i in range(0, len(flat), 400):
            d = ((flat[i:i + 400, None] - cloud[None]) ** 2).sum(2)
            k = np.argsort(d, 1)[:, :6]
            s = 1 / (np.take_along_axis(d, k, 1) + 0.01)
            s /= s.sum(1, keepdims=True)
            w3[i:i + 400] = (ws[k] * s[..., None]).sum(1)
        w3 = w3.reshape(rows, cols, -1)
        for _ in range(2):
            e = np.pad(w3, ((1, 1), (1, 1), (0, 0)), mode='edge')
            w3 = (e[:-2, 1:-1] + e[2:, 1:-1] + e[1:-1, :-2] + e[1:-1, 2:] + w3) / 5
    step_u = np.linalg.norm(np.diff(grid, axis=1), axis=2)
    step_v = np.linalg.norm(np.diff(grid, axis=0), axis=2)
    u = np.concatenate([np.zeros((rows, 1)), np.cumsum(np.repeat(step_u.mean(0)[None], rows, 0), 1)], 1) / tile
    v = np.concatenate([np.zeros((1, cols)), np.cumsum(np.repeat(step_v.mean(1)[:, None], cols, 1), 0)], 0) / tile
    if wrap:  # the weave has to meet itself
        u *= max(1, round(u[0, -1])) / u[0, -1]
    points, uv, weight = [grid.reshape(-1, 3)], [np.stack([u, v], 2).reshape(-1, 2)], [w3.reshape(rows * cols, -1)]
    faces = []
    at = lambda r, c: r * cols + c
    last = cols - 1
    for r in range(rows - 1):
        for c in range(cols - 1):
            q = [at(r, c), at(r + 1, c), at(r + 1, c + 1), at(r, c + 1)]
            if wrap and c + 1 == last:
                q[2], q[3] = at(r + 1, 0), at(r, 0)
                faces.append([(q[0], at(r, c)), (q[1], at(r + 1, c)), (q[2], at(r + 1, last)), (q[3], at(r, last))])
            else:
                faces.append([(i, i) for i in q])
    tris = np.array([[c[0] for c in t] for t in triangles(faces)])
    n = normals(points[0], tris)
    axis = joint(person, 'spine02')
    if ((points[0] - [0, points[0][:, 1].mean() - 0.5, axis[2]]) * n).sum() < 0:  # the outside is out
        faces = [f[::-1] for f in faces]
        n = -n
    if hem:
        edges = [[(0, c) for c in range(cols)], [(rows - 1, c) for c in range(cols)][::-1]]
        if not wrap:
            edges += [[(r, 0) for r in range(rows)][::-1], [(r, last) for r in range(rows)]]
        for e in edges:
            ids = np.array([at(r, c) for r, c in e])
            # Its own copies of the edge, so that the fold is crisp, and the back a little further in.
            k = sum(len(p) for p in points)
            inner = points[0][ids] - n[ids] * hem
            points += [points[0][ids], inner]
            uv += [uv[0][ids], uv[0][ids] + 0.02]
            weight += [weight[0][ids], weight[0][ids]]
            m = len(ids)
            faces += [[(k + i, k + i), (k + i + 1, k + i + 1), (k + m + i + 1, k + m + i + 1), (k + m + i, k + m + i)] for i in range(m - 1)]
    pts = np.concatenate(points)
    p = Part(name, pts, faces, np.concatenate(uv), np.concatenate(weight), look, tint=np.ones((len(pts), 3)) * (np.asarray(colour(pts) if callable(colour) else rgb(colour) / 255) * 1.0))
    person.parts.append(p)
    return p


def blend(person, named):
    """Weights for a grid from {bone: array}."""
    some = next(iter(named.values()))
    w = np.zeros(some.shape + (len(person.rig.names),))
    for b, a in named.items():
        w[..., person.rig.index[b]] += a
    return w / w.sum(-1, keepdims=True)


def joint(person, bone):
    """Where a joint is as they stand."""
    i = person.rig.index[bone]
    return (person.pose[i] @ np.append(person.rig.head(person.body, bone), 1))[:3]


def skirt(person, colour, over, waist, hem, flare, folds=(11, 0.1), kind='wool', name='skirt', seed=1, cols=97, rows=22, stripes=None, lift=0.06, tile=2.6):
    """A skirt or the lower half of a dress, from `waist` to `hem` (heights), full enough to walk in."""
    c0 = (joint(person, 'upperleg01.L') + joint(person, 'upperleg01.R')) / 2
    top = joint(person, 'spine03')
    centre = lambda h: np.array([0, c0[2] + (top[2] - c0[2]) * np.clip((h - c0[1]) / (top[1] - c0[1]), 0, 1)])
    angles = np.linspace(0, 2 * np.pi, cols)
    k = np.linspace(0, 1, rows)
    heights = waist + (hem - waist) * k
    knee = joint(person, 'lowerleg01.L')[1] + 1
    r = around(over, np.maximum(heights, knee), angles, centre, rig=person.rig)
    r[:, -1] = r[:, 0]
    r = soften(r, 5)
    # Below the widest place it hangs, and doesn't come back in.
    hang = np.maximum.accumulate(r, 0)
    r = r + (hang - r) * 1.0
    wave = np.random.default_rng(seed)
    ph = wave.random(4) * 6.28
    f = np.sin(angles * folds[0] + ph[0] + 0.8 * np.sin(angles * 2 + ph[1])) * 0.6 + np.sin(angles * (folds[0] * 2 - 3) + ph[2]) * 0.3 + np.sin(angles * 5 + ph[3]) * 0.3
    f = f - f.min()
    grow = k[:, None]
    r = r + lift + flare * grow ** 1.15 + folds[1] * f[None] * grow ** 0.7
    grid = np.stack([np.sin(angles)[None] * r, np.repeat(heights[:, None], cols, 1), np.cos(angles)[None] * r], 2)
    for i, h in enumerate(heights):
        grid[i, :, 0] += centre(h)[0]
        grid[i, :, 2] += centre(h)[1]
    hip = c0[1]
    down = np.clip((hip + 0.6 - heights) / (hip + 0.6 - joint(person, 'foot.L')[1]), 0, 1)[:, None]
    side = np.clip(0.5 + np.sin(angles) * 0.75, 0, 1)[None]
    legs = np.clip(down * 2.2, 0, 0.82)
    low = np.clip((down - 0.5) * 1.1, 0, 0.5)
    w = blend(person, {'root': (1 - legs) * np.ones_like(side), 'upperleg01.L': legs * (1 - low) * side, 'upperleg01.R': legs * (1 - low) * (1 - side), 'lowerleg01.L': legs * low * side, 'lowerleg01.R': legs * low * (1 - side)})
    p = sheet(person, name, grid, made(kind), colour, tile, weights=w, wrap=True, hem=0.05)
    p.centre = centre
    return p


def apron(person, colour, over, top, hem, kind='linen', bib=0.9, wide=1.15, name='apron', lift=0.05, waist=None, tile=2.0, strap=True, cols=33, rows=32):
    """An apron: a bib, a skirt that wraps round the front, a band at the waist and a strap round the neck."""
    c0 = (joint(person, 'upperleg01.L') + joint(person, 'upperleg01.R')) / 2
    t0 = joint(person, 'spine03')
    centre = lambda h: np.array([0, c0[2] + (t0[2] - c0[2]) * np.clip((h - c0[1]) / (t0[1] - c0[1]), 0, 1)])
    waist = waist if waist is not None else joint(person, 'spine04')[1]
    heights = np.linspace(top, hem, rows)
    angles = np.linspace(-np.pi, np.pi, 145)
    r = around(over, heights, angles, centre, rig=person.rig)
    r = soften(r, 4)
    hang = np.maximum.accumulate(np.where(heights[:, None] < waist, r, 0), 0)
    r = np.maximum(r, hang)
    # The bib is pulled straight from its top to the waist.
    up = np.nonzero(heights >= waist - 0.1)[0]
    for j in range(len(angles)):
        q = r[up, j].copy()
        for a_ in range(len(up)):
            for b_ in range(a_ + 2, len(up)):
                t = np.arange(1, b_ - a_) / (b_ - a_)
                q[a_ + 1:b_] = np.maximum(q[a_ + 1:b_], r[up[a_], j] * (1 - t) + r[up[b_], j] * t)
        for _ in range(4):
            q[1:-1] = (q[:-2] + q[1:-1] * 2 + q[2:]) / 4
        r[up, j] = np.maximum(q, r[up, j] - 0.02)
    grid = np.zeros((rows, cols, 3))
    for i, h in enumerate(heights):
        # Half its width in decimetres, measured round the body.
        k = np.clip((h - waist) / (top - waist), 0, 1)
        front = r[i, 72]
        half = wide * (1.0 if h < waist else 1 - (1 - bib / (wide * 1.9)) * min(1, k * 3)) if h < waist else None
        angle = min(wide, 1.5) if h < waist else None
        if angle is None:
            s = min(1.0, k * 3.2)
            s = s * s * (3 - 2 * s)
            angle = min(wide, 1.5) * (1 - s) + s * np.arcsin(min(0.98, bib * (1 - 0.18 * k) / max(front * 1.05, 0.5)))
        a = np.linspace(-angle, angle, cols)
        q = np.interp(a, angles, r[i]) + lift
        grid[i] = np.stack([np.sin(a) * q, np.full(cols, h), np.cos(a) * q + centre(h)[1]], 1)
    p = sheet(person, name, grid, made(kind), colour, tile, near=over, hem=0.05)
    # The band, all the way round, and its bow behind.
    hs = np.linspace(waist + 0.16, waist - 0.16, 4)
    a = np.linspace(0, 2 * np.pi, 97)
    q = soften(around(over + [p], hs, a, centre, rig=person.rig), 3)
    q = q.max(0)[None] * 0.5 + q * 0.5 + 0.035
    q[:, -1] = q[:, 0]
    band = np.stack([np.sin(a)[None] * q, np.repeat(hs[:, None], 97, 1), np.cos(a)[None] * q + np.array([centre(h)[1] for h in hs])[:, None]], 2)
    sheet(person, name + '-band', band, made(kind), colour, tile, near=over, wrap=True, hem=0.03)
    if strap:
        straps(person, grid[0, 2], grid[0, -3], waist, over, p, kind, colour, tile, name)
    return p


def straps(person, left, right, waist, over, bib, kind, colour, tile=2.0, name='apron', half=0.17, cross=0.45):
    """Up from the corners of a bib, over the shoulders, and down the back to the waist."""
    neck = joint(person, 'neck01')
    for side, e in ((1, right), (-1, left)):
        e = e - [0, 0.14, 0]
        # Up from the corner of the bib, over the shoulder, and across the back to the band.
        far = max(0.72, abs(e[0]) + 0.05)
        front = [(e[0] + (side * far - e[0]) * t, e[1] + (neck[1] - 0.35 - e[1]) * t) for t in np.linspace(0, 1, 9)]
        behind = [(side * (far - (far + cross) * t), neck[1] - 0.35 + (waist + 0.1 - neck[1] + 0.35) * t) for t in np.linspace(0, 1, 16)]
        f = surface(over + [bib], np.array(front), 2, 1)
        k = surface(over, np.array(behind), 2, -1)
        over_it = np.stack([np.full(7, side * far), np.linspace(f[-1, 2], k[0, 2], 9)[1:-1]], 1)
        o = surface(over, over_it, 1, 1)
        line = np.concatenate([f, o, k])
        for _ in range(3):
            line[1:-1] = (line[:-2] + line[1:-1] * 2 + line[2:]) / 4
        way = np.gradient(line, axis=0)
        out = line - [0, neck[1] - 1.6, neck[2]]
        out[:, 0] *= 0.25
        out -= way * ((out * way).sum(1) / (way * way).sum(1))[:, None]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        across = np.cross(way, out)
        across /= np.linalg.norm(across, axis=1, keepdims=True)
        g = np.stack([line - across * half, line + out * 0.03, line + across * half], 1) + out[:, None] * 0.075
        sheet(person, f'{name}-strap', g, made(kind), colour, tile, near=over, hem=0.04)


def surface(parts, at, axis, side):
    """The outermost cloth at each place of `at` (the two other axes), looking along an axis from one side."""
    others = [i for i in range(3) if i != axis]
    turned = []
    for p in parts:
        q = p.points[:, [others[0], axis, others[1]]] * [1, side, 1]
        turned.append(type('T', (), {'points': q, 'tris': p.tris}))
    y = surface_from_above(turned, at[:, 0], at[:, 1]) * side
    out = np.zeros((len(at), 3))
    out[:, others[0]], out[:, axis], out[:, others[1]] = at[:, 0], y, at[:, 1]
    return out


def surface_from_above(parts, xs, zs):
    """The highest cloth at each place, seen from above."""
    t = np.concatenate([p.points[p.tris] for p in parts])
    out = np.full(len(xs), -99.0)
    for i, (x, z) in enumerate(zip(xs, zs)):
        a, b, c = t[:, 0], t[:, 1], t[:, 2]
        d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2])
        d = np.where(np.abs(d) < 1e-9, 1e-9, d)
        u = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / d
        v = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / d
        on = (u >= 0) & (v >= 0) & (u + v <= 1)
        if on.any():
            out[i] = (u * a[:, 1] + v * b[:, 1] + (1 - u - v) * c[:, 1])[on].max()
    bad = out < -90
    if bad.any() and not bad.all():
        out[bad] = np.interp(np.nonzero(bad)[0], np.nonzero(~bad)[0], out[~bad])
    return out


def strand_cards(dark, lit, size=512, seed=3, wave=0.02, tip=0.45):
    """Four locks of straight or wavy hair, root at the top, thinning out to their tips."""
    from PIL import Image, ImageDraw
    big = size * 2
    im = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = np.random.default_rng(seed)
    half = big // 2
    t = np.linspace(0, 1, 24)
    for q in range(4):
        ox, oy = (q % 2) * half, (q // 2) * half
        for i in range(190):
            x0 = 0.5 + r.normal(0, 0.19)
            x0 = np.clip(x0, 0.1, 0.9)
            x1 = np.clip(0.5 + (x0 - 0.5) * (0.5 + 0.5 * r.random()) + r.normal(0, 0.05), 0.06, 0.94)
            end = (1 - tip * r.random() ** 1.5) * 0.97
            x = x0 + (x1 - x0) * t ** 1.3 + wave * np.sin(t * 9 + r.random() * 6) * (0.3 + t)
            first = 0.16 * r.random() ** 1.5  # roots aren't in one row
            pts = [(ox + np.clip(a, 0.03, 0.97) * half, oy + (0.015 + first + b * (end - first)) * half) for a, b in zip(x, t)]
            k = np.clip(0.15 + 0.85 * r.random() ** 1.2 * (0.4 + 0.6 * i / 230), 0, 1)
            c = rgb(dark) * (1 - k) + rgb(lit) * k
            d.line(pts, fill=(*[int(v) for v in c], 255), width=int(2 + 2.5 * r.random()), joint='curve')
    a = np.asarray(im.resize((size, size), Image.LANCZOS)).astype(float)
    return np.dstack([paint.spread(a[..., :3], a[..., 3] > 128, 5), a[..., 3]])


def strand_cloth(dark, lit, size=512, seed=9):
    """Combed hair that fills its picture and repeats, strands running down."""
    r = np.random.default_rng(seed)
    line = paint.blur(np.tile(r.standard_normal((size, size)), (1, 1)), 0.8)
    f = np.fft.fftfreq(size) * size
    k = np.exp(-(f[:, None] ** 2) / (2 * 2.5 ** 2)) * np.exp(-(f[None, :] ** 2) / (2 * 90 ** 2))
    n = np.fft.ifft2(np.fft.fft2(line) * k).real
    t = np.clip(0.5 + n / n.std() * 0.24, 0, 1)[..., None]
    return rgb(dark) * (1 - t) + rgb(lit) * t


def curl_cards(dark, lit, size=512, seed=3):
    """Four tufts of curls, each a tangle of rings of hair with see-through gaps."""
    from PIL import Image, ImageDraw
    big = size * 2
    im = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = np.random.default_rng(seed)
    half = big // 2
    for q in range(4):
        ox, oy = (q % 2) * half, (q // 2) * half
        for layer in range(330):
            k = layer / 330
            a, far = r.random() * 6.28, half * 0.36 * r.random() ** 0.6
            cx, cy = ox + half / 2 + np.cos(a) * far, oy + half / 2 + np.sin(a) * far
            size_ = half * (0.035 + 0.05 * r.random())
            t = np.linspace(0, 6.28 * (0.8 + r.random() * 1.2), 26)
            ph, sq, tl = r.random() * 6.28, 0.45 + 0.55 * r.random(), r.random() * 3.14
            x, y = np.cos(t + ph) * size_ * (1 + t * 0.06), np.sin(t + ph) * size_ * sq * (1 + t * 0.06)
            pts = [(cx + a_ * np.cos(tl) - b_ * np.sin(tl), cy + a_ * np.sin(tl) + b_ * np.cos(tl)) for a_, b_ in zip(x, y)]
            shade = np.clip(r.random() ** 1.7 * (0.25 + 0.75 * k), 0, 1)
            c = rgb(dark) * (1 - shade) + rgb(lit) * shade
            d.line(pts, fill=(*[int(v) for v in c], 255), width=int(3 + 3 * r.random()), joint='curve')
    a = np.asarray(im.resize((size, size), Image.LANCZOS)).astype(float)
    return np.dstack([paint.spread(a[..., :3], a[..., 3] > 128, 5), a[..., 3]])


def curls(person, dark, lit, count, big=0.42, seed=5, out=(-0.05, 0.28), band=None):
    """A head of curls: many small tufts that stand out of the pack's cap of hair."""
    hair = next(q for q in person.parts if q.name == 'hair')
    keep = [f for isl in islands(hair.faces)[:2] for f in isl]
    hair.faces = [hair.faces[f] for f in keep]
    person.parts[person.parts.index(hair)] = hair = Part('hair', hair.points, hair.faces, hair.uv, hair.weights, hair.look)
    tri = hair.points[hair.tris]
    area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    middle = hair.points.mean(0)
    r = np.random.default_rng(seed)
    pick = r.choice(len(tri), count, p=area / area.sum())
    b = r.dirichlet([1, 1, 1], count)
    at = (tri[pick] * b[..., None]).sum(1)
    n = at - middle
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    at = at + n * (out[0] + (out[1] - out[0]) * r.random(count))[:, None]
    points, uv, faces, ns = [], [], [], []
    for i in range(count):
        if band is not None and ((band.points - at[i]) ** 2).sum(1).min() < 0.27 ** 2:
            at[i] -= n[i] * 0.16  # pressed down by the band
        # Lying on the head, tipped any way a little.
        z = n[i] + r.normal(0, 0.45, 3)
        z /= np.linalg.norm(z)
        x = np.cross(z, r.normal(0, 1, 3))
        x /= np.linalg.norm(x)
        y = np.cross(z, x)
        s = big * (0.75 + 0.5 * r.random())
        q = r.integers(4)
        o = np.array([q % 2, q // 2]) * 0.5
        k = len(points)
        tipped = r.normal(0, 0.13, 3)
        for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            points.append(at[i] + (x * a + y * c) * s / 2 - z * 0.05)
            uv.append(o + [0.25 + a * 0.245, 0.25 + c * 0.245])
            ns.append(n[i] + tipped + (x * a + y * c) * 0.3)
        faces.append([(k + j, k + j) for j in range(4)])
    ns = np.array(ns)
    w = np.zeros((len(points), len(person.rig.names)))
    w[:, person.rig.index['head']] = 1
    look = {'name': 'curls', 'colour': paint.image(curl_cards(dark, lit))}
    p = Part('hair', np.array(points), faces, np.array(uv), w, look, normal=ns / np.linalg.norm(ns, axis=1, keepdims=True))
    person.parts.append(p)


def rays(origin, dirs, parts):
    """How far out the outermost surface is, from a point, each way."""
    t = np.concatenate([p.points[p.tris] for p in parts])
    a, e1, e2 = t[:, 0], t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
    s = origin - a
    q = np.cross(s, e1)
    far = (e2 * q).sum(1)
    out = np.zeros(len(dirs))
    for i, d in enumerate(dirs):
        h = np.cross(d, e2)
        k = (e1 * h).sum(1)
        k = np.where(np.abs(k) < 1e-9, 1e-9, k)
        u, v, w = (s * h).sum(1) / k, (q @ d) / k, far / k
        on = (u >= 0) & (v >= 0) & (u + v <= 1) & (w > 0)
        if on.any():
            out[i] = w[on].max()
    return out


def rigid(person, name, points, faces, uv, look, bone, colour=0xffffff, normal=None, morphs=None):
    """Something stiff that hangs on one bone."""
    w = np.zeros((len(points), len(person.rig.names)))
    w[:, person.rig.index[bone]] = 1
    p = Part(name, points, faces, uv, w, look, morphs, tint=np.ones((len(points), 3)) * rgb(colour) / 255, normal=normal)
    person.parts.append(p)
    return p


def tube(line, thick, sides=8, ends=True, tile=1.0):
    """A rod along a line of points: its points, faces and texture points. `thick` may change along the way."""
    line = np.asarray(line, float)
    thick = np.broadcast_to(thick, len(line))
    way = np.gradient(line, axis=0)
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
    up = np.array([0.0, 0, 1]) if abs(way[0][2]) < 0.9 else np.array([1.0, 0, 0])
    pts, uv, far = [], [], np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    for i in range(len(line)):
        x = np.cross(way[i], up)
        x /= np.linalg.norm(x)
        up = np.cross(x, way[i])
        for s in range(sides + 1):
            a = -s / sides * 2 * np.pi
            pts.append(line[i] + (x * np.cos(a) + up * np.sin(a)) * thick[i])
            uv.append([s / sides, far[i] / tile])
    n = sides + 1
    faces = []
    for i in range(len(line) - 1):
        for s in range(sides):
            t = [i * n + s, (i + 1) * n + s, (i + 1) * n + s + 1, i * n + s + 1]
            # The seam has two texture points for one point of the shape.
            faces.append([(k - sides if k % n == sides else k, k) for k in t])
    pts = np.array(pts)
    tris = np.array([[c[0] for c in t] for t in triangles(faces)])
    if (normals(pts, tris) * (pts - np.repeat(line, n, 0))).sum() < 0:  # the outside is out
        faces = [f[::-1] for f in faces]
    return pts, faces, np.array(uv)


def join(pieces):
    pts, faces, uv, k, u = [], [], [], 0, 0
    for p, f, t in pieces:
        faces += [[(a + k, b + u) for a, b in c] for c in f]
        pts.append(p), uv.append(t)
        k, u = k + len(p), u + len(t)
    return np.concatenate(pts), faces, np.concatenate(uv)


def ball(at, size, seg=10, tile=(1, 1)):
    """A ball, or an egg if `size` has three numbers."""
    size = np.broadcast_to(size, 3)
    pts, uv, faces = [], [], []
    for i in range(seg + 1):
        for j in range(seg * 2 + 1):
            a, b = np.pi * i / seg, np.pi * j / seg
            pts.append(np.array([np.sin(a) * np.sin(b), np.cos(a), np.sin(a) * np.cos(b)]) * size + at)
            uv.append([j / seg / 2 * tile[0], i / seg * tile[1]])
    n = seg * 2 + 1
    for i in range(seg):
        for j in range(seg * 2):
            t = [i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1]
            faces.append([(k - 2 * seg if k % n == 2 * seg else k, k) for k in t])
    return np.array(pts), faces, np.array(uv)


PLAIN = paint.image(np.full((8, 8, 3), 255.0))


def metal():
    return {'name': 'metal', 'colour': PLAIN}


def spectacles(person, colour=0xb08a3c, round_=0.235):
    l, r = joint(person, 'eye.L'), joint(person, 'eye.R')
    skin = next(p for p in person.parts if p.name == 'skin')
    eyes = next(p for p in person.parts if p.name == 'eyes')
    front = eyes.points[:, 2].max() + 0.2
    bits = []
    for e, s in ((l, 1), (r, -1)):
        c = np.array([e[0] + s * 0.0, e[1] - 0.04, front])
        a = np.linspace(0, 2 * np.pi, 33)
        ring = np.stack([c[0] + np.cos(a) * round_, c[1] + np.sin(a) * round_ * 0.94, c[2] - np.abs(np.cos(a) * s + 1) ** 2 * 0.012], 1)
        ring[-1] = ring[0]
        bits.append(tube(ring, 0.016, 6))
        hinge = np.array([c[0] + s * round_, c[1] + 0.05, c[2] - 0.05])
        ear = skin.points[(skin.points[:, 0] * s > 0)]
        side = np.abs(ear[np.abs(ear[:, 1] - c[1]) < 0.3][:, 0]).max()
        t = np.linspace(0, 1, 12)
        x = s * (abs(hinge[0]) + (side - 0.1 - abs(hinge[0])) * np.minimum(1, t * 2.6) ** 0.7)
        z = hinge[2] - 1.15 * t
        bits.append(tube(np.stack([x, hinge[1] + 0.04 * t - 0.2 * np.maximum(0, t - 0.85) * 5 * 0.3, z], 1), 0.014, 6))
    t = np.linspace(-1, 1, 9)
    gap = abs(l[0]) - round_
    bits.append(tube(np.stack([t * gap, l[1] + 0.02 + 0.05 * (1 - t * t), front + 0.05 * (1 - t * t)], 1), 0.015, 6))
    p, f, u = join(bits)
    rigid(person, 'spectacles', p, f, u, metal(), 'head', colour)


def earrings(person, colour=0xc99a3a):
    skin = next(p for p in person.parts if p.name == 'skin')
    e = joint(person, 'eye.L')
    bits = []
    for s in (1, -1):
        q = skin.points[(skin.points[:, 0] * s > 0) & (skin.points[:, 1] < e[1] + 0.1) & (skin.points[:, 1] > e[1] - 0.9) & (skin.points[:, 2] < e[2] - 0.5)]
        ear = q[np.abs(q[:, 0]) > np.abs(q[:, 0]).max() - 0.16]
        low = ear[ear[:, 1].argmin()]
        bits.append(ball(low + [s * 0.02, -0.03, 0.03], 0.05, 6))
    p, f, u = join(bits)
    rigid(person, 'earrings', p, f, u, metal(), 'head', colour)


def headband(person, cap, colour, wide=0.16, lift=0.17, tilt=24, up=0.55, kind='linen'):
    """A band of cloth round the hair, higher in front."""
    e = joint(person, 'eye.L')
    middle = np.array([0, e[1] + up, cap.points[:, 2].mean()])
    a = np.linspace(0, 2 * np.pi, 65)
    k = np.tan(np.radians(tilt))
    rows = []
    for o in np.linspace(wide, -wide, 4):
        d = np.stack([np.sin(a), np.cos(a) * k * 0.8 + o * 0.75, np.cos(a)], 1)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        r = rays(middle, d, [cap])
        r = np.where(r > 0, r, np.median(r))
        rows.append((d, r))
    r = soften(np.array([r for _, r in rows]), 3)
    r[:, -1] = r[:, 0]
    bulge = np.array([0, 0.035, 0.035, 0])[:, None]
    grid = np.stack([middle + d * (q + lift + b)[:, None] for (d, _), q, b in zip(rows, r, bulge)])
    w = np.zeros(grid.shape[:2] + (len(person.rig.names),))
    w[..., person.rig.index['head']] = 1
    return sheet(person, 'headband', grid, made(kind), colour, 1.2, weights=w, wrap=True, hem=0.04)


def scarf(person, colour, over, kind='linen', low=0.0, full=0.17, knot=True):
    """A kerchief round the neck, over the collar, tied in front."""
    neck = joint(person, 'neck01')
    a = np.linspace(0, 2 * np.pi, 49)
    skin = next(p for p in person.parts if p.name == 'skin')
    hs = np.linspace(0.34, -0.2, 9)
    rows = []
    for i, h in enumerate(hs):
        # Lower in front than behind.
        y = neck[1] + low + 0.02 + h * (1 - 0.25 * np.cos(a)) - 0.3 * np.cos(a)
        d = np.stack([np.sin(a), np.zeros(49), np.cos(a)], 1)
        r = np.array([rays(np.array([0, y_, neck[2] + 0.12]), d_[None], over + [skin])[0] for y_, d_ in zip(y, d)])
        r = np.minimum(np.where(r > 0, r, 0.6), 0.95)
        rows.append((d, y, r))
    r = soften(np.array([r for _, _, r in rows]), 4)
    r[:, -1] = r[:, 0]
    k = np.linspace(0, 1, 9)
    fat = full * np.sin(np.pi * np.clip(k * 1.05 + 0.02, 0, 1)) ** 0.6 + 0.02
    fold = 0.03 * np.sin(k[:, None] * 14 + a[None] * 3) + 0.02 * np.sin(a[None] * 7 + k[:, None] * 5)
    fold[:, -1] = fold[:, 0]
    grid = np.stack([np.stack([np.sin(a) * (q + f + o), y, np.cos(a) * (q + f + o) + neck[2] + 0.12], 1) for (d, y, _), q, f, o in zip(rows, r, fat, fold)])
    sheet(person, 'scarf', grid, made(kind), colour, 1.4, near=over, wrap=True, hem=0.06)
    if knot:
        front = grid[6, 0] + [0, 0, 0.05]
        b = [ball(front, [0.13, 0.11, 0.1], 7)]
        p, f, u = join(b)
        w = near_weights(p, over)
        person.parts.append(Part('scarf', p, f, u, w, made(kind), tint=np.ones((len(p), 3)) * rgb(colour) / 255))
        for s in (1, -1):
            t = np.linspace(0, 1, 6)
            line = np.stack([front[0] + s * (0.05 + 0.24 * t), front[1] - 0.05 - 0.42 * t, np.zeros(6)], 1)
            g = np.stack([line + [-(0.05 + 0.09 * tt) * 0 - w_, 0, 0] for w_ in (0.1, 0, -0.1) for tt in (0,)], 1)
            g[..., 0] = line[:, None, 0] + np.array([-1, 0, 1]) * (0.05 + 0.1 * t[:, None] * (1 - 0.6 * (t[:, None] > 0.9)))
            flat = g.reshape(-1, 3)
            z = surface(over, flat[:, :2], 2, 1)[:, 2].reshape(6, 3)
            g[..., 2] = np.maximum(z + 0.07, 0) + (1 - t[:, None]) * 0.06
            sheet(person, 'scarf', g, made(kind), colour, 1.4, near=over, hem=0.03)


def near_weights(points, parts):
    cloud = np.concatenate([p.points for p in parts])
    ws = np.concatenate([p.weights for p in parts])
    return np.stack([ws[((cloud - q) ** 2).sum(1).argmin()] for q in points])


def shawl(person, colour, over, kind='wool', low=3.25, pale=0xe8d3c4, seed=2):
    """A shawl over the shoulders and upper arms, longer behind, with pale stripes and a fringe."""
    neck = joint(person, 'neck01')
    sh = joint(person, 'upperarm01.L')
    c = np.array([0, sh[1] - 1.3, neck[2] + 0.1])
    cols, rows = 81, 26
    a = np.linspace(0, 2 * np.pi, cols)
    fine = np.radians(np.linspace(4, 150, 50))
    r0 = np.zeros((len(fine), cols))
    for i, th in enumerate(fine):
        d = np.stack([np.sin(th) * np.sin(a), np.full(cols, np.cos(th)), np.sin(th) * np.cos(a)], 1)
        r0[i] = rays(c, d, over)
    r0[:, -1] = r0[:, 0]
    rho, y = r0 * np.sin(fine)[:, None], c[1] + r0 * np.cos(fine)[:, None]
    grid = np.zeros((rows, cols, 3))
    wave = np.random.default_rng(seed).random(3) * 6
    for j in range(cols):
        ok = r0[:, j] > 0
        p, h = rho[ok, j], y[ok, j]
        start = 0.66 + 0.06 * np.cos(a[j])  # the opening round the neck
        hem = neck[1] - low - 0.5 * max(0, -np.cos(a[j])) - 0.35 * max(0, np.cos(a[j]))
        keep = p >= start
        # Open at the throat, close behind the neck.
        line = neck[1] + 0.1 - 0.55 * max(0, np.cos(a[j])) ** 2
        keep &= h < line
        p, h = np.r_[start, p[keep]], np.r_[line, h[keep]]
        o = np.argsort(-h, kind='stable')
        p, h = np.maximum.accumulate(p[o]), h[o]
        hs = np.r_[h[h > hem], hem]
        ps = np.r_[p[h > hem], p[h > hem][-1]]
        far = np.r_[0, np.cumsum(np.hypot(np.diff(ps), np.diff(hs)))]
        t = np.linspace(0, far[-1], rows)
        grid[:, j, 0], grid[:, j, 1] = np.interp(t, far, ps), np.interp(t, far, hs)
    grid[:, -1] = grid[:, 0]
    for _ in range(4):  # cloth is smoother than what it lies on
        g = grid[:, :-1, :2]
        s = (np.roll(g, 1, 1) + g * 2 + np.roll(g, -1, 1)) / 4
        s[1:-1] = (s[:-2] + s[1:-1] * 2 + s[2:]) / 4
        s[..., 0] = np.maximum(s[..., 0], g[..., 0] - 0.02)
        grid[:, :-1, :2] = s
        grid[:, -1] = grid[:, 0]
    k = np.linspace(0, 1, rows)[:, None]
    folds = (0.05 * np.sin(a * 9 + wave[0]) + 0.05 * np.sin(a * 14 + wave[1])) * k ** 1.5
    folds -= folds.min()
    folds[:, -1] = folds[:, 0]
    q = grid[..., 0] + 0.1 + folds
    full = np.stack([np.sin(a) * q + c[0], grid[..., 1] + 0.08 * (1 - k), np.cos(a) * q + c[2]], 2)
    shade = rgb(colour) / 255
    p = sheet(person, 'shawl', full, made(kind), colour, 1.6, near=over, wrap=True, hem=0.07)
    row = np.arange(rows * cols) // cols
    far = row / (rows - 1)
    lines = ((far > 0.74) & (far < 0.8)) | ((far > 0.85) & (far < 0.93))
    p.tint[:rows * cols][lines] = rgb(pale) / 255
    # The fringe: a strip of threads below the hem.
    im = np.zeros((128, 512, 4))
    r = np.random.default_rng(1)
    for i in range(40):
        x = int((i + 0.5) * 12.8)
        w = 4
        end = int(108 + r.random() * 18)
        im[:end, max(0, x - w):x + w, 3] = 255
        im[:, max(0, x - w):x + w, :3] = 200 + 40 * np.cos(np.linspace(-1.5, 1.5, im[:, max(0, x - w):x + w].shape[1]))[None, :, None]
    im[..., :3] = np.maximum(im[..., :3], 180)
    low_ = full[-1]
    strip = np.stack([low_ - [0, -0.03, 0], low_ - [0, 0.2, 0], low_ - [0, 0.4, 0]])
    f = sheet(person, 'fringe', strip, {'name': 'fringe', 'colour': paint.image(im)}, pale, 1, near=[p], wrap=True, hem=0)
    u = np.tile(np.linspace(0, 6, cols), 3)
    f.uv = np.stack([u, np.repeat([0.0, 0.5, 0.98], cols)], 1)
    return p


def tufts(person, skin, region, along, look, count, size, seed=7, stand=0.25, out=0.0, name='beard', vary=0.3, spin=0.3, shading=0.8, long=None):
    """Small cards of hair that grow on skin where `region` says (0 to 1 for each of its points), and move with the face.
    `along(at, normal)` is the way the hair runs; `size` is how wide and long a card is."""
    tri = skin.points[skin.tris]
    share = region[skin.tris].mean(1)
    area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) * share
    r = np.random.default_rng(seed)
    pick = r.choice(len(tri), count, p=area / area.sum())
    b = r.dirichlet([1, 1, 1], count)
    at = (tri[pick] * b[..., None]).sum(1)
    n = (skin.normal[skin.tris[pick]] * b[..., None]).sum(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    points, uv, faces, ns, root = [], [], [], [], []
    middle = joint(person, 'eye.L') * [0, 1, 1] - [0, 0.2, 0.95]
    round_ = (at - middle) / np.linalg.norm(at - middle, axis=1, keepdims=True)
    for i in range(count):
        way = along(at[i], n[i]) + r.normal(0, spin, 3)
        lift_ = way @ n[i]
        way = way - n[i] * (lift_ - np.clip(lift_, 0, 0.25))  # never into the skin, and not far off it
        way /= np.linalg.norm(way)
        across = np.cross(way, n[i])
        tip = way * np.cos(stand) + n[i] * np.sin(stand)
        k = 1 + vary * r.normal()
        k = np.clip(k, 0.5, 1.6) * (0.4 + 0.6 * share[pick[i]])
        w, l = size[0] * k, size[1] * k * (long(at[i]) if long else 1)
        q = r.integers(4)
        o = np.array([q % 2, q // 2]) * 0.5
        m = len(points)
        twist = across * np.cos(0.5 * r.normal()) + n[i] * np.sin(0.35 * r.normal())
        mood = r.normal(0, 1, 3) * (1 - shading) * 0.5
        for row, (t, bend) in enumerate(((0, 0), (0.5, 0.06), (1, 0))):
            c = at[i] + n[i] * (out + 0.01) + tip * l * t + n[i] * bend * l
            for s in (-1, 1):
                points.append(c + twist * s * w / 2)
                uv.append(o + [0.25 + s * 0.24, 0.01 + t * 0.48])
                ns.append(n[i] * 0.4 + round_[i] * 0.8 + mood + across * s * 0.3 + [0, 0.4, 0])  # lit as one round mass
                root.append(skin.tris[pick[i]][b[i].argmax()])
        for j in (0, 2):
            faces.append([(m + j, m + j), (m + j + 2, m + j + 2), (m + j + 3, m + j + 3), (m + j + 1, m + j + 1)])
    ns = np.array(ns)
    root = np.array(root)
    p = Part(name, np.array(points), faces, np.array(uv), skin.weights[root], look, {m: d[root] for m, d in skin.morphs.items()}, normal=ns / np.linalg.norm(ns, axis=1, keepdims=True))
    person.parts.append(p)
    return p


def face_region(person, skin):
    """Where things are on a face, for hair that grows there: everything in decimetres from the middle of the mouth."""
    eye = joint(person, 'eye.L')
    lips = joint(person, 'oris05'), joint(person, 'oris01')
    q = skin.points
    f = q[(np.abs(q[:, 0]) < 0.06) & (q[:, 1] < eye[1] - 0.3) & (q[:, 1] > eye[1] - 1.0)]
    mouth = (person.rig.head(person.body, 'oris05', 'tail') + person.rig.head(person.body, 'oris01', 'tail')) / 2
    i = person.rig.index['head']
    m = (person.pose[i] @ np.append(mouth, 1))[:3]
    return eye, m


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def beard_region(person, skin, high=0.0):
    eye, m = face_region(person, skin)
    q = skin.points - m
    x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    # The line on the cheek goes from the ear down to the corner of the mouth.
    line = 0.02 + high + 0.5 * smooth(x, 0.28, 0.75)
    on = smooth(line - y, 0.0, 0.14)
    lip = (x / 0.35) ** 2 + ((y + 0.005) / 0.15) ** 2
    on = np.where((x < 0.36) & (y > 0.02) & (y < 0.27), smooth(0.25 - y, 0, 0.06) * smooth(y, 0.07, 0.12), on)
    on *= smooth(lip, 0.9, 1.35)
    neck = eye[1] - 1.38
    on *= smooth(skin.points[:, 1], neck, neck + 0.25)
    on *= smooth(z, -0.95, -0.8) * smooth(skin.normal[:, 2] * 0.6 + skin.normal[:, 1] * -0.5 + np.abs(skin.normal[:, 0]) * 0.8, 0.1, 0.35)
    return on


def locs(person, skin, dark, lit, tie=None, count=42, thick=0.085):
    """Locs that lie back over the head to a tie, and hang from there."""
    eye = joint(person, 'eye.L')
    c = np.array([0, eye[1] + 0.45, eye[2] - 0.95])
    tie = c + [0, 0.15, -1.25] if tie is None else tie
    r = np.random.default_rng(11)
    scalp = [skin]
    bits = []
    rows = [(0.0, count // 2), (0.35, count // 3), (0.65, count // 6 + 1)]
    for back, n in rows:
        for i in range(n):
            a = (i + 0.5) / n * 2 - 1
            # The hairline: over the forehead, in front of the ears, and low at the neck.
            az = a * np.pi * (0.9 - 0.15 * back)
            el = np.interp(abs(az), [0, 0.7, 1.15, 1.5, 2.0, 2.9], [0.5, 0.47, 0.34, 0.1, -0.3, -0.45])
            el = el + back * (1.2 - el) * (1 if abs(az) < 1.6 else 0.5)
            s = np.array([np.sin(az) * np.cos(el), np.sin(el), np.cos(az) * np.cos(el)])
            e = (tie - c) / np.linalg.norm(tie - c)
            t = np.linspace(0, 1, 11)
            arc = s[None] * (1 - t)[:, None] + e[None] * t[:, None]
            arc += np.array([0, 1, 0]) * (np.sin(np.pi * t) * 0.35 * max(0, 1 - abs(az) / 2))[:, None]
            arc /= np.linalg.norm(arc, axis=1, keepdims=True)
            far = rays(c, arc, scalp)
            far = np.where(far > 0, far, np.median(far[far > 0]))
            lie = c + arc * (far + thick * 0.55 + 0.02 * r.random())[:, None]
            gather = tie + r.normal(0, 0.1, 3) * [1, 1, 0.4]
            lie[-1] = gather
            long = 1.5 + 0.7 * r.random()
            u = np.linspace(0, 1, 9)[1:]
            hang = gather + np.stack([r.normal(0, 0.16) * u + 0.04 * np.sin(u * 7 + i), -long * u ** 1.15 + 0.06 * np.sin(u * 3), -0.42 * np.sin(u * 1.9) + r.normal(0, 0.06) * u], 1)
            line = np.concatenate([lie, hang])
            w = thick * (0.85 + 0.3 * r.random()) * np.r_[0.75, np.ones(len(line) - 2), 0.6]
            w = w * (1 + 0.07 * np.sin(np.arange(len(line)) * 2.3 + i))
            bits.append(tube(line, w, 5, tile=0.6))
    p, f, u = join(bits)
    h, s = paint.weave('knit', 256)
    s = (s - s.min()) / (s.max() - s.min())
    tex = rgb(dark) * (1 - s[..., None]) + rgb(lit) * s[..., None]
    look = {'name': 'locs', 'colour': paint.image(np.tile(tex, (1, 1, 1))), 'normal': paint.image(paint.normal_from(h, 1.5))}
    rigid(person, 'hair', p, f, u * [0.5, 0.35], look, 'head')
    a = np.linspace(0, 2 * np.pi, 17)
    ring = np.stack([np.cos(a) * 0.24, np.sin(a) * 0.2 - 0.02, np.full(17, -0.06)], 1) + tie
    ring[-1] = ring[0]
    p, f, u = tube(ring, 0.07, 7)
    rigid(person, 'tie', p, f, u, made('linen'), 'head', 0x8a5a33)


def belt(person, colour, over, at, kind='leather', half=0.16, lift=0.05, buckle=0xb08a3c):
    a = np.linspace(0, 2 * np.pi, 97)
    c0 = joint(person, 'spine04')
    hs = np.linspace(at + half, at - half, 4)
    r = soften(around(over, hs, a, lambda h: np.array([0, c0[2]]), rig=person.rig), 3)
    r = r.max(0)[None] * 0.6 + r * 0.4 + lift
    r[:, -1] = r[:, 0]
    g = np.stack([np.sin(a)[None] * r, np.repeat(hs[:, None], 97, 1), np.cos(a)[None] * r + c0[2]], 2)
    p = sheet(person, 'belt', g, made(kind), colour, 1.5, near=over, wrap=True, hem=0.05)
    if buckle:
        m = g[:, 0].mean(0) + [0, 0, 0.05]
        b = half * 1.05
        ring = np.array([[-b, -b, 0], [b, -b, 0], [b, b, 0], [-b, b, 0], [-b, -b, 0]]) * [1.1, 1, 1] + m
        line = np.concatenate([np.linspace(ring[i], ring[i + 1], 5)[:-1] for i in range(4)] + [ring[:1]])
        q, f, u = tube(line, 0.03, 6)
        person.parts.append(Part('buckle', q, f, u, np.repeat(near_weights(m[None], [p]), len(q), 0), metal(), tint=np.ones((len(q), 3)) * rgb(buckle) / 255))
    return p


def stick(person, colour=0x5d3d25, side='R'):
    """A walking stick under one hand, down to the ground."""
    h, t = joint(person, f'finger3-1.{side}'), joint(person, f'finger3-3.{side}')
    thumb = joint(person, f'finger1-3.{side}')
    grip = (h + t) / 2 * 0.55 + thumb * 0.45
    ground = min(p.points[:, 1].min() for p in person.parts if p.name == 'shoes')
    grip = grip + [0, 0.02, 0]
    top = np.linspace(0, np.pi, 11)
    bend = 0.27
    crook = np.stack([np.zeros(11), np.sin(top) * bend, np.cos(top) * bend - bend], 1)[::-1] + grip + [0, 0.1, 0]
    line = np.concatenate([crook, np.linspace(grip + [0, 0.05, 0], [grip[0], ground + 0.02, grip[2] + 0.1], 14)])
    thick = np.r_[np.full(11, 0.1), np.linspace(0.1, 0.07, 14)]
    p, f, u = tube(line, thick, 9, tile=3)
    rigid(person, 'stick', p, f, u, made('leather'), f'wrist.{side}', colour)


def bun(person, look, at, size):
    t = np.linspace(0, 1, 60)
    bits = [ball(at, np.array(size) * [1, 1, 1], 9, (5, 1))]
    # A coil of hair laid round it.
    for k in range(3):
        a = np.linspace(0, 2 * np.pi, 25) + k * 2.1
        up = 0.55 - k * 0.5
        ring = np.stack([np.cos(a) * np.sqrt(1 - up * up) * 0.97, np.full(25, up) + 0.1 * np.sin(a), np.sin(a) * np.sqrt(1 - up * up) * 0.97], 1) * size + at
        ring[-1] = ring[0]
        bits.append(tube(ring, np.array(size).mean() * 0.3, 8, tile=1.2))
    p, f, u = join(bits)
    rigid(person, 'hair', p, f, u, look, 'head')


def freckles(where, seed, count, colour=(0.72, 0.52, 0.42)):
    """Small spots painted on the skin. `where(points)` says how likely they are at each point."""
    def put(p, atlas):
        r = np.random.default_rng(seed)
        share = where(p.points)[p.tris].mean(1)
        tri = p.points[p.tris]
        area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) * share
        pick = r.choice(len(tri), count, p=area / area.sum())
        b = r.dirichlet([1, 1, 1], count)
        corners = np.array([[c[1] for c in t] for t in p.corners])[pick]
        at = (p.uv[corners] * b[..., None]).sum(1) * [atlas.shape[1], atlas.shape[0]]
        ys, xs = np.mgrid[0:atlas.shape[0], 0:atlas.shape[1]]
        out = atlas.copy()
        for x, y in at:
            s = 0.9 + 1.0 * r.random() ** 2
            box = (slice(max(0, int(y) - 6), int(y) + 7), slice(max(0, int(x) - 6), int(x) + 7))
            k = np.exp(-((xs[box] - x) ** 2 + (ys[box] - y) ** 2) / (2 * s * s))[..., None] * (0.35 + 0.45 * r.random())
            out[box] *= 1 - k * (1 - np.array(colour))
        return out
    return put


def wash(where, colour, keep=0.35):
    """Paints skin over, such as the shaved hair that the pack's pictures of old men have: `where(points)` is 0 to 1."""
    def put(p, atlas):
        from PIL import Image, ImageDraw
        on = where(p.points)
        im = Image.new('L', (atlas.shape[1], atlas.shape[0]), 0)
        d = ImageDraw.Draw(im)
        for c, t in zip(p.corners, p.tris):
            k = on[t].mean()
            if k > 0.01:
                d.polygon([(p.uv[x[1]][0] * atlas.shape[1], p.uv[x[1]][1] * atlas.shape[0]) for x in c], fill=int(k * 255), outline=int(k * 255))
        k = paint.blur(np.asarray(im) / 255.0, 6)[..., None].clip(0, 1)
        wide = paint.blur(atlas, 10)
        to = np.array(colour) * (1 + keep * (atlas - wide) / np.maximum(wide, 30)) * (1 + 0.15 * (wide - wide.mean(2, keepdims=True)) / 255)
        return atlas * (1 - k) + to * k
    return put
