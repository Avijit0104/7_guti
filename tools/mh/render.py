# A tiny software renderer for previews (no GPU here): orthographic, z-buffered, smooth Lambert + soft light.
import numpy as np
from PIL import Image

def normals(v, tris):
    n = np.zeros_like(v)
    fn = np.cross(v[tris[:, 1]] - v[tris[:, 0]], v[tris[:, 2]] - v[tris[:, 0]])
    for k in range(3): np.add.at(n, tris[:, k], fn)
    l = np.linalg.norm(n, axis=1, keepdims=True); l[l == 0] = 1
    return n / l

def render(v, tris, col, size=512, center=None, span=None, yaw=0.0, light=(0.3, 0.5, 1.0), bg=(40, 36, 44), tex=None, uv=None):
    """v: (N,3), tris: (M,3), col: (N,3) 0..1 per vertex (or tex+uv per corner: uv (M,3,2))"""
    c, s = np.cos(yaw), np.sin(yaw)
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    p = (v - (center if center is not None else v.mean(0))) @ R.T
    nrm = normals(v, tris) @ R.T
    span = span or (p[:, :2].max(0) - p[:, :2].min(0)).max() * 1.1
    sc = size / span
    X = p[:, 0] * sc + size / 2; Y = size / 2 - p[:, 1] * sc; Z = p[:, 2]
    img = np.zeros((size, size, 3)); img[:] = np.array(bg) / 255; zb = np.full((size, size), -1e9)
    L = np.array(light, float); L /= np.linalg.norm(L)
    for t_i, t in enumerate(tris):
        x, y, z = X[t], Y[t], Z[t]
        x0, x1 = int(max(0, np.floor(x.min()))), int(min(size - 1, np.ceil(x.max())))
        y0, y1 = int(max(0, np.floor(y.min()))), int(min(size - 1, np.ceil(y.max())))
        if x0 > x1 or y0 > y1: continue
        d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(d) < 1e-9: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / d
        b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / d
        g = 1 - a - b
        m = (a >= -1e-4) & (b >= -1e-4) & (g >= -1e-4)
        if not m.any(): continue
        zz = a * z[0] + b * z[1] + g * z[2]
        sub = zb[y0:y1 + 1, x0:x1 + 1]
        m &= zz > sub
        if not m.any(): continue
        n = a[..., None] * nrm[t[0]] + b[..., None] * nrm[t[1]] + g[..., None] * nrm[t[2]]
        n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
        if tex is not None:
            u = a[..., None] * uv[t_i, 0] + b[..., None] * uv[t_i, 1] + g[..., None] * uv[t_i, 2]
            H, Wd = tex.shape[:2]
            cc = tex[np.clip(((1 - u[..., 1]) * H).astype(int), 0, H - 1), np.clip((u[..., 0] * Wd).astype(int), 0, Wd - 1), :3]
        else:
            cc = a[..., None] * col[t[0]] + b[..., None] * col[t[1]] + g[..., None] * col[t[2]]
        lam = np.clip(n @ L, 0, 1); wrap = np.clip((n @ L + 0.4) / 1.4, 0, 1)
        sh = 0.28 + 0.55 * wrap + 0.25 * lam ** 8
        rgb = np.clip(cc * sh[..., None], 0, 1)
        sub[m] = zz[m]
        img[y0:y1 + 1, x0:x1 + 1][m] = rgb[m]
    return Image.fromarray((img ** (1 / 1.0) * 255).astype(np.uint8))
