// Builds the 3D meshes for each piece from the outlines in profiles.js.
import * as THREE from 'three';
import { PROFILES, ADDONS, headOutline, crossOutline } from './profiles.js';

const V2 = ([x, y]) => new THREE.Vector2(x, y);

/** Lathe normals leave a visible seam once vertices move, so stitch it. */
function smoothSeam(g, rows, segs) {
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let j = 0; j < rows; j++) {
    const a = j, b = segs * rows + j;
    const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
}

function lathe(profile, segs = 56, displace) {
  const pts = profile.map(V2);
  const g = new THREE.LatheGeometry(pts, segs);
  if (displace) {
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      displace(v);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    smoothSeam(g, pts.length, segs);
  }
  return g;
}

/** The bishop's cut: a slanted slot pressed into one side of the mitre. */
function mitreCut(y0, from, to) {
  const c = Math.cos(0.75), s = Math.sin(0.75);
  return (v) => {
    if (v.y < from || v.y > to || v.x < -0.02) return;
    const d = Math.abs((v.y - y0) * c - (v.x - 0.09) * s);
    const w = 0.021;
    if (d > w) return;
    const depth = (1 - Math.max(0, d - w * 0.55) / (w * 0.45)) * Math.min(1, (v.x + 0.02) / 0.05);
    const k = 1 - 0.5 * depth;
    v.x *= k; v.z *= k;
  };
}

function battlement([y, h, r0, r1], count) {
  const gap = 0.24, step = (Math.PI * 2) / count, parts = [];
  for (let i = 0; i < count; i++) {
    const a0 = i * step + gap / 2, a1 = (i + 1) * step - gap / 2;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, r1 - 0.006, a0, a1, false);
    shape.absarc(0, 0, r0 + 0.006, a1, a0, true);
    const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    parts.push(g);
  }
  return parts;
}

function cross([y, h]) {
  const shape = new THREE.Shape(crossOutline(h).map(V2));
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.045, bevelSize: 0.008, bevelThickness: 0.012, bevelSegments: 3 });
  g.translate(0, y, -0.0225);
  return g;
}

// ── Horse head ──────────────────────────────────────────────────────────────
// Defined as a thickness T(x, y) over the silhouette, meshed with surface nets
// so the cheeks, eye, jaw and mane come out as carved relief.

function outlineDistance(poly) {
  return (x, y) => {
    let d = Infinity, inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[j], [bx, by] = poly[i];
      const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
      const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
      d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
      if ((ay > y) !== (by > y) && x < (ex * (y - ay)) / ey + ax) inside = !inside;
    }
    return (inside ? 1 : -1) * Math.sqrt(d);
  };
}

const bump = (x, y, cx, cy, r) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r));
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function segDist(x, y, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay;
  const t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(x - ax - ex * t, y - ay - ey * t);
}

function headField(shape) {
  const dist = outlineDistance(headOutline(shape));
  return (x, y) => {
    const d = dist(x, y);
    if (shape === 'modern') return d < 0 ? d : Math.min(0.13, 0.085 + d * 1.1);
    if (d < -0.05) return d;
    // Broad at the neck and shoulders, slim at the muzzle and ears.
    const muzzle = ss(-0.12, -0.38, x) * ss(0.75, 0.5, y);
    let full = 0.205 - 0.085 * muzzle - 0.09 * ss(0.68, 0.98, y) - 0.03 * ss(0.05, 0.3, y) * ss(0.7, 0.4, y);
    const round = 0.13;
    const q = Math.min(1, Math.max(0, d) / round);
    let t = full * Math.sqrt(1 - (1 - q) ** 2);
    if (d < 0) return d;
    // Mane: slanted cuts along the crest.
    const crest = ss(0.16, 0.03, d) * ss(0.02, 0.1, x + (y - 0.75) * 0.35) * ss(0.02, 0.1, y);
    t += crest * 0.017 * Math.sin((y - x * 0.75) * 46);
    t -= 0.028 * Math.exp(-(((d - 0.165) / 0.018) ** 2)) * ss(0.02, 0.1, x + (y - 0.75) * 0.35);
    // Cheek, eye, nostril, mouth.
    t += 0.035 * bump(x, y, -0.1, 0.5, 0.11);
    t -= 0.02 * Math.exp(-(((Math.hypot(x + 0.1, y - 0.5) - 0.135) / 0.02) ** 2)) * ss(0.0, -0.08, x - 0.02) ;
    t -= 0.035 * bump(x, y, -0.135, 0.7, 0.05);
    t += 0.045 * bump(x, y, -0.135, 0.695, 0.026);
    t -= 0.045 * bump(x, y, -0.375, 0.43, 0.026);
    t += 0.018 * bump(x, y, -0.36, 0.45, 0.05);
    t -= 0.05 * Math.exp(-((segDist(x, y, -0.4, 0.345, -0.27, 0.385) / 0.011) ** 2));
    t -= 0.05 * bump(x, y, 0.005, 0.935, 0.03);
    return Math.max(t, 0.004);
  };
}

function surfaceNets(field, min, max, n) {
  const [nx, ny, nz] = n, size = max.map((m, i) => (m - min[i]) / (n[i] - 1));
  const at = (i, j, k) => i + nx * (j + ny * k);
  const val = new Float32Array(nx * ny * nz);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const T = field(min[0] + i * size[0], min[1] + j * size[1]);
    for (let k = 0; k < nz; k++) {
      const z = Math.abs(min[2] + k * size[2]);
      val[at(i, j, k)] = T < 0 ? Math.max(-T, z - 0.004) : z - T;
    }
  }
  const pos = [], idx = [], cell = new Int32Array(nx * ny * nz).fill(-1);
  const corner = [];
  for (let c = 0; c < 8; c++) corner.push([c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  const edges = [];
  for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) edges.push([a, a | bit]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = corner.map(([a, b, c]) => val[at(i + a, j + b, k + c)]);
    const neg = v.filter((q) => q < 0).length;
    if (!neg || neg === 8) continue;
    const s = [0, 0, 0];
    let count = 0;
    for (const [a, b] of edges) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      for (let d = 0; d < 3; d++) s[d] += corner[a][d] + (corner[b][d] - corner[a][d]) * t;
      count++;
    }
    cell[at(i, j, k)] = pos.length / 3;
    pos.push(min[0] + (i + s[0] / count) * size[0], min[1] + (j + s[1] / count) * size[1], min[2] + (k + s[2] / count) * size[2]);
  }
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = val[at(i, j, k)] < 0;
    if (v !== val[at(i + 1, j, k)] < 0) quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)], !v);
    if (v !== val[at(i, j + 1, k)] < 0) quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)], !v);
    if (v !== val[at(i, j, k + 1)] < 0) quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)], !v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function horseHead(shape, y) {
  const s = 0.8;
  const g = surfaceNets(headField(shape), [-0.47, -0.03, -0.27], [0.38, 1.06, 0.27], [96, 122, 58]);
  g.scale(s, s, s);
  g.translate(0, y, 0);
  return g;
}

const cache = {};
/** Returns { p: [geometry…], n: […], … } for a shape set. */
export function pieceGeometry(shape) {
  if (cache[shape]) return cache[shape];
  const P = PROFILES[shape], A = ADDONS[shape];
  const staunton = shape === 'staunton';
  // Eight points on the queen's crown.
  const rim = staunton ? [1.185, 0.17, 0.034, 9] : [1.09, 0.17, 0.03, 6];
  const crown = (v) => {
    const r = Math.hypot(v.x, v.z);
    if (v.y < rim[0] || v.y > rim[0] + 0.05 || r < rim[1]) return;
    v.y += rim[2] * Math.cos(Math.atan2(v.z, v.x) * rim[3]);
  };
  return (cache[shape] = {
    p: [lathe(P.p)],
    r: [lathe(P.r), ...battlement(A.battlement, staunton ? 6 : 4)],
    n: [lathe(P.n), horseHead(shape, A.head)],
    b: [lathe(P.b, 96, staunton ? mitreCut(0.93, 0.79, 1.07) : mitreCut(0.82, 0.66, 1.0))],
    q: [lathe(P.q, 90, crown)],
    k: [lathe(P.k), cross(A.cross)],
  });
}
