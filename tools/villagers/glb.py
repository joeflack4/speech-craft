"""Writes one glTF binary: a skinned person in a few meshes, with textures and morph targets."""
import io
import json
import struct

import numpy as np

KINDS = {'f4': 5126, 'u2': 5123, 'u4': 5125, 'u1': 5121, 'i1': 5120}
SHAPES = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}


class Glb:
    def __init__(self, notes):
        self.bin = bytearray()
        self.doc = {
            'asset': {'version': '2.0', 'generator': 'speech-craft tools/villagers', 'copyright': 'CC0: made from MakeHuman data', 'extras': notes},
            'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_texture_webp', 'KHR_mesh_quantization'],
            'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [], 'meshes': [], 'materials': [], 'textures': [], 'images': [],
            'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
            'skins': [], 'accessors': [], 'bufferViews': [], 'buffers': [],
        }

    def view(self, data, target=None, stride=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data),
                                        **({'target': target} if target else {}), **({'byteStride': stride} if stride else {})})
        self.bin += data
        return len(self.doc['bufferViews']) - 1

    def accessor(self, a, kind, target=34962, normalized=False, limits=False):
        a = np.asarray(a)
        a = a.reshape(len(a), -1).astype('<' + kind)
        n = a.shape[1]
        size = a.itemsize * n
        pad = (-size) % 4 if target == 34962 else 0
        data = a.tobytes() if not pad else np.hstack([a, np.zeros((len(a), pad // a.itemsize), a.dtype)]).tobytes()
        self.doc['accessors'].append({
            'bufferView': self.view(data, target, size + pad if pad else None), 'componentType': KINDS[kind], 'count': len(a), 'type': SHAPES[n],
            **({'normalized': True} if normalized else {}),
            **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if limits else {}),
        })
        return len(self.doc['accessors']) - 1

    def sparse(self, d):
        """A morph: only the points that move are written."""
        at = np.nonzero(np.abs(d).max(1) > 2e-5)[0]
        if not len(at):
            at = np.array([0])
        part = d[at].astype('<f4')
        lo, hi = np.minimum(part.min(0), 0), np.maximum(part.max(0), 0)
        self.doc['accessors'].append({
            'componentType': 5126, 'count': len(d), 'type': 'VEC3', 'min': lo.tolist(), 'max': hi.tolist(),
            'sparse': {'count': len(at), 'indices': {'bufferView': self.view(at.astype('<u2').tobytes()), 'componentType': 5123},
                       'values': {'bufferView': self.view(part.tobytes())}},
        })
        return len(self.doc['accessors']) - 1

    def image(self, im, quality=86):
        out = io.BytesIO()
        im.save(out, 'WEBP', quality=quality, method=6, exact=True)
        self.doc['images'].append({'bufferView': self.view(out.getvalue()), 'mimeType': 'image/webp'})
        self.doc['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(self.doc['images']) - 1}}})
        return len(self.doc['textures']) - 1

    def material(self, name, colour=None, normal=None, extras=None):
        m = {'name': name, 'doubleSided': True, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.9}, 'extras': extras or {}}
        if colour is not None:
            m['pbrMetallicRoughness']['baseColorTexture'] = {'index': colour}
        if normal is not None:
            m['normalTexture'] = {'index': normal}
        self.doc['materials'].append(m)
        return len(self.doc['materials']) - 1

    def skeleton(self, bones):
        """`bones`: (name, parent's name or None, place). Their frames are all straight, as the person stands."""
        index = {name: i + 1 for i, (name, _, _) in enumerate(bones)}
        at = {name: np.array(p) for name, _, p in bones}
        self.doc['nodes'] = [{'name': 'person', 'children': []}] + [{'name': n} for n, _, _ in bones]
        inverse = []
        for name, up, p in bones:
            self.doc['nodes'][index[name]]['translation'] = (at[name] - (at[up] if up else 0)).tolist()
            self.doc['nodes'][index[up] if up else 0].setdefault('children', []).append(index[name])
            m = np.eye(4)
            m[3, :3] = -at[name]
            inverse.append(m.flatten())
        self.doc['skins'].append({'joints': [index[n] for n, _, _ in bones], 'skeleton': 1, 'inverseBindMatrices': self.accessor(np.array(inverse), 'f4', None)})

    def mesh(self, name, material, points, normals, uv, tris, joints, weights, colour, morphs=None):
        at = {'POSITION': self.accessor(points, 'f4', limits=True), 'NORMAL': self.accessor(np.round(normals * 127), 'i1', normalized=True),
              'TEXCOORD_0': self.accessor(uv, 'f4'), 'JOINTS_0': self.accessor(joints, 'u1'), 'WEIGHTS_0': self.accessor(np.round(weights * 65535), 'u2', normalized=True),
              'COLOR_0': self.accessor(np.round(np.clip(colour, 0, 1) * 255), 'u1', normalized=True)}
        prim = {'attributes': at, 'material': material, 'indices': self.accessor(tris.reshape(-1), 'u2' if len(points) < 65536 else 'u4', 34963)}
        mesh = {'name': name, 'primitives': [prim]}
        if morphs:
            prim['targets'] = [{'POSITION': self.sparse(p), 'NORMAL': self.sparse(n)} for p, n in morphs.values()]
            mesh['weights'] = [0] * len(morphs)
            mesh['extras'] = {'targetNames': list(morphs)}
        self.doc['meshes'].append(mesh)
        self.doc['nodes'].append({'name': name, 'mesh': len(self.doc['meshes']) - 1, 'skin': 0})
        self.doc['nodes'][0]['children'].append(len(self.doc['nodes']) - 1)

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.doc['buffers'] = [{'byteLength': len(self.bin)}]
        text = json.dumps(self.doc, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(text) + 8 + len(self.bin)))
            f.write(struct.pack('<II', len(text), 0x4E4F534A) + text)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))
        return 28 + len(text) + len(self.bin)
