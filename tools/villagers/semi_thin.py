"""Takes points out of a part where its shape doesn't need them. A point goes into one of its neighbours, so what is left
keeps its own bones, texture places, morphs and way of facing."""
import heapq

import numpy as np

from make import Part


def thin(part, target, dear=None, flat=0.35, hold=None):
    """Down to `target` triangles, if it can. `dear` says for each point how much more it costs to take it out,
    and `hold` which ones must stay."""
    q = part.points
    tri = part.tris.copy()
    tex = np.array([[c[1] for c in t] for t in part.corners])
    alive = np.ones(len(tri), bool)
    if len(tri) <= target:
        return part
    a, b, c = q[tri[:, 0]], q[tri[:, 1]], q[tri[:, 2]]
    n = np.cross(b - a, c - a)
    area = np.linalg.norm(n, axis=1)
    n = n / np.maximum(area, 1e-12)[:, None]
    plane = np.c_[n, -(n * a).sum(1)]
    Q = np.zeros((len(q), 4, 4))
    k = plane[:, :, None] * plane[:, None, :] * np.sqrt(area + 1e-9)[:, None, None]
    for i in range(3):
        np.add.at(Q, tri[:, i], k)
    at = [set() for _ in q]
    texs = [set() for _ in q]
    for i, (t, x) in enumerate(zip(tri.tolist(), tex.tolist())):
        for v, u in zip(t, x):
            at[v].add(i), texs[v].add(u)
    edges = {}
    for t in tri.tolist():
        for x, y in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            e = (min(x, y), max(x, y))
            edges[e] = edges.get(e, 0) + 1
    fixed = np.array([len(x) != 1 for x in texs])
    if hold is not None:
        fixed |= hold
    for (x, y), m in edges.items():
        if m != 2:
            fixed[x] = fixed[y] = True
    dear = np.ones(len(q)) if dear is None else dear
    stamp = np.zeros(len(q), int)

    def cost(u, v):
        p = np.append(q[v], 1)
        d = q[v] - q[u]
        return (p @ Q[u] @ p + 1e-5 * (d @ d)) * dear[u] + 1e-9
    near = lambda u: {w for i in at[u] for w in tri[i].tolist()} - {u}
    heap = []

    def push(u):
        if not fixed[u]:
            for v in near(u):
                heapq.heappush(heap, (cost(u, v), u, v, stamp[u], stamp[v]))
    for u in range(len(q)):
        push(u)
    left = int(alive.sum())
    while heap and left > target:
        _, u, v, su, sv = heapq.heappop(heap)
        if stamp[u] != su or stamp[v] != sv or not at[u]:
            continue
        both = at[u] & at[v]
        if len(both) != 2 or len(near(u) & near(v)) != 2:
            continue
        corner = {int(tex[i][list(tri[i]).index(v)]) for i in both}
        if len(corner) != 1:
            continue
        ok = True
        for i in at[u] - both:
            t = tri[i]
            now = np.where(t == u, v, t)
            m = np.cross(q[now[1]] - q[now[0]], q[now[2]] - q[now[0]])
            l = np.linalg.norm(m)
            if l < 1e-9 or m @ n[i] / l < flat:
                ok = False
                break
        if not ok:
            continue
        for i in both:
            alive[i] = False
            for w in tri[i].tolist():
                at[w].discard(i)
        for i in list(at[u]):
            s = tri[i] == u
            tex[i][s] = next(iter(corner))
            tri[i][s] = v
            m = np.cross(q[tri[i][1]] - q[tri[i][0]], q[tri[i][2]] - q[tri[i][0]])
            n[i] = m / max(np.linalg.norm(m), 1e-12)
            at[v].add(i)
        at[u] = set()
        Q[v] += Q[u]
        left -= 2
        stamp[u] += 1
        stamp[v] += 1
        push(v)
        for w in near(v):
            if not fixed[w]:
                heapq.heappush(heap, (cost(w, v), w, v, stamp[w], stamp[v]))
    tri, tex = tri[alive], tex[alive]
    used = np.unique(tri)
    index = np.full(len(q), -1)
    index[used] = np.arange(len(used))
    faces = [[(int(index[v]), int(u)) for v, u in zip(t, x)] for t, x in zip(tri, tex)]
    new = Part(part.name, q[used], faces, part.uv, part.weights[used], part.look, {m: d[used] for m, d in part.morphs.items()}, part.tint[used], part.normal[used])
    new.shade = part.shade[used]
    new.own = part.own[used] if part.own is not None else None
    new.still = getattr(part, 'still', False)
    return new
