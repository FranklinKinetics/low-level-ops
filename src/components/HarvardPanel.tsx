import { Check, Eye, Radio, Zap } from 'lucide-react';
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

const DIAL_TICKS = [-135, -108, -81, -54, -27, 0, 27, 54, 81, 108, 135];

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
  sizeClass = 'max-w-[58px] max-h-[58px]',
  ticks = false,
  mini = false,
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
  sizeClass?: string;
  ticks?: boolean;
  mini?: boolean;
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
      className={`harvard-bezel rounded-md p-0.5 flex flex-col items-center justify-center relative select-none aspect-square ${
        mini ? 'w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0' : ''
      } ${onClick ? 'cursor-pointer hover:border-[#38BDF8]' : ''} ${
        checked ? 'ring-1 ring-[#10B981]/85' : caution ? 'ring-1 ring-[#F59E0B]' : ''
      }`}
    >
      <svg viewBox="0 0 64 64" className={`w-full h-full freelook-dial ${mini ? '' : sizeClass}`}>
        <circle cx="32" cy="32" r="28.5" fill="#0a0e12" stroke="#334155" strokeWidth="1.5" />
        <path
          d="M 13.6 50.4 A 26 26 0 1 1 50.4 50.4"
          fill="none"
          stroke="#1e293b"
          strokeWidth={mini ? '4' : '3.2'}
          strokeLinecap="round"
        />
        <path
          d="M 13.6 50.4 A 26 26 0 1 1 50.4 50.4"
          fill="none"
          stroke={stroke}
          strokeWidth={mini ? '4' : '3.2'}
          strokeLinecap="round"
          strokeDasharray={`${(frac * 122).toFixed(1)} 140`}
        />
        {ticks &&
          DIAL_TICKS.map((deg, idx) => (
            <line
              key={deg}
              x1="32"
              y1="6"
              x2="32"
              y2={idx % 2 === 0 ? '11.5' : '9.5'}
              stroke="#e2e8f0"
              strokeWidth={idx % 2 === 0 ? '1.3' : '0.9'}
              transform={`rotate(${deg} 32 32)`}
              opacity="0.82"
            />
          ))}
        {!mini && (
          <text
            x="32"
            y="20"
            fill="#94a3b8"
            fontSize="6.5"
            fontFamily="JetBrains Mono, monospace"
            textAnchor="middle"
            fontWeight="700"
          >
            {label}
          </text>
        )}
        <g transform={`rotate(${angleDeg.toFixed(1)} 32 32)`}>
          <line x1="32" y1="32" x2="32" y2="10" stroke="#edf2f7" strokeWidth="2.4" strokeLinecap="round" />
        </g>
        <circle cx="32" cy="32" r="3" fill="#cbd5e1" />
        {!mini && (
          <text
            x="32"
            y="46"
            fill={caution ? '#fcd34d' : '#edf2f7'}
            fontSize="9.2"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
            textAnchor="middle"
          >
            {displayText}
          </text>
        )}
        {!mini && subText && (
          <text
            x="32"
            y="55"
            fill="#64748b"
            fontSize="5.4"
            fontFamily="JetBrains Mono, monospace"
            textAnchor="middle"
          >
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

function EadiGauge({
  pitchDeg,
  bankDeg,
  mini = false,
  idSuffix = '',
}: {
  pitchDeg: number;
  bankDeg: number;
  mini?: boolean;
  idSuffix?: string;
}) {
  const pitchPx = Math.max(-18, Math.min(18, pitchDeg * 1.8));
  const clipId = `${mini ? 'stby-eadi-clip' : 'eadi-clip'}${idSuffix}`;
  return (
    <div
      className={`harvard-bezel p-0.5 flex items-center justify-center ${
        mini ? 'w-7 h-7 sm:w-8 sm:h-8 rounded-full shrink-0' : 'rounded-md aspect-square'
      }`}
    >
      <svg
        viewBox="0 0 80 80"
        className={mini ? 'w-full h-full' : 'w-full h-full freelook-mfd max-w-[82px] max-h-[82px]'}
      >
        <defs>
          <clipPath id={clipId}>
            {mini ? <circle cx="40" cy="40" r="34" /> : <rect x="4" y="4" width="72" height="72" rx="6" />}
          </clipPath>
        </defs>
        {mini ? (
          <circle cx="40" cy="40" r="35" fill="#0d1117" stroke="#475569" strokeWidth="2.5" />
        ) : (
          <rect x="4" y="4" width="72" height="72" rx="6" fill="#0d1117" stroke="#334155" strokeWidth="1.5" />
        )}
        <g clipPath={`url(#${clipId})`}>
          <g transform={`translate(40, 40) rotate(${(-bankDeg).toFixed(1)}) translate(0, ${pitchPx.toFixed(1)})`}>
            <rect x="-70" y="-70" width="140" height="70" fill="#2374b5" />
            <rect x="-70" y="0" width="140" height="70" fill="#8b5a2b" />
            <line x1="-70" y1="0" x2="70" y2="0" stroke="#f8fafc" strokeWidth={mini ? '2.2' : '1.4'} />
            {!mini &&
              [-20, -10, 10, 20].map((deg) => (
                <g key={deg} transform={`translate(0, ${-deg * 1.8})`}>
                  <line x1="-12" y1="0" x2="12" y2="0" stroke="#f8fafc" strokeWidth="1" opacity="0.85" />
                  <text x="15" y="2.5" fill="#f8fafc" fontSize="5.5" fontFamily="JetBrains Mono, monospace">
                    {Math.abs(deg)}
                  </text>
                </g>
              ))}
          </g>
          <path
            d="M 18,40 L 32,40 L 32,44 M 62,40 L 48,40 L 48,44"
            fill="none"
            stroke="#fbbf24"
            strokeWidth={mini ? '3.4' : '2.4'}
            strokeLinecap="round"
          />
          <circle cx="40" cy="40" r={mini ? '2.6' : '2'} fill="#fbbf24" />
        </g>
        {!mini && (
          <text
            x="40"
            y="13"
            fill="#e2e8f0"
            fontSize="6"
            fontFamily="JetBrains Mono, monospace"
            textAnchor="middle"
            fontWeight="700"
          >
            EADI
          </text>
        )}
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
    <div className="harvard-bezel rounded-md p-0.5 flex items-center justify-center aspect-square">
      <svg viewBox="0 0 80 80" className="w-full h-full freelook-mfd max-w-[82px] max-h-[82px]">
        <rect x="4" y="4" width="72" height="72" rx="6" fill="#070b0f" stroke="#334155" strokeWidth="1.5" />
        <rect x="27" y="6" width="26" height="11" rx="1.5" fill="#111827" stroke="#94a3b8" strokeWidth="0.8" />
        <text x="40" y="14" fill="#edf2f7" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="700" textAnchor="middle">
          {String(Math.round(headingDeg) % 360).padStart(3, '0')}°
        </text>
        <text x="8" y="14" fill="#38bdf8" fontSize="5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          C {String(plannedTrackDeg).padStart(3, '0')}
        </text>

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

        <g transform={`translate(40, 46) rotate(${trkErr.toFixed(1)})`}>
          <line x1="0" y1="-25" x2="0" y2="-16" stroke="#38bdf8" strokeWidth="2.4" />
          <polygon points="0,-26 -3,-21 3,-21" fill="#38bdf8" />
        </g>
        {Math.abs(gndErr) > 1 && (
          <g transform={`translate(40, 46) rotate(${gndErr.toFixed(1)})`}>
            <circle cx="0" cy="-21" r="2.2" fill="#f59e0b" />
          </g>
        )}
        <path d="M 40,40 L 40,52 M 34,45 L 46,45 M 37.5,51 L 42.5,51" stroke="#fbbf24" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/** Dual vertical segmented green LED engine columns (TQ + NP) flanking the left of the CT-156 EHSI. */
function DualEngineLedColumns({ torquePct, iasKts }: { torquePct: number; iasKts: number }) {
  const segCount = 10;
  const tqLit = Math.round((Math.max(0, Math.min(100, torquePct)) / 100) * segCount);
  const npPct = Math.max(40, Math.min(100, 62 + (iasKts - 200) * 0.42));
  const npLit = Math.round((npPct / 100) * segCount);

  const renderCol = (label: string, lit: number) => (
    <div className="flex flex-col items-center gap-[1.5px] h-full min-h-[38px] justify-between flex-1">
      <span className="font-mono text-[6px] sm:text-[7px] font-bold text-[#94a3b8] leading-none">
        {label}
      </span>
      <div className="flex flex-col-reverse gap-[1.5px] flex-1 justify-start w-full max-w-[10px]">
        {Array.from({ length: segCount }, (_, i) => {
          const on = i < lit;
          const color =
            i >= 9 ? 'bg-[#ef4444]' : i >= 8 ? 'bg-[#f59e0b]' : 'bg-[#22c55e]';
          return (
            <div
              key={i}
              className={`h-[3px] w-full rounded-[1px] ${on ? color : 'bg-[#121920]'}`}
            />
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="harvard-bezel rounded-md px-1 py-1 flex items-center justify-center gap-1.5 h-full w-full max-w-[58px] mx-auto">
      {renderCol('TQ', tqLit)}
      {renderCol('NP', npLit)}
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
  const criticalAlt = isVisualAlt ? snapshot.altitudeFt < 325 : snapshot.altitudeFt < 350;
  const tunneling = fz !== 'outside' && snapshot.headsDownDurationSec >= 6.0;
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

  // AoA indexer cues based on airspeed deviation from 240 kt
  const aoaFast = snapshot.iasKts > 250;
  const aoaSlow = snapshot.iasKts < 228;
  const aoaOn = !aoaFast && !aoaSlow;

  const estRemSec =
    snapshot.groundSpeedKts > 0
      ? (Math.max(0, leg.distanceNm - snapshot.legDistanceNm) / snapshot.groundSpeedKts) * 3600
      : 180;

  const clusterBlurClass = (zone: FocusZone) =>
    fz === zone
      ? 'gaze-sharp ring-2 ring-[#38BDF8]/85 z-10'
      : 'gaze-fuzzy hover:brightness-95 cursor-pointer';

  const handleClusterClick = (zone: FocusZone) => {
    if (fz !== zone) {
      onFocusZone(zone);
    }
  };

  // ── Left Wing: Davtron M850 → Amber GPS/FMS → VHF 126.70 ──────────────
  const renderCommsCluster = (zoom = false) => (
    <div
      id={zoom ? 'mobile-zoom-comms' : 'cluster-comms'}
      onClick={() => !zoom && handleClusterClick('comms')}
      className={`relative rounded-md p-1 flex flex-col justify-between gap-1 gaze-transition bg-[#5b7487]/65 border border-[#24303a] min-w-0 ${
        zoom ? 'gaze-sharp w-full' : clusterBlurClass('comms')
      }`}
    >
      {/* Davtron M850 Chronometer + miniature annunciators */}
      <div className="harvard-bezel rounded px-1.5 py-1 flex items-center justify-between gap-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span className="font-mono text-[6.5px] sm:text-[7.5px] tracking-[0.08em] text-[#94a3b8] truncate">
              M850
            </span>
            <span className={`w-1.5 h-1.5 rounded-full ${snapshot.gates.hack.status === 'done' ? 'bg-[#10b981]' : 'bg-[#f59e0b]'}`} />
          </div>
          <div
            id={zoom ? undefined : 'readout-timer'}
            className="font-mono text-[11px] sm:text-sm lg:text-base font-bold text-[#a7f3d0] tabular-nums leading-none"
          >
            {formatSimTime(snapshot.legSimTime)}
          </div>
        </div>
        <button
          id={zoom ? undefined : 'btn-davtron-hack'}
          type="button"
          disabled={snapshot.gates.hack.status === 'done'}
          onClick={(e) => {
            e.stopPropagation();
            if (fz !== 'comms') onFocusZone('comms');
            onTriggerHack();
          }}
          className={`px-1 sm:px-1.5 py-0.5 sm:py-1 rounded font-mono text-[8px] sm:text-[9.5px] font-bold border cursor-pointer disabled:opacity-45 shrink-0 ${
            snapshot.gates.hack.status === 'done'
              ? 'border-[#10B981]/60 bg-[#10B981]/20 text-[#6EE7B7]'
              : 'border-[#F59E0B] bg-[#F59E0B] text-[#0B0E11] hazard-pulse'
          }`}
        >
          {snapshot.gates.hack.status === 'done' ? 'RUN✓' : 'HACK'}
        </button>
      </div>

      {/* Amber GPS / FMS Display (GS Check) */}
      <div className="harvard-bezel rounded px-1.5 py-1 flex flex-col gap-0.5 sm:gap-1">
        <div className="flex items-center justify-between font-mono text-[7px] sm:text-[8.5px] text-[#fbbf24] tabular-nums">
          <span id={zoom ? undefined : 'readout-gs'} className="font-bold">
            GS {Math.round(snapshot.groundSpeedKts)}
          </span>
          <span>D {Math.max(0, leg.distanceNm - snapshot.legDistanceNm).toFixed(1)}</span>
          <span className="hidden sm:inline">{formatSimTime(estRemSec)}</span>
        </div>
        <div className="grid grid-cols-3 gap-0.5 sm:gap-1">
          <button
            id={zoom ? undefined : 'btn-gs-visual'}
            type="button"
            disabled={gsDone}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteGs('visual');
            }}
            className="py-0.5 rounded bg-[#152d24] border border-[#10b981]/60 font-mono text-[7px] sm:text-[8.5px] font-semibold text-[#6ee7b7] cursor-pointer disabled:opacity-40"
          >
            {gsDone ? 'GS✓' : 'CHK'}
          </button>
          <button
            id={zoom ? undefined : 'btn-gs-revise'}
            type="button"
            disabled={gsDone}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteGs('reviseEta');
            }}
            className="py-0.5 rounded bg-[#132a3e] border border-[#38bdf8]/60 font-mono text-[7px] sm:text-[8.5px] font-semibold text-[#7dd3fc] cursor-pointer disabled:opacity-40"
          >
            REV
          </button>
          <button
            id={zoom ? undefined : 'btn-gs-fallback'}
            type="button"
            disabled={gsDone}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteGs('fallbackTiming');
            }}
            className={`py-0.5 rounded border font-mono text-[7px] sm:text-[8.5px] font-bold cursor-pointer disabled:opacity-40 ${
              gsDenial
                ? 'bg-[#f59e0b] border-[#fde68a] text-[#0b0e11] hazard-pulse'
                : 'bg-[#2a2315] border-[#f59e0b]/60 text-[#fde68a]'
            }`}
          >
            FB
          </button>
        </div>
      </div>

      {/* VHF 126.70 Radio Control Head (with rotary knobs) */}
      <div className="harvard-bezel rounded px-1.5 py-1 flex flex-col gap-0.5 sm:gap-1">
        <div className="flex items-center justify-between font-mono text-[7px] sm:text-[8.5px]">
          <span className="text-[#4ade80] font-bold flex items-center gap-0.5">
            <Radio className="w-2.5 h-2.5" />
            126.7
          </span>
          <span className={snapshot.activeRadio ? 'text-[#f59e0b] font-bold hazard-pulse' : 'text-[#64748b]'}>
            {snapshot.activeRadio ? 'RX' : 'STBY'}
          </span>
        </div>
        <div className="flex items-center gap-0.5 sm:gap-1">
          <span className="hidden lg:inline-block w-3 h-3 rounded-full bg-[#1e293b] border border-[#64748b] shrink-0" />
          <div className="grid grid-cols-3 gap-0.5 sm:gap-1 flex-1">
            <button
              id={zoom ? undefined : 'btn-radio-ignore'}
              type="button"
              disabled={!snapshot.activeRadio}
              onClick={(e) => {
                e.stopPropagation();
                onRespondRadio('ignored');
              }}
              className="py-0.5 rounded bg-[#1e293b] border border-[#334155] font-mono text-[7px] sm:text-[8.5px] font-semibold text-[#cbd5e1] cursor-pointer disabled:opacity-40"
            >
              IGN
            </button>
            <button
              id={zoom ? undefined : 'btn-radio-position'}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRespondRadio('position');
              }}
              className="py-0.5 rounded bg-[#132a3e] border border-[#38bdf8]/60 font-mono text-[7px] sm:text-[8.5px] font-semibold text-[#7dd3fc] cursor-pointer"
            >
              POS
            </button>
            <button
              id={zoom ? undefined : 'btn-radio-conflict'}
              type="button"
              disabled={!snapshot.activeRadio}
              onClick={(e) => {
                e.stopPropagation();
                onRespondRadio('conflict');
              }}
              className="py-0.5 rounded bg-[#36270e] border border-[#f59e0b] font-mono text-[7px] sm:text-[8.5px] font-bold text-[#fde68a] cursor-pointer disabled:opacity-40"
            >
              CNF
            </button>
          </div>
          <span className="hidden lg:inline-block w-3 h-3 rounded-full bg-[#1e293b] border border-[#64748b] shrink-0" />
        </div>
      </div>

      {!zoom && fz !== 'comms' && (
        <span className="hidden sm:inline-block absolute top-0.5 left-1 px-1 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[7.5px] font-bold text-[#EDF2F7] tracking-[0.06em] pointer-events-none">
          [C] CLK/RAD
        </span>
      )}
    </div>
  );

  // ── Center Flight Core: Full CT-156 Freelook T-Stack ──────────────────
  const renderFlightCluster = (zoom = false) => {
    const suffix = zoom ? '-zoom' : '';
    return (
      <div
        id={zoom ? 'mobile-zoom-flight' : 'cluster-flight'}
        onClick={() => !zoom && handleClusterClick('flight')}
        className={`relative rounded-md p-1 flex flex-col justify-between gap-1 gaze-transition bg-[#5b7487]/65 border border-[#24303a] min-w-0 ${
          zoom ? 'gaze-sharp w-full' : clusterBlurClass('flight')
        }`}
      >
        {/* Row 1: ASI (ticks) | Large EADI | Baro ALT (ticks) */}
        <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)_minmax(0,0.85fr)] gap-1 items-center">
          <AnalogDial
            id={zoom ? undefined : 'readout-ias-dial'}
            label="KTS"
            value={snapshot.iasKts}
            min={120}
            max={300}
            displayText={`${Math.round(snapshot.iasKts)}`}
            subText="IAS"
            ticks
            color={Math.abs(snapshot.iasKts - 240) <= 12 ? '#10b981' : '#f59e0b'}
          />
          <EadiGauge pitchDeg={snapshot.pitchDeg} bankDeg={snapshot.bankDeg} idSuffix={suffix} />
          <AnalogDial
            id={zoom ? undefined : 'readout-alt'}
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
            ticks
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
        </div>

        {/* Row 2: Dual Vertical Green LED Columns (TQ + NP) | Large EHSI | VSI */}
        <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)_minmax(0,0.85fr)] gap-1 items-center">
          <DualEngineLedColumns torquePct={snapshot.torquePct} iasKts={snapshot.iasKts} />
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

        {/* Row 3: Lower Pedestal — Mini Stby ASI | Stby Attitude Ball | Mini Stby ALT + HAA SET */}
        <div className="flex items-center justify-between gap-1 px-1 py-0.5 rounded bg-[#0c1116]/80 border border-[#24303a] font-mono text-[8px] sm:text-[9px]">
          <div className="flex items-center gap-1 shrink-0">
            <AnalogDial
              label=""
              value={snapshot.iasKts}
              min={120}
              max={300}
              displayText=""
              color="#cbd5e1"
              mini
            />
            <EadiGauge pitchDeg={snapshot.pitchDeg} bankDeg={snapshot.bankDeg} mini idSuffix={suffix} />
            <AnalogDial
              label=""
              value={isVisualAlt ? snapshot.mslAltitudeFt : snapshot.altitudeFt}
              min={isVisualAlt ? leg.terrainElevation.minFt : 200}
              max={isVisualAlt ? leg.terrainElevation.maxFt + 950 : 800}
              displayText=""
              color="#38bdf8"
              mini
            />
          </div>
          <span id={zoom ? undefined : 'readout-hdg'} className="text-[#e2e8f0] tabular-nums truncate hidden sm:inline">
            {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}° · XTK{' '}
            {Math.abs(snapshot.crossTrackNm).toFixed(1)}
            {snapshot.crossTrackNm >= 0 ? 'R' : 'L'}
          </span>
          <button
            id={zoom ? undefined : 'btn-gate-haa'}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTriggerHaa();
            }}
            className={`px-1 sm:px-1.5 py-0.5 rounded border font-mono text-[7.5px] sm:text-[8.5px] font-bold cursor-pointer shrink-0 ${
              snapshot.gates.haa.status === 'done'
                ? 'border-[#10B981]/60 bg-[#10B981]/20 text-[#6EE7B7]'
                : 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE68A]'
            }`}
          >
            {snapshot.gates.haa.status === 'done' ? 'HAAL✓' : 'HAA'}
          </button>
        </div>

        {!zoom && fz !== 'flight' && (
          <span className="hidden sm:inline-block absolute top-0.5 left-1 px-1 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[7.5px] font-bold text-[#EDF2F7] tracking-[0.06em] pointer-events-none">
            [F] FLIGHT
          </span>
        )}
      </div>
    );
  };

  // ── Right Wing: 2×2 Green-Arc Engine/Fuel Dials + 4×3 Caution Matrix ──
  const renderSystemsCluster = (zoom = false) => {
    const tiles: Array<{ lbl: string; sev: 'off' | 'amber' | 'red' }> = [
      { lbl: 'OIL PX', sev: snapshot.systems.oilPressure.status === 'caution' ? 'amber' : 'off' },
      { lbl: 'HAAL', sev: snapshot.haalScanAgeSec > 12 ? 'red' : 'off' },
      { lbl: 'LOW ALT', sev: criticalAlt ? 'red' : 'off' },
      { lbl: 'FUEL', sev: snapshot.systems.fuel.status === 'caution' ? 'amber' : 'off' },
      { lbl: 'VHF RX', sev: snapshot.activeRadio?.isFactor ? 'amber' : 'off' },
      { lbl: 'ITT HI', sev: snapshot.systems.engineTemp.status === 'caution' ? 'amber' : 'off' },
      { lbl: 'HYD PX', sev: snapshot.systems.hydraulics.status === 'caution' ? 'amber' : 'off' },
      { lbl: 'TNL', sev: tunneling ? 'red' : 'off' },
      { lbl: 'BUS 1', sev: 'off' },
      { lbl: 'GEN', sev: 'off' },
      { lbl: 'BATT', sev: 'off' },
      { lbl: 'BLEED', sev: 'off' },
    ];

    return (
      <div
        id={zoom ? 'mobile-zoom-systems' : 'cluster-systems'}
        onClick={() => !zoom && handleClusterClick('systems')}
        className={`relative rounded-md p-1 flex flex-col justify-between gap-1 gaze-transition bg-[#5b7487]/65 border border-[#24303a] min-w-0 ${
          zoom ? 'gaze-sharp w-full' : clusterBlurClass('systems')
        }`}
      >
        {/* Top 2×2 bright green-arc engine/fuel dials */}
        <div className="grid grid-cols-2 gap-1">
          <AnalogDial
            id={zoom ? undefined : 'btn-gauge-fuel'}
            label="FUEL"
            value={snapshot.systems.fuel.value}
            min={800}
            max={2000}
            displayText={`${snapshot.systems.fuel.value}`}
            subText="LB"
            checked={snapshot.systems.fuel.checked}
            caution={snapshot.systems.fuel.status === 'caution'}
            onClick={() => onCheckGauge('fuel')}
            sizeClass="max-w-[52px] max-h-[52px]"
          />
          <AnalogDial
            id={zoom ? undefined : 'btn-gauge-engineTemp'}
            label="ITT"
            value={snapshot.systems.engineTemp.value}
            min={400}
            max={850}
            displayText={`${snapshot.systems.engineTemp.value}`}
            subText="°C"
            checked={snapshot.systems.engineTemp.checked}
            caution={snapshot.systems.engineTemp.status === 'caution'}
            onClick={() => onCheckGauge('engineTemp')}
            sizeClass="max-w-[52px] max-h-[52px]"
          />
          <AnalogDial
            id={zoom ? undefined : 'btn-gauge-hydraulics'}
            label="HYD"
            value={snapshot.systems.hydraulics.value}
            min={2000}
            max={3500}
            displayText={`${Math.round(snapshot.systems.hydraulics.value / 100)}`}
            subText="×100"
            checked={snapshot.systems.hydraulics.checked}
            caution={snapshot.systems.hydraulics.status === 'caution'}
            onClick={() => onCheckGauge('hydraulics')}
            sizeClass="max-w-[52px] max-h-[52px]"
          />
          <AnalogDial
            id={zoom ? undefined : 'btn-gauge-oilPressure'}
            label="OIL"
            value={snapshot.systems.oilPressure.value}
            min={30}
            max={100}
            displayText={`${snapshot.systems.oilPressure.value}`}
            subText="PSI"
            checked={snapshot.systems.oilPressure.checked}
            caution={snapshot.systems.oilPressure.status === 'caution'}
            onClick={() => onCheckGauge('oilPressure')}
            sizeClass="max-w-[52px] max-h-[52px]"
          />
        </div>

        {/* Bottom 4×3 Recessed Caution / Advisory Matrix + Triage Switches */}
        <div className="harvard-bezel rounded p-1 flex flex-col gap-1 font-mono">
          <div className="grid grid-cols-4 gap-[2px] text-center">
            {tiles.map((tl) => (
              <span
                key={tl.lbl}
                className={`px-0.5 py-[2px] rounded-[2px] border text-[5.2px] sm:text-[6px] font-bold leading-none truncate ${
                  tl.sev === 'red'
                    ? 'border-[#ef4444] bg-[#ef4444]/35 text-[#fecaca]'
                    : tl.sev === 'amber'
                      ? 'border-[#f59e0b] bg-[#f59e0b]/30 text-[#fde68a]'
                      : 'border-[#1e293b] bg-[#0a0f14] text-[#3b4754]'
                }`}
              >
                {tl.lbl}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1 text-[7.5px] sm:text-[8.5px]">
            <button
              id={zoom ? undefined : 'btn-ops-compress'}
              type="button"
              disabled={opsDone}
              onClick={(e) => {
                e.stopPropagation();
                onCompleteOps('compressFuel');
              }}
              className="py-0.5 rounded border border-[#38bdf8] bg-[#38bdf8]/20 text-[#7dd3fc] font-bold flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-40"
            >
              <Zap className="w-2.5 h-2.5" />
              FUEL
            </button>
            <button
              id={zoom ? undefined : 'btn-ops-full'}
              type="button"
              disabled={opsDone || checkedCount < 4}
              onClick={(e) => {
                e.stopPropagation();
                onCompleteOps('full');
              }}
              className="py-0.5 rounded border border-[#10b981] bg-[#10b981]/20 text-[#6ee7b7] font-bold cursor-pointer disabled:opacity-40"
            >
              OPS {checkedCount}/4
            </button>
          </div>
        </div>

        {!zoom && fz !== 'systems' && (
          <span className="hidden sm:inline-block absolute top-0.5 left-1 px-1 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[7.5px] font-bold text-[#EDF2F7] tracking-[0.06em] pointer-events-none">
            [Y] ENG/FUEL
          </span>
        )}
      </div>
    );
  };

  const mobileZoomActive = fz === 'comms' || fz === 'flight' || fz === 'systems';

  return (
    <>
    <section
      aria-label="CT-156 Harvard II Freelook Cockpit"
      className="freelook-cockpit-shell absolute bottom-0 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none select-none safe-pb"
    >
      {/* Deep-Perspective Freelook Top Shroud SVG: Long tapered dark-blue nose cowling + dual prongs + AoA + barrel compass + steeply sloped arched glareshield */}
      <svg
        viewBox="0 0 900 205"
        className="w-full h-auto block -mb-[2px] pointer-events-none freelook-shroud-svg drop-shadow-[0_-6px_16px_rgba(0,0,0,0.48)]"
      >
        <defs>
          <linearGradient id="nose-cowling-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1f2f49" />
            <stop offset="35%" stopColor="#2e4466" />
            <stop offset="100%" stopColor="#3a5278" />
          </linearGradient>
        </defs>

        {/* Subtle vertical spinner/prop-disk sheen line above nose */}
        <line x1="450" y1="0" x2="450" y2="32" stroke="#cbd5e1" strokeWidth="2" opacity="0.22" />

        {/* Long, deep-perspective tapered dark-blue CT-156 nose cowling */}
        <g>
          <path
            d="M 235,155 Q 278,76 410,36 L 450,30 L 490,36 Q 622,76 665,155 Z"
            fill="url(#nose-cowling-grad)"
            stroke="#0d131a"
            strokeWidth="2.5"
          />
          <path
            d="M 278,148 Q 315,82 418,44 L 450,39 L 482,44 Q 585,82 622,148 Z"
            fill="#46608a"
            opacity="0.34"
          />
          <line x1="450" y1="30" x2="450" y2="132" stroke="#182436" strokeWidth="2.4" opacity="0.7" />
          {/* Prominent dual upright black prongs at nose crest */}
          <rect x="433" y="8" width="6.5" height="27" rx="1.5" fill="#12171e" stroke="#2c3540" strokeWidth="1.2" />
          <rect x="460.5" y="8" width="6.5" height="27" rx="1.5" fill="#12171e" stroke="#2c3540" strokeWidth="1.2" />
          <rect x="428" y="30" width="44" height="7" rx="2" fill="#1a212b" />
        </g>

        {/* Left Shoulder Canted AoA Indexer Pod */}
        <g transform="translate(194, 42) rotate(-7)">
          <rect x="2" y="48" width="12" height="44" fill="#1c222b" stroke="#0c0f14" strokeWidth="1.8" />
          <rect x="-10" y="0" width="32" height="54" rx="3.5" fill="#1b2027" stroke="#0b0e12" strokeWidth="2.2" />
          <rect x="-4" y="6" width="20" height="42" rx="1.5" fill="#090c10" />
          <path d="M 1,18 L 6,11 L 11,18" fill="none" stroke={aoaSlow ? '#ef4444' : '#3b1c1c'} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="6" cy="27" r="3.8" fill="none" stroke={aoaOn ? '#f59e0b' : '#3d3018'} strokeWidth="2.6" />
          <path d="M 1,36 L 6,43 L 11,36" fill="none" stroke={aoaFast ? '#10b981' : '#18362a'} strokeWidth="2.6" strokeLinecap="round" />
        </g>

        {/* Right Shoulder Barrel Standby Whiskey Compass on angled dark stalk */}
        <g transform="translate(730, 74)">
          <rect x="-7" y="34" width="14" height="50" fill="#1b212a" stroke="#0b0e12" strokeWidth="1.8" />
          <rect x="-28" y="0" width="56" height="38" rx="12" fill="#1b2027" stroke="#0b0e12" strokeWidth="2.4" />
          <rect x="-20" y="8" width="40" height="22" rx="3" fill="#080b0f" stroke="#2d3748" strokeWidth="1.2" />
          <text
            x="0"
            y="23"
            fill="#e2e8f0"
            fontFamily="JetBrains Mono, monospace"
            fontSize="12.5"
            fontWeight="700"
            textAnchor="middle"
          >
            {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}°
          </text>
          <line x1="0" y1="8" x2="0" y2="30" stroke="#ef4444" strokeWidth="1.5" opacity="0.92" />
        </g>

        {/* Steeply Arched Black Tubular Glareshield Coaming merging down into side rails */}
        <path
          d="M 0,205 L 10,188 Q 108,118 242,108 Q 450,94 658,108 Q 792,118 890,188 L 900,205 Z"
          fill="#14181e"
          stroke="#090c10"
          strokeWidth="3.5"
        />
        <path
          d="M 16,194 Q 112,126 244,116 Q 450,102 656,116 Q 788,126 884,194"
          fill="none"
          stroke="#2f3844"
          strokeWidth="4"
        />

        {/* Master Warning / Caution brow lights tucked beneath top crown lip */}
        <rect
          x="394"
          y="124"
          width="32"
          height="11"
          rx="1.5"
          fill={criticalAlt || tunneling ? '#ef4444' : '#3a2222'}
        />
        <rect
          x="434"
          y="124"
          width="32"
          height="11"
          rx="1.5"
          fill={
            snapshot.activeRadio?.isFactor || snapshot.haalScanAgeSec > 12 || tunneling
              ? '#f59e0b'
              : '#38301d'
          }
        />
        <rect x="474" y="124" width="32" height="11" rx="1.5" fill="#1e2630" />

        {/* Sloped powder blue-grey CT-156 upper panel reveal beneath glareshield arch */}
        <path
          d="M 24,205 Q 124,148 256,142 L 644,142 Q 776,148 876,205 Z"
          fill="#7d98ab"
          stroke="#1b232c"
          strokeWidth="2"
        />
      </svg>

      {/* Main Powder Blue-Grey CT-156 Instrument Panel inside dark cockpit side walls with yellow/black sill accents */}
      <div className="pointer-events-auto relative w-full bg-[#12161c] px-1.5 sm:px-2.5 pt-0.5 pb-1.5 border-x-[6px] sm:border-x-[10px] border-[#0a0d11] shadow-[0_-12px_36px_rgba(0,0,0,0.68)]">
        {/* Left & Right subtle yellow/black hazard cockpit sill markings matching Freelook screenshot */}
        <div className="cockpit-sill-stripes absolute -left-[6px] sm:-left-[10px] bottom-2 w-[6px] sm:w-[8px] h-10 opacity-80 rounded-r-[1px]" />
        <div className="cockpit-sill-stripes absolute -right-[6px] sm:-right-[10px] bottom-2 w-[6px] sm:w-[8px] h-10 opacity-80 rounded-l-[1px]" />

        <div className="harvard-panel-plate rounded-t-md overflow-hidden">
          {/* Full Real 3-Column × 3-Row CT-156 Panel on ALL Viewports (Desktop, Landscape & Portrait Phone!) */}
          <div className="grid grid-cols-[minmax(0,1.02fr)_minmax(0,1.58fr)_minmax(0,1.05fr)] gap-1 sm:gap-1.5 lg:gap-2 p-1 sm:p-1.5 lg:p-2">
            {renderCommsCluster(false)}
            {renderFlightCluster(false)}
            {renderSystemsCluster(false)}
          </div>
        </div>
      </div>

      {/* Lower Cockpit Pedestal & Twin Curved Footwell Cutouts (matches Screenshot_20261229-181022.png) */}
      <svg
        viewBox="0 0 900 74"
        className="w-full h-auto block pointer-events-none freelook-footwell-svg"
      >
        {/* Dark lower skirt extending slightly out to merge with cockpit side tub */}
        <path
          d="M 0,0 L 900,0 L 900,74 L 0,74 Z"
          fill="#11151b"
        />
        {/* Subtle bottom trim bevel */}
        <line x1="0" y1="2" x2="900" y2="2" stroke="#252e39" strokeWidth="2" />

        {/* Left recessed arched rudder-pedal footwell cutout */}
        <path
          d="M 105,74 L 105,36 Q 112,12 215,10 Q 320,12 328,36 L 328,74 Z"
          fill="#2d3033"
          stroke="#090c10"
          strokeWidth="3"
        />
        <path
          d="M 122,74 L 122,42 Q 130,20 216,18 Q 304,20 312,42 L 312,74 Z"
          fill="#3f4144"
          opacity="0.72"
        />
        <path
          d="M 145,74 L 145,48 Q 156,30 216,28 Q 278,30 288,48 L 288,74 Z"
          fill="#1a1d21"
          opacity="0.75"
        />

        {/* Right recessed arched rudder-pedal footwell cutout */}
        <path
          d="M 572,74 L 572,36 Q 580,12 685,10 Q 788,12 795,36 L 795,74 Z"
          fill="#2d3033"
          stroke="#090c10"
          strokeWidth="3"
        />
        <path
          d="M 588,74 L 588,42 Q 596,20 684,18 Q 770,20 778,42 L 778,74 Z"
          fill="#3f4144"
          opacity="0.72"
        />
        <path
          d="M 612,74 L 612,48 Q 622,30 684,28 Q 744,30 755,48 L 755,74 Z"
          fill="#1a1d21"
          opacity="0.75"
        />

        {/* Centered control-column pedestal housing between footwells */}
        <path
          d="M 380,74 L 392,16 Q 450,8 508,16 L 520,74 Z"
          fill="#1c222a"
          stroke="#0a0d11"
          strokeWidth="2.5"
        />
        <rect x="422" y="28" width="56" height="46" rx="4" fill="#13171d" stroke="#2c3540" strokeWidth="1.5" />
        <line x1="450" y1="30" x2="450" y2="74" stroke="#252e38" strokeWidth="2" />
      </svg>
    </section>

    {/* Mobile Portrait Tap-to-Zoom Focus Lens (< md only) — sibling outside transform so fixed spans full phone width */}
    {mobileZoomActive && (
      <div className="md:hidden pointer-events-auto fixed inset-x-2 bottom-2 z-30 rounded-lg border-2 border-[#38BDF8] bg-[#2a3b49]/96 p-2 shadow-2xl">
        <div className="flex items-center justify-between mb-1.5 font-mono text-[10px]">
          <span className="text-[#edf2f7] font-bold tracking-[0.08em]">
            {fz === 'flight'
              ? 'PRIMARY FLIGHT / HAAL'
              : fz === 'comms'
                ? 'CLOCK / RADIO / GPS'
                : 'ENGINE & FUEL'}
          </span>
          <button
            type="button"
            onClick={() => onFocusZone('outside')}
            className="px-2 py-0.5 rounded bg-[#10b981]/25 border border-[#10b981] text-[#6ee7b7] font-bold flex items-center gap-1 cursor-pointer"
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
    </>
  );
}
