import React, { useState } from 'react';
import { Compass, Home, MapPin, Navigation, X } from 'lucide-react';
import {
  HudSnapshot,
  MapLandmark,
  NOBITA_HOUSE_ORIGIN,
  NOBITA_HOUSE_ROOMS,
  WORLD_LANDMARKS,
  WORLD_ROADS,
} from '../game/worldData';

interface WorldMapModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onSetWaypoint: (landmarkId: string | null) => void;
  onFastTravel: (landmarkId: string) => void;
  onEnterNobitaRoom: () => void;
}

const NEIGHBOR_HOUSES = [
  { x: -46, z: 72, w: 11, d: 9, roof: '#2563eb' },
  { x: -18, z: 34, w: 11, d: 9, roof: '#7c3aed' },
  { x: 12, z: 34, w: 12, d: 10, roof: '#0f766e' },
  { x: -18, z: 72, w: 10, d: 9, roof: '#be123c' },
  { x: 12, z: 72, w: 10, d: 9, roof: '#475569' },
  { x: -32, z: -58, w: 10, d: 9, roof: '#b45309' },
];

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  hud,
  onClose,
  onSetWaypoint,
  onFastTravel,
  onEnterNobitaRoom,
}) => {
  const [tab, setTab] = useState<'town' | 'house'>(hud.insideHouse ? 'house' : 'town');
  const [selectedId, setSelectedId] = useState<string>('nobita-home');

  const selectedLandmark: MapLandmark =
    WORLD_LANDMARKS.find((l) => l.id === selectedId) ?? WORLD_LANDMARKS[0];

  // World -> SVG conversion for Town Map (viewBox 0 0 420 336 covering X: -95..115, Z: -78..90)
  const toSvgX = (wx: number) => ((wx + 95) / 210) * 420;
  const toSvgY = (wz: number) => ((wz + 78) / 168) * 336;
  const toSvgW = (meters: number) => (meters / 210) * 420;
  const toSvgH = (meters: number) => (meters / 168) * 336;

  const playerSvgX = toSvgX(hud.x);
  const playerSvgY = toSvgY(hud.z);
  const playerDeg = (-hud.yaw * 180) / Math.PI;

  const localPlayerX = hud.x - NOBITA_HOUSE_ORIGIN.x;
  const localPlayerZ = hud.z - NOBITA_HOUSE_ORIGIN.z;

  return (
    <div className="absolute inset-0 z-40 bg-slate-950/94 flex flex-col p-3 sm:p-4 text-white pointer-events-auto">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-4 pb-2.5 border-b border-white/15 shrink-0">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-base sm:text-lg font-bold tracking-tight whitespace-nowrap">
            Nobi Town Atlas
          </h2>
          <div className="flex items-center gap-1 p-0.5 bg-slate-900 rounded-md border border-white/10">
            <button
              type="button"
              onClick={() => setTab('town')}
              className={`px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'town'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Neighborhood Map
            </button>
            <button
              type="button"
              onClick={() => setTab('house')}
              className={`px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'house'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Nobita&apos;s House (1F &amp; 2F)
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-md cursor-pointer whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" />
          Resume
        </button>
      </div>

      {/* Main Content Split */}
      <div className="flex-1 min-h-0 flex gap-3 pt-3 overflow-hidden">
        {/* Left: Detailed Illustrated Neighborhood Atlas */}
        <div className="flex-1 min-w-0 bg-slate-900 border border-white/15 rounded-lg overflow-hidden relative flex items-center justify-center">
          {tab === 'town' ? (
            <svg
              viewBox="0 0 420 336"
              className="w-full h-full max-h-full object-contain select-none"
            >
              <defs>
                <linearGradient id="riverGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#0ea5e9" />
                  <stop offset="50%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#0284c7" />
                </linearGradient>
                <radialGradient id="mountainGrad" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#1c5c26" />
                  <stop offset="65%" stopColor="#2f7a34" />
                  <stop offset="100%" stopColor="#4f9446" />
                </radialGradient>
              </defs>

              {/* Lush Suburban Green Base */}
              <rect x="0" y="0" width="420" height="336" fill="#63a854" />

              {/* Subtle Topographic Grid Lines */}
              {[60, 120, 180, 240, 300, 360].map((gx) => (
                <line
                  key={gx}
                  x1={gx}
                  y1={0}
                  x2={gx}
                  y2={336}
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="0.7"
                />
              ))}
              {[56, 112, 168, 224, 280].map((gy) => (
                <line
                  key={gy}
                  x1={0}
                  y1={gy}
                  x2={420}
                  y2={gy}
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="0.7"
                />
              ))}

              {/* Shakujii-Style River Canal + Concrete Embankments */}
              <rect x={toSvgX(-84)} y="0" width={toSvgW(16)} height="336" fill="#cbd5e1" />
              <rect x={toSvgX(-82.5)} y="0" width={toSvgW(13)} height="336" fill="url(#riverGrad)" />

              {/* Sculpted Urayama Back Mountain with Elevation Contours */}
              <ellipse cx={toSvgX(88)} cy={toSvgY(4)} rx={toSvgW(34)} ry={toSvgH(66)} fill="url(#mountainGrad)" />
              <ellipse
                cx={toSvgX(89)}
                cy={toSvgY(2)}
                rx={toSvgW(24)}
                ry={toSvgH(44)}
                fill="none"
                stroke="#86efac"
                strokeOpacity="0.32"
                strokeWidth="1"
              />
              <ellipse
                cx={toSvgX(89)}
                cy={toSvgY(0)}
                rx={toSvgW(13)}
                ry={toSvgH(22)}
                fill="none"
                stroke="#bbf7d0"
                strokeOpacity="0.4"
                strokeWidth="1"
              />

              {/* Baseball Field & Vacant Lot (Akichi) with Diamond & 3 Pipes */}
              <rect
                x={toSvgX(-21)}
                y={toSvgY(-24)}
                width={toSvgW(26)}
                height={toSvgH(28)}
                rx="4"
                fill="#d2ae7a"
                stroke="#8a6a42"
                strokeWidth="1.2"
              />
              <polygon
                points={`${toSvgX(-8)},${toSvgY(-2)} ${toSvgX(-1)},${toSvgY(-9)} ${toSvgX(-8)},${toSvgY(-16)} ${toSvgX(-15)},${toSvgY(-9)}`}
                fill="none"
                stroke="#fef3c7"
                strokeWidth="1.2"
              />
              {/* 3 Concrete Pipes tiny icon */}
              <circle cx={toSvgX(-16)} cy={toSvgY(-4.5)} r="2.4" fill="#94a3b8" stroke="#334155" strokeWidth="0.7" />
              <circle cx={toSvgX(-14)} cy={toSvgY(-4.5)} r="2.4" fill="#94a3b8" stroke="#334155" strokeWidth="0.7" />
              <circle cx={toSvgX(-15)} cy={toSvgY(-6.2)} r="2.4" fill="#cbd5e1" stroke="#334155" strokeWidth="0.7" />

              {/* Central Park Plaza */}
              <circle
                cx={toSvgX(13)}
                cy={toSvgY(-4)}
                r={toSvgW(9)}
                fill="#e5d5b7"
                stroke="#6b8e55"
                strokeWidth="1.4"
              />

              {/* Elementary School Athletic Yard & Running Track */}
              <rect
                x={toSvgX(32)}
                y={toSvgY(-26)}
                width={toSvgW(28)}
                height={toSvgH(22)}
                rx="3"
                fill="#d8ba8a"
              />
              <ellipse
                cx={toSvgX(46)}
                cy={toSvgY(-15)}
                rx={toSvgW(9)}
                ry={toSvgH(6)}
                fill="none"
                stroke="#ffffff"
                strokeWidth="1"
              />
              {/* Elementary School L-Shaped Roof */}
              <path
                d={`M ${toSvgX(36)} ${toSvgY(-34)} H ${toSvgX(62)} V ${toSvgY(-12)} H ${toSvgX(54.5)} V ${toSvgY(-26)} H ${toSvgX(36)} Z`}
                fill="#c2512e"
                stroke="#5c2110"
                strokeWidth="1.2"
              />

              {/* Shopping Hall & Goda Goods Roofs */}
              <rect
                x={toSvgX(-60)}
                y={toSvgY(-29.5)}
                width={toSvgW(16)}
                height={toSvgH(11)}
                fill="#2563eb"
                stroke="#1e3a8a"
                strokeWidth="1.2"
              />
              <rect x={toSvgX(-61)} y={toSvgY(-13.5)} width={toSvgW(6.5)} height={toSvgH(7)} fill="#c2410c" stroke="#fff" strokeWidth="0.6" />
              <rect x={toSvgX(-53.5)} y={toSvgY(-13.5)} width={toSvgW(6.5)} height={toSvgH(7)} fill="#1d4ed8" stroke="#fff" strokeWidth="0.6" />
              <rect x={toSvgX(-45.5)} y={toSvgY(-13.5)} width={toSvgW(6.5)} height={toSvgH(7)} fill="#7e22ce" stroke="#fff" strokeWidth="0.6" />

              {/* Festival Shrine Terrace & Red Torii Bar */}
              <rect
                x={toSvgX(-13)}
                y={toSvgY(-69)}
                width={toSvgW(22)}
                height={toSvgH(18)}
                rx="2"
                fill="#cbd5e1"
                stroke="#64748b"
                strokeWidth="1"
              />
              <rect x={toSvgX(-7)} y={toSvgY(-64.5)} width={toSvgW(10)} height={toSvgH(7.5)} fill="#1e293b" />
              <rect x={toSvgX(-5.5)} y={toSvgY(-48.5)} width={toSvgW(7)} height="3" fill="#dc2626" />

              {/* Parking Lot with Bays */}
              <rect
                x={toSvgX(32)}
                y={toSvgY(28)}
                width={toSvgW(24)}
                height={toSvgH(20)}
                rx="2"
                fill="#475569"
                stroke="#94a3b8"
                strokeWidth="1"
              />

              {/* Suburban Roads + Bridges over River */}
              {WORLD_ROADS.map((road, idx) => {
                const isEW = road.orientation === 'EW';
                const rw = toSvgW(isEW ? road.length : road.width);
                const rh = toSvgH(isEW ? road.width : road.length);
                return (
                  <g key={idx}>
                    <rect
                      x={toSvgX(road.x) - rw / 2}
                      y={toSvgY(road.z) - rh / 2}
                      width={rw}
                      height={rh}
                      fill="#334155"
                      stroke="#e2e8f0"
                      strokeWidth="0.9"
                    />
                  </g>
                );
              })}

              {/* Neighboring Houses Roof Footprints */}
              {NEIGHBOR_HOUSES.map((h, i) => (
                <rect
                  key={i}
                  x={toSvgX(h.x - h.w / 2)}
                  y={toSvgY(h.z - h.d / 2)}
                  width={toSvgW(h.w)}
                  height={toSvgH(h.d)}
                  rx="1.5"
                  fill={h.roof}
                  stroke="#0f172a"
                  strokeWidth="0.9"
                />
              ))}

              {/* NOBITA'S HOUSE Highlighted Yard & Terracotta Gabled Roof! */}
              <rect
                x={toSvgX(NOBITA_HOUSE_ORIGIN.x - 9.5)}
                y={toSvgY(NOBITA_HOUSE_ORIGIN.z - 11.5)}
                width={toSvgW(19)}
                height={toSvgH(22)}
                rx="2"
                fill="#84cc6c"
                stroke="#fef08a"
                strokeWidth="1.2"
              />
              <rect
                x={toSvgX(NOBITA_HOUSE_ORIGIN.x - 6.5)}
                y={toSvgY(NOBITA_HOUSE_ORIGIN.z - 5.8)}
                width={toSvgW(13)}
                height={toSvgH(11.6)}
                rx="1.5"
                fill="#ea580c"
                stroke="#ffffff"
                strokeWidth="1.6"
              />
              <line
                x1={toSvgX(NOBITA_HOUSE_ORIGIN.x - 2)}
                y1={toSvgY(NOBITA_HOUSE_ORIGIN.z - 5.8)}
                x2={toSvgX(NOBITA_HOUSE_ORIGIN.x - 2)}
                y2={toSvgY(NOBITA_HOUSE_ORIGIN.z + 5.8)}
                stroke="#fed7aa"
                strokeWidth="1.2"
              />

              {/* Active Waypoint Route */}
              {hud.waypoint && (
                <line
                  x1={playerSvgX}
                  y1={playerSvgY}
                  x2={toSvgX(hud.waypoint.x)}
                  y2={toSvgY(hud.waypoint.z)}
                  stroke="#38bdf8"
                  strokeWidth="2.4"
                  strokeDasharray="5 4"
                />
              )}

              {/* Clickable Landmark Pins */}
              {WORLD_LANDMARKS.map((lm) => {
                const lx = toSvgX(lm.x);
                const ly = toSvgY(lm.z);
                const isSelected = lm.id === selectedId;
                const isWaypoint = hud.waypoint?.id === lm.id;
                return (
                  <g key={lm.id} onClick={() => setSelectedId(lm.id)} className="cursor-pointer">
                    {(isSelected || isWaypoint) && (
                      <circle
                        cx={lx}
                        cy={ly}
                        r="11.5"
                        fill="none"
                        stroke={isWaypoint ? '#38bdf8' : '#facc15'}
                        strokeWidth="2.2"
                      />
                    )}
                    <circle
                      cx={lx}
                      cy={ly}
                      r={lm.enterable ? 6.2 : 4.8}
                      fill={lm.color}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    <text
                      x={lx}
                      y={ly + 14.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="8.5"
                      fontWeight="700"
                      style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 2.6 }}
                    >
                      {lm.name}
                    </text>
                  </g>
                );
              })}

              {/* Live Player Directional Arrow */}
              <g transform={`translate(${playerSvgX}, ${playerSvgY}) rotate(${playerDeg})`}>
                <polygon
                  points="0,-8.5 6.5,6 0,3 -6.5,6"
                  fill="#ffffff"
                  stroke="#0f172a"
                  strokeWidth="1.8"
                />
              </g>
            </svg>
          ) : (
            <div className="w-full h-full grid grid-cols-2 gap-3 p-3 overflow-auto">
              {[1, 2].map((floorNum) => {
                const rooms = NOBITA_HOUSE_ROOMS.filter((r) => r.floor === floorNum);
                const toFx = (lx: number) => ((lx + 7.5) / 15) * 180;
                const toFy = (lz: number) => ((lz + 6.5) / 13) * 156;
                const showPlayerHere = hud.insideHouse && hud.floor === floorNum;
                return (
                  <div
                    key={floorNum}
                    className="bg-slate-950 border border-white/10 rounded-md p-2 flex flex-col"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold pb-1.5 text-slate-200">
                      <span>
                        {floorNum === 1 ? 'Ground Floor (1F)' : "Second Floor (2F · Nobita's Room)"}
                      </span>
                      {showPlayerHere && (
                        <span className="text-sky-400 font-mono-hud text-[11px]">YOU ARE HERE</span>
                      )}
                    </div>
                    <svg viewBox="0 0 180 156" className="w-full flex-1 bg-slate-900/70 rounded">
                      {rooms.map((r) => {
                        const rx = toFx(r.minX);
                        const ry = toFy(r.minZ);
                        const rw = ((r.maxX - r.minX) / 15) * 180;
                        const rh = ((r.maxZ - r.minZ) / 13) * 156;
                        return (
                          <g key={r.id}>
                            <rect
                              x={rx}
                              y={ry}
                              width={rw}
                              height={rh}
                              fill={r.color}
                              fillOpacity="0.86"
                              stroke="#0f172a"
                              strokeWidth="1.5"
                            />
                            <text
                              x={rx + rw / 2}
                              y={ry + rh / 2 + 2}
                              textAnchor="middle"
                              fill="#0f172a"
                              fontSize="6.8"
                              fontWeight="700"
                            >
                              {r.name}
                            </text>
                          </g>
                        );
                      })}
                      {showPlayerHere && (
                        <g
                          transform={`translate(${toFx(localPlayerX)}, ${toFy(localPlayerZ)}) rotate(${playerDeg})`}
                        >
                          <polygon
                            points="0,-7 5,5 0,2.5 -5,5"
                            fill="#dc2626"
                            stroke="#ffffff"
                            strokeWidth="1.4"
                          />
                        </g>
                      )}
                    </svg>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Sidebar: Selected Landmark & Fast Travel Controls */}
        <div className="w-[215px] sm:w-[245px] shrink-0 bg-slate-900 border border-white/15 rounded-lg p-3 flex flex-col gap-2.5 overflow-hidden">
          <div className="pb-2 border-b border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-white truncate">
                {selectedLandmark.name}
              </span>
              {selectedLandmark.enterable && (
                <span className="text-[10px] font-semibold text-orange-300 shrink-0">
                  Enterable
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              {selectedLandmark.subtitle}
            </p>
            <div className="grid grid-cols-2 gap-1.5 mt-2.5">
              <button
                type="button"
                onClick={() => {
                  onSetWaypoint(selectedLandmark.id);
                  onClose();
                }}
                className="flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 rounded cursor-pointer whitespace-nowrap"
              >
                <MapPin className="w-3 h-3" />
                Waypoint
              </button>
              <button
                type="button"
                onClick={() => {
                  onFastTravel(selectedLandmark.id);
                  onClose();
                }}
                className="flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded cursor-pointer whitespace-nowrap"
              >
                <Navigation className="w-3 h-3" />
                Go Here
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onEnterNobitaRoom();
              onClose();
            }}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-orange-500/20 hover:bg-orange-500/30 border border-orange-400/40 text-orange-200 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Home className="w-3.5 h-3.5" />
            Jump to Nobita&apos;s Room (2F)
          </button>

          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 pr-0.5">
            {WORLD_LANDMARKS.map((lm) => {
              const active = lm.id === selectedId;
              return (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => setSelectedId(lm.id)}
                  className={`flex items-center justify-between px-2 py-1.5 rounded text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-800 text-white border border-sky-400/40'
                      : 'text-slate-300 hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <span className="truncate font-medium">{lm.name}</span>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 ml-2"
                    style={{ backgroundColor: lm.color }}
                  />
                </button>
              );
            })}
          </div>

          {hud.waypoint && (
            <button
              type="button"
              onClick={() => onSetWaypoint(null)}
              className="flex items-center justify-center gap-1 text-[11px] text-slate-300 hover:text-white py-1 cursor-pointer"
            >
              <Compass className="w-3 h-3" />
              Clear Waypoint
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
