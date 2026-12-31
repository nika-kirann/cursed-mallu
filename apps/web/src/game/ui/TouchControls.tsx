import { useRef, useState } from "react";
import type { Controls } from "../controls/Controls";

const RADIUS = 56;

/** Joystick on the left, run and jump on the right. Dragging anywhere else turns the camera. */
export function TouchControls({ controls }: { controls: Controls }) {
  const [knob, setKnob] = useState<{ cx: number; cy: number; x: number; y: number } | null>(null);
  const [running, setRunning] = useState(controls.touchRun);
  const finger = useRef<number | null>(null);

  const move = (cx: number, cy: number, px: number, py: number) => {
    const dx = px - cx;
    const dy = py - cy;
    const d = Math.hypot(dx, dy);
    const k = d > RADIUS ? RADIUS / d : 1;
    const strength = Math.min(1, Math.max(0, (d - 7) / (RADIUS * 0.72)));
    controls.stick.x = d ? (dx / d) * strength : 0;
    controls.stick.y = d ? (-dy / d) * strength : 0;
    setKnob({ cx, cy, x: dx * k, y: dy * k });
  };
  const release = () => {
    finger.current = null;
    controls.stick.x = controls.stick.y = 0;
    setKnob(null);
  };

  return (
    <div className="pointer-events-none absolute bottom-[env(safe-area-inset-bottom)] left-[env(safe-area-inset-left)] right-[env(safe-area-inset-right)] top-0 z-10">
      <div
        className="pointer-events-auto absolute bottom-0 left-0 h-[62%] w-[42%] touch-none"
        data-testid="joystick"
        onPointerDown={(e) => {
          if (finger.current !== null) return;
          finger.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          const box = e.currentTarget.getBoundingClientRect();
          move(e.clientX - box.left, e.clientY - box.top, e.clientX - box.left, e.clientY - box.top);
        }}
        onPointerMove={(e) => {
          if (finger.current !== e.pointerId || !knob) return;
          const box = e.currentTarget.getBoundingClientRect();
          move(knob.cx, knob.cy, e.clientX - box.left, e.clientY - box.top);
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div
          className={`absolute size-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bone/40 bg-night/30 ${knob ? "" : "bottom-6 left-24 translate-y-0"}`}
          style={knob ? { left: knob.cx, top: knob.cy } : undefined}
        >
          <div className="absolute left-1/2 top-1/2 size-12 rounded-full bg-bone/70" style={{ transform: `translate(calc(-50% + ${knob?.x ?? 0}px), calc(-50% + ${knob?.y ?? 0}px))` }} />
        </div>
      </div>

      <div className="absolute bottom-7 right-5 flex items-end gap-4">
        <button
          type="button"
          aria-pressed={running}
          className={`pointer-events-auto size-18 touch-none rounded-full border-2 pt-1 font-bold ${running ? "border-lamp bg-lamp/80 text-night" : "border-bone/40 bg-night/45"}`}
          onPointerDown={() => {
            controls.touchRun = !running;
            setRunning(!running);
          }}
        >
          Run
        </button>
        <button
          type="button"
          className="pointer-events-auto mb-10 size-22 touch-none rounded-full border-2 border-bone/40 bg-night/45 pt-1 text-lg font-bold active:bg-bone/40"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            controls.touchJump = true;
          }}
          onPointerUp={() => (controls.touchJump = false)}
          onPointerCancel={() => (controls.touchJump = false)}
        >
          Jump
        </button>
      </div>
    </div>
  );
}
