import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Info,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { formatSimTime } from '../engine/ScoringEngine';
import type { DebriefReport, DifficultyMode } from '../engine/types';
import { DebriefGantt } from './DebriefGantt';
import { DebriefTrackMap } from './DebriefTrackMap';

interface DebriefScreenProps {
  report: DebriefReport;
  onRetry: () => void;
  onEscalate: (nextDiff: DifficultyMode) => void;
  onReturnBriefing: () => void;
}

const NEXT_DIFF: Record<DifficultyMode, DifficultyMode | null> = {
  crawl: 'walk',
  walk: 'run',
  run: null,
};

export function DebriefScreen({
  report,
  onRetry,
  onEscalate,
  onReturnBriefing,
}: DebriefScreenProps) {
  const nextDifficulty = NEXT_DIFF[report.difficulty];
  const gradeColor =
    report.grade === 'CHECKRIDE PASS'
      ? 'text-[#10B981] border-[#10B981]/60 bg-[#10B981]/10'
      : report.grade === 'PROFICIENT'
        ? 'text-[#38BDF8] border-[#38BDF8]/60 bg-[#38BDF8]/10'
        : report.grade === 'MARGINAL'
          ? 'text-[#F59E0B] border-[#F59E0B]/60 bg-[#F59E0B]/10'
          : 'text-[#EF4444] border-[#EF4444]/60 bg-[#EF4444]/10';

  return (
    <div id="debrief-screen" className="min-h-screen bg-[#0B0E11] text-[#EDF2F7] flex flex-col">
      {/* Header */}
      <header className="h-12 border-b border-[#26313E] bg-[#0E1318] px-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Compass className="w-4 h-4 text-[#38BDF8]" />
          <span className="font-mono text-sm font-semibold tracking-[0.14em]">
            POST-RUN DEBRIEF
          </span>
          <span className="text-[#334155]">|</span>
          <span className="font-mono text-[11px] text-[#94A3B8]">
            {report.routeName} · {report.difficulty.toUpperCase()} ·{' '}
            {report.altitudeMode === 'visual' ? 'VISUAL / MSL' : 'RADALT AID'} ·{' '}
            {report.timeCompression}× · {formatSimTime(report.totalDurationSec)}
          </span>
        </div>
        <button
          id="btn-return-briefing"
          type="button"
          onClick={onReturnBriefing}
          className="avionics-btn px-3 py-1 rounded font-mono text-[11px] text-[#CBD5E1] cursor-pointer"
        >
          Pre-Flight Briefing
        </button>
      </header>

      <main className="max-w-6xl w-full mx-auto px-5 py-6 flex flex-col gap-5">
        {/* Top Score & Action Row */}
        <section className="avionics-panel rounded-md p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="text-center pr-4 border-r border-[#26313E]">
              <div className="font-mono text-4xl font-bold tabular-nums text-[#EDF2F7] leading-none">
                {report.overallScore}
              </div>
              <div className="font-mono text-[10px] text-[#64748B] tracking-[0.1em] mt-1">
                SCORE / 100
              </div>
            </div>
            <div>
              <div
                className={`inline-block font-mono text-xs font-bold tracking-[0.1em] px-2.5 py-0.5 rounded border ${gradeColor}`}
              >
                {report.grade}
              </div>
              <div className="font-mono text-[11px] text-[#94A3B8] mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  AVIATE <strong className="text-[#EDF2F7]">{report.aviateScore}</strong>
                </span>
                <span>
                  NAVIGATE <strong className="text-[#EDF2F7]">{report.navigateScore}</strong>
                </span>
                <span>
                  COMM <strong className="text-[#EDF2F7]">{report.communicateScore}</strong>
                </span>
                <span>
                  HOUSEKEEPING <strong className="text-[#EDF2F7]">{report.housekeepingScore}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              id="btn-retry-sortie"
              type="button"
              onClick={onRetry}
              className="avionics-btn px-4 py-2 rounded font-mono text-xs font-semibold text-[#EDF2F7] flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              RETRY SCENARIO
            </button>
            {nextDifficulty && (
              <button
                id="btn-escalate-difficulty"
                type="button"
                onClick={() => onEscalate(nextDifficulty)}
                className="px-4 py-2 rounded bg-[#38BDF8] text-[#071119] hover:bg-[#56CAF9] font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                ESCALATE TO {nextDifficulty.toUpperCase()}
                <ArrowUpRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>

        {/* Core Metrics Grid */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="avionics-panel rounded-md p-3.5">
            <div className="font-mono text-[10px] tracking-[0.1em] text-[#94A3B8]">
              HAAL DISCIPLINE
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[#10B981] mt-1">
              {report.haalDisciplinePct}%
            </div>
            <div className="font-mono text-[10.5px] text-[#94A3B8] mt-1 tabular-nums">
              Alt {report.altitudeSafePct}% · Spd {report.speedSafePct}% · Trk {report.headingSafePct}%
            </div>
            <div className="font-mono text-[10px] text-[#64748B] mt-0.5 tabular-nums">
              Longest scan gap: {report.longestHaalGapSec}s
            </div>
          </div>

          <div className="avionics-panel rounded-md p-3.5">
            <div className="font-mono text-[10px] tracking-[0.1em] text-[#94A3B8]">
              AVG RECOVERY TIME
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[#38BDF8] mt-1">
              {report.avgRecoveryTimeSec !== null ? `${report.avgRecoveryTimeSec}s` : '—'}
            </div>
            <div className="font-mono text-[10.5px] text-[#94A3B8] mt-1">
              Disruption → HAAL → Resume
            </div>
            <div className="font-mono text-[10px] text-[#64748B] mt-0.5 tabular-nums">
              Max heads-down stare: {report.maxHeadsDownStareSec}s
            </div>
          </div>

          <div className="avionics-panel rounded-md p-3.5">
            <div className="font-mono text-[10px] tracking-[0.1em] text-[#94A3B8]">
              GATE INTEGRITY
            </div>
            <div className="font-mono text-sm font-bold text-[#EDF2F7] mt-1.5 space-y-0.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#10B981]">On-Time</span>
                <span>{report.gateCounts.onTime}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#38BDF8]">Triaged / Fallback</span>
                <span>{report.gateCounts.smartCompressed}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#F59E0B]">Late</span>
                <span>{report.gateCounts.late}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#EF4444]">Missed</span>
                <span>{report.gateCounts.missed}</span>
              </div>
            </div>
          </div>

          <div className="avionics-panel rounded-md p-3.5">
            <div className="font-mono text-[10px] tracking-[0.1em] text-[#94A3B8]">
              TRIAGE &amp; DISCIPLINE
            </div>
            <div className="font-mono text-sm font-bold mt-1.5 space-y-0.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#38BDF8]">Triage Bonus</span>
                <span className="text-[#38BDF8]">+{report.triageBonusPts}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#EF4444]">Penalties</span>
                <span className="text-[#EF4444]">-{report.penaltyPts}</span>
              </div>
              <div className="flex justify-between text-[#94A3B8]">
                <span>Hazards Spotted</span>
                <span>
                  {report.hazardStats.acknowledged}/{report.hazardStats.total}
                </span>
              </div>
              <div className="flex justify-between text-[#94A3B8]">
                <span>126.7 Factor OK</span>
                <span>
                  {report.radioStats.factorHandled}/
                  {report.radioStats.factorHandled + report.radioStats.factorMissed}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* After-Action Track Comparison Map (Canadian VNC) */}
        <DebriefTrackMap report={report} />

        {/* Leg Timeline Gantt Charts */}
        <section className="space-y-3">
          {report.legs.map((leg) => (
            <DebriefGantt key={leg.legNumber} leg={leg} telemetry={report.telemetry} />
          ))}
        </section>

        {/* Timestamped Coaching Callouts */}
        <section className="avionics-panel rounded-md p-4">
          <h2 className="font-mono text-xs font-bold tracking-[0.12em] text-[#94A3B8] mb-3">
            INSTRUCTOR COACHING CALLOUTS
          </h2>
          <div className="space-y-2">
            {report.coachingCallouts.map((c, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 bg-[#0E1318] border border-[#222C38] rounded p-3"
              >
                {c.severity === 'good' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                ) : c.severity === 'critical' ? (
                  <ShieldAlert className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                ) : c.severity === 'caution' ? (
                  <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#181F27] text-[#38BDF8] tabular-nums">
                      {c.timestamp}
                    </span>
                    <span className="text-sm font-semibold text-[#EDF2F7]">{c.title}</span>
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">{c.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
