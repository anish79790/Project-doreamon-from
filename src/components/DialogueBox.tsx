import React, { useEffect, useState } from 'react';
import { FastForward, MessageSquare } from 'lucide-react';

export interface DialogueLine {
  speaker: string;
  text: string;
}

interface DialogueBoxProps {
  lines: DialogueLine[];
  onClose: () => void;
}

/**
 * Reusable Typewriter Dialogue Box (JSON line array, tap anywhere to advance, Skip button).
 * Clean parchment anime card with zero backdrop-blur over WebGL.
 */
export const DialogueBox: React.FC<DialogueBoxProps> = ({ lines, onClose }) => {
  const [lineIdx, setLineIdx] = useState(0);
  const [charCount, setCharCount] = useState(0);

  const currentLine = lines[lineIdx];
  const fullText = currentLine?.text ?? '';
  const isLineFinished = charCount >= fullText.length;

  useEffect(() => {
    setLineIdx(0);
    setCharCount(0);
  }, [lines]);

  useEffect(() => {
    if (!currentLine) return;
    if (charCount >= fullText.length) return;
    const timer = window.setTimeout(() => {
      setCharCount((c) => Math.min(fullText.length, c + 1));
    }, 26);
    return () => window.clearTimeout(timer);
  }, [charCount, fullText, currentLine]);

  if (!currentLine) return null;

  const handleAdvance = () => {
    if (!isLineFinished) {
      setCharCount(fullText.length);
      return;
    }
    if (lineIdx < lines.length - 1) {
      setLineIdx((i) => i + 1);
      setCharCount(0);
    } else {
      onClose();
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={handleAdvance}
      className="fixed inset-0 z-40 flex items-end justify-center p-3 sm:p-5 bg-black/25 select-none cursor-pointer"
      style={{
        paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
      }}
    >
      <div className="w-full max-w-[600px] rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden text-[#2b2622]">
        <div className="flex items-center justify-between px-4 py-2 bg-[#2b2622] text-[#faf6ec]">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#f2c844]" />
            <span className="text-xs sm:text-sm font-black tracking-wide uppercase text-[#f2c844]">
              {currentLine.speaker}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] text-[#faf6ec]/70">
              {lineIdx + 1}/{lines.length}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#faf6ec]/15 hover:bg-[#faf6ec]/25 text-[#faf6ec] text-[10px] font-black uppercase tracking-wider cursor-pointer"
            >
              <FastForward className="w-3 h-3" />
              <span>Skip</span>
            </button>
          </div>
        </div>

        <div className="px-4 py-3.5 min-h-[76px] sm:min-h-[88px] flex flex-col justify-between gap-2">
          <p className="text-xs sm:text-sm font-bold leading-relaxed text-[#2b2622]">
            {fullText.slice(0, charCount)}
          </p>
          <div className="flex items-center justify-end text-[10px] font-black uppercase tracking-wider text-[#6e5c47]">
            {!isLineFinished
              ? 'Tap to reveal'
              : lineIdx < lines.length - 1
              ? 'Tap to continue ▸'
              : 'Tap to close ▸'}
          </div>
        </div>
      </div>
    </div>
  );
};
