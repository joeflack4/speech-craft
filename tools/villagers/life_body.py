"""The bodies of the lifelike cat people: a person of MakeHuman's with a cat's share in the face, no human ears, ears that
grow out of the skull, a tail, and more bones than the other villagers have, so that they can sit, curl up and dance.

Lengths are decimetres and people face +z, as in mh.py.
"""
import collections

import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as spl
from scipy.interpolate import RBFInterpolator
from scipy.sparse.csgraph import connected_components

import glb
import make
import mh
import wear
from make import Part, normals, triangles
from paint import rgb

TAIL = 9
ROUND = 8  # how many strings of bones a skirt hangs on
TAILS = [f'tail{i}' for i in range(1, TAIL + 1)]
SKIRTS = [f'hang{i}{k}' for i in range(ROUND) for k in 'ab']
EXTRA = ['earL', 'earR', *TAILS, *SKIRTS]

# The bones of the files, each with MakeHuman's bone it starts at. All others of his join the nearest of these above them.
BONES = [('hips', 'root', None), ('waist', 'spine04', 'hips'), ('belly', 'spine03', 'waist'), ('chest', 'spine02', 'belly'), ('upper', 'spine01', 'chest'), ('neck', 'neck01', 'upper'), ('head', 'head', 'neck')]
for s in 'LR':
    BONES += [(f'eye{s}', f'eye.{s}', 'head'), (f'clav{s}', f'clavicle.{s}', 'upper'), (f'arm{s}', f'upperarm01.{s}', f'clav{s}'), (f'fore{s}', f'lowerarm01.{s}', f'arm{s}'), (f'twist{s}', f'lowerarm02.{s}', f'fore{s}'),
              (f'hand{s}', f'wrist.{s}', f'twist{s}'), (f'fingers{s}', f'finger3-1.{s}', f'hand{s}'), (f'tips{s}', f'finger3-2.{s}', f'fingers{s}'), (f'thumb{s}', f'finger1-1.{s}', f'hand{s}'),
              (f'thigh{s}', f'upperleg01.{s}', 'hips'), (f'shin{s}', f'lowerleg01.{s}', f'thigh{s}'), (f'foot{s}', f'foot.{s}', f'shin{s}'), (f'toes{s}', f'toe3-1.{s}', f'foot{s}')]
# A joint that bends far has a bone between that turns half as much, or it would fold flat like a straw.
HALF = [(f'{name}{s}', f'{up}{s}' if up != 'hips' else up, f'{down}{s}') for s in 'LR' for name, up, down in (('knee', 'thigh', 'shin'), ('elbow', 'arm', 'fore'), ('groin', 'hips', 'thigh'), ('shoulder', 'clav', 'arm'))]


def noise3(q, cells, seed=0):
    """Smooth noise in space, from -1 to 1. `cells` is how many blotches there are to a decimetre, for each axis or all."""
    q = np.asarray(q, float) * cells + 1000.5
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        d = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        h = (i + d) @ np.array([73856093, 19349663, 83492791]) + seed * 7919
        h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
        h = ((h ^ (h >> 16)) & 0xFFFFFF) / 0xFFFFFF * 2 - 1
        out = out + h * np.where(d, f, 1 - f).prod(-1)
    return out


def raster(uv, values, shape):
    """Paints triangles into a picture: `uv` (n, 3, 2) in dots, `values` (n, 3, k). Gives the picture and where it is."""
    out = np.zeros(shape + (values.shape[2],))
    on = np.zeros(shape, bool)
    for t, v in zip(uv, values):
        lo = np.maximum(np.floor(t.min(0) - 1.5), 0).astype(int)
        hi = np.minimum(np.ceil(t.max(0) + 1.5), [shape[1] - 1, shape[0] - 1]).astype(int)
        if (hi < lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + 0.5, np.arange(lo[1], hi[1] + 1) + 0.5)
        (ax, ay), (bx, by), (cx, cy) = t
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-9:
            continue
        u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d
        w = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
        edge = 1.5 / max(np.sqrt(abs(d)), 1)  # a little over the edge
        m = (u >= -edge) & (w >= -edge) & (u + w <= 1 + edge)
        true = (u >= 0) & (w >= 0) & (u + w <= 1)
        m &= true | ~on[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
        view = (slice(lo[1], hi[1] + 1), slice(lo[0], hi[0] + 1))
        val = u[..., None] * v[0] + w[..., None] * v[1] + (1 - u - w)[..., None] * v[2]
        out[view][m] = val[m]
        on[view] |= true
    return out, on


def wide(p, w):
    """Weights with room for the bones that only these people have."""
    n = len(p.rig.names) + len(EXTRA)
    return w if w.shape[1] == n else np.hstack([w, np.zeros((len(w), n - w.shape[1]))])


def bone(p, name):
    return p.rig.index[name] if name in p.rig.index else len(p.rig.names) + EXTRA.index(name)


class Cat(make.Person):
    def __init__(self, name, spec):
        super().__init__(name, spec)
        self.smooth_ears()
        for f in spec.get('shape', ()):
            f(self, self.body)
        self.pose = self.stand()
        self.posed, self.turned = mh.skin(self.body, self.rig.weights, self.pose)
        self.head_size = (self.posed[:13380][:, 1].max() - wear.joint(self, 'eye.L')[1]) / 1.04  # 1 for a grown-up's
        self.k = (self.posed[:13380][:, 1].max() - self.posed[:13380][:, 1].min()) / 15.9  # how large somebody is beside a grown woman
        self.build = wear.joint(self, 'upperarm01.L')[0] / 1.51  # and how wide
        self.spots = {}  # where the bones of EXTRA start, as they stand
        self.mouth()

    def smooth_ears(self):
        """No human ears: their skin is drawn tight over the head instead."""
        points, _, faces, groups = mh.base()
        # The ear itself, and then a little round it.
        on = np.zeros(len(points))
        for s in 'lr':
            on[mh.target(f'ears/{s}-ear-flap-incr')[0]] = 1
        n = 13380
        edges = {(a, b) for f, g in zip(faces, groups) if g == 'body' for (a, _), (b, _) in zip(f, f[1:] + f[:1])}
        edges |= {(b, a) for a, b in edges}
        r, c = np.array([e for e in edges if max(e) < n]).T
        adj = sp.csr_matrix((np.ones(len(r)), (r, c)), (n, n))
        inside = on[:n] > 0
        for _ in range(3):
            inside = inside | (adj @ inside > 0)
        # What is cut off by that is the way into the ear.
        rest = np.nonzero(~inside)[0]
        _, part = connected_components(adj[rest][:, rest])
        sizes = np.bincount(part)
        inside[rest[(sizes[part] < 300) & (np.abs(self.body[rest, 0]) > 0.4) & (self.body[rest, 1] > 5.5)]] = True
        lap = sp.diags(1 / np.maximum(np.asarray(adj.sum(1)).ravel(), 1)) @ adj - sp.identity(n)
        i, o = np.nonzero(inside)[0], np.nonzero(~inside)[0]
        solve = spl.splu(lap[i][:, i].tocsc())
        for v in [self.body, *self.moved.values()]:
            v[i] = solve.solve(-np.asarray(lap[i][:, o] @ v[o]))
        # As full as the head is around it.
        for s in (1, -1):
            mine = i[self.body[i, 0] * s > 0]
            q = self.body[mine]
            ring = o[(self.body[o, 0] * s > 0.3) & (self.body[o, 1] > q[:, 1].min() - 0.25) & (self.body[o, 1] < q[:, 1].max() + 0.25) & (self.body[o, 2] > q[:, 2].min() - 0.25) & (self.body[o, 2] < q[:, 2].max() + 0.25)]
            ring = ring[(adj[ring] @ inside.astype(float) > 0) | (np.arange(len(ring)) % 3 == 0)]
            full = RBFInterpolator(self.body[ring][:, 1:], self.body[ring, 0], smoothing=0.002)
            high = wear.smooth(q[:, 1], q[:, 1].min() + 0.25, q[:, 1].min() + 0.6)
            self.body[mine, 0] += (full(q[:, 1:]) - q[:, 0]) * high
        wider = np.nonzero((adj @ (adj @ inside.astype(float)) > 0) & (self.body[:n, 2] < 0.9))[0]
        for _ in range(25):
            self.body[wider] += 0.5 * np.asarray(lap[wider] @ self.body[:n])
        self.was_ear = inside

    def mouth(self):
        """A mouth that opens as one does: an oval that narrows a little, with soft corners."""
        m = self.moved['jaw']
        eye, lips = self.rig.head(self.body, 'eye.L'), (self.rig.head(self.body, 'oris05', 'tail') + self.rig.head(self.body, 'oris01', 'tail')) / 2
        q = self.body - lips
        near = np.exp(-((q[:, 0] / 0.34) ** 2 + (q[:, 1] / 0.3) ** 2)) * (q[:, 2] > -0.5) * (np.arange(len(q)) < 13380)
        m[:, 0] -= q[:, 0] * near * self.spec.get('narrow', 0.16)

    # ---- what the clothes leave open

    def skin_part(self, hidden, extra, look):
        # Nothing was an ear: those faces stay, as they are the side of the head now.
        return super().skin_part(hidden, extra, look)

    def extra(self, name, points, faces, uv, weights, look, **more):
        p = Part(name, points, faces, uv, weights, look, **more)
        self.parts.append(p)
        return p

    # ---- writing it down

    def write(self, path):
        for p in self.parts:
            p.weights = wide(self, p.weights)
        top = self.posed[:13380][:, 1].max()
        ground = min(p.points[:, 1].min() for p in self.parts if not p.look['name'].startswith('fur'))
        size = self.spec['tall'] / (top - ground)
        place = lambda q: (q - [0, ground, 0]) * size * [-1, 1, -1]
        hips = (wear.joint(self, 'upperleg01.L') + wear.joint(self, 'upperleg01.R')) / 2
        shift = np.array([hips[0], 0, self.parts_middle()]) * size * [-1, 1, -1]
        origin = {old: new for new, old, _ in BONES}
        bones = [(new, up, place(wear.joint(self, old)) - shift) for new, old, up in BONES]
        at = {n: q for n, _, q in bones}
        bones += [(n, up, at[down]) for n, up, down in HALF]
        ups = {'earL': 'head', 'earR': 'head', 'tail1': 'hips', **{f'tail{i}': f'tail{i - 1}' for i in range(2, TAIL + 1)}, **{f'hang{i}a': 'hips' for i in range(ROUND)}, **{f'hang{i}b': f'hang{i}a' for i in range(ROUND)}}
        bones += [(n, ups[n], place(self.spots[n]) - shift) for n in EXTRA if n in self.spots]
        names = [b for b, _, _ in bones]
        owner = []
        for b in self.rig.names:
            while b not in origin:
                b = self.rig.parent(b)
            owner.append(names.index(origin[b]))
        owner += [names.index(n) if n in names else 0 for n in EXTRA]
        out = Glb({'id': self.name, 'height': self.spec['tall'], 'source': 'MakeHuman base mesh, targets and system assets, CC0 1.0'})
        out.skeleton(bones)
        count, looks, pictures = collections.Counter(), {}, {}

        def picture(look, k, q):
            if k not in look:
                return None
            if id(look[k]) not in pictures:
                pictures[id(look[k])] = out.image(look[k], q)
            return pictures[id(look[k])]
        for p in self.together():
            w = np.zeros((len(p.points), len(bones)))
            np.add.at(w.T, owner, p.weights.T)
            for n, up, down in HALF:
                a, b = w[:, names.index(up)], w[:, names.index(down)]
                both = np.minimum(a, b)
                w[:, names.index(n)] = both * 2
                w[:, names.index(up)], w[:, names.index(down)] = a - both, b - both
            order = np.argsort(-w, 1)[:, :4]
            w = np.take_along_axis(w, order, 1)
            w[w < 0.004] = 0
            w /= w.sum(1, keepdims=True)
            order[w == 0] = 0
            pairs, back = np.unique(np.array([c for t in p.corners for c in t]), axis=0, return_inverse=True)
            tris = back.reshape(-1, 3)
            at, tx = pairs[:, 0], pairs[:, 1]
            count[p.look['name']] += len(tris)
            n = p.normal * [-1, 1, -1]
            morphs = {}
            for m, d in (p.morphs or {}).items():
                bent = normals(p.points + d, p.tris) - normals(p.points, p.tris)
                bent[np.linalg.norm(d, axis=1) < 1e-4] *= 0
                morphs[m] = ((d * size * [-1, 1, -1])[at], (bent * [-1, 1, -1])[at])
            colour = np.c_[np.clip(p.tint, 0, 1) ** 2.2, p.shade][at]
            if p.look['name'] not in looks:
                looks[p.look['name']] = out.material(p.look['name'], picture(p.look, 'colour', p.look.get('quality', 86)), picture(p.look, 'normal', 80), p.look.get('extras'))
            comb = getattr(p, 'comb', None)
            grain = getattr(p, 'grain', None)
            out.mesh(p.name, looks[p.look['name']], (place(p.points) - shift)[at], n[at], p.uv[tx], tris, order[at], w[at], colour, morphs,
                     grain=None if grain is None else grain[tx], comb=None if comb is None else (comb * [-1, 1, -1, 1])[at])
        bytes_ = out.save(path)
        print(f'{self.name}: {bytes_ / 1e6:.2f} MB, {sum(count.values())} triangles, {len(bones)} bones, {dict(count)}')

    def together(self):
        """Parts that look alike are drawn as one, face or not when they are fur or cloth of one kind."""
        groups = collections.OrderedDict()
        for p in self.parts:
            groups.setdefault(p.look['name'], []).append(p)
        out = []
        for ps in groups.values():
            if len(ps) == 1:
                out.append(ps[0])
                continue
            faces, v, t = [], 0, 0
            for p in ps:
                faces += [[(a + v, b + t) for a, b in f] for f in p.faces]
                v, t = v + len(p.points), t + len(p.uv)
            q = Part(ps[0].name, *(np.concatenate([getattr(p, k) for p in ps]) if k != 'faces' else faces for k in ('points', 'faces', 'uv', 'weights')), ps[0].look, tint=np.concatenate([p.tint for p in ps]), normal=np.concatenate([p.normal for p in ps]))
            names = sorted({m for p in ps for m in p.morphs}, key=list(make.FACES).index)
            q.morphs = {m: np.concatenate([p.morphs.get(m, np.zeros_like(p.points)) for p in ps]) for m in names}
            q.shade = np.concatenate([p.shade for p in ps])
            for k, n in (('comb', 4), ('grain', 2)):
                if any(hasattr(p, k) for p in ps):
                    setattr(q, k, np.concatenate([getattr(p, k, np.zeros((len(p.points if k == 'comb' else p.uv), n))) for p in ps]))
            out.append(q)
        return out


class Glb(glb.Glb):
    """Two more things to a point: `grain`, its place on the cloth or the pelt in decimetres, and `comb`, the way its hair
    lies and how long it is (as a share of 0.2)."""

    def mesh(self, *rest, grain=None, comb=None):
        super().mesh(*rest)
        at = self.doc['meshes'][-1]['primitives'][0]['attributes']
        if grain is not None:
            at['TEXCOORD_1'] = self.accessor(grain, 'f4')
        if comb is not None:
            at['_COMB'] = self.accessor(np.round(np.clip(comb, -1, 1) * 127), 'i1', normalized=True)


# ---- a cat's share in the face

def bridge(much):
    """Broad and flat between the eyes, down to a short soft tip, as if the bones under it were a little a cat's."""
    def put(p, body):
        v = body
        eye = p.rig.head(v, 'eye.L')
        n = np.arange(len(v)) < 13380
        size = p.face_size
        v = v / size  # as on a grown-up's face
        eye = eye / size
        x, y = v[:, 0], v[:, 1] - eye[1]
        front = v[n & (np.abs(x) < 0.3) & (np.abs(y) < 0.1), 2].max()
        on = np.exp(-(((y + 0.12) / 0.34) ** 2)) * np.exp(-(x / 0.24) ** 4) * (v[:, 2] > eye[2] - 0.1) * n
        # The ridge goes back a little, and its sides come up to meet it.
        ridge = np.exp(-(x / 0.085) ** 2)
        body[:, 2] += size * much * on * (-0.055 * ridge + 0.055 * np.exp(-((np.abs(x) - 0.135) / 0.06) ** 2))
    return put


def muzzle(much):
    """The upper lip is a little full at both sides of a line that runs from nose to mouth."""
    def put(p, v):
        lips = (p.rig.head(v, 'oris05', 'tail') + p.rig.head(v, 'oris01', 'tail')) / 2
        size = p.face_size
        q = (v - lips) / size
        n = (np.arange(len(v)) < 13380) & (q[:, 2] > -0.4)
        pad = np.exp(-(((np.abs(q[:, 0]) - 0.15) / 0.11) ** 2 + ((q[:, 1] - 0.13) / 0.085) ** 2))
        line = np.exp(-((q[:, 0] / 0.03) ** 2 + ((q[:, 1] - 0.14) / 0.1) ** 2))
        v[:, 2] += size * n * much * (0.045 * pad - 0.02 * line)
    return put
