import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Gamepad2,
  Pause,
  Play,
  RotateCcw,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TouchControls } from './components/TouchControls';
import { WrestlerBadge } from './components/WrestlerBadge';
import { SlamdownEngine } from './game/engine';
import { ROSTER, getWrestlerDef } from './game/roster';
import { getTopScore, loadHighScores, saveHighScore } from './game/scores';
import type {
  BufferedAction,
  HighScoreEntry,
  HudSnapshot,
  WrestlerId,
} from './game/types';

function detectTouchDefault(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  round: 1,
  roundTitle: 'OPENING BOUT',
  wins: 0,
  score: 0,
  highScore: getTopScore(),
  comboCount: 0,
  comboTimer: 0,
  hypeStars: 1.5,
  matchTime: 0,
  p1: {
    id: 'stonebreaker',
    name: 'STONEBREAKER',
    shortName: 'STN-BRK',
    finisherName: 'JAWBREAKER STUNNER',
    hp: 110,
    maxHp: 110,
    momentum: 20,
    finishers: 0,
    color: '#facc15',
    accent: '#38bdf8',
    isDown: false,
    isPinned: false,
    kickoutMeter: 0,
    hasChair: false,
  },
  p2: {
    id: 'titan',
    name: 'THE TITAN',
    shortName: 'TITAN',
    hp: 108,
    maxHp: 108,
    momentum: 10,
    finishers: 0,
    color: '#38bdf8',
    accent: '#fbbf24',
    isDown: false,
    pinnable: false,
  },
  specialPrompt: 'taunt',
  pinCount: 0,
  pinActive: false,
  pinByPlayer: false,
  bannerText: '',
  bannerSub: '',
  bannerTimer: 0,
  bannerColor: 'blue',
  finisherBanner: '',
  finisherBannerTimer: 0,
  lastRoundBonus: 0,
  muted: false,
  controlsFaded: false,
  isNewHighScore: false,
};

function hpBarGradient(ratio: number): string {
  if (ratio <= 0.25) return 'from-red-500 via-rose-500 to-red-700';
  if (ratio <= 0.55) return 'from-yellow-300 via-amber-400 to-orange-500';
  return 'from-emerald-300 via-lime-400 to-emerald-600';
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SlamdownEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedId, setSelectedId] = useState<WrestlerId>('stonebreaker');
  const [showTouch, setShowTouch] = useState<boolean>(detectTouchDefault);
  const [showScores, setShowScores] = useState<boolean>(false);
  const [highScores, setHighScores] = useState<HighScoreEntry[]>(() => loadHighScores());
  const [initials, setInitials] = useState<string>('ACE');
  const [scoreSaved, setScoreSaved] = useState<boolean>(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new SlamdownEngine(canvas, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;

    const onFirstTouch = () => setShowTouch(true);
    window.addEventListener('touchstart', onFirstTouch, { once: true, passive: true });

    return () => {
      window.removeEventListener('touchstart', onFirstTouch);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Reset score-saved state when leaving gameover
  useEffect(() => {
    if (hud.phase === 'playing' || hud.phase === 'intro') {
      setScoreSaved(false);
    } else if (hud.phase === 'gameover') {
      setHighScores(loadHighScores());
    }
  }, [hud.phase]);

  // Quick Enter to start on title screen (or dismiss scores modal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Escape' && showScores) {
        setShowScores(false);
      } else if (e.code === 'Enter' && hud.phase === 'title' && !showScores) {
        e.preventDefault();
        engineRef.current?.startGame(selectedId);
      } else if (
        e.code === 'Enter' &&
        hud.phase === 'gameover' &&
        (!hud.isNewHighScore || scoreSaved)
      ) {
        e.preventDefault();
        setScoreSaved(false);
        engineRef.current?.startGame(selectedId);
      } else if (e.code === 'ArrowLeft' && hud.phase === 'title' && !showScores) {
        const idx = ROSTER.findIndex((r) => r.id === selectedId);
        const next = ROSTER[(idx - 1 + ROSTER.length) % ROSTER.length].id;
        setSelectedId(next);
        engineRef.current?.selectWrestler(next);
      } else if (e.code === 'ArrowRight' && hud.phase === 'title' && !showScores) {
        const idx = ROSTER.findIndex((r) => r.id === selectedId);
        const next = ROSTER[(idx + 1) % ROSTER.length].id;
        setSelectedId(next);
        engineRef.current?.selectWrestler(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, hud.isNewHighScore, scoreSaved, selectedId, showScores]);

  const handleSelect = (id: WrestlerId) => {
    setSelectedId(id);
    engineRef.current?.selectWrestler(id);
  };

  const handlePlay = () => {
    setShowScores(false);
    setScoreSaved(false);
    engineRef.current?.startGame(selectedId);
  };

  const handleSaveScore = (e: React.FormEvent) => {
    e.preventDefault();
    if (scoreSaved) return;
    const updated = saveHighScore(initials, hud.score, hud.wins, hud.p1.id);
    setHighScores(updated);
    setScoreSaved(true);
    engineRef.current?.refreshHighScore();
  };

  const handleTouchMove = useCallback((x: number, z: number) => {
    engineRef.current?.setTouchMove(x, z);
  }, []);

  const handleTouchAction = useCallback((action: BufferedAction, pressed: boolean) => {
    engineRef.current?.triggerTouchAction(action, pressed);
  }, []);

  const selectedDef = getWrestlerDef(selectedId);
  const inMatch =
    hud.phase === 'playing' ||
    hud.phase === 'intro' ||
    hud.phase === 'roundWin' ||
    hud.phase === 'paused';

  const p1Ratio = Math.max(0, Math.min(1, hud.p1.hp / Math.max(1, hud.p1.maxHp)));
  const p2Ratio = Math.max(0, Math.min(1, hud.p2.hp / Math.max(1, hud.p2.maxHp)));
  const filledStars = Math.max(1, Math.min(5, Math.floor(hud.hypeStars)));

  const spaceCue =
    hud.specialPrompt === 'kickout'
      ? { label: 'MASH TO KICK OUT!', hot: true }
      : hud.specialPrompt === 'pin'
        ? { label: 'SPACE · PIN!', hot: true }
        : hud.specialPrompt === 'finisher'
          ? { label: 'SPACE · SLAMDOWN!', hot: true }
          : hud.specialPrompt === 'chair'
            ? { label: 'K / SPACE · CHAIR', hot: true }
            : { label: 'SPACE · TAUNT', hot: false };

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#091536]">
      {/* Full-viewport 60fps 3D-projected PS1 Arena Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* ==================== TOP BROADCAST HUD (IN-MATCH) ==================== */}
      {inMatch && (
        <header
          className="pointer-events-none fixed inset-x-0 top-0 z-20 px-2.5 pt-2 sm:px-5 sm:pt-3"
          style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
        >
          <div className="mx-auto flex max-w-6xl items-start justify-between gap-2 sm:gap-4">
            {/* P1 Fighter Broadcast Meter */}
            <div className="flex min-w-0 flex-1 max-w-[380px] items-start gap-1.5 sm:gap-2.5">
              <div className="hud-skew relative shrink-0 overflow-hidden rounded border-2 border-sky-300 bg-slate-950 shadow-lg shadow-black/60">
                <WrestlerBadge id={hud.p1.id} className="hud-unskew h-10 w-10 sm:h-13 sm:w-13 scale-110" />
                <span className="absolute bottom-0 left-0 bg-sky-400 px-1 font-arcade text-[8px] leading-tight text-slate-950">
                  P1
                </span>
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="mb-0.5 flex items-baseline justify-between gap-1">
                  <span className="truncate font-arcade text-[11px] tracking-wide text-white drop-shadow-[0_2px_0_#091536] sm:text-sm">
                    {hud.p1.name}
                  </span>
                  {hud.p1.hasChair && (
                    <span className="hud-skew shrink-0 rounded-xs bg-yellow-400 px-1.5 py-0.5 font-arcade text-[8px] leading-none text-slate-950 sm:text-[10px]">
                      CHAIR
                    </span>
                  )}
                </div>

                {/* Vitality Bar */}
                <div className="hud-skew relative h-3.5 w-full overflow-hidden rounded-xs border-2 border-sky-200/80 bg-slate-950/90 shadow-inner sm:h-4.5">
                  <div
                    className={`h-full bg-gradient-to-r transition-[width] duration-100 ${hpBarGradient(p1Ratio)} ${
                      p1Ratio <= 0.25 ? 'animate-danger' : ''
                    }`}
                    style={{ width: `${p1Ratio * 100}%` }}
                  />
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-white/30" />
                </div>

                {/* Iconic PS1 Momentum Gauge + Glowing 'S' Finisher Stocks */}
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="hud-skew relative h-2 flex-1 overflow-hidden rounded-xs border border-sky-300/60 bg-slate-950/90 sm:h-2.5">
                    <div
                      className={`h-full transition-[width] duration-100 ${
                        hud.p1.finishers > 0
                          ? 'bg-gradient-to-r from-sky-300 via-yellow-300 to-amber-400'
                          : 'bg-gradient-to-r from-blue-600 via-sky-400 to-cyan-200'
                      }`}
                      style={{ width: `${hud.p1.momentum}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {[0, 1].map((idx) => {
                      const lit = idx < hud.p1.finishers;
                      return (
                        <div
                          key={idx}
                          className={`flex h-4.5 w-5 items-center justify-center rounded-xs border font-arcade text-[10px] leading-none sm:h-5.5 sm:w-6 sm:text-xs ${
                            lit
                              ? 'animate-finisher-s border-yellow-100 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 text-slate-950'
                              : 'hud-skew border-slate-600/70 bg-slate-950/75 text-slate-600'
                          }`}
                        >
                          <span className="hud-unskew">S</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Combo Counter */}
                {hud.comboCount >= 2 && (
                  <div className="mt-1 inline-flex items-baseline gap-1 hud-skew rounded-xs border border-yellow-300/80 bg-blue-950/90 px-2 py-0.5 shadow-md">
                    <span className="font-arcade text-xs text-yellow-300 sm:text-base">
                      {hud.comboCount} HIT!
                    </span>
                    <span className="font-hud text-[9px] font-bold text-sky-200 sm:text-[11px]">
                      ×{(1 + Math.min(7, hud.comboCount - 1) * 0.15).toFixed(1)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Center Broadcast Score & Round Bug */}
            <div className="flex shrink-0 flex-col items-center">
              <div className="hud-skew ps1-panel flex flex-col items-center rounded px-2.5 py-1 sm:px-5 sm:py-1.5">
                <div className="hud-unskew flex items-center gap-1.5 font-hud text-[9px] font-bold tracking-widest text-sky-300 sm:text-[11px]">
                  <span>RD {hud.round}</span>
                  <span className="text-slate-500">·</span>
                  <span className="text-yellow-300">×{filledStars}</span>
                </div>
                <div className="hud-unskew font-arcade text-base leading-tight tracking-wider text-white sm:text-2xl">
                  {hud.score.toLocaleString()}
                </div>
                {/* Match Star Rating */}
                <div className="hud-unskew mt-0.5 flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`h-2.5 w-2.5 sm:h-3 sm:w-3 ${
                        s <= filledStars
                          ? 'fill-yellow-300 text-yellow-300 drop-shadow-[0_0_4px_rgba(250,204,21,0.75)]'
                          : 'fill-slate-800 text-slate-600'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-1 hidden font-hud text-[10px] font-bold tracking-[0.2em] text-sky-200/80 drop-shadow sm:block">
                {hud.roundTitle}
              </div>
            </div>

            {/* CPU Rival Meter + Compact Utility Controls */}
            <div className="flex min-w-0 flex-1 max-w-[380px] flex-col items-end gap-1">
              <div className="flex w-full items-start justify-end gap-1.5 sm:gap-2.5">
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="mb-0.5 flex items-baseline justify-between gap-1">
                    {hud.p2.pinnable ? (
                      <span className="animate-danger hud-skew shrink-0 rounded-xs bg-red-500 px-1.5 font-arcade text-[8px] text-white sm:text-[10px]">
                        PIN!
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="truncate text-right font-arcade text-[11px] tracking-wide text-white drop-shadow-[0_2px_0_#091536] sm:text-sm">
                      {hud.p2.name}
                    </span>
                  </div>
                  {/* Rival Vitality Bar (fills right-to-left) */}
                  <div className="hud-skew relative flex h-3.5 w-full justify-end overflow-hidden rounded-xs border-2 border-rose-300/75 bg-slate-950/90 shadow-inner sm:h-4.5">
                    <div
                      className={`h-full bg-gradient-to-l transition-[width] duration-100 ${hpBarGradient(p2Ratio)} ${
                        p2Ratio <= 0.25 ? 'animate-danger' : ''
                      }`}
                      style={{ width: `${p2Ratio * 100}%` }}
                    />
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-white/25" />
                  </div>
                  {/* Rival Momentum Bar */}
                  <div className="mt-1 flex items-center justify-end gap-1.5">
                    <div className="flex items-center gap-1">
                      {[0, 1].map((idx) => {
                        const lit = idx < hud.p2.finishers;
                        return (
                          <div
                            key={idx}
                            className={`hud-skew flex h-4.5 w-5 items-center justify-center rounded-xs border font-arcade text-[10px] leading-none sm:h-5.5 sm:w-6 sm:text-xs ${
                              lit
                                ? 'border-rose-200 bg-gradient-to-b from-rose-400 to-red-700 text-white shadow-[0_0_8px_#ef4444]'
                                : 'border-slate-600/70 bg-slate-950/75 text-slate-600'
                            }`}
                          >
                            <span className="hud-unskew">S</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="hud-skew relative flex h-2 flex-1 justify-end overflow-hidden rounded-xs border border-rose-300/50 bg-slate-950/90 sm:h-2.5">
                      <div
                        className="h-full bg-gradient-to-l from-red-600 via-rose-400 to-amber-300 transition-[width] duration-100"
                        style={{ width: `${hud.p2.momentum}%` }}
                      />
                    </div>
                  </div>
                </div>
                <div className="hud-skew relative shrink-0 overflow-hidden rounded border-2 border-rose-400/85 bg-slate-950 shadow-lg shadow-black/60">
                  <WrestlerBadge id={hud.p2.id} className="hud-unskew h-10 w-10 sm:h-13 sm:w-13 scale-110 -scale-x-110" />
                  <span className="absolute right-0 bottom-0 bg-rose-500 px-1 font-arcade text-[8px] leading-tight text-white">
                    CPU
                  </span>
                </div>
              </div>

              {/* Quick Mute / Touch / Pause buttons */}
              <div className="pointer-events-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.toggleMute();
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded border border-sky-300/45 bg-slate-950/70 text-sky-100 hover:border-sky-200 hover:bg-blue-900/80 sm:h-8 sm:w-8"
                  title={hud.muted ? 'Unmute' : 'Mute'}
                  aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                >
                  {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShowTouch((v) => !v);
                  }}
                  className={`flex h-7 w-7 items-center justify-center rounded border sm:h-8 sm:w-8 ${
                    showTouch
                      ? 'border-yellow-300 bg-yellow-400/25 text-yellow-200'
                      : 'border-sky-300/45 bg-slate-950/70 text-sky-100 hover:border-sky-200 hover:bg-blue-900/80'
                  }`}
                  title="Toggle touch pad"
                  aria-label="Toggle touch pad"
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.togglePause();
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded border border-sky-300/45 bg-slate-950/70 text-sky-100 hover:border-sky-200 hover:bg-blue-900/80 sm:h-8 sm:w-8"
                  title="Pause (P)"
                  aria-label="Pause game"
                >
                  <Pause className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </header>
      )}

      {/* ==================== FINISHER & MATCH BANNERS ==================== */}
      {hud.finisherBannerTimer > 0 && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed inset-x-0 top-[21%] z-20 flex justify-center px-4">
          <div className="hud-skew border-y-4 border-yellow-200 bg-gradient-to-r from-blue-950/95 via-sky-600/95 to-blue-950/95 px-8 py-2 shadow-[0_0_32px_rgba(250,204,21,0.75)]">
            <div className="hud-unskew text-center font-arcade text-xl tracking-wider text-yellow-300 drop-shadow-[0_3px_0_#091536] sm:text-3xl">
              ⚡ {hud.finisherBanner}
            </div>
          </div>
        </div>
      )}

      {hud.bannerTimer > 0 && hud.phase !== 'title' && hud.phase !== 'gameover' && (
        <div
          className={`fixed inset-x-0 top-[30%] z-20 flex flex-col items-center px-4 text-center ${
            hud.phase === 'roundWin' ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
          }`}
          onClick={() => {
            if (hud.phase === 'roundWin') engineRef.current?.nextRoundNow();
          }}
        >
          <div
            className={`hud-skew font-arcade text-4xl tracking-wider sm:text-6xl ${
              hud.bannerColor === 'gold'
                ? 'slam-gold-text'
                : hud.bannerColor === 'red'
                  ? 'text-rose-400 drop-shadow-[0_4px_0_#3b0712]'
                  : 'slam-logo-text'
            }`}
          >
            {hud.bannerText}
          </div>
          {hud.bannerSub && (
            <div className="hud-skew mt-2 rounded border border-sky-200/70 bg-slate-950/85 px-4 py-1 font-hud text-xs font-bold tracking-[0.2em] text-sky-100 shadow-lg sm:text-sm">
              <span className="hud-unskew block">{hud.bannerSub}</span>
            </div>
          )}
          {hud.phase === 'roundWin' && (
            <button
              type="button"
              onClick={() => engineRef.current?.nextRoundNow()}
              className="btn-sheen hud-skew relative mt-4 overflow-hidden rounded border-2 border-yellow-200 bg-gradient-to-b from-yellow-300 to-amber-500 px-6 py-2 font-arcade text-sm tracking-wider text-slate-950 shadow-xl hover:brightness-110"
            >
              <span className="hud-unskew block">NEXT CHALLENGER →</span>
            </button>
          )}
        </div>
      )}

      {/* ==================== DESKTOP KEYBOARD SIGNIFIER STRIP ==================== */}
      {hud.phase === 'playing' && !showTouch && (
        <div
          className={`pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center gap-1.5 transition-opacity duration-500 ${
            hud.controlsFaded && !spaceCue.hot ? 'opacity-45' : 'opacity-95'
          }`}
        >
          {spaceCue.hot && (
            <div className="animate-pin-pulse hud-skew rounded border-2 border-yellow-100 bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 px-4 py-1 font-arcade text-xs tracking-wider text-slate-950 shadow-[0_0_20px_rgba(250,204,21,0.75)] sm:text-sm">
              <span className="hud-unskew block">{spaceCue.label}</span>
            </div>
          )}
          <div className="hud-skew flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded border border-sky-300/35 bg-slate-950/70 px-3.5 py-1 font-hud text-[11px] font-bold tracking-wider text-sky-100 backdrop-blur-xs">
            <span><kbd className="text-sky-300">WASD</kbd> MOVE</span>
            <span><kbd className="text-sky-300">J</kbd> HIT</span>
            <span><kbd className="text-rose-300">K</kbd> GRAPPLE <span className="text-slate-400">(↑↓←→)</span></span>
            <span><kbd className="text-emerald-300">L</kbd> RUN</span>
            <span><kbd className="text-fuchsia-300">I</kbd> COUNTER</span>
            <span><kbd className="text-yellow-300">SPACE</kbd> {hud.specialPrompt === 'pin' ? 'PIN' : hud.specialPrompt === 'finisher' ? 'SLAM!' : 'SPECIAL'}</span>
          </div>
        </div>
      )}

      {/* ==================== TOUCH CONTROLS ==================== */}
      {(hud.phase === 'playing' || hud.phase === 'intro') && showTouch && (
        <TouchControls
          onMove={handleTouchMove}
          onAction={handleTouchAction}
          specialPrompt={hud.specialPrompt}
          hasFinisher={hud.p1.finishers > 0}
          isPinned={hud.p1.isPinned}
        />
      )}

      {/* ==================== START SCREEN (LIVE ATTRACT ARENA) ==================== */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-7">
          {/* Top-right slim audio + high score badge */}
          <div className="flex items-center justify-between">
            <div className="hud-skew rounded border border-sky-300/45 bg-slate-950/70 px-3 py-1 font-hud text-xs font-bold tracking-widest text-yellow-300">
              <span className="hud-unskew flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5" />
                HI {hud.highScore.toLocaleString()}
              </span>
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded border border-sky-300/50 bg-slate-950/75 text-sky-100 hover:border-sky-200 hover:bg-blue-900/80"
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            >
              {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          {/* Center-top Iconic Chrome Title Emblem */}
          <div className="-mt-6 flex flex-col items-center text-center sm:-mt-10">
            <div className="hud-skew mb-1.5 rounded-xs border border-sky-300/70 bg-blue-900/85 px-3 py-0.5 font-hud text-[10px] font-bold tracking-[0.35em] text-yellow-300 shadow sm:text-xs">
              <span className="hud-unskew block">THURSDAY NIGHT ARCADE</span>
            </div>
            <h1 className="hud-skew slam-logo-text font-arcade text-5xl leading-none tracking-tight sm:text-7xl md:text-8xl">
              SLAMDOWN!
            </h1>
            <div className="hud-skew -mt-1 flex items-center gap-3">
              <span className="h-1 w-10 bg-gradient-to-r from-transparent to-yellow-400 sm:w-16" />
              <span className="slam-gold-text font-arcade text-xl tracking-[0.22em] sm:text-3xl">
                &apos;00 EDITION
              </span>
              <span className="h-1 w-10 bg-gradient-to-l from-transparent to-yellow-400 sm:w-16" />
            </div>
          </div>

          {/* Bottom Dock: Compact 4-Wrestler Select + Play CTA (keeps arena wrestlers visible in middle!) */}
          <div
            className="pointer-events-auto mx-auto flex w-full max-w-3xl flex-col items-center gap-3"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            {/* Wrestler Select Strip */}
            <div className="grid w-full grid-cols-4 gap-1.5 sm:gap-2.5">
              {ROSTER.map((w) => {
                const active = w.id === selectedId;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => handleSelect(w.id)}
                    className={`hud-skew group relative flex flex-col items-center overflow-hidden rounded border-2 p-1.5 text-left transition-all sm:flex-row sm:gap-2.5 sm:p-2 ${
                      active
                        ? 'scale-[1.03] border-yellow-300 bg-gradient-to-b from-blue-800/95 to-slate-950/95 shadow-[0_0_20px_rgba(250,204,21,0.5)]'
                        : 'border-sky-300/40 bg-slate-950/80 opacity-85 hover:border-sky-200 hover:opacity-100'
                    }`}
                  >
                    <div className="hud-unskew shrink-0 overflow-hidden rounded border border-white/25">
                      <WrestlerBadge id={w.id} className="h-11 w-11 sm:h-13 sm:w-13" />
                    </div>
                    <div className="hud-unskew mt-1 min-w-0 flex-1 text-center sm:mt-0 sm:text-left">
                      <div className="truncate font-arcade text-[10px] leading-tight text-white sm:text-xs">
                        {w.shortName}
                      </div>
                      <div className="hidden truncate font-hud text-[9px] font-bold tracking-wider text-sky-300 sm:block">
                        {w.epithet}
                      </div>
                      {/* Mini crisp stat bars */}
                      <div className="mt-1 hidden space-y-0.5 sm:block">
                        <StatBar label="PWR" value={w.ratings.power} color="bg-amber-400" />
                        <StatBar label="SPD" value={w.ratings.speed} color="bg-sky-400" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Finisher tag + Action CTA Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handlePlay}
                className="btn-sheen hud-skew relative flex items-center gap-2.5 overflow-hidden rounded-md border-2 border-yellow-100 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-10 py-3 font-arcade text-xl tracking-widest text-slate-950 shadow-[0_6px_0_#7c2d12,0_0_28px_rgba(250,204,21,0.65)] transition-transform hover:scale-105 active:translate-y-1 sm:px-14 sm:text-2xl"
              >
                <span className="hud-unskew flex items-center gap-2">
                  <Play className="h-6 w-6 fill-slate-950" />
                  PLAY
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHighScores(loadHighScores());
                  setShowScores(true);
                }}
                className="hud-skew ps1-panel flex items-center gap-2 rounded-md px-4 py-3 font-arcade text-sm tracking-wider text-sky-100 transition-transform hover:scale-105 hover:border-yellow-300 sm:text-base"
              >
                <span className="hud-unskew flex items-center gap-1.5">
                  <Trophy className="h-4 w-4 text-yellow-300" />
                  SCORES
                </span>
              </button>
            </div>

            {/* Crisp 1-line finisher & controls badge */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-hud text-[11px] font-bold tracking-wider text-sky-200/90 drop-shadow-[0_1px_2px_#000]">
              <span className="text-yellow-300">
                ⚡ {selectedDef.name}: {selectedDef.finisherName}
              </span>
              <span className="hidden text-sky-100/80 sm:inline">
                WASD/ARROWS · J/Z HIT · K/X GRAPPLE · L/SHIFT RUN · I/V COUNTER · SPACE PIN/SLAM
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ==================== HIGH SCORES MODAL ==================== */}
      {showScores && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setShowScores(false)}
        >
          <div
            className="hud-skew ps1-panel w-full max-w-md rounded-lg p-5 sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hud-unskew">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="slam-gold-text flex items-center gap-2 font-arcade text-2xl tracking-wider">
                  <Trophy className="h-6 w-6 text-yellow-300" />
                  HALL OF FAME
                </h2>
                <button
                  type="button"
                  onClick={() => setShowScores(false)}
                  className="flex h-8 w-8 items-center justify-center rounded border border-sky-300/40 bg-slate-900 text-sky-200 hover:border-white"
                  aria-label="Close high scores"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ScoreTable entries={highScores} />
              <button
                type="button"
                onClick={() => setShowScores(false)}
                className="hud-skew mt-5 w-full rounded border-2 border-sky-300/70 bg-blue-800/80 py-2 font-arcade text-sm tracking-widest text-white hover:bg-blue-700"
              >
                <span className="hud-unskew block">CLOSE</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PAUSE OVERLAY ==================== */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/72 p-4 backdrop-blur-xs">
          <div className="hud-skew ps1-panel w-full max-w-sm rounded-lg p-6 text-center">
            <div className="hud-unskew">
              <h2 className="slam-logo-text font-arcade text-4xl tracking-widest">PAUSED</h2>
              <div className="mt-1 font-hud text-xs font-bold tracking-[0.2em] text-sky-300">
                ROUND {hud.round} · {hud.score.toLocaleString()} PTS
              </div>

              <div className="mt-4 grid grid-cols-2 gap-1.5 rounded border border-sky-300/25 bg-slate-950/70 p-2.5 text-left font-hud text-[11px] font-bold text-sky-100">
                <span><kbd className="text-sky-300">J / Z</kbd> 3-Hit / Elbow</span>
                <span><kbd className="text-rose-300">K / X</kbd> Grapple / Pickup</span>
                <span><kbd className="text-rose-200">↑+K</kbd> Suplex · <kbd className="text-rose-200">↓+K</kbd> DDT</span>
                <span><kbd className="text-rose-200">←→+K</kbd> Irish Whip</span>
                <span><kbd className="text-emerald-300">L / Shift</kbd> Run / Ropes</span>
                <span><kbd className="text-fuchsia-300">I / V</kbd> Timed Reversal</span>
                <span className="col-span-2 text-center text-yellow-300">
                  <kbd>SPACE</kbd> Finisher (S!) · Pin · Taunt
                </span>
              </div>

              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  className="hud-skew rounded border-2 border-yellow-200 bg-gradient-to-b from-yellow-300 to-amber-500 py-2.5 font-arcade text-base tracking-wider text-slate-950 shadow-lg hover:brightness-110"
                >
                  <span className="hud-unskew flex items-center justify-center gap-2">
                    <Play className="h-4 w-4 fill-slate-950" /> RESUME
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handlePlay}
                  className="hud-skew rounded border-2 border-sky-300/70 bg-blue-800/80 py-2 font-arcade text-sm tracking-wider text-white hover:bg-blue-700"
                >
                  <span className="hud-unskew flex items-center justify-center gap-2">
                    <RotateCcw className="h-4 w-4" /> RESTART (R)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToTitle()}
                  className="hud-skew rounded border border-slate-500/70 bg-slate-900/85 py-2 font-arcade text-sm tracking-wider text-slate-200 hover:border-sky-300"
                >
                  <span className="hud-unskew block">TITLE SCREEN</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== GAME OVER OVERLAY ==================== */}
      {hud.phase === 'gameover' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 p-4 backdrop-blur-xs">
          <div className="hud-skew ps1-panel w-full max-w-md rounded-lg p-5 sm:p-6">
            <div className="hud-unskew text-center">
              <div className="font-hud text-xs font-bold tracking-[0.3em] text-rose-400">
                1 · 2 · 3 — DING DING DING
              </div>
              <h2 className="mt-0.5 font-arcade text-4xl tracking-wider text-white drop-shadow-[0_4px_0_#7f1d1d] sm:text-5xl">
                MATCH OVER
              </h2>

              <div className="mt-4 grid grid-cols-3 gap-2 rounded border border-sky-300/30 bg-slate-950/75 p-3">
                <div>
                  <div className="font-hud text-[10px] font-bold tracking-widest text-sky-300">SCORE</div>
                  <div className="font-arcade text-lg text-yellow-300 sm:text-xl">
                    {hud.score.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="font-hud text-[10px] font-bold tracking-widest text-sky-300">WINS</div>
                  <div className="font-arcade text-lg text-white sm:text-xl">{hud.wins}</div>
                </div>
                <div>
                  <div className="font-hud text-[10px] font-bold tracking-widest text-sky-300">ROUND</div>
                  <div className="font-arcade text-lg text-white sm:text-xl">{hud.round}</div>
                </div>
              </div>

              {hud.isNewHighScore && !scoreSaved && (
                <form
                  onSubmit={handleSaveScore}
                  className="mt-3.5 flex items-center justify-center gap-2 rounded border border-yellow-300/70 bg-yellow-400/12 p-2.5"
                >
                  <span className="font-arcade text-xs tracking-wider text-yellow-300">
                    NEW RECORD!
                  </span>
                  <input
                    type="text"
                    maxLength={3}
                    value={initials}
                    onChange={(e) =>
                      setInitials(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))
                    }
                    className="w-18 rounded border-2 border-yellow-300 bg-slate-950 px-2 py-1 text-center font-arcade text-base tracking-[0.25em] text-white outline-none focus:border-white"
                    aria-label="Enter 3-letter initials"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="rounded bg-yellow-400 px-3 py-1.5 font-arcade text-xs text-slate-950 hover:bg-yellow-300"
                  >
                    SAVE
                  </button>
                </form>
              )}

              <div className="mt-3.5 text-left">
                <ScoreTable entries={highScores.slice(0, 5)} highlightScore={scoreSaved ? hud.score : undefined} />
              </div>

              <div className="mt-4 flex gap-2.5">
                <button
                  type="button"
                  onClick={handlePlay}
                  className="btn-sheen hud-skew relative flex-1 overflow-hidden rounded border-2 border-yellow-100 bg-gradient-to-b from-yellow-300 to-amber-500 py-2.5 font-arcade text-base tracking-wider text-slate-950 shadow-lg hover:brightness-110"
                >
                  <span className="hud-unskew flex items-center justify-center gap-2">
                    <RotateCcw className="h-4 w-4" /> REMATCH
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToTitle()}
                  className="hud-skew rounded border-2 border-sky-300/60 bg-slate-900/90 px-4 py-2.5 font-arcade text-sm tracking-wider text-sky-100 hover:border-white"
                >
                  <span className="hud-unskew block">ROSTER</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-1">
      <span className="w-6 font-hud text-[8px] font-bold text-slate-300">{label}</span>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full ${color}`} style={{ width: `${value * 10}%` }} />
      </div>
    </div>
  );
}

function ScoreTable({
  entries,
  highlightScore,
}: {
  entries: HighScoreEntry[];
  highlightScore?: number;
}) {
  return (
    <div className="overflow-hidden rounded border border-sky-300/30 bg-slate-950/75">
      <div className="grid grid-cols-[2rem_1fr_3.2rem_4.8rem] border-b border-sky-300/20 bg-blue-950/70 px-3 py-1.5 font-hud text-[10px] font-bold tracking-widest text-sky-300">
        <span>#</span>
        <span>NAME</span>
        <span className="text-center">WINS</span>
        <span className="text-right">SCORE</span>
      </div>
      <div className="divide-y divide-slate-800/80">
        {entries.map((entry, idx) => {
          const isNew = highlightScore !== undefined && entry.score === highlightScore && idx < 5;
          const def = getWrestlerDef(entry.wrestlerId);
          return (
            <div
              key={`${entry.initials}-${entry.score}-${idx}`}
              className={`grid grid-cols-[2rem_1fr_3.2rem_4.8rem] items-center px-3 py-1.5 font-hud text-xs font-bold ${
                isNew ? 'bg-yellow-400/20 text-yellow-200' : 'text-sky-100'
              }`}
            >
              <span className={`font-arcade ${idx === 0 ? 'text-yellow-300' : 'text-sky-400'}`}>
                {idx + 1}
              </span>
              <span className="flex items-center gap-2 truncate">
                <WrestlerBadge id={entry.wrestlerId} className="h-5 w-5 shrink-0 rounded-xs" />
                <span className="font-arcade tracking-widest text-white">{entry.initials}</span>
                <span className="truncate text-[10px] text-slate-400">{def.shortName}</span>
              </span>
              <span className="text-center text-sky-200">{entry.wins}</span>
              <span className="text-right font-arcade text-yellow-300">
                {entry.score.toLocaleString()}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default App;
