import { Lock, Map, Mic } from 'lucide-react';
import { useRef, useState } from 'react';
import type { SimSnapshot } from '../engine/types';

interface FlightControlsProps {
  snapshot: SimSnapshot;
  onStickChange: (x: number, y: number) => void;
  onThrottleChange: (pct: number) => void;
  onOpenMap: () => void;
  onPttStart: () => void;
  onPttStop: () => void;
}

export function FlightControls({
  snapshot,
  onStickChange,
  onThrottleChange,
  onOpenMap,
  onPttStart,
  onPttStop,
}: FlightControlsProps) {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const thrRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const stickActiveRef = useRef(false);
  const thrActiveRef = useRef(false);

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(20, rect.width / 2 - 14);
    let dx = (clientX - cx) / maxR;
    let dy = (clientY - cy) / maxR;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    setKnob({ x: dx, y: dy });
    // Inverted realistic stick: pushing forward (dy < 0, drag UP) pitches nose DOWN; pulling back (dy > 0, drag DOWN) pitches nose UP
    onStickChange(dx, dy);
  };

  const resetStick = () => {
    stickActiveRef.current = false;
    setKnob({ x: 0, y: 0 });
    onStickChange(0, 0);
  };

  const updateThrottle = (clientY: number) => {
    const el = thrRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    onThrottleChange(Math.round(frac * 100));
  };

  const kneeboardLocked = snapshot.kneeboardLockedRemainingSec > 0;
  const mapOpen = snapshot.focusZone === 'map';
  const headsDownCockpit =
    snapshot.focusZone === 'flight' ||
    snapshot.focusZone === 'systems' ||
    snapshot.focusZone === 'comms';

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 bottom-14 md:bottom-2.5 px-2 lg:px-3.5 items-end justify-between z-[25] ${
        mapOpen ? 'hidden md:flex' : 'flex'
      }`}
    >
      {/* Left side: Translucent Long-Throw Throttle Lever (1% precision) + optional Voice PTT button */}
      <div className="flex items-end gap-2 pointer-events-auto">
        <div
          className={`flex-col items-center gap-1 ${
            headsDownCockpit ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="font-mono text-[9.5px] font-bold text-[#EDF2F7] bg-[#0B0E11]/82 border border-[#334155]/80 px-1.5 py-0.5 rounded tabular-nums">
            THR {Math.round(snapshot.throttlePct)}%
          </div>
          <button
            id="btn-thr-up"
            type="button"
            aria-label="Increase throttle by 1 percent"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onThrottleChange(Math.min(100, Math.round(snapshot.throttlePct) + 1));
            }}
            className="w-9 lg:w-10 h-6 rounded bg-[#0B0E11]/78 hover:bg-[#1E293B] border border-[#475569]/80 text-[#E2E8F0] font-mono text-xs font-bold leading-none flex items-center justify-center cursor-pointer active:scale-95 transition"
          >
            +
          </button>
          <div
            ref={thrRef}
            id="control-throttle"
            role="slider"
            aria-label="Throttle Lever"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(snapshot.throttlePct)}
            onPointerDown={(e) => {
              e.stopPropagation();
              thrActiveRef.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              updateThrottle(e.clientY);
            }}
            onPointerMove={(e) => {
              if (!thrActiveRef.current) return;
              e.stopPropagation();
              updateThrottle(e.clientY);
            }}
            onPointerUp={() => {
              thrActiveRef.current = false;
            }}
            onPointerCancel={() => {
              thrActiveRef.current = false;
            }}
            className="relative w-9 lg:w-11 h-[min(220px,36dvh)] sm:h-60 lg:h-64 rounded-full bg-[#0B0E11]/68 border border-[#475569]/80 backdrop-blur-sm cursor-ns-resize touch-none"
          >
            {/* Subtle 10% scale ticks */}
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((tick) => (
              <div
                key={tick}
                className={`absolute left-1.5 right-1.5 h-px pointer-events-none ${
                  tick === 50 ? 'bg-[#94A3B8]/45' : 'bg-[#64748B]/30'
                }`}
                style={{ bottom: `${tick}%` }}
              />
            ))}
            {/* 240 kt nominal detent mark (60% TRQ) */}
            <div
              className="absolute inset-x-1 h-0.5 bg-[#10B981]/90 pointer-events-none"
              style={{ bottom: '60%' }}
              title="240 kt cruise detent (60% TRQ)"
            />
            {/* Lever knob */}
            <div
              className="absolute left-1/2 -translate-x-1/2 w-8 lg:w-9 h-3.5 rounded-sm bg-[#334155] border border-[#CBD5E1] shadow-md pointer-events-none"
              style={{
                bottom: `clamp(0px, calc(${snapshot.throttlePct}% - 7px), calc(100% - 14px))`,
              }}
            />
          </div>
          <button
            id="btn-thr-down"
            type="button"
            aria-label="Decrease throttle by 1 percent"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onThrottleChange(Math.max(15, Math.round(snapshot.throttlePct) - 1));
            }}
            className="w-9 lg:w-10 h-6 rounded bg-[#0B0E11]/78 hover:bg-[#1E293B] border border-[#475569]/80 text-[#E2E8F0] font-mono text-xs font-bold leading-none flex items-center justify-center cursor-pointer active:scale-95 transition"
          >
            −
          </button>
        </div>

        {/* Touch Hold-to-Talk Voice PTT button (visible when in Voice Mode) */}
        {snapshot.inputMode === 'voice' && (
          <button
            id="btn-touch-ptt"
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onPttStart();
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onPttStop();
            }}
            onPointerCancel={onPttStop}
            onPointerLeave={onPttStop}
            className={`w-11 h-11 lg:w-12 lg:h-12 rounded-full border-2 font-mono text-[9px] font-bold flex flex-col items-center justify-center touch-none cursor-pointer shadow-lg ${
              snapshot.voiceListening
                ? 'bg-[#10B981] border-[#A7F3D0] text-[#04140d] scale-105'
                : 'bg-[#0B0E11]/78 border-[#38BDF8] text-[#7DD3FC]'
            }`}
          >
            <Mic className="w-4 h-4" />
            PTT
          </button>
        )}
      </div>

      {/* Right side: Held-Up VFR Map toggle pill + Spring-Centered Virtual Flight Stick */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        <button
          id="btn-pull-vfr-map"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMap();
          }}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-mono text-[9.5px] lg:text-[10px] font-bold backdrop-blur-sm cursor-pointer shadow-lg transition whitespace-nowrap ${
            kneeboardLocked
              ? 'bg-[#3B1215]/90 border-[#EF4444] text-[#FCA5A5]'
              : mapOpen
                ? 'bg-[#0C2B22]/90 border-[#10B981] text-[#6EE7B7] hover:bg-[#113d30]'
                : 'bg-[#0B0E11]/82 border-[#F59E0B]/90 text-[#FDE68A] hover:bg-[#1E252E]'
          }`}
        >
          {kneeboardLocked ? (
            <>
              <Lock className="w-3 h-3" />
              LOCK ({Math.ceil(snapshot.kneeboardLockedRemainingSec)}s)
            </>
          ) : mapOpen ? (
            <>
              <Map className="w-3 h-3" />
              [M] LOWER
            </>
          ) : (
            <>
              <Map className="w-3 h-3" />
              [M] VFR MAP
            </>
          )}
        </button>

        <div className="flex flex-col items-center gap-1">
          <div className="font-mono text-[9px] font-bold text-[#EDF2F7] bg-[#0B0E11]/75 px-1.5 py-0.5 rounded">
            STICK
          </div>
          <div
            ref={stickRef}
            id="control-stick"
            role="application"
            aria-label="Virtual Flight Stick (drag to pitch and bank)"
            onPointerDown={(e) => {
              e.stopPropagation();
              stickActiveRef.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              updateStick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!stickActiveRef.current) return;
              e.stopPropagation();
              updateStick(e.clientX, e.clientY);
            }}
            onPointerUp={resetStick}
            onPointerCancel={resetStick}
            className="relative w-19 h-19 lg:w-24 lg:h-24 rounded-full bg-[#0B0E11]/60 border border-[#475569]/75 backdrop-blur-sm touch-none cursor-grab active:cursor-grabbing"
          >
            {/* Crosshair guides */}
            <div className="absolute inset-x-3 top-1/2 h-px bg-[#64748B]/40 -translate-y-1/2 pointer-events-none" />
            <div className="absolute inset-y-3 left-1/2 w-px bg-[#64748B]/40 -translate-x-1/2 pointer-events-none" />
            {/* Realistic inverted pitch micro-labels */}
            <span className="absolute top-1 left-1/2 -translate-x-1/2 font-mono text-[7px] font-bold text-[#94A3B8]/85 pointer-events-none leading-none">
              DN
            </span>
            <span className="absolute bottom-1 left-1/2 -translate-x-1/2 font-mono text-[7px] font-bold text-[#94A3B8]/85 pointer-events-none leading-none">
              UP
            </span>
            {/* Stick knob */}
            <div
              className="absolute w-7 h-7 lg:w-9 lg:h-9 rounded-full bg-[#1E293B]/95 border-2 border-[#38BDF8] shadow-lg pointer-events-none -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${50 + knob.x * 34}%`,
                top: `${50 + knob.y * 34}%`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
