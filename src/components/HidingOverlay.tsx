import React from 'react';
import { HidingStateSnapshot } from '../systems/propInteractionSystem';

interface HidingOverlayProps {
  hiding: HidingStateSnapshot;
  onHoldBreathStart: () => void;
  onHoldBreathEnd: () => void;
  onExitHide: () => void;
}

/**
 * Full-screen atmospheric mask overlay while hiding inside closets, curtains, under furniture, or tub cover.
 * Uses crisp vector silhouettes + radial dark vignette (zero backdrop-blur for 60 FPS WebGL).
 * Overlay background is pointer-events-none so mouse/touch look-peeking remains active!
 */
export const HidingOverlay: React.FC<HidingOverlayProps> = ({
  hiding,
  onHoldBreathStart,
  onHoldBreathEnd,
  onExitHide,
}) => {
  if (!hiding.active) return null;

  const breathPct = Math.round(hiding.breath01 * 100);
  const lowBreath = hiding.breath01 < 0.28 || hiding.breathExhausted;

  return (
    <div className="fixed inset-0 z-30 pointer-events-none select-none overflow-hidden">
      {/* Radial claustrophobic dark vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 60% at 50% 48%, rgba(8, 10, 14, 0.08) 0%, rgba(7, 9, 13, 0.68) 68%, rgba(4, 5, 8, 0.94) 100%)',
        }}
      />

      {/* Mask-specific architectural framing */}
      {hiding.maskKind === 'slats' && (
        <div className="absolute inset-0 flex justify-between">
          {/* Left closet door jamb */}
          <div className="h-full w-[16%] bg-[#1a120d]/95 border-r-2 border-[#3c2b1e]" />
          {/* Vertical oshiire / wardrobe louver slats with narrow peek gap */}
          <div className="h-full flex-1 flex flex-col justify-between py-2">
            <div className="h-[11%] w-full bg-[#1a120d]/95 border-b border-[#3c2b1e]" />
            <div className="flex-1 flex justify-between px-[8%]">
              <div className="h-full w-[5.5%] bg-[#1d140e]/92 border-x border-[#3a291c]" />
              <div className="h-full w-[5.5%] bg-[#1d140e]/92 border-x border-[#3a291c]" />
            </div>
            <div className="h-[14%] w-full bg-[#1a120d]/95 border-t border-[#3c2b1e]" />
          </div>
          {/* Right closet door jamb */}
          <div className="h-full w-[16%] bg-[#1a120d]/95 border-l-2 border-[#3c2b1e]" />
        </div>
      )}

      {hiding.maskKind === 'curtain' && (
        <div className="absolute inset-0">
          <div className="absolute inset-y-0 left-0 w-[21%] bg-[#1a1d26]/92 border-r-4 border-[#363d4f]" />
          <div className="absolute inset-y-0 right-0 w-[21%] bg-[#1a1d26]/92 border-l-4 border-[#363d4f]" />
          <div className="absolute inset-x-0 top-0 h-[13%] bg-[#161922]/94 border-b-2 border-[#32384a]" />
          <div className="absolute inset-x-0 bottom-0 h-[12%] bg-[#12151c]/90" />
        </div>
      )}

      {hiding.maskKind === 'blanket' && (
        <div className="absolute inset-0">
          {/* Heavy top blanket overhang (under kotatsu / table / sofa) */}
          <div className="absolute inset-x-0 top-0 h-[27%] bg-[#201613]/96 border-b-4 border-[#4d352a]" />
          <div className="absolute inset-y-0 left-0 w-[12%] bg-[#1b1210]/94" />
          <div className="absolute inset-y-0 right-0 w-[12%] bg-[#1b1210]/94" />
          <div className="absolute inset-x-0 bottom-0 h-[10%] bg-[#130e0c]/88" />
        </div>
      )}

      {hiding.maskKind === 'tub' && (
        <div className="absolute inset-0 flex flex-col justify-between">
          {/* Hinoki wooden bath-cover slats from below */}
          <div className="h-[19%] w-full bg-[#241b12]/96 border-b-2 border-[#59442e]" />
          <div className="w-full h-[5%] bg-[#241b12]/88 border-y border-[#54402b]" />
          <div className="flex-1" />
          <div className="h-[16%] w-full bg-[#191410]/94 border-t-2 border-[#473828]" />
        </div>
      )}

      {/* Top center subtle hiding badge */}
      <div className="absolute top-14 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
        <div className="px-3.5 py-1 rounded bg-[#14161b]/90 border border-amber-300/35 text-[11px] font-semibold tracking-wider uppercase text-amber-100 shadow-lg">
          Hiding · {hiding.label}
        </div>
        <div className="text-[10px] tracking-wide text-slate-300/85">
          Drag or move mouse to peek · Press E to exit
        </div>
      </div>

      {/* Bottom controls: Hold Breath meter + tactile Hold Breath & Exit buttons */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2.5 w-[min(360px,88vw)]">
        {/* Breath Gauge */}
        <div className="w-full bg-[#11141a]/92 border border-white/15 rounded-lg px-3 py-2 shadow-xl">
          <div className="flex items-center justify-between text-[11px] font-semibold tracking-wide mb-1.5">
            <span className={lowBreath ? 'text-rose-300' : hiding.holdingBreath ? 'text-sky-300' : 'text-slate-200'}>
              {hiding.breathExhausted
                ? 'RECOVERING BREATH...'
                : hiding.holdingBreath
                  ? 'HOLDING BREATH (QUIET)'
                  : 'BREATH READY'}
            </span>
            <span className="font-mono text-[11px] text-slate-300">{breathPct}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ${
                lowBreath ? 'bg-rose-500' : hiding.holdingBreath ? 'bg-sky-400' : 'bg-amber-400'
              }`}
              style={{ width: `${breathPct}%` }}
            />
          </div>
        </div>

        {/* Interactive Buttons */}
        <div className="flex items-center gap-3 pointer-events-auto">
          <button
            type="button"
            disabled={hiding.breathExhausted}
            onPointerDown={(e) => {
              e.stopPropagation();
              onHoldBreathStart();
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onHoldBreathEnd();
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              onHoldBreathEnd();
            }}
            onPointerLeave={(e) => {
              e.stopPropagation();
              onHoldBreathEnd();
            }}
            className={`px-4 py-2.5 rounded-lg text-xs font-bold tracking-wider uppercase border transition-colors ${
              hiding.breathExhausted
                ? 'bg-slate-800/80 border-slate-600 text-slate-400 cursor-not-allowed'
                : hiding.holdingBreath
                  ? 'bg-sky-600 border-sky-300 text-white shadow-lg'
                  : 'bg-[#1c2330]/95 border-sky-400/50 text-sky-100 hover:bg-[#253042]'
            }`}
          >
            Hold Breath (Space / B)
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onExitHide();
            }}
            className="px-4 py-2.5 rounded-lg text-xs font-bold tracking-wider uppercase bg-amber-600/95 hover:bg-amber-500 border border-amber-300/60 text-white shadow-lg"
          >
            Exit Hide (E)
          </button>
        </div>
      </div>
    </div>
  );
};
