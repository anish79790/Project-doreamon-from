import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Home,
  Map,
  MapPin,
  Play,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { LANDMARK_LABELS } from '../tsukimidai/config';

interface PauseMenuProps {
  insideNobitaHouse?: boolean;
  notesCount?: number;
  totalNotes?: number;
  onResume: () => void;
  onOpenJournal: () => void;
  onRestartDay: () => void;
  onOpenSettings: () => void;
  onOpenEditor: () => void;
  onFastTravel: (keyNum: number) => void;
  onBackToMainMenu: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  insideNobitaHouse = false,
  notesCount = 0,
  totalNotes = 6,
  onResume,
  onOpenJournal,
  onRestartDay,
  onOpenSettings,
  onOpenEditor,
  onFastTravel,
  onBackToMainMenu,
}) => {
  const [fastTravelOpen, setFastTravelOpen] = useState(false);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
    >
      <div className="w-full max-w-[360px] max-h-[90dvh] flex flex-col rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden text-[#2b2622]">
        <div className="px-4 py-3 bg-[#f2c844] border-b-2 border-[#2b2622] flex items-center justify-between">
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-[#2b2622]/75">
              Game Paused
            </div>
            <h2 className="text-base font-black leading-tight">Nobita&apos;s World</h2>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#2b2622] text-[#f2c844] text-[10px] font-mono font-black">
            ESC
          </span>
        </div>

        <div className="p-3.5 space-y-2 overflow-y-auto">
          <button
            type="button"
            onClick={onResume}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#f2c844] hover:bg-[#f7d35d] border-2 border-[#2b2622] text-sm font-black shadow-[2px_2px_0_#2b2622] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-[#2b2622]" />
            <span>Resume</span>
          </button>

          <button
            type="button"
            onClick={onOpenJournal}
            className="w-full flex items-center justify-between py-2.5 px-3.5 rounded-xl bg-[#efe8d8] hover:bg-[#e6dcc5] border-2 border-[#2b2622] text-sm font-extrabold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#4a6fa5]" />
              <span>Journal</span>
              <span className="px-1.5 py-0.5 rounded bg-[#2b2622] text-[#f2c844] text-[10px] font-mono font-black">
                Notes {notesCount}/{totalNotes}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 opacity-60" />
          </button>

          <button
            type="button"
            onClick={onRestartDay}
            className="w-full flex items-center justify-between py-2.5 px-3.5 rounded-xl bg-[#efe8d8] hover:bg-[#e6dcc5] border-2 border-[#2b2622] text-sm font-extrabold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-[#d65a38]" />
              Restart Day
            </span>
            <ChevronRight className="w-4 h-4 opacity-60" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full flex items-center justify-between py-2.5 px-3.5 rounded-xl bg-[#efe8d8] hover:bg-[#e6dcc5] border-2 border-[#2b2622] text-sm font-extrabold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Settings className="w-4 h-4" />
              Settings
            </span>
            <ChevronRight className="w-4 h-4 opacity-60" />
          </button>

          <button
            type="button"
            onClick={onOpenEditor}
            className="w-full flex items-center justify-between py-2.5 px-3.5 rounded-xl bg-[#4a6fa5] hover:bg-[#587fb8] border-2 border-[#2b2622] text-white text-sm font-extrabold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Map className="w-4 h-4" />
              {insideNobitaHouse ? 'Edit Interior' : 'Edit Map'}
            </span>
            <ChevronRight className="w-4 h-4 opacity-80" />
          </button>

          {/* Fast Travel Expandable List */}
          <div className="rounded-xl border-2 border-[#2b2622] overflow-hidden bg-[#efe8d8]">
            <button
              type="button"
              onClick={() => setFastTravelOpen((v) => !v)}
              className="w-full flex items-center justify-between py-2.5 px-3.5 hover:bg-[#e6dcc5] text-sm font-extrabold cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#d65a38]" />
                Fast Travel
              </span>
              {fastTravelOpen ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>
            {fastTravelOpen && (
              <div className="p-2 pt-0 grid grid-cols-1 gap-1 max-h-[30dvh] overflow-y-auto border-t border-[#2b2622]/15">
                {LANDMARK_LABELS.filter((l) => l.keyNum > 0).map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => onFastTravel(lm.keyNum)}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#faf6ec] hover:bg-[#f2c844] border border-[#2b2622]/25 text-left text-xs font-bold cursor-pointer"
                  >
                    <span
                      style={{ backgroundColor: lm.color }}
                      className="w-4 h-4 rounded inline-flex items-center justify-center text-[10px] font-mono font-black text-white shrink-0"
                    >
                      {lm.keyNum}
                    </span>
                    <span className="truncate flex-1">{lm.name}</span>
                    <span className="text-[10px] opacity-60">{lm.jpName}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onBackToMainMenu}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2b2622] hover:bg-[#3c3530] text-[#faf6ec] border-2 border-[#2b2622] text-xs font-black uppercase tracking-wider cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Back to Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};
