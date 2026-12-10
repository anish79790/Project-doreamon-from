import React from 'react';
import { Play, Smartphone } from 'lucide-react';

interface StartScreenProps {
  onStart: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({ onStart }) => {
  return (
    <div className="absolute inset-0 z-30 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-slate-950/55 pointer-events-auto">
      {/* Top Minimal Brand Mark */}
      <div className="flex items-center justify-between">
        <div className="font-display text-lg font-bold tracking-tight text-white">
          Nobi Town 3D
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-200 font-medium">
          <Smartphone className="w-3.5 h-3.5 text-sky-400" />
          <span>Auto-Landscape Ready</span>
        </div>
      </div>

      {/* Center-Bottom Hero Focal Anchor */}
      <div className="max-w-xl">
        <h1
          className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.08]"
          style={{ textWrap: 'balance' }}
        >
          Doraemon: Nobi Town Open World
        </h1>
        <p className="mt-3 text-sm sm:text-base text-slate-200 leading-relaxed max-w-lg">
          Explore Nobita&apos;s entire neighborhood in first-person GTA style and walk inside
          Nobita&apos;s authentic two-story house — from the front gate and tatami living room up
          the stairs to Nobita&apos;s bedroom and Doraemon&apos;s closet.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={onStart}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.98] text-slate-950 font-display font-bold text-base shadow-xl transition-all cursor-pointer whitespace-nowrap"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            Start Game
          </button>

          <div className="text-xs text-slate-300 flex items-center gap-2">
            <span>Touch Left Half to Move</span>
            <span aria-hidden="true">·</span>
            <span>Swipe Right Half to Look</span>
            <span aria-hidden="true">·</span>
            <span>Tap Minimap for Atlas</span>
          </div>
        </div>
      </div>
    </div>
  );
};
