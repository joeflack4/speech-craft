"""Makes the realistic villagers of the test room: one .glb for each person in people.py.

    python tools/villagers/make.py [out folder] [id ...]

The source (MakeHuman's data and its system assets, CC0) is only read, from VILLAGER_SOURCE. Everybody is written with
their clothes on and with no body under them: only the head, the hands and what shows at a neckline or a rolled sleeve
are kept (see `seen`).
"""
import collections
import os
import sys
import zlib

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glb
import mh
import paint

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'packages', 'client', 'villagers-dev')

# The bones that are kept, each with MakeHuman's bone it starts at. All others join the nearest of these above them.
BONES = [('hips', 'root', None), ('waist', 'spine04', 'hips'), ('chest', 'spine02', 'waist'), ('neck', 'neck01', 'chest'), ('head', 'head', 'neck')]
for s, t in (('L', 'L'), ('R', 'R')):
    BONES += [(f'eye{s}', f'eye.{t}', 'head'), (f'clav{s}', f'clavicle.{t}', 'chest'), (f'arm{s}', f'upperarm01.{t}', f'clav{s}'), (f'fore{s}', f'lowerarm01.{t}', f'arm{s}'),
              (f'hand{s}', f'wrist.{t}', f'fore{s}'), (f'thigh{s}', f'upperleg01.{t}', 'hips'), (f'shin{s}', f'lowerleg01.{t}', f'thigh{s}'), (f'foot{s}', f'foot.{t}', f'shin{s}')]

# Morphs the game moves, from MakeHuman's units of expression.
FACES = {
    'blink': {'eye-left-closure': 1, 'eye-right-closure': 1},
    'jaw': {'mouth-open': 1},
    'wide': {'mouth-retraction': 0.75, 'mouth-part-later': 0.35},
    'round': {'mouth-protusion': 0.6, 'mouth-pursing': 0.55},
    'smile': {'mouth-corner-puller': 0.8, 'eye-left-slit': 0.25, 'eye-right-slit': 0.25},
    'brows': {'eyebrows-left-up': 0.8, 'eyebrows-right-up': 0.8},
}


def islands(faces):
    """Faces that hang together in the texture, biggest first."""
    up = {}

    def find(a):
        while up.setdefault(a, a) != a:
            up[a] = up[up[a]]
            a = up[a]
        return a
    for f in faces:
        for c in f[1:]:
            up[find(c[1])] = find(f[0][1])
    out = collections.defaultdict(list)
    for i, f in enumerate(faces):
        out[find(f[0][1])].append(i)
    return sorted(out.values(), key=lambda x: (-len(x), x[0]))


def triangles(faces):
    return [(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)]


def normals(points, tris):
    n = np.zeros_like(points)
    a, b, c = (points[tris[:, i]] for i in range(3))
    k = np.cross(b - a, c - a)
    for i in range(3):
        np.add.at(n, tris[:, i], k)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Part:
    """A piece of a person as they stand: points, faces with texture points, bones, and what the face does to it."""

    def __init__(self, name, points, faces, uv, weights, look, morphs=None, tint=None, normal=None):
        self.name, self.points, self.faces, self.uv, self.weights, self.look = name, points, faces, uv, weights, look
        self.morphs = morphs or {}
        self.tint = np.ones((len(points), 3)) if tint is None else tint
        self.corners = triangles(faces)
        self.tris = np.array([[c[0] for c in t] for t in self.corners])
        self.normal = normals(points, self.tris) if normal is None else normal
        self.shade = np.ones(len(points))
        self.own = None  # weights on bones that only this person has (Person.extra)


class Person:
    def __init__(self, name, spec):
        self.name, self.spec = name, spec
        self.extra = []  # bones that MakeHuman has none for: (name, the bone it hangs on, where it is as they stand)
        self.rig = mh.Rig()
        v = mh.macro(spec['gender'], spec['years'], spec['races'], spec.get('muscle', 0.5), spec.get('weight', 0.5), spec.get('height', 0.5), spec.get('proportions', 0.5))
        for t, amount in spec.get('details', {}).items():
            for side in (('l-', 'r-') if '*' in t else ('',)):
                mh.add(v, t.replace('*', side), amount)
        for unit, amount in spec.get('mood', {}).items():
            for race, share in spec['races'].items():
                for u in ([unit.replace('*', 'left'), unit.replace('*', 'right')] if '*' in unit else [unit]):
                    mh.add(v, f'expression/units/{race}/{u}', amount * share)
        self.body = v
        self.pose = self.stand()
        self.posed, self.turned = mh.skin(v, self.rig.weights, self.pose)
        self.parts = []
        # How a face moves was drawn on a grown-up's head.
        joint = lambda b: self.rig.head(v, b)
        self.face_size = np.linalg.norm(joint('eye.L') - joint('eye.R')) / 0.62
        self.moved = {}
        for m, units in FACES.items():
            w = np.zeros_like(v)
            for race, share in spec['races'].items():
                for unit, amount in units.items():
                    mh.add(w, f'expression/units/{race}/{unit}', amount * share * min(1, self.face_size) * spec.get('faces', {}).get(m, 1))
            self.moved[m] = w

    def stand(self):
        """At ease: arms down, elbows and fingers a little bent, and an old back a little bowed."""
        s, body, rig = self.spec, self.body, self.rig
        stoop = s.get('stoop', 0)
        bend = {'spine04': stoop * 0.25, 'spine03': stoop * 0.3, 'spine02': stoop * 0.3, 'spine01': stoop * 0.25, 'neck01': stoop * 0.35, 'neck03': -stoop * 0.55, 'head': -stoop * 0.75}
        place = lambda b, end='head': rig.head(body, b, end)
        out, fwd, elbow = s.get('arms', (9, 3, 16))
        bent = s.get('elbow_right', elbow)

        def turns(b, done):
            side = 1 if b.endswith('.L') else -1
            if b in bend:
                return mh.turn([1, 0, 0], bend[b])
            if b.startswith('clavicle'):
                return mh.turn([0, 0, 1], -side * 5)
            if b.startswith(('upperarm01', 'lowerarm01')):
                up = done[rig.parent(b)][:3, :3]
                end = 'lowerarm01' if b.startswith('upper') else 'wrist'
                now = up @ (place(f'{end}{b[-2:]}') - place(b))
                a, f = np.radians(out if b.startswith('upper') else out * 0.35), np.radians(fwd if b.startswith('upper') else fwd + (elbow if side > 0 else bent))
                want = np.array([side * np.sin(a), -np.cos(a) * np.cos(f), np.cos(a) * np.sin(f)])
                t = mh.between(now, want)
                return up.T @ t @ up
            if b.startswith('upperleg01'):
                # Feet under the hips, not astride.
                now = place(f'foot{b[-2:]}') - place(b)
                want = np.array([side * abs(now[1]) * np.tan(np.radians(s.get('astride', 1.5))), now[1], now[2]])
                return mh.between(now, want)
            if b.startswith('foot'):
                up = done[rig.parent(b)][:3, :3]
                return up.T
            if b.startswith('finger'):
                finger, joint = int(b[6]), int(b[8])
                h, t = place(b), place(b, 'tail')
                if finger == 1:
                    return mh.turn(np.cross(t - h, place(f'finger2-1{b[-2:]}') - h), 10 if joint < 3 else 14)
                across = place(f'finger5-1{b[-2:]}') - place(f'finger2-1{b[-2:]}')
                curl = (12 + 4 * finger, 22 + 3 * finger, 16)[joint - 1] * (s.get('curl', 1) if side > 0 else s.get('curl_right', s.get('curl', 1)))
                palm = np.cross(t - h, across) * side
                t2 = mh.turn(across, curl)
                # The way that closes the hand is towards the thumb's side of the palm.
                thumb = place(f'finger1-3{b[-2:]}') - h
                near = np.eye(3)
                if joint == 1 and finger != 3:  # at rest the fingers lie together
                    f3 = place(f'finger3-1{b[-2:]}', 'tail') - place(f'finger3-1{b[-2:]}')
                    f3, own = f3 / np.linalg.norm(f3), (t - h) / np.linalg.norm(t - h)
                    near = mh.between(own, own * 0.35 + f3 * 0.65)
                back = mh.turn(across, -curl)
                return t2 @ near if (t2 @ (t - h) - (t - h)) @ (thumb - across * (thumb @ across) / (across @ across)) > 0 else back @ near
            return None
        return rig.pose(body, turns)

    # ---- things that follow the body

    def fitted(self, name, thing, look, faces=None, morph=False, lift=0.0, weights=None, squash=None):
        """Puts something on by its .mhclo and moves it with the body to how they stand."""
        faces = faces if faces is not None else thing.faces
        at = thing.at(self.body)
        if squash:
            at = squash(at)
        w = weights if weights is not None else (self.rig.weights[thing.on] * np.abs(thing.share)[:, :, None]).sum(1)
        w = w / w.sum(1, keepdims=True)
        posed, turned = mh.skin(at, w, self.pose)
        morphs = {m: np.einsum('vij,vj->vi', turned, thing.at(self.body + d) - at) for m, d in self.moved.items()} if morph else None
        p = Part(name, posed, faces, thing.uv * [1, -1] + [0, 1], w, look, morphs)
        if lift:
            p.points = p.points + p.normal * lift
        self.parts.append(p)
        return p

    def skin_part(self, hidden, extra, look):
        """The skin that shows, and nothing else of the body."""
        points, uv, faces, groups = mh.base()
        rig = self.rig
        bone = [rig.names[i] for i in rig.weights.argmax(1)]
        shows = ('head', 'jaw', 'neck', 'levator', 'oris', 'oculi', 'orbicularis', 'temporalis', 'risorius', 'special', 'eye', 'wrist', 'finger', 'metacarpal')
        seen = np.array([b.startswith(shows) for b in bone])
        seen |= extra(self.body, np.array(bone))
        seen[list(hidden)] = False
        seen[13380:] = False
        private = np.array([b.startswith(('root', 'pelvis', 'upperleg', 'breast', 'spine05', 'spine04', 'spine03')) for b in bone])
        assert not (seen & private).any(), 'skin that clothes must cover'
        body = [f for f, g in zip(faces, groups) if g == 'body']
        whole = normals(self.posed, np.array([[c[0] for c in t] for t in triangles(body)]))
        kept = [f for f in body if all(seen[v] for v, _ in f)]
        # Loose crumbs of skin, where a garment's own list of what it hides has a hole.
        kept = [kept[i] for isl in self.joined(kept) if len(isl) > 60 for i in isl]
        used = np.unique([v for f in kept for v, _ in f])
        index = np.full(len(points), -1)
        index[used] = np.arange(len(used))
        faces2 = [[(int(index[v]), t) for v, t in f] for f in kept]
        morphs = {m: np.einsum('vij,vj->vi', self.turned[used], d[used]) for m, d in self.moved.items()}
        p = Part('skin', self.posed[used], faces2, uv * [1, -1] + [0, 1], rig.weights[used], look, morphs, normal=whole[used])
        p.used = used
        self.parts.append(p)
        return p

    @staticmethod
    def joined(faces):
        return islands([[(0, v) for v, _ in f] for f in faces])

    # ---- shading where little light comes: under a chin, inside a collar, between hair and neck

    def shade(self, rays=90):
        pts, tri = [], []
        for p in self.parts:
            tri.append(p.points[p.tris])
        tri = np.concatenate(tri)
        area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
        r = np.random.default_rng(4)
        n = 420000
        pick = r.choice(len(tri), n, p=area / area.sum())
        a, b = r.random(n), r.random(n)
        flip = a + b > 1
        a[flip], b[flip] = 1 - a[flip], 1 - b[flip]
        cloud = tri[pick, 0] + (tri[pick, 1] - tri[pick, 0]) * a[:, None] + (tri[pick, 2] - tri[pick, 0]) * b[:, None]
        i = np.arange(rays) + 0.5
        y, t = 1 - 2 * i / rays, np.pi * (1 + 5 ** 0.5) * i
        dirs = np.stack([np.sqrt(1 - y * y) * np.cos(t), y, np.sqrt(1 - y * y) * np.sin(t)], 1)
        dirs = dirs[dirs[:, 1] > -0.75]
        cell = 0.07
        got = [[np.zeros(len(p.points)), np.zeros(len(p.points))] for p in self.parts]
        for d in dirs:
            u = np.cross(d, [0, 0, 1] if abs(d[2]) < 0.9 else [1, 0, 0])
            u /= np.linalg.norm(u)
            w = np.cross(d, u)
            lo = np.array([cloud @ u, cloud @ w]).min(1) - 1
            size = ((np.array([cloud @ u, cloud @ w]).max(1) + 1 - lo) / cell).astype(int) + 2
            grid = np.full(size[0] * size[1], -1e9)
            cellof = lambda q: ((q @ u - lo[0]) / cell).astype(int).clip(0, size[0] - 1) * size[1] + ((q @ w - lo[1]) / cell).astype(int).clip(0, size[1] - 1)
            np.maximum.at(grid, cellof(cloud), cloud @ d)
            for p, (sum_, all_) in zip(self.parts, got):
                facing = p.normal @ d
                if p.name in ('hair', 'lashes', 'brows', 'beard', 'fringe'):
                    facing = np.abs(facing)
                share = np.clip(facing, 0, 1) * (0.65 + 0.35 * d[1])
                q = p.points + p.normal * 0.07
                free = np.clip(1 - (grid[cellof(q)] - q @ d - 0.05) / 0.25, 0, 1)
                sum_ += share * free
                all_ += share
        for p, (sum_, all_) in zip(self.parts, got):
            s = sum_ / np.maximum(all_, 1e-6)
            for _ in range(2):  # a little smoother than the rays are
                n, c = s.copy(), np.ones(len(s))
                for a, b in ((0, 1), (1, 2), (2, 0)):
                    np.add.at(n, p.tris[:, a], s[p.tris[:, b]])
                    np.add.at(c, p.tris[:, a], 1)
                s = n / c
            # Eyes and teeth lie in a hollow, but wet things catch what light there is.
            p.shade = np.maximum(s, {'eyes': 0.72, 'lashes': 0.5, 'brows': 0.7, 'teeth': 0.25, 'tongue': 0.25, 'beard': 0.7, 'hair': 0.25, 'spectacles': 0.6, 'earrings': 0.6, 'buckle': 0.7}.get(p.name, 0.08))

    # ---- writing it down

    def write(self, path):
        top = self.posed[:13380][:, 1].max()
        ground = min(p.points[:, 1].min() for p in self.parts)
        size = self.spec['tall'] / (top - ground)
        place = lambda q: (q - [0, ground, 0]) * size * [-1, 1, -1]
        middle = (self.rig.head(self.posed_joint_body(), 'upperleg01.L') + self.rig.head(self.posed_joint_body(), 'upperleg01.R')) / 2
        shift = np.array([middle[0], 0, self.parts_middle()]) * size * [-1, 1, -1]
        names = [b for b, _, _ in BONES]
        origin = {old: new for new, old, _ in BONES}
        owner = []
        for b in self.rig.names:
            while b not in origin:
                b = self.rig.parent(b)
            owner.append(names.index(origin[b]))
        bones = []
        for new, old, up in BONES:
            h = np.append(self.rig.head(self.body, old), 1)
            bones.append((new, up, place((self.pose[self.rig.index[old]] @ h)[:3]) - shift))
        bones += [(new, up, place(np.asarray(at)) - shift) for new, up, at in self.extra]
        out = glb.Glb({'id': self.name, 'height': self.spec['tall'], 'source': 'MakeHuman base mesh, targets and system assets, CC0 1.0', 'eyes': (bones[names.index('eyeL')][2]).tolist()})
        out.skeleton(bones)
        count = 0
        looks, pictures = {}, {}

        def picture(image, quality):  # the same one for two looks is written once
            if id(image) not in pictures:
                pictures[id(image)] = out.image(image, quality)
            return pictures[id(image)]
        for p in self.together():
            merged = np.zeros((len(p.points), len(bones)))
            np.add.at(merged.T, owner, p.weights.T)
            if p.own is not None:
                merged[:, :len(BONES)] *= 1 - p.own.sum(1, keepdims=True)
                merged[:, len(BONES):] += p.own
            order = np.argsort(-merged, 1)[:, :4]
            w = np.take_along_axis(merged, order, 1)
            w[w < 0.004] = 0
            w /= w.sum(1, keepdims=True)
            order[w == 0] = 0
            pairs, back = np.unique(np.array([c for t in p.corners for c in t]), axis=0, return_inverse=True)
            tris = back.reshape(-1, 3)
            at, tx = pairs[:, 0], pairs[:, 1]
            count += len(tris)
            n = p.normal * [-1, 1, -1]
            morphs = {}
            if p.morphs:
                for m, d in p.morphs.items():
                    bent = normals(p.points + d, p.tris) - normals(p.points, p.tris)
                    bent[np.linalg.norm(d, axis=1) < 1e-4] *= 0
                    if getattr(p, 'still', False):
                        bent *= 0
                    morphs[m] = ((d * size * [-1, 1, -1])[at], (bent * [-1, 1, -1])[at])
            colour = np.c_[np.clip(p.tint, 0, 1) ** 2.2, p.shade][at]
            if p.look['name'] not in looks:
                looks[p.look['name']] = out.material(p.look['name'], *[picture(p.look[k], q) if k in p.look else None for k, q in (('colour', 88), ('normal', 82))], p.look.get('extras'))
            out.mesh(p.name, looks[p.look['name']], (place(p.points) - shift)[at], n[at], p.uv[tx], tris, order[at], w[at], colour, morphs)
        bytes_ = out.save(path)
        high = {p.name: (place(p.points)[:, 1].max()).round(3) for p in self.parts if p.name in ('skin', 'hair')}
        print(f'{self.name}: {bytes_ / 1e6:.2f} MB, {count} triangles, {len(self.together())} meshes, top {high}')

    def together(self):
        """Parts that look alike are drawn as one. The face stays apart, for only it changes shape."""
        groups = collections.OrderedDict()
        for p in self.parts:
            groups.setdefault((p.look['name'], bool(p.morphs)), []).append(p)
        out = []
        for ps in groups.values():
            if len(ps) == 1:
                out.append(ps[0])
                continue
            faces, v, t = [], 0, 0
            for p in ps:
                faces += [[(a + v, b + t) for a, b in f] for f in p.faces]
                v, t = v + len(p.points), t + len(p.uv)
            q = Part(ps[0].name, *(np.concatenate([getattr(p, k) for p in ps]) if k != 'faces' else faces for k in ('points', 'faces', 'uv', 'weights')), ps[0].look,
                     {m: np.concatenate([p.morphs[m] for p in ps]) for m in ps[0].morphs}, np.concatenate([p.tint for p in ps]), np.concatenate([p.normal for p in ps]))
            q.shade = np.concatenate([p.shade for p in ps])
            q.still = any(getattr(p, 'still', False) for p in ps)
            if any(p.own is not None for p in ps):
                q.own = np.concatenate([p.own if p.own is not None else np.zeros((len(p.points), len(self.extra))) for p in ps])
            out.append(q)
        return out

    def posed_joint_body(self):
        return self.posed

    def parts_middle(self):
        """The feet stand on the spot, not the hips."""
        shoes = [p for p in self.parts if p.name == 'shoes'][0]
        return (shoes.points[:, 2].min() + shoes.points[:, 2].max()) / 2 - 0.25


def main():
    import people
    args = sys.argv[1:]
    out = OUT
    if args and args[0] not in people.PEOPLE:
        out = args.pop(0)
    os.makedirs(out, exist_ok=True)
    for name in args or people.PEOPLE:
        np.random.seed(zlib.crc32(name.encode()))
        people.build(name).write(os.path.join(out, f'{name}.glb'))


if __name__ == '__main__':
    main()
