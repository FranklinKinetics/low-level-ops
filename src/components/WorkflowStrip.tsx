import { Radio, Zap } from 'lucide-react';
import { angleDiffDeg } from '../engine/ScoringEngine';
import type { RadioAction, SimSnapshot } from '../engine/types';

interface WorkflowStripProps {
  snapshot: SimSnapshot;
  onCompleteOpsCompress: () => void;
  onRespondRadio: (action: Exclude<RadioAction, 'none'>) => void;
}

/**
 * Passive, non-clickable phase cue docked top-left below TopBar.
 * Tells the pilot what cockpit action is coming up so they click the real
 * 3D instrument (Clock, RMU, GPS, TRQ/ITT/NP) or open the VFR Map [M].
 * HAA and HAAL are silent pilot habits and never produce a prompt here.
 */
export function WorkflowStrip({
  snapshot,
  onCompleteOpsCompress,
  onRespondRadio,
}: WorkflowStripProps) {
  if (snapshot.focusZone === 'map' || snapshot.mapStudyRemainingSec > 0) return null;

  const g = snapshot.gates;
  const gsDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'gsCheck';
  const tpDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'tpSmall';
  const preIp = snapshot.legNumber === 1 && !snapshot.ipCrossed && snapshot.legSimTime < 0;
  const t = snapshot.legSimTime;

  let cueText: string | null = null;
  let accent = 'border-[#38BDF8]/70 bg-[#0B1E2D]/88 text-[#BAE6FD]';
  let showFuelOnly = false;

  if (g.hack.status !== 'done') {
    if (preIp && t < -2) {
      cueText = `HACK COMING UP (T-${Math.ceil(-t)}s) · CLICK CLOCK`;
    } else {
      cueText = 'HACK NOW · CLICK CLOCK';
    }
    accent = 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]';
  } else if (
    snapshot.legNumber === 2 &&
    g.fiveT.status !== 'done' &&
    Math.abs(angleDiffDeg(snapshot.headingDeg, snapshot.plannedTrackDeg)) > 15
  ) {
    cueText = `TP1 · TURN TO ${String(snapshot.plannedTrackDeg).padStart(3, '0')}°`;
    accent = 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]';
  } else if (g.fiveT.status !== 'done') {
    const stabilized =
      snapshot.fiveT.turn && snapshot.fiveT.throttle;
    cueText = stabilized
      ? '5T · CLICK RMU (126.7)'
      : '5T · STABILIZE & CLICK RMU';
    accent = 'border-[#38BDF8]/70 bg-[#0B1E2D]/88 text-[#BAE6FD]';
  } else if (g.gsCheck.status !== 'done' && g.gsCheck.status !== 'fallback' && t >= 68) {
    if (gsDenial) {
      cueText = 'GS OBSCURED · CLICK GPS (TIMING FB)';
      accent = 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]';
    } else {
      cueText =
        t < 80
          ? 'GS CHECK COMING UP · CLICK GPS'
          : 'GS CHECK DUE · CLICK GPS';
      accent = 'border-[#38BDF8]/70 bg-[#0B1E2D]/88 text-[#BAE6FD]';
    }
  } else if (
    g.opsCheck.status !== 'done' &&
    g.opsCheck.status !== 'compressed' &&
    (g.gsCheck.status === 'done' || g.gsCheck.status === 'fallback' || t >= 100)
  ) {
    cueText = 'OPS CHECK DUE · CLICK TRQ / ITT / NP';
    accent = 'border-[#38BDF8]/70 bg-[#0B1E2D]/88 text-[#BAE6FD]';
    showFuelOnly = true;
  } else if (g.tpBrief.status !== 'done' && g.tpBrief.status !== 'fallback' && t >= 125) {
    if (tpDenial) {
      cueText = 'TP SMALL WASHED OUT · BIG+MED ON MAP [M]';
      accent = 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]';
    } else {
      cueText = 'TP COMING UP · CHECK VFR MAP [M]';
      accent = 'border-[#10B981]/80 bg-[#0C2B22]/90 text-[#A7F3D0]';
    }
  } else if (g.nextLegPrep.status !== 'done' && snapshot.legNumber === 1 && t >= 140) {
    cueText = 'NEXT LEG PREP · STUDY LEG 2 ON MAP [M]';
    accent = 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]';
  }

  if (!cueText && !snapshot.activeRadio) return null;

  return (
    <div
      id="workflow-strip"
      className="absolute top-2.5 left-2.5 z-[23] flex flex-wrap items-center gap-1.5 pointer-events-none max-w-[82vw]"
    >
      {cueText && (
        <div
          id="workflow-cue"
          className={`px-2.5 py-1 rounded border font-mono text-[10px] font-bold tracking-[0.04em] shadow-lg backdrop-blur-sm pointer-events-none tabular-nums ${accent}`}
        >
          {cueText}
        </div>
      )}

      {showFuelOnly && (
        <button
          id="btn-workflow-fuel-only"
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onCompleteOpsCompress();
          }}
          className="pointer-events-auto px-2 py-1 rounded border border-[#F59E0B]/80 bg-[#2D2108]/90 text-[#FDE68A] hover:bg-[#3e2d0b] font-mono text-[9.5px] font-bold flex items-center gap-1 shadow-lg cursor-pointer backdrop-blur-sm"
        >
          <Zap className="w-2.5 h-2.5" />
          FUEL ONLY
        </button>
      )}

      {/* Inline 126.7 Response Buttons — ONLY visible while a radio call is active */}
      {snapshot.activeRadio && (
        <div
          id="workflow-radio-quick"
          className="pointer-events-auto flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#F59E0B]/80 bg-[#1B1406]/92 shadow-lg backdrop-blur-sm font-mono text-[9.5px]"
        >
          <Radio className="w-3 h-3 text-[#F59E0B] shrink-0" />
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRespondRadio('ignored');
            }}
            className="px-1.5 py-0.5 rounded bg-[#0B0E11] border border-[#334155] text-[#CBD5E1] font-bold cursor-pointer"
          >
            IGN
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRespondRadio('position');
            }}
            className="px-1.5 py-0.5 rounded bg-[#0B0E11] border border-[#38BDF8]/70 text-[#7DD3FC] font-bold cursor-pointer"
          >
            POS
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRespondRadio('conflict');
            }}
            className="px-1.5 py-0.5 rounded bg-[#33240A] border border-[#F59E0B] text-[#FDE68A] font-bold cursor-pointer"
          >
            CNF
          </button>
        </div>
      )}
    </div>
  );
}
