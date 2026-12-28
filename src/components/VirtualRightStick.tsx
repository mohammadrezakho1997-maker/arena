import React, { useEffect, useRef } from 'react';
import { GESTURE_LABELS, GestureType, GuardMode } from '../combat/types';

interface VirtualRightStickProps {
  stickX: number;
  stickY: number;
  ltHeld: boolean;
  guardMode: GuardMode;
  recognizedGesture: GestureType;
  trail: Array<{ x: number; y: number; age: number }>;
  onStickInput: (x: number, y: number, active: boolean) => void;
  onGuardToggle: (held: boolean) => void;
}

const SIZE = 128;

export function VirtualRightStick({
  stickX,
  stickY,
  ltHeld,
  guardMode,
  recognizedGesture,
  trail,
  onStickInput,
  onGuardToggle,
}: VirtualRightStickProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== SIZE * dpr || canvas.height !== SIZE * dpr) {
      canvas.width = SIZE * dpr;
      canvas.height = SIZE * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);

    const cx = SIZE / 2;
    const cy = SIZE / 2;
    const maxR = SIZE / 2 - 12;

    // Outer disk
    ctx.fillStyle = ltHeld ? 'rgba(32, 77, 117, 0.72)' : 'rgba(19, 15, 11, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, maxR + 6, 0, Math.PI * 2);
    ctx.fill();

    // Inner deadzone & axis hairlines
    ctx.strokeStyle = 'rgba(216, 166, 74, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - maxR, cy);
    ctx.lineTo(cx + maxR, cy);
    ctx.moveTo(cx, cy - maxR);
    ctx.lineTo(cx, cy + maxR);
    ctx.stroke();

    // Border ring
    ctx.strokeStyle = ltHeld ? '#5ab2df' : 'rgba(216, 166, 74, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR + 6, 0, Math.PI * 2);
    ctx.stroke();

    // Gesture trail
    const pts = trail.filter((p) => p.age < 1.0);
    if (pts.length > 1) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const alpha = Math.max(0, 1 - a.age) * 0.85;
        ctx.strokeStyle = ltHeld
          ? `rgba(90, 178, 223, ${alpha})`
          : `rgba(244, 200, 102, ${alpha})`;
        ctx.lineWidth = 2.4 * (1 - a.age * 0.6);
        ctx.beginPath();
        ctx.moveTo(cx + a.x * maxR, cy - a.y * maxR);
        ctx.lineTo(cx + b.x * maxR, cy - b.y * maxR);
        ctx.stroke();
      }
    }

    // Active stick dot
    const dx = cx + stickX * maxR;
    const dy = cy - stickY * maxR;
    ctx.fillStyle = ltHeld ? '#7ed2fa' : '#e6b85c';
    ctx.beginPath();
    ctx.arc(dx, dy, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#130f0b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [stickX, stickY, ltHeld, trail]);

  const updateFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const maxR = rect.width / 2 - 12;
    const nx = (e.clientX - (rect.left + rect.width / 2)) / maxR;
    const ny = -(e.clientY - (rect.top + rect.height / 2)) / maxR;
    const len = Math.hypot(nx, ny);
    if (len > 1) onStickInput(nx / len, ny / len, true);
    else onStickInput(nx, ny, true);
  };

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-1.5">
      <div className="relative">
        <canvas
          ref={canvasRef}
          style={{ width: SIZE, height: SIZE }}
          className="cursor-crosshair rounded-full touch-none"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            draggingRef.current = true;
            updateFromPointer(e);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            e.stopPropagation();
            updateFromPointer(e);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            draggingRef.current = false;
            onStickInput(0, 0, false);
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
            onStickInput(0, 0, false);
          }}
        />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onGuardToggle(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onGuardToggle(false);
          }}
          onPointerLeave={() => onGuardToggle(false)}
          className={`cursor-pointer rounded-sm border px-2.5 py-1 text-[11px] font-medium tracking-wider uppercase transition-colors ${
            ltHeld
              ? 'border-[#5ab2df] bg-[#1e4a6e]/90 text-[#dff3ff]'
              : 'border-[#d8a64a]/40 bg-[#130f0b]/85 text-[#efe6d4]/85 hover:border-[#d8a64a]'
          }`}
        >
          {ltHeld ? guardMode.replace('_', ' ') : 'Hold LT Guard'}
        </button>
      </div>
      <span className="text-[11px] text-[#d8a64a] font-medium tracking-wide whitespace-nowrap">
        {GESTURE_LABELS[recognizedGesture]}
      </span>
    </div>
  );
}
