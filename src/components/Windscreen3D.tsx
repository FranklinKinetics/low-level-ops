import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, EyeOff, Mic, Radio } from 'lucide-react';
import {
  buildCameraBasis,
  PrairieRenderer3D,
  projectWorldPoint,
  type CameraBasis,
} from '../engine/PrairieRenderer3D';
import { angleDiffDeg } from '../engine/ScoringEngine';
import type { SimEngine } from '../engine/SimEngine';
import type { SimSnapshot, WindscreenHazard } from '../engine/types';

interface Windscreen3DProps {
  engine: SimEngine;
  snapshot: SimSnapshot;
  onAcknowledgeHazard: (hazardId: string) => void;
  onReturnOutside: () => void;
}

interface HazardHitbox {
  id: string;
  x: number;
  y: number;
  r: number;
}

const DEG2RAD = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function ndcToScreen(ndcX: number, ndcY: number, w: number, h: number): { x: number; y: number } {
  return {
    x: (ndcX * 0.5 + 0.5) * w,
    y: (0.5 - ndcY * 0.5) * h,
  };
}

/** Convert horizontal bearing/distance from aircraft into local world meters (+X=East, -Z=North). */
function bearingDistToLocalXZ(bearingDeg: number, distM: number): { x: number; z: number } {
  const rad = bearingDeg * DEG2RAD;
  return {
    x: Math.sin(rad) * distM,
    z: -Math.cos(rad) * distM,
  };
}

export function Windscreen3D({
  engine,
  snapshot,
  onAcknowledgeHazard,
  onReturnOutside,
}: Windscreen3DProps) {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PrairieRenderer3D | null>(null);
  const hitboxesRef = useRef<HazardHitbox[]>([]);
  const smoothPitchRef = useRef(0);
  const smoothBankRef = useRef(0);
  const smoothAltRef = useRef(500);
  const smoothLatRef = useRef(0);
  const smoothLngRef = useRef(0);
  const smoothHdgRef = useRef(0);
  const cameraInitRef = useRef(false);
  const lastRafMsRef = useRef(0);
  const tilesLiveRef = useRef(false);
  const [tilesLive, setTilesLive] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  // Initialize zero-dependency 6-DOF WebGL prairie renderer
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;

    let renderer: PrairieRenderer3D | null = null;
    try {
      renderer = new PrairieRenderer3D(glCanvas);
      rendererRef.current = renderer;
    } catch {
      setWebglFailed(true);
    }

    return () => {
      rendererRef.current = null;
      if (renderer) {
        renderer.dispose();
      }
    };
  }, []);

  // Unified 60fps 6-DOF WebGL render + 3D-projected FX overlay (TAD line, Lookout Hazards, active denial)
  useEffect(() => {
    let rafId = 0;

    const renderFrame = (now: number) => {
      const snap = engine.getSnapshot();
      const dt =
        lastRafMsRef.current > 0
          ? clamp((now - lastRafMsRef.current) / 1000, 0.001, 0.05)
          : 1 / 60;
      lastRafMsRef.current = now;

      // Smooth 60fps interpolation of attitude, altitude, position, and heading
      if (
        !cameraInitRef.current ||
        Math.abs(snap.lat - smoothLatRef.current) > 0.05 ||
        Math.abs(snap.lng - smoothLngRef.current) > 0.05
      ) {
        cameraInitRef.current = true;
        smoothLatRef.current = snap.lat;
        smoothLngRef.current = snap.lng;
        smoothHdgRef.current = snap.headingDeg;
        smoothAltRef.current = snap.altitudeFt;
        smoothPitchRef.current = snap.pitchDeg;
        smoothBankRef.current = snap.bankDeg;
      } else {
        const attAlpha = 1 - Math.exp(-14 * dt);
        const altAlpha = 1 - Math.exp(-12 * dt);
        const posAlpha = 1 - Math.exp(-14 * dt);
        smoothPitchRef.current += (snap.pitchDeg - smoothPitchRef.current) * attAlpha;
        smoothBankRef.current += (snap.bankDeg - smoothBankRef.current) * attAlpha;
        smoothAltRef.current += (snap.altitudeFt - smoothAltRef.current) * altAlpha;
        smoothLatRef.current += (snap.lat - smoothLatRef.current) * posAlpha;
        smoothLngRef.current += (snap.lng - smoothLngRef.current) * posAlpha;
        smoothHdgRef.current += angleDiffDeg(snap.headingDeg, smoothHdgRef.current) * posAlpha;
      }

      const canvas = fxCanvasRef.current;
      if (canvas) {
        const w = Math.max(300, Math.floor(canvas.clientWidth || 300));
        const h = Math.max(200, Math.floor(canvas.clientHeight || 200));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }

        const lookDownDeg = h < 440 ? 10.5 : 8.5;
        const basis: CameraBasis = buildCameraBasis({
          headingDeg: smoothHdgRef.current,
          pitchDeg: smoothPitchRef.current,
          bankDeg: smoothBankRef.current,
          altitudeFt: smoothAltRef.current,
          lookDownDeg,
          fovYDeg: 74,
          aspect: w / h,
        });

        // 1. Render unified WebGL sky + infinite prairie + Esri z=12/z=14 satellite tiles
        const renderer = rendererRef.current;
        if (renderer && !webglFailed) {
          const { loadedTileCount } = renderer.render(
            basis,
            smoothLatRef.current,
            smoothLngRef.current,
            now,
          );
          if (loadedTileCount > 0 && !tilesLiveRef.current) {
            tilesLiveRef.current = true;
            setTilesLive(true);
          }
        }

        // 2. Render 2D FX Overlay locked to the EXACT same 3D CameraBasis
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          // Automatic 2D procedural prairie fallback if WebGL is unavailable
          if (webglFailed || !renderer) {
            const hPt = bearingDistToLocalXZ(smoothHdgRef.current, 100000);
            const projH = projectWorldPoint(basis, hPt.x, 0, hPt.z);
            const horizonY = projH ? ndcToScreen(projH.ndcX, projH.ndcY, w, h).y : h * 0.36;

            const sky = ctx.createLinearGradient(0, 0, 0, Math.max(10, horizonY));
            sky.addColorStop(0, '#2b6cb5');
            sky.addColorStop(0.62, '#6da6d8');
            sky.addColorStop(1, '#cfe0e8');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, w, Math.max(0, horizonY));

            const gGrad = ctx.createLinearGradient(0, Math.max(0, horizonY), 0, h);
            gGrad.addColorStop(0, '#9aa882');
            gGrad.addColorStop(0.35, '#637350');
            gGrad.addColorStop(1, '#3f4d34');
            ctx.fillStyle = gGrad;
            ctx.fillRect(0, Math.max(0, horizonY), w, h - Math.max(0, horizonY));
          }

          const leg = snap.route.legs[snap.legNumber - 1];

          // Subtle 3D-projected cyan TAD departure line during first 2.8 NM
          if (snap.legDistanceNm < 2.8 && snap.focusZone === 'outside') {
            const nearXZ = bearingDistToLocalXZ(snap.plannedTrackDeg, 450);
            const farXZ = bearingDistToLocalXZ(snap.plannedTrackDeg, 5200);
            const pNear = projectWorldPoint(basis, nearXZ.x, 0, nearXZ.z);
            const pFar = projectWorldPoint(basis, farXZ.x, 0, farXZ.z);
            if (pNear && pFar) {
              const sNear = ndcToScreen(pNear.ndcX, pNear.ndcY, w, h);
              const sFar = ndcToScreen(pFar.ndcX, pFar.ndcY, w, h);
              ctx.save();
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
              ctx.lineWidth = 2.2;
              ctx.setLineDash([8, 8]);
              ctx.beginPath();
              ctx.moveTo(sNear.x, sNear.y);
              ctx.lineTo(sFar.x, sFar.y);
              ctx.stroke();
              ctx.setLineDash([]);

              ctx.fillStyle = 'rgba(11, 14, 17, 0.78)';
              ctx.fillRect(sFar.x - 102, sFar.y - 18, 204, 16);
              ctx.fillStyle = '#38BDF8';
              ctx.font = '600 9.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(`TAD: ${leg.tadFeature.name.toUpperCase()}`, sFar.x, sFar.y - 7);
              ctx.restore();
            }
          }

          // Clickable 3D-projected Lookout Hazards (Towers, Crossing Traffic, Bird Flocks)
          const nextHitboxes: HazardHitbox[] = [];
          const blinkOn = Math.floor(performance.now() / 220) % 2 === 0;
          const rightRad = (smoothHdgRef.current + 90) * DEG2RAD;
          const fwdRad = smoothHdgRef.current * DEG2RAD;

          for (const hz of snap.activeHazards as WindscreenHazard[]) {
            if (hz.missed) continue;
            const totalDur = Math.max(1, hz.passAt - hz.spawnedAt);
            const progress = clamp((snap.legSimTime - hz.spawnedAt) / totalDur, 0, 1);
            const distM = (3.4 * (1 - progress) + 0.38) * 1852;
            const latOffsetM = hz.xOffset * distM * 0.42;

            const wx = Math.sin(fwdRad) * distM + Math.sin(rightRad) * latOffsetM;
            const wz = -Math.cos(fwdRad) * distM - Math.cos(rightRad) * latOffsetM;
            const pBase = projectWorldPoint(basis, wx, 0, wz);
            if (!pBase) continue;

            const sBase = ndcToScreen(pBase.ndcX, pBase.ndcY, w, h);
            const size = 14 + progress * 24;
            const topAltM = hz.kind === 'tower' ? 110 : 145;
            const pTop = projectWorldPoint(basis, wx, topAltM, wz);
            const sTop = pTop ? ndcToScreen(pTop.ndcX, pTop.ndcY, w, h) : { x: sBase.x, y: sBase.y - size * 1.6 };

            if (hz.kind === 'tower') {
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#EF4444';
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.moveTo(sBase.x, sBase.y);
              ctx.lineTo(sTop.x, sTop.y);
              ctx.stroke();
              const midX = (sBase.x + sTop.x) / 2;
              const midY = (sBase.y + sTop.y) / 2;
              ctx.beginPath();
              ctx.moveTo(midX - size * 0.35, midY);
              ctx.lineTo(midX + size * 0.35, midY);
              ctx.stroke();
              if (hz.acknowledged || blinkOn) {
                ctx.fillStyle = hz.acknowledged ? '#10B981' : '#EF4444';
                ctx.beginPath();
                ctx.arc(sTop.x, sTop.y, hz.acknowledged ? 4 : 6.5, 0, Math.PI * 2);
                ctx.fill();
              }
            } else if (hz.kind === 'traffic') {
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#F59E0B';
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.moveTo(sTop.x - size * 0.78, sTop.y);
              ctx.lineTo(sTop.x + size * 0.78, sTop.y);
              ctx.moveTo(sTop.x, sTop.y - size * 0.35);
              ctx.lineTo(sTop.x, sTop.y + size * 0.3);
              ctx.stroke();
            } else {
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#F59E0B';
              ctx.lineWidth = 2.2;
              for (const ox of [-14, 0, 12, -7, 7]) {
                const oy = Math.abs(ox) * 0.35;
                ctx.beginPath();
                ctx.moveTo(sTop.x + ox - 5, sTop.y + oy - 2);
                ctx.lineTo(sTop.x + ox, sTop.y + oy + 2);
                ctx.lineTo(sTop.x + ox + 5, sTop.y + oy - 2);
                ctx.stroke();
              }
            }

            if (!hz.acknowledged) {
              const cx = hz.kind === 'tower' ? (sBase.x + sTop.x) / 2 : sTop.x;
              const cy = hz.kind === 'tower' ? (sBase.y + sTop.y) / 2 : sTop.y;
              ctx.strokeStyle = hz.kind === 'tower' ? '#EF4444' : '#F59E0B';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(cx, cy, size * 0.95, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle = 'rgba(11,14,17,0.88)';
              ctx.fillRect(cx - 70, cy + size * 0.95 + 3, 140, 16);
              ctx.fillStyle = hz.kind === 'tower' ? '#FCA5A5' : '#FCD34D';
              ctx.font = '700 9.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(`SPOT: ${hz.label}`, cx, cy + size * 0.95 + 14);

              nextHitboxes.push({
                id: hz.id,
                x: cx,
                y: cy,
                r: Math.max(40, size * 1.4),
              });
            }
          }
          hitboxesRef.current = nextHitboxes;

          // Visual Denial Overlays (Sun Glare / Weather Haze — ONLY when chaos denial event is active!)
          if (snap.visualDenial?.active && !snap.visualDenial.resolvedByFallback) {
            const hPt = bearingDistToLocalXZ(smoothHdgRef.current, 100000);
            const projH = projectWorldPoint(basis, hPt.x, 0, hPt.z);
            const hy = projH ? clamp(ndcToScreen(projH.ndcX, projH.ndcY, w, h).y, 0, h) : h * 0.36;

            if (snap.visualDenial.kind === 'glare') {
              const glare = ctx.createRadialGradient(w * 0.56, hy + 12, 18, w * 0.56, hy + 24, w * 0.45);
              glare.addColorStop(0, 'rgba(255, 247, 205, 0.93)');
              glare.addColorStop(0.35, 'rgba(254, 215, 130, 0.65)');
              glare.addColorStop(0.75, 'rgba(251, 191, 36, 0.18)');
              glare.addColorStop(1, 'rgba(251, 191, 36, 0)');
              ctx.fillStyle = glare;
              ctx.fillRect(0, 0, w, h);
            } else {
              const haze = ctx.createLinearGradient(0, hy - 40, 0, h);
              haze.addColorStop(0, 'rgba(180, 192, 204, 0.58)');
              haze.addColorStop(0.5, 'rgba(170, 182, 194, 0.78)');
              haze.addColorStop(1, 'rgba(118, 130, 144, 0.48)');
              ctx.fillStyle = haze;
              ctx.fillRect(0, hy - 40, w, h - (hy - 40));
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [engine, webglFailed]);

  const headsDown = snapshot.focusZone !== 'outside';
  const isVisualAlt = snapshot.altitudeMode === 'visual';
  const criticalAlt = isVisualAlt ? snapshot.altitudeFt < 325 : snapshot.altitudeFt < 350;
  const activeDenial =
    snapshot.visualDenial?.active && !snapshot.visualDenial.resolvedByFallback
      ? snapshot.visualDenial
      : null;

  const handleClickWindscreen = (e: React.MouseEvent<HTMLDivElement>) => {
    if (headsDown) {
      onReturnOutside();
      return;
    }
    const canvas = fxCanvasRef.current;
    const rect = canvas ? canvas.getBoundingClientRect() : e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    for (const hb of hitboxesRef.current) {
      if (Math.hypot(x - hb.x, y - hb.y) <= hb.r) {
        onAcknowledgeHazard(hb.id);
        return;
      }
    }
    const firstActive = snapshot.activeHazards.find((h) => !h.acknowledged && !h.missed);
    if (firstActive) {
      onAcknowledgeHazard(firstActive.id);
    }
  };

  return (
    <section
      id="windscreen-3d"
      aria-label="CT-156 Harvard II Forward Windscreen"
      onClick={handleClickWindscreen}
      className="absolute inset-0 w-full h-full overflow-hidden bg-[#cfe0e8] select-none cursor-crosshair"
    >
      {/* Layer 1: Dedicated 6-DOF WebGL Sky + Esri Satellite Prairie Renderer (zero horizon glitches!) */}
      <canvas
        ref={glCanvasRef}
        id="windscreen-gl"
        className="absolute inset-0 w-full h-full"
      />

      {/* Layer 2: 3D-Projected 2D FX Overlay (TAD line, Lookout Hazards, active denial, 2D fallback) */}
      <canvas
        ref={fxCanvasRef}
        id="windscreen-canvas"
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Low Altitude / Instructor Warning (always visible in peripheral view) */}
      {criticalAlt && (
        <div
          id="gpws-warning"
          className="absolute top-12 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded bg-[#EF4444]/92 border border-[#FCA5A5] font-mono text-[11px] font-bold tracking-[0.08em] text-white critical-strobe pointer-events-none flex items-center gap-1.5 z-20 whitespace-nowrap"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {isVisualAlt
            ? 'TOO LOW — COW LEGS / GROUND RUSH! PULL [S]'
            : `LOW ALT (${Math.round(snapshot.altitudeFt)}') — PULL [S]`}
        </div>
      )}

      {/* Visual Denial Status Pill */}
      {activeDenial && (
        <div
          id="visual-denial-badge"
          className="absolute top-12 right-3 px-2.5 py-1 rounded bg-[#0B0E11]/88 border border-[#F59E0B] font-mono text-[10px] font-semibold text-[#FCD34D] flex items-center gap-1.5 pointer-events-none z-20"
        >
          <EyeOff className="w-3.5 h-3.5" />
          {activeDenial.kind === 'glare' ? 'SUN GLARE' : 'WEATHER HAZE'} — USE FALLBACK
        </div>
      )}

      {/* Active Hazard Accessible Button */}
      {snapshot.activeHazards
        .filter((h) => !h.acknowledged && !h.missed)
        .slice(0, 1)
        .map((hz) => (
          <button
            key={hz.id}
            id="btn-ack-hazard"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAcknowledgeHazard(hz.id);
            }}
            className="absolute top-20 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-[#EF4444] text-white font-mono text-[11px] font-bold tracking-[0.05em] border border-[#FCA5A5] hazard-pulse cursor-pointer flex items-center gap-1.5 shadow-lg z-20"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            SPOT: {hz.label}
          </button>
        ))}

      {/* 126.7 MHz Radio Transcript Banner (always readable when muted) */}
      {snapshot.radioBanner && (
        <div
          id="radio-transcript-banner"
          className={`absolute top-3 left-2.5 max-w-[310px] sm:max-w-[380px] rounded px-2.5 py-1.5 border backdrop-blur-sm pointer-events-none z-20 ${
            snapshot.radioBanner.isFactor
              ? 'bg-[#2A1D09]/92 border-[#F59E0B] text-[#FDE68A]'
              : 'bg-[#121820]/90 border-[#3B4B5F] text-[#E2E8F0]'
          } z-[22]`}
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] font-bold tracking-[0.07em]">
            <span className="inline-flex items-center gap-1">
              <Radio className="w-3 h-3" />
              126.7 · {snapshot.radioBanner.callsign}
            </span>
            <span
              className={`px-1 rounded text-[9px] ${
                snapshot.radioBanner.isFactor
                  ? 'bg-[#F59E0B] text-[#0B0E11]'
                  : 'bg-[#334155] text-[#CBD5E1]'
              }`}
            >
              {snapshot.radioBanner.altitudeText}
            </span>
          </div>
          <p className="text-[11px] leading-snug mt-0.5">{snapshot.radioBanner.message}</p>
        </div>
      )}

      {/* Transient Alert Banner */}
      {snapshot.alertBanner && !criticalAlt && (
        <div
          id="sim-alert-banner"
          className={`absolute ${
            snapshot.radioBanner ? 'top-16' : 'top-3'
          } left-1/2 -translate-x-1/2 max-w-[92%] sm:max-w-[56%] truncate px-3 py-1 rounded font-mono text-[10px] sm:text-[10.5px] font-semibold border pointer-events-none z-[22] ${
            snapshot.alertBanner.severity === 'critical'
              ? 'bg-[#3B1215]/92 border-[#EF4444] text-[#FCA5A5]'
              : snapshot.alertBanner.severity === 'caution'
                ? 'bg-[#33240B]/92 border-[#F59E0B] text-[#FDE68A]'
                : snapshot.alertBanner.severity === 'good'
                  ? 'bg-[#0C2B22]/92 border-[#10B981] text-[#A7F3D0]'
                  : 'bg-[#0E1821]/90 border-[#38BDF8]/70 text-[#BAE6FD]'
          }`}
        >
          {snapshot.alertBanner.text}
        </div>
      )}

      {/* Voice PTT Live Transcript Pill */}
      {snapshot.inputMode === 'voice' && (snapshot.voiceListening || snapshot.lastVoiceTranscript) && (
        <div
          id="voice-transcript-pill"
          className={`absolute top-3 right-2.5 px-2.5 py-1 rounded font-mono text-[10px] border flex items-center gap-1.5 pointer-events-none z-20 ${
            snapshot.voiceListening
              ? 'bg-[#0C2B22]/92 border-[#10B981] text-[#6EE7B7]'
              : 'bg-[#121820]/88 border-[#334155] text-[#94A3B8]'
          }`}
        >
          <Mic className={`w-3 h-3 ${snapshot.voiceListening ? 'hazard-pulse' : ''}`} />
          <span className="max-w-[160px] truncate">
            {snapshot.voiceListening ? snapshot.lastVoiceTranscript || 'LISTENING...' : snapshot.lastVoiceTranscript}
          </span>
        </div>
      )}

      {/* Attribution */}
      <div className="absolute bottom-1 right-2 text-[9px] font-mono text-white/65 pointer-events-none z-10">
        {webglFailed ? 'Procedural Prairie Fallback' : tilesLive ? 'Imagery © Esri, Maxar' : 'Loading Esri Imagery...'}
      </div>
    </section>
  );
}
