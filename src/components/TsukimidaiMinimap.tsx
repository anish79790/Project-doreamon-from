import React, { useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { LANDMARKS, LANDMARK_LABELS, ROAD_SEGMENTS } from '../tsukimidai/config';
import { GAME_CONFIG } from '../config/gameConfig';
import { MinimapLiveData } from '../tsukimidai/editor/types';

interface MinimapMarker {
  x: number;
  z: number;
  kind: 'hub' | 'house';
  label: string;
}

interface TsukimidaiMinimapProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  liveData?: MinimapLiveData | null;
  targetPos?: MinimapMarker | null;
  hubPos?: { x: number; z: number } | null;
  onTeleport: (x: number, z: number) => void;
}

/**
 * Interactive top-down SVG Minimap of Tsukimidai.
 * - Updates live from WorldLayoutConfig (buildings, walls, roads) after every map edit!
 * - Highlights current target house and Urayama Hill hub safe zone.
 * - Compact <= 24vh in top-right corner during gameplay; tap to enlarge into a full modal map!
 * - Tapping anywhere on the enlarged map teleports directly there.
 */
export const TsukimidaiMinimap: React.FC<TsukimidaiMinimapProps> = ({
  playerX,
  playerZ,
  playerYaw,
  liveData,
  targetPos = null,
  hubPos = null,
  onTeleport,
}) => {
  const [enlarged, setEnlarged] = useState(false);

  const minX = -76;
  const maxX = 96;
  const minZ = -108;
  const maxZ = 102;
  const size = 204;

  const toX = (wx: number) => ((wx - minX) / (maxX - minX)) * size;
  const toY = (wz: number) => ((wz - minZ) / (maxZ - minZ)) * size;
  const scaleX = size / (maxX - minX);
  const scaleZ = size / (maxZ - minZ);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>, allowTeleport: boolean) => {
    if (!allowTeleport) {
      setEnlarged(true);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const wx = minX + (px / rect.width) * (maxX - minX);
    const wz = minZ + (py / rect.height) * (maxZ - minZ);
    onTeleport(wx, wz);
    setEnlarged(false);
  };

  const px = toX(playerX);
  const py = toY(playerZ);
  const yawDeg = (-playerYaw * 180) / Math.PI + 180;
  const bb = LANDMARKS.river.baseballCenter;

  const renderSvg = (isModal: boolean) => (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      onClick={(e) => handleSvgClick(e, isModal)}
      className={
        isModal
          ? 'block w-[min(78dvh,86vw)] h-[min(78dvh,86vw)] cursor-crosshair'
          : 'block w-full h-full cursor-pointer'
      }
      aria-label="Tsukimidai Minimap"
    >
      {/* Town grass background */}
      <rect x={0} y={0} width={size} height={size} fill="#b7de94" />

      {/* River channel */}
      <rect
        x={0}
        y={toY(LANDMARKS.river.waterCenterZ - LANDMARKS.river.waterWidth * 0.5)}
        width={size}
        height={LANDMARKS.river.waterWidth * scaleZ}
        fill="#83c7e6"
      />

      {/* Baseball ground diamond */}
      <polygon
        points={`${toX(bb.x)},${toY(bb.z - 6)} ${toX(bb.x + 11)},${toY(bb.z + 5)} ${toX(bb.x)},${toY(bb.z + 16)} ${toX(bb.x - 11)},${toY(bb.z + 5)}`}
        fill="#e6cf9e"
        stroke="#ffffff"
        strokeWidth={1}
      />

      {/* Urayama river ring + hill */}
      <circle
        cx={toX(LANDMARKS.urayama.x)}
        cy={toY(LANDMARKS.urayama.z)}
        r={LANDMARKS.urayama.riverOuterR * scaleX}
        fill="#83c7e6"
      />
      <circle
        cx={toX(LANDMARKS.urayama.x)}
        cy={toY(LANDMARKS.urayama.z)}
        r={LANDMARKS.urayama.hillRadius * scaleX}
        fill="#65a65b"
        stroke="#453d37"
        strokeWidth={1}
      />

      {/* Railway track corridor */}
      <rect
        x={toX(LANDMARKS.railway.track1X - 2.2)}
        y={0}
        width={6.6 * scaleX}
        height={size}
        fill="#a9a299"
      />
      <line
        x1={toX(LANDMARKS.railway.track1X)}
        y1={0}
        x2={toX(LANDMARKS.railway.track1X)}
        y2={size}
        stroke="#45494f"
        strokeWidth={1.2}
        strokeDasharray="3 2"
      />
      <line
        x1={toX(LANDMARKS.railway.track2X)}
        y1={0}
        x2={toX(LANDMARKS.railway.track2X)}
        y2={size}
        stroke="#45494f"
        strokeWidth={1.2}
        strokeDasharray="3 2"
      />

      {/* Live Roads */}
      {liveData
        ? liveData.roads.map((r) => (
            <rect
              key={r.id}
              x={toX(r.x - r.w * 0.5)}
              y={toY(r.z - r.d * 0.5)}
              width={r.w * scaleX}
              height={r.d * scaleZ}
              fill="#d5d4da"
            />
          ))
        : ROAD_SEGMENTS.map((seg) => {
            const isX = seg.axis === 'x';
            const rw = (isX ? seg.length : seg.width) * scaleX;
            const rh = (isX ? seg.width : seg.length) * scaleZ;
            return (
              <rect
                key={seg.id}
                x={toX(seg.x) - rw * 0.5}
                y={toY(seg.z) - rh * 0.5}
                width={rw}
                height={rh}
                fill="#d5d4da"
              />
            );
          })}

      {/* Live Buildings & Landmarks */}
      {liveData &&
        liveData.buildings.map((b) => (
          <rect
            key={b.id}
            x={toX(b.x - b.w * 0.5)}
            y={toY(b.z - b.d * 0.5)}
            width={Math.max(2, b.w * scaleX)}
            height={Math.max(2, b.d * scaleZ)}
            fill={b.color}
            stroke="#453d37"
            strokeWidth={b.kind === 'landmark' ? 1 : 0.5}
          />
        ))}

      {/* Live Walls & Fences */}
      {liveData &&
        liveData.walls.map((w) => (
          <line
            key={w.id}
            x1={toX(w.x1)}
            y1={toY(w.z1)}
            x2={toX(w.x2)}
            y2={toY(w.z2)}
            stroke={w.style === 'hedge' ? '#3d7a36' : w.style === 'wood' ? '#7a5434' : '#3a3531'}
            strokeWidth={1.4}
          />
        ))}

      {/* Numbered teleport dots (1..9) */}
      {LANDMARK_LABELS.filter((l) => l.keyNum > 0).map((lm) => (
        <g key={lm.id}>
          <circle
            cx={toX(lm.pos[0])}
            cy={toY(lm.pos[2])}
            r={isModal ? 6.2 : 5.2}
            fill={lm.color}
            stroke="#ffffff"
            strokeWidth={1}
          />
          <text
            x={toX(lm.pos[0])}
            y={toY(lm.pos[2]) + 2.8}
            textAnchor="middle"
            fontSize={isModal ? 8 : 7}
            fontWeight="bold"
            fill="#ffffff"
          >
            {lm.keyNum}
          </text>
        </g>
      ))}

      {/* Urayama Hub Safe Zone highlight ring (14 m radius on Shrine 1 plateau) */}
      {hubPos && (
        <g>
          <circle
            cx={toX(hubPos.x)}
            cy={toY(hubPos.z)}
            r={Math.max(isModal ? 12 : 9, GAME_CONFIG.hub.safeZoneRadius * scaleX)}
            fill="rgba(78, 224, 138, 0.22)"
            stroke="#36c773"
            strokeWidth={1.6}
            strokeDasharray="3 2"
          />
          <circle
            cx={toX(hubPos.x)}
            cy={toY(hubPos.z)}
            r={2.5}
            fill="#4ee08a"
            stroke="#2b2622"
            strokeWidth={0.8}
          />
        </g>
      )}

      {/* Active Target House / Hub Pulsing Ring */}
      {targetPos && (
        <g>
          <circle
            cx={toX(targetPos.x)}
            cy={toY(targetPos.z)}
            r={isModal ? 10 : 8.5}
            fill="none"
            stroke={targetPos.kind === 'hub' ? '#4ee08a' : '#f2c844'}
            strokeWidth={2.2}
          >
            <animate attributeName="r" values="6;13;6" dur="1.6s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.95;0.25;0.95" dur="1.6s" repeatCount="indefinite" />
          </circle>
          <circle
            cx={toX(targetPos.x)}
            cy={toY(targetPos.z)}
            r={isModal ? 4.2 : 3.4}
            fill={targetPos.kind === 'hub' ? '#4ee08a' : '#f2c844'}
            stroke="#2b2622"
            strokeWidth={1}
          />
        </g>
      )}

      {/* Live player directional pointer */}
      <g transform={`translate(${px}, ${py}) rotate(${yawDeg})`}>
        <polygon
          points="0,-6 4.5,5 0,2.5 -4.5,5"
          fill="#ff2e2e"
          stroke="#ffffff"
          strokeWidth={1.2}
        />
      </g>
    </svg>
  );

  return (
    <>
      {/* Compact Corner Minimap (strictly <= 24vh tall so it never overlaps right controls) */}
      <div
        className="bg-[#f7f2e7] border-2 border-[#2b2622] rounded-xl shadow-[3px_3px_0_#2b2622] overflow-hidden select-none flex flex-col"
        style={{ width: 'min(24dvh, 148px)', maxHeight: '24dvh' }}
      >
        <div
          onClick={() => setEnlarged(true)}
          className="px-2 py-0.5 bg-[#2b2622] text-[#faf5ea] flex items-center justify-between text-[9px] font-bold tracking-wide cursor-pointer shrink-0"
        >
          <span>MAP</span>
          <Maximize2 className="w-2.5 h-2.5 text-[#f2c844]" />
        </div>
        <div className="flex-1 aspect-square min-h-0 overflow-hidden">
          {renderSvg(false)}
        </div>
      </div>

      {/* Enlarged Interactive Map Modal (Tap anywhere to teleport) */}
      {enlarged && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setEnlarged(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#f7f2e7] border-[3px] border-[#2b2622] rounded-2xl shadow-[6px_6px_0_#2b2622] overflow-hidden"
          >
            <div className="px-3.5 py-2 bg-[#2b2622] text-[#faf5ea] flex items-center justify-between text-xs font-black">
              <span>TSUKIMIDAI MAP · Tap anywhere to teleport</span>
              <button
                type="button"
                onClick={() => setEnlarged(false)}
                className="p-1 rounded bg-[#faf6ec] text-[#2b2622] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderSvg(true)}
            <div className="px-3 py-1.5 bg-[#efe8d8] border-t border-[#2b2622]/20 text-[11px] font-mono font-bold text-[#2b2622] flex justify-between">
              <span>Player: X {Math.round(playerX)}, Z {Math.round(playerZ)}</span>
              <span>Live Layout</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
