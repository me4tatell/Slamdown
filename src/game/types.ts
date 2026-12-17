export type GamePhase =
  | 'title'
  | 'intro'
  | 'playing'
  | 'paused'
  | 'roundWin'
  | 'gameover';

export type WrestlerId = 'stonebreaker' | 'titan' | 'relampago' | 'viper';

export type FinisherKind = 'stunner' | 'titanBottom' | 'meteorCutter' | 'chokeslam';

export type ActionState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'guard'
  | 'strike'
  | 'runStrike'
  | 'groundStrike'
  | 'chairSwing'
  | 'grappleAttempt'
  | 'grappleMove'
  | 'grappled'
  | 'finisherMove'
  | 'finisherVictim'
  | 'whipped'
  | 'ropeBounce'
  | 'hurt'
  | 'knockdown'
  | 'down'
  | 'getUp'
  | 'pinning'
  | 'pinned'
  | 'kickout'
  | 'reversed'
  | 'taunt'
  | 'victory'
  | 'pickup';

export type GrappleKind = 'bodySlam' | 'suplex' | 'ddt' | 'irishWhip' | 'spinebuster';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface WrestlerPalette {
  skin: string;
  trunks: string;
  trim: string;
  boots: string;
  hair: string;
  accent: string;
  tape: string;
  pad: string;
  hudPrimary: string;
  hudSecondary: string;
}

export interface WrestlerRosterDef {
  id: WrestlerId;
  name: string;
  shortName: string;
  epithet: string;
  finisherName: string;
  finisherKind: FinisherKind;
  /** Visual style flags */
  style: {
    heightScale: number;
    widthScale: number;
    headGear: 'baldGoatee' | 'buzzShades' | 'luchaMask' | 'viperMaskMohawk';
    torsoGear: 'bare' | 'vest' | 'singlet';
    tights: 'trunks' | 'longTights';
    elbowPad: 'none' | 'right' | 'both';
    kneePads: boolean;
  };
  /** 1..10 display ratings */
  ratings: {
    power: number;
    speed: number;
    tough: number;
  };
  /** Gameplay tuning multipliers */
  stats: {
    maxHp: number;
    walkSpeed: number;
    runSpeed: number;
    damageMult: number;
    momentumMult: number;
  };
  palette: WrestlerPalette;
}

export interface WrestlerState {
  slot: 0 | 1; // 0 = player (or AI in attract), 1 = opponent
  def: WrestlerRosterDef;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Radians: 0 = +x (right), PI = -x (left), PI/2 = +z (toward cam) */
  facing: number;
  hp: number;
  maxHp: number;
  /** 0..100 momentum bar; hits 100 -> banks 1 finisher stock (max 2) */
  momentum: number;
  finishers: number;
  action: ActionState;
  actionTimer: number;
  actionDuration: number;
  animPhase: number;
  comboStep: number; // 0, 1, 2
  comboWindow: number;
  strikeHitDone: boolean;
  moveKind: GrappleKind;
  finisherKind: FinisherKind;
  moveOriginX: number;
  moveOriginZ: number;
  moveTargetFacing: number;
  moveImpactDone: boolean;
  /** Brief white/cyan flash on damage or reversal */
  hitFlash: number;
  flashColor: string;
  /** Active timed reversal window (seconds) after pressing block */
  counterWindow: number;
  counterCooldown: number;
  /** Knockdown duration while down on mat */
  downTimer: number;
  /** Remaining whip bounce energy */
  whipDirX: number;
  whipDirZ: number;
  whipRebounded: boolean;
  /** Carrying the steel chair */
  hasChair: boolean;
  /** Invulnerability timer after get-up/kickout */
  invuln: number;
  /** Brief indicator when player can press PIN */
  groggy: number;
  /** AI internal brain state */
  aiThinkTimer: number;
  aiGoal: 'approach' | 'circle' | 'retreat' | 'runIn' | 'chair';
  aiCircleDir: number;
  aiAttackCooldown: number;
  /** Input buffering for ultra-tight controls */
  bufferAction: BufferedAction | null;
  bufferTimer: number;
  /** Last move used for variety hype bonus */
  lastMoveTag: string;
  /** Pin kickout progress 0..1 when pinned */
  kickoutMeter: number;
  /** Pin count when pinning/pinned (0,1,2,3) */
  pinCount: number;
  pinBeatTimer: number;
  /** Will victim kick out at count X? (-1 = pinned cleanly) */
  cpuKickoutAt: number;
  /** Track smear arcs emitted */
  smearEmitted: boolean;
  /** Track if hurt is from chair/heavy */
  hurtDirX: number;
  hurtDirZ: number;
  /** Footstep dust timer */
  stepTimer: number;
  /** Track total stun immunity to prevent infinite locks */
  recentHits: number;
  recentHitsDecay: number;
}

export type BufferedAction = 'strike' | 'grapple' | 'special' | 'counter' | 'run';

export interface RefereeState {
  x: number;
  y: number;
  z: number;
  facing: number;
  state: 'idle' | 'slide' | 'count' | 'waveOff' | 'victory';
  animPhase: number;
  slapPulse: number; // 0..1 spike when slapping mat
}

export interface ChairState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  spin: number;
  durability: number;
  carrier: 0 | 1 | null;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  endSize: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'dust' | 'spark' | 'sweat' | 'pyro' | 'ring' | 'star' | 'shard';
  gravity: number;
}

export interface SmearArc {
  x: number;
  y: number;
  z: number;
  facing: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  tilt: number;
  flip: boolean;
}

export interface Callout {
  id: number;
  text: string;
  subText?: string;
  worldX: number;
  worldY: number;
  worldZ: number;
  screenSpace?: boolean;
  color: string;
  stroke: string;
  scale: number;
  life: number;
  maxLife: number;
  vy: number;
}

export interface CameraFlash {
  nx: number; // 0..1 normalized screen X
  ny: number; // 0..0.55 normalized screen Y
  life: number;
  maxLife: number;
  size: number;
}

export interface RopeState {
  /** 0=north(-z), 1=south(+z), 2=west(-x), 3=east(+x) */
  deflect: number;
  vel: number;
  hitPos: number; // -1..1 along that rope side
}

export interface CameraState {
  x: number;
  y: number;
  z: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  roll: number;
  shakeMag: number;
  shakeX: number;
  shakeY: number;
  zoomBias: number;
}

export interface RenderPoly {
  pts: Vec2[];
  depth: number;
  fill: string;
  stroke?: string;
  lineWidth?: number;
  alpha?: number;
}

export interface InputState {
  moveX: number; // -1..1
  moveZ: number; // -1..1 (-1 is up/north toward titantron, +1 is down/south)
  runHeld: boolean;
  counterHeld: boolean;
  strikePressed: boolean;
  grapplePressed: boolean;
  runPressed: boolean;
  counterPressed: boolean;
  specialPressed: boolean;
}

export type SpecialPrompt = 'finisher' | 'pin' | 'kickout' | 'taunt' | 'chair';

export interface HudSnapshot {
  phase: GamePhase;
  round: number;
  roundTitle: string;
  wins: number;
  score: number;
  highScore: number;
  comboCount: number;
  comboTimer: number;
  hypeStars: number; // 1.0..5.0
  matchTime: number;
  p1: {
    id: WrestlerId;
    name: string;
    shortName: string;
    finisherName: string;
    hp: number;
    maxHp: number;
    momentum: number;
    finishers: number;
    color: string;
    accent: string;
    isDown: boolean;
    isPinned: boolean;
    kickoutMeter: number;
    hasChair: boolean;
  };
  p2: {
    id: WrestlerId;
    name: string;
    shortName: string;
    hp: number;
    maxHp: number;
    momentum: number;
    finishers: number;
    color: string;
    accent: string;
    isDown: boolean;
    pinnable: boolean;
  };
  specialPrompt: SpecialPrompt;
  pinCount: number;
  pinActive: boolean;
  pinByPlayer: boolean;
  bannerText: string;
  bannerSub: string;
  bannerTimer: number;
  bannerColor: 'blue' | 'gold' | 'red';
  finisherBanner: string;
  finisherBannerTimer: number;
  lastRoundBonus: number;
  muted: boolean;
  controlsFaded: boolean;
  isNewHighScore: boolean;
}

export interface HighScoreEntry {
  initials: string;
  score: number;
  wins: number;
  wrestlerId: WrestlerId;
  date: number;
}
