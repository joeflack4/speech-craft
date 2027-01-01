"""The light version of a finished `semi` person, for a headset: about half the triangles, three meshes (the face,
which changes shape, all the rest, and the fur), no normal maps, and all pictures on one sheet, but for the fur, which
repeats. What a place on the sheet is made of, the game tells by where it is (SHEET in packages/client/src/cats/semi.ts)."""
import copy

import numpy as np
from PIL import Image

from make import Part
from semi_thin import thin

SIZE = 2048
# Where each look's picture goes on the sheet: left, top, width, height.
PLACES = {'cloth': (0, 0, 1408, 1408), 'locks': (0, 1408, 1024, 640), 'skin': (1408, 0, 640, 840), 'eyes': (1408, 840, 512, 256), 'lashes': (1408, 1096, 256, 256),
          'tufts': (1664, 1096, 256, 128), 'shoes': (1408, 1352, 384, 384), 'tuft2': (1664, 1224, 256, 128), 'tongue': (1408, 1760, 128, 128), 'teeth': (1536, 1760, 64, 64)}
PLAIN = (1984, 1984, 64, 64)  # one grey, for what has only its own colour
# What each look is drawn as, if not with the rest.
AS = {'skin': 'face', 'tongue': 'face', 'lashes': 'face', 'teeth': 'face', 'fur': 'fur'}
ENOUGH = {'skin': 4600, 'dress': 1100, 'sleeves': 1100, 'cuffs': 260, 'tights': 420, 'skirt': 1500, 'under': 450, 'trousers': 1500, 'shafts': 620, 'shirt': 700, 'vest': 1100, 'coat': 1200, 'shoes': 700, 'collar': 420, 'sash': 400, 'scarf': 600}
LAYERS = (0, 3, 5)  # of the fur


def rows(part):
    """Every other row and column of each lock."""
    faces = []
    for base, m, many in part.grids:
        r = sorted({*range(0, m, 2), m - 1})
        c = [0, 2, 4] if many == 5 else list(range(many))
        for a, b in zip(r[:-1], r[1:]):
            for x, y in zip(c[:-1], c[1:]):
                faces.append([(base + i,) * 2 for i in (a * many + x, a * many + y, b * many + y, b * many + x)])
    return used(part, faces)


def used(part, faces):
    ids = np.unique([v for f in faces for v, _ in f])
    tx = np.unique([t for f in faces for _, t in f])
    at, to = np.full(len(part.points), -1), np.full(len(part.uv), -1)
    at[ids], to[tx] = np.arange(len(ids)), np.arange(len(tx))
    new = Part(part.name, part.points[ids], [[(int(at[v]), int(to[t])) for v, t in f] for f in faces], part.uv[tx], part.weights[ids], part.look,
               {m: d[ids] for m, d in part.morphs.items()}, part.tint[ids], part.normal[ids])
    new.shade = part.shade[ids]
    new.own = part.own[ids] if part.own is not None else None
    new.still = getattr(part, 'still', False)
    return new


def light(p):
    sheet = np.zeros((SIZE, SIZE, 4), np.uint8)
    sheet[:] = (128, 128, 128, 255)

    def paste(image, place, alpha=None):
        x, y, w, h = place
        a = np.asarray(image.convert('RGBA').resize((w, h), Image.LANCZOS)).copy()
        if alpha is not None:
            a[..., 3] = alpha
        if place == PLACES['lashes']:
            a[..., 3] = 255 * (a[..., 3] / 255) ** 0.4
        sheet[y:y + h, x:x + w] = a
    paste(Image.new('RGBA', (8, 8), (205, 205, 205, 90)), PLAIN)
    done, tufts = {}, []
    out = copy.copy(p)
    out.parts = []
    looks = {}
    for q in p.parts:
        look = q.look
        name = look['name']
        if q.name in ENOUGH:
            middle = np.abs(q.points[:, 0]) < 0.004 if q.name in ('dress', 'skirt', 'collar', 'under', 'shirt', 'vest', 'coat') else None
            dear = None
            if q.morphs:
                dear = 1 + 60 * np.clip(np.max([np.linalg.norm(d, axis=1) for d in q.morphs.values()], 0) / 0.1, 0, 1)
            q = thin(q, ENOUGH[q.name], dear, hold=middle)
        elif name in ('leather', 'linen', 'wool', 'knit', 'metal'):
            q = thin(q, int(len(q.corners) * 0.45), flat=0.1)
        elif getattr(q, 'grids', None):
            q = rows(q)
        elif name == 'fur':
            q = used(q, [f for f in q.faces if round(min(q.uv[t, 0] for _, t in f) / 16) in LAYERS])
        q = copy.copy(q)
        if q.name in ('dress', 'shirt', 'sleeves') and any(o.name in ('vest', 'coat') for o in p.parts):
            q.points = q.points - q.normal * 0.08  # with fewer points it would come through what is over it
        as_ = AS.get(name, 'sheet')
        if name == 'lashes':  # they are cut out here, not laid over the skin, so they stand a little before it
            q.points = q.points + [0, 0, 0.035]
        if name != 'fur':
            key = name
            if name == 'tufts':
                if id(look['colour']) not in tufts:
                    tufts.append(id(look['colour']))
                key = ('tufts', 'tuft2')[tufts.index(id(look['colour']))]
            if key in PLACES:
                place = PLACES[key]
                if key not in done:
                    done[key] = True
                    paste(look['colour'], place, {'skin': 255, 'eyes': 255, 'shoes': 120, 'tongue': 40}.get(key))
                uv = np.clip(q.uv, 0.002, 0.998)
                q.uv = (uv * place[2:] + place[:2]) / SIZE
            else:
                q.uv = np.full(q.uv.shape, 0.0) + (np.array(PLAIN[:2]) + 32) / SIZE
            if name == 'teeth':
                q.tint = np.full(q.tint.shape, 1.0)
        if as_ == 'face':  # what is drawn as one changes shape as one
            q.morphs = {m: q.morphs.get(m, np.zeros(q.points.shape)) for m in next(o for o in p.parts if o.name == 'skin').morphs}
        q.look = looks.setdefault(as_, {'name': as_, 'colour': look['colour'] if as_ == 'fur' else None})
        out.parts.append(q)
    image = Image.fromarray(sheet)
    out.parts.sort(key=lambda q: q.name != 'skin')
    for k, v in looks.items():
        if k != 'fur':
            v['colour'] = image
    return out
