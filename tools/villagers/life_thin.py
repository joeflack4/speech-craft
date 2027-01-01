"""Takes triangles out of a shape where nobody will miss them: points are let into a neighbour, flattest places first."""
import collections
import heapq

import numpy as np

from make import triangles


def thin(part, want, matter=None, shapes=(), lock=None):
    """`want`: how many triangles to leave. `matter`: how much each point counts. `shapes`: other forms the part takes
    (the moves of a face), which must keep theirs too. Edges and seams of the picture stay. Points keep all they have."""
    tris = [list(t) for t in part.corners]
    n = len(part.points)
    poses = [part.points] + [part.points + d for d in shapes]
    matter = np.ones(n) if matter is None else matter
    uvs = collections.defaultdict(set)
    at = collections.defaultdict(set)
    for i, t in enumerate(tris):
        for v, x in t:
            uvs[v].add(x)
            at[v].add(i)
    edges = collections.Counter(tuple(sorted((t[a][0], t[b][0]))) for t in tris for a, b in ((0, 1), (1, 2), (2, 0)))
    fixed = np.zeros(n, bool) if lock is None else lock.copy()
    for (a, b), c in edges.items():
        if c != 2:
            fixed[a] = fixed[b] = True
    for v, x in uvs.items():
        if len(x) > 1:
            fixed[v] = True
    Q = np.zeros((len(poses), n, 4, 4))
    ids = np.array([[c[0] for c in t] for t in tris])
    for k, p in enumerate(poses):
        a, b, c = (p[ids[:, i]] for i in range(3))
        m = np.cross(b - a, c - a)
        size = np.linalg.norm(m, axis=1, keepdims=True)
        m = m / np.maximum(size, 1e-12)
        f = np.concatenate([m, -(m * a).sum(1, keepdims=True)], 1)
        q = f[:, :, None] * f[:, None, :] * size[:, None]
        for i in range(3):
            np.add.at(Q[k], ids[:, i], q)
    P = [np.c_[p, np.ones(n)] for p in poses]

    def cost(u, v):
        e = 0.0
        for k in range(len(poses)):
            x = P[k][v]
            e += x @ (Q[k][u] + Q[k][v]) @ x
        d = part.points[u] - part.points[v]
        return (e + 2e-5 * (d @ d)) * matter[u]
    near = lambda v: {c[0] for i in at[v] for c in tris[i]} - {v}
    version = np.zeros(n, int)
    heap = []

    def put(u):
        if fixed[u] or not at[u]:
            return
        best = min(((cost(u, v), v) for v in near(u)), default=None)
        if best:
            heapq.heappush(heap, (best[0], u, best[1], version[u]))
    for u in list(at):
        put(u)
    left = len(tris)
    alive = [True] * len(tris)
    while left > want and heap:
        _, u, v, ver = heapq.heappop(heap)
        if ver != version[u] or not at[u] or not at[v]:
            continue
        both = at[u] & at[v]
        if len(both) != 2 or len(near(u) & near(v)) != 2:
            continue
        x = next(c[1] for c in tris[next(iter(both))] if c[0] == v)
        ok = True
        for i in at[u] - both:
            a = [part.points[c[0]] for c in tris[i]]
            b = [part.points[v] if c[0] == u else part.points[c[0]] for c in tris[i]]
            m0, m1 = np.cross(a[1] - a[0], a[2] - a[0]), np.cross(b[1] - b[0], b[2] - b[0])
            if m0 @ m1 < 0.3 * np.linalg.norm(m0) * np.linalg.norm(m1) or np.linalg.norm(m1) < 1e-7:
                ok = False
                break
        if not ok:
            version[u] += 1
            continue
        round_ = near(u)
        for i in list(both):
            alive[i] = False
            left -= 1
            for c in tris[i]:
                at[c[0]].discard(i)
        for i in list(at[u]):
            tris[i] = [(v, x) if c[0] == u else c for c in tris[i]]
            at[v].add(i)
        at[u].clear()
        for k in range(len(poses)):
            Q[k][v] += Q[k][u]
        for w in round_ | near(v):
            version[w] += 1
            put(w)
    part.faces = [[tuple(c) for c in t] for t, a in zip(tris, alive) if a]
    part.corners = triangles(part.faces)
    part.tris = np.array([[c[0] for c in t] for t in part.corners])
    return part
