import React, { useState } from 'react';
import { Award, Film, Map, Play, RotateCcw, Settings, X } from 'lucide-react';

interface StartMenuProps {
  hasSave: boolean;
  onContinue: () => void;
  onNewGame: () => void;
  onOpenSettings: () => void;
  onOpenEditor: () => void;
  onOpenCutscenes: () => void;
}

export const StartMenu: React.FC<StartMenuProps> = ({
  hasSave,
  onContinue,
  onNewGame,
  onOpenSettings,
  onOpenEditor,
  onOpenCutscenes,
}) => {
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [confirmNewGameOpen, setConfirmNewGameOpen] = useState(false);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-40 flex flex-col items-center justify-between p-4 sm:p-6 pointer-events-auto overflow-hidden"
      style={{
        background:
          'linear-gradient(180deg, #5da9e9 0%, #8bc6f2 42%, #d6eefc 74%, #f4ecd8 100%)',
        paddingTop: 'max(16px, env(safe-area-inset-top))',
        paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
      }}
    >
      {/* Pure static SVG sunlit hills & clouds backdrop (0 GPU / 0 image load / 0 glitches) */}
      <svg
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 w-full h-full select-none"
      >
        {/* Warm morning sun glow */}
        <circle cx="1040" cy="145" r="120" fill="#fff7d6" opacity="0.45" />
        <circle cx="1040" cy="145" r="56" fill="#fffbe8" opacity="0.88" />
        {/* Soft anime cumulus clouds */}
        <g fill="#ffffff" opacity="0.92">
          <ellipse cx="220" cy="155" rx="95" ry="34" />
          <ellipse cx="275" cy="142" rx="68" ry="38" />
          <ellipse cx="165" cy="162" rx="58" ry="26" />
          <ellipse cx="880" cy="210" rx="115" ry="36" />
          <ellipse cx="955" cy="195" rx="72" ry="40" />
          <ellipse cx="815" cy="218" rx="65" ry="25" />
        </g>
        {/* Distant blue-green Urayama hills */}
        <path
          d="M0 540 Q210 430 460 500 T960 475 T1280 510 L1280 720 L0 720 Z"
          fill="#8eb9a8"
          opacity="0.65"
        />
        <path
          d="M0 585 Q320 495 640 555 T1280 535 L1280 720 L0 720 Z"
          fill="#78b068"
        />
        {/* Clean Tsukimidai suburban silhouette (coral roof + warm houses) */}
        <g stroke="#2b2622" strokeWidth="3" strokeLinejoin="round">
          {/* Neighbor house left */}
          <rect x="130" y="545" width="110" height="72" fill="#f3ebdc" />
          <polygon points="120,545 185,500 250,545" fill="#738ba6" />
          {/* Nobita's iconic coral-red gable house silhouette */}
          <rect x="520" y="495" width="160" height="120" fill="#f6efe0" />
          <polygon points="505,495 600,435 695,495" fill="#d8604b" />
          <rect x="565" y="518" width="54" height="36" fill="#9cc4e0" />
          <line x1="592" y1="518" x2="592" y2="554" />
          <line x1="565" y1="536" x2="619" y2="536" />
          <rect x="650" y="545" width="75" height="70" fill="#f6efe0" />
          <polygon points="645,545 688,518 735,545" fill="#d8604b" />
          {/* Neighbor house right */}
          <rect x="980" y="535" width="130" height="82" fill="#efe6d5" />
          <polygon points="968,535 1045,485 1122,535" fill="#769882" />
        </g>
        {/* Soft foreground grass meadow */}
        <path
          d="M0 612 Q640 585 1280 612 L1280 720 L0 720 Z"
          fill="#8cc46c"
        />
      </svg>

      {/* Top Title Crest */}
      <div className="relative z-10 flex flex-col items-center text-center mt-2 sm:mt-5 shrink-0">
        <div className="px-3.5 py-0.5 mb-2 rounded-md bg-[#faf6ec] border-2 border-[#2b2622] shadow-[3px_3px_0_#2b2622] text-[10px] sm:text-xs font-black tracking-[0.22em] text-[#4a6fa5] uppercase">
          Tsukimidai · Open World
        </div>
        <h1
          className="text-4xl sm:text-6xl font-black tracking-tight text-[#faf6ec] leading-none"
          style={{
            textShadow:
              '0 4px 0 #2b2622, -2px -2px 0 #2b2622, 2px -2px 0 #2b2622, -2px 2px 0 #2b2622, 2px 2px 0 #2b2622, 0 8px 18px rgba(0,0,0,0.28)',
          }}
        >
          Nobita&apos;s World
        </h1>
      </div>

      {/* Bottom Action Cluster */}
      <div className="relative z-10 flex flex-col items-center gap-2.5 w-full max-w-[380px] mb-1 sm:mb-4 shrink-0">
        {hasSave ? (
          <div className="grid grid-cols-1 gap-2 w-full">
            <button
              type="button"
              onClick={onContinue}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 sm:py-4 px-8 rounded-xl bg-[#f2c844] hover:bg-[#f7d35d] active:translate-y-0.5 border-[3px] border-[#2b2622] text-[#2b2622] text-xl sm:text-2xl font-black tracking-wider shadow-[4px_4px_0_#2b2622] cursor-pointer transition-colors"
            >
              <Play className="w-6 h-6 fill-[#2b2622]" />
              <span>CONTINUE</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmNewGameOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-2 px-6 rounded-xl bg-[#faf6ec] hover:bg-[#efe8d8] active:translate-y-0.5 border-2 border-[#2b2622] text-[#2b2622] text-xs sm:text-sm font-black tracking-wider uppercase shadow-[3px_3px_0_#2b2622] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>New Game</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onNewGame}
            className="w-full flex items-center justify-center gap-2.5 py-3.5 sm:py-4 px-8 rounded-xl bg-[#f2c844] hover:bg-[#f7d35d] active:translate-y-0.5 border-[3px] border-[#2b2622] text-[#2b2622] text-xl sm:text-2xl font-black tracking-wider shadow-[4px_4px_0_#2b2622] cursor-pointer transition-colors"
          >
            <Play className="w-6 h-6 fill-[#2b2622]" />
            <span>START / NEW GAME</span>
          </button>
        )}

        <div className="grid grid-cols-4 gap-1.5 w-full">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-[#faf6ec] hover:bg-[#efe8d8] active:translate-y-0.5 border-2 border-[#2b2622] text-[#2b2622] text-[11px] sm:text-xs font-black shadow-[3px_3px_0_#2b2622] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={onOpenCutscenes}
            className="flex items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-[#faf6ec] hover:bg-[#efe8d8] active:translate-y-0.5 border-2 border-[#2b2622] text-[#2b2622] text-[11px] sm:text-xs font-black shadow-[3px_3px_0_#2b2622] cursor-pointer"
          >
            <Film className="w-3.5 h-3.5 shrink-0 text-[#d8604b]" />
            <span>Cutscenes</span>
          </button>

          <button
            type="button"
            onClick={onOpenEditor}
            className="flex items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-[#4a6fa5] hover:bg-[#587fb8] active:translate-y-0.5 border-2 border-[#2b2622] text-white text-[11px] sm:text-xs font-black shadow-[3px_3px_0_#2b2622] cursor-pointer"
          >
            <Map className="w-3.5 h-3.5 shrink-0" />
            <span>Edit Map</span>
          </button>

          <button
            type="button"
            onClick={() => setCreditsOpen(true)}
            className="flex items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-[#faf6ec] hover:bg-[#efe8d8] active:translate-y-0.5 border-2 border-[#2b2622] text-[#2b2622] text-[11px] sm:text-xs font-black shadow-[3px_3px_0_#2b2622] cursor-pointer"
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>Credits</span>
          </button>
        </div>
      </div>

      {/* Credits Modal */}
      {creditsOpen && (
        <div
          onClick={() => setCreditsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[380px] rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden text-[#2b2622]"
          >
            <div className="flex items-center justify-between px-4 py-3 bg-[#f2c844] border-b-2 border-[#2b2622]">
              <h2 className="text-sm font-black tracking-wide uppercase">Credits</h2>
              <button
                type="button"
                onClick={() => setCreditsOpen(false)}
                className="p-1 rounded-lg bg-[#faf6ec] border-2 border-[#2b2622] cursor-pointer"
                aria-label="Close Credits"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-xs font-semibold leading-relaxed">
              <p className="text-sm font-black">Nobita&apos;s World — Tsukimidai 3D</p>
              <p>
                A procedural 3D open-world neighborhood inspired by classic Japanese suburban
                animation, built with Three.js, React, and TypeScript.
              </p>
              <div className="rounded-lg bg-[#efe8d8] border border-[#2b2622]/25 p-2.5 space-y-1 text-[11px]">
                <div><strong>World &amp; Landmarks:</strong> Procedural geometry &amp; canvas textures</div>
                <div><strong>Controls:</strong> Mobile PUBG-style dual-touch + Desktop WASD / Pointer-Lock</div>
                <div><strong>Map Editor:</strong> Live full-world layout editor with autosave &amp; JSON export</div>
              </div>
              <button
                type="button"
                onClick={() => setCreditsOpen(false)}
                className="w-full mt-2 py-2 rounded-lg bg-[#2b2622] text-[#f2c844] font-black text-xs uppercase tracking-wider cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* In-App Confirm Overwrite Save Modal */}
      {confirmNewGameOpen && (
        <div
          onClick={() => setConfirmNewGameOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] overflow-hidden text-[#2b2622]"
          >
            <div className="flex items-center justify-between px-4 py-2.5 bg-[#e05d4e] border-b-2 border-[#2b2622] text-white">
              <h2 className="text-sm font-black tracking-wide uppercase">Start New Game?</h2>
              <button
                type="button"
                onClick={() => setConfirmNewGameOpen(false)}
                className="p-1 rounded-lg bg-[#faf6ec] text-[#2b2622] border-2 border-[#2b2622] cursor-pointer"
                aria-label="Cancel New Game"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs font-bold">
              <p className="leading-relaxed">
                Starting a New Game will overwrite your saved Day progress and attached repair parts.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmNewGameOpen(false)}
                  className="py-2 rounded-xl bg-[#efe8d8] hover:bg-[#e5dbc5] border-2 border-[#2b2622] font-black cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmNewGameOpen(false);
                    onNewGame();
                  }}
                  className="py-2 rounded-xl bg-[#e05d4e] hover:bg-[#eb6b5c] text-white border-2 border-[#2b2622] font-black cursor-pointer"
                >
                  Overwrite &amp; Start
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
