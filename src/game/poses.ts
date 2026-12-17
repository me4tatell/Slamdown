import { clamp, easeInOutQuad, easeOutBack, easeOutCubic, lerp, lerpVec } from './math3d';
import type { RefereeState, Vec3, WrestlerState } from './types';

export interface SkeletonLocal {
  pelvis: Vec3;
  waist: Vec3;
  chest: Vec3;
  neck: Vec3;
  head: Vec3;
  lShoulder: Vec3;
  rShoulder: Vec3;
  lElbow: Vec3;
  rElbow: Vec3;
  lHand: Vec3;
  rHand: Vec3;
  lHip: Vec3;
  rHip: Vec3;
  lKnee: Vec3;
  rKnee: Vec3;
  lFoot: Vec3;
  rFoot: Vec3;
  /** Whole-body offset in local space (fwd, up, right) */
  rootOffset: Vec3;
  /** Pitch in radians around pelvis: + leans backward (supine), - leans forward (prone) */
  pitch: number;
  /** Roll in radians around pelvis */
  roll: number;
  /** Extra yaw twist around vertical axis */
  yawTwist: number;
  /** Facing forward hint for chest/head in local space before pitch/roll */
  headFwd: Vec3;
  chestFwd: Vec3;
  /** Optional chair attach transform in local space */
  chairPos?: Vec3;
  chairTip?: Vec3;
}

export interface SkeletonWorld {
  pelvis: Vec3;
  waist: Vec3;
  chest: Vec3;
  neck: Vec3;
  head: Vec3;
  lShoulder: Vec3;
  rShoulder: Vec3;
  lElbow: Vec3;
  rElbow: Vec3;
  lHand: Vec3;
  rHand: Vec3;
  lHip: Vec3;
  rHip: Vec3;
  lKnee: Vec3;
  rKnee: Vec3;
  lFoot: Vec3;
  rFoot: Vec3;
  chestFwd: Vec3;
  headFwd: Vec3;
  chairPos?: Vec3;
  chairTip?: Vec3;
}

function lv(fwd: number, up: number, right: number): Vec3 {
  return { x: fwd, y: up, z: right };
}

function basePose(): SkeletonLocal {
  return {
    pelvis: lv(0, 0.96, 0),
    waist: lv(0.02, 1.18, 0),
    chest: lv(0.04, 1.5, 0),
    neck: lv(0.05, 1.63, 0),
    head: lv(0.06, 1.88, 0),
    lShoulder: lv(0.02, 1.48, -0.3),
    rShoulder: lv(0.02, 1.48, 0.3),
    lElbow: lv(0.24, 1.24, -0.38),
    rElbow: lv(0.18, 1.22, 0.38),
    lHand: lv(0.5, 1.42, -0.22),
    rHand: lv(0.38, 1.38, 0.24),
    lHip: lv(0.0, 0.92, -0.15),
    rHip: lv(0.0, 0.92, 0.15),
    lKnee: lv(0.14, 0.5, -0.22),
    rKnee: lv(-0.08, 0.5, 0.2),
    lFoot: lv(0.24, 0.04, -0.25),
    rFoot: lv(-0.22, 0.04, 0.24),
    rootOffset: lv(0, 0, 0),
    pitch: 0,
    roll: 0,
    yawTwist: 0,
    headFwd: lv(1, 0, 0),
    chestFwd: lv(1, 0, 0),
  };
}

function twistTorso(p: SkeletonLocal, angle: number): void {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const pivot = p.waist;
  const rot = (v: Vec3) => {
    const df = v.x - pivot.x;
    const dr = v.z - pivot.z;
    v.x = pivot.x + df * c - dr * s;
    v.z = pivot.z + df * s + dr * c;
  };
  rot(p.chest);
  rot(p.lShoulder);
  rot(p.rShoulder);
  rot(p.lElbow);
  rot(p.rElbow);
  rot(p.lHand);
  rot(p.rHand);
  p.chestFwd = lv(c, 0, s);
}

function applyPoseTransforms(
  loc: SkeletonLocal,
  wx: number,
  wy: number,
  wz: number,
  yaw: number,
  scaleH: number,
  scaleW: number
): SkeletonWorld {
  const totalYaw = yaw + loc.yawTwist;
  const cy = Math.cos(totalYaw);
  const sy = Math.sin(totalYaw);
  const cp = Math.cos(loc.pitch);
  const sp = Math.sin(loc.pitch);
  const cr = Math.cos(loc.roll);
  const sr = Math.sin(loc.roll);
  const pivot = loc.pelvis;

  // Offset root rotated only by base facing yaw so paired moves align cleanly
  const rcy = Math.cos(yaw);
  const rsy = Math.sin(yaw);
  const ox = wx + (loc.rootOffset.x * rcy - loc.rootOffset.z * rsy);
  const oy = wy + loc.rootOffset.y * scaleH;
  const oz = wz + (loc.rootOffset.x * rsy + loc.rootOffset.z * rcy);

  const xform = (v: Vec3): Vec3 => {
    let f = (v.x - pivot.x) * scaleW;
    let u = (v.y - pivot.y) * scaleH;
    let r = (v.z - pivot.z) * scaleW;

    // Roll around fwd
    const u1 = u * cr - r * sr;
    const r1 = u * sr + r * cr;
    // Pitch around right (+ backward)
    const f2 = f * cp - u1 * sp;
    const u2 = f * sp + u1 * cp;
    const r2 = r1;

    const fx = f2 + pivot.x * scaleW;
    const uy = u2 + pivot.y * scaleH;
    const rz = r2 + pivot.z * scaleW;

    return {
      x: ox + fx * cy - rz * sy,
      y: oy + uy,
      z: oz + fx * sy + rz * cy,
    };
  };

  const xformDir = (d: Vec3): Vec3 => {
    let f = d.x;
    let u = d.y;
    let r = d.z;
    const u1 = u * cr - r * sr;
    const r1 = u * sr + r * cr;
    const f2 = f * cp - u1 * sp;
    const u2 = f * sp + u1 * cp;
    const r2 = r1;
    return {
      x: f2 * cy - r2 * sy,
      y: u2,
      z: f2 * sy + r2 * cy,
    };
  };

  return {
    pelvis: xform(loc.pelvis),
    waist: xform(loc.waist),
    chest: xform(loc.chest),
    neck: xform(loc.neck),
    head: xform(loc.head),
    lShoulder: xform(loc.lShoulder),
    rShoulder: xform(loc.rShoulder),
    lElbow: xform(loc.lElbow),
    rElbow: xform(loc.rElbow),
    lHand: xform(loc.lHand),
    rHand: xform(loc.rHand),
    lHip: xform(loc.lHip),
    rHip: xform(loc.rHip),
    lKnee: xform(loc.lKnee),
    rKnee: xform(loc.rKnee),
    lFoot: xform(loc.lFoot),
    rFoot: xform(loc.rFoot),
    chestFwd: xformDir(loc.chestFwd),
    headFwd: xformDir(loc.headFwd),
    chairPos: loc.chairPos ? xform(loc.chairPos) : undefined,
    chairTip: loc.chairTip ? xform(loc.chairTip) : undefined,
  };
}

export function solveWrestlerPose(w: WrestlerState, matBounce: number): SkeletonWorld {
  const p = basePose();
  const t = w.actionDuration > 0 ? clamp(w.actionTimer / w.actionDuration, 0, 1) : 0;
  const ph = w.animPhase;

  switch (w.action) {
    case 'idle': {
      const bob = Math.sin(ph * 6.2) * 0.04;
      const sway = Math.cos(ph * 3.1) * 0.03;
      const grog = w.groggy > 0 ? Math.sin(ph * 10) * 0.14 : 0;
      p.pelvis.y += bob;
      p.waist.y += bob;
      p.chest.y += bob * 1.15;
      p.chest.x += grog * 0.5;
      p.neck.y += bob * 1.15;
      p.head.y += bob * 1.2 - (w.groggy > 0 ? 0.08 : 0);
      p.lShoulder.y += bob;
      p.rShoulder.y += bob;
      p.lHand.y += bob * 1.5;
      p.rHand.y += bob * 1.5;
      p.lHand.x += sway;
      p.rHand.x -= sway;
      p.roll = grog;
      if (w.groggy > 0) {
        p.pitch = -0.18;
        p.lHand = lv(0.32, 1.05, -0.35);
        p.rHand = lv(0.32, 1.05, 0.35);
      }
      break;
    }

    case 'walk': {
      const s = Math.sin(ph * 11);
      const c = Math.cos(ph * 11);
      const bob = Math.abs(c) * 0.05;
      p.pelvis.y += bob;
      p.waist.y += bob;
      p.chest.y += bob;
      p.chest.x += 0.08;
      p.head.y += bob;
      p.head.x += 0.1;
      p.lShoulder.y += bob;
      p.rShoulder.y += bob;
      p.lFoot = lv(s * 0.34, Math.max(0.03, -c * 0.16), -0.2);
      p.rFoot = lv(-s * 0.34, Math.max(0.03, c * 0.16), 0.2);
      p.lKnee = lv(s * 0.24 + 0.1, 0.52 + Math.max(0, -c * 0.09), -0.2);
      p.rKnee = lv(-s * 0.24 + 0.1, 0.52 + Math.max(0, c * 0.09), 0.2);
      p.lHand = lv(0.45 - s * 0.18, 1.38 + bob, -0.28);
      p.rHand = lv(0.45 + s * 0.18, 1.38 + bob, 0.28);
      p.lElbow = lv(0.18 - s * 0.14, 1.22 + bob, -0.38);
      p.rElbow = lv(0.18 + s * 0.14, 1.22 + bob, 0.38);
      twistTorso(p, s * 0.14);
      break;
    }

    case 'run':
    case 'whipped': {
      const isWhip = w.action === 'whipped';
      const s = Math.sin(ph * 17.5);
      const c = Math.cos(ph * 17.5);
      const bob = Math.abs(c) * 0.1;
      p.pitch = isWhip ? -0.34 : -0.26;
      p.rootOffset.y = bob;
      p.lFoot = lv(s * 0.58, Math.max(0.04, -c * 0.32), -0.18);
      p.rFoot = lv(-s * 0.58, Math.max(0.04, c * 0.32), 0.18);
      p.lKnee = lv(s * 0.42 + 0.18, 0.54 + Math.max(0, -c * 0.2), -0.18);
      p.rKnee = lv(-s * 0.42 + 0.18, 0.54 + Math.max(0, c * 0.2), 0.18);
      if (isWhip) {
        // Flailing arms while whipped into the ropes
        p.lHand = lv(0.42, 1.55 + s * 0.18, -0.58);
        p.rHand = lv(0.42, 1.55 - s * 0.18, 0.58);
        p.lElbow = lv(0.2, 1.4, -0.46);
        p.rElbow = lv(0.2, 1.4, 0.46);
      } else {
        p.lElbow = lv(-s * 0.38, 1.24, -0.38);
        p.rElbow = lv(s * 0.38, 1.24, 0.38);
        p.lHand = lv(-s * 0.25 + 0.36, 1.44 + Math.max(0, -s * 0.15), -0.32);
        p.rHand = lv(s * 0.25 + 0.36, 1.44 + Math.max(0, s * 0.15), 0.32);
      }
      twistTorso(p, s * 0.22);
      break;
    }

    case 'ropeBounce': {
      const arch = Math.sin(t * Math.PI);
      p.pitch = arch * 0.52;
      p.rootOffset.x = -arch * 0.36;
      p.rootOffset.y = arch * 0.08;
      p.lElbow = lv(-0.18, 1.42, -0.52);
      p.rElbow = lv(-0.18, 1.42, 0.52);
      p.lHand = lv(-0.34, 1.46, -0.78);
      p.rHand = lv(-0.34, 1.46, 0.78);
      p.lFoot = lv(0.32, 0.04, -0.2);
      p.rFoot = lv(0.22, 0.04, 0.2);
      break;
    }

    case 'guard': {
      p.pelvis.y = 0.86;
      p.waist.y = 1.08;
      p.chest.y = 1.38;
      p.neck.y = 1.5;
      p.head.y = 1.72;
      p.lShoulder.y = 1.38;
      p.rShoulder.y = 1.38;
      p.lElbow = lv(0.36, 1.28, -0.22);
      p.rElbow = lv(0.36, 1.28, 0.22);
      p.lHand = lv(0.46, 1.62, -0.1);
      p.rHand = lv(0.46, 1.62, 0.1);
      p.pitch = -0.12;
      p.lFoot = lv(0.28, 0.04, -0.26);
      p.rFoot = lv(-0.28, 0.04, 0.26);
      break;
    }

    case 'strike': {
      // 0: snappy left jab, 1: heavy right haymaker, 2: booming big boot / uppercut
      const wind = t < 0.26 ? t / 0.26 : 1;
      const snap = t < 0.26 ? 0 : t < 0.56 ? easeOutCubic((t - 0.26) / 0.3) : 1 - (t - 0.56) / 0.44;
      if (w.comboStep === 0) {
        p.lElbow = lerpVec(lv(-0.08 * wind, 1.32, -0.4), lv(0.55, 1.44, -0.2), snap);
        p.lHand = lerpVec(lv(0.18 - 0.2 * wind, 1.42, -0.3), lv(1.08, 1.48, -0.04), snap);
        p.rHand = lv(0.25, 1.36, 0.34);
        p.rootOffset.x = snap * 0.22;
        twistTorso(p, -0.28 * wind + 0.72 * snap);
      } else if (w.comboStep === 1) {
        p.rElbow = lerpVec(lv(-0.22 * wind, 1.32, 0.52), lv(0.56, 1.46, 0.16), snap);
        p.rHand = lerpVec(lv(-0.18 * wind, 1.38, 0.62), lv(1.16, 1.5, -0.06), snap);
        p.lHand = lv(0.16, 1.32, -0.38);
        p.rootOffset.x = snap * 0.28;
        p.pitch = -0.1 * snap;
        twistTorso(p, 0.38 * wind - 0.92 * snap);
      } else {
        // Massive finishing big-boot / roundhouse lariat uppercut!
        p.pitch = 0.28 * snap;
        p.rootOffset.x = snap * 0.34;
        p.rootOffset.y = Math.sin(clamp(snap, 0, 1) * Math.PI) * 0.12;
        p.rKnee = lerpVec(lv(0.1, 0.56, 0.22), lv(0.68, 1.24, 0.1), snap);
        p.rFoot = lerpVec(lv(-0.15, 0.08, 0.24), lv(1.26, 1.52, 0.0), snap);
        p.lFoot = lv(-0.1, 0.04, -0.16);
        p.lHand = lv(-0.22 * snap, 1.46, -0.52);
        p.rHand = lv(0.32, 1.22, 0.48);
        twistTorso(p, -0.38 * snap);
      }
      break;
    }

    case 'runStrike': {
      // Iconic PS1 Flying Clothesline (or Missile Dropkick for high-flyer!)
      const isDropkick = w.def.id === 'relampago';
      const air = Math.sin(clamp(t * 1.15, 0, 1) * Math.PI);
      if (isDropkick) {
        p.rootOffset.y = air * 0.72;
        p.pitch = lerp(0, 1.42, easeOutCubic(Math.min(1, t * 2.1)));
        p.roll = 0.45 * air;
        p.lKnee = lv(0.55, 0.72, -0.14);
        p.rKnee = lv(0.55, 0.72, 0.14);
        p.lFoot = lv(0.95, 0.28, -0.14);
        p.rFoot = lv(0.95, 0.28, 0.14);
        p.lHand = lv(-0.3, 1.65, -0.45);
        p.rHand = lv(-0.3, 1.65, 0.45);
      } else {
        // Thunderous Jumping Lariat Clothesline!
        const lunge = t < 0.62 ? easeOutCubic(t / 0.62) : 1 - (t - 0.62) / 0.38;
        p.rootOffset.y = Math.sin(clamp(t * 1.25, 0, 1) * Math.PI) * 0.36;
        p.pitch = -0.32 * lunge;
        p.rElbow = lv(0.28 + 0.4 * lunge, 1.48, 0.56 - 0.18 * lunge);
        p.rHand = lv(0.62 + 0.52 * lunge, 1.5, 0.64 - 0.58 * lunge);
        p.lHand = lv(-0.38, 1.38, -0.56);
        p.lFoot = lv(-0.42 * lunge, 0.16, -0.24);
        p.rFoot = lv(0.36 * lunge, 0.24, 0.22);
        twistTorso(p, -0.95 * lunge + 0.45);
      }
      break;
    }

    case 'groundStrike': {
      // Leaping Elbow Drop onto downed foe!
      const air = Math.sin(clamp(t / 0.72, 0, 1) * Math.PI);
      const drop = easeInOutQuad(clamp(t / 0.66, 0, 1));
      p.rootOffset.y = air * 0.75 - (t > 0.66 ? 0.38 : 0);
      p.pitch = -0.55 * drop;
      p.roll = -1.2 * drop;
      p.rElbow = lv(0.45, 1.38, 0.68);
      p.rHand = lv(0.3, 1.56, 0.28);
      p.lHand = lv(-0.22, 1.72, -0.45);
      p.lKnee = lv(0.25, 0.58, -0.25);
      p.rKnee = lv(-0.18, 0.68, 0.32);
      break;
    }

    case 'chairSwing': {
      // Devastating two-handed overhead steel chair smash!
      const wind = clamp(t / 0.34, 0, 1);
      const swing = t < 0.34 ? 0 : easeOutCubic(clamp((t - 0.34) / 0.24, 0, 1));
      const rec = t > 0.68 ? (t - 0.68) / 0.32 : 0;
      const a = swing * (1 - rec * 0.5);
      p.pitch = 0.22 * wind * (1 - swing) - 0.36 * a;
      const handUp = lerp(2.15, 0.92, a);
      const handFwd = lerp(-0.18, 0.96, a);
      p.lElbow = lv(handFwd * 0.45, lerp(1.85, 1.25, a), -0.32);
      p.rElbow = lv(handFwd * 0.45, lerp(1.85, 1.25, a), 0.32);
      p.lHand = lv(handFwd, handUp, -0.14);
      p.rHand = lv(handFwd, handUp, 0.14);
      p.chairPos = lv(handFwd + 0.05, handUp, 0);
      p.chairTip = lv(
        lerp(-0.45, 1.55, a),
        lerp(2.72, 0.45, a),
        0
      );
      break;
    }

    case 'grappleAttempt': {
      const reach = Math.sin(t * Math.PI);
      p.pitch = -0.18 * reach;
      p.lElbow = lv(0.42 * reach, 1.4, -0.42);
      p.rElbow = lv(0.42 * reach, 1.4, 0.42);
      p.lHand = lv(0.88 * reach + 0.25, 1.46, -0.28);
      p.rHand = lv(0.88 * reach + 0.25, 1.46, 0.28);
      break;
    }

    case 'grappleMove': {
      applyGrappleAttackerPose(p, w.moveKind, t);
      break;
    }

    case 'grappled': {
      applyGrappleVictimPose(p, w.moveKind, t);
      break;
    }

    case 'finisherMove': {
      applyFinisherAttackerPose(p, w.finisherKind, t);
      break;
    }

    case 'finisherVictim': {
      applyFinisherVictimPose(p, w.finisherKind, t);
      break;
    }

    case 'hurt': {
      const recoil = Math.sin(clamp(t * 1.1, 0, 1) * Math.PI);
      p.pitch = 0.42 * recoil;
      p.rootOffset.x = -0.18 * recoil;
      p.head.x -= 0.14 * recoil;
      p.lHand = lv(-0.1, 1.52, -0.58);
      p.rHand = lv(-0.1, 1.52, 0.58);
      p.lElbow = lv(-0.08, 1.38, -0.44);
      p.rElbow = lv(-0.08, 1.38, 0.44);
      break;
    }

    case 'reversed': {
      // Dramatic shoving-off / reversal flash pose!
      const pop = easeOutBack(clamp(t * 2.2, 0, 1));
      p.pitch = -0.12 * pop;
      p.lHand = lv(0.75 * pop, 1.48, -0.48);
      p.rHand = lv(0.75 * pop, 1.48, 0.48);
      twistTorso(p, -0.45 * Math.sin(t * Math.PI));
      break;
    }

    case 'knockdown': {
      const k = easeOutCubic(clamp(t * 1.35, 0, 1));
      p.pitch = lerp(0.35, 1.54, k);
      p.roll = Math.sin(t * Math.PI) * 0.25;
      p.rootOffset.y = Math.sin(clamp(t, 0, 1) * Math.PI) * 0.42 - k * 0.78;
      p.lHand = lv(-0.1, 1.72, -0.62);
      p.rHand = lv(-0.1, 1.72, 0.62);
      p.lKnee = lv(0.28, 0.62, -0.24);
      p.rKnee = lv(0.28, 0.62, 0.24);
      p.lFoot = lv(0.32, 0.26, -0.26);
      p.rFoot = lv(0.32, 0.26, 0.26);
      break;
    }

    case 'down':
    case 'pinned': {
      // Flat on back on the canvas
      const breathe = Math.sin(ph * 4.5) * 0.025;
      const struggle = w.action === 'pinned' ? Math.sin(ph * 26) * 0.09 : 0;
      p.pitch = 1.54;
      p.roll = struggle;
      p.rootOffset.y = -0.8 + breathe;
      p.lElbow = lv(0.05, 1.42, -0.52);
      p.rElbow = lv(0.05, 1.42, 0.52);
      p.lHand = lv(0.12, 1.62, -0.74);
      p.rHand = lv(0.12, 1.62, 0.74);
      p.lKnee = lv(0.14, 0.54, -0.22);
      p.rKnee = lv(0.26, 0.58, 0.22);
      p.lFoot = lv(0.06, 0.08, -0.24);
      p.rFoot = lv(0.14, 0.14, 0.24);
      break;
    }

    case 'pinning': {
      // Hooked across the opponent's chest pressing shoulders down!
      const press = Math.sin(ph * 10) * 0.04;
      p.pitch = -1.24;
      p.rootOffset.y = -0.52 + press;
      p.rootOffset.x = 0.08;
      p.lElbow = lv(0.42, 1.38, -0.42);
      p.rElbow = lv(0.42, 1.38, 0.42);
      p.lHand = lv(0.65, 1.55, -0.22);
      p.rHand = lv(0.65, 1.55, 0.22);
      p.lKnee = lv(-0.18, 0.58, -0.34);
      p.rKnee = lv(-0.18, 0.58, 0.34);
      p.lFoot = lv(0.0, 0.04, -0.3);
      p.rFoot = lv(0.0, 0.04, 0.3);
      break;
    }

    case 'kickout': {
      // Explosive shoulder-throw kickout!
      const burst = Math.sin(t * Math.PI);
      p.pitch = lerp(1.5, 0.3, easeOutCubic(t));
      p.rootOffset.y = lerp(-0.78, -0.1, easeOutCubic(t)) + burst * 0.24;
      p.lHand = lv(0.35, 1.95, -0.65);
      p.rHand = lv(0.35, 1.95, 0.65);
      p.lKnee = lv(0.4, 0.6, -0.25);
      p.rKnee = lv(0.4, 0.6, 0.25);
      break;
    }

    case 'getUp': {
      const k = easeInOutQuad(t);
      p.pitch = lerp(1.5, 0, k);
      p.rootOffset.y = lerp(-0.78, 0, k) + Math.sin(t * Math.PI) * 0.1;
      p.lHand = lerpVec(lv(0.25, 1.3, -0.45), lv(0.5, 1.42, -0.22), k);
      p.rHand = lerpVec(lv(0.25, 1.3, 0.45), lv(0.38, 1.38, 0.24), k);
      break;
    }

    case 'pickup': {
      const bend = Math.sin(t * Math.PI);
      p.pitch = -0.95 * bend;
      p.rootOffset.y = -0.22 * bend;
      p.lHand = lv(0.45, 1.25 - 0.5 * bend, -0.2);
      p.rHand = lv(0.45, 1.25 - 0.5 * bend, 0.2);
      break;
    }

    case 'taunt': {
      const pop = easeOutBack(clamp(t * 2.5, 0, 1)) * (t > 0.8 ? (1 - t) / 0.2 : 1);
      const pulse = Math.sin(ph * 14) * 0.06;
      p.pitch = 0.14 * pop;
      p.chest.y += 0.06 * pop;
      p.lElbow = lv(0.08, 1.66 + pulse, -0.56);
      p.rElbow = lv(0.08, 1.66 + pulse, 0.56);
      p.lHand = lv(0.18, 2.08 + pulse, -0.44);
      p.rHand = lv(0.18, 2.08 + pulse, 0.44);
      p.lFoot = lv(0.12, 0.04, -0.34);
      p.rFoot = lv(-0.12, 0.04, 0.34);
      break;
    }

    case 'victory': {
      const sway = Math.sin(ph * 4.2) * 0.08;
      const bounce = Math.abs(Math.sin(ph * 6.5)) * 0.08;
      p.rootOffset.y = bounce;
      p.pitch = 0.1;
      p.lElbow = lv(0.1, 1.74, -0.5);
      p.rElbow = lv(0.1, 1.74, 0.5);
      p.lHand = lv(0.12, 2.24 + sway, -0.38);
      p.rHand = lv(0.12, 2.24 - sway, 0.38);
      p.lFoot = lv(0.1, 0.04, -0.32);
      p.rFoot = lv(-0.1, 0.04, 0.32);
      break;
    }
  }

  // Carry steel chair in right hand if holding it and not swinging
  if (w.hasChair && w.action !== 'chairSwing') {
    p.rElbow = lv(0.24, 1.18, 0.42);
    p.rHand = lv(0.44, 1.06, 0.46);
    p.chairPos = lv(0.46, 1.05, 0.5);
    p.chairTip = lv(0.66, 0.32, 0.58);
  }

  return applyPoseTransforms(
    p,
    w.x,
    w.y + matBounce,
    w.z,
    w.facing,
    w.def.style.heightScale * 1.15,
    w.def.style.widthScale * 1.16
  );
}

function applyGrappleAttackerPose(p: SkeletonLocal, kind: WrestlerState['moveKind'], t: number): void {
  switch (kind) {
    case 'bodySlam': {
      if (t < 0.48) {
        const k = easeInOutQuad(t / 0.48);
        p.rootOffset.y = -0.14 * Math.sin(k * Math.PI);
        p.pitch = lerp(-0.32, 0.14, k);
        p.lHand = lv(0.42, lerp(0.95, 1.88, k), -0.38);
        p.rHand = lv(0.42, lerp(0.95, 1.88, k), 0.38);
      } else {
        const k = easeOutCubic((t - 0.48) / 0.34);
        p.pitch = lerp(0.14, -0.45, clamp(k, 0, 1));
        p.lHand = lv(0.55, lerp(1.88, 0.88, clamp(k, 0, 1)), -0.36);
        p.rHand = lv(0.55, lerp(1.88, 0.88, clamp(k, 0, 1)), 0.36);
      }
      break;
    }
    case 'suplex': {
      // Classic high-arching Vertical Suplex!
      if (t < 0.45) {
        const k = easeOutCubic(t / 0.45);
        p.pitch = lerp(-0.22, 0.16, k);
        p.lHand = lv(0.46, lerp(1.3, 1.78, k), -0.26);
        p.rHand = lv(0.46, lerp(1.3, 1.78, k), 0.26);
      } else {
        const k = easeOutCubic(clamp((t - 0.45) / 0.32, 0, 1));
        p.pitch = lerp(0.16, 1.54, k);
        p.rootOffset.y = Math.sin(k * Math.PI) * 0.48 - k * 0.78;
        p.rootOffset.x = -k * 0.55;
        p.lHand = lv(0.48, 1.65, -0.3);
        p.rHand = lv(0.48, 1.65, 0.3);
      }
      break;
    }
    case 'ddt': {
      // Front facelock snap DDT!
      if (t < 0.4) {
        const k = t / 0.4;
        p.pitch = -0.18;
        p.lHand = lv(0.44, 1.28, -0.16);
        p.rHand = lv(0.44, 1.28, 0.16);
        p.rootOffset.y = k * 0.08;
      } else {
        const k = easeOutCubic(clamp((t - 0.4) / 0.28, 0, 1));
        p.pitch = lerp(-0.18, 1.52, k);
        p.rootOffset.y = Math.sin(k * Math.PI) * 0.36 - k * 0.78;
        p.rootOffset.x = -k * 0.48;
      }
      break;
    }
    case 'irishWhip': {
      const k = easeOutCubic(clamp(t / 0.58, 0, 1));
      twistTorso(p, lerp(0.9, -1.15, k));
      p.pitch = -0.18 * Math.sin(k * Math.PI);
      p.lHand = lv(0.75 * k, 1.42, -0.45);
      p.rHand = lv(0.95 * k, 1.42, 0.45);
      break;
    }
    case 'spinebuster': {
      if (t < 0.42) {
        const k = easeOutCubic(t / 0.42);
        p.rootOffset.y = k * 0.18;
        p.pitch = -0.12;
        p.lHand = lv(0.56, 1.32 + 0.35 * k, -0.22);
        p.rHand = lv(0.56, 1.32 + 0.35 * k, 0.22);
      } else {
        const k = easeOutCubic(clamp((t - 0.42) / 0.3, 0, 1));
        p.pitch = lerp(-0.12, -1.05, k);
        p.rootOffset.y = Math.sin(k * Math.PI) * 0.32 - k * 0.44;
        p.rootOffset.x = k * 0.65;
        p.lHand = lv(0.75, 1.0, -0.28);
        p.rHand = lv(0.75, 1.0, 0.28);
      }
      break;
    }
  }
}

function applyGrappleVictimPose(p: SkeletonLocal, kind: WrestlerState['moveKind'], t: number): void {
  // Note: victim faces opposite the attacker (toward attacker) at start
  switch (kind) {
    case 'bodySlam': {
      if (t < 0.48) {
        const k = easeInOutQuad(t / 0.48);
        p.rootOffset.y = lerp(0, 1.18, k);
        p.rootOffset.x = lerp(0, 0.32, k);
        p.roll = lerp(0, 1.56, k);
        p.lHand = lv(0, 1.75, -0.58);
        p.rHand = lv(0, 1.75, 0.58);
      } else {
        const k = easeOutCubic(clamp((t - 0.48) / 0.32, 0, 1));
        p.rootOffset.y = lerp(1.18, -0.78, k);
        p.rootOffset.x = lerp(0.32, -0.35, k);
        p.roll = lerp(1.56, 0, k);
        p.pitch = lerp(0.1, 1.54, k);
      }
      break;
    }
    case 'suplex': {
      // Lifted vertically upside down then arched all the way over!
      if (t < 0.45) {
        const k = easeOutCubic(t / 0.45);
        p.rootOffset.y = lerp(0, 1.48, k);
        p.rootOffset.x = lerp(0, 0.35, k);
        p.pitch = lerp(-0.4, -Math.PI + 0.15, k);
        p.lFoot = lv(0, 0.05, -0.14);
        p.rFoot = lv(0, 0.05, 0.14);
      } else {
        const k = easeOutCubic(clamp((t - 0.45) / 0.32, 0, 1));
        p.rootOffset.y = lerp(1.48, -0.78, k) + Math.sin(k * Math.PI) * 0.45;
        p.rootOffset.x = lerp(0.35, 1.9, k);
        p.rootOffset.z = lerp(0, -0.55, k); // land side-by-side, not stacked on the attacker
        p.pitch = lerp(-Math.PI + 0.15, -Math.PI * 1.5 + 0.05, k);
      }
      break;
    }
    case 'ddt': {
      if (t < 0.4) {
        const k = t / 0.4;
        p.pitch = lerp(-0.3, -1.25, k);
        p.rootOffset.y = -0.18 * k;
        p.rootOffset.x = 0.25 * k;
      } else {
        const k = easeOutCubic(clamp((t - 0.4) / 0.28, 0, 1));
        p.pitch = lerp(-1.25, -1.56, k);
        p.rootOffset.y = lerp(-0.18, -0.78, k) + Math.sin(k * Math.PI) * 0.22;
        p.rootOffset.x = lerp(0.25, 0.55, k);
        p.lFoot = lv(-0.1, 0.25 + Math.sin(k * Math.PI) * 0.65, -0.2);
        p.rFoot = lv(-0.1, 0.25 + Math.sin(k * Math.PI) * 0.65, 0.2);
      }
      break;
    }
    case 'irishWhip': {
      const k = clamp(t / 0.6, 0, 1);
      p.yawTwist = k * Math.PI;
      p.pitch = -0.22 * k;
      break;
    }
    case 'spinebuster': {
      if (t < 0.42) {
        const k = easeOutCubic(t / 0.42);
        p.rootOffset.y = lerp(0, 1.15, k);
        p.pitch = lerp(0, 1.25, k);
        p.rootOffset.x = lerp(0, 0.25, k);
      } else {
        const k = easeOutCubic(clamp((t - 0.42) / 0.3, 0, 1));
        p.rootOffset.y = lerp(1.15, -0.78, k);
        p.pitch = lerp(1.25, 1.54, k);
        p.rootOffset.x = lerp(0.25, -0.78, k);
      }
      break;
    }
  }
}

function applyFinisherAttackerPose(
  p: SkeletonLocal,
  kind: WrestlerState['finisherKind'],
  t: number
): void {
  switch (kind) {
    case 'stunner': {
      // Gut kick (0..0.28), dramatic spin 180° & jaw hook (0.28..0.52), leaping sit-out CRASH (0.52..0.72)!
      if (t < 0.28) {
        const k = Math.sin((t / 0.28) * Math.PI);
        p.rKnee = lv(0.55 * k, 0.92, 0.14);
        p.rFoot = lv(0.95 * k, 0.88, 0.08);
      } else if (t < 0.52) {
        const k = easeInOutQuad((t - 0.28) / 0.24);
        p.yawTwist = k * Math.PI;
        p.lHand = lv(-0.22, 1.65, -0.26);
        p.rHand = lv(-0.22, 1.65, 0.26);
      } else {
        const k = easeOutCubic(clamp((t - 0.52) / 0.2, 0, 1));
        p.yawTwist = Math.PI;
        p.rootOffset.y = Math.sin(k * Math.PI) * 0.56 - k * 0.66;
        p.lKnee = lv(0.52 * k, 0.56, -0.26);
        p.rKnee = lv(0.52 * k, 0.56, 0.26);
        p.lFoot = lv(0.95 * k, 0.52, -0.32);
        p.rFoot = lv(0.95 * k, 0.52, 0.32);
        p.lHand = lv(-0.18, 1.62, -0.22);
        p.rHand = lv(-0.18, 1.62, 0.22);
      }
      break;
    }
    case 'titanBottom': {
      // Dramatic taunt lift + thunderous leaping side-slam!
      if (t < 0.44) {
        const k = easeOutCubic(t / 0.44);
        p.rootOffset.y = k * 0.36;
        p.pitch = lerp(-0.15, 0.18, k);
        p.rHand = lv(0.45, 2.08 * k + 0.5 * (1 - k), 0.32);
        p.lHand = lv(0.4, 1.55, -0.45);
      } else {
        const k = easeOutCubic(clamp((t - 0.44) / 0.28, 0, 1));
        p.rootOffset.y = Math.sin(k * Math.PI) * 0.48 - k * 0.58;
        p.pitch = lerp(0.18, -1.2, k);
        p.rootOffset.x = k * 0.72;
        p.rHand = lv(0.85, 1.15, 0.32);
      }
      break;
    }
    case 'meteorCutter': {
      // Leaping high-flying mid-air RKO / Cutter!
      if (t < 0.4) {
        const k = easeOutCubic(t / 0.4);
        p.rootOffset.y = k * 1.15;
        p.yawTwist = k * Math.PI;
        p.pitch = lerp(0, 0.95, k);
      } else {
        const k = easeOutCubic(clamp((t - 0.4) / 0.28, 0, 1));
        p.yawTwist = Math.PI;
        p.rootOffset.y = lerp(1.15, -0.78, k);
        p.pitch = lerp(0.95, 1.54, k);
        p.rootOffset.x = lerp(0, -0.5, k);
      }
      break;
    }
    case 'chokeslam': {
      // Towering one-hand throat lift into devastating ring-shattering spike!
      if (t < 0.48) {
        const k = easeOutCubic(t / 0.48);
        p.rElbow = lv(0.42, lerp(1.45, 1.98, k), 0.18);
        p.rHand = lv(0.52, lerp(1.55, 2.48, k), 0.1);
        p.lHand = lv(-0.12, 1.48, -0.58);
      } else {
        const k = easeOutCubic(clamp((t - 0.48) / 0.24, 0, 1));
        p.pitch = lerp(0, -0.78, k);
        p.rootOffset.y = -0.24 * k;
        p.rElbow = lv(0.55, lerp(1.98, 1.0, k), 0.22);
        p.rHand = lv(0.72, lerp(2.48, 0.45, k), 0.12);
      }
      break;
    }
  }
}

function applyFinisherVictimPose(
  p: SkeletonLocal,
  kind: WrestlerState['finisherKind'],
  t: number
): void {
  switch (kind) {
    case 'stunner': {
      if (t < 0.28) {
        const k = clamp(t / 0.28, 0, 1);
        p.pitch = -0.65 * k;
      } else if (t < 0.52) {
        p.pitch = -0.85;
        p.rootOffset.x = 0.25;
      } else if (t < 0.72) {
        const k = (t - 0.52) / 0.2;
        p.pitch = lerp(-0.85, -0.1, k);
        p.rootOffset.y = Math.sin(k * Math.PI) * 0.45;
      } else {
        // Iconic over-the-top stunner flip sell!
        const k = easeOutCubic(clamp((t - 0.72) / 0.28, 0, 1));
        p.rootOffset.y = Math.sin(k * Math.PI) * 1.15 - k * 0.78;
        p.rootOffset.x = -k * 1.25;
        // Full backflip that lands cleanly supine (matches the 'down' pose)
        p.pitch = lerp(0.1, Math.PI * 2 + 1.54, k);
      }
      break;
    }
    case 'titanBottom': {
      if (t < 0.44) {
        const k = easeOutCubic(t / 0.44);
        p.rootOffset.y = lerp(0, 1.65, k);
        p.pitch = lerp(0, 1.42, k);
      } else {
        const k = easeOutCubic(clamp((t - 0.44) / 0.28, 0, 1));
        p.rootOffset.y = lerp(1.65, -0.78, k);
        p.pitch = lerp(1.42, 1.54, k);
        p.rootOffset.x = lerp(0, -1.05, k);
      }
      break;
    }
    case 'meteorCutter': {
      if (t < 0.4) {
        const k = easeOutCubic(t / 0.4);
        p.rootOffset.y = k * 0.55;
        p.pitch = -0.35 * k;
      } else {
        const k = easeOutCubic(clamp((t - 0.4) / 0.28, 0, 1));
        p.rootOffset.y = lerp(0.55, -0.78, k);
        p.pitch = lerp(-0.35, -1.56, k);
        p.rootOffset.x = -k * 0.55;
      }
      break;
    }
    case 'chokeslam': {
      if (t < 0.48) {
        const k = easeOutCubic(t / 0.48);
        p.rootOffset.y = lerp(0, 1.85, k);
        p.lHand = lv(0.32, 1.62, -0.18);
        p.rHand = lv(0.32, 1.62, 0.18);
        p.lFoot = lv(0.1, 0.14 + Math.sin(t * 28) * 0.08, -0.2);
        p.rFoot = lv(-0.1, 0.14 - Math.sin(t * 28) * 0.08, 0.2);
      } else {
        const k = easeOutCubic(clamp((t - 0.48) / 0.24, 0, 1));
        p.rootOffset.y = lerp(1.85, -0.78, k);
        p.pitch = lerp(0.1, 1.54, k);
        p.rootOffset.x = lerp(0, -0.35, k);
      }
      break;
    }
  }
}

export function solveRefereePose(ref: RefereeState, matBounce: number): SkeletonWorld {
  const p = basePose();
  const ph = ref.animPhase;
  if (ref.state === 'count' || ref.state === 'slide') {
    const slap = ref.slapPulse;
    p.pitch = -1.28;
    p.rootOffset.y = -0.62;
    // Right arm slams dramatically down onto the mat on each count!
    p.rElbow = lv(0.46, lerp(1.75, 1.05, slap), 0.34);
    p.rHand = lv(0.86, lerp(2.15, 0.72, slap), 0.28);
    p.lHand = lv(0.52, 1.15, -0.35);
    p.lFoot = lv(-0.15, 0.05, -0.2);
    p.rFoot = lv(-0.15, 0.05, 0.2);
  } else if (ref.state === 'victory') {
    p.lHand = lv(0.2, 2.05, -0.45);
    p.rHand = lv(0.2, 2.05, 0.45);
  } else if (ref.state === 'waveOff') {
    const w = Math.sin(ph * 18) * 0.35;
    p.lHand = lv(0.55, 1.48, -0.45 + w);
    p.rHand = lv(0.55, 1.48, 0.45 - w);
  } else {
    const s = Math.sin(ph * 8.5);
    p.pelvis.y += Math.abs(s) * 0.03;
    p.lFoot = lv(s * 0.22, 0.04, -0.18);
    p.rFoot = lv(-s * 0.22, 0.04, 0.18);
    p.lHand = lv(0.32, 1.24, -0.34);
    p.rHand = lv(0.32, 1.24, 0.34);
  }

  return applyPoseTransforms(p, ref.x, ref.y + matBounce, ref.z, ref.facing, 1.0, 0.95);
}
