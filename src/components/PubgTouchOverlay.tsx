import React, { useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUp, ChevronsUp, Eye, Flashlight, Hand, Map as MapIcon } from 'lucide-react';
import { CameraMode, CrouchMode } from '../tsukimidai/main';
import { TorchMode } from '../config/gameConfig';

interface PubgTouchOverlayProps {
  joystickSize: number; // default 120 px (thumb scales proportionally: 52 px at 120 px)
  cameraMode: CameraMode;
  interactPrompt: string | null;
  isCrouching: boolean;
  crouchMode: CrouchMode;
  flashlightOn: boolean;
  torchMode: TorchMode;
  isHiding?: boolean;
  isCarrying?: boolean;
  onJoystickChange: (nx: number, ny: number, autoSprint: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onDesktopDragDelta: (dx: number, dy: number) => void;
  onWheelDelta: (deltaY: number) => void;
  onJump: () => void;
  onCrouchChange: (held: boolean) => void;
  onFlashlightChange: (pressed: boolean) => void;
  onInteract: () => void;
  onInteractHoldStart?: () => void;
  onInteractHoldEnd?: () => void;
  onDropCarried?: () => void;
  onThrowCarried?: () => void;
  onToggleFpTp: () => void;
  onToggleMap: () => void;
  onDesktopCanvasClick: () => void;
}

interface ActiveJoystick {
  pointerId: number;
  originX: number;
  originY: number;
  dx: number;
  dy: number;
  autoSprint: boolean;
}

const DEADZONE = 0.12;
const SPRINT_THRESHOLD = 0.88;

/**
 * PUBG-style Multi-Touch Overlay:
 * - Independent pointerId tracking for Left Dynamic Joystick & Right Touch-Look pad
 * - Touch-action: none (blocks page scroll, rubber-band, pinch-zoom)
 * - Dynamic Left Joystick appears anywhere the left half of screen is touched
 *   (default 120px base, 52px thumb, 0.12 deadzone, analog speed, outer-edge auto-sprint arrow)
 * - Right half drags camera look with smoothed inertia
 * - Semi-transparent thumb-reachable right-side buttons: Jump, Interact (E), FP/TP, Map (no crouch)
 */
export const PubgTouchOverlay: React.FC<PubgTouchOverlayProps> = ({
  joystickSize,
  cameraMode,
  interactPrompt,
  isCrouching,
  crouchMode,
  flashlightOn,
  torchMode,
  isHiding = false,
  isCarrying = false,
  onJoystickChange,
  onLookDelta,
  onDesktopDragDelta,
  onWheelDelta,
  onJump,
  onCrouchChange,
  onFlashlightChange,
  onInteract,
  onInteractHoldStart,
  onInteractHoldEnd,
  onDropCarried,
  onThrowCarried,
  onToggleFpTp,
  onToggleMap,
  onDesktopCanvasClick,
}) => {
  const [joy, setJoy] = useState<ActiveJoystick | null>(null);
  const joyRef = useRef<ActiveJoystick | null>(null);
  const lookPointerIdRef = useRef<number | null>(null);
  const lastLookPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const mouseDragIdRef = useRef<number | null>(null);
  const lastMousePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const baseSize = joystickSize;
  const thumbSize = Math.round(baseSize * (52 / 120));
  const maxTravel = Math.max(24, (baseSize - thumbSize) * 0.5 + 14);

  const updateJoystick = (clientX: number, clientY: number) => {
    const current = joyRef.current;
    if (!current) return;

    const rawDx = clientX - current.originX;
    const rawDy = clientY - current.originY;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, maxTravel);
    const angle = Math.atan2(rawDy, rawDx);

    const visualDx = Math.cos(angle) * clampedDist;
    const visualDy = Math.sin(angle) * clampedDist;
    const normMag = dist / maxTravel; // can exceed 1 when pushed firmly to outer edge

    let nx = 0;
    let ny = 0;
    let autoSprint = false;

    if (normMag > DEADZONE) {
      const remapped = Math.min(1, (normMag - DEADZONE) / (1 - DEADZONE));
      nx = Math.cos(angle) * remapped;
      ny = Math.sin(angle) * remapped;
      // Pushing joystick to outer edge activates auto-sprint
      autoSprint = normMag >= SPRINT_THRESHOLD;
    }

    const updated: ActiveJoystick = {
      ...current,
      dx: visualDx,
      dy: visualDy,
      autoSprint,
    };
    joyRef.current = updated;
    setJoy(updated);
    onJoystickChange(nx, ny, autoSprint);
  };

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Desktop mouse clicks trigger pointer-lock + fallback drag-look (never spawn mobile joystick)
    if (e.pointerType === 'mouse') {
      if (e.button === 0) {
        onDesktopCanvasClick();
        e.currentTarget.setPointerCapture(e.pointerId);
        mouseDragIdRef.current = e.pointerId;
        lastMousePosRef.current = { x: e.clientX, y: e.clientY };
      }
      return;
    }

    e.preventDefault();
    const halfW = window.innerWidth * 0.5;

    if (!isHiding && e.clientX < halfW && joyRef.current === null) {
      // Spawn dynamic left joystick at exact touch position
      e.currentTarget.setPointerCapture(e.pointerId);
      const nextJoy: ActiveJoystick = {
        pointerId: e.pointerId,
        originX: e.clientX,
        originY: e.clientY,
        dx: 0,
        dy: 0,
        autoSprint: false,
      };
      joyRef.current = nextJoy;
      setJoy(nextJoy);
      onJoystickChange(0, 0, false);
    } else if ((isHiding || e.clientX >= halfW) && lookPointerIdRef.current === null) {
      // Right half look drag (or full-screen peek drag while hiding!)
      e.currentTarget.setPointerCapture(e.pointerId);
      lookPointerIdRef.current = e.pointerId;
      lastLookPosRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      if (mouseDragIdRef.current === e.pointerId) {
        const dx = e.clientX - lastMousePosRef.current.x;
        const dy = e.clientY - lastMousePosRef.current.y;
        lastMousePosRef.current = { x: e.clientX, y: e.clientY };
        onDesktopDragDelta(dx, dy);
      }
      return;
    }

    if (joyRef.current && e.pointerId === joyRef.current.pointerId) {
      e.preventDefault();
      updateJoystick(e.clientX, e.clientY);
      return;
    }

    if (lookPointerIdRef.current === e.pointerId) {
      e.preventDefault();
      const dx = e.clientX - lastLookPosRef.current.x;
      const dy = e.clientY - lastLookPosRef.current.y;
      lastLookPosRef.current = { x: e.clientX, y: e.clientY };
      onLookDelta(dx, dy);
    }
  };

  const releasePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mouseDragIdRef.current === e.pointerId) {
      mouseDragIdRef.current = null;
    }
    if (joyRef.current && e.pointerId === joyRef.current.pointerId) {
      joyRef.current = null;
      setJoy(null);
      onJoystickChange(0, 0, false);
    }
    if (lookPointerIdRef.current === e.pointerId) {
      lookPointerIdRef.current = null;
    }
  };

  const stopBubble = (e: React.PointerEvent) => {
    e.stopPropagation();
  };

  const isFp = cameraMode === 'firstPerson';

  return (
    <>
      {/* Full-viewport transparent touch capture layer (sits directly over WebGL, beneath HUD buttons) */}
      <div
        onPointerDown={handleSurfacePointerDown}
        onPointerMove={handleSurfacePointerMove}
        onPointerUp={releasePointer}
        onPointerCancel={releasePointer}
        onWheel={(e) => onWheelDelta(e.deltaY)}
        style={{ touchAction: 'none' }}
        className="absolute inset-0 z-[5]"
      />

      {/* Dynamic Left Joystick visual (hidden while hiding inside a spot) */}
      {joy && !isHiding && (
        <div
          style={{
            left: joy.originX,
            top: joy.originY,
            width: baseSize,
            height: baseSize,
            transform: 'translate(-50%, -50%)',
          }}
          className="pointer-events-none fixed z-20 rounded-full border-2 border-[#faf6ec]/75 bg-[#2b2622]/35 flex items-center justify-center"
        >
          {/* Auto-Sprint Arrow indicator when pushed to outer edge */}
          {joy.autoSprint && (
            <div className="absolute -top-9 left-1/2 -translate-x-1/2 flex flex-col items-center">
              <div className="px-1.5 py-0.5 rounded bg-[#f2c844] border border-[#2b2622] text-[#2b2622] text-[9px] font-black tracking-wider flex items-center gap-0.5 shadow-[1px_1px_0_#2b2622]">
                <ChevronsUp className="w-3 h-3" />
                <span>SPRINT</span>
              </div>
            </div>
          )}

          {/* Subtle deadzone ring */}
          <div
            style={{
              width: Math.max(16, baseSize * 0.24),
              height: Math.max(16, baseSize * 0.24),
            }}
            className="rounded-full border border-[#faf6ec]/30"
          />

          {/* Thumb knob (52px at 120px base) */}
          <div
            style={{
              width: thumbSize,
              height: thumbSize,
              transform: `translate3d(${joy.dx}px, ${joy.dy}px, 0)`,
            }}
            className={`absolute rounded-full border-2 shadow-[0_2px_8px_rgba(0,0,0,0.4)] transition-colors ${
              joy.autoSprint
                ? 'bg-[#f2c844] border-[#2b2622]'
                : 'bg-[#faf6ec]/90 border-[#2b2622]'
            }`}
          />
        </div>
      )}

      {/* Right-Side Thumb-Reachable Semi-Transparent Action Buttons (hidden cleanly while hiding) */}
      {!isHiding && (
      <div
        onPointerDown={stopBubble}
        style={{
          touchAction: 'none',
          bottom: 'max(14px, env(safe-area-inset-bottom))',
          right: 'max(14px, env(safe-area-inset-right))',
        }}
        className="fixed z-20 flex items-end gap-2 select-none"
      >
        {/* Optional Carry Controls (Drop / Throw) when holding a physics prop */}
        {isCarrying && (
          <div className="flex flex-col items-center gap-2 mb-1">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onThrowCarried?.();
              }}
              className="w-11 h-11 rounded-full bg-[#e05d4e]/95 border-2 border-[#2b2622] text-white flex flex-col items-center justify-center shadow-[2px_2px_0_rgba(0,0,0,0.4)] cursor-pointer active:scale-95 transition-transform"
              aria-label="Throw Carried Prop (Q)"
            >
              <span className="text-[8px] font-black leading-none">THROW</span>
              <span className="text-[8px] font-mono opacity-85">Q</span>
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onDropCarried?.();
              }}
              className="w-11 h-11 rounded-full bg-[#f2c844]/95 border-2 border-[#2b2622] text-[#2b2622] flex flex-col items-center justify-center shadow-[2px_2px_0_rgba(0,0,0,0.4)] cursor-pointer active:scale-95 transition-transform"
              aria-label="Drop Carried Prop (E)"
            >
              <span className="text-[8px] font-black leading-none">DROP</span>
              <span className="text-[8px] font-mono opacity-85">E</span>
            </button>
          </div>
        )}
        {/* Inner column of right-hand cluster: Torch (Toggle default / Hold) + Crouch (C) */}
        <div className="flex flex-col items-center gap-2 mb-1">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (torchMode === 'hold') {
                e.currentTarget.setPointerCapture(e.pointerId);
              }
              onFlashlightChange(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              if (torchMode === 'hold') {
                onFlashlightChange(false);
              }
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              if (torchMode === 'hold') {
                onFlashlightChange(false);
              }
            }}
            className={`w-11 h-11 rounded-full border-2 flex flex-col items-center justify-center shadow-[2px_2px_0_rgba(0,0,0,0.35)] cursor-pointer active:scale-95 transition-transform ${
              flashlightOn
                ? 'bg-[#ffe17d]/95 border-[#2b2622] text-[#2b2622]'
                : 'bg-[#2b2622]/72 border-[#faf6ec]/75 text-[#faf6ec]'
            }`}
            aria-label={torchMode === 'toggle' ? 'Toggle Flashlight (F)' : 'Hold Flashlight (F)'}
          >
            <Flashlight className="w-3.5 h-3.5" />
            <span className="text-[8px] font-black leading-none mt-0.5">LIGHT</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (crouchMode === 'hold') {
                e.currentTarget.setPointerCapture(e.pointerId);
              }
              onCrouchChange(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              if (crouchMode === 'hold') {
                onCrouchChange(false);
              }
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              if (crouchMode === 'hold') {
                onCrouchChange(false);
              }
            }}
            className={`w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center shadow-[2px_2px_0_rgba(0,0,0,0.35)] cursor-pointer active:scale-95 transition-transform ${
              isCrouching
                ? 'bg-[#5aa86e]/95 border-[#2b2622] text-white'
                : 'bg-[#2b2622]/72 border-[#faf6ec]/75 text-[#faf6ec]'
            }`}
            aria-label="Crouch (C)"
          >
            <ArrowDownToLine className="w-4 h-4" />
            <span className="text-[8px] font-black leading-none mt-0.5">CROUCH</span>
          </button>
        </div>

        {/* Middle column of right-hand cluster: Map + Interact (E) */}
        <div className="flex flex-col items-center gap-2.5 mb-1">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleMap();
            }}
            className="w-12 h-12 rounded-full bg-[#2b2622]/72 active:bg-[#4c7a63] border-2 border-[#faf6ec]/75 text-[#faf6ec] flex flex-col items-center justify-center shadow-[2px_2px_0_rgba(0,0,0,0.35)] cursor-pointer active:scale-95 transition-transform"
            aria-label="Toggle Map"
          >
            <MapIcon className="w-4 h-4" />
            <span className="text-[9px] font-black leading-none mt-0.5">MAP</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (onInteractHoldStart) {
                e.currentTarget.setPointerCapture(e.pointerId);
                onInteractHoldStart();
              } else {
                onInteract();
              }
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onInteractHoldEnd?.();
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              onInteractHoldEnd?.();
            }}
            className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center shadow-[2px_2px_0_rgba(0,0,0,0.4)] cursor-pointer active:scale-95 transition-transform ${
              interactPrompt
                ? 'bg-[#f2c844]/95 border-[#2b2622] text-[#2b2622]'
                : 'bg-[#2b2622]/72 border-[#faf6ec]/75 text-[#faf6ec]'
            }`}
            aria-label="Interact"
          >
            <Hand className="w-4 h-4" />
            <span className="text-[9px] font-black leading-none mt-0.5">USE (E)</span>
          </button>
        </div>

        {/* Right column of right-hand cluster: FP/TP toggle + Large Jump button */}
        <div className="flex flex-col items-center gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleFpTp();
            }}
            className="w-12 h-12 rounded-full bg-[#2b2622]/72 active:bg-[#4a6fa5] border-2 border-[#faf6ec]/75 text-[#faf6ec] flex flex-col items-center justify-center shadow-[2px_2px_0_rgba(0,0,0,0.35)] cursor-pointer active:scale-95 transition-transform"
            aria-label="Toggle First-Person or Third-Person"
          >
            <Eye className="w-4 h-4" />
            <span className="text-[9px] font-black leading-none mt-0.5">{isFp ? 'FP' : 'TP'}</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onJump();
            }}
            className="w-16 h-16 rounded-full bg-[#2b2622]/78 active:bg-[#f2c844] active:text-[#2b2622] border-2 border-[#faf6ec]/85 text-[#faf6ec] flex flex-col items-center justify-center shadow-[2px_2px_0_rgba(0,0,0,0.45)] cursor-pointer active:scale-95 transition-transform"
            aria-label="Jump"
          >
            <ArrowUp className="w-6 h-6 stroke-[2.6]" />
            <span className="text-[9px] font-black leading-none">JUMP</span>
          </button>
        </div>
      </div>
      )}
    </>
  );
};
