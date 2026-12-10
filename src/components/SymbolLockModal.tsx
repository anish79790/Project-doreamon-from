import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Crown, Eye, Key, Lock, ShieldCheck, Star, Unlock, X } from 'lucide-react';
import { audioEngine } from '../systems/audioEngine';

export type LockSymbol = 'Crown' | 'Star' | 'Key' | 'Mirror';

const SYMBOL_CYCLE: readonly LockSymbol[] = ['Crown', 'Star', 'Key', 'Mirror'];

function renderSymbolIcon(sym: LockSymbol, active = true): React.ReactNode {
  const cls = active ? 'w-7 h-7 text-[#17120a]' : 'w-4 h-4 text-[#2b2214]/65';
  switch (sym) {
    case 'Crown':
      return <Crown className={cls} />;
    case 'Star':
      return <Star className={cls} />;
    case 'Key':
      return <Key className={cls} />;
    case 'Mirror':
      return <Eye className={cls} />;
  }
}

interface SymbolLockModalProps {
  title: string;
  subtitle?: string;
  targetCode: readonly LockSymbol[];
  onUnlock: () => void;
  onClose: () => void;
}

/**
 * 4-symbol tumbler lock for the Heir's Room Display Case inside House 4 (The Hilltop Mansion).
 * Target code comes from Study Collection Ledger (`Crown · Star · Key · Mirror`).
 */
export const SymbolLockModal: React.FC<SymbolLockModalProps> = ({
  title,
  subtitle = 'Rotate each brass emblem dial to match the Collection Ledger',
  targetCode,
  onUnlock,
  onClose,
}) => {
  const slotsCount = Math.max(4, targetCode.length);
  const [indices, setIndices] = useState<number[]>(() => Array.from({ length: slotsCount }, () => 1));
  const [unlocked, setUnlocked] = useState(false);
  const [shake, setShake] = useState(false);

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

  const checkSolved = (next: number[]) =>
    targetCode.every((target, i) => SYMBOL_CYCLE[next[i] % SYMBOL_CYCLE.length] === target);

  const stepSlot = (slotIdx: number, delta: number) => {
    if (unlocked) return;
    audioEngine.playSfx('dial_click', undefined, 0.85, 0);
    setIndices((prev) => {
      const next = [...prev];
      const len = SYMBOL_CYCLE.length;
      next[slotIdx] = (next[slotIdx] + delta + len) % len;
      if (checkSolved(next)) {
        setUnlocked(true);
        window.setTimeout(() => {
          onUnlock();
        }, 420);
      }
      return next;
    });
  };

  const handleTryOpen = () => {
    if (unlocked) return;
    if (checkSolved(indices)) {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[440px] rounded-2xl bg-[#272b31] border-[3px] border-[#111317] shadow-[0_14px_38px_rgba(0,0,0,0.68)] text-[#f5efe2] overflow-hidden transition-transform ${
          shake ? 'translate-x-1.5' : ''
        }`}
      >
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

        <div className="p-5 space-y-4">
          <p className="text-xs text-[#cfc6b6] text-center font-medium">{subtitle}</p>

          <div className="relative flex items-center justify-center gap-2.5 py-3 px-3 rounded-xl bg-[#16191e] border-2 border-[#3c434d] shadow-inner">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-3 right-3 top-1/2 -translate-y-1/2 h-[48px] rounded-lg border-2 border-[#d4a64a]/65"
            />

            {indices.map((symIdx, idx) => {
              const len = SYMBOL_CYCLE.length;
              const prevSym = SYMBOL_CYCLE[(symIdx + len - 1) % len];
              const curSym = SYMBOL_CYCLE[symIdx % len];
              const nextSym = SYMBOL_CYCLE[(symIdx + 1) % len];
              return (
                <div key={idx} className="flex flex-col items-center gap-1.5 z-10">
                  <button
                    type="button"
                    onClick={() => stepSlot(idx, -1)}
                    className="w-14 h-7 flex items-center justify-center rounded-md bg-[#2d333b] hover:bg-[#3a414b] border border-white/10 cursor-pointer"
                    aria-label={`Previous emblem ${idx + 1}`}
                  >
                    <ChevronUp className="w-4 h-4 text-[#e9d8b4]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => stepSlot(idx, 1)}
                    className="w-16 h-[118px] rounded-lg bg-gradient-to-b from-[#23201b] via-[#c7a158] to-[#23201b] border-2 border-[#5a4a2a] flex flex-col items-center justify-between py-1.5 cursor-pointer shadow-md"
                    title={`${curSym} (Click to rotate)`}
                  >
                    <span className="opacity-70">{renderSymbolIcon(prevSym, false)}</span>
                    <div className="flex flex-col items-center">
                      {renderSymbolIcon(curSym, true)}
                      <span className="text-[9px] font-black uppercase tracking-wider text-[#17120a] mt-0.5">
                        {curSym}
                      </span>
                    </div>
                    <span className="opacity-70">{renderSymbolIcon(nextSym, false)}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => stepSlot(idx, 1)}
                    className="w-14 h-7 flex items-center justify-center rounded-md bg-[#2d333b] hover:bg-[#3a414b] border border-white/10 cursor-pointer"
                    aria-label={`Next emblem ${idx + 1}`}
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
              onClick={handleTryOpen}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider border-2 cursor-pointer transition-colors ${
                unlocked
                  ? 'bg-[#38b874] border-[#1b5a39] text-white'
                  : 'bg-[#f2c844] hover:bg-[#ffd65c] border-[#2b2622] text-[#2b2622]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              {unlocked ? 'Case Unlatched!' : 'Release Case'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
