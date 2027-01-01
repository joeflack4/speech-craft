"""Who the six villagers are: body, face, colouring and clothes. They are invented: nobody real was a model."""
import numpy as np

import mh
import paint
import wear
from make import Person, islands
from paint import rgb


def opening(p, deep=0.7, arms=False):
    """The skin a collar leaves open, and bare forearms."""
    def seen(body, bone):
        neck = p.rig.head(body, 'neck01')
        near = np.array([b.startswith(('spine01', 'spine02', 'clavicle', 'shoulder')) for b in bone]) & (body[:, 1] > neck[1] - deep) & (np.abs(body[:, 0]) < 1.3)
        fore = np.array([b.startswith('lowerarm' if arms else 'lowerarm02') for b in bone])
        return near | fore
    return seen


def face(p, hair, hair_look, brows, brow_colour, eyes, lashes='eyelashes01', lash_colour=0x1c1310):
    """Eyes, lashes, brows, teeth, tongue and hair."""
    e = mh.Fitted('eyes/high-poly')
    eye = paint.load(f'{mh.ASSETS}/eyes/materials/{eyes}_eye.png', 512)
    p.fitted('eyes', e, {'name': 'eyes', 'colour': paint.image(eye[..., :3])}, [e.faces[f] for isl in islands(e.faces)[1:] for f in isl])  # without the clear cornea in front
    l = mh.Fitted(f'eyelashes/{lashes}')
    a = paint.load(l.texture(), 512)
    p.fitted('lashes', l, {'name': 'lashes', 'colour': paint.image(np.dstack([np.ones((512, 512, 3)) * rgb(lash_colour), a[..., 3]]))}, morph=True)
    b = mh.Fitted(f'eyebrows/{brows}')
    a = paint.load(b.texture(), 512)
    t = (paint.grey(a) / 255)[..., None]
    p.fitted('brows', b, {'name': 'brows', 'colour': paint.image(np.dstack([rgb(brow_colour) * (0.8 + 0.5 * t), a[..., 3] * 0.9]))}, morph=True)
    t = mh.Fitted('teeth/teeth_base')
    a = paint.load(t.texture(), 512)
    p.fitted('teeth', t, {'name': 'teeth', 'colour': paint.image(a[..., :3] * [0.98, 0.94, 0.85])}, morph=True)
    t = mh.Fitted('tongue/tongue01')
    p.fitted('tongue', t, {'name': 'tongue', 'colour': paint.image(paint.load(t.texture(), 256)[..., :3])}, morph=True)
    if hair:
        p.fitted('hair', hair, hair_look)


def scalp(p, skin, colour, reach=0.3):
    """Skin under the hair takes its colour, so that no gap shows."""
    hair = next(q for q in p.parts if q.name == 'hair')
    alpha = hair.look.pop('alpha')
    size = alpha.shape[0]
    cloud = []
    for f in hair.faces:
        ids, tx = [c[0] for c in f], [c[1] for c in f]
        for k in ((1, 1, 1, 1), (3, 1, 1, 1), (1, 3, 1, 1), (1, 1, 3, 1), (1, 1, 1, 3)):
            s = np.array(k[:len(f)], float)
            s /= s.sum()
            u = (hair.uv[tx] * s[:, None]).sum(0) % 1
            if alpha[int(u[1] * (size - 1)), int(u[0] * (size - 1))] > 0.75:
                cloud.append((hair.points[ids] * s[:, None]).sum(0))
    cloud = np.array(cloud)
    eyes = wear.joint(p, 'eye.L')
    near = np.zeros(len(skin.points))
    for i, q in enumerate(skin.points):
        if q[1] < eyes[1] - 1.2 or (q[2] > eyes[2] - 0.45 and q[1] < eyes[1] + 0.75):
            continue
        d = cloud - q
        out = d @ skin.normal[i]
        n = np.linalg.norm(d, axis=1)
        near[i] = (((n < reach) & (out > -0.05)).sum() >= 2) * 1.0
    nb = near.copy()
    for _ in range(2):
        s, c = nb.copy(), np.ones(len(nb))
        for a, b in ((0, 1), (1, 2), (2, 0)):
            np.add.at(s, skin.tris[:, a], nb[skin.tris[:, b]])
            np.add.at(c, skin.tris[:, a], 1)
        nb = s / c
    ear = np.abs(skin.points[:, 0]) > np.abs(skin.points[:, 0][skin.points[:, 1] > eyes[1] + 0.3]).max() * 1.0
    nb[ear & (skin.points[:, 1] < eyes[1] + 0.35)] = 0
    k = np.clip(nb, 0, 1)[:, None]
    skin.tint = skin.tint * (1 - k) + np.clip(np.asarray(colour), 0, 1) * k


def outfit(p, folder, drop=(), **colours):
    thing = mh.Fitted(f'clothes/{folder}')
    isl = islands(thing.faces)
    look = wear.cloth(thing, colours.pop('colours'), **colours)
    gone = {f for i in drop for f in isl[i]}
    return thing, look, [f for i, f in enumerate(thing.faces) if i not in gone]


def woman():
    """The baker and innkeeper: curls, a terracotta blouse, a long skirt and a flour-pale apron."""
    p = Person('woman', dict(gender='female', years=36, races={'african': 1}, muscle=0.5, weight=0.58, height=0.5, proportions=0.6, tall=1.68, arms=(10, 2, 20),
                             details={'head/head-round': 0.25, 'mouth/mouth-scale-horiz-incr': 0.15, 'cheek/*cheek-bones-incr': 0.25, 'neck/neck-scale-horiz-decr': 0.45, 'neck/neck-scale-depth-decr': 0.3, 'chin/chin-width-decr': 0.35, 'chin/chin-bones-decr': 0.3}))
    shirt, look, faces = outfit(p, 'female_elegantsuit01', drop=(1,), colours={None: dict(colour=0xb5644a, folds=0.25, fine=0.0)})
    boots = mh.Fitted('clothes/shoes01')
    top = p.fitted('clothes', shirt, look, faces)
    p.fitted('shoes', boots, wear.cloth(boots, {(0, 1, 4, 5): dict(colour=0x4d3a30, folds=0.8), (2, 3): dict(colour=0x3a3532, folds=0.3)}, 512, 'shoes'))
    waist = wear.joint(p, 'spine04')[1] + 0.35
    skirt = wear.skirt(p, 0x6b4a3c, [top, tights(p)], waist, wear.joint(p, 'foot.L')[1] + 0.35, 1.0)
    skin = p.skin_part(shirt.hidden + boots.hidden, opening(p), None)
    wear.skin_look(skin, {'young_african_female/young_darkskinned_female_diffuse.png': 1}, (1.5, 1.42, 1.35))
    afro = mh.Fitted('hair/afro01')
    look = wear.strands(afro, 0x0d0908, 0x2a1e18)
    face(p, afro, look, 'eyebrow010', 0x1a1210, 'brown', 'eyelashes02')
    scalp(p, skin, (0.25, 0.2, 0.18))
    wear.curls(p, 0x0f0a08, 0x4a3428, 1500)
    wear.apron(p, 0xe8dcc4, [top, skirt], wear.joint(p, 'spine01')[1] + 0.1, wear.joint(p, 'lowerleg01.L')[1] - 1.2, waist=waist - 0.1)
    return p


def tights(p):
    """The shape of the covered body, only for fitting cloth around: it is never written."""
    points, uv, faces, groups = mh.base()
    f = [x for x, g in zip(faces, groups) if g == 'helper-tights']
    from make import Part
    return Part('fit', p.posed, f, uv, p.rig.weights, None)


PEOPLE = {'woman': woman}


def build(name):
    p = PEOPLE[name]()
    p.shade()
    return p
