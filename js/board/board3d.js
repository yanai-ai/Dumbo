// The 3D board: scene, camera, piece animation, highlights and picking.
// It only knows about squares and pieces; the rules live in board.js callers.
import * as THREE from 'three';
import { OrbitControls } from '../../vendor/three/OrbitControls.js';
import { makeMaterial, studioEnvironment } from './materials.js';
import { pieceGeometry } from './geometry.js';
import { HIGHLIGHT } from './looks.js';
import { FILES, SQUARES, clamp, arrowOutline } from '../util.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const FOV = 30;
const TOP = 0; // height of the playing surface
const LIFT = 0.3; // how far a selected piece hovers above it

export const squareToXZ = (sq) => [FILES.indexOf(sq[0]) - 3.5, 4.5 - +sq[1]];
const xzToSquare = (x, z) => {
  const f = Math.floor(x + 4), r = 8 - Math.floor(z + 4);
  return f >= 0 && f < 8 && r >= 1 && r <= 8 ? FILES[f] + r : null;
};

function addLights(scene, shadows) {
  const key = new THREE.DirectionalLight('#fff0da', 1.7);
  key.position.set(-6.5, 9, 3.2);
  if (shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 2, far: 24 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 5;
  }
  const rim = new THREE.DirectionalLight('#ffd9a0', 1.9);
  rim.position.set(6, 5, -7);
  scene.add(key, rim, new THREE.AmbientLight('#fff4e4', 0.12));
}

function makeSquares(settings, low, env) {
  const group = new THREE.Group();
  const tile = new THREE.BoxGeometry(0.992, 0.12, 0.992);
  for (const dark of [false, true]) {
    const mat = makeMaterial(settings.boardFinish, dark ? settings.darkSquare : settings.lightSquare, { board: true, low, env });
    const mesh = new THREE.InstancedMesh(tile, mat, 32);
    const m = new THREE.Matrix4();
    let n = 0;
    for (const sq of SQUARES) {
      const [x, z] = squareToXZ(sq);
      if (((FILES.indexOf(sq[0]) + +sq[1]) % 2 === 1) !== dark) continue;
      mesh.setMatrixAt(n++, m.makeTranslation(x, TOP - 0.06, z));
    }
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

function roundedSlab(size, radius, height, material) {
  const s = size / 2, shape = new THREE.Shape();
  shape.moveTo(-s + radius, -s).lineTo(s - radius, -s).quadraticCurveTo(s, -s, s, -s + radius)
    .lineTo(s, s - radius).quadraticCurveTo(s, s, s - radius, s).lineTo(-s + radius, s)
    .quadraticCurveTo(-s, s, -s, s - radius).lineTo(-s, -s + radius).quadraticCurveTo(-s, -s, -s + radius, -s);
  const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4, curveSegments: 8 });
  g.rotateX(Math.PI / 2);
  return new THREE.Mesh(g, material);
}

function label(text, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.font = '400 96px "Federo", sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = color;
  x.fillText(text, 64, 68);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** Round grade symbol that floats at the corner of a square. */
function badgeSprite(sign, color, ink) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.strokeStyle = '#ffffff';
  x.lineWidth = 7;
  x.beginPath();
  x.arc(64, 64, 56, 0, 7);
  x.fill();
  x.stroke();
  x.fillStyle = ink;
  x.font = `800 ${sign.length > 1 ? 66 : 80}px "Schibsted Grotesk", "Segoe UI Symbol", sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(sign, 64, 69);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, toneMapped: false }));
  s.scale.setScalar(0.5);
  s.renderOrder = 12;
  s.userData.shared = true; // sprites share one built-in geometry
  return s;
}

function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
    if (o.geometry && !o.userData.shared) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}

export class Board3D {
  constructor(host, settings) {
    this.host = host;
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.transmissionResolutionScale = 0.7;
    this.el = this.renderer.domElement;
    this.el.className = 'canvas3d';
    host.append(this.el);

    this.scene = new THREE.Scene();
    this.scene.environment = studioEnvironment(this.renderer);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80);
    this.controls = new OrbitControls(this.camera, this.el);
    Object.assign(this.controls, { enablePan: false, enableDamping: false, minPolarAngle: 0.02, maxPolarAngle: 1.4, rotateSpeed: 0.7, zoomSpeed: 0.6 });
    this.controls.addEventListener('change', () => { if (!this.cameraMove) this.userMoved = true; this.dirty = true; });

    this.pieces = new Map();
    this.anims = new Set();
    this.boardGroup = new THREE.Group();
    this.overlayGroup = new THREE.Group();
    this.scene.add(this.boardGroup, this.overlayGroup);
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP);
    this.side = 'w';

    // Touch: a swipe scrolls the page unless it starts on a board that is in use.
    this.el.style.touchAction = 'pan-y';
    this.el.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      if (e.touches.length > 1 || (this.interactive && this.pick(t.clientX, t.clientY).square)) e.preventDefault();
    }, { passive: false });
    this.el.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!this.gone) this.onLost?.(); });
    this.el.addEventListener('webglcontextrestored', () => { if (!this.gone) this.onRestored?.(); });

    this.applyLook();
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    this.resize();
    this.loop = this.loop.bind(this);
    this.frame = requestAnimationFrame(this.loop);
  }

  get low() { return this.settings.quality === 'low'; }

  applyLook() {
    const s = this.settings, low = this.low, env = this.scene.environment;
    this.renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !low;
    this.scene.children.filter((o) => o.isLight).forEach((l) => { l.dispose?.(); this.scene.remove(l); });
    addLights(this.scene, !low);

    disposeTree(this.boardGroup);
    this.boardGroup.clear();
    this.boardGroup.add(makeSquares(s, low, env));
    const frame = roundedSlab(9.15, 0.12, 0.34, makeMaterial(['metal', 'glass', 'frosted', 'marble'].includes(s.boardFinish) ? 'gloss' : s.boardFinish, s.frame, { board: true, low, env }));
    frame.position.y = TOP - 0.055;
    frame.receiveShadow = true;
    this.boardGroup.add(frame);
    const trim = makeMaterial('metal', s.trim, { board: true, env });
    for (const [w, d, x, z] of [[8.12, 0.05, 0, 4.035], [8.12, 0.05, 0, -4.035], [0.05, 8.12, 4.035, 0], [0.05, 8.12, -4.035, 0]]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), trim);
      strip.position.set(x, TOP - 0.022, z);
      this.boardGroup.add(strip);
    }
    if (s.coords) {
      const put = (text, x, z, ry) => {
        const m = label(text, s.trim);
        m.position.set(x, TOP + 0.002, z);
        m.rotation.z = ry;
        this.boardGroup.add(m);
      };
      for (let i = 0; i < 8; i++) {
        put(FILES[i], i - 3.5, this.side === 'w' ? 4.3 : -4.3, this.side === 'w' ? 0 : Math.PI);
        put(String(8 - i), -4.3, i - 3.5, this.side === 'w' ? 0 : Math.PI);
        put(String(8 - i), 4.3, i - 3.5, this.side === 'w' ? 0 : Math.PI);
      }
    }
    this.mats?.w.dispose();
    this.mats?.b.dispose();
    this.mats = { w: makeMaterial(s.finish, s.whitePiece, { low, env }), b: makeMaterial(s.finish, s.blackPiece, { low, env }) };
    this.geo = pieceGeometry(s.shape);
    for (const [sq, obj] of [...this.pieces]) {
      const { piece } = obj.userData;
      this.scene.remove(obj);
      this.pieces.set(sq, this.build(piece, sq));
    }
    this.setOverlay(this.overlay || {});
    this.dirty = true;
  }

  build(piece, sq) {
    const g = new THREE.Group();
    for (const geometry of this.geo[piece[1]]) {
      const m = new THREE.Mesh(geometry, this.mats[piece[0]]);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.shared = true;
      g.add(m);
    }
    const [x, z] = squareToXZ(sq);
    g.position.set(x, this.lifted === sq ? TOP + LIFT : TOP, z);
    // Knights look towards the enemy, turned enough to show their profile.
    // Other pieces get a varied turn so no two show the same grain.
    if (piece[1] === 'n') g.rotation.y = piece[0] === 'w' ? -0.4 : Math.PI - 0.4;
    else if (piece[1] === 'b') g.rotation.y = piece[0] === 'w' ? -0.7 : Math.PI - 0.7;
    else if (piece[1] !== 'k') g.rotation.y = ((sq.charCodeAt(0) * 7 + +sq[1] * 13) % 12) * 0.55;
    g.userData = { piece, sq };
    this.scene.add(g);
    return g;
  }

  clearPieces() {
    for (const o of this.pieces.values()) this.scene.remove(o);
    this.pieces.clear();
    this.dirty = true;
  }
  add(sq, piece) {
    this.remove(sq);
    this.pieces.set(sq, this.build(piece, sq));
    this.dirty = true;
  }
  remove(sq, ms = 0) {
    const o = this.pieces.get(sq);
    if (!o) return;
    this.pieces.delete(sq);
    if (!ms || reduced.matches) this.scene.remove(o);
    else this.animate(ms, (t) => { o.scale.setScalar(1 - t); o.position.y = TOP - t * 0.1; }, () => this.scene.remove(o));
    this.dirty = true;
  }
  move(from, to, ms) {
    const o = this.pieces.get(from);
    if (!o) return;
    this.pieces.delete(from);
    this.pieces.set(to, o);
    o.userData.sq = to;
    this.slide(o, ms);
  }
  /** Raises the selected piece off the board and lowers the previous one. */
  setLift(sq) {
    sq ||= null;
    if (sq === this.lifted) return;
    const old = this.lifted;
    this.lifted = sq;
    for (const s of [old, sq]) {
      const o = this.pieces.get(s);
      if (o && !o.userData.dragged && !this.anims.has(o.userData.anim)) this.slide(o, 150);
    }
  }
  slide(o, ms) {
    const [x, z] = squareToXZ(o.userData.sq), a = o.position.clone();
    const floor = this.lifted === o.userData.sq ? TOP + LIFT : TOP;
    const dragged = o.userData.dragged;
    o.userData.dragged = false;
    if (o.userData.anim) this.anims.delete(o.userData.anim);
    const dist = Math.hypot(x - a.x, z - a.z);
    const hop = dragged || dist < 0.5 ? 0 : o.userData.piece[1] === 'n' ? 1.1 : 0.12;
    if (!ms || reduced.matches || (dist < 0.01 && Math.abs(a.y - floor) < 0.01)) { o.position.set(x, floor, z); this.dirty = true; return; }
    o.userData.anim = this.animate(ms * (dist < 0.5 ? 0.5 : 0.8 + Math.min(dist, 7) * 0.09), (t) => {
      const e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
      o.position.set(a.x + (x - a.x) * e, a.y * (1 - e) + floor * e + Math.sin(Math.PI * e) * hop, a.z + (z - a.z) * e);
    });
  }
  /** Stands a pawn on its promotion square while the player chooses. */
  hold(from, to) {
    const o = this.pieces.get(from);
    if (!o) return;
    this.anims.delete(o.userData.anim);
    const [x, z] = squareToXZ(to);
    o.position.set(x, TOP, z);
    o.userData.dragged = true;
    this.dirty = true;
  }
  /** Returns a piece that was dragged but not moved. */
  settle(sq) { const o = this.pieces.get(sq); if (o) this.slide(o, this.settings.speed); }
  drag(sq, cx, cy) {
    const o = this.pieces.get(sq);
    if (!o) return;
    this.anims.delete(o.userData.anim);
    o.userData.dragged = true;
    this.setRay(cx, cy);
    const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + 0.45)), new THREE.Vector3());
    if (p) o.position.set(clamp(p.x, -5, 5), TOP + 0.35, clamp(p.z, -5, 5));
    this.dirty = true;
  }

  animate(ms, step, done) {
    const a = { start: performance.now(), ms, step, done };
    this.anims.add(a);
    return a;
  }

  setRay(cx, cy) {
    const r = this.el.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2), this.camera);
  }
  /** What is under the pointer: the piece it touches and the square behind it. */
  pick(cx, cy) {
    this.setRay(cx, cy);
    const hit = this.ray.intersectObjects([...this.pieces.values()], true)[0];
    const p = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    return { piece: hit ? hit.object.parent.userData.sq : null, square: p && xzToSquare(p.x, p.z) };
  }
  setOrbit(on) { this.controls.enabled = on; }

  setOverlay(o) {
    this.overlay = o;
    disposeTree(this.overlayGroup);
    this.overlayGroup.clear();
    const flat = (geometry, sq, color, opacity, y = 0.004, onTop = false) => {
      const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: !onTop, toneMapped: false }));
      geometry.rotateX(-Math.PI / 2);
      if (sq) { const [x, z] = squareToXZ(sq); m.position.set(x, TOP + y, z); } else m.position.y = TOP + y;
      m.renderOrder = onTop ? 10 : 1;
      this.overlayGroup.add(m);
    };
    const fill = (sq, color, op, y) => flat(new THREE.PlaneGeometry(0.992, 0.992), sq, color, op, y);
    const accent = this.settings.accent;
    for (const sq of o.last || []) fill(sq, HIGHLIGHT, 0.36);
    for (const sq of o.premove || []) fill(sq, '#d9482f', 0.6, 0.005);
    if (o.selected) fill(o.selected, HIGHLIGHT, 0.58, 0.006);
    if (o.hover) flat(new THREE.RingGeometry(0.6, 0.7, 4, 1, Math.PI / 4), o.hover, '#fff3cf', 0.95, 0.012);
    if (o.check) fill(o.check, '#d23b22', 0.62, 0.007);
    for (const m of o.marks || []) {
      if (m.ring) flat(new THREE.RingGeometry(0.33, 0.42, 40), m.sq, m.color, 0.95, 0.01);
      else fill(m.sq, m.color, 0.5, 0.008);
      if (m.badge) {
        const s = badgeSprite(m.badge, m.color, m.ink), [x, z] = squareToXZ(m.sq), k = this.side === 'w' ? 1 : -1;
        s.position.set(x + 0.36 * k, TOP + 0.75, z - 0.2 * k);
        this.overlayGroup.add(s);
      }
    }
    for (const t of o.targets || []) {
      if (t.capture) {
        flat(new THREE.RingGeometry(0.37, 0.495, 48), t.sq, '#120a04', 0.7, 0.011);
        flat(new THREE.RingGeometry(0.4, 0.47, 48), t.sq, accent, 1, 0.013);
      }
      else {
        flat(new THREE.CircleGeometry(0.17, 32), t.sq, '#120a04', 0.6, 0.011);
        flat(new THREE.CircleGeometry(0.125, 32), t.sq, accent, 1, 0.013);
      }
    }
    if (o.cursor) {
      flat(new THREE.RingGeometry(0.55, 0.7, 4, 1, Math.PI / 4), o.cursor, '#120a04', 0.85, 0.014);
      flat(new THREE.RingGeometry(0.6, 0.67, 4, 1, Math.PI / 4), o.cursor, '#ffffff', 1, 0.016);
    }
    for (const a of o.arrows || []) {
      const [x0, z0] = squareToXZ(a.from), [x1, z1] = squareToXZ(a.to);
      const g = new THREE.ShapeGeometry(new THREE.Shape(arrowOutline(x1 - x0, z1 - z0, a.w).map(([x, z]) => new THREE.Vector2(x, -z))));
      g.translate(x0, -z0, 0);
      flat(g, null, a.color || accent, 0.82, 0.03, true);
    }
    this.dirty = true;
  }

  // ── Camera ────────────────────────────────────────────────────────────────
  home() {
    const aspect = this.camera.aspect;
    const polar = aspect < 1.25 ? 0.48 : 0.68;
    // Pull back until the board and the far pieces fit, then shift the picture
    // so they sit in the middle despite the perspective.
    let dist = 10, shift = 0;
    for (; dist < 60; dist += 0.25) {
      const cam = new THREE.PerspectiveCamera(FOV, aspect);
      cam.position.setFromSphericalCoords(dist, polar, 0);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      const v = [[4.65, -0.4, 4.65], [4.65, 0, 4.65], [4.6, 0, -4.6], [0.5, 1.6, -3.5], [3.8, 0.95, -3.5]].map((p) => new THREE.Vector3(...p).project(cam));
      const lo = Math.min(...v.map((p) => p.y)), hi = Math.max(...v.map((p) => p.y));
      shift = (lo + hi) / 2;
      if (hi - lo < 1.94 && Math.max(...v.map((p) => p.x)) < 0.985) break;
    }
    return { dist, polar, shift, theta: this.side === 'w' ? 0 : Math.PI };
  }
  setCamera({ dist, polar, theta }) {
    this.camera.position.setFromSphericalCoords(dist, polar, theta);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 7;
    this.controls.maxDistance = Math.max(30, dist * 1.4);
    this.controls.update();
    this.dirty = true;
  }
  resetCamera(ms = 700, from) {
    const to = this.home();
    const sph = new THREE.Spherical().setFromVector3(this.camera.position);
    const a = from || { dist: sph.radius, polar: sph.phi, theta: sph.theta };
    // Take the short way round.
    while (to.theta - a.theta > Math.PI + 0.01) to.theta -= 2 * Math.PI;
    while (a.theta - to.theta > Math.PI + 0.01) to.theta += 2 * Math.PI;
    if (this.cameraMove) this.anims.delete(this.cameraMove);
    this.userMoved = false;
    const { clientWidth: w, clientHeight: ht } = this.host;
    this.camera.setViewOffset(w, ht, 0, (-to.shift * ht) / 2, w, ht);
    if (!ms || reduced.matches) {
      this.cameraMove = true;
      this.setCamera(to);
      this.cameraMove = null;
      return;
    }
    this.cameraMove = this.animate(ms, (t) => {
      const e = 1 - (1 - t) ** 3;
      this.setCamera({ dist: a.dist + (to.dist - a.dist) * e, polar: a.polar + (to.polar - a.polar) * e, theta: a.theta + (to.theta - a.theta) * e });
    }, () => { this.cameraMove = null; });
  }
  intro() {
    if (reduced.matches) return this.resetCamera(0);
    const h = this.home();
    this.resetCamera(1900, { dist: h.dist * 0.62, polar: 1.3, theta: h.theta + 0.75 });
  }
  setOrientation(side) {
    if (side === this.side) return;
    this.side = side;
    this.applyLook();
    this.resetCamera(800);
  }

  resize() {
    const { clientWidth: w, clientHeight: ht } = this.host;
    if (!w || !ht) return;
    this.renderer.setSize(w, ht);
    this.camera.aspect = w / ht;
    this.camera.updateProjectionMatrix();
    if (!this.userMoved && !this.cameraMove) this.resetCamera(0);
    this.renderer.render(this.scene, this.camera);
  }

  loop() {
    this.frame = requestAnimationFrame(this.loop);
    const now = performance.now();
    for (const a of [...this.anims]) {
      const t = Math.min(1, (now - a.start) / a.ms);
      a.step(t);
      if (t >= 1) { this.anims.delete(a); a.done?.(); }
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.resizer.disconnect();
    this.controls.dispose();
    disposeTree(this.boardGroup);
    disposeTree(this.overlayGroup);
    this.mats.w.dispose();
    this.mats.b.dispose();
    this.scene.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.el.remove();
  }
}

// ── Pictures of the set for the 2D board and pickers ─────────────────────────
let studio;
function getStudio() {
  if (studio) return studio;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(1);
  return (studio = { renderer, env: studioEnvironment(renderer) });
}

/** Renders one piece to a PNG data URL. */
export function pieceImage({ finish, color, shape, type, size = 192 }) {
  const { renderer, env } = getStudio();
  renderer.setSize(size, size);
  const scene = new THREE.Scene();
  scene.environment = env;
  addLights(scene, false);
  const mat = makeMaterial(finish, color, { low: true, env });
  const g = new THREE.Group();
  for (const geometry of pieceGeometry(shape)[type]) g.add(new THREE.Mesh(geometry, mat));
  g.rotation.y = type === 'n' ? 0 : type === 'b' ? -0.35 : type === 'k' ? 0 : 0.3;
  scene.add(g);
  for (const [x, power] of [[-5, 3.2], [5, 2.6]]) {
    const edge = new THREE.DirectionalLight('#ffe9c8', power);
    edge.position.set(x, 3, -4);
    scene.add(edge);
  }
  // Frame each piece on its own height; smaller ones are enlarged a little so
  // they still read at 2D sizes.
  const height = new THREE.Box3().setFromObject(g).max.y;
  const half = height * 0.3 + 0.41;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 20);
  cam.position.set(0, height / 2 + 1.5, 6);
  cam.lookAt(0, height / 2, 0);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/png');
  mat.dispose();
  return url;
}

/** Renders the 64 squares from directly above. */
export function boardImage(settings, size = 1024) {
  const { renderer, env } = getStudio();
  renderer.setSize(size, size);
  const scene = new THREE.Scene();
  scene.environment = env;
  addLights(scene, false);
  const squares = makeSquares(settings, true, env);
  scene.add(squares);
  const cam = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 20);
  cam.position.set(0, 10, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/jpeg', 0.9);
  disposeTree(squares);
  return url;
}
