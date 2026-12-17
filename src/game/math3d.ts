import type { CameraState, RenderPoly, Vec2, Vec3 } from './types';

export interface CameraBasis {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  fov: number;
  halfW: number;
  halfH: number;
}

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const colorCache = new Map<string, Rgb>();

export function parseHex(hex: string): Rgb {
  const cached = colorCache.get(hex);
  if (cached) return cached;
  let c = hex.replace('#', '');
  if (c.length === 3) {
    c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  }
  const num = parseInt(c, 16);
  const rgb: Rgb = {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
  colorCache.set(hex, rgb);
  return rgb;
}

// Overhead warm-white arena key light + subtle cool-blue broadcast rim/ambient
const LIGHT_KEY: Vec3 = normalizeVec({ x: -0.35, y: 0.88, z: 0.34 });
const LIGHT_RIM: Vec3 = normalizeVec({ x: 0.45, y: 0.35, z: -0.82 });

export function shadeColor(
  baseHex: string,
  nx: number,
  ny: number,
  nz: number,
  flashAmt = 0,
  flashHex = '#ffffff'
): string {
  const base = parseHex(baseHex);
  const key = Math.max(0, nx * LIGHT_KEY.x + ny * LIGHT_KEY.y + nz * LIGHT_KEY.z);
  const rim = Math.max(0, nx * LIGHT_RIM.x + ny * LIGHT_RIM.y + nz * LIGHT_RIM.z);

  // Crisp punchy PS1 arcade shading (high contrast, never muddy black)
  const diff = 0.5 + key * 0.56;
  let r = base.r * diff + rim * 28;
  let g = base.g * diff + rim * 46;
  let b = base.b * (diff + 0.03) + rim * 76;

  if (flashAmt > 0.01) {
    const fl = parseHex(flashHex);
    r += (fl.r - r) * flashAmt;
    g += (fl.g - g) * flashAmt;
    b += (fl.b - b) * flashAmt;
  }

  return `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function v3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function addVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function crossVec(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function normalizeVec(a: Vec3): Vec3 {
  const len = Math.hypot(a.x, a.y, a.z);
  if (len < 1e-6) return { x: 0, y: 1, z: 0 };
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

export function buildCameraBasis(cam: CameraState, width: number, height: number): CameraBasis {
  const pos: Vec3 = { x: cam.x, y: cam.y, z: cam.z };
  const forward = normalizeVec({
    x: cam.lookX - cam.x,
    y: cam.lookY - cam.y,
    z: cam.lookZ - cam.z,
  });

  // Apply subtle camera roll (e.g., on finisher activation)
  const worldUp: Vec3 =
    Math.abs(cam.roll) > 0.0005
      ? { x: Math.sin(cam.roll), y: Math.cos(cam.roll), z: 0 }
      : { x: 0, y: 1, z: 0 };

  const right = normalizeVec(crossVec(forward, worldUp));
  const up = normalizeVec(crossVec(right, forward));

  // Responsive PS1 hard-cam FOV: full ring + front apron on desktop, huge readable fighters on portrait mobile
  const aspect = width / Math.max(1, height);
  const fov = aspect < 1.0 ? width * 1.48 : Math.min(width * 0.78, height * 1.16);

  return {
    pos,
    right,
    up,
    forward,
    fov,
    halfW: width * 0.5 + cam.shakeX,
    halfH: height * (aspect < 1.0 ? 0.5 : 0.51) + cam.shakeY,
  };
}

export interface ProjectedPoint extends Vec2 {
  z: number;
  scale: number;
  visible: boolean;
}

export function projectPoint(cam: CameraBasis, p: Vec3): ProjectedPoint {
  const dx = p.x - cam.pos.x;
  const dy = p.y - cam.pos.y;
  const dz = p.z - cam.pos.z;
  const cz = dx * cam.forward.x + dy * cam.forward.y + dz * cam.forward.z;
  if (cz <= 0.15) {
    return { x: 0, y: 0, z: cz, scale: 0, visible: false };
  }
  const cx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const cy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  const scale = cam.fov / cz;
  return {
    x: cam.halfW + cx * scale,
    y: cam.halfH - cy * scale,
    z: cz,
    scale,
    visible: true,
  };
}

export interface FrustumOptions {
  color: string;
  topColor?: string;
  bottomColor?: string;
  frontColor?: string;
  stroke?: string;
  lineWidth?: number;
  flashAmt?: number;
  flashHex?: string;
  depthBias?: number;
}

const FACE_INDICES: [number, number, number, number, number][] = [
  // [i0, i1, i2, i3, slotTag: 0=side, 1=front(+v), 2=top, 3=bottom]
  [3, 2, 6, 7, 1], // front (+v)
  [1, 0, 4, 5, 0], // back (-v)
  [2, 1, 5, 6, 0], // right (+u)
  [0, 3, 7, 4, 0], // left (-u)
  [7, 6, 5, 4, 2], // top (+axis)
  [0, 1, 2, 3, 3], // bottom (-axis)
];

/**
 * Adds a right-handed 6-faced tapered 3D box (frustum) from point `a` to point `b`
 * into the depth-sorted polygon list. `refDir` approximates the `+v` (forward/depth) axis.
 */
export function addFrustum(
  polys: RenderPoly[],
  cam: CameraBasis,
  a: Vec3,
  b: Vec3,
  ruA: number,
  rvA: number,
  ruB: number,
  rvB: number,
  refDir: Vec3,
  opts: FrustumOptions
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const ax = dx / len;
  const ay = dy / len;
  const az = dz / len;

  // u = normalize(axis x refDir)
  let ux = ay * refDir.z - az * refDir.y;
  let uy = az * refDir.x - ax * refDir.z;
  let uz = ax * refDir.y - ay * refDir.x;
  let uLen = Math.hypot(ux, uy, uz);
  if (uLen < 1e-3) {
    // Fallback axis if parallel to refDir
    const fx = Math.abs(ay) < 0.9 ? 0 : 1;
    const fy = Math.abs(ay) < 0.9 ? 1 : 0;
    const fz = 0;
    ux = ay * fz - az * fy;
    uy = az * fx - ax * fz;
    uz = ax * fy - ay * fx;
    uLen = Math.hypot(ux, uy, uz);
  }
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;

  // v = u x axis (so (u, axis, v) is right-handed with det = -1? Wait: u x axis = +v verified above!)
  const vx = uy * az - uz * ay;
  const vy = uz * ax - ux * az;
  const vz = ux * ay - uy * ax;

  const verts: Vec3[] = [
    { x: a.x - ux * ruA - vx * rvA, y: a.y - uy * ruA - vy * rvA, z: a.z - uz * ruA - vz * rvA },
    { x: a.x + ux * ruA - vx * rvA, y: a.y + uy * ruA - vy * rvA, z: a.z + uz * ruA - vz * rvA },
    { x: a.x + ux * ruA + vx * rvA, y: a.y + uy * ruA + vy * rvA, z: a.z + uz * ruA + vz * rvA },
    { x: a.x - ux * ruA + vx * rvA, y: a.y - uy * ruA + vy * rvA, z: a.z - uz * ruA + vz * rvA },
    { x: b.x - ux * ruB - vx * rvB, y: b.y - uy * ruB - vy * rvB, z: b.z - uz * ruB - vz * rvB },
    { x: b.x + ux * ruB - vx * rvB, y: b.y + uy * ruB - vy * rvB, z: b.z + uz * ruB - vz * rvB },
    { x: b.x + ux * ruB + vx * rvB, y: b.y + uy * ruB + vy * rvB, z: b.z + uz * ruB + vz * rvB },
    { x: b.x - ux * ruB + vx * rvB, y: b.y - uy * ruB + vy * rvB, z: b.z - uz * ruB + vz * rvB },
  ];

  const proj = verts.map((p) => projectPoint(cam, p));
  const bias = opts.depthBias ?? 0;
  const flashAmt = opts.flashAmt ?? 0;
  const flashHex = opts.flashHex ?? '#ffffff';

  for (let f = 0; f < 6; f++) {
    const [i0, i1, i2, i3, tag] = FACE_INDICES[f];
    const p0 = proj[i0];
    const p1 = proj[i1];
    const p2 = proj[i2];
    const p3 = proj[i3];
    if (!p0.visible || !p1.visible || !p2.visible || !p3.visible) continue;

    const w0 = verts[i0];
    const w1 = verts[i1];
    const w2 = verts[i2];
    const w3 = verts[i3];

    const e1x = w1.x - w0.x;
    const e1y = w1.y - w0.y;
    const e1z = w1.z - w0.z;
    const e2x = w2.x - w0.x;
    const e2y = w2.y - w0.y;
    const e2z = w2.z - w0.z;

    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen < 1e-6) continue;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;

    // Backface cull against camera position
    const cx = (w0.x + w1.x + w2.x + w3.x) * 0.25;
    const cy = (w0.y + w1.y + w2.y + w3.y) * 0.25;
    const cz = (w0.z + w1.z + w2.z + w3.z) * 0.25;
    const toCamX = cam.pos.x - cx;
    const toCamY = cam.pos.y - cy;
    const toCamZ = cam.pos.z - cz;
    if (nx * toCamX + ny * toCamY + nz * toCamZ <= 0) continue;

    let col = opts.color;
    if (tag === 1 && opts.frontColor) col = opts.frontColor;
    else if (tag === 2 && opts.topColor) col = opts.topColor;
    else if (tag === 3 && opts.bottomColor) col = opts.bottomColor;

    const depth = (p0.z + p1.z + p2.z + p3.z) * 0.25 + bias;
    polys.push({
      pts: [
        { x: p0.x, y: p0.y },
        { x: p1.x, y: p1.y },
        { x: p2.x, y: p2.y },
        { x: p3.x, y: p3.y },
      ],
      depth,
      fill: shadeColor(col, nx, ny, nz, flashAmt, flashHex),
      stroke: opts.stroke,
      lineWidth: opts.lineWidth,
    });
  }
}

/** Transforms a local-space pose vector (fwd, up, right) to world space around (ox, oy, oz) & yaw */
export function localToWorld(
  ox: number,
  oy: number,
  oz: number,
  yaw: number,
  fwd: number,
  up: number,
  right: number,
  scaleH = 1,
  scaleW = 1
): Vec3 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const f = fwd * scaleW;
  const r = right * scaleW;
  const u = up * scaleH;
  return {
    x: ox + f * c - r * s,
    y: oy + u,
    z: oz + f * s + r * c,
  };
}
