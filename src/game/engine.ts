import { SoundEngine } from './audio';
import { clamp, lerp, lerpAngle } from './math3d';
import { ArenaRenderer } from './renderer';
import {
  RING_HALF,
  RING_PLAYER_BOUND,
  ROSTER,
  getOpponentOrder,
  getRoundTitle,
  getWrestlerDef,
} from './roster';
import { getTopScore, isQualifyingScore } from './scores';
import type {
  BufferedAction,
  Callout,
  CameraFlash,
  CameraState,
  ChairState,
  FinisherKind,
  GamePhase,
  GrappleKind,
  HudSnapshot,
  InputState,
  Particle,
  RefereeState,
  RopeState,
  SmearArc,
  SpecialPrompt,
  WrestlerId,
  WrestlerRosterDef,
  WrestlerState,
} from './types';

const FIXED_DT = 1 / 60;
const MAX_FINISHERS = 2;

/** How far in front of the grab point each finisher's victim ends up (matches victim pose) */
const FINISHER_LANDING_PUSH: Record<FinisherKind, number> = {
  stunner: 1.25,
  titanBottom: 1.05,
  meteorCutter: 0.55,
  chokeslam: 0.35,
};

export class SlamdownEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new ArenaRenderer();
  public sound = new SoundEngine();
  private onHudUpdate: (snap: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTime = 0;
  private accum = 0;
  private width = 1280;
  private height = 720;
  private dpr = 1;

  private phase: GamePhase = 'title';
  private selectedId: WrestlerId = 'stonebreaker';
  private time = 0;
  private hitstop = 0;
  private matchTime = 0;
  private phaseTimer = 0;

  private round = 1;
  private wins = 0;
  private score = 0;
  private highScore = getTopScore();
  private comboCount = 0;
  private comboTimer = 0;
  private hype = 0.25; // 0..1 -> 1.0..5.0 star rating
  private lastRoundBonus = 0;
  private isNewHigh = false;
  private playerActionsTaken = 0;

  private wrestlers: [WrestlerState, WrestlerState];
  private referee: RefereeState;
  private chair: ChairState;
  private chairSpawnTimer = 9;

  private ropes: [RopeState, RopeState, RopeState, RopeState] = [
    { deflect: 0, vel: 0, hitPos: 0 },
    { deflect: 0, vel: 0, hitPos: 0 },
    { deflect: 0, vel: 0, hitPos: 0 },
    { deflect: 0, vel: 0, hitPos: 0 },
  ];
  private matBounce = 0;
  private matBounceVel = 0;

  private camera: CameraState = {
    x: 0,
    y: 4.85,
    z: 12.2,
    lookX: 0,
    lookY: 0.78,
    lookZ: -0.1,
    roll: 0,
    shakeMag: 0,
    shakeX: 0,
    shakeY: 0,
    zoomBias: 0,
  };

  private particles: Particle[] = [];
  private smears: SmearArc[] = [];
  private callouts: Callout[] = [];
  private flashes: CameraFlash[] = [];
  private calloutId = 1;
  private flashSpawnTimer = 0;
  private pyroTimer = 0;

  private screenFlash = 0;
  private screenFlashColor = '#ffffff';
  private finisherFx = 0;
  private pinCountPulse = 0;
  private justFinishedFlag: [boolean, boolean] = [false, false];

  private bannerText = '';
  private bannerSub = '';
  private bannerTimer = 0;
  private bannerColor: 'blue' | 'gold' | 'red' = 'blue';
  private finisherBanner = '';
  private finisherBannerTimer = 0;
  private titantronText = "SLAMDOWN!";
  private titantronSub = "LIVE '00";
  private titantronTimer = 0;

  // Input state (merged keyboard + touch)
  private keys = new Set<string>();
  private queued: Record<BufferedAction, boolean> = {
    strike: false,
    grapple: false,
    run: false,
    counter: false,
    special: false,
  };
  private touchMove = { x: 0, z: 0 };
  private touchHeld = { run: false, counter: false };
  private hudEmitAccum = 0;
  private lastHudPhase: GamePhase = 'title';

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.onHudUpdate = onHudUpdate;

    this.wrestlers = [
      this.createWrestler(0, ROSTER[0], -1.75, 0.2, 0),
      this.createWrestler(1, ROSTER[1], 1.75, -0.2, Math.PI),
    ];
    this.referee = this.createReferee();
    this.chair = this.createChair();

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    this.spawnCornerPyro(1.0);
    this.emitHud(true);
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private createWrestler(
    slot: 0 | 1,
    def: WrestlerRosterDef,
    x: number,
    z: number,
    facing: number
  ): WrestlerState {
    return {
      slot,
      def,
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      facing,
      hp: def.stats.maxHp,
      maxHp: def.stats.maxHp,
      momentum: 18,
      finishers: 0,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 0,
      animPhase: Math.random() * 10,
      comboStep: 0,
      comboWindow: 0,
      strikeHitDone: false,
      moveKind: 'bodySlam',
      finisherKind: def.finisherKind,
      moveOriginX: x,
      moveOriginZ: z,
      moveTargetFacing: facing,
      moveImpactDone: false,
      hitFlash: 0,
      flashColor: '#ffffff',
      counterWindow: 0,
      counterCooldown: 0,
      downTimer: 0,
      whipDirX: 0,
      whipDirZ: 0,
      whipRebounded: false,
      hasChair: false,
      invuln: 0,
      groggy: 0,
      aiThinkTimer: 0.35 + Math.random() * 0.4,
      aiGoal: 'approach',
      aiCircleDir: Math.random() < 0.5 ? -1 : 1,
      aiAttackCooldown: 0.7,
      bufferAction: null,
      bufferTimer: 0,
      lastMoveTag: '',
      kickoutMeter: 0,
      pinCount: 0,
      pinBeatTimer: 0,
      cpuKickoutAt: -1,
      smearEmitted: false,
      hurtDirX: 0,
      hurtDirZ: 0,
      stepTimer: 0,
      recentHits: 0,
      recentHitsDecay: 0,
    };
  }

  private createReferee(): RefereeState {
    return {
      x: 0.2,
      y: 0,
      z: -2.4,
      facing: Math.PI * 0.5,
      state: 'idle',
      animPhase: 0,
      slapPulse: 0,
    };
  }

  private createChair(): ChairState {
    return {
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0.4,
      pitch: 0,
      spin: 0,
      durability: 3,
      carrier: null,
    };
  }

  // ==================== PUBLIC CONTROLS ====================

  public selectWrestler(id: WrestlerId): void {
    this.selectedId = id;
    this.sound.unlock();
    if (this.phase === 'title') {
      const def = getWrestlerDef(id);
      const rival = getOpponentOrder(id)[0];
      this.wrestlers[0] = this.createWrestler(0, def, -1.65, 0.2, 0);
      this.wrestlers[1] = this.createWrestler(1, rival, 1.65, -0.2, Math.PI);
      this.wrestlers[0].action = 'taunt';
      this.wrestlers[0].actionDuration = 0.7;
      this.chair.active = false;
      this.chair.carrier = null;
      this.spawnCornerPyro(0.65);
      this.setTitantron(def.name, def.epithet, 3.0);
      this.emitHud(true);
    }
  }

  public startGame(wrestlerId?: WrestlerId): void {
    if (wrestlerId) this.selectedId = wrestlerId;
    this.sound.unlock();
    this.round = 1;
    this.wins = 0;
    this.score = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.hype = 0.3;
    this.lastRoundBonus = 0;
    this.isNewHigh = false;
    this.playerActionsTaken = 0;
    this.highScore = getTopScore();
    this.clearQueuedInputs();
    this.setupRound(1, true);
    this.sound.setMusicActive(true);
    this.sound.setCrowdBase(0.065);
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.sound.setMusicActive(false);
    this.sound.setCrowdBase(0.035);
    this.clearQueuedInputs();
    this.selectWrestler(this.selectedId);
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.phase === 'playing' || this.phase === 'intro') {
      this.phase = 'paused';
      this.keys.clear();
      this.touchMove = { x: 0, z: 0 };
      this.touchHeld = { run: false, counter: false };
      this.sound.setMusicActive(false);
      this.emitHud(true);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastTime = performance.now();
      this.sound.setMusicActive(true);
      this.emitHud(true);
    }
  }

  public nextRoundNow(): void {
    if (this.phase === 'roundWin') {
      this.setupRound(this.round + 1, false);
      this.emitHud(true);
    }
  }

  public toggleMute(): boolean {
    this.sound.unlock();
    const muted = this.sound.toggleMute();
    this.emitHud(true);
    return muted;
  }

  public refreshHighScore(): void {
    this.highScore = getTopScore();
    this.emitHud(true);
  }

  public setTouchMove(x: number, z: number): void {
    this.touchMove.x = clamp(x, -1, 1);
    this.touchMove.z = clamp(z, -1, 1);
  }

  public triggerTouchAction(action: BufferedAction, pressed: boolean): void {
    this.sound.unlock();
    if (action === 'run') this.touchHeld.run = pressed;
    if (action === 'counter') this.touchHeld.counter = pressed;
    if (pressed) {
      this.queued[action] = true;
      this.onAnyPlayerButtonPress();
    }
  }

  private setupRound(roundNum: number, freshPlayer: boolean): void {
    this.round = roundNum;
    this.matchTime = 0;
    this.particles.length = 0;
    this.smears.length = 0;
    this.callouts.length = 0;
    this.finisherFx = 0;
    this.screenFlash = 0;
    this.justFinishedFlag = [false, false];

    const pDef = getWrestlerDef(this.selectedId);
    const order = getOpponentOrder(this.selectedId);
    const cpuBase = order[(roundNum - 1) % order.length];
    const loopTier = Math.floor((roundNum - 1) / order.length);

    // Gentle HP scaling across rounds (Round 1 is super punchy & gratifying!)
    const cpuHpMult = 0.86 + (roundNum - 1) * 0.14 + loopTier * 0.12;
    const cpuDef: WrestlerRosterDef = {
      ...cpuBase,
      stats: {
        ...cpuBase.stats,
        maxHp: Math.round(cpuBase.stats.maxHp * cpuHpMult),
        damageMult: cpuBase.stats.damageMult * (0.72 + Math.min(0.45, (roundNum - 1) * 0.09)),
      },
    };

    const prevHp = this.wrestlers[0]?.hp ?? pDef.stats.maxHp;
    const prevFin = this.wrestlers[0]?.finishers ?? 0;
    const prevMom = this.wrestlers[0]?.momentum ?? 20;

    const p1 = this.createWrestler(0, pDef, -1.9, 0.15, 0);
    if (!freshPlayer) {
      p1.hp = Math.min(p1.maxHp, Math.max(Math.round(p1.maxHp * 0.58), Math.round(prevHp + p1.maxHp * 0.45)));
      p1.finishers = prevFin;
      p1.momentum = prevMom;
    } else {
      p1.momentum = 24;
    }

    const p2 = this.createWrestler(1, cpuDef, 1.9, -0.15, Math.PI);
    p2.momentum = 10;

    this.wrestlers = [p1, p2];
    this.referee = this.createReferee();
    this.chair = this.createChair();
    this.chairSpawnTimer = 8.5 + Math.random() * 4;

    this.phase = 'intro';
    this.phaseTimer = 1.05;
    this.showBanner(`ROUND ${roundNum}`, `${getRoundTitle(roundNum)} • VS ${cpuDef.name}`, 1.25, 'blue');
    this.setTitantron(roundNum === 4 ? 'WORLD TITLE!' : `ROUND ${roundNum}`, cpuDef.name, 4.0);
    this.spawnFlashBurst(14);
    this.spawnCornerPyro(0.95);
    this.sound.playPyro();
    this.sound.crowdPop(0.75, 1.4);
  }

  private clearQueuedInputs(): void {
    this.queued.strike = false;
    this.queued.grapple = false;
    this.queued.run = false;
    this.queued.counter = false;
    this.queued.special = false;
  }

  private onAnyPlayerButtonPress(): void {
    if (this.phase === 'roundWin' && this.phaseTimer < 2.2) {
      this.nextRoundNow();
      return;
    }
    if (this.phase !== 'playing') return;
    const p1 = this.wrestlers[0];
    // Rapidly mash any button when pinned to kick out!
    if (p1.action === 'pinned') {
      p1.kickoutMeter = Math.min(1, p1.kickoutMeter + 0.155);
      this.addShake(2.2);
      if (p1.kickoutMeter >= 1) {
        this.performKickout(p1, this.wrestlers[1], true);
      }
    }
  }

  // ==================== DOM EVENT LISTENERS ====================

  private handleResize = (): void => {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  };

  private handleBlur = (): void => {
    this.keys.clear();
    if (this.phase === 'playing') {
      this.togglePause();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    this.sound.unlock();
    const isFresh = !this.keys.has(code);
    this.keys.add(code);

    if (!isFresh) return;

    if (code === 'KeyP' || code === 'Escape') {
      if (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'intro') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyR' && (this.phase === 'gameover' || this.phase === 'paused')) {
      this.startGame();
      return;
    }

    if (code === 'Enter' && this.phase === 'roundWin') {
      this.nextRoundNow();
      return;
    }

    if (code === 'KeyJ' || code === 'KeyZ') {
      this.queued.strike = true;
      this.onAnyPlayerButtonPress();
    } else if (code === 'KeyK' || code === 'KeyX') {
      this.queued.grapple = true;
      this.onAnyPlayerButtonPress();
    } else if (code === 'KeyL' || code === 'KeyC' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this.queued.run = true;
      this.onAnyPlayerButtonPress();
    } else if (code === 'KeyI' || code === 'KeyV') {
      this.queued.counter = true;
      this.onAnyPlayerButtonPress();
    } else if (code === 'Space' || code === 'KeyU' || code === 'KeyE') {
      this.queued.special = true;
      this.onAnyPlayerButtonPress();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private samplePlayerInput(): InputState {
    let mx = this.touchMove.x;
    let mz = this.touchMove.z;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz += 1;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }

    const inp: InputState = {
      moveX: mx,
      moveZ: mz,
      runHeld:
        this.touchHeld.run ||
        this.keys.has('KeyL') ||
        this.keys.has('KeyC') ||
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight'),
      counterHeld: this.touchHeld.counter || this.keys.has('KeyI') || this.keys.has('KeyV'),
      strikePressed: this.queued.strike,
      grapplePressed: this.queued.grapple,
      runPressed: this.queued.run,
      counterPressed: this.queued.counter,
      specialPressed: this.queued.special,
    };
    this.clearQueuedInputs();
    return inp;
  }

  // ==================== MAIN LOOP ====================

  private loop = (now: number): void => {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    if (this.phase !== 'paused') {
      this.accum += dt;
      while (this.accum >= FIXED_DT) {
        this.step(FIXED_DT);
        this.accum -= FIXED_DT;
      }
    }

    this.renderFrame();

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065 || this.lastHudPhase !== this.phase) {
      this.hudEmitAccum = 0;
      this.lastHudPhase = this.phase;
      this.emitHud(false);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private isAudioLive(): boolean {
    return this.phase !== 'title';
  }

  private step(dt: number): void {
    this.time += dt;

    // Camera flashes in the crowd keep arena alive even during hitstop
    this.updateCameraFlashes(dt);
    this.updateParticlesAndFx(dt);

    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.finisherBannerTimer > 0) this.finisherBannerTimer = Math.max(0, this.finisherBannerTimer - dt);
    if (this.titantronTimer > 0) {
      this.titantronTimer -= dt;
      if (this.titantronTimer <= 0) {
        this.titantronText = "SLAMDOWN!";
        this.titantronSub = this.phase === 'playing' ? getRoundTitle(this.round) : "LIVE '00";
      }
    }
    if (this.pinCountPulse > 0) this.pinCountPulse = Math.max(0, this.pinCountPulse - dt * 3.8);
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 2.8);
    if (this.finisherFx > 0) this.finisherFx = Math.max(0, this.finisherFx - dt * 1.15);

    // Hitstop freeze frames for ultra-juicy PS1 impact feel!
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      this.updateCamera(dt, true);
      return;
    }

    // Ring spring physics (ropes & canvas mat vertical bounce)
    this.updateRingPhysics(dt);

    if (this.phase === 'intro') {
      this.phaseTimer -= dt;
      this.wrestlers[0].animPhase += dt;
      this.wrestlers[1].animPhase += dt;
      this.referee.animPhase += dt;
      this.clearQueuedInputs();
      if (this.phaseTimer <= 0) {
        this.phase = 'playing';
        this.showBanner('FIGHT!', 'RING THE BELL!', 0.72, 'gold');
        this.sound.playBell(2);
        this.sound.crowdPop(0.8, 1.2);
        this.spawnFlashBurst(10);
      }
      this.updateCamera(dt, false);
      return;
    }

    if (this.phase === 'roundWin') {
      this.phaseTimer -= dt;
      this.wrestlers[0].animPhase += dt;
      this.wrestlers[1].animPhase += dt;
      this.referee.animPhase += dt;
      if (this.pyroTimer > 0) {
        this.pyroTimer -= dt;
        if (Math.random() < 0.35) this.spawnCornerPyro(0.32);
      }
      if (this.phaseTimer <= 0) {
        this.setupRound(this.round + 1, false);
      }
      this.updateCamera(dt, false);
      return;
    }

    if (this.phase === 'gameover') {
      this.wrestlers[0].animPhase += dt;
      this.wrestlers[1].animPhase += dt;
      this.referee.animPhase += dt;
      this.updateCamera(dt, false);
      return;
    }

    // Active combat simulation ('playing' or 'title' attract mode)
    const isAttract = this.phase === 'title';
    if (!isAttract) {
      this.matchTime += dt;
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboCount = 0;
      }
      this.hype = clamp(this.hype - dt * 0.022, 0.12, 1.0);
      this.sound.setCrowdBase(0.045 + this.hype * 0.14);
    } else {
      // Keep attract-mode brawlers healthy so the live title fight never stops!
      for (const w of this.wrestlers) {
        if (w.hp < w.maxHp * 0.38) w.hp = w.maxHp * 0.85;
      }
      this.hype = 0.55;
    }

    // Spawn steel chair periodically for exciting PS1 Attitude-Era mayhem
    if (!this.chair.active && !isAttract) {
      this.chairSpawnTimer -= dt;
      if (this.chairSpawnTimer <= 0) {
        this.spawnSteelChair();
      }
    }

    const in0 = isAttract ? this.computeAiInput(this.wrestlers[0], this.wrestlers[1], 0.55, dt) : this.samplePlayerInput();
    const diff = isAttract ? 0.52 : this.getAiDifficulty();
    const in1 = this.computeAiInput(this.wrestlers[1], this.wrestlers[0], diff, dt);

    if (!isAttract && (in0.strikePressed || in0.grapplePressed || in0.specialPressed || in0.runPressed)) {
      this.playerActionsTaken++;
    }

    this.updateWrestler(this.wrestlers[0], this.wrestlers[1], in0, dt);
    this.updateWrestler(this.wrestlers[1], this.wrestlers[0], in1, dt);
    this.resolveWrestlerSeparation();
    this.updateChair(dt);
    this.updateReferee(dt);
    this.updateCamera(dt, false);
  }

  private getAiDifficulty(): number {
    // Smooth scaling: Round 1 is ~0.34 (approachable, fun immediately!), Round 4 ~0.68, caps at 0.88
    return clamp(0.32 + (this.round - 1) * 0.12, 0.32, 0.88);
  }

  // ==================== WRESTLER STATE MACHINE ====================

  private updateWrestler(w: WrestlerState, opp: WrestlerState, inp: InputState, dt: number): void {
    w.animPhase += dt;
    if (w.hitFlash > 0) w.hitFlash = Math.max(0, w.hitFlash - dt);
    if (w.counterWindow > 0) w.counterWindow = Math.max(0, w.counterWindow - dt);
    if (w.counterCooldown > 0) w.counterCooldown = Math.max(0, w.counterCooldown - dt);
    if (w.invuln > 0) w.invuln = Math.max(0, w.invuln - dt);
    if (w.groggy > 0) w.groggy = Math.max(0, w.groggy - dt);
    if (w.comboWindow > 0) w.comboWindow = Math.max(0, w.comboWindow - dt);
    if (w.recentHitsDecay > 0) {
      w.recentHitsDecay -= dt;
      if (w.recentHitsDecay <= 0) w.recentHits = 0;
    }

    // Queue input buffer for ultra-tight feel
    if (inp.specialPressed) this.setBuffer(w, 'special');
    else if (inp.grapplePressed) this.setBuffer(w, 'grapple');
    else if (inp.strikePressed) this.setBuffer(w, 'strike');
    else if (inp.counterPressed) this.setBuffer(w, 'counter');
    else if (inp.runPressed) this.setBuffer(w, 'run');

    if (w.bufferTimer > 0) {
      w.bufferTimer -= dt;
      if (w.bufferTimer <= 0) w.bufferAction = null;
    }

    // If locked as victim in a paired grapple or finisher, follow attacker
    if (w.action === 'grappled' || w.action === 'finisherVictim') {
      w.actionTimer += dt;
      return;
    }

    w.actionTimer += dt;

    switch (w.action) {
      case 'idle':
      case 'walk': {
        const moveMag = Math.hypot(inp.moveX, inp.moveZ);
        if (this.tryConsumeCombatAction(w, opp, inp)) break;

        if (inp.counterHeld && !w.hasChair) {
          w.action = 'guard';
          w.actionTimer = 0;
          w.actionDuration = 0.2;
          break;
        }

        if (moveMag > 0.14) {
          w.action = 'walk';
          const spd = w.def.stats.walkSpeed * (w.groggy > 0 ? 0.55 : 1) * (w.hasChair ? 0.88 : 1);
          w.vx = (inp.moveX / moveMag) * spd;
          w.vz = (inp.moveZ / moveMag) * spd;
          const targetFace = Math.atan2(inp.moveZ, inp.moveX);
          w.facing = lerpAngle(w.facing, targetFace, dt * 16);
          w.stepTimer += dt;
          if (w.stepTimer > 0.24) {
            w.stepTimer = 0;
            this.spawnFootDust(w.x, w.z);
          }
        } else {
          w.action = 'idle';
          w.vx *= 0.72;
          w.vz *= 0.72;
          // Subtly face opponent while standing in neutral
          const toOpp = Math.atan2(opp.z - w.z, opp.x - w.x);
          w.facing = lerpAngle(w.facing, toOpp, dt * 8.5);
        }
        break;
      }

      case 'guard': {
        w.vx *= 0.7;
        w.vz *= 0.7;
        const toOpp = Math.atan2(opp.z - w.z, opp.x - w.x);
        w.facing = lerpAngle(w.facing, toOpp, dt * 10);
        if (this.tryConsumeCombatAction(w, opp, inp, true)) break;
        if (!inp.counterHeld && w.counterWindow <= 0) {
          w.action = 'idle';
        }
        break;
      }

      case 'run': {
        // Sprinting across ring!
        const moveMag = Math.hypot(inp.moveX, inp.moveZ);
        if (moveMag > 0.25) {
          const desired = Math.atan2(inp.moveZ, inp.moveX);
          w.facing = lerpAngle(w.facing, desired, dt * 6.5);
        }
        const spd = w.def.stats.runSpeed * (w.hasChair ? 0.86 : 1);
        w.vx = Math.cos(w.facing) * spd;
        w.vz = Math.sin(w.facing) * spd;
        w.stepTimer += dt;
        if (w.stepTimer > 0.14) {
          w.stepTimer = 0;
          this.spawnFootDust(w.x, w.z);
        }

        // Running attacks!
        if (this.consumeBuffer(w, 'strike')) {
          if (w.hasChair) {
            this.startChairSwing(w, opp);
          } else {
            this.startRunStrike(w, opp);
          }
          break;
        }
        if (this.consumeBuffer(w, 'grapple')) {
          const dist = Math.hypot(opp.x - w.x, opp.z - w.z);
          if (
            dist < 2.2 &&
            opp.invuln <= 0 &&
            opp.counterWindow <= 0 &&
            (this.isStanding(opp) || opp.action === 'whipped')
          ) {
            this.startGrappleMove(w, opp, 'spinebuster');
          } else {
            this.startGrappleAttempt(w, opp, inp);
          }
          break;
        }
        if (this.consumeBuffer(w, 'special')) {
          this.handleSpecialAction(w, opp);
          break;
        }

        // Stop running if player pulls sharply backward or releases both run & movement
        if (!inp.runHeld && moveMag < 0.15 && w.actionTimer > 0.28) {
          w.action = 'idle';
          break;
        }
        // Check rope collision -> automatic PS1 Rope Rebound!
        this.checkRopeHit(w, false);
        break;
      }

      case 'whipped': {
        const spd = 8.15;
        w.vx = w.whipDirX * spd;
        w.vz = w.whipDirZ * spd;
        w.facing = Math.atan2(w.whipDirZ, w.whipDirX);
        w.stepTimer += dt;
        if (w.stepTimer > 0.13) {
          w.stepTimer = 0;
          this.spawnFootDust(w.x, w.z);
        }
        if (!w.whipRebounded) {
          this.checkRopeHit(w, true);
        } else if (
          w.actionTimer > 0.92 ||
          Math.abs(w.x + w.vx * dt) > RING_PLAYER_BOUND - 0.06 ||
          Math.abs(w.z + w.vz * dt) > RING_PLAYER_BOUND - 0.06
        ) {
          // Slowed back down after rebounding across the ring (or reached the far ropes)
          w.action = 'idle';
          w.groggy = 0.55;
        }
        if (w.actionTimer > 1.35) {
          w.action = 'idle';
        }
        break;
      }

      case 'ropeBounce': {
        w.vx *= 0.7;
        w.vz *= 0.7;
        if (w.actionTimer >= w.actionDuration) {
          if (w.whipRebounded) {
            // Rebound helplessly back toward center!
            w.action = 'whipped';
            w.actionTimer = 0;
            w.actionDuration = 1.0;
            w.whipDirX = -w.whipDirX;
            w.whipDirZ = -w.whipDirZ;
            w.facing = Math.atan2(w.whipDirZ, w.whipDirX);
          } else {
            // Player/CPU deliberately spring-bounces back into a sprint!
            w.action = 'run';
            w.actionTimer = 0;
            w.facing = Math.atan2(w.whipDirZ, w.whipDirX);
          }
        }
        break;
      }

      case 'strike': {
        const t = w.actionTimer / w.actionDuration;
        // Slight crisp forward lunge during swing
        if (t > 0.18 && t < 0.48) {
          const lunge = w.comboStep === 2 ? 3.8 : 2.5;
          w.vx = Math.cos(w.facing) * lunge;
          w.vz = Math.sin(w.facing) * lunge;
        } else {
          w.vx *= 0.72;
          w.vz *= 0.72;
        }
        if (!w.smearEmitted && t >= 0.28) {
          w.smearEmitted = true;
          this.smears.push({
            x: w.x + Math.cos(w.facing) * 0.65,
            y: w.comboStep === 2 ? 1.25 : 1.48,
            z: w.z + Math.sin(w.facing) * 0.65,
            facing: w.facing,
            radius: w.comboStep === 2 ? 0.92 : 0.7,
            life: 0.14,
            maxLife: 0.14,
            color: w.comboStep === 2 ? '#fde047' : '#e0f2fe',
            tilt: w.comboStep === 2 ? -0.35 : w.comboStep === 1 ? 0.15 : -0.15,
            flip: w.comboStep === 0,
          });
        }
        if (!w.strikeHitDone && t >= 0.34 && t <= 0.62) {
          this.checkStrikeHit(w, opp, 'strike');
        }
        // Cancel into next combo step cleanly during late recovery
        if (t >= 0.68 && w.comboStep < 2 && w.bufferAction === 'strike') {
          w.bufferAction = null;
          this.startStrike(w, opp, w.comboStep + 1);
          break;
        }
        if (t >= 1) {
          w.action = 'idle';
          w.comboWindow = w.comboStep < 2 ? 0.38 : 0;
          w.comboStep = (w.comboStep + 1) % 3;
        }
        break;
      }

      case 'runStrike': {
        const t = w.actionTimer / w.actionDuration;
        const spd = lerp(w.def.stats.runSpeed * 1.15, 0.4, clamp(t * 1.1, 0, 1));
        w.vx = Math.cos(w.facing) * spd;
        w.vz = Math.sin(w.facing) * spd;
        if (!w.smearEmitted && t >= 0.22) {
          w.smearEmitted = true;
          this.smears.push({
            x: w.x + Math.cos(w.facing) * 0.72,
            y: 1.45,
            z: w.z + Math.sin(w.facing) * 0.72,
            facing: w.facing,
            radius: 1.05,
            life: 0.18,
            maxLife: 0.18,
            color: '#38bdf8',
            tilt: 0.1,
            flip: false,
          });
        }
        if (!w.strikeHitDone && t >= 0.2 && t <= 0.68) {
          this.checkStrikeHit(w, opp, 'runStrike');
        }
        if (t >= 1) {
          w.action = 'idle';
        }
        break;
      }

      case 'groundStrike': {
        const t = w.actionTimer / w.actionDuration;
        if (t < 0.62) {
          const dx = opp.x - w.x;
          const dz = opp.z - w.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.35) {
            w.vx = (dx / d) * 3.1;
            w.vz = (dz / d) * 3.1;
          } else {
            w.vx = 0;
            w.vz = 0;
          }
        } else {
          w.vx *= 0.6;
          w.vz *= 0.6;
        }
        if (!w.strikeHitDone && t >= 0.64) {
          w.strikeHitDone = true;
          this.triggerMatSlam(w.x, w.z, 0.55);
          const dist = Math.hypot(opp.x - w.x, opp.z - w.z);
          if (dist < 1.5 && (opp.action === 'down' || opp.action === 'knockdown')) {
            this.applyDamage(w, opp, 9, 10, 'ELBOW DROP!', 'elbow', 180);
            opp.downTimer = Math.max(opp.downTimer, 0.75);
          }
        }
        if (t >= 1) {
          w.action = 'idle';
        }
        break;
      }

      case 'chairSwing': {
        const t = w.actionTimer / w.actionDuration;
        w.vx = t > 0.28 && t < 0.52 ? Math.cos(w.facing) * 2.8 : w.vx * 0.7;
        w.vz = t > 0.28 && t < 0.52 ? Math.sin(w.facing) * 2.8 : w.vz * 0.7;
        if (!w.smearEmitted && t >= 0.36) {
          w.smearEmitted = true;
          this.smears.push({
            x: w.x + Math.cos(w.facing) * 0.75,
            y: 1.55,
            z: w.z + Math.sin(w.facing) * 0.75,
            facing: w.facing,
            radius: 1.25,
            life: 0.18,
            maxLife: 0.18,
            color: '#facc15',
            tilt: -0.7,
            flip: false,
          });
        }
        if (!w.strikeHitDone && t >= 0.42 && t <= 0.64) {
          this.checkStrikeHit(w, opp, 'chair');
        }
        if (t >= 1) {
          w.action = 'idle';
        }
        break;
      }

      case 'grappleAttempt': {
        const t = w.actionTimer / w.actionDuration;
        w.vx = t < 0.5 ? Math.cos(w.facing) * 3.1 : w.vx * 0.7;
        w.vz = t < 0.5 ? Math.sin(w.facing) * 3.1 : w.vz * 0.7;
        if (!w.strikeHitDone && t >= 0.2 && t <= 0.65) {
          const dist = Math.hypot(opp.x - w.x, opp.z - w.z);
          if (dist < 1.9 && opp.invuln <= 0 && (this.isStanding(opp) || opp.action === 'guard' || opp.action === 'whipped')) {
            w.strikeHitDone = true;
            // Timed counter window beats grapples!
            if (opp.counterWindow > 0) {
              this.triggerReversal(opp, w);
              break;
            }
            const kind = this.pickGrappleKind(w, opp, inp);
            this.startGrappleMove(w, opp, kind);
            break;
          }
        }
        if (t >= 1) {
          w.action = 'idle';
        }
        break;
      }

      case 'grappleMove': {
        this.updateGrappleMove(w, opp);
        break;
      }

      case 'finisherMove': {
        this.updateFinisherMove(w, opp);
        break;
      }

      case 'hurt': {
        w.vx *= 0.84;
        w.vz *= 0.84;
        if (w.actionTimer >= w.actionDuration) {
          w.action = 'idle';
        }
        break;
      }

      case 'reversed': {
        w.vx *= 0.82;
        w.vz *= 0.82;
        if (w.actionTimer >= w.actionDuration) {
          w.action = 'idle';
        }
        break;
      }

      case 'knockdown': {
        w.vx *= 0.91;
        w.vz *= 0.91;
        if (w.actionTimer >= w.actionDuration) {
          w.action = 'down';
          w.actionTimer = 0;
          w.vx = 0;
          w.vz = 0;
          this.triggerMatSlam(w.x, w.z, 0.5);
        }
        break;
      }

      case 'down': {
        w.vx *= 0.75;
        w.vz *= 0.75;
        w.downTimer -= dt;
        // Player can mash buttons slightly to recover faster while down!
        if (w.slot === 0 && (inp.strikePressed || inp.grapplePressed || inp.runPressed || inp.specialPressed)) {
          w.downTimer -= 0.14;
        }
        if (w.downTimer <= 0) {
          w.action = 'getUp';
          w.actionTimer = 0;
          w.actionDuration = 0.42;
          w.invuln = 0.55;
        }
        break;
      }

      case 'getUp': {
        w.vx = 0;
        w.vz = 0;
        if (w.actionTimer >= w.actionDuration) {
          w.action = 'idle';
          this.justFinishedFlag[w.slot] = false;
        }
        break;
      }

      case 'pinning': {
        w.vx = 0;
        w.vz = 0;
        // Keep attacker anchored right across victim's chest
        w.x = lerp(w.x, opp.x - Math.cos(w.facing) * 0.25, 0.22);
        w.z = lerp(w.z, opp.z - Math.sin(w.facing) * 0.25, 0.22);
        w.pinBeatTimer += dt;
        // First slap comes briskly at 0.55s, then dramatic 0.76s cadence!
        const nextBeat = w.pinCount === 0 ? 0.52 : 0.78;
        if (w.pinBeatTimer >= nextBeat) {
          w.pinBeatTimer = 0;
          w.pinCount++;
          this.pinCountPulse = 1.0;
          this.referee.slapPulse = 1.0;
          this.triggerMatSlam(this.referee.x, this.referee.z, 0.35);
          this.addShake(w.pinCount * 3.5);
          if (this.isAudioLive()) {
            this.sound.playPinCount(w.pinCount);
          }
          this.spawnFlashBurst(6 + w.pinCount * 5);
          this.setTitantron(`${w.pinCount} !`, w.pinCount === 2 ? 'SO CLOSE!' : w.pinCount === 3 ? 'IT IS OVER!' : 'PINFALL!', 1.5);

          if (w.pinCount >= 3) {
            this.resolvePinVictory(w, opp);
            break;
          }
        }
        // Check CPU timed kickout (drama at 2.9!)
        if (opp.slot === 1 && w.cpuKickoutAt > 0) {
          const totalElapsed = w.pinCount + w.pinBeatTimer / 0.78;
          if (totalElapsed >= w.cpuKickoutAt) {
            this.performKickout(opp, w, w.pinCount >= 2);
          }
        }
        break;
      }

      case 'pinned': {
        w.vx = 0;
        w.vz = 0;
        // Slight decay on kickout meter at very low HP to keep tension real
        const decay = w.hp / w.maxHp < 0.15 ? 0.24 : 0.14;
        w.kickoutMeter = Math.max(0, w.kickoutMeter - decay * dt);
        break;
      }

      case 'kickout': {
        w.vx *= 0.85;
        w.vz *= 0.85;
        if (w.actionTimer >= w.actionDuration) {
          w.action = 'idle';
        }
        break;
      }

      case 'taunt':
      case 'pickup': {
        w.vx *= 0.7;
        w.vz *= 0.7;
        if (w.actionTimer >= w.actionDuration) {
          w.action = 'idle';
        }
        break;
      }

      case 'victory': {
        w.vx = 0;
        w.vz = 0;
        w.facing = lerpAngle(w.facing, Math.PI * 0.5, dt * 5);
        break;
      }
    }

    // Integrate horizontal velocity & clamp softly to inside the ring ropes
    w.x += w.vx * dt;
    w.z += w.vz * dt;
    w.x = clamp(w.x, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
    w.z = clamp(w.z, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
  }

  private setBuffer(w: WrestlerState, action: BufferedAction): void {
    w.bufferAction = action;
    w.bufferTimer = 0.16;
  }

  private consumeBuffer(w: WrestlerState, action: BufferedAction): boolean {
    if (w.bufferAction === action) {
      w.bufferAction = null;
      w.bufferTimer = 0;
      return true;
    }
    return false;
  }

  private isStanding(w: WrestlerState): boolean {
    return (
      w.action === 'idle' ||
      w.action === 'walk' ||
      w.action === 'run' ||
      w.action === 'strike' ||
      w.action === 'grappleAttempt' ||
      w.action === 'hurt' ||
      w.action === 'taunt' ||
      w.action === 'pickup' ||
      w.action === 'ropeBounce' ||
      w.action === 'reversed'
    );
  }

  private tryConsumeCombatAction(
    w: WrestlerState,
    opp: WrestlerState,
    inp: InputState,
    fromGuard = false
  ): boolean {
    if (!w.bufferAction) return false;

    if (w.bufferAction === 'counter' && !fromGuard && !w.hasChair) {
      w.bufferAction = null;
      w.action = 'guard';
      w.actionTimer = 0;
      w.actionDuration = 0.25;
      if (w.counterCooldown <= 0) {
        w.counterWindow = 0.26;
        w.counterCooldown = 0.42;
        this.spawnRingWave(w.x, 0.9, w.z, '#38bdf8', 0.3, 1.3);
      }
      return true;
    }

    if (w.bufferAction === 'special') {
      w.bufferAction = null;
      this.handleSpecialAction(w, opp);
      return true;
    }

    if (w.bufferAction === 'strike') {
      w.bufferAction = null;
      if (w.hasChair) {
        this.startChairSwing(w, opp);
      } else if (
        (opp.action === 'down' || opp.action === 'knockdown') &&
        Math.hypot(opp.x - w.x, opp.z - w.z) < 2.25
      ) {
        this.startGroundStrike(w, opp);
      } else {
        const nextStep = w.comboWindow > 0 ? w.comboStep : 0;
        this.startStrike(w, opp, nextStep);
      }
      return true;
    }

    if (w.bufferAction === 'grapple') {
      w.bufferAction = null;
      // Pick up steel chair if standing right next to it
      if (!w.hasChair && this.tryPickupChair(w)) return true;
      // If holding chair, swing it!
      if (w.hasChair) {
        this.startChairSwing(w, opp);
        return true;
      }
      // If opponent is down, haul them up groggy so you can slam/finish them!
      if (opp.action === 'down' && Math.hypot(opp.x - w.x, opp.z - w.z) < 2.1) {
        this.haulUpOpponent(w, opp);
        return true;
      }
      this.startGrappleAttempt(w, opp, inp);
      return true;
    }

    if (w.bufferAction === 'run') {
      w.bufferAction = null;
      const mag = Math.hypot(inp.moveX, inp.moveZ);
      if (mag > 0.2) {
        w.facing = Math.atan2(inp.moveZ, inp.moveX);
      } else {
        w.facing = Math.atan2(opp.z - w.z, opp.x - w.x);
      }
      w.action = 'run';
      w.actionTimer = 0;
      w.actionDuration = 1.0;
      return true;
    }

    return false;
  }

  private handleSpecialAction(w: WrestlerState, opp: WrestlerState): void {
    // 1. If opponent is down & in generous slide range -> PIN!
    const dist = Math.hypot(opp.x - w.x, opp.z - w.z);
    if (opp.action === 'down' && dist < 3.25) {
      if (w.hasChair) this.dropChair(w);
      this.startPin(w, opp);
      return;
    }
    // 2. If chair is right under feet & no finisher ready -> grab it!
    if (!w.hasChair && w.finishers === 0 && this.tryPickupChair(w)) {
      return;
    }
    // 3. If Finisher stocked & rival standing/whipped/guarding in range -> SLAMDOWN! FINISHER!
    if (
      w.finishers > 0 &&
      dist < 2.95 &&
      opp.invuln <= 0 &&
      (this.isStanding(opp) || opp.action === 'guard' || opp.action === 'whipped')
    ) {
      if (w.hasChair) this.dropChair(w);
      this.startFinisher(w, opp);
      return;
    }
    // 4. Otherwise perform a crowd-pumping TAUNT to build momentum & hype!
    if (w.action !== 'taunt') {
      w.action = 'taunt';
      w.actionTimer = 0;
      w.actionDuration = 0.56;
      w.facing = Math.PI * 0.5;
      this.addMomentum(w, 16);
      if (w.slot === 0) {
        this.hype = clamp(this.hype + 0.08, 0, 1);
        this.addScore(100, w.x, 2.2, w.z, 'OH YEAH!', '#fde047', 0.92);
      }
      this.spawnFlashBurst(7);
      if (this.isAudioLive()) this.sound.crowdPop(0.55, 0.9);
    }
  }

  private startStrike(w: WrestlerState, opp: WrestlerState, step: number): void {
    this.softAutoAim(w, opp, 3.0);
    w.action = 'strike';
    w.actionTimer = 0;
    w.comboStep = step;
    w.actionDuration = step === 0 ? 0.25 : step === 1 ? 0.28 : 0.39;
    w.strikeHitDone = false;
    w.smearEmitted = false;
    if (this.isAudioLive()) this.sound.playWhoosh(step === 2 ? 0.85 : 1.05 + step * 0.12);
  }

  private startRunStrike(w: WrestlerState, opp: WrestlerState): void {
    this.softAutoAim(w, opp, 3.4);
    w.action = 'runStrike';
    w.actionTimer = 0;
    w.actionDuration = 0.5;
    w.strikeHitDone = false;
    w.smearEmitted = false;
    if (this.isAudioLive()) this.sound.playWhoosh(0.8);
  }

  private startGroundStrike(w: WrestlerState, opp: WrestlerState): void {
    w.facing = Math.atan2(opp.z - w.z, opp.x - w.x);
    w.action = 'groundStrike';
    w.actionTimer = 0;
    w.actionDuration = 0.56;
    w.strikeHitDone = false;
    if (this.isAudioLive()) this.sound.playWhoosh(0.92);
  }

  private startChairSwing(w: WrestlerState, opp: WrestlerState): void {
    this.softAutoAim(w, opp, 3.1);
    w.action = 'chairSwing';
    w.actionTimer = 0;
    w.actionDuration = 0.54;
    w.strikeHitDone = false;
    w.smearEmitted = false;
    if (this.isAudioLive()) this.sound.playWhoosh(0.72);
  }

  private startGrappleAttempt(w: WrestlerState, opp: WrestlerState, inp: InputState): void {
    this.softAutoAim(w, opp, 2.75);
    w.action = 'grappleAttempt';
    w.actionTimer = 0;
    w.actionDuration = 0.34;
    w.strikeHitDone = false;
    w.moveKind = this.pickGrappleKind(w, opp, inp);
  }

  private pickGrappleKind(w: WrestlerState, opp: WrestlerState, inp: InputState): GrappleKind {
    // Catching a rebounding opponent always converts into a Spinebuster
    if (opp.action === 'whipped') return 'spinebuster';
    // Up = Vertical Suplex, Down = DDT, Left/Right or Run = Irish Whip, Neutral = Body Slam
    if (inp.runHeld || (Math.abs(inp.moveX) > 0.6 && Math.abs(inp.moveZ) < 0.55)) {
      return 'irishWhip';
    }
    if (inp.moveZ < -0.5) return 'suplex';
    if (inp.moveZ > 0.5) return 'ddt';
    // Alternate nicely on CPU / neutral grapples for awesome variety
    if (w.lastMoveTag === 'bodySlam') return 'suplex';
    return 'bodySlam';
  }

  private startGrappleMove(w: WrestlerState, opp: WrestlerState, kind: GrappleKind): void {
    if (opp.hasChair) this.dropChair(opp);
    const dur =
      kind === 'irishWhip'
        ? 0.42
        : kind === 'spinebuster'
          ? 0.62
          : kind === 'ddt'
            ? 0.68
            : kind === 'suplex'
              ? 0.86
              : 0.76;

    const toOpp = Math.atan2(opp.z - w.z, opp.x - w.x);
    w.facing = toOpp;
    // Keep paired grapple comfortably inside ring bounds
    w.x = clamp(w.x, -RING_PLAYER_BOUND + 0.55, RING_PLAYER_BOUND - 0.55);
    w.z = clamp(w.z, -RING_PLAYER_BOUND + 0.55, RING_PLAYER_BOUND - 0.55);

    w.action = 'grappleMove';
    w.actionTimer = 0;
    w.actionDuration = dur;
    w.moveKind = kind;
    w.moveOriginX = w.x;
    w.moveOriginZ = w.z;
    w.moveImpactDone = false;
    w.vx = 0;
    w.vz = 0;

    opp.action = 'grappled';
    opp.actionTimer = 0;
    opp.actionDuration = dur;
    opp.moveKind = kind;
    opp.facing = toOpp + Math.PI;
    opp.x = w.x + Math.cos(toOpp) * 0.78;
    opp.z = w.z + Math.sin(toOpp) * 0.78;
    opp.vx = 0;
    opp.vz = 0;

    this.spawnHitSparks((w.x + opp.x) * 0.5, 1.35, (w.z + opp.z) * 0.5, '#e0f2fe', 6);
    if (this.isAudioLive()) this.sound.playHit(false, 0);
  }

  private updateGrappleMove(w: WrestlerState, opp: WrestlerState): void {
    const t = w.actionTimer / w.actionDuration;
    const impactT =
      w.moveKind === 'irishWhip'
        ? 0.58
        : w.moveKind === 'ddt'
          ? 0.66
          : w.moveKind === 'spinebuster'
            ? 0.7
            : w.moveKind === 'suplex'
              ? 0.74
              : 0.76;

    if (!w.moveImpactDone && t >= impactT) {
      w.moveImpactDone = true;
      const fx = Math.cos(w.facing);
      const fz = Math.sin(w.facing);

      if (w.moveKind === 'irishWhip') {
        // Fling opponent across the ring into the ropes!
        let dirX = fx;
        let dirZ = fz;
        // Prefer strong horizontal whip across the hard-cam so it looks iconic!
        if (Math.abs(dirX) >= Math.abs(dirZ)) {
          dirX = dirX >= 0 ? 1 : -1;
          dirZ *= 0.25;
        }
        const dl = Math.hypot(dirX, dirZ) || 1;
        opp.action = 'whipped';
        opp.actionTimer = 0;
        opp.actionDuration = 1.25;
        opp.whipDirX = dirX / dl;
        opp.whipDirZ = dirZ / dl;
        opp.whipRebounded = false;
        opp.x = clamp(w.x + opp.whipDirX * 0.95, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
        opp.z = clamp(w.z + opp.whipDirZ * 0.95, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
        this.addMomentum(w, 10);
        if (w.slot === 0) {
          this.addScore(150, opp.x, 1.85, opp.z, 'IRISH WHIP!', '#7dd3fc', 0.92);
        }
        if (this.isAudioLive()) this.sound.playWhoosh(0.75);
      } else {
        // Thunderous Slam impact! (landing spots mirror the final frame of each victim pose)
        const lo = -RING_PLAYER_BOUND + 0.3;
        const hi = RING_PLAYER_BOUND - 0.3;
        let landX = clamp(w.x + fx * 1.1, lo, hi);
        let landZ = clamp(w.z + fz * 1.1, lo, hi);
        let dmg = 16;
        let label = 'BODY SLAM!';
        let pts = 260;
        if (w.moveKind === 'suplex') {
          // Behind the attacker and offset to their right so the bodies lie side by side
          landX = clamp(w.x - fx * 1.15 - fz * 0.55, lo, hi);
          landZ = clamp(w.z - fz * 1.15 + fx * 0.55, lo, hi);
          dmg = 19;
          label = 'SUPLEX!';
          pts = 320;
        } else if (w.moveKind === 'ddt') {
          landX = clamp(w.x + fx * 0.25, lo, hi);
          landZ = clamp(w.z + fz * 0.25, lo, hi);
          dmg = 18;
          label = 'DDT!';
          pts = 300;
        } else if (w.moveKind === 'spinebuster') {
          landX = clamp(w.x + fx * 1.5, lo, hi);
          landZ = clamp(w.z + fz * 1.5, lo, hi);
          dmg = 21;
          label = 'SPINEBUSTER!';
          pts = 360;
        }
        opp.x = landX;
        opp.z = landZ;
        opp.action = 'down';
        opp.actionTimer = 0;
        opp.downTimer = this.calcDownDuration(opp, false);

        this.triggerMatSlam(landX, landZ, 1.05);
        this.addShake(11);
        this.hitstop = 0.08;
        this.spawnFlashBurst(8);
        this.applyDamage(w, opp, dmg, 19, label, w.moveKind, pts);
        if (this.isAudioLive()) this.sound.crowdPop(0.65, 1.0);
      }
    }

    if (t >= 1) {
      w.action = 'idle';
      // Gently separate attacker & downed opponent
      if (opp.action === 'down') {
        w.x = clamp(w.x - Math.cos(w.facing) * 0.4, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
        w.z = clamp(w.z - Math.sin(w.facing) * 0.4, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
      }
    }
  }

  private startFinisher(w: WrestlerState, opp: WrestlerState): void {
    if (opp.hasChair) this.dropChair(opp);
    w.finishers = Math.max(0, w.finishers - 1);
    const kind: FinisherKind = w.def.finisherKind;
    const dur = 1.08;

    const toOpp = Math.atan2(opp.z - w.z, opp.x - w.x);
    w.facing = toOpp;
    w.x = clamp(w.x, -RING_PLAYER_BOUND + 0.9, RING_PLAYER_BOUND - 0.9);
    w.z = clamp(w.z, -RING_PLAYER_BOUND + 0.9, RING_PLAYER_BOUND - 0.9);

    w.action = 'finisherMove';
    w.actionTimer = 0;
    w.actionDuration = dur;
    w.finisherKind = kind;
    w.moveImpactDone = false;
    w.invuln = dur + 0.3;

    opp.action = 'finisherVictim';
    opp.actionTimer = 0;
    opp.actionDuration = dur;
    opp.finisherKind = kind;
    opp.facing = toOpp + Math.PI;
    opp.x = w.x + Math.cos(toOpp) * 0.85;
    opp.z = w.z + Math.sin(toOpp) * 0.85;
    opp.invuln = dur;

    // Dramatic PS1 SLAMDOWN! Finisher presentation!
    this.finisherFx = 1.0;
    this.screenFlash = 0.55;
    this.screenFlashColor = '#bae6fd';
    this.camera.roll = w.slot === 0 ? -0.055 : 0.055;
    this.camera.zoomBias = -2.25;
    this.hitstop = 0.09;
    this.finisherBanner = `${w.def.finisherName}!`;
    this.finisherBannerTimer = 1.35;
    this.setTitantron('SLAMDOWN!', w.def.finisherName, 2.8);
    this.spawnFlashBurst(24);
    this.spawnRingWave(w.x, 0.25, w.z, '#facc15', 0.4, 3.2);
    if (w.slot === 0) this.hype = clamp(this.hype + 0.28, 0, 1);
    if (this.isAudioLive()) this.sound.playFinisherSting();
    this.emitHud(true);
  }

  private updateFinisherMove(w: WrestlerState, opp: WrestlerState): void {
    const t = w.actionTimer / w.actionDuration;
    this.finisherFx = Math.max(this.finisherFx, t < 0.72 ? 0.72 : 0);

    if (!w.moveImpactDone && t >= 0.68) {
      w.moveImpactDone = true;
      const fx = Math.cos(w.facing);
      const fz = Math.sin(w.facing);
      const push = FINISHER_LANDING_PUSH[w.finisherKind];
      const landX = clamp(opp.x + fx * push, -RING_PLAYER_BOUND + 0.3, RING_PLAYER_BOUND - 0.3);
      const landZ = clamp(opp.z + fz * push, -RING_PLAYER_BOUND + 0.3, RING_PLAYER_BOUND - 0.3);
      opp.x = landX;
      opp.z = landZ;

      this.justFinishedFlag[opp.slot] = true;
      this.triggerMatSlam(landX, landZ, 1.65);
      this.addShake(20);
      this.hitstop = 0.145;
      this.screenFlash = 0.68;
      this.screenFlashColor = '#fef08a';
      this.spawnHitSparks(landX, 0.85, landZ, '#facc15', 22);
      this.spawnRingWave(landX, 0.08, landZ, '#facc15', 0.3, 3.8);
      this.spawnFlashBurst(20);
      this.spawnCornerPyro(0.45);
      this.applyDamage(w, opp, 36, 0, 'SLAMDOWN!', 'finisher', 1000);
      if (this.isAudioLive()) this.sound.crowdPop(1.0, 2.0);
    }

    if (t >= 1) {
      w.action = 'idle';
      opp.action = 'down';
      opp.actionTimer = 0;
      opp.downTimer = this.calcDownDuration(opp, true);
      opp.invuln = 0;
      w.x = clamp(w.x - Math.cos(w.facing) * 0.45, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
      w.z = clamp(w.z - Math.sin(w.facing) * 0.45, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
    }
  }

  private haulUpOpponent(w: WrestlerState, opp: WrestlerState): void {
    w.facing = Math.atan2(opp.z - w.z, opp.x - w.x);
    w.action = 'pickup';
    w.actionTimer = 0;
    w.actionDuration = 0.3;
    opp.action = 'idle';
    opp.groggy = 1.25;
    opp.downTimer = 0;
    opp.invuln = 0;
    opp.x = clamp(w.x + Math.cos(w.facing) * 1.15, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
    opp.z = clamp(w.z + Math.sin(w.facing) * 1.15, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
    this.spawnFootDust(opp.x, opp.z);
  }

  private checkStrikeHit(
    w: WrestlerState,
    opp: WrestlerState,
    kind: 'strike' | 'runStrike' | 'chair'
  ): void {
    if (opp.invuln > 0) return;
    const isHittable =
      this.isStanding(opp) || opp.action === 'guard' || opp.action === 'whipped';
    if (!isHittable) return;

    const dx = opp.x - w.x;
    const dz = opp.z - w.z;
    const dist = Math.hypot(dx, dz);
    const reach = kind === 'chair' ? 2.25 : kind === 'runStrike' ? 2.05 : w.comboStep === 2 ? 1.95 : 1.78;
    if (dist > reach) return;

    // Facing cone check (generous so arcade brawling feels awesome)
    const fx = Math.cos(w.facing);
    const fz = Math.sin(w.facing);
    const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
    if (dot < 0.22) return;

    w.strikeHitDone = true;

    // 1. Check timed REVERSAL!
    if (opp.counterWindow > 0 && kind !== 'chair') {
      this.triggerReversal(opp, w);
      return;
    }

    // 2. Check passive held GUARD (blocks light strikes, chair crushes guard!)
    if (opp.action === 'guard' && kind !== 'chair') {
      const chip = kind === 'runStrike' ? 3 : 2;
      opp.hp = Math.max(1, opp.hp - chip);
      opp.vx = fx * 3.2;
      opp.vz = fz * 3.2;
      opp.hitFlash = 0.08;
      opp.flashColor = '#7dd3fc';
      this.addMomentum(opp, 4);
      this.spawnHitSparks((w.x + opp.x) * 0.5, 1.42, (w.z + opp.z) * 0.5, '#7dd3fc', 7);
      if (this.isAudioLive()) this.sound.playBlock();
      return;
    }

    // 3. Clean Hit!
    const hx = (w.x + opp.x) * 0.5;
    const hz = (w.z + opp.z) * 0.5;
    const heavy = kind === 'chair' || kind === 'runStrike' || w.comboStep === 2;

    if (opp.hasChair && heavy) this.dropChair(opp);

    if (kind === 'chair') {
      this.chair.durability--;
      this.addShake(15);
      this.hitstop = 0.095;
      this.screenFlash = 0.35;
      this.screenFlashColor = '#fef08a';
      this.spawnHitSparks(hx, 1.65, hz, '#facc15', 18);
      this.spawnSweat(hx, 1.65, hz, fx, fz, 10);
      this.spawnFlashBurst(12);
      if (this.isAudioLive()) this.sound.playChairClang();
      this.knockDown(opp, fx * 5.2, fz * 5.2);
      this.applyDamage(w, opp, 24, 24, 'CLANG!!', 'chair', 500);
      if (this.chair.durability <= 0) {
        this.shatterChair(w);
      }
      return;
    }

    if (kind === 'runStrike') {
      const label = w.def.id === 'relampago' ? 'DROPKICK!' : 'CLOTHESLINE!';
      this.addShake(11);
      this.hitstop = 0.072;
      this.spawnHitSparks(hx, 1.48, hz, '#fde047', 13);
      this.spawnSweat(hx, 1.55, hz, fx, fz, 8);
      this.spawnFlashBurst(7);
      if (this.isAudioLive()) this.sound.playHit(true, 2);
      this.knockDown(opp, fx * 5.6, fz * 5.6);
      this.applyDamage(w, opp, 15, 18, label, 'runStrike', 320);
      if (this.isAudioLive()) this.sound.crowdPop(0.45, 0.75);
      return;
    }

    // Standard 3-hit strike combo
    const isFinisherHit = w.comboStep === 2 || opp.recentHits >= 3;
    opp.recentHits++;
    opp.recentHitsDecay = 1.4;
    const dmg = w.comboStep === 0 ? 6 : w.comboStep === 1 ? 8 : 13;
    const mom = w.comboStep === 0 ? 8 : w.comboStep === 1 ? 10 : 15;
    const pts = w.comboStep === 0 ? 60 : w.comboStep === 1 ? 90 : 180;

    this.addShake(isFinisherHit ? 9 : 4.2);
    this.hitstop = isFinisherHit ? 0.062 : 0.036;
    this.spawnHitSparks(hx, 1.48, hz, isFinisherHit ? '#facc15' : '#ffffff', isFinisherHit ? 11 : 7);
    this.spawnSweat(hx, 1.55, hz, fx, fz, isFinisherHit ? 7 : 4);
    if (this.isAudioLive()) this.sound.playHit(isFinisherHit, w.comboStep);

    if (isFinisherHit) {
      this.knockDown(opp, fx * 4.8, fz * 4.8);
      opp.recentHits = 0;
    } else {
      opp.action = 'hurt';
      opp.actionTimer = 0;
      opp.actionDuration = 0.34;
      opp.vx = fx * 2.9;
      opp.vz = fz * 2.9;
      opp.facing = Math.atan2(-fz, -fx);
    }
    this.applyDamage(
      w,
      opp,
      dmg,
      mom,
      isFinisherHit ? 'POW!' : '',
      `strike${w.comboStep}`,
      pts
    );
  }

  private triggerReversal(defender: WrestlerState, attacker: WrestlerState): void {
    const dx = attacker.x - defender.x;
    const dz = attacker.z - defender.z;
    const d = Math.hypot(dx, dz) || 1;

    defender.action = 'reversed';
    defender.actionTimer = 0;
    defender.actionDuration = 0.24;
    defender.invuln = 0.45;
    defender.hitFlash = 0.18;
    defender.flashColor = '#38bdf8';

    attacker.action = 'hurt';
    attacker.actionTimer = 0;
    attacker.actionDuration = 0.68;
    attacker.groggy = 1.05;
    attacker.vx = (dx / d) * 4.4;
    attacker.vz = (dz / d) * 4.4;
    if (attacker.hasChair) this.dropChair(attacker);

    this.hitstop = 0.11;
    this.addShake(9);
    this.screenFlash = 0.25;
    this.screenFlashColor = '#38bdf8';
    this.spawnHitSparks(defender.x + (dx / d) * 0.5, 1.45, defender.z + (dz / d) * 0.5, '#38bdf8', 15);
    this.spawnRingWave(defender.x, 0.9, defender.z, '#38bdf8', 0.3, 2.2);
    this.spawnFlashBurst(9);
    this.addMomentum(defender, 24);
    if (defender.slot === 0) {
      this.hype = clamp(this.hype + 0.14, 0, 1);
      this.addScore(450, defender.x, 2.25, defender.z, 'REVERSAL!', '#38bdf8', 1.15);
    } else {
      this.spawnCallout('REVERSED!', defender.x, 2.2, defender.z, '#f87171', '#091536', 1.0);
    }
    if (this.isAudioLive()) this.sound.playReversal();
  }

  private knockDown(w: WrestlerState, vx: number, vz: number): void {
    w.action = 'knockdown';
    w.actionTimer = 0;
    w.actionDuration = 0.44;
    w.vx = vx;
    w.vz = vz;
    w.downTimer = this.calcDownDuration(w, false);
    w.facing = Math.atan2(-vz, -vx);
  }

  private calcDownDuration(w: WrestlerState, fromFinisher: boolean): number {
    const ratio = w.hp / w.maxHp;
    if (fromFinisher) return clamp(3.4 + (1 - ratio) * 1.4, 3.2, 4.8);
    if (ratio <= 0.18) return 2.95;
    if (ratio <= 0.42) return 2.05;
    return 1.35;
  }

  private applyDamage(
    attacker: WrestlerState,
    victim: WrestlerState,
    baseDmg: number,
    momGain: number,
    calloutLabel: string,
    moveTag: string,
    basePoints: number
  ): void {
    const dmg = Math.max(1, Math.round(baseDmg * attacker.def.stats.damageMult));
    victim.hp = Math.max(0, victim.hp - dmg);
    victim.hitFlash = 0.14;
    victim.flashColor = '#ffffff';

    // Variety bonus encourages mixing punches, slams, whips, ropes & chairs!
    const variety = attacker.lastMoveTag !== moveTag ? 1.2 : 1.0;
    attacker.lastMoveTag = moveTag;

    this.addMomentum(attacker, momGain * variety);
    this.addMomentum(victim, momGain * 0.26); // Comback spirit!

    if (attacker.slot === 0 && this.phase === 'playing') {
      this.comboCount++;
      this.comboTimer = 2.6;
      this.hype = clamp(this.hype + (baseDmg >= 15 ? 0.09 : 0.032) * variety, 0, 1);
      const starMult = 1 + Math.floor(this.hype * 4);
      const comboMult = 1 + Math.min(7, this.comboCount - 1) * 0.15;
      const pts = Math.round(basePoints * starMult * comboMult * variety);
      this.addScore(
        pts,
        victim.x,
        calloutLabel ? 2.15 : 1.75,
        victim.z,
        calloutLabel || `+${pts}`,
        baseDmg >= 30 ? '#facc15' : baseDmg >= 15 ? '#fde047' : '#e0f2fe',
        baseDmg >= 30 ? 1.28 : baseDmg >= 15 ? 1.05 : 0.72
      );
    } else if (calloutLabel && this.phase === 'playing') {
      this.spawnCallout(calloutLabel, victim.x, 2.05, victim.z, '#fca5a5', '#091536', 0.96);
    }
  }

  private addMomentum(w: WrestlerState, amount: number): void {
    if (amount <= 0) return;
    w.momentum += amount * w.def.stats.momentumMult;
    while (w.momentum >= 100) {
      if (w.finishers < MAX_FINISHERS) {
        w.momentum -= 100;
        w.finishers++;
        if (w.slot === 0 && this.phase === 'playing') {
          this.spawnCallout('SLAMDOWN READY!', w.x, 2.45, w.z, '#facc15', '#091536', 1.15);
          this.spawnRingWave(w.x, 0.2, w.z, '#facc15', 0.35, 2.4);
          this.sound.playSpecialReady();
          this.sound.crowdPop(0.55, 0.9);
          this.emitHud(true);
        }
      } else {
        w.momentum = 100;
        break;
      }
    }
  }

  private addScore(
    pts: number,
    wx: number,
    wy: number,
    wz: number,
    label: string,
    color: string,
    scale: number
  ): void {
    this.score += pts;
    if (this.score > this.highScore) this.highScore = this.score;
    const sub = label.startsWith('+') ? undefined : `+${pts}`;
    this.spawnCallout(label, wx, wy, wz, color, '#091536', scale, sub);
  }

  // ==================== PIN & KICKOUT ====================

  private startPin(attacker: WrestlerState, victim: WrestlerState): void {
    // Textbook perpendicular lateral-press across the opponent's chest
    attacker.facing = victim.facing + Math.PI * 0.5;
    attacker.action = 'pinning';
    attacker.actionTimer = 0;
    attacker.pinCount = 0;
    attacker.pinBeatTimer = 0;
    attacker.vx = 0;
    attacker.vz = 0;

    victim.action = 'pinned';
    victim.actionTimer = 0;
    victim.kickoutMeter = 0.08;
    victim.vx = 0;
    victim.vz = 0;

    // Determine dramatic CPU kickout timing!
    if (victim.slot === 1) {
      const ratio = victim.hp / victim.maxHp;
      const fin = this.justFinishedFlag[1];
      if (ratio <= 0.14 || (fin && ratio <= 0.32)) {
        attacker.cpuKickoutAt = -1; // Clean 1-2-3 pinfall!
      } else if (ratio <= 0.36 || (fin && ratio <= 0.52)) {
        attacker.cpuKickoutAt = 2.72 + Math.random() * 0.16; // Thrilling 2.9 near-fall!
      } else {
        attacker.cpuKickoutAt = 1.45 + Math.random() * 0.35; // Kicks out after 1
      }
    }

    this.referee.state = 'slide';
    this.triggerMatSlam(attacker.x, attacker.z, 0.4);
    this.spawnFlashBurst(8);
    if (this.isAudioLive()) this.sound.crowdPop(0.55, 0.9);
    this.emitHud(true);
  }

  private performKickout(victim: WrestlerState, attacker: WrestlerState, wasNearFall: boolean): void {
    victim.action = 'kickout';
    victim.actionTimer = 0;
    victim.actionDuration = 0.42;
    victim.invuln = 0.95;
    victim.kickoutMeter = 0;
    this.justFinishedFlag[victim.slot] = false;

    // Fighting-spirit tiny recovery when player kicks out at 2!
    if (victim.slot === 0 && victim.hp < victim.maxHp * 0.25) {
      victim.hp = Math.min(victim.maxHp, victim.hp + Math.round(victim.maxHp * 0.1));
    }

    const pushAng = Math.atan2(attacker.z - victim.z, attacker.x - victim.x) || 0;
    attacker.action = 'hurt';
    attacker.actionTimer = 0;
    attacker.actionDuration = 0.55;
    attacker.vx = Math.cos(pushAng) * 5.2;
    attacker.vz = Math.sin(pushAng) * 5.2;
    attacker.pinCount = 0;

    this.referee.state = 'waveOff';
    this.addShake(9);
    this.spawnRingWave(victim.x, 0.25, victim.z, '#ffffff', 0.3, 2.3);
    this.spawnFlashBurst(12);
    this.spawnCallout(
      wasNearFall ? 'KICKOUT!! 2.9!' : 'KICKOUT!',
      victim.x,
      1.95,
      victim.z,
      wasNearFall ? '#facc15' : '#ffffff',
      '#091536',
      wasNearFall ? 1.22 : 1.0
    );
    this.setTitantron('KICKOUT!', wasNearFall ? 'UNBELIEVABLE!' : 'STILL IN IT!', 1.8);
    if (this.isAudioLive()) this.sound.crowdPop(wasNearFall ? 0.9 : 0.55, 1.3);
    this.emitHud(true);
  }

  private resolvePinVictory(winner: WrestlerState, loser: WrestlerState): void {
    if (this.phase === 'title') {
      // Attract mode immediately keeps going
      this.performKickout(loser, winner, true);
      return;
    }
    winner.action = 'victory';
    winner.actionTimer = 0;
    winner.pinCount = 0;
    loser.action = 'down';
    loser.downTimer = 99;
    this.referee.state = 'victory';

    if (winner.slot === 0) {
      this.wins++;
      const speedBonus = Math.max(0, Math.round((75 - this.matchTime) * 28));
      const hpBonus = Math.round((winner.hp / winner.maxHp) * 1200);
      const roundBonus = 1500 * this.round + speedBonus + hpBonus;
      this.lastRoundBonus = roundBonus;
      this.score += roundBonus;
      if (this.score > this.highScore) this.highScore = this.score;

      this.phase = 'roundWin';
      this.phaseTimer = 3.1;
      this.pyroTimer = 2.0;
      const isChamp = this.round >= 4;
      this.showBanner(
        isChamp ? 'CHAMPION!' : 'WINNER!',
        `1-2-3 PINFALL • +${roundBonus.toLocaleString()} BONUS`,
        3.0,
        'gold'
      );
      this.setTitantron(winner.def.name, isChamp ? 'NEW CHAMPION!' : 'WINNER!', 4.0);
      this.spawnCornerPyro(1.3);
      this.spawnFlashBurst(26);
      this.sound.playPyro();
    } else {
      this.phase = 'gameover';
      this.phaseTimer = 0;
      this.sound.setMusicActive(false);
      this.isNewHigh = isQualifyingScore(this.score);
      this.showBanner('DEFEATED', `PINNED IN ROUND ${this.round}`, 4.0, 'red');
      this.setTitantron(winner.def.name, 'WINS BY PINFALL', 5.0);
      this.spawnFlashBurst(16);
    }
    this.emitHud(true);
  }

  // ==================== ROPES, CHAIR, REFEREE, SEPARATION ====================

  private checkRopeHit(w: WrestlerState, isWhip: boolean): void {
    const edge = RING_PLAYER_BOUND - 0.14;
    let side: 0 | 1 | 2 | 3 | -1 = -1;
    let bounceX = 0;
    let bounceZ = 0;
    let hitPos = 0;

    if (w.z <= -edge && w.vz < -1) {
      side = 0;
      bounceX = 0;
      bounceZ = 1;
      hitPos = clamp(w.x / RING_HALF, -0.85, 0.85);
    } else if (w.z >= edge && w.vz > 1) {
      side = 1;
      bounceX = 0;
      bounceZ = -1;
      hitPos = clamp(w.x / RING_HALF, -0.85, 0.85);
    } else if (w.x <= -edge && w.vx < -1) {
      side = 2;
      bounceX = 1;
      bounceZ = 0;
      hitPos = clamp(w.z / RING_HALF, -0.85, 0.85);
    } else if (w.x >= edge && w.vx > 1) {
      side = 3;
      bounceX = -1;
      bounceZ = 0;
      hitPos = clamp(w.z / RING_HALF, -0.85, 0.85);
    }

    if (side === -1) return;

    const rope = this.ropes[side];
    rope.vel = 11.5;
    rope.hitPos = hitPos;

    w.action = 'ropeBounce';
    w.actionTimer = 0;
    w.actionDuration = 0.19;
    w.vx = 0;
    w.vz = 0;
    w.whipRebounded = isWhip;
    w.whipDirX = isWhip ? -bounceX : bounceX;
    w.whipDirZ = isWhip ? -bounceZ : bounceZ;
    w.facing = Math.atan2(bounceZ, bounceX);

    this.addShake(4.2);
    this.spawnHitSparks(w.x - bounceX * 0.35, 1.15, w.z - bounceZ * 0.35, '#bae6fd', 6);
    if (this.isAudioLive()) this.sound.playRopeBounce();
  }

  private updateRingPhysics(dt: number): void {
    // Damped harmonic spring for all 4 rope sides
    const k = 155;
    const damp = 10.5;
    for (const r of this.ropes) {
      const acc = -k * r.deflect - damp * r.vel;
      r.vel += acc * dt;
      r.deflect += r.vel * dt;
      if (Math.abs(r.deflect) < 0.002 && Math.abs(r.vel) < 0.002) {
        r.deflect = 0;
        r.vel = 0;
      }
    }

    // Springy vertical canvas mat bounce
    const mk = 240;
    const md = 15;
    this.matBounceVel += (-mk * this.matBounce - md * this.matBounceVel) * dt;
    this.matBounce += this.matBounceVel * dt;
    if (Math.abs(this.matBounce) < 0.001 && Math.abs(this.matBounceVel) < 0.001) {
      this.matBounce = 0;
      this.matBounceVel = 0;
    }
  }

  private resolveWrestlerSeparation(): void {
    const [a, b] = this.wrestlers;
    const skip =
      a.action === 'grappleMove' ||
      a.action === 'grappled' ||
      a.action === 'finisherMove' ||
      a.action === 'finisherVictim' ||
      a.action === 'pinning' ||
      a.action === 'pinned' ||
      a.action === 'groundStrike' ||
      b.action === 'groundStrike';
    if (skip) return;

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const minDist = a.action === 'down' || b.action === 'down' ? 0.58 : 0.94;
    if (dist < minDist) {
      const nx = dist > 0.001 ? dx / dist : 1;
      const nz = dist > 0.001 ? dz / dist : 0;
      const overlap = (minDist - dist) * 0.5;
      a.x = clamp(a.x - nx * overlap, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
      a.z = clamp(a.z - nz * overlap, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
      b.x = clamp(b.x + nx * overlap, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
      b.z = clamp(b.z + nz * overlap, -RING_PLAYER_BOUND, RING_PLAYER_BOUND);
    }
  }

  private spawnSteelChair(): void {
    const fromLeft = Math.random() < 0.5;
    this.chair = {
      active: true,
      x: fromLeft ? -RING_HALF - 0.1 : RING_HALF + 0.1,
      y: 0.45,
      z: (Math.random() - 0.5) * 3.4,
      vx: fromLeft ? 4.8 : -4.8,
      vy: 2.2,
      vz: (Math.random() - 0.5) * 1.4,
      yaw: Math.random() * Math.PI,
      pitch: 0.25,
      spin: 9,
      durability: 3,
      carrier: null,
    };
    this.spawnCallout('STEEL CHAIR!', fromLeft ? -2.4 : 2.4, 1.55, this.chair.z, '#fde047', '#091536', 0.98);
    if (this.isAudioLive()) {
      this.sound.playWhoosh(0.9);
      this.sound.crowdPop(0.45, 0.8);
    }
  }

  private tryPickupChair(w: WrestlerState): boolean {
    if (!this.chair.active || this.chair.carrier !== null) return false;
    const d = Math.hypot(this.chair.x - w.x, this.chair.z - w.z);
    if (d > 1.65) return false;
    this.chair.carrier = w.slot;
    w.hasChair = true;
    w.action = 'pickup';
    w.actionTimer = 0;
    w.actionDuration = 0.24;
    if (w.slot === 0) {
      this.spawnCallout('GOT CHAIR!', w.x, 1.9, w.z, '#facc15', '#091536', 0.92);
    }
    return true;
  }

  private dropChair(w: WrestlerState): void {
    if (!w.hasChair) return;
    w.hasChair = false;
    this.chair.carrier = null;
    this.chair.x = w.x;
    this.chair.y = 0.85;
    this.chair.z = w.z;
    this.chair.vx = (Math.random() - 0.5) * 4.5;
    this.chair.vy = 2.8;
    this.chair.vz = (Math.random() - 0.5) * 4.5;
    this.chair.spin = 11;
  }

  private shatterChair(w: WrestlerState): void {
    w.hasChair = false;
    for (let i = 0; i < 12; i++) {
      this.particles.push({
        x: w.x + Math.cos(w.facing) * 0.9,
        y: 1.4,
        z: w.z + Math.sin(w.facing) * 0.9,
        vx: (Math.random() - 0.5) * 8,
        vy: 2 + Math.random() * 5.5,
        vz: (Math.random() - 0.5) * 8,
        size: 1.3,
        endSize: 0.4,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.8,
        color: i % 2 === 0 ? '#cbd5e1' : '#facc15',
        kind: 'shard',
        gravity: 14,
      });
    }
    this.chair.active = false;
    this.chair.carrier = null;
    this.chairSpawnTimer = 16 + Math.random() * 5;
  }

  private updateChair(dt: number): void {
    const c = this.chair;
    if (!c.active || c.carrier !== null) return;
    if (c.y > 0 || c.vy > 0) {
      c.vy -= 14 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.yaw += c.spin * dt;
      if (c.y <= 0) {
        c.y = 0;
        c.vy = -c.vy * 0.28;
        if (Math.abs(c.vy) < 0.7) c.vy = 0;
        c.vx *= 0.65;
        c.vz *= 0.65;
        c.spin *= 0.5;
        c.pitch = 0;
        this.spawnFootDust(c.x, c.z);
      }
    } else {
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.vx *= 0.86;
      c.vz *= 0.86;
      c.yaw += c.spin * dt;
      c.spin *= 0.8;
    }
    c.x = clamp(c.x, -RING_PLAYER_BOUND + 0.2, RING_PLAYER_BOUND - 0.2);
    c.z = clamp(c.z, -RING_PLAYER_BOUND + 0.2, RING_PLAYER_BOUND - 0.2);
  }

  private updateReferee(dt: number): void {
    const ref = this.referee;
    ref.animPhase += dt;
    if (ref.slapPulse > 0) ref.slapPulse = Math.max(0, ref.slapPulse - dt * 5.2);

    const [p1, p2] = this.wrestlers;
    const midX = (p1.x + p2.x) * 0.5;
    const midZ = (p1.z + p2.z) * 0.5;

    if (p1.action === 'pinning' || p2.action === 'pinning') {
      const pinner = p1.action === 'pinning' ? p1 : p2;
      const tx = clamp(pinner.x, -RING_PLAYER_BOUND + 0.5, RING_PLAYER_BOUND - 0.5);
      const tz = clamp(pinner.z - 1.35, -RING_PLAYER_BOUND + 0.35, RING_PLAYER_BOUND - 0.35);
      ref.x = lerp(ref.x, tx, dt * 8.5);
      ref.z = lerp(ref.z, tz, dt * 8.5);
      ref.facing = Math.atan2(pinner.z - ref.z, pinner.x - ref.x);
      ref.state = 'count';
      return;
    }

    if (ref.state === 'victory') {
      ref.facing = lerpAngle(ref.facing, Math.PI * 0.5, dt * 5);
      return;
    }

    if (ref.state === 'waveOff') {
      ref.state = 'idle';
    }

    // Hover cleanly behind the fighters so the ref NEVER blocks the player's view!
    const targetX = clamp(midX + (midX > 0 ? -1.4 : 1.4), -RING_PLAYER_BOUND + 0.5, RING_PLAYER_BOUND - 0.5);
    const targetZ = clamp(Math.min(p1.z, p2.z) - 2.1, -RING_PLAYER_BOUND + 0.35, -0.9);
    ref.x = lerp(ref.x, targetX, dt * 2.2);
    ref.z = lerp(ref.z, targetZ, dt * 2.2);
    ref.facing = lerpAngle(ref.facing, Math.atan2(midZ - ref.z, midX - ref.x), dt * 6);
  }

  // ==================== AI CONTROLLER ====================

  private computeAiInput(
    ai: WrestlerState,
    opp: WrestlerState,
    diff: number,
    dt: number
  ): InputState {
    const inp: InputState = {
      moveX: 0,
      moveZ: 0,
      runHeld: false,
      counterHeld: false,
      strikePressed: false,
      grapplePressed: false,
      runPressed: false,
      counterPressed: false,
      specialPressed: false,
    };

    if (ai.action === 'pinned' || ai.action === 'pinning' || ai.action === 'grappled' || ai.action === 'finisherVictim') {
      return inp;
    }

    ai.aiThinkTimer -= dt;
    ai.aiAttackCooldown = Math.max(0, ai.aiAttackCooldown - dt);

    const dx = opp.x - ai.x;
    const dz = opp.z - ai.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist;
    const nz = dz / dist;

    // Reactive guard / timed counter when player swings (fair probability scaling!)
    if (
      this.phase === 'playing' &&
      ai.action === 'idle' &&
      dist < 2.2 &&
      (opp.action === 'strike' || opp.action === 'runStrike') &&
      opp.actionTimer < 0.14
    ) {
      if (Math.random() < diff * 0.045) {
        inp.counterPressed = true;
        inp.counterHeld = true;
        return inp;
      }
    }

    if (ai.aiThinkTimer <= 0) {
      ai.aiThinkTimer = lerp(0.75, 0.28, diff) + Math.random() * 0.25;
      ai.aiCircleDir = Math.random() < 0.5 ? -1 : 1;
      const r = Math.random();
      if (this.chair.active && this.chair.carrier === null && !ai.hasChair && r < 0.26) {
        ai.aiGoal = 'chair';
      } else if (dist > 3.6 && r < 0.42) {
        ai.aiGoal = 'runIn';
      } else if (r < 0.68) {
        ai.aiGoal = 'approach';
      } else if (r < 0.9) {
        ai.aiGoal = 'circle';
      } else {
        ai.aiGoal = 'retreat';
      }
    }

    // If opponent is down: pin when low HP (not in attract mode), else occasionally elbow drop
    if (opp.action === 'down') {
      if (dist > 1.45) {
        inp.moveX = nx;
        inp.moveZ = nz;
      } else if (ai.aiAttackCooldown <= 0) {
        const oppLow = opp.hp / opp.maxHp <= 0.28 || this.justFinishedFlag[opp.slot];
        if (this.phase === 'playing' && oppLow && Math.random() < 0.65) {
          inp.specialPressed = true;
          ai.aiAttackCooldown = 1.6;
        } else if (Math.random() < 0.35 + diff * 0.25) {
          inp.strikePressed = true;
          ai.aiAttackCooldown = 1.1;
        }
      }
      return inp;
    }

    if (ai.aiGoal === 'chair' && this.chair.active && this.chair.carrier === null && !ai.hasChair) {
      const cx = this.chair.x - ai.x;
      const cz = this.chair.z - ai.z;
      const cd = Math.hypot(cx, cz) || 1;
      if (cd < 1.2) {
        inp.grapplePressed = true;
      } else {
        inp.moveX = cx / cd;
        inp.moveZ = cz / cd;
      }
      return inp;
    }

    if (ai.action === 'run') {
      inp.runHeld = true;
      inp.moveX = nx;
      inp.moveZ = nz;
      if (dist < 1.95 && ai.aiAttackCooldown <= 0) {
        inp.strikePressed = true;
        ai.aiAttackCooldown = lerp(1.15, 0.55, diff);
      }
      return inp;
    }

    if (ai.aiGoal === 'runIn' && dist > 3.1 && ai.aiAttackCooldown <= 0.2) {
      inp.moveX = nx;
      inp.moveZ = nz;
      inp.runPressed = true;
      inp.runHeld = true;
      ai.aiGoal = 'approach';
      return inp;
    }

    if (dist > 1.65) {
      if (ai.aiGoal === 'circle') {
        inp.moveX = nx * 0.55 - nz * ai.aiCircleDir * 0.7;
        inp.moveZ = nz * 0.55 + nx * ai.aiCircleDir * 0.7;
      } else if (ai.aiGoal === 'retreat' && dist < 3.4) {
        inp.moveX = -nx * 0.7;
        inp.moveZ = -nz * 0.7;
      } else {
        inp.moveX = nx;
        inp.moveZ = nz;
      }
    } else if (ai.aiAttackCooldown <= 0) {
      const roll = Math.random();
      if (ai.finishers > 0 && roll < 0.22 + diff * 0.25) {
        inp.specialPressed = true;
      } else if (ai.hasChair) {
        inp.strikePressed = true;
      } else if (roll < 0.56) {
        inp.strikePressed = true;
      } else if (roll < 0.88) {
        inp.grapplePressed = true;
        // Pick occasional directional grapple
        const dRoll = Math.random();
        if (dRoll < 0.28) inp.moveZ = -1;
        else if (dRoll < 0.55) inp.moveZ = 1;
        else if (dRoll < 0.78) inp.moveX = nx > 0 ? 1 : -1;
      } else if (this.phase === 'title') {
        inp.specialPressed = true; // Fun crowd taunts in attract mode!
      }
      ai.aiAttackCooldown = lerp(1.08, 0.36, diff) + Math.random() * 0.25;
    }

    return inp;
  }

  private softAutoAim(w: WrestlerState, opp: WrestlerState, maxRange: number): void {
    const dist = Math.hypot(opp.x - w.x, opp.z - w.z);
    if (dist <= maxRange && dist > 0.05) {
      w.facing = Math.atan2(opp.z - w.z, opp.x - w.x);
    }
  }

  // ==================== CAMERA & VFX ====================

  private updateCamera(dt: number, frozen: boolean): void {
    const [p1, p2] = this.wrestlers;
    const isPin = p1.action === 'pinning' || p2.action === 'pinning';
    const isFin = p1.action === 'finisherMove' || p2.action === 'finisherMove';
    const isPortrait = this.width < this.height;
    const portraitDist = isPortrait ? 0.85 : 0;

    let tx: number;
    let ty: number;
    let tz: number;
    let lx: number;
    let ly: number;
    let lz: number;

    if (this.phase === 'roundWin') {
      lx = p1.x * 0.85;
      ly = 1.25;
      lz = p1.z * 0.55;
      tx = lx * 0.72;
      ty = 3.2;
      tz = 7.8 + portraitDist;
    } else if (isPin) {
      const pinner = p1.action === 'pinning' ? p1 : p2;
      lx = pinner.x;
      ly = 0.55;
      lz = pinner.z;
      tx = lx * 0.72;
      ty = 2.95;
      tz = 7.9 + portraitDist;
    } else if (isFin) {
      lx = (p1.x + p2.x) * 0.5;
      ly = 1.15;
      lz = (p1.z + p2.z) * 0.5;
      tx = lx * 0.72;
      ty = 3.65;
      tz = 8.9 + portraitDist;
    } else {
      const midX = (p1.x + p2.x) * 0.5;
      const midZ = (p1.z + p2.z) * 0.5;
      const sep = Math.hypot(p1.x - p2.x, p1.z - p2.z);
      const panFactor = isPortrait ? 0.82 : 0.48;
      lx = midX * panFactor;
      ly = 0.78;
      lz = midZ * 0.36 - 0.12;
      const zoomOut = clamp((sep - 2.9) * 0.55, -0.75, 2.3);
      tx = midX * (isPortrait ? 0.72 : 0.36) + (this.phase === 'title' ? Math.sin(this.time * 0.45) * 0.85 : 0);
      ty = 4.8 + zoomOut * 0.22;
      tz = 12.1 + zoomOut + portraitDist + this.camera.zoomBias;
    }

    const follow = frozen ? 0.02 : clamp(dt * 5.2, 0.02, 0.3);
    this.camera.x = lerp(this.camera.x, tx, follow);
    this.camera.y = lerp(this.camera.y, ty, follow);
    this.camera.z = lerp(this.camera.z, tz, follow);
    this.camera.lookX = lerp(this.camera.lookX, lx, follow);
    this.camera.lookY = lerp(this.camera.lookY, ly, follow);
    this.camera.lookZ = lerp(this.camera.lookZ, lz, follow);

    if (!isFin) {
      this.camera.roll = lerp(this.camera.roll, 0, clamp(dt * 5, 0.01, 0.3));
      this.camera.zoomBias = lerp(this.camera.zoomBias, 0, clamp(dt * 4, 0.01, 0.3));
    }

    // Exponentially decaying directional screen shake
    if (this.camera.shakeMag > 0.1) {
      this.camera.shakeX = (Math.random() - 0.5) * 2 * this.camera.shakeMag;
      this.camera.shakeY = (Math.random() - 0.5) * 2 * this.camera.shakeMag;
      this.camera.shakeMag *= Math.pow(0.0015, dt);
    } else {
      this.camera.shakeMag = 0;
      this.camera.shakeX = 0;
      this.camera.shakeY = 0;
    }
  }

  private addShake(mag: number): void {
    this.camera.shakeMag = Math.min(24, Math.max(this.camera.shakeMag, mag));
  }

  private triggerMatSlam(x: number, z: number, intensity: number): void {
    this.matBounceVel = -1.65 * intensity;
    this.spawnRingWave(x, 0.06, z, intensity > 1.2 ? '#facc15' : '#ffffff', 0.25, 1.5 + intensity * 1.4);
    const count = Math.round(7 + intensity * 8);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = (1.6 + Math.random() * 3.2) * intensity;
      this.particles.push({
        x: x + Math.cos(ang) * 0.2,
        y: 0.12,
        z: z + Math.sin(ang) * 0.2,
        vx: Math.cos(ang) * spd,
        vy: 0.45 + Math.random() * 1.4 * intensity,
        vz: Math.sin(ang) * spd,
        size: 1.4 + intensity * 0.6,
        endSize: 3.8 + intensity * 1.4,
        life: 0.34 + Math.random() * 0.2,
        maxLife: 0.54,
        color: '#e2e8f0',
        kind: 'dust',
        gravity: -0.4,
      });
    }
    if (this.isAudioLive()) this.sound.playSlam(intensity);
  }

  private spawnFootDust(x: number, z: number): void {
    this.particles.push({
      x: x + (Math.random() - 0.5) * 0.25,
      y: 0.08,
      z: z + (Math.random() - 0.5) * 0.25,
      vx: (Math.random() - 0.5) * 0.8,
      vy: 0.4 + Math.random() * 0.4,
      vz: (Math.random() - 0.5) * 0.8,
      size: 0.7,
      endSize: 1.9,
      life: 0.24,
      maxLife: 0.24,
      color: '#cbd5e1',
      kind: 'dust',
      gravity: 0,
    });
  }

  private spawnHitSparks(x: number, y: number, z: number, color: string, count: number): void {
    // Center comic impact starburst
    this.particles.push({
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 2.2 + count * 0.12,
      endSize: 0.3,
      life: 0.14,
      maxLife: 0.14,
      color,
      kind: 'star',
      gravity: 0,
    });
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.8 + Math.random() * 5.6;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: (Math.random() - 0.25) * spd,
        vz: Math.sin(ang) * spd,
        size: 1.0,
        endSize: 0.2,
        life: 0.22 + Math.random() * 0.14,
        maxLife: 0.36,
        color: i % 3 === 0 ? '#ffffff' : color,
        kind: 'spark',
        gravity: 9,
      });
    }
  }

  private spawnSweat(x: number, y: number, z: number, fx: number, fz: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        z,
        vx: fx * (2.5 + Math.random() * 3.5) + (Math.random() - 0.5) * 2.2,
        vy: 1.8 + Math.random() * 2.8,
        vz: fz * (2.5 + Math.random() * 3.5) + (Math.random() - 0.5) * 2.2,
        size: 0.75,
        endSize: 0.3,
        life: 0.38,
        maxLife: 0.38,
        color: '#e0f2fe',
        kind: 'sweat',
        gravity: 13,
      });
    }
  }

  private spawnRingWave(
    x: number,
    y: number,
    z: number,
    color: string,
    startSize: number,
    endSize: number
  ): void {
    this.particles.push({
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      size: startSize,
      endSize,
      life: 0.32,
      maxLife: 0.32,
      color,
      kind: 'ring',
      gravity: 0,
    });
  }

  private spawnCornerPyro(scale: number): void {
    const corners: [number, number][] = [
      [-RING_HALF - 0.2, -RING_HALF - 0.2],
      [RING_HALF + 0.2, -RING_HALF - 0.2],
      [-RING_HALF - 0.2, RING_HALF + 0.2],
      [RING_HALF + 0.2, RING_HALF + 0.2],
    ];
    const perPost = Math.max(4, Math.round(14 * scale));
    for (const [cx, cz] of corners) {
      for (let i = 0; i < perPost; i++) {
        const spread = (Math.random() - 0.5) * 2.8;
        const spreadZ = (Math.random() - 0.5) * 2.8;
        this.particles.push({
          x: cx,
          y: 2.1,
          z: cz,
          vx: spread,
          vy: 5.5 + Math.random() * 5.8 * scale,
          vz: spreadZ,
          size: 1.35,
          endSize: 0.2,
          life: 0.55 + Math.random() * 0.4,
          maxLife: 0.95,
          color: i % 3 === 0 ? '#38bdf8' : i % 3 === 1 ? '#fde047' : '#fb923c',
          kind: 'pyro',
          gravity: 9.5,
        });
      }
    }
  }

  private spawnCallout(
    text: string,
    worldX: number,
    worldY: number,
    worldZ: number,
    color: string,
    stroke: string,
    scale: number,
    subText?: string
  ): void {
    if (!text) return;
    this.callouts.push({
      id: this.calloutId++,
      text,
      subText,
      worldX: worldX + (Math.random() - 0.5) * 0.35,
      worldY,
      worldZ,
      color,
      stroke,
      scale,
      life: 0.85,
      maxLife: 0.85,
      vy: 1.15,
    });
    if (this.callouts.length > 12) this.callouts.shift();
  }

  private spawnFlashBurst(count: number): void {
    for (let i = 0; i < count; i++) {
      this.flashes.push({
        nx: 0.04 + Math.random() * 0.92,
        ny: 0.14 + Math.random() * 0.3,
        life: 0.14 + Math.random() * 0.22,
        maxLife: 0.36,
        size: 8 + Math.random() * 14,
      });
    }
    if (this.flashes.length > 44) this.flashes.splice(0, this.flashes.length - 44);
  }

  private updateCameraFlashes(dt: number): void {
    this.flashSpawnTimer -= dt;
    if (this.flashSpawnTimer <= 0) {
      this.flashSpawnTimer = lerp(0.32, 0.09, this.hype) * (0.6 + Math.random() * 0.8);
      this.spawnFlashBurst(1);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      this.flashes[i].life -= dt;
      if (this.flashes[i].life <= 0) this.flashes.splice(i, 1);
    }
  }

  private updateParticlesAndFx(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind !== 'ring' && p.kind !== 'star' && p.y < 0.04) {
        p.y = 0.04;
        p.vy *= -0.25;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
    }
    for (let i = this.smears.length - 1; i >= 0; i--) {
      this.smears[i].life -= dt;
      if (this.smears[i].life <= 0) this.smears.splice(i, 1);
    }
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      c.worldY += c.vy * dt;
      c.vy *= 0.94;
      if (c.life <= 0) this.callouts.splice(i, 1);
    }
  }

  private showBanner(text: string, sub: string, dur: number, color: 'blue' | 'gold' | 'red'): void {
    this.bannerText = text;
    this.bannerSub = sub;
    this.bannerTimer = dur;
    this.bannerColor = color;
  }

  private setTitantron(text: string, sub: string, dur: number): void {
    this.titantronText = text;
    this.titantronSub = sub;
    this.titantronTimer = dur;
  }

  // ==================== RENDER & HUD ====================

  private renderFrame(): void {
    const [p1, p2] = this.wrestlers;
    const pinActive = p1.action === 'pinning' || p2.action === 'pinning';
    const pinByPlayer = p1.action === 'pinning';
    const pinCount = pinByPlayer ? p1.pinCount : p2.pinCount;
    const p2Pinnable =
      p2.hp / p2.maxHp <= 0.3 || (this.justFinishedFlag[1] && p2.hp / p2.maxHp <= 0.48);

    this.ctx.save();
    this.ctx.scale(this.dpr, this.dpr);
    this.renderer.render(this.ctx, this.width, this.height, {
      time: this.time,
      camera: this.camera,
      matBounce: this.matBounce,
      ropes: this.ropes,
      wrestlers: this.wrestlers,
      referee: this.referee,
      chair: this.chair,
      particles: this.particles,
      smears: this.smears,
      callouts: this.callouts,
      flashes: this.flashes,
      hype: this.hype,
      screenFlash: this.screenFlash,
      screenFlashColor: this.screenFlashColor,
      finisherFx: this.finisherFx,
      titantronText: this.titantronText,
      titantronSub: this.titantronSub,
      pinActive,
      pinCount,
      pinCountPulse: this.pinCountPulse,
      pinByPlayer,
      p2Pinnable,
      isTitle: this.phase === 'title',
    });
    this.ctx.restore();
  }

  private getSpecialPrompt(): SpecialPrompt {
    const [p1, p2] = this.wrestlers;
    if (p1.action === 'pinned') return 'kickout';
    const dist = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    if (p2.action === 'down' && dist < 3.25) return 'pin';
    if (
      p1.finishers > 0 &&
      dist < 2.95 &&
      (this.isStanding(p2) || p2.action === 'guard' || p2.action === 'whipped')
    ) {
      return 'finisher';
    }
    if (
      !p1.hasChair &&
      this.chair.active &&
      this.chair.carrier === null &&
      Math.hypot(this.chair.x - p1.x, this.chair.z - p1.z) < 1.65
    ) {
      return 'chair';
    }
    return 'taunt';
  }

  private emitHud(_force: boolean): void {
    const [p1, p2] = this.wrestlers;
    const pinActive = p1.action === 'pinning' || p2.action === 'pinning';
    const pinByPlayer = p1.action === 'pinning';
    const p2Pinnable =
      p2.hp / p2.maxHp <= 0.3 || (this.justFinishedFlag[1] && p2.hp / p2.maxHp <= 0.48);

    this.onHudUpdate({
      phase: this.phase,
      round: this.round,
      roundTitle: getRoundTitle(this.round),
      wins: this.wins,
      score: Math.round(this.score),
      highScore: Math.round(Math.max(this.highScore, this.score)),
      comboCount: this.comboCount,
      comboTimer: this.comboTimer,
      hypeStars: 1 + this.hype * 4,
      matchTime: this.matchTime,
      p1: {
        id: p1.def.id,
        name: p1.def.name,
        shortName: p1.def.shortName,
        finisherName: p1.def.finisherName,
        hp: p1.hp,
        maxHp: p1.maxHp,
        momentum: p1.momentum,
        finishers: p1.finishers,
        color: p1.def.palette.hudPrimary,
        accent: p1.def.palette.hudSecondary,
        isDown: p1.action === 'down',
        isPinned: p1.action === 'pinned',
        kickoutMeter: p1.kickoutMeter,
        hasChair: p1.hasChair,
      },
      p2: {
        id: p2.def.id,
        name: p2.def.name,
        shortName: p2.def.shortName,
        hp: p2.hp,
        maxHp: p2.maxHp,
        momentum: p2.momentum,
        finishers: p2.finishers,
        color: p2.def.palette.hudPrimary,
        accent: p2.def.palette.hudSecondary,
        isDown: p2.action === 'down',
        pinnable: p2Pinnable,
      },
      specialPrompt: this.getSpecialPrompt(),
      pinCount: pinByPlayer ? p1.pinCount : p2.pinCount,
      pinActive,
      pinByPlayer,
      bannerText: this.bannerText,
      bannerSub: this.bannerSub,
      bannerTimer: this.bannerTimer,
      bannerColor: this.bannerColor,
      finisherBanner: this.finisherBanner,
      finisherBannerTimer: this.finisherBannerTimer,
      lastRoundBonus: this.lastRoundBonus,
      muted: this.sound.isMuted(),
      controlsFaded: this.playerActionsTaken >= 8 && this.matchTime > 12,
      isNewHighScore: this.isNewHigh,
    });
  }

  public destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.sound.destroy();
  }
}
