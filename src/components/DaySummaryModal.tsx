import React from 'react';
import { CheckCircle2, Compass, Play, ShieldAlert, Wrench } from 'lucide-react';
import { DaySummaryInfo } from '../systems/gameLoopManager';

interface DaySummaryModalProps {
  summary: DaySummaryInfo;
  onNextDay: () => void;
}

export const DaySummaryModal: React.FC<DaySummaryModalProps> = ({
  summary,
  onNextDay,
}) => {
  const headline =
    summary.reason === 'delivered'
      ? `Day ${summary.completedDay} Complete!`
      : summary.reason === 'survived_night'
      ? `Survived Night ${summary.completedDay}`
      : `Safe at the Shrine`;
  const alarmsCount = summary.alarmsTriggeredToday ?? 0;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 select-none"
    >
      <div className="w-full max-w-[390px] rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[6px_6px_0_#2b2622] overflow-hidden text-[#2b2622]">
        <div className="px-4 py-3 bg-[#f2c844] border-b-2 border-[#2b2622] flex items-center justify-between">
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-[#2b2622]/75">
              Urayama Hill Hub
            </div>
            <h2 className="text-base font-black leading-tight">{headline}</h2>
          </div>
          <CheckCircle2 className="w-6 h-6 text-[#2b2622]" />
        </div>

        <div className="p-4 space-y-3 text-xs font-bold">
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-[#efe8d8] border border-[#2b2622]/25">
              <div className="text-[10px] uppercase text-[#6e5c47] font-black">
                Parts Attached
              </div>
              <div className="text-lg font-black text-[#2b2622]">
                +{summary.partsDeliveredToday}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[#efe8d8] border border-[#2b2622]/25">
              <div className="text-[10px] uppercase text-[#6e5c47] font-black">
                Repair Progress
              </div>
              <div className="text-lg font-black text-[#4a6fa5]">
                {summary.repairProgress}/{summary.totalRepairStages}
              </div>
            </div>
          </div>

          {(alarmsCount > 0 || summary.repairProgress >= 3) && (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#fae6e3] border border-[#b93829]/40">
              <span className="flex items-center gap-1.5 text-[11px] font-black uppercase text-[#8a2318]">
                <ShieldAlert className="w-3.5 h-3.5" />
                Alarms Triggered
              </span>
              <span className="font-mono text-sm font-black text-[#8a2318]">
                {alarmsCount}
              </span>
            </div>
          )}

          {/* 6-Stage Repair Progress Bar */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-[#6e5c47]">
              <Wrench className="w-3 h-3" />
              <span>Repair Machine Stages</span>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {Array.from({ length: summary.totalRepairStages }).map((_, i) => (
                <div
                  key={i}
                  className={`h-2.5 rounded-sm border border-[#2b2622] ${
                    i < summary.repairProgress ? 'bg-[#5aa86e]' : 'bg-[#e3dac7]'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#2b2622] text-[#faf6ec]">
            <Compass className="w-4 h-4 text-[#f2c844] shrink-0" />
            <div className="min-w-0">
              <div className="text-[9px] uppercase tracking-wider text-[#f2c844] font-black">
                Next Target
              </div>
              <div className="text-xs font-bold truncate">{summary.nextTargetLabel}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onNextDay}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#f2c844] hover:bg-[#f7d35d] active:translate-y-0.5 border-2 border-[#2b2622] text-sm font-black shadow-[3px_3px_0_#2b2622] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-[#2b2622]" />
            <span>Start Day {summary.completedDay + 1}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
