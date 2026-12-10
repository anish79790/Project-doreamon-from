import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, KeyRound, Lock, Unlock, X } from 'lucide-react';
import { audioEngine } from '../systems/audioEngine';

interface LockDialModalProps {
  title: string;
  subtitle?: string;
  targetCode: string; // e.g. '071'
  onUnlock: () => void;
  onClose: () => void;
}

/**
 * Reusable 3-dial combination lock UI (drag/swipe vertically or tap arrows,
 * plays procedural dial_click sound on each digit step).
 */
export const LockDialModal: React.FC<LockDialModalProps> = ({
  title,
  subtitle = 'Drag or swipe each dial to align the 3-digit combination',
  targetCode,
  onUnlock,
  onClose,
}) => {
  const digitsLen = Math.max(3, targetCode.length);
  const [digits, setDigits] = useState<number[]>(() => Array.from({ length: digitsLen }, () => 0));
  const [unlocked, setUnlocked] = useState(false);
  const [shake, setShake] = useState(false);

  // Per-dial vertical drag tracking
  const dragStateRef = useRef<{ idx: number; startY: number; accumPx: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const stepDigit = (idx: number, delta: number) => {
    if (unlocked) return;
    audioEngine.playSfx('dial_click', undefined, 0.85, 0);
    setDigits((prev) => {
      const next = [...prev];
      next[idx] = (next[idx] + delta + 10) % 10;
      const codeStr = next.join('');
      if (codeStr === targetCode) {
        setUnlocked(true);
        window.setTimeout(() => {
          onUnlock();
        }, 420);
      }
      return next;
    });
  };

  const handlePointerDown = (idx: number, e: React.PointerEvent<HTMLDivElement>) => {
    if (unlocked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = { idx, startY: e.clientY, accumPx: 0 };
  };

  const handlePointerMove = (idx: number, e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || st.idx !== idx) return;
    const dy = e.clientY - st.startY;
    st.startY = e.clientY;
    st.accumPx += dy;
    const STEP_PX = 26;
    while (st.accumPx >= STEP_PX) {
      st.accumPx -= STEP_PX;
      stepDigit(idx, -1);
    }
    while (st.accumPx <= -STEP_PX) {
      st.accumPx += STEP_PX;
      stepDigit(idx, 1);
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
  };

  const handleTryLatch = () => {
    if (unlocked) return;
    if (digits.join('') === targetCode) {
      setUnlocked(true);
      window.setTimeout(() => onUnlock(), 260);
    } else {
      audioEngine.playSfx('door_locked', undefined, 0.9, 0);
      setShake(true);
      window.setTimeout(() => setShake(false), 360);
    }
  };

  return (
    <div
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[390px] rounded-2xl bg-[#272b31] border-[3px] border-[#111317] shadow-[0_14px_38px_rgba(0,0,0,0.65)] text-[#f5efe2] overflow-hidden transition-transform ${
          shake ? 'translate-x-1.5' : ''
        }`}
      >
        {/* Top metallic plate header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#1c2026] border-b border-white/10">
          <div className="flex items-center gap-2">
            {unlocked ? (
              <Unlock className="w-4 h-4 text-[#5ef29d]" />
            ) : (
              <Lock className="w-4 h-4 text-[#f2c844]" />
            )}
            <h2 className="text-sm font-black uppercase tracking-wider">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            aria-label="Close Lock"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dial body */}
        <div className="p-5 space-y-4">
          <p className="text-xs text-[#cfc6b6] text-center font-medium">{subtitle}</p>

          {/* Brass Combination Tumblers */}
          <div className="relative flex items-center justify-center gap-3.5 py-3 px-4 rounded-xl bg-[#16191e] border-2 border-[#3c434d] shadow-inner">
            {/* Center alignment guide line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-3 right-3 top-1/2 -translate-y-1/2 h-[44px] rounded-lg border-2 border-[#d4a64a]/65"
            />

            {digits.map((val, idx) => {
              const prevDigit = (val + 9) % 10;
              const nextDigit = (val + 1) % 10;
              return (
                <div key={idx} className="flex flex-col items-center gap-1.5 z-10">
                  <button
                    type="button"
                    onClick={() => stepDigit(idx, 1)}
                    className="w-12 h-7 flex items-center justify-center rounded-md bg-[#2d333b] hover:bg-[#3a414b] border border-white/10 cursor-pointer"
                    aria-label={`Increase dial ${idx + 1}`}
                  >
                    <ChevronUp className="w-4 h-4 text-[#e9d8b4]" />
                  </button>

                  <div
                    onPointerDown={(e) => handlePointerDown(idx, e)}
                    onPointerMove={(e) => handlePointerMove(idx, e)}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onWheel={(e) => {
                      e.preventDefault();
                      stepDigit(idx, e.deltaY < 0 ? 1 : -1);
                    }}
                    className="w-16 h-[112px] rounded-lg bg-gradient-to-b from-[#23201b] via-[#c7a158] to-[#23201b] border-2 border-[#5a4a2a] flex flex-col items-center justify-between py-1.5 cursor-ns-resize touch-none shadow-md"
                  >
                    <span className="text-xs font-mono font-bold text-[#2b2214]/60">
                      {prevDigit}
                    </span>
                    <span className="text-2xl font-mono font-black text-[#17120a] drop-shadow-[0_1px_0_rgba(255,244,208,0.65)]">
                      {val}
                    </span>
                    <span className="text-xs font-mono font-bold text-[#2b2214]/60">
                      {nextDigit}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => stepDigit(idx, -1)}
                    className="w-12 h-7 flex items-center justify-center rounded-md bg-[#2d333b] hover:bg-[#3a414b] border border-white/10 cursor-pointer"
                    aria-label={`Decrease dial ${idx + 1}`}
                  >
                    <ChevronDown className="w-4 h-4 text-[#e9d8b4]" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-[#343a44] hover:bg-[#414956] text-xs font-bold text-[#e5dfd4] cursor-pointer"
            >
              Step Back
            </button>
            <button
              type="button"
              onClick={handleTryLatch}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider border-2 cursor-pointer transition-colors ${
                unlocked
                  ? 'bg-[#38b874] border-[#1b5a39] text-white'
                  : 'bg-[#f2c844] hover:bg-[#ffd65c] border-[#2b2622] text-[#2b2622]'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              {unlocked ? 'Safe Unlocked!' : 'Turn Handle'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
