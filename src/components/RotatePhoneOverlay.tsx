import React from 'react';

interface RotatePhoneOverlayProps {
  visible: boolean;
}

export const RotatePhoneOverlay: React.FC<RotatePhoneOverlayProps> = ({ visible }) => {
  if (!visible) return null;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-[#24201c] text-[#faf6ec] p-6 text-center select-none"
    >
      <style>{`
        @keyframes rotatePhoneAnim {
          0%, 18% { transform: rotate(0deg); }
          48%, 72% { transform: rotate(-90deg); }
          92%, 100% { transform: rotate(0deg); }
        }
      `}</style>
      <div
        className="w-20 h-20 flex items-center justify-center rounded-2xl bg-[#f2c844] border-[3px] border-[#faf6ec] shadow-[4px_4px_0_#000]"
        style={{ animation: 'rotatePhoneAnim 2.4s ease-in-out infinite' }}
      >
        <svg
          viewBox="0 0 36 56"
          className="w-9 h-14 text-[#2b2622]"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="4" y="3" width="28" height="50" rx="5" />
          <line x1="14" y1="46" x2="22" y2="46" />
          <line x1="15" y1="9" x2="21" y2="9" />
        </svg>
      </div>
      <div className="space-y-1.5 max-w-[280px]">
        <h2 className="text-xl font-black tracking-wide text-[#f2c844]">
          Rotate your phone
        </h2>
        <p className="text-xs font-semibold text-[#faf6ec]/80 leading-relaxed">
          Please hold your device in landscape mode. The game is paused and will resume automatically.
        </p>
      </div>
    </div>
  );
};
