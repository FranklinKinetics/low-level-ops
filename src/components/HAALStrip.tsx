import { Eye, Minus, Plus } from 'lucide-react';
import { angleDiffDeg, formatSimTime } from '../engine/ScoringEngine';
import type { SimSnapshot } from '../engine/types';

interface HAALStripProps {
  snapshot: SimSnapshot;
  onAdjustHeading: (delta: number) => void;
  onAdjustAltitude: (delta: number) => void;
  onAdjustThrottle: (delta: number) => void;
  onAckHaalScan: () => void;
}

export function HAALStrip({
  snapshot,
  onAdjustHeading,
  onAdjustAltitude,
  onAdjustThrottle,
  onAckHaalScan,
}: HAALStripProps) {
  const trkDiff = angleDiffDeg(snapshot.groundTrackDeg, snapshot.plannedTrackDeg);
  const absTrkDiff = Math.abs(trkDiff);
  const hdgTone =
    absTrkDiff <= 6 ? 'text-[#10B981]' : absTrkDiff <= 12 ? 'text-[#F59E0B]' : 'text-[#EF4444]';

  const alt = snapshot.altitudeFt;
  const altTone =
    alt < 350
      ? 'text-[#EF4444]'
      : alt < 425 || alt > 600
        ? 'text-[#F59E0B]'
        : alt >= 450 && alt <= 550
          ? 'text-[#10B981]'
          : 'text-[#CBD5E1]';
  const altBarPct = Math.max(0, Math.min(100, ((alt - 300) / 400) * 100));

  const gs = snapshot.groundSpeedKts;
  const gsTone =
    gs >= 230 && gs <= 250 ? 'text-[#10B981]' : gs >= 215 && gs <= 265 ? 'text-[#F59E0B]' : 'text-[#EF4444]';
  const windMismatch = Math.abs(snapshot.iasKts - gs) >= 8;

  const leg = snapshot.route.legs[snapshot.legNumber - 1];
  const nmRem = Math.max(0, leg.distanceNm - snapshot.legDistanceNm);
  const scanAge = snapshot.haalScanAgeSec;
  const scanPct = Math.max(0, Math.min(100, (1 - scanAge / 12) * 100));
  const scanLapsed = scanAge > 12;

  return (
    <section
      aria-label="HAAL Primary Scan Strip"
      className="shrink-0 bg-[#10151B] border-b border-[#26313E] px-2.5 py-2 grid grid-cols-2 lg:grid-cols-4 gap-2"
    >
      {/* 1. Heading / Ground Track */}
      <div className="avionics-panel rounded px-3 py-2 flex flex-col justify-between">
        <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.1em] text-[#94A3B8]">
          <span>HDG / TRK</span>
          <span className="text-[#38BDF8]">PTK {String(leg.plannedTrackDeg).padStart(3, '0')}°</span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-1">
          <div>
            <div id="readout-hdg" className={`font-mono text-xl font-bold leading-none tabular-nums ${hdgTone}`}>
              {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}°
            </div>
            <div className="font-mono text-[10px] text-[#94A3B8] tabular-nums mt-0.5">
              TRK {String(Math.round(snapshot.groundTrackDeg) % 360).padStart(3, '0')}°{' '}
              {Math.abs(snapshot.crosswindDriftDeg) >= 2 && (
                <span className="text-[#F59E0B]">
                  (DRIFT {snapshot.crosswindDriftDeg > 0 ? '+' : ''}
                  {snapshot.crosswindDriftDeg}°)
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              id="btn-hdg-left"
              type="button"
              onClick={() => onAdjustHeading(-5)}
              title="Left 5° [A]"
              className="avionics-btn w-8 h-8 rounded font-mono text-[11px] font-bold text-[#EDF2F7] cursor-pointer"
            >
              A
            </button>
            <button
              id="btn-hdg-right"
              type="button"
              onClick={() => onAdjustHeading(5)}
              title="Right 5° [D]"
              className="avionics-btn w-8 h-8 rounded font-mono text-[11px] font-bold text-[#EDF2F7] cursor-pointer"
            >
              D
            </button>
          </div>
        </div>
      </div>

      {/* 2. Altitude: BARO MSL (Visual realistic mode) or AGL ALT (RadAlt aid) */}
      <div className="avionics-panel rounded px-3 py-2 flex flex-col justify-between">
        <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.1em] text-[#94A3B8]">
          <span>{snapshot.altitudeMode === 'visual' ? 'BARO ALT (MSL)' : 'AGL ALT'}</span>
          <span className={snapshot.altitudeMode === 'visual' ? 'text-[#38BDF8]' : 'text-[#10B981]'}>
            {snapshot.altitudeMode === 'visual' ? "VISUAL 500' AGL" : "TGT 500'"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-1">
          {snapshot.altitudeMode === 'visual' ? (
            <div className="flex-1 min-w-0">
              <div
                id="readout-alt"
                className="font-mono text-xl font-bold leading-none tabular-nums text-[#EDF2F7]"
              >
                {Math.round(snapshot.mslAltitudeFt).toLocaleString()}&apos;
                <span className="text-[10px] font-medium text-[#64748B] ml-1">MSL</span>
              </div>
              <div className="font-mono text-[10px] text-[#94A3B8] tabular-nums mt-1 truncate">
                VSI {snapshot.vsiFpm >= 0 ? '+' : ''}
                {Math.round(snapshot.vsiFpm / 50) * 50} FPM · NO RADALT
              </div>
            </div>
          ) : (
            <div className="flex-1 min-w-0">
              <div id="readout-alt" className={`font-mono text-xl font-bold leading-none tabular-nums ${altTone}`}>
                {Math.round(alt)}&apos;
              </div>
              {/* Altitude safe band bar (300'–700') */}
              <div className="relative h-2 bg-[#0B0E11] border border-[#26313E] rounded-sm mt-1.5 overflow-hidden">
                {/* Safe 450-550 band */}
                <div
                  className="absolute top-0 bottom-0 bg-[#10B981]/30"
                  style={{ left: '37.5%', width: '25%' }}
                />
                {/* Critical <350 band */}
                <div
                  className="absolute top-0 bottom-0 bg-[#EF4444]/35"
                  style={{ left: '0%', width: '12.5%' }}
                />
                <div
                  className={`absolute top-0 bottom-0 w-1.5 -ml-[3px] transition-all duration-100 ${
                    alt < 350 ? 'bg-[#EF4444]' : alt < 425 || alt > 600 ? 'bg-[#F59E0B]' : 'bg-[#EDF2F7]'
                  }`}
                  style={{ left: `${altBarPct}%` }}
                />
              </div>
            </div>
          )}
          <div className="flex items-center gap-1">
            <button
              id="btn-alt-down"
              type="button"
              onClick={() => onAdjustAltitude(-25)}
              title="Descend 25' [S]"
              className="avionics-btn w-8 h-8 rounded flex items-center justify-center text-[#EDF2F7] cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              id="btn-alt-up"
              type="button"
              onClick={() => onAdjustAltitude(25)}
              title="Climb 25' [W]"
              className="avionics-btn w-8 h-8 rounded flex items-center justify-center text-[#EDF2F7] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 3. IAS / GPS GS */}
      <div className="avionics-panel rounded px-3 py-2 flex flex-col justify-between">
        <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.1em] text-[#94A3B8]">
          <span>IAS / GPS GS</span>
          <span className="text-[#10B981]">TGT 240 KT</span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-1">
          <div>
            <div id="readout-gs" className={`font-mono text-xl font-bold leading-none tabular-nums ${gsTone}`}>
              {Math.round(gs)} <span className="text-[11px] font-medium text-[#94A3B8]">GS</span>
            </div>
            <div className="font-mono text-[10px] text-[#94A3B8] tabular-nums mt-0.5">
              IAS {Math.round(snapshot.iasKts)}{' '}
              {windMismatch && <span className="text-[#F59E0B] font-semibold">· WIND Δ</span>}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              id="btn-thr-down"
              type="button"
              onClick={() => onAdjustThrottle(-5)}
              title="Throttle -5 kt [Q]"
              className="avionics-btn w-8 h-8 rounded font-mono text-[11px] font-bold text-[#EDF2F7] cursor-pointer"
            >
              Q
            </button>
            <button
              id="btn-thr-up"
              type="button"
              onClick={() => onAdjustThrottle(5)}
              title="Throttle +5 kt [E]"
              className="avionics-btn w-8 h-8 rounded font-mono text-[11px] font-bold text-[#EDF2F7] cursor-pointer"
            >
              E
            </button>
          </div>
        </div>
      </div>

      {/* 4. Stopwatch & HAAL Scan Pulse */}
      <div className="avionics-panel rounded px-3 py-2 flex flex-col justify-between">
        <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.1em] text-[#94A3B8]">
          <span>STOPWATCH</span>
          <span className="tabular-nums text-[#38BDF8]">
            {nmRem.toFixed(1)} NM · ETA {formatSimTime(snapshot.revisedEtaSec ?? leg.durationSec)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-1">
          <div className="flex-1 min-w-0">
            <div id="readout-timer" className="font-mono text-xl font-bold leading-none tabular-nums text-[#EDF2F7]">
              {formatSimTime(snapshot.legSimTime)}
              <span className="text-[10px] font-normal text-[#64748B] ml-1.5">
                SPLIT {formatSimTime(leg.gsCheckpoint.splitSec)}
              </span>
            </div>
            {/* HAAL 12s decay pulse */}
            <div className="flex items-center gap-1.5 mt-1.5">
              <div className="flex-1 h-1.5 bg-[#0B0E11] border border-[#26313E] rounded-sm overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    scanLapsed ? 'bg-[#EF4444]' : scanAge > 8 ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
                  }`}
                  style={{ width: `${scanLapsed ? 100 : scanPct}%` }}
                />
              </div>
              <span
                className={`font-mono text-[9.5px] tabular-nums ${
                  scanLapsed ? 'text-[#EF4444] font-bold' : 'text-[#94A3B8]'
                }`}
              >
                {scanAge.toFixed(0)}s
              </span>
            </div>
          </div>
          <button
            id="btn-haal-scan"
            type="button"
            onClick={onAckHaalScan}
            title="Log HAAL scan check [4]"
            className={`avionics-btn px-2 h-8 rounded font-mono text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
              scanLapsed
                ? 'border-[#EF4444] text-[#FCA5A5] hazard-pulse'
                : 'text-[#10B981] border-[#10B981]/40'
            }`}
          >
            <Eye className="w-3 h-3" />
            4
          </button>
        </div>
      </div>
    </section>
  );
}
