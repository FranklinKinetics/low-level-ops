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
  sizeClass = 'max-w-[60px] max-h-[60px]',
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
        onClick ? 'cursor-pointer hover:border-[#38BDF8]' : ''
      } ${checked ? 'ring-1 ring-[#10B981]/85' : caution ? 'ring-1 ring-[#F59E0B]' : ''}`}
    >
      <svg viewBox="0 0 64 64" className={`w-full h-full freelook-dial ${sizeClass}`}>
        <circle cx="32" cy="32" r="28" fill="#0b0f13" stroke="#334155" strokeWidth="1.5" />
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

function EadiGauge({
  pitchDeg,
  bankDeg,
  mini = false,
}: {
  pitchDeg: number;
  bankDeg: number;
  mini?: boolean;
}) {
  const pitchPx = Math.max(-18, Math.min(18, pitchDeg * 1.8));
  const clipId = mini ? 'stby-eadi-clip' : 'eadi-clip';
  return (
    <div
      className={`harvard-bezel rounded-md p-0.5 flex items-center justify-center ${
        mini ? 'w-7 h-7 sm:w-8 sm:h-8 rounded-full shrink-0' : 'aspect-square'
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
          <text x="40" y="13" fill="#e2e8f0" fontSize="6" fontFamily="JetBrains Mono, monospace" textAnchor="middle" fontWeight="700">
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

/** Vertical green Torque / Np tape bar matching the left side of the CT-156 EHSI stack. */
function TorqueTapeBar({ torquePct }: { torquePct: number }) {
  const pct = Math.max(0, Math.min(100, torquePct));
  return (
    <div className="harvard-bezel rounded-md p-1 flex flex-col items-center justify-between h-full min-h-[44px] w-full max-w-[54px] mx-auto">
      <span className="font-mono text-[6.5px] lg:text-[7.5px] font-bold text-[#94a3b8] leading-none">
        TQ%
      </span>
      <div className="flex-1 w-3.5 my-0.5 rounded-sm bg-[#090d11] border border-[#334155] relative overflow-hidden min-h-[26px]">
        <div
          className={`absolute inset-x-0 bottom-0 transition-all duration-150 ${
            pct > 92 ? 'bg-[#ef4444]' : pct > 80 ? 'bg-[#f59e0b]' : 'bg-[#10b981]'
          }`}
          style={{ height: `${pct}%` }}
        />
        <div className="absolute inset-x-0 h-px bg-[#fde68a]/80" style={{ bottom: '62%' }} />
      </div>
      <span className="font-mono text-[8px] font-bold text-[#6ee7b7] tabular-nums leading-none">
        {Math.round(pct)}
      </span>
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
  const kneeboardLocked = snapshot.kneeboardLockedRemainingSec > 0;

  // AoA indexer cues based on airspeed deviation from 240 kt
  const aoaFast = snapshot.iasKts > 250;
  const aoaSlow = snapshot.iasKts < 228;
  const aoaOn = !aoaFast && !aoaSlow;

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

  // ── Left Wing: Davtron M850 → Amber GPS/FMS → VHF 126.70 ──────────────
  const renderCommsCluster = (compact = false) => (
    <div
      id={compact ? 'mobile-cluster-comms' : 'cluster-comms'}
      onClick={() => handleClusterClick('comms')}
      className={`relative rounded-md p-1 flex flex-col justify-between gap-1 gaze-transition bg-[#5b7487]/65 border border-[#24303a] min-w-0 ${
        compact ? 'gaze-sharp w-full' : clusterBlurClass('comms')
      }`}
    >
      {/* Davtron M850 Chronometer */}
      <div className="harvard-bezel rounded px-1.5 py-1 flex items-center justify-between gap-1.5">
        <div className="min-w-0">
          <div className="font-mono text-[7.5px] tracking-[0.1em] text-[#94a3b8] truncate">DAVTRON M850</div>
          <div id="readout-timer" className="font-mono text-sm lg:text-base font-bold text-[#a7f3d0] tabular-nums leading-none">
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
          className={`px-1.5 py-1 rounded font-mono text-[9.5px] font-bold border cursor-pointer disabled:opacity-45 shrink-0 ${
            snapshot.gates.hack.status === 'done'
              ? 'border-[#10B981]/60 bg-[#10B981]/20 text-[#6EE7B7]'
              : 'border-[#F59E0B] bg-[#F59E0B] text-[#0B0E11] hazard-pulse'
          }`}
        >
          {snapshot.gates.hack.status === 'done' ? 'RUN ✓' : 'HACK'}
        </button>
      </div>

      {/* Amber GPS / FMS Unit (GS Check) */}
      <div className="harvard-bezel rounded px-1.5 py-1 flex flex-col gap-1">
        <div className="flex items-center justify-between font-mono text-[8.5px] lg:text-[9px] text-[#fbbf24] tabular-nums">
          <span id="readout-gs" className="font-bold">
            GS {Math.round(snapshot.groundSpeedKts)}
          </span>
          <span>D {Math.max(0, leg.distanceNm - snapshot.legDistanceNm).toFixed(1)}</span>
          <span>{formatSimTime(estRemSec)}</span>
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
            className="py-0.5 rounded bg-[#152d24] border border-[#10b981]/60 font-mono text-[8.5px] font-semibold text-[#6ee7b7] cursor-pointer disabled:opacity-40"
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
            className="py-0.5 rounded bg-[#132a3e] border border-[#38bdf8]/60 font-mono text-[8.5px] font-semibold text-[#7dd3fc] cursor-pointer disabled:opacity-40"
          >
            REV
          </button>
          <button
            id="btn-gs-fallback"
            type="button"
            disabled={gsDone}
            onClick={(e) => {
              e.stopPropagation();
              onCompleteGs('fallbackTiming');
            }}
            className={`py-0.5 rounded border font-mono text-[8.5px] font-bold cursor-pointer disabled:opacity-40 ${
              gsDenial
                ? 'bg-[#f59e0b] border-[#fde68a] text-[#0b0e11] hazard-pulse'
                : 'bg-[#2a2315] border-[#f59e0b]/60 text-[#fde68a]'
            }`}
          >
            TMG FB
          </button>
        </div>
      </div>

      {/* VHF 126.70 Radio Control Head (with subtle rotary knob accents matching Freelook) */}
      <div className="harvard-bezel rounded px-1.5 py-1 flex flex-col gap-1">
        <div className="flex items-center justify-between font-mono text-[8.5px] lg:text-[9px]">
          <span className="text-[#4ade80] font-bold flex items-center gap-1">
            <Radio className="w-2.5 h-2.5" />
            126.70
          </span>
          <span className={snapshot.activeRadio ? 'text-[#f59e0b] font-bold hazard-pulse' : 'text-[#64748b]'}>
            {snapshot.activeRadio ? 'RX ACT' : 'STBY'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span className="hidden lg:inline-block w-3 h-3 rounded-full bg-[#1e293b] border border-[#64748b] shrink-0" />
          <div className="grid grid-cols-3 gap-1 flex-1">
            <button
              id="btn-radio-ignore"
              type="button"
              disabled={!snapshot.activeRadio}
              onClick={(e) => {
                e.stopPropagation();
                onRespondRadio('ignored');
              }}
              className="py-0.5 rounded bg-[#1e293b] border border-[#334155] font-mono text-[8.5px] font-semibold text-[#cbd5e1] cursor-pointer disabled:opacity-40"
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
              className="py-0.5 rounded bg-[#132a3e] border border-[#38bdf8]/60 font-mono text-[8.5px] font-semibold text-[#7dd3fc] cursor-pointer"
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
              className="py-0.5 rounded bg-[#36270e] border border-[#f59e0b] font-mono text-[8.5px] font-bold text-[#fde68a] cursor-pointer disabled:opacity-40"
            >
              CONFL
            </button>
          </div>
          <span className="hidden lg:inline-block w-3 h-3 rounded-full bg-[#1e293b] border border-[#64748b] shrink-0" />
        </div>
      </div>

      {!compact && fz !== 'comms' && (
        <span className="absolute top-0.5 left-1 px-1 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[7.5px] font-bold text-[#EDF2F7] tracking-[0.06em] pointer-events-none">
          [C] CLK/RAD
        </span>
      )}
    </div>
  );

  // ── Center Flight Core: Exact Freelook T-Stack (EADI over EHSI + TQ bar + Stby Ball) ──
  const renderFlightCluster = (compact = false) => (
    <div
      id={compact ? 'mobile-cluster-flight' : 'cluster-flight'}
      onClick={() => handleClusterClick('flight')}
      className={`relative rounded-md p-1 flex flex-col justify-between gap-1 gaze-transition bg-[#5b7487]/65 border border-[#24303a] min-w-0 ${
        compact ? 'gaze-sharp w-full' : clusterBlurClass('flight')
      }`}
    >
      {/* Row 1: ASI | Large EADI | Baro ALT */}
      <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)_minmax(0,0.85fr)] gap-1 items-center">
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
      </div>

      {/* Row 2: Vertical Torque Tape | Large EHSI | VSI */}
      <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)_minmax(0,0.85fr)] gap-1 items-center">
        <TorqueTapeBar torquePct={snapshot.torquePct} />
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

      {/* Row 3: Compact Pedestal with Mini Standby Attitude Ball + HDG/XTK + HAA SET */}
      <div className="flex items-center justify-between gap-1.5 px-1 py-0.5 rounded bg-[#0c1116]/75 border border-[#24303a] font-mono text-[8.5px] lg:text-[9px]">
        <EadiGauge pitchDeg={snapshot.pitchDeg} bankDeg={snapshot.bankDeg} mini />
        <span id="readout-hdg" className="text-[#e2e8f0] tabular-nums truncate">
          {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}° · XTK{' '}
          {Math.abs(snapshot.crossTrackNm).toFixed(1)}
          {snapshot.crossTrackNm >= 0 ? 'R' : 'L'}
        </span>
        <button
          id="btn-gate-haa"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTriggerHaa();
          }}
          className={`px-1.5 py-0.5 rounded border font-mono text-[8.5px] font-bold cursor-pointer shrink-0 ${
            snapshot.gates.haa.status === 'done'
              ? 'border-[#10B981]/60 bg-[#10B981]/20 text-[#6EE7B7]'
              : 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE68A]'
          }`}
        >
          {snapshot.gates.haa.status === 'done' ? 'HAAL ✓' : 'HAA SET'}
        </button>
      </div>

      {!compact && fz !== 'flight' && (
        <span className="absolute top-0.5 left-1 px-1 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[7.5px] font-bold text-[#EDF2F7] tracking-[0.06em] pointer-events-none">
          [F] FLIGHT
        </span>
      )}
    </div>
  );

  // ── Right Wing: 2×2 Analog Engine/Fuel Dials + Recessed Caution Matrix ──
  const renderSystemsCluster = (compact = false) => (
    <div
      id={compact ? 'mobile-cluster-systems' : 'cluster-systems'}
      onClick={() => handleClusterClick('systems')}
      className={`relative rounded-md p-1 flex flex-col justify-between gap-1 gaze-transition bg-[#5b7487]/65 border border-[#24303a] min-w-0 ${
        compact ? 'gaze-sharp w-full' : clusterBlurClass('systems')
      }`}
    >
      {/* Top 2×2 bright green-arc engine/fuel dials matching right side of Freelook */}
      <div className="grid grid-cols-2 gap-1">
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
          sizeClass="max-w-[54px] max-h-[54px]"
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
          sizeClass="max-w-[54px] max-h-[54px]"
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
          sizeClass="max-w-[54px] max-h-[54px]"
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
          sizeClass="max-w-[54px] max-h-[54px]"
        />
      </div>

      {/* Recessed Caution Advisory Matrix + Triage Buttons */}
      <div className="harvard-bezel rounded p-1 flex flex-col gap-1 font-mono text-[8px]">
        <div className="grid grid-cols-2 gap-0.5 text-center">
          <span
            className={`px-1 py-0.5 rounded border font-bold ${
              snapshot.systems.oilPressure.status === 'caution'
                ? 'border-[#F59E0B] bg-[#F59E0B]/28 text-[#FDE68A]'
                : 'border-[#1e293b] bg-[#0b0f13] text-[#475569]'
            }`}
          >
            OIL PX
          </span>
          <span
            className={`px-1 py-0.5 rounded border font-bold ${
              snapshot.haalScanAgeSec > 12
                ? 'border-[#EF4444] bg-[#EF4444]/28 text-[#FCA5A5]'
                : 'border-[#1e293b] bg-[#0b0f13] text-[#475569]'
            }`}
          >
            HAAL
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            id="btn-ops-compress"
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
            id="btn-ops-full"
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

      {!compact && fz !== 'systems' && (
        <span className="absolute top-0.5 left-1 px-1 py-0.5 rounded bg-[#0B0E11]/85 font-mono text-[7.5px] font-bold text-[#EDF2F7] tracking-[0.06em] pointer-events-none">
          [Y] ENG/FUEL
        </span>
      )}
    </div>
  );

  return (
    <section
      aria-label="CT-156 Harvard II Freelook Cockpit"
      className="freelook-cockpit-shell absolute bottom-0 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none select-none safe-pb"
    >
      {/* Fused Freelook Top Shroud SVG: Dark-blue nose cowling + dual prongs + AoA pod + Barrel Whiskey Compass + Arched Black Glareshield */}
      <svg
        viewBox="0 0 900 132"
        className="w-full h-auto block -mb-[2px] pointer-events-none drop-shadow-[0_-4px_12px_rgba(0,0,0,0.45)]"
      >
        {/* Curved dark-blue CT-156 nose cowling protruding from top center */}
        <g>
          <path
            d="M 285,96 Q 305,40 450,30 Q 595,40 615,96 Z"
            fill="#2b3e5e"
            stroke="#0f151c"
            strokeWidth="2.5"
          />
          {/* Subtle upper fuselage highlight */}
          <path
            d="M 328,88 Q 350,46 450,38 Q 550,46 572,88 Z"
            fill="#384e73"
            opacity="0.72"
          />
          {/* Center fuselage spine crease */}
          <line x1="450" y1="30" x2="450" y2="78" stroke="#182538" strokeWidth="2.2" opacity="0.7" />
          {/* Dual upright black prongs on nose crest (matching Freelook screenshot) */}
          <rect x="434" y="13" width="6" height="22" rx="1.5" fill="#141920" stroke="#2c3540" strokeWidth="1" />
          <rect x="460" y="13" width="6" height="22" rx="1.5" fill="#141920" stroke="#2c3540" strokeWidth="1" />
          <rect x="431" y="30" width="38" height="6" rx="1.5" fill="#1c232d" />
        </g>

        {/* Left Shoulder AoA Indexer Pod (slightly canted on curve) */}
        <g transform="translate(206, 20) rotate(-6)">
          <rect x="0" y="42" width="12" height="26" fill="#1c222b" stroke="#0c0f14" strokeWidth="1.5" />
          <rect x="-8" y="0" width="28" height="48" rx="3" fill="#1b2027" stroke="#0b0e12" strokeWidth="2" />
          <rect x="-3" y="5" width="18" height="38" rx="1.5" fill="#090c10" />
          <path d="M 2,16 L 6,10 L 10,16" fill="none" stroke={aoaSlow ? '#ef4444' : '#3b1c1c'} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="6" cy="24" r="3.4" fill="none" stroke={aoaOn ? '#f59e0b' : '#3d3018'} strokeWidth="2.4" />
          <path d="M 2,32 L 6,38 L 10,32" fill="none" stroke={aoaFast ? '#10b981' : '#18362a'} strokeWidth="2.4" strokeLinecap="round" />
        </g>

        {/* Right Shoulder Barrel Standby Whiskey Compass on stalk */}
        <g transform="translate(692, 24)">
          <rect x="-7" y="34" width="14" height="36" fill="#1b212a" stroke="#0b0e12" strokeWidth="1.5" />
          <rect x="-26" y="4" width="52" height="34" rx="11" fill="#1b2027" stroke="#0b0e12" strokeWidth="2.2" />
          <rect x="-18" y="11" width="36" height="20" rx="3" fill="#080b0f" stroke="#2d3748" strokeWidth="1" />
          <text
            x="0"
            y="25"
            fill="#e2e8f0"
            fontFamily="JetBrains Mono, monospace"
            fontSize="11.5"
            fontWeight="700"
            textAnchor="middle"
          >
            {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}°
          </text>
          <line x1="0" y1="11" x2="0" y2="31" stroke="#ef4444" strokeWidth="1.4" opacity="0.9" />
        </g>

        {/* Bold Arched Black Tubular Glareshield Coaming merging seamlessly into panel side walls */}
        <path
          d="M 4,132 L 16,120 Q 112,72 248,66 Q 450,56 652,66 Q 788,72 884,120 L 896,132 Z"
          fill="#14181e"
          stroke="#0a0d11"
          strokeWidth="3"
        />
        <path
          d="M 20,124 Q 118,78 248,72 Q 450,62 652,72 Q 782,78 880,124"
          fill="none"
          stroke="#2d3540"
          strokeWidth="3.5"
        />

        {/* Master Warning / Master Caution brow annunciators under crown lip */}
        <rect
          x="398"
          y="78"
          width="30"
          height="10"
          rx="1.5"
          fill={criticalAlt || tunneling ? '#ef4444' : '#3a2222'}
        />
        <rect
          x="435"
          y="78"
          width="30"
          height="10"
          rx="1.5"
          fill={
            snapshot.activeRadio?.isFactor || snapshot.haalScanAgeSec > 12 || tunneling
              ? '#f59e0b'
              : '#38301d'
          }
        />
        <rect x="472" y="78" width="30" height="10" rx="1.5" fill="#1e2630" />

        {/* Powder blue-grey top curve reveal inside glareshield arch */}
        <path
          d="M 28,132 Q 124,96 252,92 L 648,92 Q 776,96 872,132 Z"
          fill="#7d98ab"
          stroke="#1b232c"
          strokeWidth="1.5"
        />
      </svg>

      {/* Main Powder Blue-Grey CT-156 Instrument Panel inside dark cockpit side walls */}
      <div className="pointer-events-auto w-full bg-[#14181e] px-1.5 sm:px-2.5 pt-0.5 pb-1 border-x-[6px] border-[#0f1318] shadow-[0_-12px_36px_rgba(0,0,0,0.65)]">
        <div className="harvard-panel-plate rounded-t-md">
          {/* Desktop / Landscape (>= md): Full 3-column Freelook CT-156 layout */}
          <div className="hidden md:grid grid-cols-[minmax(0,1.02fr)_minmax(0,1.58fr)_minmax(0,1.05fr)] gap-1.5 lg:gap-2 p-1.5 lg:p-2">
            {renderCommsCluster(false)}
            {renderFlightCluster(false)}
            {renderSystemsCluster(false)}
          </div>

          {/* Mobile Portrait (< md): Recognizable blurred 3-column Freelook preview OR tapped zoomed cluster */}
          <div className="md:hidden flex flex-col">
            {fz !== 'outside' && fz !== 'map' ? (
              <div className="p-2 bg-[#4a6274]">
                <div className="flex items-center justify-between mb-1.5 font-mono text-[10px]">
                  <span className="text-[#edf2f7] font-bold tracking-[0.08em]">
                    {fz === 'flight'
                      ? 'PRIMARY FLIGHT'
                      : fz === 'comms'
                        ? 'CLOCK / RADIO / GPS'
                        : 'ENGINE & FUEL'}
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
            ) : (
              <div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,0.95fr)] gap-1 p-1 max-h-[116px] overflow-hidden">
                <div
                  onClick={() => handleClusterClick('comms')}
                  className="gaze-fuzzy cursor-pointer flex flex-col gap-0.5 rounded bg-[#0c1116]/70 p-1"
                >
                  <div className="h-5 rounded bg-[#0b0f13] border border-[#334155]" />
                  <div className="h-6 rounded bg-[#2a2315] border border-[#f59e0b]/40" />
                  <div className="h-6 rounded bg-[#0b0f13] border border-[#334155]" />
                </div>
                <div
                  onClick={() => handleClusterClick('flight')}
                  className="gaze-fuzzy cursor-pointer grid grid-cols-3 gap-0.5 rounded bg-[#0c1116]/70 p-1"
                >
                  <div className="rounded-full bg-[#0b0f13] border border-[#334155] aspect-square" />
                  <div className="rounded bg-[#2374b5] border border-[#334155] aspect-square" />
                  <div className="rounded-full bg-[#0b0f13] border border-[#334155] aspect-square" />
                  <div className="rounded bg-[#10b981]/50 border border-[#334155] aspect-square" />
                  <div className="rounded bg-[#070b0f] border border-[#38bdf8]/40 aspect-square" />
                  <div className="rounded-full bg-[#0b0f13] border border-[#334155] aspect-square" />
                </div>
                <div
                  onClick={() => handleClusterClick('systems')}
                  className="gaze-fuzzy cursor-pointer grid grid-cols-2 gap-0.5 rounded bg-[#0c1116]/70 p-1"
                >
                  <div className="rounded-full bg-[#0b0f13] border border-[#10b981]/50 aspect-square" />
                  <div className="rounded-full bg-[#0b0f13] border border-[#10b981]/50 aspect-square" />
                  <div className="rounded-full bg-[#0b0f13] border border-[#10b981]/50 aspect-square" />
                  <div className="rounded-full bg-[#0b0f13] border border-[#10b981]/50 aspect-square" />
                </div>
              </div>
            )}

            {/* Compact 4-button mobile thumb bar */}
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#14181e]">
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
                  className={`min-h-[40px] rounded border font-mono text-[9.5px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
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
        </div>
      </div>
    </section>
  );
}
