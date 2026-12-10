import React, { useEffect, useRef } from 'react';
import {
  HudSnapshot,
  NOBITA_HOUSE_ORIGIN,
  NOBITA_HOUSE_ROOMS,
  WORLD_LANDMARKS,
  WORLD_ROADS,
} from '../game/worldData';

interface MinimapProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
}

export const Minimap: React.FC<MinimapProps> = ({ hud, onOpenMap }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 160;
    const height = 114;
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Base radar fill
    ctx.fillStyle = hud.insideHouse ? '#172033' : '#2a4a2d';
    ctx.fillRect(0, 0, width, height);

    const cx = width / 2;
    const cy = height / 2;

    if (hud.insideHouse) {
      // ================================================================
      // INTERIOR FLOOR PLAN RADAR (1F or 2F of Nobita's House)
      // ================================================================
      const scale = 6.2; // px per meter
      const lx = hud.x - NOBITA_HOUSE_ORIGIN.x;
      const lz = hud.z - NOBITA_HOUSE_ORIGIN.z;

      ctx.save();
      ctx.translate(cx, cy);
      // Heading-up interior radar (player forward = up)
      ctx.rotate(hud.yaw);

      const floorRooms = NOBITA_HOUSE_ROOMS.filter((r) => r.floor === (hud.floor === 2 ? 2 : 1));
      for (const room of floorRooms) {
        const rx = (room.minX - lx) * scale;
        const ry = (room.minZ - lz) * scale;
        const rw = (room.maxX - room.minX) * scale;
        const rh = (room.maxZ - room.minZ) * scale;

        ctx.fillStyle = room.color;
        ctx.globalAlpha = 0.88;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rx, ry, rw, rh);
      }
      ctx.restore();
    } else {
      // ================================================================
      // GTA-STYLE OUTDOOR HEADING-UP RADAR
      // ================================================================
      const scale = 1.25; // px per meter

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(hud.yaw);

      // River along far West (X = -76)
      ctx.fillStyle = '#0284c7';
      ctx.fillRect((-82 - hud.x) * scale, (-140 - hud.z) * scale, 13 * scale, 280 * scale);

      // Back Mountain green hill mass (East X = 80)
      ctx.fillStyle = '#1f5c28';
      ctx.beginPath();
      ctx.ellipse((84 - hud.x) * scale, (2 - hud.z) * scale, 26 * scale, 48 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Baseball Field / Vacant Lot dirt patch
      ctx.fillStyle = '#b89462';
      ctx.fillRect((-21 - hud.x) * scale, (-24 - hud.z) * scale, 26 * scale, 28 * scale);

      // Roads
      ctx.fillStyle = '#64748b';
      for (const road of WORLD_ROADS) {
        const isEW = road.orientation === 'EW';
        const rw = (isEW ? road.length : road.width) * scale;
        const rh = (isEW ? road.width : road.length) * scale;
        const rx = (road.x - hud.x) * scale - rw / 2;
        const ry = (road.z - hud.z) * scale - rh / 2;
        ctx.fillRect(rx, ry, rw, rh);
      }

      // Highlight Nobita's House footprint in terracotta orange!
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(
        (NOBITA_HOUSE_ORIGIN.x - 6.5 - hud.x) * scale,
        (NOBITA_HOUSE_ORIGIN.z - 5.8 - hud.z) * scale,
        13 * scale,
        11.6 * scale,
      );
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(
        (NOBITA_HOUSE_ORIGIN.x - 6.5 - hud.x) * scale,
        (NOBITA_HOUSE_ORIGIN.z - 5.8 - hud.z) * scale,
        13 * scale,
        11.6 * scale,
      );

      // Landmark Markers
      for (const lm of WORLD_LANDMARKS) {
        const mx = (lm.x - hud.x) * scale;
        const my = (lm.z - hud.z) * scale;
        ctx.fillStyle = lm.color;
        ctx.beginPath();
        ctx.arc(mx, my, lm.enterable ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Active Waypoint Line & Beacon
      if (hud.waypoint) {
        const wx = (hud.waypoint.x - hud.x) * scale;
        const wy = (hud.waypoint.z - hud.z) * scale;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(wx, wy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(wx, wy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // Player FOV cone (always facing straight up on heading-up radar)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 18, cy - 30);
    ctx.lineTo(cx + 18, cy - 30);
    ctx.closePath();
    ctx.fill();

    // Crisp Player Arrow in Center
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx + 5.5, cy + 5.5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 5.5, cy + 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Orbiting North ("N") indicator on rim
    const nAngle = hud.yaw - Math.PI / 2;
    const nx = cx + Math.cos(nAngle) * (width * 0.44);
    const ny = cy + Math.sin(nAngle) * (height * 0.41);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    ctx.restore();
  }, [hud]);

  const hpPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const staminaPct = Math.max(0, Math.min(100, (hud.stamina / hud.maxStamina) * 100));
  const hpColor = hpPct > 55 ? 'bg-emerald-500' : hpPct > 28 ? 'bg-amber-400' : 'bg-red-500';

  return (
    <div className="flex flex-col gap-1.5 select-none pointer-events-auto">
      {/* GTA-Style Minimap Box (Tap to open Full Map) */}
      <button
        type="button"
        onClick={onOpenMap}
        aria-label="Open full neighborhood map"
        className="relative w-[160px] h-[114px] rounded-md overflow-hidden border-2 border-slate-900/90 ring-1 ring-white/25 bg-slate-950 shadow-lg text-left cursor-pointer active:scale-[0.98] transition-transform"
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
        <div className="absolute bottom-1 left-1.5 right-1.5 flex items-center justify-between text-[10px] font-semibold text-white bg-slate-950/80 px-1.5 py-0.5 rounded-sm">
          <span className="truncate max-w-[105px]">
            {hud.insideHouse ? `Nobita ${hud.floor}F` : 'Nobi Town'}
          </span>
          <span className="text-sky-300 font-mono-hud shrink-0">MAP</span>
        </div>
      </button>

      {/* GTA-Style Health & Stamina Bars right underneath Minimap */}
      <div className="w-[160px] bg-slate-950/85 border border-white/15 rounded-md p-1.5 flex flex-col gap-1.5 shadow-md">
        {/* Health Bar */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold text-emerald-300 w-5 shrink-0">HP</span>
          <div className="flex-1 h-2.5 bg-slate-800 rounded-[2px] overflow-hidden">
            <div
              className={`h-full ${hpColor} transition-all duration-150`}
              style={{ width: `${hpPct}%` }}
            />
          </div>
          <span className="font-mono-hud text-[10px] font-semibold text-white w-6 text-right shrink-0">
            {hud.health}
          </span>
        </div>

        {/* Stamina Bar */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold text-sky-300 w-5 shrink-0">ST</span>
          <div className="flex-1 h-1.5 bg-slate-800 rounded-[2px] overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-100"
              style={{ width: `${staminaPct}%` }}
            />
          </div>
          <span className="font-mono-hud text-[10px] text-slate-300 w-6 text-right shrink-0">
            {hud.stamina}
          </span>
        </div>
      </div>
    </div>
  );
};
