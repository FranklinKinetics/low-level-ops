import { Check, Radio, Zap } from 'lucide-react';
import { angleDiffDeg, formatSimTime } from '../engine/ScoringEngine';
import type { FocusZone, GaugeKey, RadioAction, SimSnapshot } from '../engine/types';

interface HarvardPanelProps {
  snapshot: SimSnapshot;
  lookYawDeg?: number;
  lookPitchDeg?: number;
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
  sizeClass = 'max-w-[60px] max-h-[60px]',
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
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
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
      className={`harvard-bezel flex flex-col items-center justify-center relative select-none aspect-square p-0.5 ${
        mini ? 'w-5 h-5 sm:w-7 sm:h-7 rounded-full shrink-0' : 'rounded-full'
      } ${onClick ? 'cursor-pointer hover:border-[#38BDF8]' : ''} ${
        checked ? 'ring-1 ring-[#10B981]/85' : caution ? 'ring-1 ring-[#F59E0B]' : ''
      }`}
    >
      <svg viewBox="0 0 64 64" className={`w-full h-full freelook-dial ${mini ? '' : sizeClass}`}>
        <circle cx="32" cy="32" r="29" fill="#090d11" stroke="#334155" strokeWidth="1.5" />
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
        <span className="absolute top-0 right-0 w-3 h-3 rounded-full bg-[#10B981] text-[#05140d] flex items-center justify-center">
          <Check className="w-2 h-2 stroke-[3]" />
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
      id={mini ? undefined : 'gauge-eadi'}
      className={`harvard-bezel p-0.5 flex items-center justify-center ${
        mini ? 'w-6 h-6 sm:w-8 sm:h-8 rounded-full shrink-0' : 'rounded-[5px] freelook-mfd-box shrink-0 mx-auto'
      }`}
    >
      <svg
        viewBox="0 0 80 80"
        className="w-full h-full"
      >
        <defs>
          <clipPath id={clipId}>
            {mini ? <circle cx="40" cy="40" r="34" /> : <rect x="4" y="4" width="72" height="72" rx="5" />}
          </clipPath>
        </defs>
        {mini ? (
          <circle cx="40" cy="40" r="35" fill="#0d1117" stroke="#475569" strokeWidth="2.5" />
        ) : (
          <rect x="4" y="4" width="72" height="72" rx="5" fill="#0d1117" stroke="#334155" strokeWidth="1.5" />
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
    <div
      id="gauge-ehsi"
      className="harvard-bezel rounded-[5px] p-0.5 flex items-center justify-center freelook-mfd-box shrink-0 mx-auto"
    >
      <svg viewBox="0 0 80 80" className="w-full h-full">
        <rect x="4" y="4" width="72" height="72" rx="5" fill="#070b0f" stroke="#334155" strokeWidth="1.5" />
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
    <div className="flex flex-col items-center gap-[1.5px] h-full min-h-[36px] justify-between flex-1">
      <span className="font-mono text-[6px] sm:text-[6.5px] font-bold text-[#94a3b8] leading-none">
        {label}
      </span>
      <div className="flex flex-col-reverse gap-[1.5px] flex-1 justify-start w-full max-w-[9px]">
        {Array.from({ length: segCount }, (_, i) => {
          const on = i < lit;
          const color = i >= 9 ? 'bg-[#ef4444]' : i >= 8 ? 'bg-[#f59e0b]' : 'bg-[#22c55e]';
          return <div key={i} className={`h-[3px] w-full rounded-[1px] ${on ? color : 'bg-[#121920]'}`} />;
        })}
      </div>
    </div>
  );

  return (
    <div className="harvard-bezel rounded-[4px] px-0.5 sm:px-1 py-1 flex items-center justify-center gap-1 sm:gap-1.5 h-full w-full max-w-[44px] sm:max-w-[52px] mx-auto">
      {renderCol('TQ', tqLit)}
      {renderCol('NP', npLit)}
    </div>
  );
}

/**
 * Seamless trapezoidal CT-156 Harvard II cockpit matching Screenshot_20261229-161410.png
 * & Screenshot_20261229-181022.png. Clicking anywhere on the blurred panel unblurs the
 * exact identical cockpit right in place (desktop and mobile — zero popup modals!).
 */
export function HarvardPanel({
  snapshot,
  lookYawDeg = 0,
  lookPitchDeg = 0,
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
  const isCockpitFocused = fz === 'flight' || fz === 'comms' || fz === 'systems';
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

  const focusIfNeeded = (zone: FocusZone) => {
    if (fz !== zone) {
      onFocusZone(zone);
    }
  };

  const cautionTiles: Array<{ lbl: string; sev: 'off' | 'amber' | 'red' }> = [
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

  const txPx = -lookYawDeg * 3.8;
  const tyPx = lookPitchDeg * 2.6;

  return (
    <section
      aria-label="CT-156 Harvard II Freelook Cockpit"
      className="freelook-cockpit-shell absolute bottom-0 left-1/2 z-20 flex flex-col items-center pointer-events-none select-none safe-pb will-change-transform"
      style={{
        transform: `translate3d(calc(-50% + ${txPx.toFixed(1)}px), ${tyPx.toFixed(1)}px, 0)`,
        transition: 'transform 70ms linear',
      }}
    >
      {/* Top Nose Cowling + AoA Pod + Barrel Whiskey Compass + Flat Crown Coaming */}
      <svg
        viewBox="0 0 900 128"
        className="w-full h-auto block pointer-events-none freelook-shroud-svg -mb-[2px]"
      >
        <defs>
          <linearGradient id="nose-cowling-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e2d47" />
            <stop offset="40%" stopColor="#2d4264" />
            <stop offset="100%" stopColor="#3b537a" />
          </linearGradient>
        </defs>

        {/* Subtle vertical prop-blur sheen straight ahead */}
        <line x1="450" y1="0" x2="450" y2="26" stroke="#cbd5e1" strokeWidth="2" opacity="0.22" />

        {/* Sleek tapered dark-blue CT-156 nose cowling */}
        <g>
          <path
            d="M 278,128 Q 315,62 418,30 L 450,24 L 482,30 Q 585,62 622,128 Z"
            fill="url(#nose-cowling-grad)"
            stroke="#0d131a"
            strokeWidth="2.5"
          />
          <path
            d="M 318,122 Q 350,68 424,38 L 450,34 L 476,38 Q 550,68 582,122 Z"
            fill="#46608a"
            opacity="0.34"
          />
          <line x1="450" y1="24" x2="450" y2="104" stroke="#182436" strokeWidth="2.2" opacity="0.72" />
          {/* Dual upright black prongs at nose crest */}
          <rect x="434" y="6" width="6" height="22" rx="1.5" fill="#12171e" stroke="#2c3540" strokeWidth="1.2" />
          <rect x="460" y="6" width="6" height="22" rx="1.5" fill="#12171e" stroke="#2c3540" strokeWidth="1.2" />
          <rect x="429" y="24" width="42" height="6" rx="1.5" fill="#1a212b" />
        </g>

        {/* Left canted AoA Indexer pod perched directly on left glareshield shoulder */}
        <g transform="translate(232, 36) rotate(-7)">
          <rect x="2" y="42" width="11" height="32" fill="#1c222b" stroke="#0c0f14" strokeWidth="1.6" />
          <rect x="-9" y="0" width="29" height="48" rx="3" fill="#1b2027" stroke="#0b0e12" strokeWidth="2" />
          <rect x="-4" y="5" width="19" height="38" rx="1.5" fill="#090c10" />
          <path d="M 1,16 L 5.5,10 L 10,16" fill="none" stroke={aoaSlow ? '#ef4444' : '#3b1c1c'} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="5.5" cy="24" r="3.4" fill="none" stroke={aoaOn ? '#f59e0b' : '#3d3018'} strokeWidth="2.4" />
          <path d="M 1,32 L 5.5,38 L 10,32" fill="none" stroke={aoaFast ? '#10b981' : '#18362a'} strokeWidth="2.4" strokeLinecap="round" />
        </g>

        {/* Right stalk-mounted Barrel Standby Whiskey Compass */}
        <g transform="translate(684, 58)">
          <rect x="-6" y="30" width="12" height="38" fill="#1b212a" stroke="#0b0e12" strokeWidth="1.6" />
          <rect x="-25" y="0" width="50" height="34" rx="10" fill="#1b2027" stroke="#0b0e12" strokeWidth="2.2" />
          <rect x="-18" y="7" width="36" height="20" rx="2.5" fill="#080b0f" stroke="#2d3748" strokeWidth="1.1" />
          <text
            x="0"
            y="21"
            fill="#e2e8f0"
            fontFamily="JetBrains Mono, monospace"
            fontSize="11.5"
            fontWeight="700"
            textAnchor="middle"
          >
            {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}°
          </text>
          <line x1="0" y1="7" x2="0" y2="27" stroke="#ef4444" strokeWidth="1.4" opacity="0.92" />
        </g>

        {/* Flat top horizontal bar of the black tubular glareshield coaming */}
        <path
          d="M 218,128 Q 240,104 286,98 L 614,98 Q 660,104 682,128 Z"
          fill="#14181e"
          stroke="#0a0d11"
          strokeWidth="2.5"
        />
        <path
          d="M 232,122 Q 252,108 288,103 L 612,103 Q 648,108 668,122"
          fill="none"
          stroke="#2f3844"
          strokeWidth="3"
        />

        {/* Master Warning / Caution brow lights */}
        <rect x="402" y="109" width="26" height="9" rx="1.5" fill={criticalAlt || tunneling ? '#ef4444' : '#3a2222'} />
        <rect
          x="437"
          y="109"
          width="26"
          height="9"
          rx="1.5"
          fill={snapshot.activeRadio?.isFactor || snapshot.haalScanAgeSec > 12 || tunneling ? '#f59e0b' : '#38301d'}
        />
        <rect x="472" y="109" width="26" height="9" rx="1.5" fill="#1e2630" />
      </svg>

      {/* Seamless Trapezoidal Powder Blue-Grey CT-156 Instrument Panel Body */}
      <div
        id="harvard-panel-body"
        className="pointer-events-auto relative w-full"
      >
        {/* Background SVG: 45° sloped black tubular glareshield shoulders + continuous seamless slate-blue metal plate.
            Upper-left & upper-right triangles stay 100% transparent so real prairie & canopy bow show behind them! */}
        <svg
          viewBox="0 0 900 540"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <linearGradient id="ct156-plate-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#869cad" />
              <stop offset="52%" stopColor="#73899b" />
              <stop offset="100%" stopColor="#637a8c" />
            </linearGradient>
          </defs>

          {/* Outer black tubular coaming + 45° sloped shoulders */}
          <path
            d="M 218,0 L 682,0 L 882,175 L 866,540 L 34,540 L 18,175 Z"
            fill="#14181e"
            stroke="#090c10"
            strokeWidth="4"
          />
          {/* Subtle bevel highlight along outer shoulder edge */}
          <path
            d="M 218,2 L 18,175 L 34,538 M 682,2 L 882,175 L 866,538"
            fill="none"
            stroke="#2f3844"
            strokeWidth="3.5"
          />
          {/* Continuous seamless powder slate-blue-grey aluminum plate */}
          <path
            d="M 232,12 L 668,12 L 860,182 L 846,532 L 54,532 L 40,182 Z"
            fill="url(#ct156-plate-grad)"
            stroke="#1b232c"
            strokeWidth="2.5"
          />
          {/* Left & right subtle yellow/black sill hazard stripe accents */}
          <rect x="41" y="458" width="9" height="58" fill="#d4a72c" opacity="0.88" />
          <path d="M 41,468 L 50,460 M 41,482 L 50,474 M 41,496 L 50,488 M 41,510 L 50,502" stroke="#11151b" strokeWidth="4" />
          <rect x="850" y="458" width="9" height="58" fill="#d4a72c" opacity="0.88" />
          <path d="M 850,468 L 859,460 M 850,482 L 859,474 M 850,496 L 859,488 M 850,510 L 859,502" stroke="#11151b" strokeWidth="4" />
        </svg>

        {/* Foreground Live Instruments — ENTIRE panel blurs/unblurs identically in place! */}
        <div
          id="harvard-panel-instruments"
          onClick={() => !isCockpitFocused && onFocusZone('flight')}
          className={`relative z-10 w-full flex flex-col gap-1 sm:gap-1.5 px-4 sm:px-7 pt-2 pb-2 gaze-transition ${
            isCockpitFocused ? 'gaze-sharp' : 'gaze-fuzzy cursor-pointer'
          }`}
        >
          {/* Row 1 — Narrow Top Crown directly beneath flat glareshield bar: ASI | EADI | ALT */}
          <div
            id="cluster-flight-top"
            onClick={(e) => {
              e.stopPropagation();
              focusIfNeeded('flight');
            }}
            className="w-[62%] sm:w-[58%] mx-auto grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1 sm:gap-1.5 items-center"
          >
            <AnalogDial
              id="readout-ias-dial"
              label="KTS"
              value={snapshot.iasKts}
              min={120}
              max={300}
              displayText={`${Math.round(snapshot.iasKts)}`}
              subText="IAS"
              ticks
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

          {/* Row 2 — Full-Width Middle Panel directly beneath 45° sloped shoulders */}
          <div className="grid grid-cols-[minmax(0,0.92fr)_minmax(0,1.76fr)_minmax(0,0.92fr)] sm:grid-cols-[minmax(0,0.96fr)_minmax(0,1.68fr)_minmax(0,0.96fr)] gap-1 sm:gap-2 items-stretch">
            {/* Left Wing: Davtron M850 Chronometer + Amber GPS/FMS Display */}
            <div
              id="cluster-comms"
              onClick={(e) => {
                e.stopPropagation();
                focusIfNeeded('comms');
              }}
              className="flex flex-col justify-between gap-1 min-w-0 cursor-pointer"
            >
              {/* Davtron M850 */}
              <div className="harvard-bezel rounded-[4px] px-1.5 py-1 flex items-center justify-between gap-1">
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-[6px] sm:text-[7px] tracking-[0.08em] text-[#94a3b8]">
                      M850
                    </span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        snapshot.gates.hack.status === 'done' ? 'bg-[#10b981]' : 'bg-[#f59e0b]'
                      }`}
                    />
                  </div>
                  <div
                    id="readout-timer"
                    className={`font-mono text-[10px] sm:text-sm font-bold tabular-nums leading-none ${
                      snapshot.legSimTime < 0 ? 'text-[#fbbf24]' : 'text-[#a7f3d0]'
                    }`}
                  >
                    {snapshot.legSimTime < 0
                      ? `T-${String(Math.ceil(-snapshot.legSimTime)).padStart(2, '0')}`
                      : formatSimTime(snapshot.legSimTime)}
                  </div>
                </div>
                <button
                  id="btn-davtron-hack"
                  type="button"
                  disabled={snapshot.gates.hack.status === 'done'}
                  onClick={(e) => {
                    e.stopPropagation();
                    focusIfNeeded('comms');
                    onTriggerHack();
                  }}
                  className={`px-1 sm:px-1.5 py-0.5 rounded-[3px] font-mono text-[7px] sm:text-[8.5px] font-bold border cursor-pointer disabled:opacity-45 shrink-0 ${
                    snapshot.gates.hack.status === 'done'
                      ? 'border-[#10B981]/60 bg-[#0d1f18] text-[#6EE7B7]'
                      : 'border-[#F59E0B] bg-[#33240a] text-[#FDE68A] hazard-pulse'
                  }`}
                >
                  {snapshot.gates.hack.status === 'done' ? 'RUN✓' : 'HACK'}
                </button>
              </div>

              {/* Amber GPS / FMS Display */}
              <div className="harvard-bezel rounded-[4px] px-1.5 py-1 flex flex-col justify-between gap-1 flex-1">
                <div className="flex items-center justify-between font-mono text-[6.5px] sm:text-[8px] text-[#fbbf24] tabular-nums">
                  <span id="readout-gs" className="font-bold">
                    GS {Math.round(snapshot.groundSpeedKts)}
                  </span>
                  <span>D {Math.max(0, leg.distanceNm - snapshot.legDistanceNm).toFixed(1)}</span>
                  <span className="hidden sm:inline">{formatSimTime(estRemSec)}</span>
                </div>
                <div className="grid grid-cols-3 gap-0.5 sm:gap-1">
                  <button
                    id="btn-gs-visual"
                    type="button"
                    disabled={gsDone}
                    onClick={(e) => {
                      e.stopPropagation();
                      focusIfNeeded('comms');
                      onCompleteGs('visual');
                    }}
                    className="py-0.5 rounded-[2px] bg-[#141a20] border border-[#3a4754] hover:border-[#10b981] font-mono text-[6.5px] sm:text-[8px] font-semibold text-[#6ee7b7] cursor-pointer disabled:opacity-40"
                  >
                    {gsDone ? 'GS✓' : 'CHK'}
                  </button>
                  <button
                    id="btn-gs-revise"
                    type="button"
                    disabled={gsDone}
                    onClick={(e) => {
                      e.stopPropagation();
                      focusIfNeeded('comms');
                      onCompleteGs('reviseEta');
                    }}
                    className="py-0.5 rounded-[2px] bg-[#141a20] border border-[#3a4754] hover:border-[#38bdf8] font-mono text-[6.5px] sm:text-[8px] font-semibold text-[#7dd3fc] cursor-pointer disabled:opacity-40"
                  >
                    REV
                  </button>
                  <button
                    id="btn-gs-fallback"
                    type="button"
                    disabled={gsDone}
                    onClick={(e) => {
                      e.stopPropagation();
                      focusIfNeeded('comms');
                      onCompleteGs('fallbackTiming');
                    }}
                    className={`py-0.5 rounded-[2px] border font-mono text-[6.5px] sm:text-[8px] font-bold cursor-pointer disabled:opacity-40 ${
                      gsDenial
                        ? 'bg-[#33240a] border-[#fde68a] text-[#fde68a] hazard-pulse'
                        : 'bg-[#141a20] border-[#3a4754] text-[#fcd34d]'
                    }`}
                  >
                    FB
                  </button>
                </div>
              </div>
            </div>

            {/* Center Core: Dual Vertical Green LED Columns | Large EHSI | VSI */}
            <div
              id="cluster-flight"
              onClick={(e) => {
                e.stopPropagation();
                focusIfNeeded('flight');
              }}
              className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1 sm:gap-1.5 items-center min-w-0 cursor-pointer"
            >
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

            {/* Right Wing: 2×2 Green-Arc Analog Engine/Fuel Dials */}
            <div
              id="cluster-systems"
              onClick={(e) => {
                e.stopPropagation();
                focusIfNeeded('systems');
              }}
              className="grid grid-cols-2 gap-1 items-center min-w-0 cursor-pointer"
            >
              <AnalogDial
                id="btn-gauge-fuel"
                label="FUEL"
                value={snapshot.systems.fuel.value}
                min={200}
                max={800}
                displayText={`${snapshot.systems.fuel.value}`}
                subText="LB"
                checked={snapshot.systems.fuel.checked}
                caution={snapshot.systems.fuel.status === 'caution'}
                onClick={(e) => {
                  e.stopPropagation();
                  focusIfNeeded('systems');
                  onCheckGauge('fuel');
                }}
                sizeClass="max-w-[50px] max-h-[50px]"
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
                onClick={(e) => {
                  e.stopPropagation();
                  focusIfNeeded('systems');
                  onCheckGauge('engineTemp');
                }}
                sizeClass="max-w-[50px] max-h-[50px]"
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
                onClick={(e) => {
                  e.stopPropagation();
                  focusIfNeeded('systems');
                  onCheckGauge('hydraulics');
                }}
                sizeClass="max-w-[50px] max-h-[50px]"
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
                onClick={(e) => {
                  e.stopPropagation();
                  focusIfNeeded('systems');
                  onCheckGauge('oilPressure');
                }}
                sizeClass="max-w-[50px] max-h-[50px]"
              />
            </div>
          </div>

          {/* Row 3 — Lower Panel: VHF 126.7 | Mini Stby ASI + Attitude Ball + Mini ALT + HAA | 4×3 Caution Matrix + FUEL/OPS */}
          <div className="w-[96%] mx-auto grid grid-cols-[minmax(0,0.92fr)_minmax(0,1.76fr)_minmax(0,0.92fr)] sm:grid-cols-[minmax(0,0.96fr)_minmax(0,1.68fr)_minmax(0,0.96fr)] gap-1 sm:gap-2 items-center">
            {/* Left Lower: VHF 126.70 Radio Control Head */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                focusIfNeeded('comms');
              }}
              className="harvard-bezel rounded-[4px] px-1.5 py-1 flex flex-col gap-0.5 cursor-pointer"
            >
              <div className="flex items-center justify-between font-mono text-[6.5px] sm:text-[8px]">
                <span className="text-[#4ade80] font-bold flex items-center gap-0.5">
                  <Radio className="w-2.5 h-2.5" />
                  126.7
                </span>
                <span className={snapshot.activeRadio ? 'text-[#f59e0b] font-bold hazard-pulse' : 'text-[#64748b]'}>
                  {snapshot.activeRadio ? 'RX' : 'STBY'}
                </span>
              </div>
              <div className="flex items-center gap-0.5 sm:gap-1">
                <span className="hidden lg:inline-block w-2.5 h-2.5 rounded-full bg-[#1e293b] border border-[#64748b] shrink-0" />
                <div className="grid grid-cols-3 gap-0.5 flex-1">
                  <button
                    id="btn-radio-ignore"
                    type="button"
                    disabled={!snapshot.activeRadio}
                    onClick={(e) => {
                      e.stopPropagation();
                      focusIfNeeded('comms');
                      onRespondRadio('ignored');
                    }}
                    className="py-0.5 rounded-[2px] bg-[#141a20] border border-[#3a4754] font-mono text-[6.5px] sm:text-[7.5px] font-semibold text-[#cbd5e1] cursor-pointer disabled:opacity-40"
                  >
                    IGN
                  </button>
                  <button
                    id="btn-radio-position"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      focusIfNeeded('comms');
                      onRespondRadio('position');
                    }}
                    className="py-0.5 rounded-[2px] bg-[#141a20] border border-[#3a4754] hover:border-[#38bdf8] font-mono text-[6.5px] sm:text-[7.5px] font-semibold text-[#7dd3fc] cursor-pointer"
                  >
                    POS
                  </button>
                  <button
                    id="btn-radio-conflict"
                    type="button"
                    disabled={!snapshot.activeRadio}
                    onClick={(e) => {
                      e.stopPropagation();
                      focusIfNeeded('comms');
                      onRespondRadio('conflict');
                    }}
                    className="py-0.5 rounded-[2px] bg-[#141a20] border border-[#f59e0b]/80 font-mono text-[6.5px] sm:text-[7.5px] font-bold text-[#fde68a] cursor-pointer disabled:opacity-40"
                  >
                    CNF
                  </button>
                </div>
                <span className="hidden lg:inline-block w-2.5 h-2.5 rounded-full bg-[#1e293b] border border-[#64748b] shrink-0" />
              </div>
            </div>

            {/* Center Lower: Mini Stby ASI | Circular Attitude Ball | Mini Stby ALT + HDG/XTK + HAA */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                focusIfNeeded('flight');
              }}
              className="flex items-center justify-between gap-1 px-1 py-0.5 rounded-[4px] bg-[#0b1015]/82 border border-[#2c353f] font-mono text-[7px] sm:text-[8.5px] cursor-pointer"
            >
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
                <EadiGauge pitchDeg={snapshot.pitchDeg} bankDeg={snapshot.bankDeg} mini />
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
              <span id="readout-hdg" className="text-[#e2e8f0] text-[7.5px] tabular-nums whitespace-nowrap hidden lg:inline">
                {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}°{' '}
                {Math.abs(snapshot.crossTrackNm).toFixed(1)}
                {snapshot.crossTrackNm >= 0 ? 'R' : 'L'}
              </span>
              <button
                id="btn-gate-haa"
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  focusIfNeeded('flight');
                  onTriggerHaa();
                }}
                className={`px-1 sm:px-1.5 py-0.5 rounded-[2px] border font-mono text-[6.5px] sm:text-[8px] font-bold cursor-pointer shrink-0 ${
                  snapshot.gates.haa.status === 'done'
                    ? 'border-[#10B981]/70 bg-[#0d1f18] text-[#6EE7B7]'
                    : 'border-[#F59E0B] bg-[#2a200a] text-[#FDE68A]'
                }`}
              >
                {snapshot.gates.haa.status === 'done' ? 'HAAL✓' : 'HAA'}
              </button>
            </div>

            {/* Right Lower: 4×3 Recessed Caution Matrix + Sleek Dark Bezel FUEL/OPS Switches */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                focusIfNeeded('systems');
              }}
              className="harvard-bezel rounded-[4px] p-1 flex flex-col gap-0.5 font-mono cursor-pointer"
            >
              <div className="grid grid-cols-4 gap-[2px] text-center">
                {cautionTiles.map((tl) => (
                  <span
                    key={tl.lbl}
                    className={`px-0.5 py-[1.5px] rounded-[1.5px] border text-[4.8px] sm:text-[5.8px] font-bold leading-none truncate ${
                      tl.sev === 'red'
                        ? 'border-[#ef4444] bg-[#ef4444]/35 text-[#fecaca]'
                        : tl.sev === 'amber'
                          ? 'border-[#f59e0b] bg-[#f59e0b]/30 text-[#fde68a]'
                          : 'border-[#1e293b] bg-[#0a0f14] text-[#3f4b58]'
                    }`}
                  >
                    {tl.lbl}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1 text-[6.5px] sm:text-[7.5px]">
                <button
                  id="btn-ops-compress"
                  type="button"
                  disabled={opsDone}
                  onClick={(e) => {
                    e.stopPropagation();
                    focusIfNeeded('systems');
                    onCompleteOps('compressFuel');
                  }}
                  className="py-0.5 rounded-[2px] border border-[#3a4754] hover:border-[#38bdf8] bg-[#141a20] text-[#7dd3fc] font-bold flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-40"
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
                    focusIfNeeded('systems');
                    onCompleteOps('full');
                  }}
                  className="py-0.5 rounded-[2px] border border-[#3a4754] hover:border-[#10b981] bg-[#141a20] text-[#6ee7b7] font-bold cursor-pointer disabled:opacity-40"
                >
                  OPS {checkedCount}/4
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Lower Dark Pedestal & Twin Curved Footwell Cutouts */}
      <svg
        viewBox="0 0 900 72"
        className="w-[93%] mx-auto h-auto block pointer-events-none freelook-footwell-svg"
      >
        <path d="M 0,0 L 900,0 L 900,72 L 0,72 Z" fill="#11151b" />
        <line x1="0" y1="2" x2="900" y2="2" stroke="#252e39" strokeWidth="2" />

        {/* Left recessed arched rudder-pedal footwell */}
        <path
          d="M 102,72 L 102,34 Q 110,12 214,10 Q 320,12 328,34 L 328,72 Z"
          fill="#2d3033"
          stroke="#090c10"
          strokeWidth="3"
        />
        <path
          d="M 120,72 L 120,40 Q 128,19 214,17 Q 302,19 310,40 L 310,72 Z"
          fill="#3f4144"
          opacity="0.72"
        />
        <path
          d="M 144,72 L 144,46 Q 155,28 214,26 Q 276,28 286,46 L 286,72 Z"
          fill="#1a1d21"
          opacity="0.75"
        />

        {/* Right recessed arched rudder-pedal footwell */}
        <path
          d="M 572,72 L 572,34 Q 580,12 686,10 Q 790,12 798,34 L 798,72 Z"
          fill="#2d3033"
          stroke="#090c10"
          strokeWidth="3"
        />
        <path
          d="M 590,72 L 590,40 Q 598,19 686,17 Q 772,19 780,40 L 780,72 Z"
          fill="#3f4144"
          opacity="0.72"
        />
        <path
          d="M 614,72 L 614,46 Q 624,28 686,26 Q 745,28 756,46 L 756,72 Z"
          fill="#1a1d21"
          opacity="0.75"
        />

        {/* Centered control-column pedestal housing */}
        <path
          d="M 380,72 L 392,16 Q 450,8 508,16 L 520,72 Z"
          fill="#1c222a"
          stroke="#0a0d11"
          strokeWidth="2.5"
        />
        <rect x="422" y="28" width="56" height="44" rx="4" fill="#13171d" stroke="#2c3540" strokeWidth="1.5" />
        <line x1="450" y1="30" x2="450" y2="72" stroke="#252e38" strokeWidth="2" />
      </svg>
    </section>
  );
}
