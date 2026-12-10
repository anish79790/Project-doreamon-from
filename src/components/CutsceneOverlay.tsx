import React, { useEffect, useRef, useState } from 'react';
import {
  FastForward,
  Pause,
  Play,
  Route,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
} from 'lucide-react';
import type { CutsceneSnapshot } from '../story/cutsceneTypes';

interface CutsceneOverlayProps {
  cutscene: CutsceneSnapshot;
  showDevTimeline: boolean;
  onTapAdvance: () => void;
  onSkip: () => void;
  onTogglePause: () => void;
  onScrub: (timeSec: number) => void;
  onStep: (deltaSec: number) => void;
  onSetSpeed: (speed: 0.5 | 1 | 2) => void;
  onToggleCameraPath: () => void;
}

const SKIP_HOLD_MS = 600;

export const CutsceneOverlay: React.FC<CutsceneOverlayProps> = ({
  cutscene,
  showDevTimeline,
  onTapAdvance,
  onSkip,
  onTogglePause,
  onScrub,
  onStep,
  onSetSpeed,
  onToggleCameraPath,
}) => {
  const [holdProgress01, setHoldProgress01] = useState(0);
  const holdingRef = useRef(false);
  const holdStartRef = useRef(0);
  const rafRef = useRef(0);
  const skippedRef = useRef(false);

  const stopHold = () => {
    holdingRef.current = false;
    cancelAnimationFrame(rafRef.current);
    setHoldProgress01(0);
  };

  const startHold = () => {
    if (holdingRef.current) return;
    holdingRef.current = true;
    skippedRef.current = false;
    holdStartRef.current = performance.now();
    const tick = (now: number) => {
      if (!holdingRef.current) return;
      const pct = Math.min(1, (now - holdStartRef.current) / SKIP_HOLD_MS);
      setHoldProgress01(pct);
      if (pct >= 1 && !skippedRef.current) {
        skippedRef.current = true;
        holdingRef.current = false;
        setHoldProgress01(0);
        onSkip();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  // Keyboard support: Space/Enter taps to advance dialogue; HOLD Space/F/Tab for 0.6s or Hold button skips
  useEffect(() => {
    if (!cutscene.active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyX' || e.code === 'Tab') {
        e.preventDefault();
        startHold();
      } else if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        onTapAdvance();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyX' || e.code === 'Tab') {
        stopHold();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      stopHold();
    };
  }, [cutscene.active]);

  if (!cutscene.active) return null;

  // Compute exact 2.35:1 cinematic letterbox bar percentage (on 16:9 viewport ~12% top/bottom)
  const barHeightVh = cutscene.letterbox01 * 11.5;

  return (
    <div
      onPointerDown={(e) => {
        e.stopPropagation();
        onTapAdvance();
      }}
      className="fixed inset-0 z-[45] pointer-events-auto select-none overflow-hidden"
    >
      {/* Screen Fade Layer */}
      {cutscene.fade01 > 0.005 && (
        <div
          style={{
            opacity: Math.min(1, Math.max(0, cutscene.fade01)),
            backgroundColor: cutscene.fadeColor,
          }}
          className="pointer-events-none absolute inset-0 z-10"
        />
      )}

      {/* 2.35:1 Cinematic Letterbox Bars */}
      <div
        style={{ height: `${barHeightVh}dvh` }}
        className="pointer-events-none absolute top-0 inset-x-0 z-20 bg-[#08090c] transition-[height] duration-75"
      />
      <div
        style={{ height: `${barHeightVh}dvh` }}
        className="pointer-events-none absolute bottom-0 inset-x-0 z-20 bg-[#08090c] transition-[height] duration-75"
      />

      {/* Stylised Chapter / Location Title Card */}
      {cutscene.titleCard && cutscene.titleCard.opacity01 > 0.01 && (
        <div
          style={{ opacity: cutscene.titleCard.opacity01 }}
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center px-6"
        >
          <div className="text-center max-w-[540px] px-7 py-5 rounded-xl bg-[#0e1017]/82 border border-[#f2c844]/35 shadow-2xl">
            {cutscene.titleCard.eyebrow && (
              <div className="text-[11px] sm:text-xs font-black tracking-[0.28em] uppercase text-[#f2c844] mb-1.5">
                {cutscene.titleCard.eyebrow}
              </div>
            )}
            <div
              className="text-2xl sm:text-4xl font-black tracking-wide text-[#faf6ec]"
              style={{ textShadow: '0 3px 16px rgba(0,0,0,0.75)' }}
            >
              {cutscene.titleCard.title}
            </div>
            {cutscene.titleCard.subtitle && (
              <div className="mt-2 text-xs sm:text-sm font-medium tracking-wider text-[#d9d2c5]">
                {cutscene.titleCard.subtitle}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Subtitle Strip (1-2 lines, speaker name + color, typewriter, tap to advance) */}
      {cutscene.subtitle && (
        <div
          style={{ bottom: `max(${Math.max(14, Math.round(barHeightVh * 0.4))}px, env(safe-area-inset-bottom))` }}
          className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-4 sm:px-10"
        >
          <div className="w-full max-w-[660px] px-4 py-2.5 sm:px-5 sm:py-3 rounded-xl bg-[#0c0e14]/88 border border-[#faf6ec]/20 shadow-[0_8px_28px_rgba(0,0,0,0.65)]">
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span
                style={{ color: cutscene.subtitle.speakerColor }}
                className="text-[11px] sm:text-xs font-black uppercase tracking-[0.14em]"
              >
                {cutscene.subtitle.speakerLabel}
              </span>
              <span className="text-[10px] font-semibold text-[#faf6ec]/45">
                {cutscene.subtitle.doneTyping ? 'Tap to continue' : 'Tap to complete'}
              </span>
            </div>
            <p
              className={`text-sm sm:text-base font-semibold leading-snug text-[#faf6ec] line-clamp-2 ${
                cutscene.subtitle.innerVoice ? 'italic text-[#efe6d0]' : ''
              }`}
            >
              {cutscene.subtitle.visibleText}
            </p>
          </div>
        </div>
      )}

      {/* Top-Right HOLD (0.6 s) Skip Button */}
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          startHold();
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          stopHold();
        }}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        style={{
          top: 'max(10px, env(safe-area-inset-top))',
          right: 'max(12px, env(safe-area-inset-right))',
        }}
        className="absolute z-40"
      >
        <button
          type="button"
          className="relative overflow-hidden flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#161922]/90 hover:bg-[#232735] border border-[#faf6ec]/35 text-[#faf6ec] text-[11px] font-black tracking-wider uppercase cursor-pointer shadow-lg"
          title="Hold 0.6s to Skip Cutscene"
        >
          <span
            style={{ width: `${Math.round(holdProgress01 * 100)}%` }}
            className="pointer-events-none absolute inset-y-0 left-0 bg-[#f2c844]/85 transition-none"
          />
          <SkipForward className="relative z-10 w-3.5 h-3.5" />
          <span className="relative z-10">
            {holdProgress01 > 0.02 ? 'Skipping…' : 'Hold to Skip'}
          </span>
        </button>
      </div>

      {/* Top-Left Gallery Mode / Cutscene Tag */}
      {cutscene.galleryMode && (
        <div
          style={{
            top: 'max(10px, env(safe-area-inset-top))',
            left: 'max(12px, env(safe-area-inset-left))',
          }}
          className="pointer-events-none absolute z-30 px-2.5 py-1 rounded-md bg-[#161922]/85 border border-[#f2c844]/40 text-[#f2c844] text-[10px] font-black uppercase tracking-widest"
        >
          Gallery Replay · {cutscene.id} {cutscene.title}
        </div>
      )}

      {/* Dev Timeline Scrubber, Step, Speed & Camera Path Bar (visible when Dev tools enabled) */}
      {showDevTimeline && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            top: 'max(46px, env(safe-area-inset-top))',
            left: 'max(12px, env(safe-area-inset-left))',
          }}
          className="absolute z-40 w-[310px] sm:w-[370px] p-2 rounded-xl bg-[#181a22]/94 border-2 border-[#f2c844] text-[#faf6ec] text-[11px] font-mono shadow-xl space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-[#f2c844] truncate">
              DEV · {cutscene.id} {cutscene.title}
            </span>
            <span className="shrink-0 text-[#cbd5e1]">
              {cutscene.timeSec.toFixed(1)}s / {cutscene.durationSec.toFixed(1)}s
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0.1, cutscene.durationSec)}
            step={0.1}
            value={cutscene.timeSec}
            onChange={(e) => onScrub(parseFloat(e.target.value))}
            className="w-full accent-[#f2c844] cursor-pointer"
          />

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={onTogglePause}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#f2c844] text-[#1a1714] font-black cursor-pointer"
            >
              {cutscene.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              <span>{cutscene.paused ? 'Play' : 'Pause'}</span>
            </button>

            <button
              type="button"
              onClick={() => onStep(-0.5)}
              className="inline-flex items-center px-1.5 py-1 rounded bg-[#2d3240] hover:bg-[#3a4052] cursor-pointer"
              title="Step -0.5s"
            >
              <StepBack className="w-3 h-3" />
              <span>-0.5</span>
            </button>

            <button
              type="button"
              onClick={() => onStep(0.5)}
              className="inline-flex items-center px-1.5 py-1 rounded bg-[#2d3240] hover:bg-[#3a4052] cursor-pointer"
              title="Step +0.5s"
            >
              <span>+0.5</span>
              <StepForward className="w-3 h-3" />
            </button>

            <div className="flex items-center gap-0.5 ml-auto">
              {([0.5, 1, 2] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onSetSpeed(sp)}
                  className={`px-1.5 py-1 rounded font-black cursor-pointer ${
                    cutscene.speed === sp
                      ? 'bg-[#38bdf8] text-[#111827]'
                      : 'bg-[#2d3240] hover:bg-[#3a4052]'
                  }`}
                >
                  x{sp}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleCameraPath}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded font-black cursor-pointer ${
                cutscene.showCameraPath
                  ? 'bg-[#22c55e] text-[#111827]'
                  : 'bg-[#2d3240] hover:bg-[#3a4052]'
              }`}
              title="Draw 3D Camera Path"
            >
              <Route className="w-3 h-3" />
              <span>Path</span>
            </button>

            <button
              type="button"
              onClick={onSkip}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-[#c9382b] text-white font-black cursor-pointer"
              title="Instant Dev Skip"
            >
              <FastForward className="w-3 h-3" />
              <span>End</span>
            </button>

            <button
              type="button"
              onClick={() => onScrub(0)}
              className="inline-flex items-center px-1.5 py-1 rounded bg-[#2d3240] hover:bg-[#3a4052] cursor-pointer"
              title="Restart Cutscene"
            >
              <SkipBack className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
