import React, { useRef, useState } from 'react';
import {
  ArrowDownToLine,
  EyeOff,
  Flashlight,
  Hand,
  Radar,
  Zap,
} from 'lucide-react';
import type { SimulationControls } from '../horror/HorrorViewport';
import type { HudState } from '../horror/types';

interface MobileControlsProps {
  hud: HudState;
  controlsRef: React.MutableRefObject<SimulationControls | null>;
}

const MAX_STICK_RADIUS = 44;

export const MobileControls: React.FC<MobileControlsProps> = ({ hud, controlsRef }) => {
  const stickPointerId = useRef<number | null>(null);
  const stickOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickOffset, setStickOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);

  const lookPointerId = useRef<number | null>(null);
  const lastLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickPointerId.current !== null) return;
    stickPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);

    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    stickOrigin.current = { x: cx, y: cy };
    setStickActive(true);
    updateStick(e.clientX, e.clientY);
  };

  const updateStick = (clientX: number, clientY: number) => {
    const dx = clientX - stickOrigin.current.x;
    const dy = clientY - stickOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, MAX_STICK_RADIUS);
    const angle = Math.atan2(dy, dx);
    const ox = dist > 0.01 ? Math.cos(angle) * clampedDist : 0;
    const oy = dist > 0.01 ? Math.sin(angle) * clampedDist : 0;

    setStickOffset({ x: ox, y: oy });
    // Invert Y so dragging up moves forward (+1)
    controlsRef.current?.setTouchMove(ox / MAX_STICK_RADIUS, -oy / MAX_STICK_RADIUS);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.stopPropagation();
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.stopPropagation();
    stickPointerId.current = null;
    setStickActive(false);
    setStickOffset({ x: 0, y: 0 });
    controlsRef.current?.setTouchMove(0, 0);
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only handle touch or pen here; desktop mouse uses canvas pointer lock / drag
    if (e.pointerType === 'mouse') return;
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    lastLookPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    const dx = e.clientX - lastLookPos.current.x;
    const dy = e.clientY - lastLookPos.current.y;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    controlsRef.current?.addTouchLook(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    lookPointerId.current = null;
  };

  const pulseReady = hud.pulseCooldown <= 0.1;
  const interactAvailable = Boolean(hud.promptText);

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* Right-Side Touch-Look Pad (Multi-touch camera rotation on mobile) */}
      <div
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        className="pointer-events-auto absolute top-16 right-0 bottom-0 left-40 touch-none"
        aria-hidden="true"
      />

      {/* Bottom-Left Virtual Analog Thumbstick */}
      {!hud.isHidden && (
        <div
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          className="pointer-events-auto absolute bottom-5 left-5 sm:bottom-7 sm:left-7 w-36 h-36 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
          aria-label="Movement joystick"
        >
          {/* Outer Base Ring */}
          <div
            className={`w-28 h-28 rounded-full border transition-colors flex items-center justify-center relative ${
              stickActive
                ? hud.isSprinting
                  ? 'border-amber-400/60 bg-[#0d1015]/55'
                  : 'border-white/35 bg-[#0d1015]/50'
                : 'border-white/18 bg-[#0b0d11]/38'
            }`}
          >
            {/* Cardinal Guide Ticks */}
            <span className="absolute top-1.5 w-1 h-1.5 rounded-full bg-white/30" />
            <span className="absolute bottom-1.5 w-1 h-1.5 rounded-full bg-white/30" />
            <span className="absolute left-1.5 w-1.5 h-1 rounded-full bg-white/30" />
            <span className="absolute right-1.5 w-1.5 h-1 rounded-full bg-white/30" />

            {/* Movable Thumb Puck */}
            <div
              className={`w-12 h-12 rounded-full border shadow-lg transition-colors ${
                stickActive
                  ? 'bg-[#ece8e1]/35 border-white/60'
                  : 'bg-[#ece8e1]/20 border-white/35'
              }`}
              style={{
                transform: `translate3d(${stickOffset.x}px, ${stickOffset.y}px, 0)`,
              }}
            />
          </div>
        </div>
      )}

      {/* Bottom-Right Ergonomic Touch Action Cluster */}
      <div className="pointer-events-auto absolute bottom-5 right-5 sm:bottom-7 sm:right-7 flex items-end gap-3 touch-none">
        {/* Secondary Row: Crouch, Flashlight, Pulse */}
        <div className="flex flex-col items-end gap-2.5">
          <div className="flex items-center gap-2.5">
            {/* Motion Pulse Scanner */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                controlsRef.current?.triggerPulse();
              }}
              aria-label="Motion scanner pulse"
              className={`min-w-[52px] min-h-[52px] px-2 rounded-full border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                pulseReady
                  ? 'bg-[#10161d]/85 border-sky-400/50 text-sky-300'
                  : 'bg-[#0b0d11]/75 border-white/12 text-[#7c756c]'
              }`}
            >
              <Radar className="w-4 h-4" aria-hidden="true" />
              <span className="text-[10px] font-mono-nums font-semibold leading-none">
                {pulseReady ? 'Pulse' : `${Math.ceil(hud.pulseCooldown)}s`}
              </span>
            </button>

            {/* Crouch / Stealth */}
            {!hud.isHidden && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  controlsRef.current?.toggleCrouch();
                }}
                aria-label="Toggle crouch"
                className={`min-w-[52px] min-h-[52px] px-2 rounded-full border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                  hud.isCrouching
                    ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-300'
                    : 'bg-[#0d1014]/82 border-white/18 text-[#d6cfc5]'
                }`}
              >
                <ArrowDownToLine className="w-4 h-4" aria-hidden="true" />
                <span className="text-[10px] font-semibold leading-none">
                  {hud.isCrouching ? 'Quiet' : 'Crouch'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {/* Flashlight Toggle */}
            {!hud.isHidden && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  controlsRef.current?.toggleFlashlight();
                }}
                aria-label="Toggle flashlight"
                className={`min-w-[54px] min-h-[54px] px-2 rounded-full border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                  hud.flashlightOn
                    ? 'bg-amber-950/88 border-amber-400/70 text-amber-300'
                    : 'bg-[#0d1014]/82 border-white/18 text-[#9c9488]'
                }`}
              >
                <Flashlight className="w-4 h-4" aria-hidden="true" />
                <span className="text-[10px] font-mono-nums font-semibold leading-none">
                  {Math.round(hud.battery)}%
                </span>
              </button>
            )}

            {/* Hold to Sprint */}
            {!hud.isHidden && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  controlsRef.current?.setTouchSprint(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  controlsRef.current?.setTouchSprint(false);
                }}
                onPointerCancel={() => controlsRef.current?.setTouchSprint(false)}
                aria-label="Hold to sprint"
                className={`min-w-[54px] min-h-[54px] px-2 rounded-full border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer touch-none ${
                  hud.isSprinting
                    ? 'bg-red-900/90 border-red-400 text-white'
                    : 'bg-[#0d1014]/82 border-white/18 text-[#d6cfc5]'
                }`}
              >
                <Zap className="w-4 h-4" aria-hidden="true" />
                <span className="text-[10px] font-semibold leading-none">Sprint</span>
              </button>
            )}
          </div>
        </div>

        {/* Primary Thumb Interact / Hide Button */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            controlsRef.current?.triggerInteract();
          }}
          aria-label={hud.promptText ?? 'Interact'}
          className={`w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 shadow-xl transition-transform active:scale-95 cursor-pointer ${
            hud.isHidden
              ? 'bg-amber-600/90 border-amber-300 text-white'
              : interactAvailable
              ? 'bg-amber-500 border-amber-200 text-[#141008]'
              : 'bg-[#0d1014]/65 border-white/18 text-[#8a8278]'
          }`}
        >
          {hud.isHidden ? (
            <EyeOff className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Hand className="w-5 h-5" aria-hidden="true" />
          )}
          <span className="text-[10px] font-bold leading-none">
            {hud.isHidden ? 'Exit' : interactAvailable ? 'Use' : 'Act'}
          </span>
        </button>
      </div>
    </div>
  );
};
