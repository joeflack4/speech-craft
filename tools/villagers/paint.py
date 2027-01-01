"""Textures: recolouring the pack's cloth, hair and skin, and weaves made from nothing for the parts made here."""
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def rgb(h):
    return np.array([h >> 16 & 255, h >> 8 & 255, h & 255], float)


@lru_cache(8)
def load(path, size=None, mode='RGBA'):
    im = Image.open(path).convert(mode)
    if size and im.size[0] != size:
        im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im).astype(float)


def grey(a):
    return a[..., :3] @ np.array([0.299, 0.587, 0.114])


def blur(a, r):
    if a.ndim == 3:
        return np.dstack([blur(a[..., i], r) for i in range(a.shape[2])])
    k = np.exp(-0.5 * (np.arange(-int(3 * r) - 1, int(3 * r) + 2) / r) ** 2)
    k /= k.sum()
    p = len(k) // 2
    b = np.pad(a, p, mode='edge')
    n = [b.shape[0] + len(k) - 1, b.shape[1] + len(k) - 1]
    f = np.fft.irfft2(np.fft.rfft2(b, n) * np.fft.fft(k, n[0])[:, None] * np.fft.rfft(k, n[1])[None, :], n)
    return f[2 * p:2 * p + a.shape[0], 2 * p:2 * p + a.shape[1]]


def normal_from(height, strength):
    """A normal map (OpenGL way up, as glTF has it) from heights, for a texture that repeats."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(height)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 127.5 + 127.5


def mask(size, polygons, grow=6):
    """Where some faces are in a texture. `polygons` have their points from 0 to 1, y down."""
    im = Image.new('L', size, 0)
    d = ImageDraw.Draw(im)
    for p in polygons:
        d.polygon([(x * size[0], y * size[1]) for x, y in p], fill=255)
    if grow:
        im = im.filter(ImageFilter.MaxFilter(grow * 2 + 1))
    return np.asarray(im) > 127


def spread(a, good, r=12):
    """Fills what isn't used with what is near it, so that no edge shows a seam when the texture is seen small."""
    g = good.astype(float)
    out = a.copy()
    near = blur(g, r)
    for i in range(3):
        fill = blur(a[..., i] * g, r) / np.maximum(near, 1e-4)
        mean = (a[..., i] * g).sum() / max(g.sum(), 1)
        fill = np.where(near > 0.004, fill, mean)
        out[..., i] = np.where(good, a[..., i], fill)
    return out


def image(a):
    return Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8))


def noise(size, cells, seed):
    """Smooth blotches from -1 to 1 that repeat at the edges."""
    r = np.random.default_rng(seed).standard_normal((size, size))
    f = np.fft.fftfreq(size) * size
    k = np.exp(-(f[:, None] ** 2 + f[None, :] ** 2) / (2 * cells * cells))
    n = np.fft.ifft2(np.fft.fft2(r) * k).real
    return np.clip(n / (n.std() * 2.5), -1, 1)


def weave(kind, size=512):
    """Heights (0 to 1) and shade (about 1) of a cloth that repeats: 'linen', 'wool', 'knit' or 'leather'."""
    y, x = np.mgrid[0:size, 0:size] / size * 2 * np.pi
    if kind == 'linen':
        n = 64
        wob = noise(size, 10, 1) * 0.5
        warp, weft = np.abs(np.sin(x * n / 2 + wob)), np.abs(np.sin(y * n / 2 + wob))
        over = (np.floor(x * n / 2 / np.pi) + np.floor(y * n / 2 / np.pi)) % 2
        h = np.where(over > 0, warp, weft)
        h = h * (0.8 + 0.2 * noise(size, 40, 2))
        shade = 0.9 + 0.1 * h + 0.045 * noise(size, 6, 3) + 0.04 * noise(size, 70, 4)
    elif kind == 'wool':
        h = 0.5 + 0.25 * noise(size, 90, 5) + 0.25 * np.sin((x + y) * 48) * 0.6
        shade = 0.95 + 0.06 * noise(size, 80, 6) + 0.05 * noise(size, 8, 7)
    elif kind == 'knit':
        cols, rows = 26, 34
        u, v = (x / 2 / np.pi * cols) % 1, y / 2 / np.pi * rows
        lean = np.abs(u - 0.5) * 2
        s = (v + lean * 0.75) % 1
        h = np.sqrt(np.clip(1 - (2 * s - 1) ** 2, 0, 1)) * np.sqrt(np.clip(1 - (np.abs(lean - 0.5) * 2) ** 4, 0, 1))
        h = h * (0.9 + 0.1 * noise(size, 60, 8))
        shade = 0.72 + 0.3 * h + 0.03 * noise(size, 10, 9)
    else:
        h = 0.5 + 0.3 * noise(size, 55, 10) + 0.2 * noise(size, 16, 11)
        shade = 0.95 + 0.1 * noise(size, 5, 12) + 0.07 * noise(size, 50, 13)
        scratch = noise(size, 120, 14)
        shade += np.where(scratch > 0.85, 0.08, 0)
    return np.clip(h, 0, 1), shade
