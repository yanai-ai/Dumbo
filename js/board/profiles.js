// Outlines of every piece, in units of one board square. Turned pieces are a
// half-profile (radius, height); the knight is a side view facing left.
// Both the 3D meshes and the flat icons are generated from these.

class Profile {
  constructor() { this.pts = []; }
  L(x, y) { this.pts.push([x, y]); return this; }
  Q(cx, cy, x, y, n = 8) {
    const [ax, ay] = this.pts.at(-1);
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      this.pts.push([u * u * ax + 2 * u * t * cx + t * t * x, u * u * ay + 2 * u * t * cy + t * t * y]);
    }
    return this;
  }
  C(x1, y1, x2, y2, x, y, n = 18) {
    const [ax, ay] = this.pts.at(-1);
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      this.pts.push([
        u ** 3 * ax + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x,
        u ** 3 * ay + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y]);
    }
    return this;
  }
  /** Rounded disc of radius r and thickness t sitting on the current height. */
  disc(r, t) {
    const y = this.pts.at(-1)[1], b = Math.min(t * 0.5, 0.03);
    return this.L(r - b, y).Q(r, y, r, y + t / 2, 6).Q(r, y + t, r - b, y + t, 6);
  }
  /** Sphere of radius R centred at height c, starting where the neck (radius n) meets it. */
  ball(R, c, n, steps = 20) {
    const a0 = -Math.acos(Math.min(1, n / R));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (Math.PI / 2 - a0) * (i / steps);
      this.pts.push([Math.max(0, R * Math.cos(a)), c + R * Math.sin(a)]);
    }
    return this;
  }
  base(R) {
    this.L(0, 0).L(R * 0.95, 0).Q(R, 0, R, 0.03, 5).L(R, 0.07).Q(R, 0.105, R * 0.94, 0.11, 6)
      .L(R * 0.9, 0.115).Q(R * 0.9, 0.125, R * 0.915, 0.14, 4).Q(R * 0.92, 0.205, R * 0.72, 0.225, 9).L(R * 0.68, 0.232);
    return this;
  }
}

const S = {};
S.p = new Profile().base(0.29).C(0.13, 0.27, 0.105, 0.36, 0.09, 0.5).L(0.1, 0.505).disc(0.17, 0.045).L(0.1, 0.555).ball(0.155, 0.685, 0.1).pts;
S.r = new Profile().base(0.33).C(0.19, 0.28, 0.175, 0.45, 0.165, 0.62).L(0.18, 0.625).disc(0.235, 0.05)
  .L(0.2, 0.68).Q(0.205, 0.735, 0.25, 0.745, 6).L(0.255, 0.752).L(0.255, 0.835).L(0.25, 0.84).L(0.17, 0.84).L(0.165, 0.835).L(0.16, 0.8).L(0, 0.795).pts;
S.b = new Profile().base(0.32).C(0.15, 0.29, 0.105, 0.42, 0.09, 0.66).L(0.1, 0.665).disc(0.195, 0.04).L(0.115, 0.707).disc(0.15, 0.035).L(0.09, 0.745)
  .C(0.12, 0.76, 0.175, 0.82, 0.172, 0.89, 26).C(0.168, 0.97, 0.09, 1.04, 0.035, 1.085, 34).L(0.03, 1.092).ball(0.045, 1.125, 0.03, 12).pts;
S.q = new Profile().base(0.36).C(0.17, 0.3, 0.115, 0.5, 0.1, 0.82).L(0.11, 0.825).disc(0.215, 0.045).L(0.13, 0.872).disc(0.165, 0.035).L(0.108, 0.91)
  .C(0.112, 1.02, 0.15, 1.1, 0.215, 1.185, 20).L(0.218, 1.195).L(0.21, 1.215).L(0.19, 1.215).L(0.175, 1.19).Q(0.12, 1.25, 0.045, 1.262, 10).ball(0.05, 1.3, 0.035, 14).pts;
S.k = new Profile().base(0.375).C(0.18, 0.31, 0.125, 0.52, 0.112, 0.88).L(0.12, 0.885).disc(0.23, 0.045).L(0.14, 0.932).disc(0.175, 0.035).L(0.118, 0.97)
  .C(0.122, 1.08, 0.16, 1.17, 0.21, 1.26, 20).Q(0.215, 1.285, 0.195, 1.29, 6).Q(0.12, 1.34, 0.05, 1.352, 10).L(0.05, 1.36).disc(0.065, 0.035).L(0, 1.398).pts;
S.n = new Profile().base(0.33).Q(0.2, 0.238, 0.2, 0.25, 4).L(0.24, 0.252).disc(0.25, 0.04).L(0, 0.294).pts;

const M = {};
const foot = (R) => new Profile().L(0, 0).L(R - 0.02, 0).Q(R, 0, R, 0.02, 4).L(R, 0.075).Q(R, 0.095, R - 0.02, 0.095, 4);
M.p = foot(0.26).L(0.2, 0.1).L(0.085, 0.45).ball(0.165, 0.59, 0.085).pts;
M.r = foot(0.3).L(0.235, 0.1).L(0.235, 0.64).L(0.23, 0.645).L(0.15, 0.645).L(0.145, 0.64).L(0.14, 0.6).L(0, 0.6).pts;
M.b = foot(0.29).L(0.23, 0.1).C(0.1, 0.4, 0.1, 0.5, 0.13, 0.6).C(0.2, 0.74, 0.11, 0.9, 0.012, 1.03, 40).L(0, 1.034).pts;
M.q = foot(0.33).L(0.26, 0.1).C(0.1, 0.5, 0.1, 0.8, 0.225, 1.1, 30).L(0.215, 1.12).L(0.19, 1.12).Q(0.12, 1.02, 0.06, 1.05, 8).ball(0.085, 1.13, 0.05).pts;
M.k = foot(0.34).L(0.275, 0.1).C(0.13, 0.5, 0.13, 0.85, 0.2, 1.17, 30).L(0.19, 1.185).L(0, 1.185).pts;
M.n = foot(0.3).L(0, 0.096).pts;

export const PROFILES = { staunton: S, modern: M };

/** Height at which add-ons (cross, battlements, horse head) start. */
export const ADDONS = {
  staunton: { cross: [1.385, 0.215], battlement: [0.832, 0.105, 0.17, 0.255], head: 0.285 },
  modern: { cross: [1.17, 0.2], battlement: [0.638, 0.12, 0.15, 0.235], head: 0.09 },
};

// Horse head. Coordinates run x −0.44…0.36, y 0…1.02 and are scaled when used.
const HEAD = {
  staunton: [
    [0.27, 0], [0.315, 0.1], [0.335, 0.24], [0.325, 0.4], [0.285, 0.56], [0.215, 0.71], [0.125, 0.82], [0.065, 0.87],
    [0.045, 0.95], [0.012, 1.02], [-0.035, 0.955], [-0.06, 0.89], [-0.12, 0.845], [-0.18, 0.77], [-0.245, 0.665], [-0.325, 0.56],
    [-0.395, 0.48], [-0.43, 0.415], [-0.425, 0.355], [-0.385, 0.315], [-0.335, 0.32], [-0.315, 0.285], [-0.265, 0.27], [-0.215, 0.305],
    [-0.15, 0.365], [-0.085, 0.39], [-0.055, 0.365], [-0.075, 0.295], [-0.15, 0.2], [-0.215, 0.1], [-0.235, 0]],
  modern: [
    [0.22, 0], [0.24, 0.3], [0.2, 0.62], [0.08, 0.88], [0.02, 1.0], [-0.06, 0.86], [-0.2, 0.7], [-0.38, 0.5], [-0.4, 0.4],
    [-0.33, 0.32], [-0.2, 0.37], [-0.08, 0.4], [-0.12, 0.25], [-0.2, 0]],
};

export function headOutline(shape) {
  const p = HEAD[shape], out = [];
  const seg = shape === 'modern' ? 1 : 5;
  for (let i = 0; i < p.length; i++) {
    if (seg === 1) { out.push(p[i]); continue; }
    const [a, b, c, d] = [p[(i - 1 + p.length) % p.length], p[i], p[(i + 1) % p.length], p[(i + 2) % p.length]];
    // Keep the flat bottom straight; curve everything else.
    if (i === p.length - 1) { out.push(b); continue; }
    for (let k = 0; k < seg; k++) {
      const t = k / seg, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  return out;
}

export const crossOutline = (h) => {
  const w = h * 0.42, t = h * 0.12, u = h * 0.19, m = h * 0.56;
  return [[-u, 0], [u, 0], [t * 0.8, m - t], [w, m - u], [w, m + u], [t * 0.8, m + t], [u, h], [-u, h], [-t * 0.8, m + t], [-w, m + u], [-w, m - u], [-t * 0.8, m - t]];
};

/** SVG path data for a flat icon in a 100×100 box. */
export function iconPath(shape, type) {
  // Shorter pieces are drawn relatively larger so all six read at small sizes.
  const scale = { p: 74, r: 76, n: 74, b: 66, q: 61, k: 55 }[type] * (shape === 'modern' ? 1.08 : 1);
  const X = (x) => (50 + x * scale).toFixed(1), Y = (y) => (92 - y * scale).toFixed(1);
  const poly = (pts) => 'M' + pts.map(([x, y]) => `${X(x)} ${Y(y)}`).join('L') + 'Z';
  const half = PROFILES[shape][type].slice(1);
  let d = poly([...half, ...half.slice().reverse().map(([x, y]) => [-x, y])]);
  const add = ADDONS[shape];
  if (type === 'k') d += poly(crossOutline(add.cross[1]).map(([x, y]) => [x, y + add.cross[0]]));
  if (type === 'n') d += poly(headOutline(shape).map(([x, y]) => [x * 0.8, y * 0.8 + add.head - 0.01]));
  if (type === 'r') {
    const [y, h, , r] = add.battlement;
    for (const [a, b] of [[-1, -0.55], [-0.24, 0.24], [0.55, 1]]) d += poly([[a * r, y - 0.02], [b * r, y - 0.02], [b * r, y + h], [a * r, y + h]]);
  }
  return d;
}
