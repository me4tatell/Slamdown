import {
  buildCameraBasis,
  clamp,
  projectPoint,
  type CameraBasis,
} from './math3d';
import { solveRefereePose, solveWrestlerPose } from './poses';
import { RING_HALF } from './roster';
import type {
  Callout,
  CameraFlash,
  CameraState,
  ChairState,
  Particle,
  RefereeState,
  RenderPoly,
  RopeState,
  SmearArc,
  Vec3,
  WrestlerState,
} from './types';
import {
  emitLooseChairPolys,
  emitRefereePolys,
  emitWrestlerPolys,
} from './wrestlerMesh';

export interface RenderScene {
  time: number;
  camera: CameraState;
  matBounce: number;
  ropes: [RopeState, RopeState, RopeState, RopeState]; // N, S, W, E
  wrestlers: [WrestlerState, WrestlerState];
  referee: RefereeState;
  chair: ChairState;
  particles: Particle[];
  smears: SmearArc[];
  callouts: Callout[];
  flashes: CameraFlash[];
  hype: number; // 0..1
  screenFlash: number;
  screenFlashColor: string;
  finisherFx: number; // 0..1 dramatic speedlines/tint
  titantronText: string;
  titantronSub: string;
  pinActive: boolean;
  pinCount: number;
  pinCountPulse: number; // 0..1 pop on each count
  pinByPlayer: boolean;
  p2Pinnable: boolean;
  isTitle: boolean;
}

const ROPE_HEIGHTS = [0.64, 1.12, 1.6];
const ROPE_COLORS = ['#1d4ed8', '#e2e8f0', '#2563eb'];

export class ArenaRenderer {
  private crowdCanvas: HTMLCanvasElement;
  private crowdBuilt = false;
  private polys: RenderPoly[] = [];

  constructor() {
    this.crowdCanvas = document.createElement('canvas');
    this.crowdCanvas.width = 960;
    this.crowdCanvas.height = 240;
    this.buildCrowdTexture();
  }

  /** Pre-bake packed PS1-era low-res cheering crowd with retro wrestling signs */
  private buildCrowdTexture(): void {
    if (this.crowdBuilt) return;
    const c = this.crowdCanvas;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, c.width, c.height);

    // Deterministic pseudo-random for crisp consistent crowd
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const shirtColors = [
      '#1e3a8a', '#1d4ed8', '#0f172a', '#334155', '#b91c1c',
      '#e2e8f0', '#0284c7', '#475569', '#ca8a04', '#7f1d1d',
      '#1e293b', '#3b82f6', '#f8fafc', '#9a3412',
    ];
    const skinTones = ['#d4a373', '#c68652', '#e5b898', '#8d5524', '#f1c29b'];

    // Draw 11 tiered stadium rows from back (top) to front (bottom)
    const rows = 11;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const yBase = 16 + t * 212;
      const spacing = 8.5 + t * 6.5;
      const headR = 2.6 + t * 2.1;
      const bodyW = 6.2 + t * 5.2;
      const bodyH = 7.5 + t * 7;
      // Bleacher riser shadow band
      ctx.fillStyle = `rgba(6, 14, 36, ${0.42 + (1 - t) * 0.35})`;
      ctx.fillRect(0, yBase - 3, c.width, bodyH + 8);

      for (let x = -10; x < c.width + 10; x += spacing * (0.85 + rand() * 0.3)) {
        const jx = x + (rand() - 0.5) * 3;
        const jy = yBase + (rand() - 0.5) * 3;
        // Darken far rows into stadium cobalt atmosphere
        ctx.globalAlpha = 0.45 + t * 0.52;
        ctx.fillStyle = shirtColors[(rand() * shirtColors.length) | 0];
        ctx.fillRect(jx - bodyW * 0.5, jy, bodyW, bodyH);

        // Occasional raised cheering arms
        if (rand() < 0.24) {
          ctx.fillStyle = skinTones[(rand() * skinTones.length) | 0];
          ctx.fillRect(jx - bodyW * 0.55, jy - headR * 2.4, 2 + t, headR * 2.5);
          if (rand() < 0.65) {
            ctx.fillRect(jx + bodyW * 0.35, jy - headR * 2.4, 2 + t, headR * 2.5);
          }
        }

        // Head
        ctx.fillStyle = skinTones[(rand() * skinTones.length) | 0];
        ctx.beginPath();
        ctx.arc(jx, jy - headR * 0.7, headR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Iconic Attitude-Era fan-held neon/posterboard wrestling signs!
    const signs = [
      { txt: 'SLAM!', bg: '#facc15', fg: '#0f172a' },
      { txt: 'OH YEAH', bg: '#f8fafc', fg: '#0284c7' },
      { txt: '3-COUNT', bg: '#38bdf8', fg: '#091536' },
      { txt: 'DROP EM', bg: '#ef4444', fg: '#ffffff' },
      { txt: '1 - 2 - 3', bg: '#fde047', fg: '#1e1b4b' },
      { txt: 'BOOOO!', bg: '#f1f5f9', fg: '#b91c1c' },
      { txt: '32-BIT!', bg: '#22d3ee', fg: '#091536' },
      { txt: 'TITLE!', bg: '#fbbf24', fg: '#0f172a' },
      { txt: 'WHOA!', bg: '#ffffff', fg: '#0f172a' },
      { txt: 'CHAIR!', bg: '#fb923c', fg: '#0f172a' },
    ];
    ctx.globalAlpha = 0.92;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 20; i++) {
      const sign = signs[i % signs.length];
      // Leave clear space right in front of the center Titantron entrance ramp
      let sx = 30 + rand() * (c.width - 60);
      if (sx > 395 && sx < 565 && rand() < 0.75) {
        sx = sx < 480 ? sx - 170 : sx + 170;
      }
      const sy = 56 + rand() * 145;
      const scale = 0.72 + ((sy - 56) / 145) * 0.52;
      const w = 44 * scale;
      const h = 18 * scale;
      const rot = (rand() - 0.5) * 0.28;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.fillStyle = sign.bg;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
      ctx.fillStyle = sign.fg;
      ctx.font = `900 ${Math.round(9 * scale)}px Impact, Arial Black, sans-serif`;
      ctx.fillText(sign.txt, 0, 1);
      ctx.restore();
    }

    ctx.globalAlpha = 1;
    this.crowdBuilt = true;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scene: RenderScene
  ): void {
    const cam = buildCameraBasis(scene.camera, width, height);

    // 1. Arena backdrop dome, lighting truss, oval Titantron, and packed crowd
    this.drawArenaBackdrop(ctx, width, height, cam, scene);

    // 2. Popping white stadium camera flashes in the crowd
    this.drawCameraFlashes(ctx, width, height, scene.flashes);

    // 3. Sweeping volumetric overhead spotlight beams (behind ring foreground)
    this.drawSpotlights(ctx, width, height, scene);

    // 4. 3D Ring structure: ringside floor, steel steps, apron skirt, canvas mat
    this.drawRingBase(ctx, cam, scene);

    // 5. Ground contact shadows, tactical player/CPU indicator rings & mat decals
    this.drawGroundIndicators(ctx, cam, scene);

    // 6. Back (north) ring ropes & back corner posts/turnbuckles
    this.drawCornerPost(ctx, cam, -RING_HALF, -RING_HALF, scene.matBounce);
    this.drawCornerPost(ctx, cam, RING_HALF, -RING_HALF, scene.matBounce);
    this.drawRopeSide(ctx, cam, 0, scene.ropes[0], scene.matBounce, 0.96);

    // Side ropes (west & east)
    this.drawRopeSide(ctx, cam, 2, scene.ropes[2], scene.matBounce, 0.92);
    this.drawRopeSide(ctx, cam, 3, scene.ropes[3], scene.matBounce, 0.92);

    // 7. Build & depth-sort PS1 Ordering-Table polygons (wrestlers, ref, chair)
    this.polys.length = 0;
    const sk0 = solveWrestlerPose(scene.wrestlers[0], scene.matBounce);
    const sk1 = solveWrestlerPose(scene.wrestlers[1], scene.matBounce);
    const skRef = solveRefereePose(scene.referee, scene.matBounce);

    emitWrestlerPolys(this.polys, cam, scene.wrestlers[0], sk0);
    emitWrestlerPolys(this.polys, cam, scene.wrestlers[1], sk1);
    emitRefereePolys(this.polys, cam, skRef);
    emitLooseChairPolys(this.polys, cam, scene.chair, scene.matBounce);

    // Painter's algorithm back-to-front sort (authentic PS1 GTE Ordering Table!)
    this.polys.sort((a, b) => b.depth - a.depth);
    for (let i = 0; i < this.polys.length; i++) {
      const poly = this.polys[i];
      const pts = poly.pts;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.closePath();
      ctx.fillStyle = poly.fill;
      ctx.fill();
      if (poly.stroke) {
        ctx.strokeStyle = poly.stroke;
        ctx.lineWidth = poly.lineWidth ?? 1;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    }

    // 8. Smear arcs & expanding 3D mat shockwaves / particles
    this.drawSmears(ctx, cam, scene.smears);
    this.drawParticles(ctx, cam, scene.particles);

    // 9. Front (south) corner posts & sleek translucent front ropes (never obscures fighters!)
    this.drawRopeSide(ctx, cam, 1, scene.ropes[1], scene.matBounce, 0.56);
    this.drawCornerPost(ctx, cam, -RING_HALF, RING_HALF, scene.matBounce);
    this.drawCornerPost(ctx, cam, RING_HALF, RING_HALF, scene.matBounce);

    // 10. Crisp world-space cues (PIN! arrow over downed foe, tiny overhead counter ring)
    this.drawWorldCues(ctx, cam, scene);

    // 11. Finisher dramatic speedlines & impact flash tint
    if (scene.finisherFx > 0.01) {
      this.drawFinisherSpeedlines(ctx, width, height, scene.finisherFx, scene.time);
    }
    if (scene.screenFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.68, scene.screenFlash);
      ctx.fillStyle = scene.screenFlashColor;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // 12. Floating skewed metallic arcade callouts
    this.drawCallouts(ctx, width, height, cam, scene.callouts);

    // 13. Giant slanted 1! / 2! / 3! broadcast pin-count stamp
    if (scene.pinActive && scene.pinCount > 0) {
      this.drawPinCountStamp(ctx, width, height, scene);
    }

    // 14. Subtle broadcast vignette & ultra-crisp CRT sheen
    this.drawBroadcastFinish(ctx, width, height);
  }

  private drawArenaBackdrop(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    cam: CameraBasis,
    scene: RenderScene
  ): void {
    // Horizon reference from far back of ring
    const horizonPt = projectPoint(cam, { x: 0, y: 0.4, z: -12 });
    const horizonY = horizonPt.visible ? clamp(horizonPt.y, height * 0.25, height * 0.62) : height * 0.42;
    const panX = -scene.camera.lookX * 18;

    // Rich Thursday-Night royal-cobalt & deep steel arena dome gradient
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#07112b');
    sky.addColorStop(0.28, '#0d2259');
    sky.addColorStop(0.52, '#13337d');
    sky.addColorStop(0.68, '#0b1c45');
    sky.addColorStop(1, '#050c20');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Overhead steel arena truss beams & glowing stage lamps
    const trussY = Math.max(18, horizonY * 0.22);
    ctx.strokeStyle = 'rgba(120, 175, 255, 0.26)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, trussY);
    ctx.lineTo(width, trussY);
    ctx.moveTo(0, trussY + 14);
    ctx.lineTo(width, trussY + 14);
    for (let x = ((panX * 0.4) % 48) - 48; x < width + 48; x += 48) {
      ctx.moveTo(x, trussY);
      ctx.lineTo(x + 24, trussY + 14);
      ctx.lineTo(x + 48, trussY);
    }
    ctx.stroke();

    // Glowing overhead rig floodlights
    const lampCount = 7;
    for (let i = 0; i < lampCount; i++) {
      const lx = width * (0.1 + (i / (lampCount - 1)) * 0.8) + panX * 0.35;
      const ly = trussY + 12;
      const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 26);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.3, '#bae6fd');
      g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, 26, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw packed animated crowd bleachers bouncing slightly with crowd hype!
    const bounce = Math.abs(Math.sin(scene.time * (5 + scene.hype * 9))) * (1.8 + scene.hype * 4.5);
    const crowdH = Math.max(120, height * 0.34);
    const crowdTop = horizonY - crowdH * 0.56 - bounce;
    const drawW = Math.max(width * 1.18, 960);
    const drawX = (width - drawW) * 0.5 + panX * 0.55;
    ctx.drawImage(this.crowdCanvas, drawX, crowdTop, drawW, crowdH);

    // Electric royal-blue LED ribbon board separating lower & upper arena tiers
    const ribY = crowdTop + crowdH * 0.38;
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, ribY, width, 5);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.7)';
    ctx.fillRect(0, ribY + 1, width, 1.5);

    // Classic PS1 SmackDown! metallic OVALTRON Titantron centered on the far stage!
    const tronX = width * 0.5 + panX * 0.65;
    const tronY = horizonY - Math.min(height * 0.125, 82);
    const tronRx = clamp(width * 0.135, 68, 152);
    const tronRy = clamp(height * 0.088, 38, 66);

    ctx.save();
    ctx.translate(tronX, tronY);

    // Metallic chevron side wing pylons flanking the ovaltron
    ctx.fillStyle = '#1e3a8a';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * (tronRx + 4), -tronRy * 0.72);
      ctx.lineTo(dir * (tronRx + 36), -tronRy * 1.02);
      ctx.lineTo(dir * (tronRx + 46), tronRy * 0.85);
      ctx.lineTo(dir * (tronRx + 4), tronRy * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing light strip inside pylon
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(dir > 0 ? tronRx + 16 : -tronRx - 22, -tronRy * 0.55, 6, tronRy * 1.1);
      ctx.fillStyle = '#1e3a8a';
    }

    // Outer chrome bezel oval
    const bezelGrad = ctx.createLinearGradient(0, -tronRy, 0, tronRy);
    bezelGrad.addColorStop(0, '#e2e8f0');
    bezelGrad.addColorStop(0.45, '#38bdf8');
    bezelGrad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = bezelGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, tronRx + 9, tronRy + 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Inner glowing video screen
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, tronRx, tronRy, 0, 0, Math.PI * 2);
    ctx.clip();

    const scrGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, tronRx);
    if (scene.finisherFx > 0.1) {
      scrGrad.addColorStop(0, '#fef08a');
      scrGrad.addColorStop(0.5, '#0284c7');
      scrGrad.addColorStop(1, '#091536');
    } else {
      scrGrad.addColorStop(0, '#0ea5e9');
      scrGrad.addColorStop(0.55, '#1d4ed8');
      scrGrad.addColorStop(1, '#091536');
    }
    ctx.fillStyle = scrGrad;
    ctx.fillRect(-tronRx, -tronRy, tronRx * 2, tronRy * 2);

    // Animated pulsing equalizer bars inside Titantron
    const bars = 14;
    const bw = (tronRx * 2) / bars;
    ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
    for (let i = 0; i < bars; i++) {
      const bh =
        (0.28 +
          0.55 *
            Math.abs(Math.sin(scene.time * (5.5 + scene.hype * 6) + i * 0.7)) *
            (0.6 + scene.hype * 0.5)) *
        tronRy *
        1.7;
      ctx.fillRect(-tronRx + i * bw + 2, tronRy - bh, bw - 4, bh);
    }

    // Crisp Titantron broadcast headline
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.max(12, Math.round(tronRx * 0.22));
    ctx.font = `italic 900 ${fontSize}px "Russo One", Impact, Arial Black, sans-serif`;
    ctx.shadowColor = '#020617';
    ctx.shadowBlur = 6;
    ctx.fillText(scene.titantronText, 0, -fontSize * 0.22);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fde047';
    ctx.font = `700 ${Math.max(8, Math.round(fontSize * 0.44))}px "Chakra Petch", sans-serif`;
    ctx.fillText(scene.titantronSub, 0, fontSize * 0.56);

    ctx.restore();
    ctx.restore();

    // Dark padded ringside arena floor below crowd
    const floorTop = horizonY + crowdH * 0.3;
    const floorGrad = ctx.createLinearGradient(0, floorTop, 0, height);
    floorGrad.addColorStop(0, '#0a1633');
    floorGrad.addColorStop(0.5, '#0f224f');
    floorGrad.addColorStop(1, '#060d21');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorTop, width, height - floorTop);

    // Padded barricade top wall with crisp royal-blue arena stripe
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, floorTop - 6, width, 12);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, floorTop - 2, width, 3);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, floorTop - 6, width, 1.5);

    // Glowing steel entrance walkway ramp leading cleanly from Ovaltron to the ring
    const rampTopL = projectPoint(cam, { x: -1.65, y: -0.95, z: -13.5 });
    const rampTopR = projectPoint(cam, { x: 1.65, y: -0.95, z: -13.5 });
    const rampBotL = projectPoint(cam, { x: -2.1, y: -1.25, z: -RING_HALF - 0.3 });
    const rampBotR = projectPoint(cam, { x: 2.1, y: -1.25, z: -RING_HALF - 0.3 });
    if (rampTopL.visible && rampBotL.visible) {
      const rampGrad = ctx.createLinearGradient(0, rampTopL.y, 0, rampBotL.y);
      rampGrad.addColorStop(0, '#334155');
      rampGrad.addColorStop(1, '#1e293b');
      ctx.fillStyle = rampGrad;
      const rTopY = Math.max(floorTop - 6, rampTopL.y);
      ctx.beginPath();
      ctx.moveTo(rampTopL.x, rTopY);
      ctx.lineTo(rampTopR.x, rTopY);
      ctx.lineTo(rampBotR.x, rampBotR.y);
      ctx.lineTo(rampBotL.x, rampBotL.y);
      ctx.closePath();
      ctx.fill();
      // Glowing cyan ramp side rails
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(rampTopL.x, rTopY);
      ctx.lineTo(rampBotL.x, rampBotL.y);
      ctx.moveTo(rampTopR.x, rTopY);
      ctx.lineTo(rampBotR.x, rampBotR.y);
      ctx.stroke();
    }
  }

  private drawCameraFlashes(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    flashes: CameraFlash[]
  ): void {
    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i];
      const a = clamp(f.life / f.maxLife, 0, 1);
      const x = f.nx * width;
      const y = f.ny * height;
      const r = f.size * (0.6 + (1 - a) * 0.8);
      ctx.save();
      ctx.globalAlpha = a * a * 0.95;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      // Crisp 4-point broadcast lens-flash star
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r);
      ctx.lineTo(x, y + r);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawSpotlights(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scene: RenderScene
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const beams = [
      { ox: 0.18, phase: 0.0, col: 'rgba(56, 189, 248, 0.09)' },
      { ox: 0.5, phase: 1.7, col: 'rgba(186, 230, 253, 0.08)' },
      { ox: 0.82, phase: 3.1, col: 'rgba(56, 189, 248, 0.09)' },
    ];
    for (const b of beams) {
      const sway = Math.sin(scene.time * 0.95 + b.phase) * width * 0.14;
      const topX = width * b.ox;
      const botX = width * 0.5 + sway;
      const grad = ctx.createLinearGradient(topX, 0, botX, height * 0.72);
      grad.addColorStop(0, b.col);
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(topX - 18, 0);
      ctx.lineTo(topX + 18, 0);
      ctx.lineTo(botX + width * 0.13, height * 0.76);
      ctx.lineTo(botX - width * 0.13, height * 0.76);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRingBase(
    ctx: CanvasRenderingContext2D,
    cam: CameraBasis,
    scene: RenderScene
  ): void {
    const H = RING_HALF + 0.36; // Outer apron edge
    const M = RING_HALF - 0.12; // Inner canvas border
    const yTop = scene.matBounce;
    const yFloor = -1.25;

    const proj = (x: number, y: number, z: number) => projectPoint(cam, { x, y, z });

    // Grounded protective blue ringside floor apron mat around the ring
    const P = H + 1.05;
    const pNW = proj(-P, yFloor, -P);
    const pNE = proj(P, yFloor, -P);
    const pSE = proj(P, yFloor, P);
    const pSW = proj(-P, yFloor, P);
    this.fillQuad(ctx, pNW, pNE, pSE, pSW, '#0f2557', '#1d4ed8', 2);

    // Drop shadow directly underneath ring skirt
    const tNW = proj(-H, yTop, -H);
    const tNE = proj(H, yTop, -H);
    const tSE = proj(H, yTop, H);
    const tSW = proj(-H, yTop, H);

    const bNW = proj(-H, yFloor, -H);
    const bNE = proj(H, yFloor, -H);
    const bSE = proj(H, yFloor, H);
    const bSW = proj(-H, yFloor, H);

    // Side apron skirts (draw strictly when camera sees outward normal of that skirt)
    if (cam.pos.x < -H + 0.05) {
      this.fillQuad(ctx, tNW, tSW, bSW, bNW, '#0d2666', '#06112e', 2);
      const sA = proj(-H, yTop - 0.56, -H);
      const sB = proj(-H, yTop - 0.56, H);
      const sC = proj(-H, yTop - 0.7, H);
      const sD = proj(-H, yTop - 0.7, -H);
      this.fillQuad(ctx, sA, sB, sC, sD, '#2563eb');
    }
    if (cam.pos.x > H - 0.05) {
      this.fillQuad(ctx, tNE, tSE, bSE, bNE, '#0a1f54', '#06112e', 2);
      const sA = proj(H, yTop - 0.56, -H);
      const sB = proj(H, yTop - 0.56, H);
      const sC = proj(H, yTop - 0.7, H);
      const sD = proj(H, yTop - 0.7, -H);
      this.fillQuad(ctx, sA, sB, sC, sD, '#1d4ed8');
    }

    // Front (South) Royal-Cobalt SLAMDOWN! Apron Skirt
    const apronGrad = ctx.createLinearGradient(0, tSW.y, 0, bSW.y);
    apronGrad.addColorStop(0, '#1e40af');
    apronGrad.addColorStop(0.48, '#172554');
    apronGrad.addColorStop(1, '#0a1333');
    this.fillQuad(ctx, tSW, tSE, bSE, bSW, apronGrad, '#38bdf8', 2.2);

    // Glowing diagonal hazard-blue broadcast bars across front apron
    const midY1 = yTop - 0.24;
    const midY2 = yTop - 0.34;
    this.fillQuad(
      ctx,
      proj(-H, midY1, H),
      proj(H, midY1, H),
      proj(H, midY2, H),
      proj(-H, midY2, H),
      '#38bdf8'
    );
    const botY1 = yTop - 0.96;
    const botY2 = yTop - 1.04;
    this.fillQuad(
      ctx,
      proj(-H, botY1, H),
      proj(H, botY1, H),
      proj(H, botY2, H),
      proj(-H, botY2, H),
      '#facc15'
    );

    // Bold front apron SLAMDOWN! logo stamp
    const apronMid = proj(0, yTop - 0.65, H);
    if (apronMid.visible) {
      const span = Math.abs(tSE.x - tSW.x);
      const fs = clamp(span * 0.055, 11, 28);
      ctx.save();
      ctx.translate(apronMid.x, apronMid.y);
      ctx.fillStyle = '#ffffff';
      ctx.font = `italic 900 ${fs}px "Russo One", Impact, Arial Black, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = '#020617';
      ctx.shadowBlur = 4;
      ctx.fillText("SLAMDOWN! '00", 0, 0);
      ctx.restore();
    }

    // Metallic corner steel steps near front-left and back-right corners
    this.drawSteelSteps(ctx, cam, -H - 0.02, 2.55, -1, yFloor);
    this.drawSteelSteps(ctx, cam, H + 0.02, -2.55, 1, yFloor);

    // Outer Royal-Blue Ring Apron Top Rim
    this.fillQuad(ctx, tNW, tNE, tSE, tSW, '#1d4ed8', '#60a5fa', 2);

    // Inner Bright Warm-Canvas Wrestling Mat (high figure-ground contrast!)
    const mNW = proj(-M, yTop, -M);
    const mNE = proj(M, yTop, -M);
    const mSE = proj(M, yTop, M);
    const mSW = proj(-M, yTop, M);
    const matCenter = proj(0, yTop, 0);
    const matGrad = ctx.createRadialGradient(
      matCenter.x,
      matCenter.y,
      10,
      matCenter.x,
      matCenter.y,
      Math.max(200, Math.abs(mSE.x - mSW.x) * 0.68)
    );
    matGrad.addColorStop(0, '#f4f6fa');
    matGrad.addColorStop(0.55, '#dfe5ee');
    matGrad.addColorStop(1, '#bcc7d6');
    this.fillQuad(ctx, mNW, mNE, mSE, mSW, matGrad, '#94a3b8', 2);

    // Crisp subtle canvas tape seam lines & slight broadcast wear lines
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
    ctx.lineWidth = 1.2;
    for (const s of [-2.4, -0.8, 0.8, 2.4]) {
      const a = proj(s, yTop, -M);
      const b = proj(s, yTop, M);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Center-ring painted SLAMDOWN! geometric diamond/chevron mat decal
    const dN = proj(0, yTop, -1.65);
    const dE = proj(2.25, yTop, 0);
    const dS = proj(0, yTop, 1.65);
    const dW = proj(-2.25, yTop, 0);
    ctx.save();
    ctx.globalAlpha = 0.16;
    this.fillQuad(ctx, dN, dE, dS, dW, '#1d4ed8', '#0284c7', 3);
    const iN = proj(0, yTop, -1.05);
    const iE = proj(1.42, yTop, 0);
    const iS = proj(0, yTop, 1.05);
    const iW = proj(-1.42, yTop, 0);
    this.fillQuad(ctx, iN, iE, iS, iW, '#facc15');
    ctx.restore();

    // Subtle crisp mat bounce highlight line on front edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tSW.x, tSW.y);
    ctx.lineTo(tSE.x, tSE.y);
    ctx.stroke();
  }

  private drawSteelSteps(
    ctx: CanvasRenderingContext2D,
    cam: CameraBasis,
    edgeX: number,
    zCenter: number,
    dir: -1 | 1,
    yFloor: number
  ): void {
    const w = 0.58;
    const d = 0.72;
    for (let step = 0; step < 2; step++) {
      const yTop = yFloor + 0.42 + step * 0.34;
      const x0 = edgeX;
      const x1 = edgeX + dir * (w + (1 - step) * 0.24);
      const z0 = zCenter - d * 0.5;
      const z1 = zCenter + d * 0.5;
      const a = projectPoint(cam, { x: x0, y: yTop, z: z0 });
      const b = projectPoint(cam, { x: x1, y: yTop, z: z0 });
      const c = projectPoint(cam, { x: x1, y: yTop, z: z1 });
      const e = projectPoint(cam, { x: x0, y: yTop, z: z1 });
      const cBot = projectPoint(cam, { x: x1, y: yFloor, z: z1 });
      const eBot = projectPoint(cam, { x: x0, y: yFloor, z: z1 });
      this.fillQuad(ctx, a, b, c, e, '#94a3b8', '#334155', 1.2);
      this.fillQuad(ctx, e, c, cBot, eBot, '#64748b', '#1e293b', 1.2);
    }
  }

  private drawCornerPost(
    ctx: CanvasRenderingContext2D,
    cam: CameraBasis,
    px: number,
    pz: number,
    matBounce: number
  ): void {
    const outX = px + Math.sign(px) * 0.24;
    const outZ = pz + Math.sign(pz) * 0.24;
    const bot = projectPoint(cam, { x: outX, y: -1.25, z: outZ });
    const top = projectPoint(cam, { x: outX, y: 2.05 + matBounce, z: outZ });
    if (!bot.visible || !top.visible) return;
    const postW = clamp(top.scale * 0.17, 5, 16);

    // Metallic cobalt/chrome ring post
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = postW + 2.5;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(bot.x, bot.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();

    const grad = ctx.createLinearGradient(top.x - postW, 0, top.x + postW, 0);
    grad.addColorStop(0, '#1e3a8a');
    grad.addColorStop(0.45, '#e2e8f0');
    grad.addColorStop(1, '#1d4ed8');
    ctx.strokeStyle = grad;
    ctx.lineWidth = postW;
    ctx.beginPath();
    ctx.moveTo(bot.x, bot.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();

    // 3 cushioned corner turnbuckle pads pointing inward
    const inX = px - Math.sign(px) * 0.08;
    const inZ = pz - Math.sign(pz) * 0.08;
    for (let i = 0; i < 3; i++) {
      const ry = ROPE_HEIGHTS[i] + matBounce;
      const pA = projectPoint(cam, { x: outX, y: ry, z: outZ });
      const pB = projectPoint(cam, { x: inX, y: ry, z: inZ });
      if (!pA.visible || !pB.visible) continue;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = clamp(pB.scale * 0.14, 4, 12);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();

      ctx.strokeStyle = i === 1 ? '#facc15' : '#0284c7';
      ctx.lineWidth = clamp(pB.scale * 0.1, 3, 9);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  private drawRopeSide(
    ctx: CanvasRenderingContext2D,
    cam: CameraBasis,
    side: 0 | 1 | 2 | 3, // 0=N, 1=S, 2=W, 3=E
    rope: RopeState,
    matBounce: number,
    alpha: number
  ): void {
    const R = RING_HALF - 0.04;
    ctx.save();
    ctx.globalAlpha = alpha;

    for (let i = 0; i < 3; i++) {
      const y = ROPE_HEIGHTS[i] + matBounce;
      let a: Vec3;
      let b: Vec3;
      let mid: Vec3;
      const bow = rope.deflect * (i === 1 ? 1.15 : 0.9);
      const hp = rope.hitPos * R * 0.72;

      if (side === 0) {
        a = { x: -R, y, z: -R };
        b = { x: R, y, z: -R };
        mid = { x: hp, y, z: -R - bow };
      } else if (side === 1) {
        a = { x: -R, y, z: R };
        b = { x: R, y, z: R };
        mid = { x: hp, y, z: R + bow };
      } else if (side === 2) {
        a = { x: -R, y, z: -R };
        b = { x: -R, y, z: R };
        mid = { x: -R - bow, y, z: hp };
      } else {
        a = { x: R, y, z: -R };
        b = { x: R, y, z: R };
        mid = { x: R + bow, y, z: hp };
      }

      const pa = projectPoint(cam, a);
      const pb = projectPoint(cam, b);
      const pm = projectPoint(cam, mid);
      if (!pa.visible || !pb.visible || !pm.visible) continue;

      const thick = clamp(pm.scale * 0.042, 2.2, 5.2);
      // Crisp dark rope casing outline
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = thick + 1.8;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.quadraticCurveTo(pm.x, pm.y, pb.x, pb.y);
      ctx.stroke();

      // Rope tape color
      ctx.strokeStyle = ROPE_COLORS[i];
      ctx.lineWidth = thick;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.quadraticCurveTo(pm.x, pm.y, pb.x, pb.y);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawGroundIndicators(
    ctx: CanvasRenderingContext2D,
    cam: CameraBasis,
    scene: RenderScene
  ): void {
    const yMat = scene.matBounce + 0.015;

    // Referee shadow
    this.drawMatEllipse(ctx, cam, scene.referee.x, yMat, scene.referee.z, 0.48, 'rgba(15,23,42,0.28)');

    // Loose steel chair shadow & subtle gleaming glint ring
    if (scene.chair.active && scene.chair.carrier === null) {
      const shR = clamp(0.46 - scene.chair.y * 0.1, 0.2, 0.46);
      this.drawMatEllipse(ctx, cam, scene.chair.x, yMat, scene.chair.z, shR, 'rgba(15,23,42,0.32)');
      const pulse = 0.52 + Math.sin(scene.time * 7) * 0.08;
      this.drawMatRing(
        ctx,
        cam,
        scene.chair.x,
        yMat,
        scene.chair.z,
        pulse,
        'rgba(250, 204, 21, 0.78)',
        2.5
      );
    }

    // Wrestler shadows & tactical arcade indicator rings
    for (const w of scene.wrestlers) {
      const isDown = w.action === 'down' || w.action === 'pinned' || w.action === 'knockdown';
      const airScale = clamp(1 - w.y * 0.18, 0.48, 1);
      const rad = (isDown ? 0.85 : 0.62) * airScale;
      this.drawMatEllipse(ctx, cam, w.x, yMat, w.z, rad, 'rgba(15, 23, 42, 0.36)');

      if (!scene.isTitle) {
        if (w.slot === 0) {
          const hasFin = w.finishers > 0;
          const pulse = hasFin ? 0.78 + Math.sin(scene.time * 12) * 0.1 : 0.72;
          const col = hasFin
            ? 'rgba(250, 204, 21, 0.92)'
            : w.counterWindow > 0
              ? 'rgba(56, 189, 248, 1)'
              : 'rgba(14, 165, 233, 0.78)';
          this.drawMatRing(ctx, cam, w.x, yMat, w.z, pulse, col, hasFin ? 4 : 3);
        } else {
          const col = scene.p2Pinnable
            ? `rgba(239, 68, 68, ${0.55 + Math.abs(Math.sin(scene.time * 10)) * 0.45})`
            : 'rgba(239, 68, 68, 0.45)';
          this.drawMatRing(
            ctx,
            cam,
            w.x,
            yMat,
            w.z,
            scene.p2Pinnable ? 0.88 + Math.sin(scene.time * 10) * 0.12 : 0.68,
            col,
            scene.p2Pinnable ? 4 : 2.2
          );
        }
      }
    }
  }

  private drawMatEllipse(
    ctx: CanvasRenderingContext2D,
    cam: CameraBasis,
    x: number,
    y: number,
    z: number,
    radius: number,
    fill: string
  ): void {
    const c = projectPoint(cam, { x, y, z });
    if (!c.visible) return;
    const rx = projectPoint(cam, { x: x + radius, y, z });
    const rz = projectPoint(cam, { x, y, z: z + radius });
    const radX = Math.max(4, Math.abs(rx.x - c.x));
    const radY = Math.max(2, Math.abs(rz.y - c.y));
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, radX, radY, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawMatRing(
    ctx: CanvasRenderingContext2D,
    cam: CameraBasis,
    x: number,
    y: number,
    z: number,
    radius: number,
    stroke: string,
    lineWidth: number
  ): void {
    const c = projectPoint(cam, { x, y, z });
    if (!c.visible) return;
    const rx = projectPoint(cam, { x: x + radius, y, z });
    const rz = projectPoint(cam, { x, y, z: z + radius });
    const radX = Math.max(6, Math.abs(rx.x - c.x));
    const radY = Math.max(3, Math.abs(rz.y - c.y));
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, radX, radY, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawSmears(ctx: CanvasRenderingContext2D, cam: CameraBasis, smears: SmearArc[]): void {
    for (const s of smears) {
      const a = clamp(s.life / s.maxLife, 0, 1);
      const p = projectPoint(cam, { x: s.x, y: s.y, z: s.z });
      if (!p.visible) continue;
      const r = s.radius * p.scale;
      ctx.save();
      ctx.translate(p.x, p.y);
      const facingLeft = Math.cos(s.facing) < 0;
      if (facingLeft) ctx.scale(-1, 1);
      ctx.rotate(s.tilt);
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(4, r * 0.28 * a);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (s.flip) {
        ctx.arc(0, 0, r, 0.25 * Math.PI, -0.55 * Math.PI, true);
      } else {
        ctx.arc(0, 0, r, -0.55 * Math.PI, 0.28 * Math.PI, false);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, cam: CameraBasis, particles: Particle[]): void {
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const t = 1 - clamp(pt.life / pt.maxLife, 0, 1);
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      const p = projectPoint(cam, { x: pt.x, y: pt.y, z: pt.z });
      if (!p.visible) continue;
      const sz = (pt.size + (pt.endSize - pt.size) * t) * p.scale * 0.14;
      if (sz < 0.5) continue;

      ctx.save();
      if (pt.kind === 'ring') {
        const radX = (pt.size + (pt.endSize - pt.size) * t) * p.scale * 0.45;
        ctx.globalAlpha = alpha * 0.78;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(2, 7 * alpha);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, radX, radX * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'dust') {
        ctx.globalAlpha = alpha * 0.52;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'star') {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(t * 2.2);
        ctx.beginPath();
        const spikes = 6;
        for (let k = 0; k < spikes * 2; k++) {
          const rad = k % 2 === 0 ? sz * 1.45 : sz * 0.45;
          const ang = (k / (spikes * 2)) * Math.PI * 2;
          if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
      } else if (pt.kind === 'pyro' || pt.kind === 'spark') {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(2, sz * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - pt.vx * 2.2, p.y + pt.vy * 2.2);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.2, sz * 0.28), 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'shard') {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(t * 9);
        ctx.fillRect(-sz * 0.6, -sz * 0.35, sz * 1.2, sz * 0.7);
      } else {
        // Sweat drop
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.5, sz * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawWorldCues(
    ctx: CanvasRenderingContext2D,
    cam: CameraBasis,
    scene: RenderScene
  ): void {
    if (scene.isTitle) return;
    const [p1, p2] = scene.wrestlers;

    // Minimal crisp "P1" chevron indicator over player
    const p1Head = projectPoint(cam, {
      x: p1.x,
      y: p1.y + 2.72 * p1.def.style.heightScale + scene.matBounce,
      z: p1.z,
    });
    if (p1Head.visible && p1.action !== 'pinned') {
      const bob = Math.sin(scene.time * 7) * 3;
      const col = p1.finishers > 0 ? '#facc15' : '#38bdf8';
      ctx.save();
      ctx.translate(p1Head.x, p1Head.y + bob);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#091536';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.lineTo(-8, -5);
      ctx.lineTo(8, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Pulsing golden PIN! prompt directly above downed opponent when pinnable
    if (scene.p2Pinnable && p2.action === 'down' && !scene.pinActive) {
      const p2Top = projectPoint(cam, { x: p2.x, y: 1.05 + scene.matBounce, z: p2.z });
      if (p2Top.visible) {
        const pulse = 1 + Math.sin(scene.time * 13) * 0.1;
        const bob = Math.sin(scene.time * 9) * 5;
        ctx.save();
        ctx.translate(p2Top.x, p2Top.y - 24 + bob);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#091536';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 22);
        ctx.lineTo(-10, 10);
        ctx.lineTo(10, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.font = 'italic 900 18px "Russo One", Impact, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.strokeText('PIN!', 0, 7);
        ctx.fillText('PIN!', 0, 7);
        ctx.restore();
      }
    }

    // Subtle "GRAB" glint above loose steel chair when player is nearby
    if (scene.chair.active && scene.chair.carrier === null && !p1.hasChair) {
      const dist = Math.hypot(p1.x - scene.chair.x, p1.z - scene.chair.z);
      if (dist < 2.2) {
        const cp = projectPoint(cam, { x: scene.chair.x, y: 0.72 + scene.matBounce, z: scene.chair.z });
        if (cp.visible) {
          ctx.save();
          ctx.translate(cp.x, cp.y + Math.sin(scene.time * 10) * 3);
          ctx.font = 'italic 900 13px "Chakra Petch", sans-serif';
          ctx.textAlign = 'center';
          ctx.strokeStyle = '#091536';
          ctx.lineWidth = 3;
          ctx.strokeText('CHAIR', 0, 0);
          ctx.fillStyle = '#fde047';
          ctx.fillText('CHAIR', 0, 0);
          ctx.restore();
        }
      }
    }

    // Radial KICK OUT! mash meter if player is currently pinned
    if (scene.pinActive && !scene.pinByPlayer && p1.action === 'pinned') {
      const pp = projectPoint(cam, { x: p1.x, y: 1.25, z: p1.z });
      if (pp.visible) {
        const r = 34;
        ctx.save();
        ctx.translate(pp.x, pp.y - 26);
        ctx.fillStyle = 'rgba(7, 17, 46, 0.88)';
        ctx.beginPath();
        ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, r - 2, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * clamp(p1.kickoutMeter, 0, 1));
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'italic 900 13px "Russo One", Impact, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('MASH!', 0, 0);
        ctx.restore();
      }
    }
  }

  private drawFinisherSpeedlines(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    fx: number,
    time: number
  ): void {
    ctx.save();
    // Electric-cobalt dramatic broadcast vignette wash
    const cx = width * 0.5;
    const cy = height * 0.5;
    const maxR = Math.hypot(cx, cy);
    const g = ctx.createRadialGradient(cx, cy, maxR * 0.25, cx, cy, maxR);
    g.addColorStop(0, 'rgba(2, 132, 199, 0)');
    g.addColorStop(1, `rgba(7, 30, 94, ${fx * 0.72})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    // Classic anime/PS1 radial action speedlines
    ctx.translate(cx, cy);
    ctx.globalAlpha = fx * 0.65;
    const lines = 28;
    for (let i = 0; i < lines; i++) {
      const ang = (i / lines) * Math.PI * 2 + Math.sin(time * 30 + i) * 0.04;
      const r0 = maxR * (0.34 + ((i * 37) % 10) * 0.025);
      const r1 = maxR * 1.08;
      ctx.strokeStyle = i % 3 === 0 ? '#facc15' : '#38bdf8';
      ctx.lineWidth = i % 2 === 0 ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCallouts(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    cam: CameraBasis,
    callouts: Callout[]
  ): void {
    for (const c of callouts) {
      const a = clamp(c.life / (c.maxLife * 0.35), 0, 1);
      const age = 1 - clamp(c.life / c.maxLife, 0, 1);
      const pop = age < 0.14 ? 0.5 + (age / 0.14) * 0.7 : 1.2 - Math.min(0.2, (age - 0.14) * 0.8);
      let sx: number;
      let sy: number;
      if (c.screenSpace) {
        sx = c.worldX * width;
        sy = c.worldY * height;
      } else {
        const p = projectPoint(cam, { x: c.worldX, y: c.worldY, z: c.worldZ });
        if (!p.visible) continue;
        sx = p.x;
        sy = p.y;
      }

      ctx.save();
      ctx.translate(sx, sy);
      ctx.transform(1, 0, -0.2, 1, 0, 0); // Skewed PS1 arcade broadcast italic
      ctx.scale(c.scale * pop, c.scale * pop);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 22px "Russo One", Impact, Arial Black, sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = c.stroke;
      ctx.lineJoin = 'round';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);
      if (c.subText) {
        ctx.font = '700 12px "Chakra Petch", sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(c.subText, 0, 18);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(c.subText, 0, 18);
      }
      ctx.restore();
    }
  }

  private drawPinCountStamp(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scene: RenderScene
  ): void {
    const pop = 1 + scene.pinCountPulse * 0.55;
    ctx.save();
    ctx.translate(width * 0.5, height * 0.28);
    ctx.transform(1, -0.05, -0.22, 1, 0, 0);
    ctx.scale(pop, pop);
    const fs = clamp(Math.min(width, height) * 0.17, 68, 128);
    ctx.font = `900 ${fs}px "Russo One", Impact, Arial Black, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${scene.pinCount}!`;
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#091536';
    ctx.lineJoin = 'round';
    ctx.strokeText(label, 0, 0);

    const grad = ctx.createLinearGradient(0, -fs * 0.5, 0, fs * 0.5);
    if (scene.pinCount === 3) {
      grad.addColorStop(0, '#fef9c3');
      grad.addColorStop(0.5, '#facc15');
      grad.addColorStop(1, '#ea580c');
    } else if (scene.pinCount === 2) {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.5, '#fde047');
      grad.addColorStop(1, '#f59e0b');
    } else {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.5, '#7dd3fc');
      grad.addColorStop(1, '#0284c7');
    }
    ctx.fillStyle = grad;
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  private drawBroadcastFinish(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number
  ): void {
    // Crisp gentle edge vignette
    const g = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.36,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(4, 10, 28, 0.38)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    // Subtle crisp CRT television scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.055)';
    for (let y = 0; y < height; y += 4) {
      ctx.fillRect(0, y, width, 1);
    }
  }

  private fillQuad(
    ctx: CanvasRenderingContext2D,
    a: { x: number; y: number },
    b: { x: number; y: number },
    c: { x: number; y: number },
    d: { x: number; y: number },
    fill: string | CanvasGradient,
    stroke?: string,
    lineWidth = 1
  ): void {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }
}
