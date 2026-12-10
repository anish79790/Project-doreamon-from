import React from 'react';
import { Volume2, X } from 'lucide-react';
import { ControllerSettings, CrouchMode, QualityPreset } from '../tsukimidai/main';
import { GAME_CONFIG } from '../config/gameConfig';

interface SettingsModalProps {
  settings: ControllerSettings;
  onChange: (partial: Partial<ControllerSettings>) => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: Array<{ value: QualityPreset; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[390px] max-h-[90dvh] flex flex-col rounded-2xl bg-[#faf6ec] border-[3px] border-[#2b2622] shadow-[5px_5px_0_#2b2622] text-[#2b2622] overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 bg-[#f2c844] border-b-2 border-[#2b2622] shrink-0">
          <h2 className="text-sm font-black tracking-wide uppercase">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-[#faf6ec] hover:bg-[#efe8d8] border-2 border-[#2b2622] cursor-pointer"
            aria-label="Close Settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs font-bold overflow-y-auto">
          {/* Graphics Quality (persisted; never auto-changed) */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <span>Graphics Quality</span>
              <span className="font-mono text-[11px] uppercase text-[#4a6fa5]">
                {settings.quality}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {QUALITY_OPTIONS.map((opt) => {
                const active = settings.quality === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChange({ quality: opt.value })}
                    className={`py-2 rounded-lg border-2 border-[#2b2622] text-xs font-black cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#f2c844] text-[#2b2622] shadow-[2px_2px_0_#2b2622]'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5] text-[#2b2622]/80'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audio Buses: Master, SFX, Ambience, Music */}
          <div className="space-y-2.5 p-2.5 rounded-xl bg-[#efe8d8]/75 border border-[#2b2622]/20">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#6e5c47]">
              <Volume2 className="w-3.5 h-3.5" />
              <span>Audio Buses</span>
            </div>

            {(
              [
                ['masterVolume', 'Master'],
                ['sfxVolume', 'SFX (Footsteps & Doors)'],
                ['ambienceVolume', 'Ambience'],
                ['musicVolume', 'Music'],
              ] as Array<['masterVolume' | 'sfxVolume' | 'ambienceVolume' | 'musicVolume', string]>
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <div className="flex justify-between items-center">
                  <span>{label}</span>
                  <span className="font-mono text-[#4a6fa5]">
                    {Math.round(settings[key] * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings[key]}
                  onChange={(e) => onChange({ [key]: parseFloat(e.target.value) })}
                  className="w-full accent-[#2b2622] cursor-pointer"
                />
              </div>
            ))}
          </div>

          {/* Look Sensitivity */}
          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span>Look Sensitivity</span>
              <span className="font-mono text-[#4a6fa5]">{settings.sensitivity.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2.5}
              step={0.05}
              value={settings.sensitivity}
              onChange={(e) => onChange({ sensitivity: parseFloat(e.target.value) })}
              className="w-full accent-[#2b2622] cursor-pointer"
            />
          </div>

          {/* Field of View (65 - 100 base; indoors adds +10 smoothly) */}
          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span>Base FOV (Indoors +{GAME_CONFIG.camera.indoorFovDelta}°)</span>
              <span className="font-mono text-[#4a6fa5]">{Math.round(settings.fov)}°</span>
            </div>
            <input
              type="range"
              min={GAME_CONFIG.camera.fovMin}
              max={GAME_CONFIG.camera.fovMax}
              step={1}
              value={settings.fov}
              onChange={(e) => onChange({ fov: parseInt(e.target.value, 10) })}
              className="w-full accent-[#2b2622] cursor-pointer"
            />
          </div>

          {/* Crouch Mode (Toggle / Hold) */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <span>Crouch Control (C)</span>
              <span className="font-mono text-[11px] uppercase text-[#4a6fa5]">
                {settings.crouchMode}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['toggle', 'hold'] as CrouchMode[]).map((mode) => {
                const active = settings.crouchMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChange({ crouchMode: mode })}
                    className={`py-1.5 rounded-lg border-2 border-[#2b2622] text-xs font-black capitalize cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#f2c844] text-[#2b2622] shadow-[2px_2px_0_#2b2622]'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5] text-[#2b2622]/80'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Torch Mode (Toggle default / Hold) */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <span>Torch Mode (F)</span>
              <span className="font-mono text-[11px] uppercase text-[#4a6fa5]">
                {settings.torchMode}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['toggle', 'hold'] as const).map((mode) => {
                const active = settings.torchMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChange({ torchMode: mode })}
                    className={`py-1.5 rounded-lg border-2 border-[#2b2622] text-xs font-black capitalize cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#f2c844] text-[#2b2622] shadow-[2px_2px_0_#2b2622]'
                        : 'bg-[#efe8d8] hover:bg-[#e5dbc5] text-[#2b2622]/80'
                    }`}
                  >
                    {mode === 'toggle' ? 'Toggle (Default)' : 'Hold'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Joystick Size */}
          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span>Touch Joystick Size</span>
              <span className="font-mono text-[#4a6fa5]">{Math.round(settings.joystickSize)} px</span>
            </div>
            <input
              type="range"
              min={96}
              max={156}
              step={4}
              value={settings.joystickSize}
              onChange={(e) => onChange({ joystickSize: parseInt(e.target.value, 10) })}
              className="w-full accent-[#2b2622] cursor-pointer"
            />
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 gap-2 pt-1">
            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#efe8d8] border border-[#2b2622]/25 cursor-pointer">
              <span>Invert Look Y</span>
              <input
                type="checkbox"
                checked={settings.invertY}
                onChange={(e) => onChange({ invertY: e.target.checked })}
                className="w-4 h-4 accent-[#2b2622]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#efe8d8] border border-[#2b2622]/25 cursor-pointer">
              <span>First-Person Head-Bob</span>
              <input
                type="checkbox"
                checked={settings.headBob}
                onChange={(e) => onChange({ headBob: e.target.checked })}
                className="w-4 h-4 accent-[#2b2622]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#efe8d8] border border-[#2b2622]/25 cursor-pointer">
              <span>Haptic Feedback</span>
              <input
                type="checkbox"
                checked={settings.haptics}
                onChange={(e) => onChange({ haptics: e.target.checked })}
                className="w-4 h-4 accent-[#2b2622]"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
