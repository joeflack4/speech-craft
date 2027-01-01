"""Reads MakeHuman's data (CC0) as plain data: the base body, its targets, things fitted to it, and its bones.

Nothing of MakeHuman's own program is used or run. Lengths are decimetres and people face +z here, as in its files;
make.py turns them round and into metres at the end.
"""
import json
import os
from functools import lru_cache

import numpy as np

HOME = os.environ.get('VILLAGER_SOURCE', 'D:/_Storage/projects/speech-craft-people')
DATA = f'{HOME}/makehuman/makehuman/data'
ASSETS = f'{HOME}/assets'


def read_obj(path, groups=None):
    """Points, texture points, and faces as [(point, texture point), ...] with the group each face is in."""
    v, vt, faces, where, g = [], [], [], [], ''
    with open(path, encoding='utf-8') as f:
        for line in f:
            p = line.split()
            if not p:
                continue
            if p[0] == 'v':
                v.append([float(x) for x in p[1:4]])
            elif p[0] == 'vt':
                vt.append([float(x) for x in p[1:3]])
            elif p[0] in ('g', 'o'):
                g = p[1] if len(p) > 1 else ''
            elif p[0] == 'f' and (groups is None or g in groups):
                faces.append([tuple(int(a or 0) - 1 for a in (c.split('/') + ['1'])[:2]) for c in p[1:]])
                where.append(g)
    return np.array(v), np.array(vt), faces, where


@lru_cache(None)
def base():
    return read_obj(f'{DATA}/3dobjs/base.obj')


@lru_cache(None)
def target(name):
    """Which points a target moves, and how far. None when there is no such file: MakeHuman leaves empty ones out."""
    path = f'{DATA}/targets/{name}.target'
    if not os.path.exists(path):
        return None
    with open(path, encoding='utf-8') as f:
        rows = [line.split() for line in f if line.strip() and line[0] != '#']
    a = np.array(rows, dtype=float) if rows else np.zeros((0, 4))
    return a[:, 0].astype(int), a[:, 1:4]


def add(points, name, amount, must=True):
    t = target(name)
    if t is None:
        if must:
            raise FileNotFoundError(name)
        return
    np.add.at(points, t[0], t[1] * amount)


def macro(gender, years, races, muscle=0.5, weight=0.5, height=0.5, proportions=0.5):
    """The body for an age and a build, mixed the way MakeHuman mixes its files."""
    v = base()[0].copy()
    a = (years - 1) / 48 if years < 25 else 0.5 + (years - 25) / 130
    if a < 0.5:
        young = max(0.0, (a - 0.1875) * 3.2)
        baby = max(0.0, 1 - a * 5.333)
        ages = {'baby': baby, 'child': max(0.0, 1 - young - baby), 'young': young}
    else:
        ages = {'young': 1 - (a * 2 - 1), 'old': a * 2 - 1}

    def three(x, name):
        return {f'min{name}': max(0, 1 - x * 2), f'average{name}': 1 - abs(x * 2 - 1), f'max{name}': max(0, x * 2 - 1)}

    for age, n in ages.items():
        if n <= 0:
            continue
        for race, r in races.items():
            add(v, f'macrodetails/{race}-{gender}-{age}', n * r)
        for mu, m in three(muscle, 'muscle').items():
            for we, w in three(weight, 'weight').items():
                if not m * w:
                    continue
                add(v, f'macrodetails/universal-{gender}-{age}-{mu}-{we}', n * m * w)
                tall = 'maxheight' if height > 0.5 else 'minheight'
                add(v, f'macrodetails/height/{gender}-{age}-{mu}-{we}-{tall}', n * m * w * abs(height * 2 - 1), False)
                ideal = 'idealproportions' if proportions > 0.5 else 'uncommonproportions'
                add(v, f'macrodetails/proportions/{gender}-{age}-{mu}-{we}-{ideal}', n * m * w * abs(proportions * 2 - 1), False)
    return v


class Fitted:
    """Something that follows the body by its .mhclo: each point hangs on three of the body's, with an offset."""

    def __init__(self, folder, clo=None):
        path = f'{ASSETS}/{folder}'
        clo = clo or next(f for f in sorted(os.listdir(path)) if f.endswith('.mhclo'))
        self.folder = path
        self.scales, self.hidden, on, off, share = {}, [], [], [], []
        mode, obj, self.material = '', '', ''
        with open(f'{path}/{clo}', encoding='utf-8') as f:
            for line in f:
                p = line.split('#')[0].split()
                if not p:
                    continue
                if not p[0].lstrip('-').replace('.', '').isdigit():
                    if p[0] == 'material':  # may stand in the middle of the points
                        self.material = p[1]
                        continue
                    mode = p[0]
                    if mode == 'obj_file':
                        obj = p[1]
                    elif mode in ('x_scale', 'y_scale', 'z_scale'):
                        self.scales['xyz'.index(mode[0])] = (int(p[1]), int(p[2]), float(p[3]))
                elif mode == 'verts':
                    if len(p) == 1:
                        on.append([int(p[0])] * 3), share.append([1, 0, 0]), off.append([0, 0, 0])
                    else:
                        on.append([int(x) for x in p[:3]]), share.append([float(x) for x in p[3:6]])
                        off.append([float(x) for x in p[6:9]] if len(p) >= 9 else [0, 0, 0])
                elif mode == 'delete_verts':
                    i = 0
                    while i < len(p):
                        if i + 2 < len(p) and p[i + 1] == '-':
                            self.hidden += range(int(p[i]), int(p[i + 2]) + 1)
                            i += 3
                        else:
                            self.hidden.append(int(p[i]))
                            i += 1
        self.on, self.share, self.off = np.array(on), np.array(share, float), np.array(off, float)
        v, self.uv, self.faces, self.groups = read_obj(f'{path}/{obj}')
        assert len(v) == len(self.on), (folder, len(v), len(self.on))

    def at(self, body):
        size = np.ones(3)
        for axis, (a, b, whole) in self.scales.items():
            size[axis] = abs(body[a, axis] - body[b, axis]) / whole
        return (body[self.on] * self.share[:, :, None]).sum(1) + self.off * size

    def texture(self, kind='diffuseTexture'):
        with open(f'{self.folder}/{self.material}', encoding='utf-8') as f:
            for line in f:
                p = line.split()
                if p and p[0] == kind:
                    return f'{self.folder}/{p[1]}'


class Rig:
    """MakeHuman's own bones, placed in a body. Turns are about the model's axes, at the joint."""

    def __init__(self):
        with open(f'{DATA}/rigs/default.mhskel', encoding='utf-8') as f:
            d = json.load(f)
        self.joints, self.bones = d['joints'], d['bones']
        self.names = []
        while len(self.names) < len(self.bones):  # parents first
            self.names += [b for b in self.bones if b not in self.names and (self.bones[b]['parent'] is None or self.bones[b]['parent'] in self.names)]
        self.index = {b: i for i, b in enumerate(self.names)}
        with open(f'{DATA}/rigs/default_weights.mhw', encoding='utf-8') as f:
            w = json.load(f)['weights']
        self.weights = np.zeros((len(base()[0]), len(self.names)))
        for b, rows in w.items():
            for v, x in rows:
                self.weights[v, self.index[b]] = x
        total = self.weights.sum(1, keepdims=True)
        self.weights /= np.where(total > 0, total, 1)
        self.weights[total[:, 0] == 0, 0] = 1

    def parent(self, b):
        return self.bones[b]['parent']

    def head(self, body, b, end='head'):
        return body[self.joints[self.bones[b][end]]].mean(0)

    def pose(self, body, turns):
        """A 3x4 matrix for each bone. `turns` has a 3x3 turn for some of them, and is asked in order, parents first."""
        out = {}
        for b in self.names:
            up = out[self.parent(b)] if self.parent(b) else np.eye(4)
            m = np.eye(4)
            turn = turns(b, out) if callable(turns) else turns.get(b)
            if turn is not None:
                h = self.head(body, b)
                m[:3, :3], m[:3, 3] = turn, h - turn @ h
            out[b] = up @ m
        return np.array([out[b] for b in self.names])


def turn(axis, degrees):
    axis = np.array(axis, float) / np.linalg.norm(axis)
    a = np.radians(degrees)
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


def between(a, b):
    """The shortest turn from one direction to another."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    axis = np.cross(a, b)
    n = np.linalg.norm(axis)
    return np.eye(3) if n < 1e-9 else turn(axis, np.degrees(np.arctan2(n, a @ b)))


def skin(points, weights, pose):
    m = np.einsum('vb,bij->vij', weights, pose)
    return np.einsum('vij,vj->vi', m[:, :3, :3], points) + m[:, :3, 3], m[:, :3, :3]
