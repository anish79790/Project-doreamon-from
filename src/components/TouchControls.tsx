import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Footprints, Hand, Zap } from 'lucide-react';

interface TouchControlsProps {
  isRotatedLandscape: boolean;
  nearbyPrompt: { id: string; label: string; actionText: string } | null;
  onJoystickMove: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onSprintChange: (sprinting: boolean) => void;
  onJump: () => void;
  onInteract: () => void;
}

const JOY_RADIUS = 52;
const SPRINT_THRESHOLD = 0.88;

interface ActiveStickState {
  active: boolean;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
  autoSprint: boolean;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  isRotatedLandscape,
  nearbyPrompt,
  onJoystickMove,
  onLookDelta,
  onSprintChange,
  onJump,
  onInteract,
}) => {
  const stageOverlayRef = useRef<HTMLDivElement | null>(null);

  // Separate multi-touch identifiers for PUBG simultaneous dual-thumb control!
  const leftTouchId = useRef<number | null>(null);
  const rightTouchId = useRef<number | null>(null);
  const leftOrigin = useRef<{ x: number; y: number }>({ x: 96, y: 0 });
  const lastRightPos = useRef<{ x: number; y: number } | null>(null);

  // Desktop mouse drag support (left-zone drags joystick, right-zone drags camera look)
  const mouseMode = useRef<'none' | 'joy' | 'look'>('none');

  const [stick, setStick] = useState<ActiveStickState>({
    active: false,
    originX: 96,
    originY: 0,
    knobX: 0,
    knobY: 0,
    autoSprint: false,
  });
  const [sprintLocked, setSprintLocked] = useState(false);

  // Convert raw screen viewport coords (clientX, clientY) -> local stage landscape coords (lx, ly)
  const toStageCoords = useCallback(
    (clientX: number, clientY: number) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (isRotatedLandscape) {
        // CSS rotate(90deg): +localX maps to +clientY, +localY maps to (vw - clientX)
        return {
          lx: clientY,
          ly: vw - clientX,
          stageW: vh,
          stageH: vw,
        };
      }
      return {
        lx: clientX,
        ly: clientY,
        stageW: vw,
        stageH: vh,
      };
    },
    [isRotatedLandscape],
  );

  const updateStickVector = useCallback(
    (lx: number, ly: number) => {
      const dx = lx - leftOrigin.current.x;
      const dy = ly - leftOrigin.current.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, JOY_RADIUS);
      const kx = dist > 0.001 ? (dx / dist) * clamped : 0;
      const ky = dist > 0.001 ? (dy / dist) * clamped : 0;

      const normX = kx / JOY_RADIUS;
      const normY = -ky / JOY_RADIUS; // Up (-ky) = Forward (+1)
      const isAutoSprint = normY > SPRINT_THRESHOLD && Math.abs(normX) < 0.52;

      setStick({
        active: true,
        originX: leftOrigin.current.x,
        originY: leftOrigin.current.y,
        knobX: kx,
        knobY: ky,
        autoSprint: isAutoSprint,
      });

      onJoystickMove(normX, normY);
      if (!sprintLocked) {
        onSprintChange(isAutoSprint);
      }
    },
    [onJoystickMove, onSprintChange, sprintLocked],
  );

  const releaseStick = useCallback(() => {
    leftTouchId.current = null;
    setStick((prev) => ({
      ...prev,
      active: false,
      knobX: 0,
      knobY: 0,
      autoSprint: false,
    }));
    onJoystickMove(0, 0);
    if (!sprintLocked) {
      onSprintChange(false);
    }
  }, [onJoystickMove, onSprintChange, sprintLocked]);

  // =========================================================================
  // NATIVE MULTI-TOUCH PUBG HANDLERS (100% Simultaneous Dual-Thumb Support!)
  // =========================================================================
  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      // Only intercept touches directly on the control layer (not HUD buttons)
      if (e.target !== stageOverlayRef.current) return;

      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        const { lx, ly, stageW, stageH } = toStageCoords(t.clientX, t.clientY);

        // Left 46% of screen (below top-left minimap area) = Floating Dynamic Joystick!
        const isInLeftZone = lx < stageW * 0.46 && ly > 110;

        if (isInLeftZone && leftTouchId.current === null) {
          leftTouchId.current = t.identifier;
          const clampedOriginX = Math.max(66, Math.min(stageW * 0.4, lx));
          const clampedOriginY = Math.max(150, Math.min(stageH - 66, ly));
          leftOrigin.current = { x: clampedOriginX, y: clampedOriginY };
          updateStickVector(lx, ly);
        } else if (rightTouchId.current === null) {
          // Right side (or second finger anywhere!) = Smooth PUBG Free-Look Camera!
          rightTouchId.current = t.identifier;
          lastRightPos.current = { x: lx, y: ly };
        }
      }
    },
    [toStageCoords, updateStickVector],
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === leftTouchId.current) {
          const { lx, ly } = toStageCoords(t.clientX, t.clientY);
          updateStickVector(lx, ly);
        } else if (t.identifier === rightTouchId.current && lastRightPos.current) {
          const { lx, ly } = toStageCoords(t.clientX, t.clientY);
          const dx = lx - lastRightPos.current.x;
          const dy = ly - lastRightPos.current.y;
          lastRightPos.current = { x: lx, y: ly };
          onLookDelta(dx, dy);
        }
      }
    },
    [toStageCoords, updateStickVector, onLookDelta],
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === leftTouchId.current) {
          releaseStick();
        } else if (t.identifier === rightTouchId.current) {
          rightTouchId.current = null;
          lastRightPos.current = null;
        }
      }
    },
    [releaseStick],
  );

  // =========================================================================
  // DESKTOP MOUSE SUPPORT (Click-drag Left = Joystick, Right/Center = Look!)
  // =========================================================================
  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.target !== stageOverlayRef.current) return;
      const { lx, ly, stageW, stageH } = toStageCoords(e.clientX, e.clientY);
      const isBottomLeftJoy = lx < 220 && ly > stageH - 220;

      if (isBottomLeftJoy) {
        mouseMode.current = 'joy';
        leftOrigin.current = {
          x: Math.max(66, Math.min(200, lx)),
          y: Math.max(stageH - 200, Math.min(stageH - 66, ly)),
        };
        updateStickVector(lx, ly);
      } else {
        mouseMode.current = 'look';
        lastRightPos.current = { x: lx, y: ly };
      }
    },
    [toStageCoords, updateStickVector],
  );

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (mouseMode.current === 'none') return;
      const { lx, ly } = toStageCoords(e.clientX, e.clientY);
      if (mouseMode.current === 'joy') {
        updateStickVector(lx, ly);
      } else if (mouseMode.current === 'look' && lastRightPos.current) {
        const dx = lx - lastRightPos.current.x;
        const dy = ly - lastRightPos.current.y;
        lastRightPos.current = { x: lx, y: ly };
        onLookDelta(dx, dy);
      }
    };
    const onMouseUp = () => {
      if (mouseMode.current === 'joy') {
        releaseStick();
      }
      mouseMode.current = 'none';
      lastRightPos.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [toStageCoords, updateStickVector, onLookDelta, releaseStick]);

  const toggleSprint = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    const next = !sprintLocked;
    setSprintLocked(next);
    onSprintChange(next);
  };

  return (
    <>
      {/* Full-Viewport Multi-Touch PUBG Layer (Left 46% = Floating Joystick, Right 54% = Free Look) */}
      <div
        ref={stageOverlayRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onMouseDown={handleMouseDown}
        className="absolute inset-0 z-10 touch-none pointer-events-auto cursor-grab active:cursor-grabbing"
        aria-label="Touch left side to move with joystick, drag right side to look around"
      >
        {/* Idle Resting Joystick Visual Guide (Bottom-Left) */}
        {!stick.active && (
          <div className="absolute bottom-6 left-7 w-[118px] h-[118px] rounded-full border-2 border-white/30 bg-slate-950/30 flex items-center justify-center pointer-events-none">
            <span className="absolute top-2 text-[9px] font-bold text-white/45">▲</span>
            <span className="absolute bottom-2 text-[9px] font-bold text-white/45">▼</span>
            <span className="absolute left-2.5 text-[9px] font-bold text-white/45">◀</span>
            <span className="absolute right-2.5 text-[9px] font-bold text-white/45">▶</span>
            <div className="w-[46px] h-[46px] rounded-full bg-white/75 border-2 border-white shadow-md" />
          </div>
        )}

        {/* Active Floating Dynamic PUBG Joystick (Appears right where your left thumb touches!) */}
        {stick.active && (
          <div
            className="absolute pointer-events-none"
            style={{
              left: `${stick.originX}px`,
              top: `${stick.originY}px`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            {/* PUBG Sprint Lock Badge above Joystick when pushing forward */}
            <div
              className={`absolute -top-11 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 whitespace-nowrap transition-opacity ${
                stick.autoSprint
                  ? 'bg-amber-400 text-slate-950 opacity-100'
                  : 'bg-slate-950/70 text-white/75 border border-white/25 opacity-80'
              }`}
            >
              <Zap className="w-3 h-3" />
              SPRINT
            </div>

            {/* Outer Analog Ring */}
            <div
              className={`w-[122px] h-[122px] rounded-full border-2 flex items-center justify-center ${
                stick.autoSprint
                  ? 'bg-slate-950/50 border-amber-400/90'
                  : 'bg-slate-950/45 border-sky-400/80'
              }`}
            >
              {/* Inner Analog Thumb Knob */}
              <div
                className={`w-[48px] h-[48px] rounded-full border-2 shadow-xl ${
                  stick.autoSprint
                    ? 'bg-amber-400 border-white'
                    : 'bg-sky-400/95 border-white'
                }`}
                style={{
                  transform: `translate3d(${stick.knobX}px, ${stick.knobY}px, 0)`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM-CENTER: Contextual Interact Prompt */}
      {nearbyPrompt && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInteract();
            }}
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-slate-950/90 hover:bg-slate-900 border-2 border-amber-400 text-white shadow-xl cursor-pointer active:scale-95 transition-transform whitespace-nowrap"
          >
            <Hand className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="text-left">
              <div className="text-[11px] text-amber-300 font-semibold leading-none">
                {nearbyPrompt.label}
              </div>
              <div className="text-xs font-bold leading-tight mt-0.5">
                {nearbyPrompt.actionText}
              </div>
            </div>
            <span className="ml-1 px-1.5 py-0.5 text-[10px] font-mono-hud font-bold bg-amber-400 text-slate-950 rounded">
              E
            </span>
          </button>
        </div>
      )}

      {/* BOTTOM-RIGHT: Ergonomic PUBG / GTA Action Buttons */}
      <div className="absolute bottom-5 right-5 z-20 flex items-end gap-3 pointer-events-auto">
        <button
          type="button"
          onClick={toggleSprint}
          className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 shadow-lg cursor-pointer active:scale-95 transition-transform ${
            sprintLocked || stick.autoSprint
              ? 'bg-amber-400 border-white text-slate-950'
              : 'bg-slate-950/75 border-white/30 text-white'
          }`}
          aria-label="Toggle Sprint"
        >
          <Footprints className="w-5 h-5" />
          <span className="text-[9px] font-bold">RUN</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onJump();
          }}
          className="w-16 h-16 rounded-full bg-slate-950/75 hover:bg-slate-900 border-2 border-white/35 text-white flex flex-col items-center justify-center gap-0.5 shadow-lg cursor-pointer active:scale-95 transition-transform"
          aria-label="Jump"
        >
          <ArrowUp className="w-6 h-6" />
          <span className="text-[10px] font-bold">JUMP</span>
        </button>
      </div>
    </>
  );
};
