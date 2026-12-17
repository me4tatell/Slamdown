import { addFrustum, addVec, lerpVec, scaleVec, type CameraBasis } from './math3d';
import type { SkeletonWorld } from './poses';
import type { ChairState, RenderPoly, Vec3, WrestlerState } from './types';

const OUTLINE = 'rgba(8, 15, 34, 0.48)';

export function emitWrestlerPolys(
  polys: RenderPoly[],
  cam: CameraBasis,
  w: WrestlerState,
  sk: SkeletonWorld
): void {
  const { palette, style } = w.def;
  const sw = style.widthScale * 1.14;
  const fl = w.hitFlash > 0 ? Math.min(0.85, w.hitFlash * 4.5) : 0;
  const fc = w.flashColor;
  const fwd = sk.chestFwd;
  const hFwd = sk.headFwd;

  // Pelvis / Trunks
  addFrustum(polys, cam, sk.pelvis, sk.waist, 0.24 * sw, 0.16 * sw, 0.23 * sw, 0.15 * sw, fwd, {
    color: palette.trunks,
    stroke: OUTLINE,
    lineWidth: 1,
    flashAmt: fl,
    flashHex: fc,
  });

  // Crisp contrasting waistband stripe
  const beltA = lerpVec(sk.pelvis, sk.waist, 0.72);
  const beltB = lerpVec(sk.pelvis, sk.chest, 0.44);
  addFrustum(polys, cam, beltA, beltB, 0.245 * sw, 0.165 * sw, 0.245 * sw, 0.165 * sw, fwd, {
    color: palette.trim,
    stroke: OUTLINE,
    lineWidth: 0.9,
    flashAmt: fl,
    flashHex: fc,
    depthBias: -0.02,
  });

  // Mid-torso / Abs & heroic broad V-taper Chest
  const midTorso = lerpVec(sk.waist, sk.chest, 0.42);
  const torsoColor =
    style.torsoGear === 'singlet'
      ? palette.trunks
      : style.torsoGear === 'vest'
        ? '#1a202c'
        : palette.skin;
  const torsoFront =
    style.torsoGear === 'vest'
      ? palette.skin // Open black brawler vest showing muscular chest!
      : torsoColor;

  // Abs
  addFrustum(polys, cam, sk.waist, midTorso, 0.22 * sw, 0.15 * sw, 0.28 * sw, 0.17 * sw, fwd, {
    color: torsoColor,
    frontColor: torsoFront,
    stroke: OUTLINE,
    lineWidth: 1,
    flashAmt: fl,
    flashHex: fc,
  });

  // Broad upper chest / traps
  const upperChest = lerpVec(sk.chest, sk.neck, 0.3);
  addFrustum(polys, cam, midTorso, upperChest, 0.28 * sw, 0.17 * sw, 0.34 * sw, 0.19 * sw, fwd, {
    color: torsoColor,
    frontColor: torsoFront,
    topColor: style.torsoGear === 'bare' ? palette.skin : torsoColor,
    stroke: OUTLINE,
    lineWidth: 1.05,
    flashAmt: fl,
    flashHex: fc,
  });

  // Vest lapels or Singlet chest stripe accent
  if (style.torsoGear === 'vest') {
    const vestTop = lerpVec(midTorso, upperChest, 0.95);
    const lLapelA = lerpVec(sk.waist, sk.lHip, 0.95);
    const lLapelB = lerpVec(vestTop, sk.lShoulder, 0.65);
    const rLapelA = lerpVec(sk.waist, sk.rHip, 0.95);
    const rLapelB = lerpVec(vestTop, sk.rShoulder, 0.65);
    const pop = scaleVec(fwd, 0.05 * sw);
    addFrustum(
      polys,
      cam,
      addVec(lLapelA, pop),
      addVec(lLapelB, pop),
      0.09 * sw,
      0.13 * sw,
      0.11 * sw,
      0.14 * sw,
      fwd,
      { color: '#141923', frontColor: '#252e40', stroke: OUTLINE, lineWidth: 0.9, flashAmt: fl, flashHex: fc }
    );
    addFrustum(
      polys,
      cam,
      addVec(rLapelA, pop),
      addVec(rLapelB, pop),
      0.09 * sw,
      0.13 * sw,
      0.11 * sw,
      0.14 * sw,
      fwd,
      { color: '#141923', frontColor: '#252e40', stroke: OUTLINE, lineWidth: 0.9, flashAmt: fl, flashHex: fc }
    );
  } else if (style.torsoGear === 'singlet') {
    const stripeA = lerpVec(sk.waist, midTorso, 0.15);
    const stripeB = lerpVec(midTorso, upperChest, 0.95);
    const pop = scaleVec(fwd, 0.02);
    addFrustum(
      polys,
      cam,
      addVec(stripeA, pop),
      addVec(stripeB, pop),
      0.08 * sw,
      0.175 * sw,
      0.12 * sw,
      0.195 * sw,
      fwd,
      { color: palette.trim, stroke: OUTLINE, lineWidth: 0.8, flashAmt: fl, flashHex: fc, depthBias: -0.02 }
    );
  }

  // Thick muscular neck
  addFrustum(polys, cam, sk.chest, sk.neck, 0.12 * sw, 0.11 * sw, 0.1 * sw, 0.1 * sw, hFwd, {
    color: palette.skin,
    stroke: OUTLINE,
    lineWidth: 0.8,
    flashAmt: fl,
    flashHex: fc,
  });

  // Head & iconic PS1 headgear
  const headBase = lerpVec(sk.neck, sk.head, 0.08);
  const headTop = addVec(sk.head, scaleVec({ x: sk.head.x - sk.neck.x, y: sk.head.y - sk.neck.y, z: sk.head.z - sk.neck.z }, 0.38));
  const isMasked = style.headGear === 'luchaMask' || style.headGear === 'viperMaskMohawk';
  const headCol =
    style.headGear === 'luchaMask'
      ? palette.hair
      : style.headGear === 'viperMaskMohawk'
        ? '#171717'
        : palette.skin;

  addFrustum(polys, cam, headBase, headTop, 0.145 * sw, 0.145 * sw, 0.155 * sw, 0.155 * sw, hFwd, {
    color: headCol,
    topColor:
      style.headGear === 'buzzShades'
        ? palette.hair
        : isMasked
          ? headCol
          : palette.skin,
    stroke: OUTLINE,
    lineWidth: 1.05,
    flashAmt: fl,
    flashHex: fc,
  });

  // Head details (visor/shades/mask trim/goatee/mohawk)
  const facePop = scaleVec(hFwd, 0.125 * sw);
  if (style.headGear === 'baldGoatee') {
    const chinA = addVec(lerpVec(headBase, headTop, 0.04), facePop);
    const chinB = addVec(lerpVec(headBase, headTop, 0.36), facePop);
    addFrustum(polys, cam, chinA, chinB, 0.078 * sw, 0.036 * sw, 0.07 * sw, 0.036 * sw, hFwd, {
      color: palette.hair,
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.04,
    });
    // Fierce brawler brow ridge
    const browA = addVec(lerpVec(headBase, headTop, 0.56), facePop);
    const browB = addVec(lerpVec(headBase, headTop, 0.68), facePop);
    addFrustum(polys, cam, browA, browB, 0.13 * sw, 0.034 * sw, 0.13 * sw, 0.034 * sw, hFwd, {
      color: '#2b1e16',
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.045,
    });
  } else if (style.headGear === 'buzzShades') {
    // Sleek dark/cyan reflective sunglasses
    const eyeA = addVec(lerpVec(headBase, headTop, 0.48), facePop);
    const eyeB = addVec(lerpVec(headBase, headTop, 0.7), facePop);
    addFrustum(polys, cam, eyeA, eyeB, 0.15 * sw, 0.045 * sw, 0.15 * sw, 0.045 * sw, hFwd, {
      color: '#0b1222',
      frontColor: '#38bdf8',
      stroke: '#020617',
      lineWidth: 0.9,
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.05,
    });
    // Hair cap
    const capA = lerpVec(headBase, headTop, 0.76);
    const capB = addVec(headTop, scaleVec({ x: headTop.x - headBase.x, y: headTop.y - headBase.y, z: headTop.z - headBase.z }, 0.16));
    addFrustum(polys, cam, capA, capB, 0.158 * sw, 0.156 * sw, 0.14 * sw, 0.14 * sw, hFwd, {
      color: palette.hair,
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.02,
    });
  } else if (style.headGear === 'luchaMask') {
    // Gold mask eye-stripe & open mouth cutout
    const eyeA = addVec(lerpVec(headBase, headTop, 0.48), facePop);
    const eyeB = addVec(lerpVec(headBase, headTop, 0.7), facePop);
    addFrustum(polys, cam, eyeA, eyeB, 0.155 * sw, 0.04 * sw, 0.155 * sw, 0.04 * sw, hFwd, {
      color: palette.trim,
      frontColor: '#fef08a',
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.05,
    });
    const mA = addVec(lerpVec(headBase, headTop, 0.12), facePop);
    const mB = addVec(lerpVec(headBase, headTop, 0.34), facePop);
    addFrustum(polys, cam, mA, mB, 0.075 * sw, 0.03 * sw, 0.075 * sw, 0.03 * sw, hFwd, {
      color: palette.skin,
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.05,
    });
    // Cool golden crest fin on top
    const finA = lerpVec(headBase, headTop, 0.88);
    const finB = addVec(headTop, scaleVec({ x: headTop.x - headBase.x, y: headTop.y - headBase.y, z: headTop.z - headBase.z }, 0.42));
    addFrustum(polys, cam, finA, finB, 0.04 * sw, 0.16 * sw, 0.018 * sw, 0.12 * sw, hFwd, {
      color: palette.trim,
      stroke: OUTLINE,
      lineWidth: 0.8,
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.03,
    });
  } else if (style.headGear === 'viperMaskMohawk') {
    // Glowing crimson viper face plate + fierce mohawk fin
    const eyeA = addVec(lerpVec(headBase, headTop, 0.42), facePop);
    const eyeB = addVec(lerpVec(headBase, headTop, 0.72), facePop);
    addFrustum(polys, cam, eyeA, eyeB, 0.152 * sw, 0.042 * sw, 0.152 * sw, 0.042 * sw, hFwd, {
      color: palette.accent,
      frontColor: '#f87171',
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.05,
    });
    const mohA = lerpVec(headBase, headTop, 0.85);
    const mohB = addVec(headTop, scaleVec({ x: headTop.x - headBase.x, y: headTop.y - headBase.y, z: headTop.z - headBase.z }, 0.62));
    addFrustum(polys, cam, mohA, mohB, 0.045 * sw, 0.19 * sw, 0.02 * sw, 0.14 * sw, hFwd, {
      color: palette.hair,
      stroke: OUTLINE,
      lineWidth: 0.85,
      flashAmt: fl,
      flashHex: fc,
      depthBias: -0.03,
    });
  }

  // Arms helper (deltoid/bicep, forearm, wrist tape, fist)
  const drawArm = (sh: Vec3, el: Vec3, ha: Vec3, hasPad: boolean) => {
    const midEl = lerpVec(sh, el, 0.76);
    addFrustum(polys, cam, sh, midEl, 0.118 * sw, 0.118 * sw, 0.104 * sw, 0.104 * sw, fwd, {
      color: palette.skin,
      stroke: OUTLINE,
      lineWidth: 0.95,
      flashAmt: fl,
      flashHex: fc,
    });
    addFrustum(polys, cam, midEl, el, 0.106 * sw, 0.106 * sw, 0.098 * sw, 0.098 * sw, fwd, {
      color: hasPad ? palette.pad : palette.skin,
      stroke: OUTLINE,
      lineWidth: 0.9,
      flashAmt: fl,
      flashHex: fc,
    });
    const wrist = lerpVec(el, ha, 0.66);
    addFrustum(polys, cam, el, wrist, 0.096 * sw, 0.096 * sw, 0.08 * sw, 0.08 * sw, fwd, {
      color: palette.skin,
      stroke: OUTLINE,
      lineWidth: 0.9,
      flashAmt: fl,
      flashHex: fc,
    });
    // Wrist tape + chunky arcade fist
    addFrustum(polys, cam, wrist, ha, 0.082 * sw, 0.082 * sw, 0.095 * sw, 0.095 * sw, fwd, {
      color: palette.tape,
      topColor: palette.skin,
      stroke: OUTLINE,
      lineWidth: 0.95,
      flashAmt: fl,
      flashHex: fc,
    });
  };

  drawArm(sk.lShoulder, sk.lElbow, sk.lHand, style.elbowPad === 'both');
  drawArm(
    sk.rShoulder,
    sk.rElbow,
    sk.rHand,
    style.elbowPad === 'right' || style.elbowPad === 'both'
  );

  // Legs helper (thigh, knee pad, shin, wrestling boot)
  const drawLeg = (hip: Vec3, knee: Vec3, foot: Vec3) => {
    const kneeTop = lerpVec(hip, knee, 0.76);
    const kneeBot = lerpVec(knee, foot, 0.22);
    const bootTop = lerpVec(knee, foot, 0.44);
    const thighCol = style.tights === 'longTights' ? palette.trunks : palette.skin;
    const shinCol = style.tights === 'longTights' ? palette.trunks : palette.skin;

    // Thigh
    addFrustum(polys, cam, hip, kneeTop, 0.145 * sw, 0.145 * sw, 0.118 * sw, 0.118 * sw, fwd, {
      color: thighCol,
      stroke: OUTLINE,
      lineWidth: 0.95,
      flashAmt: fl,
      flashHex: fc,
    });
    // Knee pad
    addFrustum(polys, cam, kneeTop, kneeBot, 0.125 * sw, 0.128 * sw, 0.116 * sw, 0.118 * sw, fwd, {
      color: style.kneePads ? palette.pad : thighCol,
      stroke: OUTLINE,
      lineWidth: 0.9,
      flashAmt: fl,
      flashHex: fc,
    });
    // Upper calf
    addFrustum(polys, cam, kneeBot, bootTop, 0.11 * sw, 0.11 * sw, 0.096 * sw, 0.096 * sw, fwd, {
      color: shinCol,
      stroke: OUTLINE,
      lineWidth: 0.9,
      flashAmt: fl,
      flashHex: fc,
    });
    // High laced wrestling boot
    addFrustum(polys, cam, bootTop, foot, 0.104 * sw, 0.11 * sw, 0.108 * sw, 0.145 * sw, fwd, {
      color: palette.boots,
      bottomColor: '#090d16',
      stroke: OUTLINE,
      lineWidth: 0.95,
      flashAmt: fl,
      flashHex: fc,
    });
  };

  drawLeg(sk.lHip, sk.lKnee, sk.lFoot);
  drawLeg(sk.rHip, sk.rKnee, sk.rFoot);

  // If wrestler holds steel chair, emit it right in their hands
  if (w.hasChair && sk.chairPos && sk.chairTip) {
    emitSteelChairSegment(polys, cam, sk.chairPos, sk.chairTip, fwd);
  }
}

export function emitRefereePolys(
  polys: RenderPoly[],
  cam: CameraBasis,
  sk: SkeletonWorld
): void {
  const fwd = sk.chestFwd;
  const hFwd = sk.headFwd;
  const s = 0.84;

  // Black referee slacks pelvis
  addFrustum(polys, cam, sk.pelvis, sk.waist, 0.2 * s, 0.14 * s, 0.19 * s, 0.13 * s, fwd, {
    color: '#111827',
    stroke: OUTLINE,
    lineWidth: 0.85,
  });

  // Iconic zebra-striped referee shirt (layered white + bold black vertical bars)
  const upperChest = lerpVec(sk.chest, sk.neck, 0.25);
  addFrustum(polys, cam, sk.waist, upperChest, 0.21 * s, 0.14 * s, 0.26 * s, 0.16 * s, fwd, {
    color: '#f8fafc',
    stroke: OUTLINE,
    lineWidth: 0.9,
  });
  // Center black stripe
  addFrustum(polys, cam, sk.waist, upperChest, 0.055 * s, 0.155 * s, 0.065 * s, 0.175 * s, fwd, {
    color: '#0f172a',
    depthBias: -0.02,
  });
  // Side black stripes
  const sideL = lerpVec(sk.waist, sk.lHip, 1.15);
  const sideLT = lerpVec(upperChest, sk.lShoulder, 0.72);
  const sideR = lerpVec(sk.waist, sk.rHip, 1.15);
  const sideRT = lerpVec(upperChest, sk.rShoulder, 0.72);
  addFrustum(polys, cam, sideL, sideLT, 0.045 * s, 0.15 * s, 0.055 * s, 0.17 * s, fwd, {
    color: '#0f172a',
    depthBias: -0.02,
  });
  addFrustum(polys, cam, sideR, sideRT, 0.045 * s, 0.15 * s, 0.055 * s, 0.17 * s, fwd, {
    color: '#0f172a',
    depthBias: -0.02,
  });

  // Head
  const headTop = addVec(sk.head, { x: 0, y: 0.08, z: 0 });
  addFrustum(polys, cam, sk.neck, headTop, 0.13 * s, 0.13 * s, 0.135 * s, 0.135 * s, hFwd, {
    color: '#e5b898',
    topColor: '#cbd5e1',
    stroke: OUTLINE,
    lineWidth: 0.9,
  });

  // Arms (white sleeve + skin forearm)
  const arm = (a: Vec3, b: Vec3, c: Vec3) => {
    const sl = lerpVec(a, b, 0.55);
    addFrustum(polys, cam, a, sl, 0.088 * s, 0.088 * s, 0.08 * s, 0.08 * s, fwd, {
      color: '#f1f5f9',
      stroke: OUTLINE,
      lineWidth: 0.8,
    });
    addFrustum(polys, cam, sl, b, 0.075 * s, 0.075 * s, 0.068 * s, 0.068 * s, fwd, {
      color: '#e5b898',
      stroke: OUTLINE,
      lineWidth: 0.8,
    });
    addFrustum(polys, cam, b, c, 0.068 * s, 0.068 * s, 0.072 * s, 0.072 * s, fwd, {
      color: '#e5b898',
      stroke: OUTLINE,
      lineWidth: 0.8,
    });
  };
  arm(sk.lShoulder, sk.lElbow, sk.lHand);
  arm(sk.rShoulder, sk.rElbow, sk.rHand);

  // Legs (black pants)
  const leg = (a: Vec3, b: Vec3, c: Vec3) => {
    addFrustum(polys, cam, a, b, 0.11 * s, 0.11 * s, 0.095 * s, 0.095 * s, fwd, {
      color: '#111827',
      stroke: OUTLINE,
      lineWidth: 0.8,
    });
    addFrustum(polys, cam, b, c, 0.09 * s, 0.09 * s, 0.082 * s, 0.105 * s, fwd, {
      color: '#0b0f19',
      stroke: OUTLINE,
      lineWidth: 0.8,
    });
  };
  leg(sk.lHip, sk.lKnee, sk.lFoot);
  leg(sk.rHip, sk.rKnee, sk.rFoot);
}

export function emitSteelChairSegment(
  polys: RenderPoly[],
  cam: CameraBasis,
  a: Vec3,
  b: Vec3,
  refDir: Vec3
): void {
  // Folded gleaming metallic steel chair slab + frame edge
  const seatA = lerpVec(a, b, 0.18);
  const seatB = lerpVec(a, b, 0.88);
  // Outer chrome frame
  addFrustum(polys, cam, a, b, 0.28, 0.032, 0.28, 0.032, refDir, {
    color: '#cbd5e1',
    frontColor: '#f1f5f9',
    stroke: '#1e293b',
    lineWidth: 1.2,
  });
  // Recessed dark gunmetal pan
  addFrustum(polys, cam, seatA, seatB, 0.21, 0.038, 0.21, 0.038, refDir, {
    color: '#475569',
    frontColor: '#64748b',
    stroke: '#0f172a',
    lineWidth: 0.9,
    depthBias: -0.02,
  });
}

export function emitLooseChairPolys(
  polys: RenderPoly[],
  cam: CameraBasis,
  chair: ChairState,
  matBounce: number
): void {
  if (!chair.active || chair.carrier !== null) return;
  const c = Math.cos(chair.yaw);
  const s = Math.sin(chair.yaw);
  const cp = Math.cos(chair.pitch);
  const sp = Math.sin(chair.pitch);
  const half = 0.44;
  const dx = c * cp * half;
  const dy = sp * half;
  const dz = s * cp * half;
  const cy = chair.y + matBounce + 0.06;
  const a: Vec3 = { x: chair.x - dx, y: cy - dy, z: chair.z - dz };
  const b: Vec3 = { x: chair.x + dx, y: cy + dy, z: chair.z + dz };
  emitSteelChairSegment(polys, cam, a, b, { x: -s * sp, y: cp, z: c * sp });
}
