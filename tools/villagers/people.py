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
    if eyes == 'brown':  # the pack's brown is red
        k = np.clip((eye[..., :1] - eye[..., 2:3]) / 60 - 0.3, 0, 1)
        eye[..., :3] = eye[..., :3] * (1 - k) + k * paint.grey(eye)[..., None] * [1.25, 0.86, 0.6]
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
    z = t.at(p.body)[:, 2]
    seen = [f for f in t.faces if np.mean([z[v] for v, _ in f]) > z.min() + 0.45 * (z.max() - z.min())]
    p.fitted('teeth', t, {'name': 'teeth', 'colour': paint.image(a[..., :3] * [0.95, 0.86, 0.72])}, seen, morph=True)
    # An open mouth shows the upper teeth more than the lower.
    jaw = p.parts[-1].morphs['jaw']
    below = jaw[:, 1] < -0.02
    jaw[below] *= [1, 1.35, 1]
    jaw[below] -= [0, 0.06, 0.05]
    jaw[~below, 1] -= 0.065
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
        if q[1] < eyes[1] - 0.7 or (q[1] < eyes[1] + 0.3 and q[2] > eyes[2] - 1.15) or (q[2] > eyes[2] - 0.45 and q[1] < eyes[1] + 0.75):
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


def shoes(p, leather, socks, folder='shoes01'):
    s = mh.Fitted(f'clothes/{folder}')
    p.fitted('shoes', s, wear.cloth(s, {(2, 3): dict(colour=socks, folds=0.3), None: dict(colour=leather, folds=0.8)}, 512, 'shoes'))
    return s


def skin(p, things, skins, tint, paintings=(), deep=0.7, rough=0.025):
    s = p.skin_part([v for t in things for v in t.hidden], opening(p, deep), None)
    wear.skin_look(s, skins, tint, paintings, rough)
    return s


def cheeks(p, amount=0.14, colour=(1.0, 0.78, 0.74)):
    """A little warmth on cheeks and nose, as a painter would put it."""
    def put(part, atlas):
        eye, m = wear.face_region(p, part)
        q = part.points
        far = (eye[1] - m[1]) / 0.72
        at = (np.exp(-(((np.abs(q[:, 0]) - 0.42) / 0.2) ** 2 + ((q[:, 1] - eye[1] + 0.42 * far) / (0.17 * far)) ** 2)) + 0.7 * np.exp(-((q[:, 0] / 0.13) ** 2 + ((q[:, 1] - eye[1] + 0.4 * far) / (0.13 * far)) ** 2))) * (q[:, 2] > m[2] - 0.6)
        part.tint = part.tint * (1 - np.clip(at, 0, 1)[:, None] * amount * (1 - np.array(colour)) / 0.24)
        return atlas
    return put


def woman():
    """The baker and innkeeper: black curls with a mustard band, a terracotta dress and a cream apron."""
    p = Person('woman', dict(gender='female', years=34, races={'african': 1}, muscle=0.5, weight=0.56, height=0.5, proportions=0.6, tall=1.68, arms=(10, 2, 20),
                             mood={'mouth-corner-puller': 0.35, 'eyebrows-*-inner-up': 0.35, 'eyebrows-*-up': 0.25},
                             details={'head/head-round': 0.25, 'cheek/*cheek-bones-incr': 0.25, 'neck/neck-scale-horiz-decr': 0.45, 'neck/neck-scale-depth-decr': 0.3,
                                      'chin/chin-width-decr': 0.35, 'chin/chin-bones-decr': 0.3, 'eyebrows/eyebrows-angle-down': 0.3}))
    dress = 0xb9583a
    shirt, look, faces = outfit(p, 'female_elegantsuit01', drop=(1,), colours={None: dict(colour=dress, folds=0.2, fine=0.0)})
    top = p.fitted('clothes', shirt, look, faces)
    boots = shoes(p, 0x5a3f2e, 0x3a3532)
    waist = wear.joint(p, 'spine04')[1] + 0.35
    skirt = wear.skirt(p, dress, [top, tights(p)], waist, wear.joint(p, 'foot.L')[1] + 0.35, 0.9)
    face_ = skin(p, [shirt, boots], {'young_african_female/young_darkskinned_female_diffuse.png': 1}, (1.35, 1.27, 1.2))
    afro = mh.Fitted('hair/afro01')
    face(p, afro, wear.strands(afro, 0x0d0908, 0x2a1e18), 'eyebrow001', 0x1a1210, 'brown', 'eyelashes02')
    scalp(p, face_, (0.25, 0.2, 0.18))
    cap = next(q for q in p.parts if q.name == 'hair')
    band = wear.headband(p, cap, 0xd69a2d, lift=0.14)
    wear.curls(p, 0x0c0807, 0x5a4234, 1500, band=band)
    wear.earrings(p)
    wear.apron(p, 0xf3e8d2, [top, skirt], wear.joint(p, 'spine01')[1] + 0.1, wear.joint(p, 'lowerleg01.L')[1] - 1.2, waist=waist - 0.1)
    return p


def bunches(p, dark, lit, tail=0.8):
    """Combed-back hair of the pack, with its tail made into two bunches."""
    h = mh.Fitted('hair/ponytail01')
    isl = islands(h.faces)
    look = wear.strands(h, dark, lit)
    at = h.at(p.body)
    low = {id(i): min(at[v, 1] for f in i for v, _ in h.faces[f]) for i in isl}
    eye = p.rig.head(p.body, 'eye.L')[1]
    return h, look, [h.faces[f] for i in isl if low[id(i)] > eye - 1.3 for f in i]


def girl():
    """Ginger hair in two bunches, freckles, and a green pinafore over white."""
    p = Person('girl', dict(gender='female', years=9, races={'caucasian': 1}, height=0.5, weight=0.48, tall=1.28, arms=(13, 3, 18), astride=1.0,
                            mood={'mouth-corner-puller': 0.4, 'eyebrows-*-up': 0.15}, details={'head/head-round': 0.3, 'nose/nose-scale-vert-decr': 0.2}))
    shirt, look, faces = outfit(p, 'male_casualsuit02', colours={(0, 1): dict(colour=0x6b5142, folds=0.25, fine=0.15, weave='wool'), None: dict(colour=0xf2ead9, folds=0.0, fine=0.0, weave='knit', tight=2, bump=0.8)})
    top = p.fitted('clothes', shirt, look, faces)
    boots = shoes(p, 0x7a4f35, 0x6b5142)
    green = 0x86a878
    chest = wear.joint(p, 'spine01')[1] - 0.15
    hem = wear.joint(p, 'lowerleg01.L')[1] - 0.45
    skirt = wear.skirt(p, green, [top, tights(p)], chest, hem, 0.42, folds=(8, 0.06), name='pinafore', lift=0.09, rows=26)
    eye = None

    def spots(q):
        e, m = wear.face_region(p, part_[0])
        far = e[1] - m[1]
        return np.exp(-((q[:, 0] / 0.5) ** 2 + ((q[:, 1] - e[1] + 0.36 * far) / (0.15 * far)) ** 2) ** 1.5) * (q[:, 2] > m[2] - 0.45) * (q[:, 1] > m[1] + 0.48 * far)
    part_ = []

    def paint_(part, atlas):
        part_.append(part)
        return wear.freckles(spots, 4, 170)(part, atlas)
    face_ = skin(p, [shirt, boots], {'young_caucasian_female/young_lightskinned_female_diffuse.png': 1}, (1.05, 1.0, 0.97), (paint_, cheeks(p)))
    hair, look, cap = bunches(p, 0x6e2a10, 0xe07f3c)
    face(p, None, None, 'eyebrow001', 0x9a5228, 'green', 'eyelashes01', 0x5a3320)
    back = p.body[:13380][p.body[:13380, 1] > p.rig.head(p.body, 'eye.L')[1] - 0.2, 2].min()
    h = p.fitted('hair', hair, look, cap, squash=lambda q: np.c_[q[:, :2], np.maximum(q[:, 2], back - 0.1)])  # without the stub of the tail
    scalp(p, face_, (0.85, 0.5, 0.3))
    # A light fringe, combed to the sides.
    mop(p, face_, 0x6e2a10, 0xe07f3c, 260, (0.22, 0.5), lambda q, az: wear.smooth(0.75 - az, 0, 0.15) * wear.smooth(0.95 - q[:, 1], 0, 0.15), (0.12, -0.95, 0.35), 0.05, 0.14, 0.3)
    bunch(p, h, 0x6e2a10, 0xe07f3c)
    wear.straps(p, np.array([-0.5, chest - 0.02, 0]) + front(p, skirt, -0.5), np.array([0.5, chest - 0.02, 0]) + front(p, skirt, 0.5), chest - 0.1, [top], skirt, 'wool', green, 2.6, 'pinafore', 0.15, 0.0)
    wear.belt(p, 0xd69a2d, [skirt], wear.joint(p, 'spine04')[1] + 0.1, 'linen', 0.09, 0.03, None)
    return p


def front(p, part, x):
    """How far forward a part is at its top edge, at one side."""
    top = part.points[part.points[:, 1] > part.points[:, 1].max() - 0.05]
    q = top[(top[:, 2] > 0)]
    return np.array([0, 0, q[np.abs(q[:, 0] - x).argmin()][2]])


def bunch(p, cap, dark, lit, long=1.55):
    """Two bunches of loose hair behind the ears, each tied."""
    eye = wear.joint(p, 'eye.L')
    card = {'name': 'locks', 'colour': paint.image(wear.strand_cards(dark, lit, wave=0.03, tip=0.35))}
    r = np.random.default_rng(6)
    pts, faces, uv, ns = [], [], [], []
    for s in (1, -1):
        d = np.array([s * 0.9, 0.12, -0.42])
        d /= np.linalg.norm(d)
        c = np.array([0, eye[1] + 0.2, eye[2] - 0.95])
        root = c + d * (wear.rays(c, d[None], [cap])[0] + 0.02)
        for i in range(46):
            a = r.random() * 6.28
            ring = np.array([0, np.cos(a), np.sin(a)])
            out = 0.16 + 0.3 * r.random() ** 0.6
            l = long * (0.8 + 0.3 * r.random())
            w = 0.34 + 0.16 * r.random()
            t = np.linspace(0, 1, 6)
            # Out from the tie, then down.
            line = root + np.outer(0.42 * np.sin(t * 1.5), [s, 0, -0.25]) + np.outer(out * np.sin(np.pi * np.clip(t * 1.15 + 0.06, 0, 1)) ** 0.8, ring * [1, 0.35, 1] + [s * np.cos(a) * 0.55, 0, 0]) + np.outer(0.2 * t - l * t ** 1.7, [0, 1, 0])
            way = np.gradient(line, axis=0)
            face_ = ring * [1, 0.4, 1] + [s * 0.5, 0, 0]
            side = np.cross(way, face_)
            side /= np.linalg.norm(side, axis=1, keepdims=True)
            q = r.integers(4)
            o = np.array([q % 2, q // 2]) * 0.5
            k = len(pts)
            for j in range(6):
                for e in (-1, 1):
                    pts.append(line[j] + side[j] * e * w / 2 * (0.45 + 0.75 * np.sin(np.pi * (0.15 + 0.7 * t[j]))))
                    uv.append(o + [0.25 + e * 0.23, 0.01 + t[j] * 0.48])
                    ns.append(face_ + side[j] * e * 0.4)
            faces += [[(k + 2 * j + x, k + 2 * j + x) for x in (0, 2, 3, 1)] for j in range(5)]
        ring = np.linspace(0, 2 * np.pi, 15)
        x, y = np.array([0, 1, 0]), np.cross(d, [0, 1, 0])
        b = root + d * 0.06 + (np.outer(np.cos(ring), x) + np.outer(np.sin(ring), y)) * 0.13
        b[-1] = b[0]
        q, f, u = wear.tube(b, 0.05, 7)
        wear.rigid(p, 'tie', q, f, u, wear.made('linen'), 'head', 0xd69a2d)
    ns = np.array(ns)
    wear.rigid(p, 'hair', np.array(pts), faces, np.array(uv), card, 'head', normal=ns / np.linalg.norm(ns, axis=1, keepdims=True))


def boy():
    """Dark tousled hair, a teal striped jumper, jeans and a kerchief."""
    p = Person('boy', dict(gender='male', years=9, races={'african': 0.45, 'caucasian': 0.55}, height=0.5, weight=0.48, tall=1.3, arms=(11, 3, 18), astride=1.5,
                           mood={'mouth-corner-puller': 0.45, 'eyebrows-left-up': 0.3, 'eyebrows-right-up': 0.15}, details={'head/head-round': 0.2}))
    shirt, look, faces = outfit(p, 'male_casualsuit02', colours={
        (0, 1): dict(colour=0x56779c, folds=0.55, fine=0.8), None: dict(colour=0xefe6d3, folds=0.0, fine=0.0, stripes=(p.body, 0x2f8480, 0.42), weave='knit', tight=2, bump=1.0)})
    top = p.fitted('clothes', shirt, look, faces)
    boots = shoes(p, 0x6e4a33, 0x8a8073)
    face_ = skin(p, [shirt, boots], {'young_african_male/young_darkskinned_male_diffuse.png': 0.42, 'young_caucasian_male/young_lightskinned_male_diffuse.png': 0.58}, (1.08, 1.0, 0.94), (cheeks(p, 0.1),))
    h = mh.Fitted('hair/short02')
    face(p, h, wear.strands(h, 0x1a100b, 0x5b3c2a), 'eyebrow001', 0x2a1a12, 'brown', 'eyelashes01')
    scalp(p, face_, (0.35, 0.27, 0.22))
    mop(p, face_, 0x1a100b, 0x5b3c2a)
    wear.scarf(p, 0xc8603c, [top], low=-0.16, full=0.14)
    return p


def man():
    """The blacksmith and farmer: tied-back locs, a full beard, a cream shirt and a leather apron."""
    p = Person('man', dict(gender='male', years=38, races={'african': 1}, muscle=0.72, weight=0.56, height=0.55, proportions=0.6, tall=1.8, arms=(13, 2, 20),
                           mood={'mouth-corner-puller': 0.3, 'eyebrows-*-inner-up': 0.25, 'eyebrows-*-up': 0.1}, details={'chin/chin-width-incr': 0.2}))
    shirt, look, faces = outfit(p, 'male_casualsuit03', colours={(0, 1): dict(colour=0x45464d, folds=0.4, fine=0.3), None: dict(colour=0xeee2ca, folds=0.1, fine=0.0)})
    top = p.fitted('clothes', shirt, look, faces)
    boots = shoes(p, 0x5f4030, 0x3a3532, 'shoes03')
    face_ = skin(p, [shirt, boots], {'middleage_african_male/middleage_darkskinned_male_diffuse.png': 1}, (1.0, 0.93, 0.88))
    face(p, None, None, 'eyebrow012', 0x0d0807, 'brown', 'eyelashes01')
    on = wear.beard_region(p, face_)
    lip = wear.face_region(p, face_)[1]
    crown(p, face_, (0.3, 0.26, 0.25))
    face_.tint *= 1 - 0.72 * on[:, None]
    card = {'name': 'curls', 'colour': paint.image(wear.curl_cards(0x0c0807, 0x3f3029))}
    wear.tufts(p, face_, on, lambda q, n: np.array([0, -1, 0.15]), card, 1750, (0.18, 0.19), stand=0.4, out=-0.04, spin=0.6, long=lambda q: 0.6 if q[1] > lip[1] + 0.03 and abs(q[0]) < 0.42 else 1)
    wear.locs(p, face_, 0x0b0808, 0x42332c)
    waist = wear.joint(p, 'spine04')[1] + 0.1
    wear.apron(p, 0x8a5532, [top], wear.joint(p, 'spine01')[1] + 0.25, wear.joint(p, 'lowerleg01.L')[1] - 0.3, 'leather', waist=waist, bib=1.05, wide=1.25, tile=4)
    bibs = [q for q in p.parts if q.name.startswith('apron')]
    wear.belt(p, 0x50331f, [top, bibs[0]], waist)
    return p


def mop(p, part, dark, lit, count=620, size=(0.3, 0.46), only=None, flow=(0.25, -0.5, 0.15), stand=0.1, spin=0.2, apart=1.0):
    """Loose locks over the pack's cap of hair, so that its edge isn't cut with scissors."""
    hair = next(q for q in p.parts if q.name == 'hair')
    eye = wear.joint(p, 'eye.L')
    c = np.array([0, eye[1] + 0.3, eye[2] - 0.95])
    q = hair.points - c
    az = np.abs(np.arctan2(q[:, 0], q[:, 2]))
    on = wear.smooth(q[:, 1], np.interp(az, [0, 1, 1.6, 3.2], [0.45, 0.35, 0.1, -0.5]), np.interp(az, [0, 1, 1.6, 3.2], [0.6, 0.5, 0.4, -0.2]))
    if only:
        on = on * only(q, az)
    card = {'name': 'locks', 'colour': paint.image(wear.strand_cards(dark, lit, wave=0.05, tip=0.6))}
    hair.morphs = {}
    n = (hair.points - c) / np.linalg.norm(hair.points - c, axis=1, keepdims=True)
    flat = type(hair)('hair', hair.points, hair.faces, hair.uv, hair.weights, hair.look, normal=n)
    # Out from the crown, and to one side over the forehead.
    whorl = c + [0.15, 1.3, -0.45]
    wear.tufts(p, flat, on, lambda at, m: (at - whorl) * [apart, 0.6, 1] / np.linalg.norm(at - whorl) + flow, card, count, size, stand=stand, out=-0.02, spin=spin, name='hair')


def crown(p, part, colour, low=0.55):
    """Colours the skin of the head where hair grows."""
    eye = wear.joint(p, 'eye.L')
    q = part.points
    az = np.abs(np.arctan2(q[:, 0], q[:, 2] - (eye[2] - 0.95)))
    line = eye[1] + np.interp(az, [0, 0.55, 0.95, 1.25, 1.5, 1.9, 2.3, 3.2], [1.02, 0.96, 0.62, 0.3, 0.1, -0.05, -0.5, -0.65])
    on = wear.smooth(q[:, 1] - line, -0.02, 0.16)[:, None]
    near = np.array([p.rig.names[i].startswith(('head', 'neck', 'temporalis', 'special')) for i in part.weights.argmax(1)])[:, None]
    ear = (np.abs(q[:, 0]) > np.abs(q[q[:, 1] > eye[1] + 0.5][:, 0]).max() * 0.99)[:, None] & (q[:, 1] < eye[1] + 0.25)[:, None]
    on = on * near * ~ear
    part.tint = part.tint * (1 - on) + np.array(colour) * on


def old_woman():
    """A silver bun, round spectacles, a red shawl and a navy skirt."""
    p = Person('old-woman', dict(gender='female', years=78, races={'caucasian': 1}, muscle=0.4, weight=0.56, height=0.5, tall=1.6, stoop=13, arms=(9, 2, 22), astride=1.0,
                                 mood={'mouth-corner-puller': 0.45, 'eye-*-slit': 0.15, 'eyebrows-*-up': 0.45, 'eyebrows-*-inner-up': 0.2}, details={'head/head-age-incr': 0.3, 'mouth/mouth-laugh-lines-in': 0.0}))
    shirt, look, faces = outfit(p, 'female_elegantsuit01', drop=(1,), colours={None: dict(colour=0xeadfca, folds=0.15, fine=0.0)})
    top = p.fitted('clothes', shirt, look, faces)
    boots = shoes(p, 0x35302f, 0x35302f)
    waist = wear.joint(p, 'spine04')[1] + 0.75
    skirt = wear.skirt(p, 0x2f3f63, [top, tights(p)], waist, wear.joint(p, 'foot.L')[1] + 0.3, 0.85, seed=3)
    face_ = skin(p, [shirt, boots], {'old_caucasian_female/old_lightskinned_female_diffuse.png': 1}, (1.06, 1.02, 0.98), (cheeks(p, 0.1),), rough=0.04)
    hair, look, cap = bunches(p, 0x77777c, 0xe4e4e6)
    face(p, None, None, 'eyebrow006', 0xa9a5a0, 'blue', 'eyelashes01', 0x6b5f58)
    h = p.fitted('hair', hair, look, cap)
    scalp(p, face_, (0.8, 0.8, 0.82))
    eye = wear.joint(p, 'eye.L')
    c = np.array([0, eye[1] + 0.3, eye[2] - 0.95])
    d = np.array([0, 0.72, -0.69])
    at = c + d * (wear.rays(c, d[None], [h])[0] + 0.14)
    wear.bun(p, {'name': 'bun', 'colour': paint.image(wear.strand_cloth(0x77777c, 0xe4e4e6))}, at, (0.42, 0.36, 0.4))
    wear.spectacles(p)
    wear.shawl(p, 0xa83248, [top])
    return p


def old_man():
    """Bald on top with a white beard, a green waistcoat over a cream shirt, and a stick."""
    p = Person('old-man', dict(gender='male', years=76, races={'caucasian': 1}, muscle=0.42, weight=0.5, height=0.5, tall=1.7, stoop=12, arms=(11, 5, 18), elbow_right=48, curl_right=2.6,
                               mood={'mouth-corner-puller': 0.55, 'eyebrows-*-inner-up': 0.35, 'eyebrows-*-up': 0.3}, details={'head/head-age-incr': 0.25}))
    shirt, look, faces = outfit(p, 'male_casualsuit03', colours={(0, 1): dict(colour=0x6f6253, folds=0.3, fine=0.2, weave='wool'), None: dict(colour=0xeee4d0, folds=0.1, fine=0.0)})
    top = p.fitted('clothes', shirt, look, faces)
    coat, look, faces = outfit(p, 'male_casualsuit05', drop=(0, 1, 2, 3, 9, 10, 11, 14), colours={None: dict(colour=0x3b6144, folds=0.35, fine=0.2, weave='wool')}, name='waistcoat')
    over = p.fitted('waistcoat', coat, look, faces, lift=0.03)
    boots = shoes(p, 0x664531, 0x8a7a64)
    eye = wear.joint(p, 'eye.L')
    bald = lambda q: wear.smooth(q[:, 1] - eye[1] - np.interp(np.abs(np.arctan2(q[:, 0], q[:, 2] - (eye[2] - 0.95))), [0, 0.6, 0.9, 1.2, 1.5, 3.2], [0.55, 0.5, 0.32, 0.12, -0.1, -0.6]), 0, 0.2) * (q[:, 1] > eye[1] - 0.7)
    face_ = skin(p, [shirt, boots], {'old_caucasian_male/old_lightskinned_male_diffuse.png': 1}, (1.0, 0.93, 0.85), (wear.wash(bald, (205, 152, 116)), cheeks(p, 0.12)), rough=0.03)
    face(p, None, None, 'eyebrow009', 0xd8d4cc, 'grey', 'eyelashes01', 0x8a7a70)
    on = wear.beard_region(p, face_)
    card = {'name': 'locks', 'colour': paint.image(wear.strand_cards(0xcfcac1, 0xffffff, wave=0.05, tip=0.5))}
    eye, m = wear.face_region(p, face_)

    def down(q, n):
        # Away from the lip, and together towards the chin.
        lip = abs(q[0]) < 0.36 and q[1] > m[1] + 0.05
        return np.array([np.sign(q[0]) * 1.1, -0.75, 0.1]) if lip else np.array([-q[0] * 0.55, -1, 0.12])
    chin = np.clip(1.2 - np.abs(face_.points[:, 0]) * 1.1, 0.35, 1)
    wear.tufts(p, face_, on * chin, down, card, 1500, (0.24, 0.66), stand=0.16, spin=0.14, long=lambda q: 0.45 if q[1] > m[1] + 0.03 and abs(q[0]) < 0.4 else 1)
    q = face_.points
    az = np.abs(np.arctan2(q[:, 0], q[:, 2] - (eye[2] - 0.95)))
    y = q[:, 1] - eye[1]
    side = wear.smooth(az, 1.2, 1.45) * wear.smooth(y, np.interp(az, [1.2, 1.5, 1.9, 2.4, 3.2], [0.1, 0.1, 0.05, -0.55, -0.6]), np.interp(az, [1.2, 1.5, 1.9, 2.4, 3.2], [0.2, 0.2, 0.2, -0.4, -0.45])) * wear.smooth(0.75 + 0.1 * np.sin(az * 9) - y, 0, 0.2)
    ear = (np.abs(q[:, 0]) > np.abs(q[y > 0.5][:, 0]).max() * 0.97) & (y < 0.45)
    side = side * ~ear
    wear.tufts(p, face_, side, lambda a, n: np.array([0, -1, -0.55]), card, 620, (0.28, 0.5), stand=0.08, spin=0.12, name='hair')
    wear.stick(p)
    return p


def tights(p):
    """The shape of the covered body, only for fitting cloth around: it is never written."""
    points, uv, faces, groups = mh.base()
    f = [x for x, g in zip(faces, groups) if g == 'helper-tights']
    from make import Part
    return Part('fit', p.posed, f, uv, p.rig.weights, None)


PEOPLE = {'girl': girl, 'woman': woman, 'old-woman': old_woman, 'boy': boy, 'man': man, 'old-man': old_man}


def build(name):
    p = PEOPLE[name]()
    p.shade()
    return p
