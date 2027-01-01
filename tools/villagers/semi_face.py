"""The head of a cat person in the `semi` style: a drawn face in the round. Shapes, eyes, lashes and painted skin."""
import numpy as np
from PIL import Image, ImageDraw

import mh
import paint
import wear
from make import Part, Person, islands
from paint import rgb
from wear import smooth


class SemiPerson(Person):
    """A person whose body is bent smoothly after the targets, with everything that is fitted to it and with what the face does."""

    def __init__(self, name, spec):
        super().__init__(name, spec)
        v = self.body
        self.flat_ears(v)
        joint = lambda b, end='head': self.rig.head(v, b, end)
        self.eye0 = joint('eye.L')
        self.mouth0 = (joint('oris05', 'tail') + joint('oris01', 'tail')) / 2
        self.neck0 = joint('neck01')
        self.chin0 = v[:13380][(np.abs(v[:13380, 0]) < 0.05) & (v[:13380, 2] > self.eye0[2] - 0.1) & (v[:13380, 1] > self.neck0[1])][:, 1].min()
        # Lids as far open as these have further to go until they meet.
        up, low = (v[lid(self, u)] for u in (True, False))
        mid = lambda a: a[np.abs(a[:, 0] - self.eye0[0]) < 0.05].mean(0)[1]
        d = self.moved['blink']
        shut = mid(low) + mid_of(low, d[lid(self, False)], self.eye0) - mid(up) - mid_of(up, d[lid(self, True)], self.eye0)
        self.moved['blink'] = d * ((mid(up) - mid(low)) / (mid(up) - mid(low) + shut)) * 1.02
        before = {m: self.bend(v + d) for m, d in self.moved.items()}
        self.body = self.bend(v)
        self.moved = {m: b - self.body for m, b in before.items()}
        self.smooth_cheeks()
        self.pose = self.hands(self.stand())
        self.posed, self.turned = mh.skin(self.body, self.rig.weights, self.pose)

    def smooth_cheeks(self):
        """A drawn face has no folds: cheeks, brow and chin are evened out, and so is what they do when the face moves."""
        points, _, faces, groups = mh.base()
        body = [f for f, g in zip(faces, groups) if g == 'body']
        v = self.body
        at = lambda q: self.bend(np.array([q]))[0]
        eye, mouth, neck = at(self.eye0), at(self.mouth0), self.neck0
        q = v[:13380]
        x = np.abs(q[:, 0])
        keep = np.maximum.reduce([
            1 - smooth(np.hypot((x - eye[0]) / 1.25, q[:, 1] - eye[1]), 0.17, 0.27),
            1 - smooth(np.hypot(x / 1.5, (q[:, 1] - mouth[1]) / 0.95), 0.13, 0.22),
            1 - smooth(np.hypot(x / 0.9, (q[:, 1] - mouth[1] - 0.32) / 0.9), 0.12, 0.24),
            1 - smooth(q[:, 2], eye[2] - 0.75, eye[2] - 0.45), 1 - smooth(q[:, 1], mouth[1] - 0.75, mouth[1] - 0.45)])
        free = np.clip(1 - keep, 0, 1)[:, None]
        e = np.array([(f[i][0], f[(i + 1) % len(f)][0]) for f in body for i in range(len(f))])
        e = np.unique(np.r_[e, e[:, ::-1]], axis=0)
        count = np.maximum(np.bincount(e[:, 0], minlength=13380), 1)[:, None]

        def soft(w, rounds):
            a = w[:13380]
            for _ in range(rounds):
                s = np.zeros_like(a)
                np.add.at(s, e[:, 0], a[e[:, 1]])
                a = a + (s / count - a) * 0.6 * free
            w[:13380] = a
        soft(v, self.spec['face'].get('even', 14))
        for d in self.moved.values():
            soft(d, 24)

    def hands(self, pose):
        """Turns the hands so that the palms face the body, with half of the lower arm."""
        a = self.spec.get('palm', 50)
        out = pose.copy()
        for s, side in ((1, 'L'), (-1, 'R')):
            place = lambda b: (pose[self.rig.index[b]] @ np.append(self.rig.head(self.body, b), 1))[:3]
            wrist, elbow = place(f'wrist.{side}'), place(f'lowerarm01.{side}')
            for b in self.rig.names:
                up, share = b, 0
                while up and not share:
                    share = {f'wrist.{side}': 1, f'lowerarm02.{side}': 0.5}.get(up, 0)
                    up = self.rig.parent(up)
                if share:
                    r = np.eye(4)
                    r[:3, :3] = mh.turn(wrist - elbow, s * a * share)
                    r[:3, 3] = wrist - r[:3, :3] @ wrist
                    out[self.rig.index[b]] = r @ pose[self.rig.index[b]]
        return out

    def flat_ears(self, v):
        """No ears at the sides of the head: the skin there is drawn tight, like a sheet of rubber over the hole."""
        points, _, faces, groups = mh.base()
        body = [f for f, g in zip(faces, groups) if g == 'body']
        ear = np.zeros(len(points), bool)
        for s in 'lr':
            for t in ('ear-scale-incr', 'ear-wing-incr', 'ear-trans-up', 'ear-lobe-incr', 'ear-scale-depth-incr'):
                at, by = mh.target(f'ears/{s}-{t}')
                ear[at[np.linalg.norm(by, axis=1) > 0.004]] = True
        ear[13380:] = False
        edges = np.array([(f[i][0], f[(i + 1) % len(f)][0]) for f in body for i in range(len(f))])
        edges = np.unique(np.r_[edges, edges[:, ::-1]], axis=0)
        edges = edges[ear[edges[:, 0]]]
        count = np.bincount(edges[:, 0], minlength=len(v))[:, None]
        for w in [v, *self.moved.values()]:
            for _ in range(900):
                s = np.zeros_like(w)
                np.add.at(s, edges[:, 0], w[edges[:, 1]])
                w[ear] = (s[ear] / count[ear])

    def bend(self, q):
        """Where a point of the plain head goes. Everything here is smooth, so nothing tears."""
        f = self.spec['face']
        eye, mouth, chin = self.eye0, self.mouth0, self.chin0
        out = q.copy()
        # The lids go apart and the corners out, by no more than this, and what is round them makes room.
        wide, high = f.get('open', (0.11, 0.088))
        near = [1 - smooth(np.linalg.norm((q - eye * [s, 1, 1]) * [1, 1, 0.8], axis=1), 0.17, 0.7) for s in (1, -1)]
        for s, w in zip((1, -1), near):
            r = q - eye * [s, 1, 1]
            w = w / np.maximum(1, near[0] + near[1])
            out[:, 0] += w * (wide * np.tanh(r[:, 0] / 0.12) + s * f.get('apart', 0.035))
            out[:, 1] += w * (high * np.tanh(r[:, 1] / 0.05) + f.get('slant', 0.1) * np.clip(r[:, 0] * s, -0.2, 0.2) + f.get('eye_down', -0.05))
            out[:, 2] -= w * f.get('eye_in', 0.0)
        front = smooth(q[:, 2], -0.1, 0.7)
        # Narrower from the cheekbones down to a small chin.
        k = (eye[1] - q[:, 1]) / (eye[1] - chin)
        t = smooth(k, f.get('from', 0.42), 1.02) * (1 - smooth(chin - q[:, 1], 0.0, 0.35))
        out[:, 0] *= 1 - f.get('jaw', 0.2) * t * front
        # Full cheeks, lower and softer than a grown person's.
        x = np.abs(q[:, 0])
        full = np.exp(-(((x - 0.5) / 0.3) ** 2 + ((k - 0.56) / 0.3) ** 2)) * smooth(q[:, 2], eye[2] - 0.75, eye[2] - 0.25)
        out[:, 0] += np.sign(q[:, 0]) * full * f.get('cheeks', 0.05)
        out[:, 2] += full * f.get('cheeks', 0.05) * 0.9
        # A small chin that comes forward under a small mouth.
        out[:, 2] += f.get('chin', 0.07) * np.exp(-((x / 0.3) ** 2 + ((q[:, 1] - chin - 0.1) / 0.2) ** 2)) * smooth(q[:, 2], eye[2] - 0.3, eye[2])
        # A short lower face: everything under the eyes comes up a little.
        out[:, 1] += f.get('short', 0.11) * np.maximum(0, eye[1] - 0.2 - np.maximum(q[:, 1], chin - 0.1)) * front * (1 - smooth(chin - q[:, 1], 0.0, 0.5))
        # A smaller, shorter mouth and nose, drawn a little into the face.
        r = q - mouth
        w = np.exp(-((r[:, 0] / 0.5) ** 2 + (r[:, 1] / 0.3) ** 2) ** 1.2) * front
        out[:, 0] -= r[:, 0] * w * (1 - f.get('mouth', 0.7))
        out[:, 1] -= r[:, 1] * w * (1 - f.get('lips', 0.5))
        nose = np.array([0, eye[1] * 0.55 + mouth[1] * 0.45, 0])
        r = q - nose
        w = np.exp(-((r[:, 0] / 0.34) ** 2 + (r[:, 1] / 0.36) ** 2)) * front
        out[:, 0] -= r[:, 0] * w * (1 - f.get('nose', 0.72))
        out[:, 2] -= np.maximum(0, q[:, 2] - eye[2] - 0.2) * w * (1 - f.get('nose_out', 0.8))
        # The whole head, from the neck up.
        big = f.get('head', 1.05)
        base = self.neck0 + [0, 0.35, 0.25]
        up = smooth(q[:, 1], base[1] - 0.25, base[1] + 0.35)[:, None]
        out += (out - base) * (big - 1) * up
        return np.where(q[:, 1:2] > base[1] - 0.3, out, q)


def even(p, part, rounds=26):
    """Light falls on a drawn face as on a simpler shape than it has: the way it faces is smoothed, lids and lips too: those are painted on."""
    e = np.concatenate([part.tris[:, [0, 1]], part.tris[:, [1, 2]], part.tris[:, [2, 0]]])
    e = np.unique(np.r_[e, e[:, ::-1]], axis=0)
    count = np.maximum(np.bincount(e[:, 0], minlength=len(part.points)), 1)[:, None]
    eye, m = wear.joint(p, 'eye.L'), mouth_at(p)
    q = part.points
    x = np.abs(q[:, 0])
    on = (q[:, 1] > eye[1] - 1.1).astype(float)[:, None]
    n = part.normal
    for _ in range(rounds):
        s = np.zeros_like(n)
        np.add.at(s, e[:, 0], n[e[:, 1]])
        n = n + (s / count - n) * 0.6 * on
        n = n / np.linalg.norm(n, axis=1, keepdims=True)
    # The front of the face is lit as if it were a plain round one, so that the shade is one clean shape.
    c = np.array([0, eye[1] - 0.1, eye[2] - 1.0])
    round_ = (q - c) * [1, 0.45, 1]
    round_ /= np.linalg.norm(round_, axis=1, keepdims=True)
    k = 0.66 * smooth(q[:, 2], eye[2] - 0.6, eye[2] - 0.1) * smooth(q[:, 1], m[1] - 0.45, m[1] - 0.2)
    # Round the mouth wholly so, or the crease beside it would be a line.
    k = k + (1 - k) * 0.97 * (1 - smooth(x, 0.35, 0.6)) * smooth(q[:, 1], m[1] - 0.4, m[1] - 0.2) * (1 - smooth(q[:, 1], m[1] + 0.05, m[1] + 0.13)) * smooth(q[:, 2], eye[2] - 0.5, eye[2] - 0.2)
    n = n * (1 - k[:, None]) + round_ * k[:, None]
    part.normal = n / np.linalg.norm(n, axis=1, keepdims=True)
    # The light on it doesn't change with lids and lips either: a shut eye is a line on a smooth face.
    part.still = True


# ---- skin

def bake(part, size, *values):
    """What `values` (numbers for each point) are at each dot of the part's picture, and which dots have some."""
    wide, tall = size
    data = np.concatenate([np.asarray(v, float).reshape(len(part.points), -1) for v in values], 1)
    out, good = np.zeros((tall, wide, data.shape[1])), np.zeros((tall, wide), bool)
    for corner in part.corners:
        t = part.uv[[c[1] for c in corner]] * [wide, tall] - 0.5
        a = data[[c[0] for c in corner]]
        x0, y0 = np.maximum(np.floor(t.min(0)).astype(int) - 2, 0)
        x1, y1 = np.ceil(t.max(0)).astype(int) + 3
        ys, xs = np.mgrid[y0:min(y1, tall), x0:min(x1, wide)]
        d = (t[1, 1] - t[2, 1]) * (t[0, 0] - t[2, 0]) + (t[2, 0] - t[1, 0]) * (t[0, 1] - t[2, 1])
        if abs(d) < 1e-9:
            continue
        u = ((t[1, 1] - t[2, 1]) * (xs - t[2, 0]) + (t[2, 0] - t[1, 0]) * (ys - t[2, 1])) / d
        v = ((t[2, 1] - t[0, 1]) * (xs - t[2, 0]) + (t[0, 0] - t[2, 0]) * (ys - t[2, 1])) / d
        w = 1 - u - v
        edge = 1.6 / np.sqrt(max(abs(d), 1.0))  # a little over the edge, so that no seam shows
        on = (u > -edge) & (v > -edge) & (w > -edge)
        new = on & ~good[ys, xs]
        sure = on & (u >= 0) & (v >= 0) & (w >= 0)
        new |= sure
        out[ys[new], xs[new]] = (u[..., None] * a[0] + v[..., None] * a[1] + w[..., None] * a[2])[new]
        good[ys[new], xs[new]] = True
    return out, good


def stroke(x, y, line, thick):
    """How much a brush stroke covers each place. `line` is points (x, y), `thick` half its width at each."""
    best = np.full(x.shape, 9.0)
    for (a, b), (r0, r1) in zip(zip(line[:-1], line[1:]), zip(thick[:-1], thick[1:])):
        d = b - a
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / max(d @ d, 1e-9), 0, 1)
        far = np.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1]) - (r0 + (r1 - r0) * t)
        best = np.minimum(best, far)
    return best


def curve(points, n=24):
    """A smooth line through a few points."""
    points = np.asarray(points, float)
    k = np.linspace(0, 1, len(points))
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(k, points, axis=0)(np.linspace(0, 1, n))


def mid_of(a, d, eye):
    return d[np.abs(a[:, 0] - eye[0]) < 0.05].mean(0)[1]


def lid(p, upper=True, side='l'):
    """The edge of an eyelid: points of the base mesh from the nose outwards."""
    points, _, faces, groups = mh.base()
    ids = np.unique([v for f, g in zip(faces, groups) if g == f'helper-{side}-eyelashes-{2 if upper else 1}' for v, _ in f])
    plain = points[ids] - p.rig.head(points, f'eye.{side.upper()}')
    x = plain[:, 0] * (1 if side == 'l' else -1)
    far = np.linalg.norm(plain, axis=1)
    keep = [i for i in range(len(ids)) if far[i] <= far[np.abs(x - x[i]) < 0.022].min() + 1e-6]
    return ids[sorted(keep, key=lambda i: x[i])]


def skin_paint(p, tone, look):
    """Clean skin in one tone, with a little of the real one's warmth, and lips, brows and lids painted on."""
    def put(part, atlas):
        size = (atlas.shape[1], atlas.shape[0])
        lips = np.zeros(13380)
        for t in ('mouth-upperlip-volume-incr', 'mouth-lowerlip-volume-incr'):
            at, by = mh.target(f'mouth/{t}')
            a = np.linalg.norm(by, axis=1)
            np.maximum.at(lips, at[at < 13380], (a / a.max())[at < 13380])
        bone = p.rig.weights
        tips = sum(bone[:, i] for i, b in enumerate(p.rig.names) if b.startswith('finger') and b[8] == '3')
        joints = sum(bone[:, i] for i, b in enumerate(p.rig.names) if b.startswith('finger') and b[8] in '12') * 0.5
        hand = sum(bone[:, i] for i, b in enumerate(p.rig.names) if b.startswith(('finger', 'wrist', 'metacarpal')))
        got, good = bake(part, size, part.points, lips[part.used], (tips + joints)[part.used], hand[part.used])
        q, lip, tip, hands = got[..., :3], got[..., 3], got[..., 4], got[..., 5]
        x, y, z = np.abs(q[..., 0]), q[..., 1], q[..., 2]
        sx = np.sign(q[..., 0])
        eye, m = wear.joint(p, 'eye.L'), mouth_at(p)
        low = paint.blur(np.where(good[..., None], atlas, atlas[good].mean(0)), 9)
        level = low / low[good].mean(0)
        level = np.clip(1 + (level - 1) * look.get('real', 0.16), 0.8, 1.15)
        c = np.ones_like(atlas) * rgb(tone) * (1 + (level - 1) * smooth(np.hypot(x - eye[0], y - eye[1]), 0.3, 0.5)[..., None])
        face = (hands < 0.5) & (y > eye[1] - 1.3) & (z > eye[2] - 0.8)

        def over(colour, much):
            nonlocal c
            much = np.clip(much, 0, 1)[..., None]
            c = c * (1 - much) + c * (np.asarray(colour) / 255) * much

        def cover(colour, much):
            nonlocal c
            much = np.clip(much, 0, 1)[..., None]
            c = c * (1 - much) + rgb(colour) * much
        g = lambda a, b, ra, rb: np.exp(-(((x - a) / ra) ** 2 + ((y - b) / rb) ** 2)) * face * (z > eye[2] - 0.75)
        blush = look.get('blush', (250, 178, 166))
        over(blush, 0.42 * look.get('rosy', 1) * g(eye[0] + 0.13, eye[1] - 0.3, 0.2, 0.13))
        over(blush, 0.2 * g(0, (eye[1] + m[1]) / 2 - 0.02, 0.09, 0.08) + 0.25 * g(0, m[1] - 0.33, 0.14, 0.07))
        over(blush, 0.75 * tip)
        # Shadow in the fold over the eye, and a warm edge below it.
        over(look.get('shade', (214, 150, 138)), 0.0 * x + 0.08 * g(eye[0] + 0.02, eye[1] - 0.17, 0.17, 0.045))
        over((226, 170, 158), 0.6 * np.exp(-((x / 0.5) ** 2 + ((y - m[1] + 0.52) / 0.12) ** 2)) * (hands < 0.5) * (z < eye[2] + 0.02))
        # Lips: full colour in the middle, soft at the edge.
        on = smooth(lip, 0.25, 0.6) * face
        cover(look.get('lips', 0xd98a80), on * 0.16)
        # One short line for a mouth, where the lips meet.
        half = look.get('smile', 0.12)
        gx, top, low_, _, _ = lip_line(p)
        meet = np.interp(np.linspace(0, half, 6), gx, (top[:, 1] + low_[:, 1]) / 2) - m[1]
        line = np.stack([np.linspace(0, half, 6), meet], 1)
        cover(0x8c4440, face * smooth(-stroke(x, y - m[1], line, np.array([0.009, 0.01, 0.01, 0.009, 0.006, 0.002])), -0.008, 0.005) * 0.9)
        # The inside of the lips, as a drawing has it: dark, with a darker line round it.
        deep = bake(part, size, inside(part, m))[0][..., 0]
        lower = smooth(bake(part, size, np.linalg.norm(part.morphs['jaw'], axis=1) > 0.15)[0][..., 0], 0.4, 0.6)
        over_ = y - np.interp(x, gx, (top[:, 1] + low_[:, 1]) / 2)
        cover(0x6b2a24, smooth(deep, 0.12, 0.2) * (1 - lower) * (1 - smooth(over_, 0.008, 0.018) * (1 - smooth(deep, 0.6, 0.9))))
        cover(0xa9584f, smooth(deep, 0.12, 0.2) * lower)
        cover(0xe08d86, smooth(deep, 0.5, 0.62) * lower * (1 - smooth(x, 0.07, 0.1)))
        # Brows: two tapering strokes, and a few hairs at the start.
        soft = 0.008
        b = look['brow']
        bx, by = eye[0], eye[1] + b.get('up', 0.34)
        line = curve([[bx - 0.17, by - 0.008 + b.get('sad', 0.0)], [bx - 0.02, by + 0.028], [bx + 0.14, by + b.get('arch', 0.045)], [bx + 0.29, by - 0.03]])
        k = np.linspace(0, 1, len(line))
        thick = b.get('thick', 0.021) * np.interp(k, [0, 0.1, 0.45, 1], [0.62, 0.95, 1, 0.12])
        cover(b['colour'], smooth(-stroke(x, y, line, thick) , -soft, soft) * face * 0.9)
        # The fold of the lid, and a dark edge along the lashes.
        for s, side in ((1, 'l'), (-1, 'r')):
            e = p.posed[lid(p, True, side)]
            n = [0, 0, 1]
            edge = curve(np.c_[np.abs(e[:, 0]), e[:, 1]], 30)
            k = np.linspace(0, 1, 30)
            here = face * (sx == s)
            cover(look.get('liner', 0x2c1a1a), here * smooth(-stroke(x, y, edge, np.full(30, 0.007)), -0.01, 0.006) * 0.85)
            e = p.posed[lid(p, False, side)]
            edge = curve(np.c_[np.abs(e[:, 0]), e[:, 1]], 30)
            over((150, 92, 88), here * smooth(-stroke(x, y, edge, 0.003 + 0.007 * k), -0.012, 0.004) * 0.7)
        for f in look.get('more', ()):
            c = f(c, x, y, z, face, eye, m, sx)
        # What is round each piece has its colour, so that no seam shows when the picture is made smaller.
        from scipy.ndimage import distance_transform_edt
        row, col = distance_transform_edt(~good, return_distances=False, return_indices=True)
        return c[row, col]
    return put


def inside(part, m):
    """1 at the points of the skin that the shut lips hide, 0 at the others."""
    q, t = part.points, part.tris
    some = np.nonzero((np.abs(q[:, 0]) < 0.45) & (np.abs(q[:, 1] - m[1]) < 0.5) & (q[:, 2] > m[2] - 1.1))[0]
    near = np.abs(q[t].mean(1) - m).max(1) < 0.7
    a, u, v = q[t[near, 0]], q[t[near, 1]] - q[t[near, 0]], q[t[near, 2]] - q[t[near, 0]]
    hidden = np.ones(len(some), bool)
    for way in ([0, 0, 1.0], [0, 0.5, 1], [0, -0.5, 1], [0.5, 0, 1], [-0.5, 0, 1]):
        h = np.cross(way, v)
        d = (u * h).sum(1)
        d = np.where(np.abs(d) < 1e-12, 1e-12, d)
        for i, o in enumerate(q[some]):
            if hidden[i]:
                s = o - a
                x = (s * h).sum(1) / d
                c = np.cross(s, u)
                y = c @ np.asarray(way) / d
                far = (v * c).sum(1) / d
                hidden[i] = ((x > 0) & (y > 0) & (x + y < 1) & (far > 0.004)).any()
    out = np.zeros(len(q))
    # Nostrils are hidden too.
    out[some[hidden & ((q[some, 1] < m[1] + 0.06) | (q[some, 2] < m[2] - 0.25))]] = 1
    return out


def lip_line(p, n=25):
    """Where the lips meet, from one corner to the other: how far to the side, the upper and the lower edge of what is to
    be seen between them, a little behind, and how far each goes as the mouth opens."""
    skin = next(q for q in p.parts if q.name == 'skin')
    m = mouth_at(p)
    q, jaw = skin.points - m, skin.morphs['jaw']
    x, hid = np.abs(q[:, 0]), inside(skin, m) > 0.5
    near = np.abs(q[:, 1]) < 0.16
    at = np.arange(0, 0.34, 0.02)
    rows = []
    for c in at:
        by = near & (np.abs(x - c) < 0.022)
        k = by & hid & (q[:, 2] > q[by & ~hid, 2].max() - 0.16) & (np.abs(q[:, 1]) < 0.06)
        if k.any():
            rows.append([c, q[k, 1].mean(), q[k, 2].mean()])
    rows = np.array(rows)
    far, sharp, drop, wide = p.spec['face'].get('sheet', (1.0, 0.8, 1.03, 1.0))
    end = (rows[-1, 0] + 0.005) * wide
    gx = np.linspace(-end, end, n)
    # Smooth, and the same on both sides.
    y, z = (np.polyval(np.polyfit(rows[:, 0] ** 2, rows[:, c], 2), np.minimum(gx ** 2, rows[-1, 0] ** 2)) for c in (1, 2))
    k = 1 - 0.6 * (gx / end) ** 4
    top = np.stack([m[0] + gx, m[1] + y + 0.03 * k, m[2] + z - 0.02], 1)
    low = np.stack([m[0] + gx, m[1] + y - 0.03 * k, m[2] + z - 0.035], 1)
    # The lower lip goes furthest in the middle, and the corners stay.
    lip = jaw[near & (x < 0.1)]
    most = lip[np.argmin(lip[:, 1])] * [0, drop, drop]
    return gx, top, low, np.zeros((n, 3)), np.clip(1 - (gx / end / far) ** 2, 0, 1)[:, None] ** sharp * most


def mouth_at(p):
    mouth = (p.rig.head(p.body, 'oris05', 'tail') + p.rig.head(p.body, 'oris01', 'tail')) / 2
    return (p.pose[p.rig.index['head']] @ np.append(mouth, 1))[:3]


# ---- eyes

def iris(size, colour, deep, light, shine=(-0.34, 0.4), slit=0.5, white=0xf3eeea):
    """One eye, drawn: the middle of the picture is the middle of the iris, and its edge is 80 degrees round the ball."""
    n = size
    y, x = np.mgrid[0:n, 0:n]
    x, y = (x + 0.5) / n * 2 - 1, 1 - (y + 0.5) / n * 2
    r0 = 0.6  # of the picture: how big the iris is
    r, a = np.hypot(x, y) / r0, np.arctan2(y, x)
    px = 2.2 / n / r0
    c = np.ones((n, n, 3)) * rgb(white)
    c *= 1 - 0.16 * smooth(np.hypot(x, y), 0.55, 1.0)[..., None] * [0.4, 1, 0.9]
    rng = np.random.default_rng(3)
    rays_ = sum(rng.random() * np.sin(a * k + rng.random() * 6.28) for k in (17, 23, 31, 43, 58)) / 2.5
    t = np.clip(0.5 - y / r0 * 0.62, 0, 1)[..., None]  # dark at the top, light at the bottom
    i = rgb(deep) * (1 - t) + rgb(colour) * t
    glow = np.clip(1 - np.hypot(x / r0 / 0.8, (y / r0 + 0.52) / 0.5), 0, 1)[..., None] ** 0.9
    i = i * (1 - glow) + rgb(light) * glow
    i = i * (1 + 0.16 * rays_ * smooth(r, 0.25, 0.6) * (1 - smooth(r, 0.8, 0.95)))[..., None]
    ring = smooth(r, 0.78, 0.97)[..., None]
    i = i * (1 - ring * 0.72)
    pupil = np.hypot(x / r0 / (0.4 * slit), y / r0 / 0.52)
    k = (1 - smooth(pupil, 1 - 0.14, 1 + 0.1))[..., None]
    i = i * (1 - k) + rgb(0x120c12) * k
    k = (1 - smooth(r, 1 - 2 * px, 1 + 2 * px))[..., None]
    c = c * (1 - k) + i * k
    # The upper lid's shadow.
    c *= 1 - 0.5 * smooth(y, 0.05, 0.42)[..., None] * [0.85, 0.95, 0.85]
    for sx, sy, big, much in ((*shine, 0.2, 1), (-shine[0] * 0.95, -shine[1] * 0.95, 0.1, 0.75)):
        k = (1 - smooth(np.hypot((x / r0 - sx) / big, (y / r0 - sy) / big / 1.25), 0.82, 1.1))[..., None] * much
        c = c * (1 - k) + 255 * k
    return c


def eyes(p, colour, deep, light, slit=0.5):
    """Balls made for these lids, which turn with the eyes' bones."""
    size = 384
    tex = np.concatenate([iris(size, colour, deep, light, slit=slit)] * 2, 1)
    rings, seg = 8, 20
    for k, s in enumerate((1, -1)):
        c = p.eye0 * [s, 1, 1]
        f = p.spec['face']
        size_ = np.array(f.get('ball', (1.72, 2.16, 1.0)))
        pts, uv, faces = [c + [0, 0, 0.149 * size_[2]]], [[0.25 + k * 0.5, 0.5]], []
        for i in range(1, rings + 1):
            th = np.radians(80) * i / rings
            for j in range(seg):
                a = 2 * np.pi * j / seg
                pts.append(c + 0.149 * np.array([np.sin(th) * np.cos(a), np.sin(th) * np.sin(a), np.cos(th)]) * size_)
                e = i / rings * 0.99
                uv.append([0.25 + k * 0.5 + np.cos(a) * e * 0.25, 0.5 - np.sin(a) * e * 0.5])
        at = lambda i, j: 1 + (i - 1) * seg + j % seg
        for j in range(seg):
            faces.append([(v, v) for v in (0, at(1, j), at(1, j + 1))])
            for i in range(1, rings):
                faces.append([(v, v) for v in (at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))])
        # It stays where the eyes went, and grows with their opening.
        pts = np.array(pts) + p.bend(c[None])[0] - c
        i = p.rig.index['head']
        pts = pts @ p.pose[i][:3, :3].T + p.pose[i][:3, 3]
        w = np.zeros((len(pts), len(p.rig.names)))
        w[:, p.rig.index[f'eye.{"L" if s > 0 else "R"}']] = 1
        look = p.parts[-1].look if k else {'name': 'eyes', 'colour': paint.image(tex)}
        p.parts.append(Part('eyes', pts, faces, np.array(uv), w, look))


def lash_picture(colour, kind='adult', size=512):
    """Upper lashes in the top half (from the nose on the left, roots at the bottom), lower ones in the other."""
    big = size * 2
    im = Image.new('L', (big, big), 0)
    d = ImageDraw.Draw(im)
    half = big // 2
    full = {'adult': 1.0, 'child': 0.85, 'boy': 0.62, 'man': 0.62}[kind]
    k = np.linspace(0, 1, 60)
    # A band that grows outwards and ends in a wing.
    band = half * (0.2 + 0.34 * k ** 1.2) * full
    line = [(a * big, half - 2 - b) for a, b in zip(k, band)]
    d.polygon([(0, half)] + line + [(big, half)], fill=255)
    rng = np.random.default_rng(8)
    for a, tall, lean in [(0.16, 0.24, 0.0), (0.27, 0.32, 0.01), (0.38, 0.4, 0.015), (0.5, 0.5, 0.025), (0.61, 0.6, 0.035), (0.72, 0.74, 0.05), (0.83, 0.88, 0.07), (0.93, 0.97, 0.07)]:
        w = 0.05 + 0.02 * a
        d.polygon([((a - w) * big, half - 1), ((a + w * 0.7) * big, half - 1), ((a + lean) * big, half - half * tall * full)], fill=255)
    for a in np.linspace(0.3, 0.95, 9 if kind in ('adult', 'child') else 5):
        w, tall = 0.012, 0.25 + 0.3 * a * rng.random()
        d.polygon([((a - w) * big, half + 8), ((a + w) * big, half + 8), ((a + 0.02) * big, half + 8 + half * tall * full)], fill=150)
    a = np.asarray(im.resize((size, size), Image.LANCZOS)).astype(float)
    return paint.image(np.dstack([np.ones((size, size, 3)) * rgb(colour), a]))


def lashes(p, colour=0x21151a, kind='adult', long=0.14):
    """A ribbon along each lid, which goes with the lid."""
    look = {'name': 'lashes', 'colour': lash_picture(colour, kind)}
    cols = 15
    for s, side in ((1, 'l'), (-1, 'r')):
        ball = wear.joint(p, f'eye.{side.upper()}')
        for upper in (True, False):
            ids = lid(p, upper, side)
            root = p.posed[ids]
            far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(root, axis=0), axis=1))]
            t = np.linspace(0, far[-1], cols)
            mix = lambda a: np.stack([np.interp(t, far, a[:, i]) for i in range(a.shape[1])], 1)
            at = mix(root)
            k = np.linspace(0, 1, cols)[:, None]
            # Out from the lid and, towards the temple, up and sideways.
            way = np.concatenate([s * (-0.1 + 0.95 * k ** 2), (0.95 - 0.1 * k) if upper else np.full_like(k, -0.8), 0.6 - 0.35 * k], 1)
            way /= np.linalg.norm(way, axis=1, keepdims=True)
            l = (long * (0.8 + 0.5 * k)) if upper else np.full_like(k, long * 0.45)
            n = at - ball
            n /= np.linalg.norm(n, axis=1, keepdims=True)
            pts = np.concatenate([at - way * 0.008 + n * 0.006, at + way * l * 0.5 + n * (0.012 if upper else 0.004), at + way * l + n * 0.02])
            v = [0.5, 0.25, 0.0] if upper else [0.505, 0.75, 1.0]
            uv = np.stack([np.tile(np.linspace(0.005, 0.995, cols), 3), np.repeat(v, cols)], 1)
            faces = []
            for r in range(2):
                for c in range(cols - 1):
                    f = [r * cols + c, r * cols + c + 1, (r + 1) * cols + c + 1, (r + 1) * cols + c]
                    faces.append([(i, i) for i in (f if (s > 0) == upper else f[::-1])])
            morphs = {}
            for m, d in p.moved.items():
                moved = mix(np.einsum('vij,vj->vi', p.turned[ids], d[ids]))
                morphs[m] = np.tile(moved, (3, 1))
                if m == 'blink' and upper:  # shut eyes have lashes that point down
                    down = np.concatenate([way * l * 0.0, way * l * 0.5 * [0, -1.5, 0], way * l * [0, -1.55, 0]])
                    morphs[m] = morphs[m] + down
            w = np.zeros((len(pts), len(p.rig.names)))
            w[:, p.rig.index['head']] = 1
            p.parts.append(Part('lashes', pts, faces, uv, w, look, morphs, normal=np.tile(n, (3, 1))))


def mouth(p):
    """Teeth as a drawing has them: one thin white band under the upper lip, with a cat's two small fangs, and behind them one
    smooth sheet with the dark and the tongue drawn on it, that the lower lip draws down as it goes."""
    i = p.rig.index['head']
    gx, top, low, up, down = lip_line(p)
    n = len(gx)
    gv = np.linspace(0, 1, 6)
    sheet = np.concatenate([top * (1 - v) + low * v for v in gv])
    f = [[(v, v) for v in (r * n + c, r * n + c + n, r * n + c + n + 1, r * n + c + 1)] for r in range(5) for c in range(n - 1)]
    ww = np.zeros((6 * n, len(p.rig.names)))
    ww[:, i] = 1
    goes = {k: np.zeros((6 * n, 3)) for k in p.moved}
    goes['jaw'] = np.concatenate([up * (1 - v) + down * v for v in gv])
    wide = np.stack([np.tile(gx / gx[-1] / 2 + 0.5, 6), np.repeat(gv, n)], 1)
    yy, xx = np.mgrid[0:128, 0:128] / 127.0
    pink = smooth(1 - np.hypot((xx - 0.5) / 0.27, (yy - 1.0) / 0.42), 0, 0.05)[..., None]
    groove = np.exp(-((xx - 0.5) / 0.018) ** 2)[..., None] * smooth(yy, 0.66, 0.8)[..., None] * 0.25
    drawn = rgb(0x6e2a25) * (1 - 0.25 * (1 - smooth(yy, 0.1, 0.5))[..., None])
    drawn = drawn * (1 - pink) + rgb(0xea9791) * (1 - groove * [0.3, 1, 1]) * pink
    p.parts.append(Part('tongue', sheet, f, wide, ww, {'name': 'tongue', 'colour': paint.image(drawn)}, goes))
    a = gx / gx[-1]
    tooth = [0, 0, 0.012]
    pts = np.concatenate([top * 0.45 + low * 0.55 + tooth, top + tooth])
    faces = [[(v, v) for v in (c, c + 1, c + n + 1, c + n)] for c in range(n - 1)]
    moves = {m: np.zeros((2 * n, 3)) for m in p.moved}
    # They come down from behind the lip as it opens, the fangs further.
    moves['jaw'] = np.concatenate([up, up])
    moves['jaw'][:n, 1] -= (0.045 + 0.06 * np.clip(1 - np.abs(np.abs(a) - 0.5) / 0.14, 0, 1)) * (1 - a ** 4)
    p.parts.append(Part('teeth', pts, faces, np.full((2 * n, 2), 0.5), ww[:2 * n], {'name': 'teeth', 'colour': paint.image(np.full((8, 8, 3), [250.0, 246, 240]))}, moves))
