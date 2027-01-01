"""What the villagers have on: looks (textures) for skin, hair and cloth, and the parts that the pack doesn't have."""
import os

import numpy as np

import mh
import paint
from make import Part, islands, normals, triangles
from paint import rgb


# ---- looks

def skin_look(p, skins, tint=(1, 1, 1), paintings=(), rough=0.025):
    """One picture with only the skin that shows: each piece is cut out of the pack's picture of a whole person."""
    full = sum(paint.load(f'{mh.ASSETS}/skins/{s}', None, 'RGB') * share for s, share in skins.items())
    size = full.shape[0]
    wide, tall = 1024, 1344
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
        sx = (lo[0] * size + (xs - px) / scale[k]).clip(0, size - 1).astype(int)
        sy = (lo[1] * size + (ys - py) / scale[k]).clip(0, size - 1).astype(int)
        cut = full[sy, sx]
        uv[ids] = (np.array([px, py]) + (p.uv[ids] - lo) * size * scale[k] + 0.5) / [wide, tall]
        here = paint.mask((wide, tall), [[uv[t] for _, t in p.faces[i]] for i in isl], 4)
        view = (slice(py - m, py + h + m), slice(px - m, px + w + m))
        sel = here[view]
        atlas[view][sel] = cut[sel]
        good |= here
    p.uv = uv
    atlas = atlas * np.array(tint)
    for f in paintings:
        atlas = f(p, atlas)
    light = paint.grey(atlas)
    fine = light - paint.blur(light, 5)
    fine = np.where(good, fine, 0)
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
            base = c['stripes'](base, size)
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


def apron(person, colour, over, top, hem, kind='linen', bib=0.9, wide=1.15, name='apron', lift=0.05, waist=None, tile=2.0, strap=True, cols=41, rows=44):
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
        neck = joint(person, 'neck01')
        for side, e in ((1, grid[0, -3]), (-1, grid[0, 2])):
            # Up from the corner of the bib, over the shoulder, and across the back to the band.
            far = max(0.72, abs(e[0]) + 0.05)
            front = [(e[0] + (side * far - e[0]) * t, e[1] + (neck[1] - 0.35 - e[1]) * t) for t in np.linspace(0, 1, 9)]
            behind = [(side * (far - (far + 0.45) * t), neck[1] - 0.35 + (waist + 0.1 - neck[1] + 0.35) * t) for t in np.linspace(0, 1, 16)]
            f = surface(over + [p], np.array(front), 2, 1)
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
            g = np.stack([line - across * 0.17, line + out * 0.03, line + across * 0.17], 1) + out[:, None] * 0.075
            sheet(person, f'{name}-strap', g, made(kind), colour, tile, near=over, hem=0.04)
    return p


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
        for layer in range(210):
            k = layer / 210
            a, far = r.random() * 6.28, half * 0.36 * r.random() ** 0.6
            cx, cy = ox + half / 2 + np.cos(a) * far, oy + half / 2 + np.sin(a) * far
            size_ = half * (0.035 + 0.05 * r.random())
            t = np.linspace(0, 6.28 * (0.8 + r.random() * 1.2), 26)
            ph, sq, tl = r.random() * 6.28, 0.45 + 0.55 * r.random(), r.random() * 3.14
            x, y = np.cos(t + ph) * size_ * (1 + t * 0.06), np.sin(t + ph) * size_ * sq * (1 + t * 0.06)
            pts = [(cx + a_ * np.cos(tl) - b_ * np.sin(tl), cy + a_ * np.sin(tl) + b_ * np.cos(tl)) for a_, b_ in zip(x, y)]
            shade = np.clip(0.1 + 0.75 * k * r.random() + 0.15 * k, 0, 1)
            c = rgb(dark) * (1 - shade) + rgb(lit) * shade
            d.line(pts, fill=(*[int(v) for v in c], 255), width=int(4 + 5 * r.random()), joint='curve')
    a = np.asarray(im.resize((size, size), Image.LANCZOS)).astype(float)
    return np.dstack([paint.spread(a[..., :3], a[..., 3] > 128, 5), a[..., 3]])


def curls(person, dark, lit, count, big=0.42, seed=5, out=(-0.05, 0.28)):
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
        for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            points.append(at[i] + (x * a + y * c) * s / 2 - z * 0.05)
            uv.append(o + [0.25 + a * 0.245, 0.25 + c * 0.245])
            ns.append(n[i] + z * 0.35)
        faces.append([(k + j, k + j) for j in range(4)])
    ns = np.array(ns)
    w = np.zeros((len(points), len(person.rig.names)))
    w[:, person.rig.index['head']] = 1
    look = {'name': 'curls', 'colour': paint.image(curl_cards(dark, lit))}
    p = Part('hair', np.array(points), faces, np.array(uv), w, look, normal=ns / np.linalg.norm(ns, axis=1, keepdims=True))
    person.parts.append(p)
