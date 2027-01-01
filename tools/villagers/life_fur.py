"""Fur, hair, ears, tail, eyes and the colours of the lifelike cat people."""
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import RegularGridInterpolator

import mh
import paint
import wear
from life_body import EXTRA, TAIL, bone, noise3, raster, wide
from make import Part, islands, normals
from paint import rgb
from wear import joint, smooth

mix = lambda a, b, k: a * (1 - np.asarray(k)[..., None]) + b * np.asarray(k)[..., None]
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


# ---- coats: a colour for every place. `q` is in decimetres, `where` one of head, arm, ear, tail, hair.
# head, hair: from the middle between the eyes. arm: round it, along it from the elbow, and 0. tail: round it, along it from 0 to 1, and 0.
# ear: from side to side (-1 to 1), up (0 to 1), and 0.

def grain(q, seed=0):
    return noise3(q, [14, 5, 14], seed) * 0.6 + noise3(q, 30, seed + 1) * 0.4


def tabby(base, dark, pale):
    base, dark, pale = rgb(base), rgb(dark), rgb(pale)

    def coat(q, where):
        x, y, z = q[..., 0], q[..., 1], q[..., 2]
        if where == 'tail':
            ring = smooth(np.sin(y * 2 * np.pi * 7.5 + 0.5 * np.cos(x)) + 0.25 * noise3(np.stack([np.cos(x), np.sin(x), y * 9], -1), 1.2, 4), -0.1, 0.55)
            line = smooth(np.cos(x - np.pi), 0.75, 0.95)  # a dark line along the top
            c = mix(mix(np.broadcast_to(base, q.shape), pale, smooth(np.cos(x), 0.2, 1) * 0.5), dark, np.maximum(ring, line * 0.8))
            return mix(c, dark * 0.75, smooth(y, 0.84, 0.9))
        if where == 'ear':
            c = mix(np.broadcast_to(base * 0.8, q.shape), dark, smooth(np.maximum(np.abs(x), y * 1.02), 0.72, 0.97) * 0.9)
            return mix(c, pale, np.exp(-((x / 0.42) ** 2 + ((y - 0.5) / 0.2) ** 2)) * 0.75)  # the pale spot behind a wild cat's ears
        if where == 'arm':
            bar = smooth(np.sin(y * 2 * np.pi / 0.52 + 0.6 * np.cos(x) + noise3(q, 1.5, 3)) - 0.15, 0, 0.5) * smooth(np.cos(x), -0.6, 0.1)
            return mix(np.broadcast_to(base * 0.95, q.shape), dark, bar * 0.8 * smooth(3.3 - y, 0, 1))
        if where == 'hair':
            a = np.arctan2(x, z + 0.95)
            s = smooth(np.sin(a * 11 + noise3(q, 1.6, 9) * 1.1), -0.05, 0.6)
            return mix(np.broadcast_to(base * 0.85, q.shape), dark, s * 0.9)
        a = np.abs(np.arctan2(x, z + 0.95))
        neck = smooth(-1.0 - y, 0, 0.3)
        # Lines sweep back from the outer corner of the eye; lower down they go round the neck like necklaces.
        cheek = np.sin((y * 1.0 + (a - 1.1) * 0.32) * 2 * np.pi / 0.44 + noise3(q, 1.6, 5) * 0.9)
        lace = np.sin((y + 0.16 * np.cos(a)) * 2 * np.pi / 0.56 + noise3(q, 1.2, 6) * 0.9)
        s = smooth(cheek * (1 - neck) + lace * neck, 0.0, 0.55)
        c = mix(np.broadcast_to(base, q.shape), pale, smooth(-y, 0.45, 1.0) * (1 - neck) * 0.55 + neck * 0.35 * smooth(1.6 - a, 0, 0.6))
        return mix(c, dark, s * 0.85)
    return coat


def tortoiseshell(black, ginger, cream):
    """Patches of two colours, never the same on both sides, brindled where they meet."""
    black, ginger, cream = rgb(black), rgb(ginger), rgb(cream)

    def coat(q, where):
        x, y, z = q[..., 0], q[..., 1], q[..., 2]
        if where == 'tail':
            at = np.stack([np.cos(x) * 0.5, y * 8.5, np.sin(x) * 0.5], -1)
        elif where == 'ear':
            at = np.stack([x * 0.45, y + 7, np.zeros_like(x) + 3.3], -1)
        elif where == 'arm':
            at = np.stack([np.cos(x) * 0.4, y + 20, np.sin(x) * 0.4 + z * 7], -1)
        else:
            at = q
        n = noise3(at + 0.35 * noise3(at, 2.5, 21)[..., None], 1.5 if where == 'hair' else 0.95, 23) + 0.35 * noise3(at, [5, 2.2, 5], 24) + 0.25 * noise3(at, [18, 6, 18], 25)
        k = smooth(n, -0.12, 0.2)
        g = ginger * (1 + 0.16 * noise3(at, [3, 9, 3], 26))[..., None]
        c = mix(np.broadcast_to(black, q.shape), g, k)
        if where == 'head':
            return mix(c, cream, smooth(-y, 0.75, 1.15) * smooth(1.35 - np.abs(np.arctan2(x, z + 0.95)), -0.1, 0.35) * 0.9)
        if where == 'arm':
            return mix(c, cream, smooth(y - 2.7 + 0.25 * noise3(at, 3, 27), 0, 0.3) * 0.85)  # pale fingers, like socks
        if where == 'hair':
            return mix(np.broadcast_to(black, q.shape), g, smooth(n, 0.02, 0.3))
        return c
    return coat


def smoke(dark, silver):
    """Nearly black at the tips and silver at the roots: it shows where the fur parts."""
    dark, silver = rgb(dark), rgb(silver)

    def coat(q, where):
        y = q[..., 1]
        c = np.broadcast_to(dark, q.shape) * (1 + 0.12 * grain(q, 31))[..., None]
        if where == 'head':  # a pale ruff
            return mix(c, silver, smooth(-y, 0.55, 1.15) * 0.75)
        if where == 'ear':
            return mix(c, silver, smooth(0.3 - y, 0, 0.3) * 0.5)
        if where == 'tail':
            return mix(c, silver, smooth(0.12 - y, 0, 0.12) * 0.5 + 0.18 * smooth(np.sin(y * 50), 0.3, 1))
        if where == 'arm':
            return mix(c, silver, smooth(1.3 - y, 0, 1.3) * 0.5)
        return c
    return coat


def sandy(sand, rust, pale):
    """One warm colour, each hair banded, with the ghost of bars on arms and tail."""
    sand, rust, pale = rgb(sand), rgb(rust), rgb(pale)

    def coat(q, where):
        x, y = q[..., 0], q[..., 1]
        c = mix(np.broadcast_to(sand, q.shape), rust, 0.35 + 0.3 * grain(q, 41))
        if where == 'tail':
            c = mix(c, rust * 0.75, smooth(np.sin(y * 2 * np.pi * 6), 0.1, 0.9) * 0.45 * smooth(y, 0.15, 0.5))
            return mix(c, rust * 0.42, smooth(y, 0.86, 0.93))
        if where == 'ear':
            return mix(c, rust * 0.55, smooth(np.maximum(np.abs(x), y), 0.75, 1) * 0.8)
        if where == 'arm':
            return mix(c, rust * 0.8, smooth(np.sin(y * 2 * np.pi / 0.6), 0.2, 0.9) * 0.4)
        if where == 'head':
            return mix(c, pale, smooth(-y, 0.5, 1.2) * 0.8)
        return c
    return coat


# ---- the pelt on the skin

def head_frame(p):
    return joint(p, 'eye.L') * [0, 1, 1], p.head_size


def head_at(p, q):
    """Places on the head, as if everybody's were a grown-up's."""
    e, _ = head_frame(p)
    return (q - e) / p.head_size


def arm_at(p, q, side):
    """Places on an arm: round it (0 is the back of the hand), along it from the elbow."""
    a, b, c = joint(p, f'lowerarm01.{side}'), joint(p, f'wrist.{side}'), joint(p, f'finger3-3.{side}')
    knuckles = joint(p, f'finger5-1.{side}') - joint(p, f'finger2-1.{side}')
    fore, hand = unit(b - a), unit(c - b)
    k = smooth((q - b) @ fore, -0.5, 0.4)[..., None]
    way = unit(fore * (1 - k) + hand * k)
    back = np.cross(hand, knuckles) * (1 if side == 'L' else -1)
    thumb = joint(p, f'finger1-3.{side}') - b
    back = unit(back if back @ thumb < 0 else -back)
    mid = np.where(k < 0.5, a + ((q - a) @ fore)[..., None] * fore, b + ((q - b) @ hand)[..., None] * hand)
    out = q - mid
    across = np.cross(way, back)
    return np.stack([np.arctan2((out * across).sum(-1), (out * back).sum(-1)), (q - a) @ fore / p.head_size, np.zeros(len(q)) + (1 if side == 'L' else 2)], -1), way


def pelt(p, skin, coat, ruff=0.0, temple=1.0, long=1.0, scalp=None):
    """Short fur on the skin that shows: from the temples down the sides of the neck, on the forearms and the backs of the
    hands. The skin under it takes its colour. Gives how long it is at each point."""
    q = skin.points
    names = [p.rig.names[i] for i in skin.weights[:, :len(p.rig.names)].argmax(1)]
    arm = np.array([n.startswith(('lowerarm', 'wrist', 'finger', 'metacarpal')) for n in names])
    h = head_at(p, q)
    a = np.abs(np.arctan2(h[:, 0], h[:, 2] + 0.95))
    y = h[:, 1]
    # Where the fur begins, as an angle from the front, from the top of the temple to the collar.
    edge = np.interp(-y, [-0.75, -0.35, 0.0, 0.3, 0.6, 0.85, 1.05, 1.35, 1.9, 2.6], [0.78, 0.8, 0.88, 0.97, 1.03 - ruff * 0.2, 1.0 - ruff * 0.32, 0.86 - ruff * 0.2, 0.78, 0.8, 0.8]) * temple
    edge = edge + 0.07 * noise3(h, 2.2, 3)
    on = smooth(a, edge - 0.14, edge + 0.3)
    length = on * np.interp(-y, [-0.8, 0, 0.5, 0.95, 1.4, 2.2], [0.05, 0.045, 0.06, 0.09 + ruff * 0.14, 0.085 + ruff * 0.06, 0.08]) * long
    colour = coat(h, 'head') / 255
    if scalp is not None:  # under the hair too, so that a parting shows fur
        length = np.maximum(length, scalp * 0.05 * long)
        on = np.maximum(on, scalp)
        colour = mix(colour, coat(h, 'hair') / 255, smooth(scalp, 0.2, 0.9))
    skin.scalp = np.zeros(len(q)) if scalp is None else scalp
    way = np.stack([np.sign(h[:, 0]) * 0.25, np.full(len(q), -0.75), np.interp(-y, [0, 1.2, 1.8], [-0.75, -0.45, -0.1])], 1)
    place = np.stack([a * 0.78, y], 1) * p.head_size
    for side, s in (('L', 1), ('R', -1)):
        m = arm & (q[:, 0] * s > 0)
        if not m.any():
            continue
        at, along = arm_at(p, q[m], side)
        wrist = joint(p, f'wrist.{side}')
        tip = np.linalg.norm(joint(p, f'finger3-3.{side}') - wrist)
        far = ((q[m] - wrist) @ unit(joint(p, f'finger3-3.{side}') - wrist)) / tip
        back = np.cos(at[:, 0])
        k = smooth(back, np.interp(far, [-0.6, 0, 0.3, 1], [-1.3, -0.9, -0.1, 0.1]), np.interp(far, [-0.6, 0, 0.3, 1], [-1.0, -0.2, 0.55, 0.75])) * smooth(0.97 - far, 0, 0.35)
        length[m] = k * np.interp(far, [-2, -0.4, 0.2, 0.6, 1], [0.085, 0.07, 0.05, 0.035, 0.02]) * long
        colour[m] = coat(at, 'arm') / 255
        on[m] = k
        way[m] = along
        place[m] = np.stack([np.abs(at[:, 0]) * 0.35, at[:, 1] * p.head_size], 1)
    skin.fur, skin.coat, skin.place, skin.way, skin.on = length, colour, place, way, on


def pelt_shells(p, skin, look):
    """The mesh the fur grows from: the part of the skin that has any."""
    faces = [f for f in skin.faces if max(skin.fur[v] for v, _ in f) > 0.006]
    used = np.unique([v for f in faces for v, _ in f])
    index = np.full(len(skin.points), -1)
    index[used] = np.arange(len(used))
    faces = [[(int(index[v]), int(index[v])) for v, _ in f] for f in faces]
    n = skin.normal[used]
    q = Part('fur', skin.points[used], faces, np.zeros((len(used), 2)), skin.weights[used], look, {m: d[used] for m, d in skin.morphs.items()}, tint=skin.coat[used], normal=n)
    way = skin.way[used]
    q.comb = np.c_[unit(way - n * (way * n).sum(1, keepdims=True)), skin.fur[used] / 0.2]
    q.grain = skin.place[used]
    p.parts.append(q)
    return q


# ---- skin and eyes

def skin_paint(p, coat, warm=(1, 1, 1), nose=(0.8, 0.66, 0.64), rim=0.5, lips=(0.88, 0.68, 0.66), under=0.75, freckles=0, seed=5):
    """What the skin has of a cat: the coat's colour where fur grows, a darker nose and dark rims to the eyes."""
    def put(part, atlas):
        size = np.array([atlas.shape[1], atlas.shape[0]])
        uv = np.array([[part.uv[c[1]] * size for c in t] for t in part.corners])
        vals = np.concatenate([part.points, part.on[:, None], part.scalp[:, None]], 1)[part.tris]
        at, good = raster(uv, vals, atlas.shape[:2])
        q, on, hair = at[..., :3], at[..., 3].clip(0, 1), at[..., 4].clip(0, 1)
        m = good
        h = head_at(p, q[m])
        out = atlas.copy()
        c = out[m]
        eye, lip = wear.face_region(p, part)
        lip = head_at(p, lip)
        x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
        front = smooth(z, -0.75, -0.45)
        # The tip of the nose is a little darker and cooler, like a cat's leather, and fades into the skin.
        tip = part.points[(np.abs(part.points[:, 0]) < 0.12)]
        tip = head_at(p, tip[tip[:, 2].argmax()])
        k = np.exp(-((x / 0.13) ** 2 + ((y - tip[1] + 0.02) / 0.085) ** 2) ** 1.5) * front
        c = c * (1 - k[:, None] * (1 - np.array(nose)))
        line = np.exp(-(x / 0.014) ** 2) * smooth(tip[1] - 0.1 - y, 0, 0.05) * smooth(y - lip[1] - 0.04, 0, 0.04) * front
        c = c * (1 - 0.3 * line[:, None])
        k = np.exp(-((x / 0.27) ** 2 + ((y - lip[1]) / 0.085) ** 2) ** 2) * front
        c = c * (1 - k[:, None] * 0.6 * (1 - np.array(lips)))
        # Dark rims round the eyes, drawn out a little at both corners.
        e = head_at(p, joint(p, 'eye.L'))
        d = np.hypot((x - e[0]) / 1.0, (y - e[1] - 0.1 * (x - e[0])) * 1.75)
        ring = smooth(0.27 - d, 0, 0.1) * front
        c = c * (1 - ring[:, None] * rim * (1 - np.array([0.42, 0.33, 0.3])))
        mottle = 1 + 0.035 * noise3(h, 6, 51) + 0.03 * noise3(h, 2, 52)
        c = c * mottle[:, None] * np.array(warm)
        if freckles:
            spot = smooth(noise3(h, 15, 53), 0.5, 0.75) * np.exp(-(((y + 0.36) / 0.2) ** 2 + (x / 0.55) ** 2) ** 1.5) * front
            c = c * (1 - spot[:, None] * freckles * np.array([0.3, 0.45, 0.5]))
        fur = np.zeros((len(h), 3))
        arms = q[m][:, 1] < joint(p, 'spine01')[1]
        fur[~arms] = mix(coat(h[~arms], 'head'), coat(h[~arms], 'hair'), smooth(hair[m][~arms], 0.2, 0.9))
        for side, s in (('L', 1), ('R', -1)):
            a = arms & (q[m][:, 0] * s > 0)
            if a.any():
                fur[a] = coat(arm_at(p, q[m][a], side)[0], 'arm')
        streak = 1 + 0.2 * noise3(h, [30, 7, 30], 54)
        # The edge of the fur is single hairs on skin.
        edge = np.clip(on[m] * 1.5 + 0.55 * noise3(h, [34, 9, 34], 55) * (on[m] * (1 - on[m]) * 4) - 0.1, 0, 1)
        c = mix(c, fur * streak[:, None] * 0.85, edge * under)
        out[m] = c
        return out
    return put


def eyes(p, outer, inner, lid=0.9, big=1.0, slit=0.5, size=512):
    """Eyes with a large iris, lighter round the pupil, and a pupil that is an oval on end. Painted from the shape itself."""
    e = mh.Fitted('eyes/high-poly')
    at_rest = e.at(p.body)
    faces = [e.faces[f] for isl in islands(e.faces)[1:] for f in isl if at_rest[[v for v, _ in e.faces[f]], 2].mean() > p.rig.head(p.body, 'eye.L')[2] - 0.02]
    part = p.fitted('eyes', e, {'name': 'eyes'}, faces)
    out, good = np.zeros((size, size, 3)), np.zeros((size, size), bool)
    for s, side in ((1, 'L'), (-1, 'R')):
        c = p.rig.head(p.body, f'eye.{side}')
        mine = [i for i, t in enumerate(part.tris) if at_rest[t[0], 0] * s > 0]
        mid = (at_rest[part.tris[mine]].reshape(-1, 3).min(0) + at_rest[part.tris[mine]].reshape(-1, 3).max(0)) / 2
        uv = np.array([[part.uv[x[1]] * size for x in part.corners[i]] for i in mine])
        r = np.linalg.norm(at_rest[part.tris[mine]].reshape(-1, 3) - mid, axis=1).max()
        v, m = raster(uv, at_rest[part.tris[mine]] - mid, (size, size))
        d = unit(v[m])
        x, y = d[:, 0] * s, d[:, 1]
        a, t = np.arctan2(y, x), np.hypot(x, y) / (0.52 * big)
        back = d[:, 2] < 0
        ang = np.stack([np.cos(a) * 9, np.sin(a) * 9, t * 1.3], 1)
        fibre = noise3(ang, 2.6, 61) * 0.6 + noise3(ang, 6, 62) * 0.4
        iris = mix(np.broadcast_to(rgb(inner), d.shape), rgb(outer), smooth(t + 0.13 * fibre, 0.45, 0.85))
        iris = iris * (1 + 0.38 * fibre * smooth(t, 0.2, 0.6))[:, None] * (0.75 + 0.45 * smooth(-y, -0.45, 0.45))[:, None]  # light falls through to the lower half
        iris = mix(iris, rgb(0x120d0a), smooth(t, 0.84, 1.0) * 0.92)
        pupil = np.hypot(x / (0.31 * slit * big), y / (0.31 * big))
        iris = mix(iris, rgb(inner) * 1.15, np.exp(-((pupil - 1.25) / 0.16) ** 2) * 0.35)
        iris = mix(rgb(0x050404) + iris * 0, iris, smooth(pupil, 0.9, 1.1))
        white = np.array([226.0, 212, 198]) * (1 - 0.35 * smooth(np.abs(x), 0.55, 0.95))[:, None] * (1 - 0.03 * noise3(d, 6, 63))[:, None]
        white = mix(white, np.array([196.0, 120, 104]), smooth(np.abs(x), 0.78, 1.0) * 0.5)
        c = mix(iris, white, smooth(t, 0.97, 1.07))
        c[back] = white[back]
        out[m] = c
        good |= m
    part.look['colour'] = paint.image(paint.spread(out, good))
    part.look['quality'] = 92
    return part


def face(p, brow_colour, brows='eyebrow001', lashes='eyelashes01', lash=1.0):
    l = mh.Fitted(f'eyelashes/{lashes}')
    a = paint.load(l.texture(), 512)
    p.fitted('lashes', l, {'name': 'lashes', 'colour': paint.image(np.dstack([np.ones((512, 512, 3)) * rgb(0x120c0a), a[..., 3] * lash]))}, morph=True)
    b = mh.Fitted(f'eyebrows/{brows}')
    a = paint.load(b.texture(), 512)
    t = (paint.grey(a) / 255)[..., None]
    p.fitted('brows', b, {'name': 'brows', 'colour': paint.image(np.dstack([rgb(brow_colour) * (0.7 + 0.6 * t), a[..., 3] * 0.9]))}, morph=True)
    t = mh.Fitted('teeth/teeth_base')
    a = paint.load(t.texture(), 512)
    at = t.at(p.body)
    z = at[:, 2]
    seen = [f for f in t.faces if np.mean([z[v] for v, _ in f]) > z.min() + 0.55 * (z.max() - z.min())]
    part = p.fitted('teeth', t, {'name': 'teeth', 'colour': paint.image(np.clip(a[..., :3] * [1.0, 0.95, 0.84], 0, 255))}, seen, morph=True)
    jaw = part.morphs['jaw']
    below = jaw[:, 1] < -0.02
    jaw[below] *= [1, 1.3, 1]
    jaw[below] -= [0, 0.05, 0.05]
    jaw[~below, 1] -= 0.045
    part.points[:, 2] -= 0.035
    # Eye teeth a little longer and sharper than ours.
    q = part.points
    up = ~below
    mid = q[up][:, 0].mean()
    edge = q[up][:, 1].min()
    for s in (1, -1):
        k = np.exp(-((np.abs(q[:, 0] - mid - s * 0.165 * p.head_size) / 0.03) ** 2)) * up * smooth(edge + 0.1 - q[:, 1], 0, 0.1) * (q[:, 2] > q[up][:, 2].max() - 0.2)
        part.points[:, 1] -= 0.022 * k
    t = mh.Fitted('tongue/tongue01')
    for k in ('wide', 'round', 'smile', 'brows', 'blink'):  # lips move over teeth, teeth stay
        part.morphs[k] *= 0
    p.fitted('tongue', t, {'name': 'tongue', 'colour': paint.image(paint.load(t.texture(), 256)[..., :3])}, morph=True)


# ---- a surface to lay hair on

class Skull:
    """How far out the head and what is round the neck come, every way from the middle of the head."""

    def __init__(self, p, parts, soft=1):
        e, _ = head_frame(p)
        self.c = e + np.array([0, 0.3, -0.95]) * p.head_size
        self.az, self.el = np.linspace(-np.pi, np.pi, 73), np.linspace(-1.55, 1.55, 41)
        a, l = np.meshgrid(self.az[:-1], self.el, indexing='ij')
        d = np.stack([np.sin(a) * np.cos(l), np.sin(l), np.cos(a) * np.cos(l)], -1)
        low = joint(p, 'neck01')[1] - 0.5 * p.k  # hands are skin too, but no part of a head
        near = [type('Near', (), {'points': q.points, 'tris': q.tris[(q.points[q.tris][:, :, 1] > low).all(1)]})() for q in parts]
        r = wear.rays(self.c, d.reshape(-1, 3), near).reshape(a.shape)
        r[r == 0] = np.median(r[r > 0])
        for _ in range(soft):
            r = np.maximum(r, (np.roll(r, 1, 0) + np.roll(r, -1, 0) + 2 * r) / 4)
            r[:, 1:-1] = np.maximum(r[:, 1:-1], (r[:, :-2] + r[:, 2:] + 2 * r[:, 1:-1]) / 4)
        pts = d * r[..., None]
        du = np.roll(pts, -1, 0) - np.roll(pts, 1, 0)
        dv = np.gradient(pts, axis=1)
        n = np.cross(dv, du)
        n = unit(n * np.sign((n * d).sum(-1, keepdims=True)))
        n = unit(unit(n + 1e-9) + 0.6 * d)
        close = lambda x: np.concatenate([x, x[:1]], 0)
        self.r = RegularGridInterpolator((self.az, self.el), close(r), bounds_error=False, fill_value=None)
        self.n = RegularGridInterpolator((self.az, self.el), close(n), bounds_error=False, fill_value=None)

    def polar(self, q):
        v = q - self.c
        far = np.linalg.norm(v, axis=-1)
        u = v / np.maximum(far, 1e-9)[..., None]
        return np.stack([np.arctan2(u[..., 0], u[..., 2]), np.arcsin(u[..., 1].clip(-1, 1)).clip(-1.55, 1.55)], -1), u, far

    def out(self, q):
        """How far off the surface places are, the way out, and the surface's own direction there."""
        a, u, far = self.polar(q)
        return far - self.r(a), u, unit(self.n(a))


def strand_sheet(size=(1024, 512), columns=8, seed=3, tip=0.5, count=46, wave=0.012):
    """Locks side by side, root at the top, each a few dozen single hairs that end where they like. Grey: each card has its own colour."""
    k = 3
    w, h = size[0] * k, size[1] * k
    lum, alpha = Image.new('L', (w, h), 128), Image.new('L', (w, h), 0)
    dl, da = ImageDraw.Draw(lum), ImageDraw.Draw(alpha)
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, 30)
    step = w / columns
    for c in range(columns):
        full = 0.25 + 0.75 * (c % 4) / 3  # from wispy to full
        n = int(count * (0.45 + 0.9 * full))
        for i in range(n):
            x0 = 0.5 + np.clip(r.normal(0, 0.2), -0.4, 0.4)
            x1 = 0.5 + (x0 - 0.5) * (0.25 + 0.75 * r.random()) + r.normal(0, 0.035)
            end = 1 - tip * r.random() ** 1.6 * (1.25 - full * 0.5)
            start = 0.05 * r.random() ** 2
            x = x0 + (x1 - x0) * t ** 1.5 + wave * np.sin(t * (5 + 4 * r.random()) + r.random() * 6) * t
            pts = [((c + np.clip(a, 0.03, 0.97)) * step, (start + b * (end - start)) * (h - 6)) for a, b in zip(x, t)]
            g = int(np.clip(128 + 80 * (r.random() * (0.35 + 0.65 * i / n)) - 38 * (1 - i / n), 70, 235))
            thick = int(k * (1.3 + 2.0 * r.random()))
            dl.line(pts, fill=g, width=thick + 2, joint='curve')
            cut = int(len(pts) * 0.72)
            da.line(pts[:cut + 1], fill=255, width=thick, joint='curve')
            da.line(pts[cut:], fill=255, width=max(1, int(thick * 0.6)), joint='curve')
    a = np.asarray(alpha.resize(size, Image.LANCZOS)).astype(float)
    l = np.asarray(lum.resize(size, Image.LANCZOS)).astype(float)
    l3 = paint.spread(np.repeat(l[..., None], 3, 2), a > 90, 4)
    return paint.image(np.dstack([l3, a]))


_sheet = {}


def hair_look():
    if not _sheet:
        _sheet['hair'] = {'name': 'hair', 'colour': strand_sheet(), 'quality': 80}
    return _sheet['hair']


def lay(p, skull, roots, field, length, lift, width, root_colour, tip_colour, r, segs=7, bump=0.0, cling=0.0, roll=0.3, taper=0.35, loose=None, stiff=0.0, columns=(0, 8), name='hair', jitter=0.1):
    """Lays ribbons of hair from `roots` along a field of directions, over the surface and never into it. `field(at, t, n)` gives a
    direction for each ribbon; `length`, `lift` (how high it lies) and `width` are one number each, or one for each ribbon."""
    n = len(roots)
    length, lift, width = (np.broadcast_to(np.asarray(a, float), n) for a in (length, lift, width))
    line = np.zeros((n, segs + 1, 3))
    norm = np.zeros((n, segs + 1, 3))
    _, u, m = skull.out(roots)
    at = roots.copy()
    line[:, 0], norm[:, 0] = at, m
    stray = r.normal(0, jitter, (n, 3))
    before = None
    for k in range(1, segs + 1):
        t = k / segs
        d = unit(field(at, t, m) + stray)
        if before is not None:
            d = unit(d * (1 - stiff) + before * stiff)
        nxt = at + d * (length / segs)[:, None]
        off, u, m = skull.out(nxt)
        up = lift * smooth(t, 0, 0.28) + bump * lift * np.sin(np.pi * min(1, t * 1.1)) + 0.012
        gap = np.where(off < up, up, off * (1 - cling) + up * cling)
        nxt = nxt + u * (gap - off)[:, None]
        before = unit(nxt - at)
        at = nxt
        line[:, k], norm[:, k] = at, m
    for _ in range(4):
        line[:, 1:-1] = (line[:, :-2] + 2 * line[:, 1:-1] + line[:, 2:]) / 4
    way = unit(np.gradient(line, axis=1))
    across = unit(np.cross(way, norm))
    face_ = np.cross(across, way)
    a = r.normal(0, roll, n)[:, None, None]
    side = across * np.cos(a) + face_ * np.sin(a)
    t = np.linspace(0, 1, segs + 1)
    w = width[:, None] * (0.12 + 0.88 * np.sin(np.pi * np.clip(t * 0.97 + 0.03, 0, 1)) ** 0.6)[None] * (1 - taper * t[None] ** 3)
    col = r.integers(*columns, n)
    flip = r.choice([-1, 1], n)
    pts = np.stack([line - side * w[..., None] / 2, line + side * w[..., None] / 2], 2).reshape(-1, 3)
    uv = np.zeros((n, segs + 1, 2, 2))
    uv[..., 0] = (col[:, None, None] + 0.5 + flip[:, None, None] * np.array([-0.47, 0.47])) / 8
    uv[..., 1] = (0.01 + 0.98 * t)[None, :, None]
    ns = np.stack([unit(norm - side * 0.55), unit(norm + side * 0.55)], 2).reshape(-1, 3)
    faces = []
    for i in range(n):
        k = i * (segs + 1) * 2
        faces += [[(k + 2 * j + x, k + 2 * j + x) for x in (0, 2, 3, 1)] for j in range(segs)]
    c = root_colour[:, None] * (1 - smooth(t, 0.05, 0.75))[None, :, None] + tip_colour[:, None] * smooth(t, 0.05, 0.75)[None, :, None]
    c = np.repeat(c[:, :, None], 2, 2).reshape(-1, 3) / 255
    weights = loose(pts) if loose else None
    if weights is None:
        weights = np.zeros((len(pts), len(p.rig.names)))
        weights[:, p.rig.index['head']] = 1
    q = Part(name, pts, faces, uv.reshape(-1, 2), weights, hair_look(), tint=c, normal=ns)
    q.comb = np.c_[np.repeat(way[:, :, None], 2, 2).reshape(-1, 3), np.tile(np.repeat(t, 2), n)]
    p.parts.append(q)
    return q


def roots_on(p, skin, share, count, r):
    """Places on the skin, more where `share` is more."""
    tri = skin.points[skin.tris]
    k = share[skin.tris].mean(1) * np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    pick = r.choice(len(tri), count, p=k / k.sum())
    b = r.dirichlet([1, 1, 1], count)
    return (tri[pick] * b[..., None]).sum(1)


def hanging(p, low=0.35):
    """Weights for hair that is long enough to lie on the shoulders: the head lets go of it lower down."""
    chin, neck = joint(p, 'head')[1] - 0.35, joint(p, 'neck01')[1]

    def put(q):
        w = np.zeros((len(q), len(p.rig.names)))
        k = smooth(chin - q[:, 1], 0, chin - neck + 0.1)
        w[:, p.rig.index['head']] = 1 - k
        w[:, p.rig.index['neck01']] = k * (1 - k) * 1.0
        w[:, p.rig.index['spine01']] = k * k
        return w / w.sum(1, keepdims=True)
    return put


# ---- ears

def ears(p, skin, coat, look, skin_rgb, tall=1.05, wide_=0.42, az=1.12, el=0.82, out=0.5, turn=0.5, tuft=1.0, seed=3, pale=0xd8c4ac, fur=0.06):
    """Two large ears: a shell of skin that stands up out of the head, furred behind and at the rim, bare and veined
    inside, with long pale hair that grows across the opening."""
    z_ = p.head_size
    skull = Skull(p, [skin])
    r = np.random.default_rng(seed)
    rows, cols = 15, 15
    v, u = np.linspace(0, 1, rows), np.linspace(-1, 1, cols)
    for side, s in (('L', 1), ('R', -1)):
        d = np.array([s * np.sin(az) * np.cos(el), np.sin(el), np.cos(az) * np.cos(el)])
        base = skull.c + d * skull.r(np.array([[np.arctan2(d[0], d[2]), el]]))[0]
        up = unit(np.array([s * out, 1.0, -0.06]))
        front = np.array([s * np.sin(turn), 0.1, np.cos(turn)])
        front = unit(front - up * (front @ up))
        across = np.cross(up, front) * s  # towards the outside
        if across[0] * s < 0:
            across = -across
        H, W = tall * z_, wide_ * z_
        grid = np.zeros((2, rows, cols, 3))
        for i, h in enumerate(v):
            half = W * max(1 - h ** 1.45, 0) ** 0.8 * (1 + 0.05 * np.sin(np.pi * min(1, h * 1.3)))
            half = max(half, 0.012)
            fan = np.radians(118 - 62 * h ** 0.8)
            R = half / np.sin(min(fan, np.pi / 2))
            mid = base + up * H * h - front * (0.05 + 0.1 * h * h) * z_ + across * (0.05 * np.sin(np.pi * h) + 0.04 * h) * z_
            a = u * fan
            # The outer side is a little longer than the inner one, as the shell turns.
            pts = mid + across * (R * np.sin(a))[:, None] + front * (R * (1 - np.cos(a)) * 0.95)[:, None] - front * 0.2 * W
            pts = pts - up * (0.16 * W * np.abs(u[:, None]) ** 2 * (1 - h))
            thick = 0.055 * (1 - 0.6 * h) * z_
            inward = unit(mid + front * R * 0.95 - front * 0.2 * W - pts)
            edge = (1 - np.abs(u[:, None]) ** 6)
            grid[0, i] = pts
            grid[1, i] = pts + inward * thick * edge
        # It grows out of the head: the foot spreads and dives under the skin.
        for g in range(2):
            for i, h in enumerate(v):
                k = smooth(0.42 - h, 0, 0.42)
                if k <= 0:
                    continue
                off, w, _ = skull.out(grid[g, i])
                flare = unit(grid[g, i] - (base + up * H * h)) * (0.14 * k ** 2 if g == 0 else 0.02 * k) * z_
                grid[g, i] += flare
                off, w, _ = skull.out(grid[g, i])
                want = off * (1 - k ** 2) + (-0.05) * k ** 2
                grid[g, i] += w * (want - off)[:, None]
        p.spots[f'ear{side}'] = base + up * 0.02
        weight = np.zeros((rows * cols, len(p.rig.names) + len(EXTRA)))
        k = smooth(np.repeat(v, cols), 0.02, 0.34)
        weight[:, bone(p, f'ear{side}')], weight[:, bone(p, 'head')] = k, 1 - k
        quads = lambda flip: [[(x, x) for x in ((i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j)[::-1 if flip else 1])] for i in range(rows - 1) for j in range(cols - 1)]
        U, V = np.meshgrid(u * s, v)
        for g, inner in ((0, False), (1, True)):
            pts = grid[g].reshape(-1, 3)
            f = quads(False)
            tri = np.array([[c[0] for c in t] for t in [(q[0], q[1], q[2]) for q in f]])
            n = normals(pts, tri)
            out_ = grid[0].reshape(-1, 3) - grid[1].reshape(-1, 3)
            if (n * out_).sum() * (1 if not inner else -1) < 0:
                f = quads(True)
            uv = np.stack([0.5 + U * 0.5, 1 - V], -1).reshape(-1, 2)
            if inner:
                q = Part('ears', pts, f, uv, weight, {'name': 'ear', 'colour': inner_ear(skin_rgb, pale)})
                p.parts.append(q)
                inside = q
                continue
            q = Part('fur', pts, f, uv, weight, look, tint=coat(np.stack([U, V, U * 0], -1).reshape(-1, 3), 'ear') / 255)
            way = unit(up + 0.25 * across * U.reshape(-1, 1) * s)
            way = unit(way - q.normal * (way * q.normal).sum(1, keepdims=True))
            long = fur * (1.5 - 1.0 * V.reshape(-1)) * (1 - 0.35 * np.abs(U.reshape(-1)) ** 4)
            q.comb = np.c_[way, long / 0.2]
            q.uv = q.uv * 0 + 2  # furred all over: see life-look.ts
            q.grain = np.stack([U * W * 1.6, V * H], -1).reshape(-1, 2)
            p.parts.append(q)
        # Hair across the opening, from the edge that is nearer the middle of the head, and some from the other.
        put = []
        for side_, n, far in ((-1, int(46 * tuft), 1.0), (1, int(16 * tuft), 0.7)):
            for _ in range(n):
                h = 0.04 + (0.5 if side_ < 0 else 0.2) * r.random() ** 1.3
                i, j = h * (rows - 1), (side_ * (0.95 - 0.3 * r.random()) + 1) / 2 * (cols - 1)
                a = grid[1, int(i), int(round(j))] * (1 - i % 1) + grid[1, min(int(i) + 1, rows - 1), int(round(j))] * (i % 1)
                to = unit(across * -side_ * (0.3 + 0.35 * r.random() + (0.5 if side_ > 0 else 0)) + up * (0.9 + 0.5 * r.random()) + front * (0.3 * r.random() + 0.05))
                put.append((a, to, (0.38 + 0.3 * r.random()) * far * z_ * (1 - 0.35 * h)))
        ribbons(p, put, 0.075 * z_, pale, f'ear{side}', r, front, columns=(0, 7))
        # A small tuft at the tip.
        c = coat(np.array([[0.95, 0.9, 0.0]]), 'ear')[0]
        put = [(grid[0, -2, cols // 2] + across * r.normal(0, 0.02), unit(up + across * (0.25 + 0.15 * r.normal()) + r.normal(0, 0.1, 3)), (0.1 + 0.1 * r.random()) * z_) for _ in range(int(7 * tuft))]
        ribbons(p, put, 0.05 * z_, c, f'ear{side}', r, front, bend=0.05)


def ribbons(p, put, width, colour, to, r, facing, bend=0.25, name='hair', columns=(0, 8), rows=(0, 0.35, 0.7, 1), facings=None):
    """A few loose ribbons of hair: each a start, a direction and a length."""
    pts, uv, faces, ns, comb, tint = [], [], [], [], [], []
    c = rgb(colour) if np.isscalar(colour) else np.asarray(colour)
    for i, (a, d, l) in enumerate(put):
        to_ = facing if facings is None else facings[i]
        side = unit(np.cross(d, to_ + r.normal(0, 0.35, 3)))
        n = unit(np.cross(side, d))
        n = n * np.sign(n @ to_)
        k, col = len(pts), r.integers(*columns)
        shade = 0.85 + 0.3 * r.random()
        for t in rows:
            m = a + d * l * t + n * bend * l * t * (1 - t) + np.array([0, -0.12, 0]) * l * t * t
            for s in (-1, 1):
                pts.append(m + side * s * width / 2 * (1 - 0.3 * t))
                uv.append([(col + 0.5 + s * 0.47) / 8, 0.01 + 0.98 * t])
                ns.append(unit(n + side * s * 0.4))
                comb.append([*d, t])
                tint.append(c * shade / 255)
        faces += [[(k + 2 * j + x, k + 2 * j + x) for x in (0, 2, 3, 1)] for j in range(len(rows) - 1)]
    w = np.zeros((len(pts), len(p.rig.names) + len(EXTRA)))
    w[:, bone(p, to)] = 1
    q = Part(name, np.array(pts), faces, np.array(uv), w, hair_look(), tint=np.array(tint), normal=np.array(ns))
    q.comb = np.array(comb)
    q.open = 0.75  # light gets at it from all sides
    p.parts.append(q)
    return q


def inner_ear(tone, pale, size=256):
    """Thin warm skin with a few veins, folds near the foot, and fur that comes in over the edge."""
    y, x = np.mgrid[0:size, 0:size] / size
    u, v = x * 2 - 1, 1 - y
    q = np.stack([u, v * 1.6, u * 0], -1)
    c = np.broadcast_to(rgb(tone), q.shape) * (1 + 0.06 * noise3(q, 6, 71))[..., None]
    vein = np.exp(-((np.abs(np.sin(u * 5 * (1.1 - v) * 1.4 + 0.6 * noise3(q, 2.4, 72)))) / 0.07) ** 2) * smooth(v, 0.15, 0.4) * smooth(0.95 - v, 0, 0.3)
    c = c * (1 - 0.13 * vein[..., None] * np.array([0.5, 1, 1]))
    c = c * (1 - 0.45 * smooth(0.42 - v, 0, 0.42))[..., None]
    edge = smooth(np.abs(u) + 0.14 * noise3(q, [22, 5, 1], 73), 0.55, 0.92)
    c = mix(c, rgb(pale) * 0.9 * (1 + 0.15 * noise3(q, [40, 8, 1], 74))[..., None], edge * 0.8)
    return paint.image(c)


# ---- the tail

def tail(p, coat, look, long=8.2, thick=0.34, fluff=0.11, height=0.5, back=None, bush=1.0):
    """A strong tail on a string of bones: out from the back just under the belt, down, and up again at its end."""
    z_ = p.head_size if p.head_size < 0.95 else 1.0
    at = np.array([0, joint(p, 'spine05')[1] + height, back + 0.18])
    n = 56
    s = np.linspace(0, 1, n)
    pitch = np.radians(np.interp(s, [0, 0.07, 0.2, 0.35, 0.55, 0.72, 0.88, 1], [-22, -40, -68, -80, -78, -52, -8, 38]))
    for _ in range(6):
        pitch[1:-1] = (pitch[:-2] + 2 * pitch[1:-1] + pitch[2:]) / 4
    step = long / (n - 1)
    way = np.stack([0.06 * np.sin(s * 5), np.sin(pitch), -np.cos(pitch)], 1)
    line = at + np.r_[np.zeros((1, 3)), np.cumsum(unit(way)[:-1] * step, 0)]
    r_ = thick * np.interp(s, [0, 0.1, 0.3, 0.6, 0.85, 0.95, 0.985, 1], [1.0, 1.0, 0.98, 0.9 * bush, 0.82 * bush, 0.6 * bush, 0.35, 0.05])
    sides = 14
    pts, faces, uv = wear.tube(line, r_, sides, tile=1)
    k = np.repeat(s, sides + 1)
    a = np.tile(np.arange(sides + 1) / sides * 2 * np.pi, n)
    # 0 is under the tail.
    out = pts - np.repeat(line, sides + 1, 0)
    w3 = unit(np.repeat(np.gradient(line, axis=0), sides + 1, 0))
    top = unit(np.cross(np.cross(w3, [0.0, 0.8, -0.6]), w3))
    a0 = np.arctan2((out * np.cross(w3, top)).sum(1), -(out * top).sum(1))
    places = at + np.concatenate([np.zeros((1, 3)), np.cumsum(unit(way)[:-1] * step, 0)])
    for i in range(TAIL):
        p.spots[f'tail{i + 1}'] = places[int(round(i / TAIL * (n - 1)))] if i else places[2]
    w = np.zeros((len(pts), len(p.rig.names) + len(EXTRA)))
    f = k * TAIL - 0.5
    lo = np.clip(np.floor(f), 0, TAIL - 1).astype(int)
    hi = np.clip(lo + 1, 0, TAIL - 1)
    m = smooth(np.clip(f - lo, 0, 1), 0, 1)
    first = bone(p, 'tail1')
    np.add.at(w, (np.arange(len(pts)), first + lo), 1 - m)
    np.add.at(w, (np.arange(len(pts)), first + hi), m)
    h = smooth(0.035 - k, 0, 0.03)
    w *= (1 - h)[:, None]
    w[:, bone(p, 'root')] += h
    q = Part('fur', pts, faces, uv * 0 + 2, w, look, tint=coat(np.stack([a0, k, k * 0], 1), 'tail') / 255)
    comb = unit(w3 + 0.1 * out)
    q.comb = np.c_[comb, np.interp(k, [0, 0.05, 0.3, 0.9, 0.97, 1], [0.05, 0.08, 1 * fluff, 1.25 * fluff * bush, 1.3 * fluff * bush, 0.1]) / 0.2]
    q.grain = np.stack([np.tile(np.arange(sides + 1) / sides * round(thick * 6.28 / 0.9 + 0.5) * 0.9, n), k * long], 1)
    q.line = line
    q.thick = r_
    p.parts.append(q)
    return q
