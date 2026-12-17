import { useRef, useState } from 'react';
import type { BufferedAction, SpecialPrompt } from '../game/types';

interface Props {
  onMove: (x: number, z: number) => void;
  onAction: (action: BufferedAction, pressed: boolean) => void;
  specialPrompt: SpecialPrompt;
  hasFinisher: boolean;
  isPinned: boolean;
}

const STICK_RADIUS = 52;
const KNOB_MAX = 34;

export function TouchControls({
  onMove,
  onAction,
  specialPrompt,
  hasFinisher,
  isPinned,
}: Props) {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [activeBtns, setActiveBtns] = useState<Record<string, boolean>>({});

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > KNOB_MAX) {
      dx = (dx / dist) * KNOB_MAX;
      dy = (dy / dist) * KNOB_MAX;
    }
    setKnob({ x: dx, y: dy });
    const nx = dx / KNOB_MAX;
    const nz = dy / KNOB_MAX;
    // Small deadzone for crisp feel
    const mag = Math.hypot(nx, nz);
    if (mag < 0.14) {
      onMove(0, 0);
    } else {
      onMove(nx, nz);
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    updateStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.preventDefault();
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    stickPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const bindBtn = (action: BufferedAction) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveBtns((prev) => ({ ...prev, [action]: true }));
      onAction(action, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      setActiveBtns((prev) => ({ ...prev, [action]: false }));
      onAction(action, false);
    },
    onPointerCancel: () => {
      setActiveBtns((prev) => ({ ...prev, [action]: false }));
      onAction(action, false);
    },
  });

  const specialLabel =
    isPinned || specialPrompt === 'kickout'
      ? 'MASH!'
      : specialPrompt === 'pin'
        ? 'PIN!'
        : specialPrompt === 'finisher'
          ? 'SLAM!'
          : specialPrompt === 'chair'
            ? 'GRAB'
            : hasFinisher
              ? 'TAUNT · S!'
              : 'TAUNT';

  const specialHot =
    isPinned || specialPrompt === 'pin' || specialPrompt === 'finisher';

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-4 pb-5 sm:px-7 sm:pb-6"
      style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
    >
      {/* Left: Responsive Virtual Analog Stick */}
      <div
        ref={stickRef}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        className="pointer-events-auto relative flex items-center justify-center rounded-full border-2 border-sky-300/45 bg-slate-950/45 backdrop-blur-xs"
        style={{ width: STICK_RADIUS * 2.35, height: STICK_RADIUS * 2.35, touchAction: 'none' }}
        aria-label="Move wrestler"
      >
        <div className="pointer-events-none absolute inset-3 rounded-full border border-sky-400/25" />
        {/* Subtle cardinal tick marks */}
        <div className="pointer-events-none absolute top-2 h-2 w-0.5 rounded bg-sky-200/40" />
        <div className="pointer-events-none absolute bottom-2 h-2 w-0.5 rounded bg-sky-200/40" />
        <div className="pointer-events-none absolute left-2 h-0.5 w-2 rounded bg-sky-200/40" />
        <div className="pointer-events-none absolute right-2 h-0.5 w-2 rounded bg-sky-200/40" />
        <div
          className="pointer-events-none h-13 w-13 rounded-full border-2 border-sky-200/80 bg-gradient-to-b from-sky-400/85 to-blue-800/90 shadow-lg shadow-black/60"
          style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
        />
      </div>

      {/* Right: Classic PS1 Diamond + Contextual Special/Pin Trigger */}
      <div className="pointer-events-auto relative flex flex-col items-end gap-2.5">
        <button
          type="button"
          {...bindBtn('special')}
          className={`hud-skew flex h-11 min-w-[94px] items-center justify-center rounded-md border-2 px-4 font-arcade text-sm tracking-wider shadow-lg transition-transform ${
            specialHot
              ? 'animate-pin-pulse border-yellow-200 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 text-slate-950 shadow-yellow-400/50'
              : 'border-sky-300/60 bg-slate-900/75 text-sky-100'
          } ${activeBtns.special ? 'scale-92' : ''}`}
          style={{ touchAction: 'none' }}
        >
          <span className="hud-unskew">{specialLabel}</span>
        </button>

        {/* PS1 4-button face diamond */}
        <div className="relative h-[142px] w-[142px]">
          {/* Top: RUN (Triangle green/emerald) */}
          <button
            type="button"
            {...bindBtn('run')}
            className={`absolute top-0 left-1/2 flex h-13 w-13 -translate-x-1/2 flex-col items-center justify-center rounded-full border-2 border-emerald-300/75 bg-slate-950/75 text-emerald-300 shadow-lg active:scale-90 ${
              activeBtns.run ? 'scale-90 bg-emerald-500/35' : ''
            }`}
            style={{ touchAction: 'none' }}
          >
            <span className="text-[11px] leading-none">△</span>
            <span className="font-hud text-[9px] font-bold tracking-wider text-white">RUN</span>
          </button>

          {/* Left: COUNTER/BLOCK (Square pink/violet) */}
          <button
            type="button"
            {...bindBtn('counter')}
            className={`absolute top-1/2 left-0 flex h-13 w-13 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 border-fuchsia-300/75 bg-slate-950/75 text-fuchsia-300 shadow-lg active:scale-90 ${
              activeBtns.counter ? 'scale-90 bg-fuchsia-500/35' : ''
            }`}
            style={{ touchAction: 'none' }}
          >
            <span className="text-[11px] leading-none">□</span>
            <span className="font-hud text-[9px] font-bold tracking-wider text-white">BLK</span>
          </button>

          {/* Right: GRAPPLE (Circle red/coral) */}
          <button
            type="button"
            {...bindBtn('grapple')}
            className={`absolute top-1/2 right-0 flex h-13 w-13 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 border-rose-400/80 bg-slate-950/75 text-rose-300 shadow-lg active:scale-90 ${
              activeBtns.grapple ? 'scale-90 bg-rose-500/35' : ''
            }`}
            style={{ touchAction: 'none' }}
          >
            <span className="text-[11px] leading-none">◯</span>
            <span className="font-hud text-[9px] font-bold tracking-wider text-white">GRP</span>
          </button>

          {/* Bottom: STRIKE (Cross sky/blue) */}
          <button
            type="button"
            {...bindBtn('strike')}
            className={`absolute bottom-0 left-1/2 flex h-14 w-14 -translate-x-1/2 flex-col items-center justify-center rounded-full border-2 border-sky-300/90 bg-blue-950/80 text-sky-300 shadow-lg active:scale-90 ${
              activeBtns.strike ? 'scale-90 bg-sky-500/40' : ''
            }`}
            style={{ touchAction: 'none' }}
          >
            <span className="text-xs font-black leading-none">✕</span>
            <span className="font-hud text-[9px] font-bold tracking-wider text-white">HIT</span>
          </button>
        </div>
      </div>
    </div>
  );
}
