import React from 'react';
import { Film, Lock, Play, Sparkles, X } from 'lucide-react';
import { formatStoryText } from '../config/names';
import { CUTSCENE_LIST } from '../story/cutsceneEngine';
import type { CutsceneId } from '../story/cutsceneTypes';

interface CutsceneGalleryModalProps {
  seenCutscenes: Record<string, boolean>;
  onReplay: (id: CutsceneId) => void;
  onClose: () => void;
}

export const CutsceneGalleryModal: React.FC<CutsceneGalleryModalProps> = ({
  seenCutscenes,
  onReplay,
  onClose,
}) => {
  const seenCount = CUTSCENE_LIST.filter((c) => !c.isStub && seenCutscenes[c.id]).length;
  const totalPlayable = CUTSCENE_LIST.filter((c) => !c.isStub).length;

  return (
    <div
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] max-h-[86dvh] flex flex-col rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden text-[#2b2622]"
      >
        <div className="flex items-center justify-between px-4 py-3 bg-[#f2c844] border-b-2 border-[#2b2622]">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4" />
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider">Cutscene Gallery</h2>
              <div className="text-[10px] font-bold opacity-80">
                Unlocked {seenCount} / {totalPlayable} story scenes
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] cursor-pointer"
            aria-label="Close Cutscene Gallery"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-2 overflow-y-auto">
          {CUTSCENE_LIST.map((cs) => {
            const isSeen = Boolean(seenCutscenes[cs.id]);
            const isStub = Boolean(cs.isStub);
            return (
              <div
                key={cs.id}
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border-2 border-[#2b2622] ${
                  isStub
                    ? 'bg-[#e6dfd0] opacity-75'
                    : isSeen
                      ? 'bg-[#fffcf4]'
                      : 'bg-[#efe8d8]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-[#2b2622] text-[#f2c844] font-mono text-[10px] font-black">
                      {cs.id}
                    </span>
                    <span className="text-xs sm:text-sm font-black truncate">
                      {formatStoryText(cs.title)}
                    </span>
                    {!isStub && (
                      <span className="text-[10px] font-mono text-[#6e5c47]">
                        {Math.round(cs.durationSec)}s
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-[#5a4e3f] leading-snug">
                    {isStub
                      ? 'Upcoming chapter hook — outline recorded in story archive.'
                      : isSeen
                        ? formatStoryText(cs.description)
                        : 'Play the story to unlock this scene in the gallery.'}
                  </p>
                </div>

                {isStub ? (
                  <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2b2622]/15 text-[#5a4e3f] text-[10px] font-black uppercase">
                    <Sparkles className="w-3 h-3" />
                    <span>Soon</span>
                  </span>
                ) : isSeen ? (
                  <button
                    type="button"
                    onClick={() => onReplay(cs.id)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#4a6fa5] hover:bg-[#587fb8] border-2 border-[#2b2622] text-white text-xs font-black shadow-[2px_2px_0_#2b2622] cursor-pointer active:translate-y-0.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Replay</span>
                  </button>
                ) : (
                  <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#d8cfbe] border border-[#2b2622]/25 text-[#6e5c47] text-[10px] font-black uppercase">
                    <Lock className="w-3 h-3" />
                    <span>Locked</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
