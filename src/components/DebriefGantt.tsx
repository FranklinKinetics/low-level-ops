import { formatSimTime } from '../engine/ScoringEngine';
import type { CompletedLegSummary, GateId, TelemetrySample } from '../engine/types';
import { GATE_LABELS } from '../engine/types';

interface DebriefGanttProps {
  leg: CompletedLegSummary;
  telemetry: TelemetrySample[];
}

const GANTT_GATES: Exclude<GateId, 'haal'>[] = [
  'hack',
  'haa',
  'fiveT',
  'gsCheck',
  'opsCheck',
  'tpBrief',
  'nextLegPrep',
];

export function DebriefGantt({ leg, telemetry }: DebriefGanttProps) {
  const maxTime = Math.max(180, Math.ceil(leg.durationSec / 10) * 10);
  const labelW = 92;
  const chartW = 780;
  const totalW = labelW + chartW + 24;
  const rowH = 26;
  const headerH = 28;
  const disruptionRowY = headerH + GANTT_GATES.length * rowH + 6;
  const altChartY = disruptionRowY + 32;
  const altChartH = 64;
  const totalH = altChartY + altChartH + 14;

  const toX = (sec: number) => labelW + (Math.max(0, Math.min(maxTime, sec)) / maxTime) * chartW;
  const toAltY = (agl: number) => {
    const clamped = Math.max(250, Math.min(750, agl));
    return altChartY + altChartH - ((clamped - 250) / 500) * altChartH;
  };
  const legSamples = telemetry.filter((s) => s.leg === leg.legNumber);
  const altPolyline = legSamples
    .map((s) => `${toX(s.legTime).toFixed(1)},${toAltY(s.altitudeFt).toFixed(1)}`)
    .join(' ');

  // Merge contiguous HAAL excursion ranges
  const excursionRanges: Array<{ start: number; end: number; critical: boolean }> = [];
  let current: { start: number; end: number; critical: boolean } | null = null;
  for (const s of legSamples) {
    const isExc = s.inAltitudeExcursion || s.inCriticalAltitude;
    if (isExc) {
      if (!current) {
        current = { start: s.legTime, end: s.legTime + 0.6, critical: s.inCriticalAltitude };
      } else {
        current.end = s.legTime + 0.6;
        if (s.inCriticalAltitude) current.critical = true;
      }
    } else if (current) {
      excursionRanges.push(current);
      current = null;
    }
  }
  if (current) excursionRanges.push(current);

  const ticks = [0, 30, 60, 90, 120, 150, 180].filter((t) => t <= maxTime);

  return (
    <div className="avionics-panel rounded-md p-3 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h3 className="font-mono text-xs font-bold tracking-[0.1em] text-[#EDF2F7]">
          LEG {leg.legNumber} TIMELINE GANTT ({formatSimTime(leg.durationSec)} · {leg.distanceNm.toFixed(1)} NM)
        </h3>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-[#94A3B8]">
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-2 rounded-sm bg-[#38BDF8]/25 border border-[#38BDF8]/40 inline-block" />
            Ideal Window
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] inline-block" />
            On Time
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8] inline-block" />
            Smart Triage / Fallback
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] inline-block" />
            Late / Disruption
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-2 rounded-sm bg-[#EF4444]/30 inline-block" />
            HAAL Excursion
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${totalW} ${totalH}`}
        className="w-full min-w-[660px] h-auto block font-mono"
        role="img"
        aria-label={`Leg ${leg.legNumber} execution timeline Gantt chart`}
      >
        {/* Background grid */}
        <rect x={labelW} y={headerH} width={chartW} height={GANTT_GATES.length * rowH} fill="#0B0E11" rx={3} />

        {/* Red HAAL Excursion overlay bands */}
        {excursionRanges.map((r, idx) => (
          <rect
            key={`exc-${idx}`}
            x={toX(r.start)}
            y={headerH}
            width={Math.max(2, toX(r.end) - toX(r.start))}
            height={GANTT_GATES.length * rowH}
            fill={r.critical ? 'rgba(239, 68, 68, 0.28)' : 'rgba(239, 68, 68, 0.14)'}
          >
            <title>
              HAAL altitude excursion {formatSimTime(r.start)}–{formatSimTime(r.end)}
              {r.critical ? ' (CRITICAL <350\')' : ''}
            </title>
          </rect>
        ))}

        {/* Vertical time ticks */}
        {ticks.map((t) => (
          <g key={`tick-${t}`}>
            <line
              x1={toX(t)}
              y1={headerH}
              x2={toX(t)}
              y2={disruptionRowY + 20}
              stroke="#1E293B"
              strokeWidth={1}
              strokeDasharray={t % 60 === 0 ? undefined : '3 3'}
            />
            <text
              x={toX(t)}
              y={headerH - 9}
              fill="#64748B"
              fontSize={10}
              textAnchor="middle"
            >
              {formatSimTime(t)}
            </text>
          </g>
        ))}

        {/* Gate rows */}
        {GANTT_GATES.map((gid, idx) => {
          const y = headerH + idx * rowH;
          const g = leg.gates[gid];
          const midY = y + rowH / 2;
          const markerColor =
            g.status === 'compressed' || g.status === 'fallback'
              ? '#38BDF8'
              : g.status === 'done'
                ? g.onTime
                  ? '#10B981'
                  : '#F59E0B'
                : '#EF4444';

          return (
            <g key={gid}>
              <line x1={labelW} y1={y + rowH} x2={labelW + chartW} y2={y + rowH} stroke="#161E28" strokeWidth={1} />
              <text x={labelW - 10} y={midY + 3.5} fill="#CBD5E1" fontSize={10.5} textAnchor="end">
                {GATE_LABELS[gid]}
              </text>

              {/* Ideal window band */}
              <rect
                x={toX(g.idealStart)}
                y={y + 5}
                width={Math.max(4, toX(g.idealEnd) - toX(g.idealStart))}
                height={rowH - 10}
                fill="rgba(56, 189, 248, 0.16)"
                stroke="rgba(56, 189, 248, 0.4)"
                strokeWidth={1}
                rx={2}
              />

              {/* Actual execution marker */}
              {g.completedAt !== null ? (
                <g>
                  <circle cx={toX(g.completedAt)} cy={midY} r={5.5} fill={markerColor} stroke="#0B0E11" strokeWidth={1.5}>
                    <title>
                      {GATE_LABELS[gid]}: {g.status.toUpperCase()} at {formatSimTime(g.completedAt)}
                    </title>
                  </circle>
                  <text
                    x={Math.min(labelW + chartW - 22, toX(g.completedAt) + 9)}
                    y={midY + 3}
                    fill={markerColor}
                    fontSize={9}
                    fontWeight={600}
                  >
                    {formatSimTime(g.completedAt)}
                    {g.status === 'compressed' ? ' (TRIAGE)' : g.status === 'fallback' ? ' (FB)' : ''}
                  </text>
                </g>
              ) : (
                <text
                  x={toX((g.idealStart + g.idealEnd) / 2)}
                  y={midY + 3}
                  fill="#EF4444"
                  fontSize={9}
                  fontWeight={700}
                  textAnchor="middle"
                >
                  MISSED
                </text>
              )}
            </g>
          );
        })}

        {/* Disruption overlay row */}
        <text x={labelW - 10} y={disruptionRowY + 13} fill="#F59E0B" fontSize={10} fontWeight={600} textAnchor="end">
          DISRUPTIONS
        </text>
        <rect
          x={labelW}
          y={disruptionRowY}
          width={chartW}
          height={20}
          fill="#141921"
          stroke="#26313E"
          rx={2}
        />
        {leg.disruptions.map((d) => {
          const x = toX(d.startedLegTime);
          const color =
            d.kind === 'hazard' ? '#EF4444' : d.kind === 'visualDenial' ? '#F59E0B' : '#38BDF8';
          return (
            <g key={d.id}>
              <line x1={x} y1={headerH} x2={x} y2={disruptionRowY} stroke={color} strokeOpacity={0.35} strokeDasharray="2 3" />
              <polygon
                points={`${x},${disruptionRowY + 3} ${x + 6},${disruptionRowY + 10} ${x},${disruptionRowY + 17} ${x - 6},${disruptionRowY + 10}`}
                fill={color}
                stroke="#0B0E11"
                strokeWidth={1}
              >
                <title>
                  {formatSimTime(d.startedLegTime)} — {d.label}
                  {d.recoverySec !== null ? ` (recovered in ${d.recoverySec}s)` : ''}
                </title>
              </polygon>
            </g>
          );
        })}

        {/* Actual AGL Altitude Profile reveal */}
        <text x={labelW - 10} y={altChartY + 26} fill="#38BDF8" fontSize={10} fontWeight={600} textAnchor="end">
          ACTUAL AGL
        </text>
        <text x={labelW - 10} y={altChartY + 39} fill="#64748B" fontSize={8.5} textAnchor="end">
          (250&apos;–750&apos;)
        </text>
        <rect
          x={labelW}
          y={altChartY}
          width={chartW}
          height={altChartH}
          fill="#0B0E11"
          stroke="#26313E"
          rx={2}
        />
        {/* Safe 450-550' AGL emerald band */}
        <rect
          x={labelW}
          y={toAltY(550)}
          width={chartW}
          height={toAltY(450) - toAltY(550)}
          fill="rgba(16, 185, 129, 0.16)"
        />
        {/* 500' center line */}
        <line
          x1={labelW}
          y1={toAltY(500)}
          x2={labelW + chartW}
          y2={toAltY(500)}
          stroke="#10B981"
          strokeOpacity={0.45}
          strokeWidth={1}
        />
        {/* Caution 600' / 425' */}
        <line
          x1={labelW}
          y1={toAltY(600)}
          x2={labelW + chartW}
          y2={toAltY(600)}
          stroke="#F59E0B"
          strokeOpacity={0.35}
          strokeDasharray="3 3"
        />
        <line
          x1={labelW}
          y1={toAltY(425)}
          x2={labelW + chartW}
          y2={toAltY(425)}
          stroke="#F59E0B"
          strokeOpacity={0.35}
          strokeDasharray="3 3"
        />
        {/* Critical 350' line */}
        <line
          x1={labelW}
          y1={toAltY(350)}
          x2={labelW + chartW}
          y2={toAltY(350)}
          stroke="#EF4444"
          strokeOpacity={0.55}
          strokeDasharray="4 3"
        />
        {/* Right-edge elevation labels */}
        <text x={labelW + chartW - 4} y={toAltY(600) - 2} fill="#F59E0B" fontSize={8} textAnchor="end">
          600&apos;
        </text>
        <text x={labelW + chartW - 4} y={toAltY(500) + 3} fill="#10B981" fontSize={8} textAnchor="end">
          500&apos;
        </text>
        <text x={labelW + chartW - 4} y={toAltY(350) + 8} fill="#EF4444" fontSize={8} textAnchor="end">
          350&apos;
        </text>
        {legSamples.length > 1 && (
          <polyline
            fill="none"
            stroke="#38BDF8"
            strokeWidth={2}
            strokeLinejoin="round"
            points={altPolyline}
          />
        )}
      </svg>
    </div>
  );
}
