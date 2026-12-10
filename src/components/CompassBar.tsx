import React from 'react';

export interface CompassWaypoint {
  bearingDeg: number;
  distanceM: number;
  kind: 'hub' | 'house';
  label: string;
}

interface CompassBarProps {
  headingDeg: number; // 0 = N, 90 = E, 180 = S, 270 = W
  nearestLandmark: string;
  isWading?: boolean;
  waypoint?: CompassWaypoint | null;
}

const COMPASS_TICKS: Array<{ deg: number; label?: string; major?: boolean }> = [];
const CARDINALS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

for (let d = 0; d < 360; d += 15) {
  COMPASS_TICKS.push({
    deg: d,
    label: CARDINALS[d],
    major: d % 45 === 0,
  });
}

/**
 * Compact top-center horizontal Compass Bar showing cardinal directions,
 * degree ticks, live bearing number, thin objective waypoint pin + distance,
 * and nearest Tsukimidai landmark.
 */
export const CompassBar: React.FC<CompassBarProps> = ({
  headingDeg,
  nearestLandmark,
  isWading = false,
  waypoint = null,
}) => {
  const rounded = Math.round(headingDeg) % 360;
  const pxPerDeg = 2.0;
  const halfSpan = 62; // visible degrees on each side

  const visibleTicks: Array<{ key: string; offsetPx: number; label?: string; major?: boolean }> = [];
  for (let i = 0; i < COMPASS_TICKS.length; i++) {
    const t = COMPASS_TICKS[i];
    let diff = t.deg - headingDeg;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    if (Math.abs(diff) <= halfSpan) {
      visibleTicks.push({
        key: `${t.deg}`,
        offsetPx: diff * pxPerDeg,
        label: t.label,
        major: t.major,
      });
    }
  }

  let wpOffsetPx: number | null = null;
  if (waypoint) {
    let diff = waypoint.bearingDeg - headingDeg;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    const clampedDiff = Math.max(-halfSpan + 4, Math.min(halfSpan - 4, diff));
    wpOffsetPx = clampedDiff * pxPerDeg;
  }

  return (
    <div className="pointer-events-none flex flex-col items-center gap-1 select-none">
      <div className="relative w-[220px] sm:w-[252px] h-8 bg-[#2b2622]/80 border-2 border-[#faf6ec]/75 rounded-lg overflow-hidden shadow-[2px_2px_0_rgba(0,0,0,0.35)]">
        {/* Center indicator triangle */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-[#f2c844] z-10" />

        {/* Sliding degree ribbon */}
        {visibleTicks.map((tk) => (
          <div
            key={tk.key}
            style={{ transform: `translate3d(${tk.offsetPx}px, 0, 0)` }}
            className="absolute top-0 left-1/2 -ml-4 w-8 h-full flex flex-col items-center justify-end pb-1"
          >
            {tk.label ? (
              <span
                className={`text-[11px] font-black leading-none tracking-tight ${
                  tk.label === 'N' ? 'text-[#f2c844]' : 'text-[#faf6ec]'
                }`}
              >
                {tk.label}
              </span>
            ) : (
              <div className="w-px h-2 bg-[#faf6ec]/45 mb-0.5" />
            )}
          </div>
        ))}

        {/* Thin Objective Waypoint Marker */}
        {waypoint && wpOffsetPx !== null && (
          <div
            style={{ transform: `translate3d(${wpOffsetPx}px, 0, 0)` }}
            className="absolute top-0.5 left-1/2 -ml-1.5 w-3 h-7 flex flex-col items-center justify-start z-20"
          >
            <div
              className={`w-2 h-2 rotate-45 border border-[#2b2622] ${
                waypoint.kind === 'hub'
                  ? 'bg-[#4ee08a] shadow-[0_0_6px_#4ee08a]'
                  : 'bg-[#f2c844] shadow-[0_0_6px_#f2c844]'
              }`}
            />
            <div
              className={`w-[1.5px] h-3.5 ${
                waypoint.kind === 'hub' ? 'bg-[#4ee08a]/90' : 'bg-[#f2c844]/90'
              }`}
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 px-2.5 py-0.5 bg-[#2b2622]/78 border border-[#faf6ec]/40 rounded-md text-[10px] font-bold text-[#faf6ec] tracking-wide">
        <span className="font-mono text-[#f2c844]">{String(rounded).padStart(3, '0')}°</span>
        <span className="opacity-40">|</span>
        <span className="truncate max-w-[140px]">{nearestLandmark}</span>
        {waypoint && (
          <>
            <span className="opacity-40">|</span>
            <span
              className={`font-mono font-black ${
                waypoint.kind === 'hub' ? 'text-[#6bf0a0]' : 'text-[#ffe066]'
              }`}
            >
              {Math.max(0, Math.round(waypoint.distanceM))}m
            </span>
          </>
        )}
        {isWading && (
          <>
            <span className="opacity-40">|</span>
            <span className="text-[#7fd0ff]">WADING</span>
          </>
        )}
      </div>
    </div>
  );
};

