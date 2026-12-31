import { useEffect, useRef, useState } from 'react';
import { Check, Eye, Radio, ZoomIn } from 'lucide-react';
import {
  Ct156CockpitScene,
  type CockpitDetail,
  type Ct156PickResult,
  type SharedCameraFrame,
} from '../cockpit3d/Ct156CockpitScene';
import type { SimSnapshot } from '../engine/types';

interface Cockpit3DProps {
  snapshot: SimSnapshot;
  cockpitDetail: CockpitDetail;
  zoomed: boolean;
  onToggleZoom: () => void;
  onThrottleChange: (pct: number) => void;
  renderCallbackRef: React.MutableRefObject<((frame: SharedCameraFrame) => void) | null>;
  pickCallbackRef: React.MutableRefObject<((clientX: number, clientY: number) => Ct156PickResult) | null>;
  onReturnOutside: () => void;
  onCompleteOps: (mode: 'full' | 'compressFuel') => void;
  onRespondRadio: (action: 'ignored' | 'position' | 'conflict') => void;
}

export function Cockpit3D({
  snapshot,
  cockpitDetail,
  zoomed,
  onToggleZoom,
  onThrottleChange,
  renderCallbackRef,
  pickCallbackRef,
  onReturnOutside,
  onCompleteOps,
  onRespondRadio,
}: Cockpit3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<Ct156CockpitScene | null>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let scene: Ct156CockpitScene | null = null;
    try {
      scene = new Ct156CockpitScene(canvas, cockpitDetail);
      sceneRef.current = scene;
      renderCallbackRef.current = (frame) => {
        scene?.render(frame);
      };
      pickCallbackRef.current = (x, y) =>
        scene?.pickAtClientPoint(x, y) ?? { hitPanel: false, screenKey: null };
    } catch (err) {
      console.error('Failed to initialize 3D CT-156 cockpit:', err);
      setWebglError(true);
    }

    return () => {
      renderCallbackRef.current = null;
      pickCallbackRef.current = null;
      sceneRef.current = null;
      scene?.dispose();
    };
  }, [renderCallbackRef, pickCallbackRef, cockpitDetail]);

  const headsDownCockpit =
    snapshot.focusZone === 'flight' ||
    snapshot.focusZone === 'systems' ||
    snapshot.focusZone === 'comms';

  const opsDone =
    snapshot.gates.opsCheck.status === 'done' || snapshot.gates.opsCheck.status === 'compressed';
  const showOpsDots =
    !opsDone &&
    (snapshot.gates.gsCheck.status === 'done' ||
      snapshot.gates.gsCheck.status === 'fallback' ||
      snapshot.legSimTime >= 100);
  const trqChecked = snapshot.systems.fuel.checked;
  const ittChecked = snapshot.systems.engineTemp.checked;
  const npChecked = snapshot.systems.hydraulics.checked && snapshot.systems.oilPressure.checked;

  return (
    <>
      <canvas
        ref={canvasRef}
        id="cockpit-3d-canvas"
        className={`absolute inset-0 w-full h-full pointer-events-none z-[12] gaze-transition ${
          headsDownCockpit ? 'gaze-sharp' : 'cockpit-blurred'
        } ${webglError ? 'hidden' : ''}`}
      />

      {/* Compact Heads-Down Bar (only shown while looking down at the 3D cockpit panel) */}
      {headsDownCockpit && (
        <div
          id="cockpit-headsdown-bar"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 z-[25] max-w-[96vw] flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#0B0E11]/90 border border-[#475569]/80 shadow-xl backdrop-blur-sm"
        >
          {/* Read-only TRQ / ITT / NP scan dots + tactical FUEL ONLY triage shortcut */}
          {showOpsDots && (
            <div className="flex items-center gap-1.5">
              {(
                [
                  ['TRQ', trqChecked],
                  ['ITT', ittChecked],
                  ['NP', npChecked],
                ] as const
              ).map(([label, done]) => (
                <span
                  key={label}
                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold border inline-flex items-center gap-1 ${
                    done
                      ? 'bg-[#064E3B]/90 border-[#10B981] text-[#A7F3D0]'
                      : 'bg-[#1E293B]/80 border-[#475569] text-[#94A3B8]'
                  }`}
                >
                  {done && <Check className="w-2.5 h-2.5" />}
                  {label}
                </span>
              ))}
              <button
                id="btn-hd-ops-compress"
                type="button"
                onClick={() => onCompleteOps('compressFuel')}
                className="px-2 py-1 rounded bg-[#D97706] hover:bg-[#F59E0B] text-[#0B0E11] font-mono text-[10px] font-bold cursor-pointer"
              >
                FUEL ONLY
              </button>
            </div>
          )}

          {/* Active Radio Inline Responses */}
          {snapshot.activeRadio && (
            <div className="flex items-center gap-1 border-l border-[#334155] pl-1.5">
              <Radio className="w-3 h-3 text-[#F59E0B]" />
              <button
                type="button"
                onClick={() => onRespondRadio('ignored')}
                className="px-1.5 py-1 rounded bg-[#334155] hover:bg-[#475569] text-[#E2E8F0] font-mono text-[9.5px] font-bold cursor-pointer"
              >
                IGN
              </button>
              <button
                type="button"
                onClick={() => onRespondRadio('position')}
                className="px-1.5 py-1 rounded bg-[#0369A1] hover:bg-[#0284C7] text-white font-mono text-[9.5px] font-bold cursor-pointer"
              >
                POS
              </button>
              <button
                type="button"
                onClick={() => onRespondRadio('conflict')}
                className="px-1.5 py-1 rounded bg-[#B45309] hover:bg-[#D97706] text-white font-mono text-[9.5px] font-bold cursor-pointer"
              >
                CNF
              </button>
            </div>
          )}

          {/* Close-up Gauge Zoom Toggle (touch equivalent of holding Shift) */}
          <button
            id="btn-hd-zoom"
            type="button"
            onClick={onToggleZoom}
            className={`px-2 py-1 rounded border font-mono text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              zoomed
                ? 'bg-[#0284C7] border-[#7DD3FC] text-white'
                : 'bg-[#1E293B]/90 hover:bg-[#334155] border-[#475569] text-[#E2E8F0]'
            }`}
          >
            <ZoomIn className="w-3 h-3" />
            {zoomed ? '1.3×' : 'ZOOM'}
          </button>

          {/* Snap Gaze Back Outside */}
          <button
            id="btn-hd-eyes-out"
            type="button"
            onClick={onReturnOutside}
            className="px-2 py-1 rounded bg-[#0F172A] hover:bg-[#1E293B] border border-[#38BDF8]/80 text-[#BAE6FD] font-mono text-[10px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Eye className="w-3 h-3" />
            OUT [R]
          </button>

          {/* Compact 1%-precision horizontal throttle bar on mobile look-down (keeps KLN 900 GPS unobstructed) */}
          <div className="w-full flex md:hidden items-center gap-1.5 pt-1 border-t border-[#334155]/70">
            <span className="font-mono text-[9.5px] font-bold text-[#CBD5E1] w-12 tabular-nums">
              THR {Math.round(snapshot.throttlePct)}%
            </span>
            <button
              id="btn-hd-thr-down"
              type="button"
              aria-label="Decrease throttle by 1 percent"
              onClick={() => onThrottleChange(Math.max(0, Math.round(snapshot.throttlePct) - 1))}
              className="w-6 h-5 rounded bg-[#1E293B] border border-[#475569] text-[#E2E8F0] font-mono text-xs font-bold leading-none flex items-center justify-center cursor-pointer"
            >
              −
            </button>
            <input
              id="control-throttle-hd"
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(snapshot.throttlePct)}
              onChange={(e) => onThrottleChange(Number(e.target.value))}
              aria-label="Throttle percentage"
              className="flex-1 h-2 accent-[#10B981] cursor-pointer"
            />
            <button
              id="btn-hd-thr-up"
              type="button"
              aria-label="Increase throttle by 1 percent"
              onClick={() => onThrottleChange(Math.min(100, Math.round(snapshot.throttlePct) + 1))}
              className="w-6 h-5 rounded bg-[#1E293B] border border-[#475569] text-[#E2E8F0] font-mono text-xs font-bold leading-none flex items-center justify-center cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default Cockpit3D;
