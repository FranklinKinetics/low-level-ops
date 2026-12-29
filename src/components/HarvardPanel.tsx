import { Check, Eye, Lock, Map, Radio, Zap } from 'lucide-react';
import { angleDiffDeg, formatSimTime } from '../engine/ScoringEngine';
import type { FocusZone, GaugeKey, RadioAction, SimSnapshot } from '../engine/types';

interface HarvardPanelProps {
  snapshot: SimSnapshot;
  onFocusZone: (zone: FocusZone) => void;
  onTriggerHack: () => void;
  onTriggerHaa: () => void;
  onCompleteGs: (mode: 'visual' | 'reviseEta' | 'fallbackTiming') => void;
  onCheckGauge: (key: GaugeKey) => void;
  onCompleteOps: (mode: 'full' | 'compressFuel') => void;
  onRespondRadio: (action: Exclude<RadioAction, 'none'>) => void;
}

function AnalogDial({
  label,
  value,
  min,
  max,
  displayText,
  subText,
  color = '#10b981',
  caution = false,
  checked = false,
  onClick,
  id,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  displayText: string;
  subText?: string;
  color?: string;
  caution?: boolean;
  checked?: boolean;
  onClick?: () => void;
  id?: string;
}) {
  const frac = Math.max(0, Math.min(1, (value - min) / Math.max(1, max - min)));
  const angleDeg = -135 + frac * 270;
  const stroke = caution ? '#f59e0b' : color;

  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      id={id}
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`harvard-bezel rounded-md p-1 flex flex-col items-center justify-center relative select-none ${
        onClick ? 'cursor-pointer hover:border-[#38BDF8]' : ''
      } ${checked ? 'ring-1 ring-[#10B981]/80' : caution ? 'ring-1 ring-[#F59E0B]' : ''}`}
    >
      <svg viewBox="0 0 64 64" className="w-full h-full max-w-[66px] max-h-[66px]">
        <circle cx="32" cy="32" r="28" fill="#0b0f13" stroke="#334155" strokeWidth="1.5" />
        {/* Arc track */}
        <path
          d="M 13.6 50.4 A 26 26 0 1 1 50.4 50.4"
          fill="none"
          stroke="#1e293b"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M 13.6 50.4 A 26 26 0 1 1 50.4 50.4"
          fill="none"
          stroke={stroke}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray={`${(frac * 122).toFixed(1)} 140`}
        />
        <text x="32" y="19" fill="#94a3b8" fontSize="6.5" fontFamily="JetBrains Mono, monospace" textAnchor="middle" fontWeight="700">
          {label}
        </text>
        {/* Needle */}
        <g transform={`rotate(${angleDeg.toFixed(1)} 32 32)`}>
          <line x1="32" y1="32" x2="32" y2="10" stroke="#edf2f7" strokeWidth="2.2" strokeLinecap="round" />
        </g>
        <circle cx="32" cy="32" r="3" fill="#cbd5e1" />
        <text
          x="32"
          y="46"
          fill={caution ? '#fcd34d' : '#edf2f7'}
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="700"
          textAnchor="middle"
        >
          {displayText}
        </text>
        {subText && (
          <text x="32" y="55" fill="#64748b" fontSize="5.5" fontFamily="JetBrains Mono, monospace" textAnchor="middle">
            {subText}
          </text>
        )}
      </svg>
      {checked && (
        <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#10B981] text-[#05140d] flex items-center justify-center">
          <Check className="w-2.5 h-2.5 stroke-[3]" />
        </span>
      )}
    </Wrapper>
  );
}

function EadiGauge({ pitchDeg, bankDeg }: { pitchDeg: number; bankDeg: number }) {
  const pitchPx = Math.max(-18, Math.min(18, pitchDeg * 1.8));
  return (
    <div className="harvard-bezel rounded-md p-1 flex items-center justify-center">
      <svg viewBox="0 0 80 80" className="w-full h-full max-w-[82px] max-h-[82px]">
        <defs>
          <clipPath id="eadi-clip">
            <rect x="4" y="4" width="72" height="72" rx="6" />
          </clipPath>
        </defs>
        <rect x="4" y="4" width="72" height="72" rx="6" fill="#0d1117" stroke="#334155" strokeWidth="1.5" />
        <g clipPath="url(#eadi-clip)">
          <g transform={`translate(40, 40) rotate(${(-bankDeg).toFixed(1)}) translate(0, ${pitchPx.toFixed(1)})`}>
            {/* Sky */}
            <rect x="-70" y="-70" width="140" height="70" fill="#1e629c" />
            {/* Ground */}
            <rect x="-70" y="0" width="140" height="70" fill="#6b4a2b" />
            <line x1="-70" y1="0" x2="70" y2="0" stroke="#f8fafc" strokeWidth="1.4" />
            {/* Pitch bars */}
            {[-20, -10, 10, 20].map((deg) => (
              <g key={deg} transform={`translate(0, ${-deg * 1.8})`}>
                <line x1="-12" y1="0" x2="12" y2="0" stroke="#f8fafc" strokeWidth="1" opacity="0.85" />
                <text x="15" y="2.5" fill="#f8fafc" fontSize="5.5" fontFamily="JetBrains Mono, monospace">
                  {Math.abs(deg)}
                </text>
              </g>
            ))}
          </g>
          {/* Yellow fixed aircraft boresight */}
          <path d="M 18,40 L 32,40 L 32,44 M 62,40 L 48,40 L 48,44" fill="none" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="40" cy="40" r="2" fill="#fbbf24" />
        </g>
        <text x="40" y="13" fill="#e2e8f0" fontSize="6" fontFamily="JetBrains Mono, monospace" textAnchor="middle" fontWeight="700">
          EADI
        </text>
      </svg>
    </div>
  );
}

function EhsiGauge({
  headingDeg,
  plannedTrackDeg,
  groundTrackDeg,
}: {
  headingDeg: number;
  plannedTrackDeg: number;
  groundTrackDeg: number;
}) {
  const trkErr = angleDiffDeg(plannedTrackDeg, headingDeg);
  const gndErr = angleDiffDeg(groundTrackDeg, headingDeg);
  const roseLabels = [
    { d: 0, l: 'N' },
    { d: 90, l: 'E' },
    { d: 180, l: 'S' },
    { d: 270, l: 'W' },
  ];
  return (
    <div className="harvard-bezel rounded-md p-1 flex items-center justify-center">
      <svg viewBox="0 0 80 80" className="w-full h-full max-w-[82px] max-h-[82px]">
        <rect x="4" y="4" width="72" height="72" rx="6" fill="#070b0f" stroke="#334155" strokeWidth="1.5" />
        {/* Heading box */}
        <rect x="27" y="6" width="26" height="11" rx="1.5" fill="#111827" stroke="#94a3b8" strokeWidth="0.8" />
        <text x="40" y="14" fill="#edf2f7" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="700" textAnchor="middle">
          {String(Math.round(headingDeg) % 360).padStart(3, '0')}°
        </text>
        <text x="9" y="14" fill="#38bdf8" fontSize="5.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          CRS {String(plannedTrackDeg).padStart(3, '0')}
        </text>

        {/* Rotating Compass Rose */}
        <g transform={`translate(40, 46) rotate(${(-headingDeg).toFixed(1)})`}>
          <circle cx="0" cy="0" r="24" fill="none" stroke="#475569" strokeWidth="1" />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((d) => (
            <line
              key={d}
              x1="0"
              y1="-24"
              x2="0"
              y2={d % 90 === 0 ? '-19' : '-21'}
              stroke="#cbd5e1"
              strokeWidth="1"
              transform={`rotate(${d})`}
            />
          ))}
          {roseLabels.map((rl) => (
            <text
              key={rl.d}
              x="0"
              y="-13"
              fill={rl.l === 'N' ? '#38bdf8' : '#e2e8f0'}
              fontSize="6.5"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
              textAnchor="middle"
              transform={`rotate(${rl.d})`}
            >
              {rl.l}
            </text>
          ))}
        </g>

        {/* Cyan planned track bug */}
        <g transform={`translate(40, 46) rotate(${trkErr.toFixed(1)})`}>
          <line x1="0" y1="-25" x2="0" y2="-16" stroke="#38bdf8" strokeWidth="2.4" />
          <polygon points="0,-26 -3,-21 3,-21" fill="#38bdf8" />
        </g>
        {/* Amber actual ground track caret */}
        {Math.abs(gndErr) > 1 && (
          <g transform={`translate(40, 46) rotate(${gndErr.toFixed(1)})`}>
            <circle cx="0" cy="-21" r="2.2" fill="#f59e0b" />
          </g>
        )}
        {/* Yellow aircraft symbol */}
        <path d="M 40,40 L 40,52 M 34,45 L 46,45 M 37.5,51 L 42.5,51" stroke="#fbbf24" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function HarvardPanel({
  snapshot,
  onFocusZone,
  onTriggerHack,
  onTriggerHaa,
  onCompleteGs,
  onCheckGauge,
  onCompleteOps,
  onRespondRadio,
}: HarvardPanelProps) {
  const leg = snapshot.route.legs[snapshot.legNumber - 1];
  const fz = snapshot.focusZone;
  const isVisualAlt = snapshot.altitudeMode === 'visual';
  const gsDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'gsCheck';
  const checkedCount = (['fuel', 'hydraulics', 'engineTemp', 'oilPressure'] as GaugeKey[]).filter(
    (k) => snapshot.systems[k].checked,
  ).length;
  const opsDone =
    snapshot.gates.opsCheck.status === 'done' ||
    snapshot.gates.opsCheck.status === 'compressed';
  const gsDone =
    snapshot.gates.gsCheck.status === 'done' ||
    snapshot.gates.gsCheck.status === 'fallback';
  const kneeboardLocked = snapshot.kneeboardLockedRemainingSec > 0;

  const estRemSec =
    snapshot.groundSpeedKts > 0
      ? (Math.max(0, leg.distanceNm - snapshot.legDistanceNm) / snapshot.groundSpeedKts) * 3600
      : 180;

  const clusterBlurClass = (zone: FocusZone) =>
    fz === zone ? 'gaze-sharp ring-2 ring-[#38BDF8]/85 z-10' : 'gaze-fuzzy hover:brightness-95 cursor-pointer';

  const handleClusterClick = (zone: FocusZone) => {
    if (fz !== zone) {
      onFocusZone(zone);
    }
  };

  // ── Cluster A: Clock / Radio / GPS (Left) ─────────────────────────────
  const renderCommsCluster = (compact = false) => (
    <div
      id={compact ? 'mobile-cluster-comms' : 'cluster-comms'}
      onClick={() => handleClusterClick('comms')}
      className={`relative rounded-md p-1.5 flex flex-col gap-1.5 gaze-transition bg-[#2f4150]/80 border border-[#1d2730] min-w-0 ${
        compact ? 'gaze-sharp w-full' : clusterBlurClass('comms')
      }`}
    >
      {/* Davtron M850 Chronometer */}
      <div className="harvard-bezel rounded px-2 py-1 flex items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[8px] tracking-[0.12em] text-[#94a3b8]">DAVTRON M850</div>
          <div id="readout-timer" className="font-mono text-base font-bold text-[#a7f3d0] tabular-nums leading-none">
            {formatSimTime(snapshot.legSimTime)}
          </div>
        </div>
        <button
          id="btn-davtron-hack"
          type="button"
          disabled={snapshot.gates.hack.status === 'done'}
          onClick={(e) => {
            e.stopPropagation();
            if (fz !== 'comms') onFocusZone('comms');
            onTriggerHack();
          }}
          className={`px-2 py-1 rounded font-mono text-[10px] font-bold border cursor-pointer disabled:opacity-45 ${
            snapshot.gates.hack.status === 'done'
              ? 'border-[#10B981]/60 bg-[#10B981]/20 text-[#6EE7B7]'
              : 'border-[#F59E0B] bg-[#F59E0B] text-[#0B0E11] hazard-pulse'
          }`}
        >
          {snapshot.gates.hack.status === 'done' ? 'RUN ✓' : 'HACK'}
        </button>
      </div>

      {/* UFCP 126.70 Radio */}
      <div className="harvard-bezel rounded px-2 py-1 flex flex-col gap-1">
        <div className="flex items-center justify-between font-mono text-[9.5px]">
          <span className="text-[#4ade80] font-bold flex items-center gap-1">
            <Radio className="w-2.5 h-2.5" />
            VHF 126.70
          </span>
          <span className={snapshot.activeRadio ? 'text-[#f59e0b] font-bold hazard-pulse' : 'text-[#64748b]'}>
            {snapshot.activeRadio ? 'RX ACTIVE' : 'STBY'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            id="btn-radio-ignore"
            type="button"
            disabled={!snapshot.activeRadio}
            onClick={(e) => {
              e.stopPropagation();
              onRespondRadio('ignored');
            }}
            className="py-0.5 rounded bg-[#1e293b] border border-[#334155] font-mono text-[9.5px] font-semibold text-[#cbd5e1] cursor-pointer disabled:opacity-40"
          >
            IGN
          </button>
          <button
            id="btn-radio-position"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRespondRadio('position');
            }}
            className="py-0.5 rounded bg-[#132a3e] border border-[#38bdf8]/60 font-mono text-[9.5px] font-semibold text-[#7dd3fc] cursor-pointer"
          >
            POS
          </button>
          <button
            id="btn-radio-conflict"
            type="button"
            disabled={!snapshot.activeRadio}
            onClick={(e) => {
              e.stopPropagation();
              onRespondRadio('conflict');
            }}
            className="py-0.5 rounded bg-[#36270e] border border-[#f59e0b] font-mono text-[9.5px] font-bold text-[#fde68a] cursor-pointer disabled:opacity-40"
          >
            CONFL
          </button>
        </div>
      </div>

      {/* Amber GPS / FMS Unit (GS Check) */}
      <div className="harvard-bezel rounded px-2 py-1 flex flex-col gap-1">
        <div className="flex items-center justify-between font-mono text-[9.5px] text-[#fbbf24] tabular-nums">
          <span id="readout-gs" className="font-bold">
            GS {Math.round(snapshot.groundSpeedKts)} KT
          </span>
          <span>DIS {Math.max(0, leg.distanceNm - snapshot.legDistanceNm).toFixed(1)}</span>
          <span>ETE {formatSimTime(estRemSec)}</span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            id="btn-gs-visual"
            type="button"
            disabled={gsDone}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteGs('visual');
            }}
            className="py-0.5 rounded bg-[#152d24] border border-[#10b981]/60 font-mono text-[9px] font-semibold text-[#6ee7b7] cursor-pointer disabled:opacity-40"
          >
            {gsDone ? 'GS ✓' : 'GS CHK'}
          </button>
          <button
            id="btn-gs-revise"
            type="button"
            disabled={gsDone}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteGs('reviseEta');
            }}
            className="py-0.5 rounded bg-[#132a3e] border border-[#38bdf8]/60 font-mono text-[9px] font-semibold text-[#7dd3fc] cursor-pointer disabled:opacity-40"
          >
            REV ETA
          </button>
          <button
            id="btn-gs-fallback"
            type="button"
            disabled={gsDone}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteGs('fallbackTiming');
            }}
            className={`py-0.5 rounded border font-mono text-[9px] font-bold cursor-pointer disabled:opacity-40 ${
              gsDenial
                ? 'bg-[#f59e0b] border-[#fde68a] text-[#0b0e11] hazard-pulse'
                : 'bg-[#2a2315] border-[#f59e0b]/60 text-[#fde68a]'
            }`}
          >
            TMG FB
          </button>
        </div>
      </div>

      {!compact && fz !== 'comms' && (
        <span className="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[8.5px] font-bold text-[#EDF2F7] tracking-[0.08em] pointer-events-none">
          [C] CLK / RAD / GPS
        </span>
      )}
    </div>
  );

  // ── Cluster B: Primary Flight / HAAL (Center) ─────────────────────────
  const renderFlightCluster = (compact = false) => (
    <div
      id={compact ? 'mobile-cluster-flight' : 'cluster-flight'}
      onClick={() => handleClusterClick('flight')}
      className={`relative rounded-md p-1.5 flex flex-col justify-between gap-1 gaze-transition bg-[#2f4150]/80 border border-[#1d2730] min-w-0 ${
        compact ? 'gaze-sharp w-full' : clusterBlurClass('flight')
      }`}
    >
      <div className="grid grid-cols-5 gap-1 items-center flex-1">
        <AnalogDial
          id="readout-ias-dial"
          label="KTS"
          value={snapshot.iasKts}
          min={120}
          max={300}
          displayText={`${Math.round(snapshot.iasKts)}`}
          subText="IAS"
          color={Math.abs(snapshot.iasKts - 240) <= 12 ? '#10b981' : '#f59e0b'}
        />
        <EadiGauge pitchDeg={snapshot.pitchDeg} bankDeg={snapshot.bankDeg} />
        <AnalogDial
          id="readout-alt"
          label={isVisualAlt ? 'MSL' : 'AGL'}
          value={isVisualAlt ? snapshot.mslAltitudeFt : snapshot.altitudeFt}
          min={isVisualAlt ? leg.terrainElevation.minFt : 200}
          max={isVisualAlt ? leg.terrainElevation.maxFt + 950 : 800}
          displayText={
            isVisualAlt
              ? `${Math.round(snapshot.mslAltitudeFt)}`
              : `${Math.round(snapshot.altitudeFt)}`
          }
          subText={isVisualAlt ? '29.92' : 'RADALT'}
          color={
            isVisualAlt
              ? '#cbd5e1'
              : snapshot.altitudeFt < 350
                ? '#ef4444'
                : snapshot.altitudeFt < 425 || snapshot.altitudeFt > 600
                  ? '#f59e0b'
                  : '#10b981'
          }
        />
        <EhsiGauge
          headingDeg={snapshot.headingDeg}
          plannedTrackDeg={snapshot.plannedTrackDeg}
          groundTrackDeg={snapshot.groundTrackDeg}
        />
        <AnalogDial
          label="VSI"
          value={snapshot.vsiFpm}
          min={-1500}
          max={1500}
          displayText={`${snapshot.vsiFpm >= 0 ? '+' : ''}${Math.round(snapshot.vsiFpm / 100)}`}
          subText="×100"
          color="#38bdf8"
        />
      </div>

      {/* Bottom trim bar with HAA SET */}
      <div className="flex items-center justify-between gap-2 px-1 font-mono text-[9.5px]">
        <span id="readout-hdg" className="text-[#cbd5e1] tabular-nums">
          HDG {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}° · XTK{' '}
          {Math.abs(snapshot.crossTrackNm).toFixed(1)} NM {snapshot.crossTrackNm >= 0 ? 'R' : 'L'}
        </span>
        <button
          id="btn-gate-haa"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTriggerHaa();
          }}
          className={`px-2 py-0.5 rounded border font-mono text-[9.5px] font-bold cursor-pointer ${
            snapshot.gates.haa.status === 'done'
              ? 'border-[#10B981]/60 bg-[#10B981]/20 text-[#6EE7B7]'
              : 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE68A]'
          }`}
        >
          {snapshot.gates.haa.status === 'done' ? 'HAAL OK' : 'HAA SET'}
        </button>
      </div>

      {!compact && fz !== 'flight' && (
        <span className="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[8.5px] font-bold text-[#EDF2F7] tracking-[0.08em] pointer-events-none">
          [F] FLIGHT / HAAL
        </span>
      )}
    </div>
  );

  // ── Cluster C: Engine, Fuel & Caution Panel (Right) ───────────────────
  const renderSystemsCluster = (compact = false) => (
    <div
      id={compact ? 'mobile-cluster-systems' : 'cluster-systems'}
      onClick={() => handleClusterClick('systems')}
      className={`relative rounded-md p-1.5 flex flex-col justify-between gap-1.5 gaze-transition bg-[#2f4150]/80 border border-[#1d2730] min-w-0 ${
        compact ? 'gaze-sharp w-full' : clusterBlurClass('systems')
      }`}
    >
      <div className="grid grid-cols-4 gap-1">
        <AnalogDial
          id="btn-gauge-fuel"
          label="FUEL"
          value={snapshot.systems.fuel.value}
          min={800}
          max={2000}
          displayText={`${snapshot.systems.fuel.value}`}
          subText="LB"
          checked={snapshot.systems.fuel.checked}
          caution={snapshot.systems.fuel.status === 'caution'}
          onClick={() => onCheckGauge('fuel')}
        />
        <AnalogDial
          id="btn-gauge-hydraulics"
          label="HYD"
          value={snapshot.systems.hydraulics.value}
          min={2000}
          max={3500}
          displayText={`${Math.round(snapshot.systems.hydraulics.value / 100)}`}
          subText="×100"
          checked={snapshot.systems.hydraulics.checked}
          caution={snapshot.systems.hydraulics.status === 'caution'}
          onClick={() => onCheckGauge('hydraulics')}
        />
        <AnalogDial
          id="btn-gauge-engineTemp"
          label="ITT"
          value={snapshot.systems.engineTemp.value}
          min={400}
          max={850}
          displayText={`${snapshot.systems.engineTemp.value}`}
          subText="°C"
          checked={snapshot.systems.engineTemp.checked}
          caution={snapshot.systems.engineTemp.status === 'caution'}
          onClick={() => onCheckGauge('engineTemp')}
        />
        <AnalogDial
          id="btn-gauge-oilPressure"
          label="OIL"
          value={snapshot.systems.oilPressure.value}
          min={30}
          max={100}
          displayText={`${snapshot.systems.oilPressure.value}`}
          subText="PSI"
          checked={snapshot.systems.oilPressure.checked}
          caution={snapshot.systems.oilPressure.status === 'caution'}
          onClick={() => onCheckGauge('oilPressure')}
        />
      </div>

      {/* Mini Caution Strip + Triage Ops Buttons */}
      <div className="flex items-center justify-between gap-1.5 font-mono text-[9.5px]">
        <div className="flex items-center gap-1">
          <span
            className={`px-1.5 py-0.5 rounded border text-[8.5px] font-bold ${
              snapshot.systems.oilPressure.status === 'caution'
                ? 'border-[#F59E0B] bg-[#F59E0B]/25 text-[#FDE68A]'
                : 'border-[#26313E] bg-[#0B0E11] text-[#64748B]'
            }`}
          >
            OIL PX
          </span>
          <span
            className={`px-1.5 py-0.5 rounded border text-[8.5px] font-bold ${
              snapshot.haalScanAgeSec > 12
                ? 'border-[#EF4444] bg-[#EF4444]/25 text-[#FCA5A5]'
                : 'border-[#26313E] bg-[#0B0E11] text-[#64748B]'
            }`}
          >
            HAAL
          </span>
          <span className="text-[#cbd5e1] text-[9px] tabular-nums ml-0.5">
            TQ {snapshot.torquePct}%
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            id="btn-ops-compress"
            type="button"
            disabled={opsDone}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteOps('compressFuel');
            }}
            className="px-1.5 py-0.5 rounded border border-[#38bdf8] bg-[#38bdf8]/20 text-[#7dd3fc] font-bold flex items-center gap-0.5 cursor-pointer disabled:opacity-40"
          >
            <Zap className="w-2.5 h-2.5" />
            FUEL
          </button>
          <button
            id="btn-ops-full"
            type="button"
            disabled={opsDone || checkedCount < 4}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteOps('full');
            }}
            className="px-1.5 py-0.5 rounded border border-[#10b981] bg-[#10b981]/20 text-[#6ee7b7] font-bold cursor-pointer disabled:opacity-40"
          >
            OPS {checkedCount}/4
          </button>
        </div>
      </div>

      {!compact && fz !== 'systems' && (
        <span className="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[8.5px] font-bold text-[#EDF2F7] tracking-[0.08em] pointer-events-none">
          [Y] ENG / FUEL
        </span>
      )}
    </div>
  );

  return (
    <section
      aria-label="CT-156 Harvard II Instrument Panel"
      className="absolute bottom-0 left-1/2 -translate-x-1/2 z-20 w-full md:w-[70%] lg:w-[74%] max-w-[1040px] harvard-panel-plate md:rounded-t-2xl md:border-x-2 md:border-t-2 md:border-[#14181d] md:shadow-[0_-10px_30px_rgba(0,0,0,0.65)] safe-pb"
    >
      {/* Desktop / Landscape (>= md): 3 side-by-side Harvard II fuzzy-until-focused clusters */}
      <div className="hidden md:grid grid-cols-[minmax(0,1.02fr)_minmax(0,1.65fr)_minmax(0,1.08fr)] gap-1.5 lg:gap-2 p-1.5 lg:p-2">
        {renderCommsCluster(false)}
        {renderFlightCluster(false)}
        {renderSystemsCluster(false)}
      </div>

      {/* Mobile Portrait (< md): Compact focus bar + expandable focused sheet */}
      <div className="md:hidden flex flex-col">
        {fz !== 'outside' && fz !== 'map' && (
          <div className="p-2 border-b border-[#202a33] bg-[#2a3b49]">
            <div className="flex items-center justify-between mb-1.5 font-mono text-[10px]">
              <span className="text-[#e2e8f0] font-bold tracking-[0.08em]">
                {fz === 'flight' ? 'PRIMARY FLIGHT' : fz === 'comms' ? 'CLOCK / RADIO / GPS' : 'ENGINE & FUEL'}
              </span>
              <button
                type="button"
                onClick={() => onFocusZone('outside')}
                className="px-2 py-0.5 rounded bg-[#10b981]/25 border border-[#10b981] text-[#6ee7b7] font-bold flex items-center gap-1"
              >
                <Eye className="w-3 h-3" />
                EYES OUT
              </button>
            </div>
            {fz === 'comms' && renderCommsCluster(true)}
            {fz === 'flight' && renderFlightCluster(true)}
            {fz === 'systems' && renderSystemsCluster(true)}
          </div>
        )}

        <div className="grid grid-cols-4 gap-1 p-1.5 safe-px">
          {(
            [
              ['comms', 'CLK/RAD', snapshot.activeRadio ? 'border-[#F59E0B] text-[#FDE68A]' : ''],
              ['flight', 'FLIGHT', ''],
              ['systems', 'ENG/FUEL', snapshot.systems.oilPressure.status === 'caution' ? 'border-[#F59E0B]' : ''],
              ['map', kneeboardLocked ? `LOCK ${Math.ceil(snapshot.kneeboardLockedRemainingSec)}s` : 'VFR MAP', ''],
            ] as Array<[FocusZone, string, string]>
          ).map(([zone, label, extra]) => (
            <button
              key={zone}
              type="button"
              onClick={() => onFocusZone(fz === zone ? 'outside' : zone)}
              className={`min-h-[42px] rounded border font-mono text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                fz === zone
                  ? 'bg-[#38BDF8] text-[#071119] border-[#7DD3FC]'
                  : `bg-[#121820]/95 text-[#CBD5E1] border-[#2d3a4a] ${extra}`
              }`}
            >
              {zone === 'map' && (kneeboardLocked ? <Lock className="w-3 h-3" /> : <Map className="w-3 h-3" />)}
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
