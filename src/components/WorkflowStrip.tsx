import { CheckCircle2, Radio, Zap } from 'lucide-react';
import type { RadioAction, SimSnapshot } from '../engine/types';

interface WorkflowStripProps {
  snapshot: SimSnapshot;
  onTriggerHack: () => void;
  onTriggerHaa: () => void;
  onAdvanceFiveT: () => void;
  onCompleteGs: (mode: 'visual' | 'reviseEta' | 'fallbackTiming') => void;
  onCompleteOpsCompress: () => void;
  onOpenSystems: () => void;
  onOpenMap: () => void;
  onAdvanceTp: (fallback?: boolean) => void;
  onAdvanceNextLeg: () => void;
  onRespondRadio: (action: Exclude<RadioAction, 'none'>) => void;
}

/**
 * Minimal, single-pill sequential workflow prompt docked top-left below TopBar.
 * Guides students cleanly through the next active gate (1 -> 8) without hunting
 * around scattered cockpit switches, while preserving direct panel switches & PTT.
 */
export function WorkflowStrip({
  snapshot,
  onTriggerHack,
  onTriggerHaa,
  onAdvanceFiveT,
  onCompleteGs,
  onCompleteOpsCompress,
  onOpenSystems,
  onOpenMap,
  onAdvanceTp,
  onAdvanceNextLeg,
  onRespondRadio,
}: WorkflowStripProps) {
  if (snapshot.focusZone === 'map') return null;

  const g = snapshot.gates;
  const gsDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'gsCheck';
  const tpDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'tpSmall';
  const preIp = snapshot.legNumber === 1 && !snapshot.ipCrossed && snapshot.legSimTime < 0;

  let badge = 'DONE';
  let label = 'HOLD HAAL → TP';
  let hotkey = '';
  let accent = 'border-[#10B981]/60 bg-[#0C2B22]/86 text-[#A7F3D0]';
  let action: (() => void) | null = null;
  let secondary: { label: string; onClick: () => void; className?: string } | null = null;

  if (g.hack.status !== 'done') {
    badge = preIp ? `T-${Math.ceil(-snapshot.legSimTime)}` : '1';
    label = preIp ? 'HACK AT IP' : 'HACK NOW';
    hotkey = '[1]';
    accent = 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]';
    action = onTriggerHack;
  } else if (g.haa.status !== 'done') {
    badge = '2';
    label = 'HAA CHECK';
    hotkey = '[2]';
    accent = 'border-[#38BDF8] bg-[#0B1E2D]/90 text-[#BAE6FD]';
    action = onTriggerHaa;
  } else if (g.fiveT.status !== 'done') {
    const order = [
      ['time', 'TIME'],
      ['turn', 'TURN'],
      ['track', 'TRACK'],
      ['throttle', 'THROTTLE'],
      ['talk', 'TALK'],
    ] as const;
    const nextItem = order.find(([k]) => !snapshot.fiveT[k]);
    const doneCount = order.filter(([k]) => snapshot.fiveT[k]).length;
    badge = '3';
    label = `5T: ${nextItem ? nextItem[1] : 'DONE'} (${doneCount}/5)`;
    hotkey = '[3]';
    accent = 'border-[#38BDF8] bg-[#0B1E2D]/90 text-[#BAE6FD]';
    action = onAdvanceFiveT;
  } else if (g.gsCheck.status !== 'done' && g.gsCheck.status !== 'fallback') {
    badge = '5';
    label = gsDenial ? 'GS: TIMING FB' : 'GS CHECK';
    hotkey = '[5]';
    accent = gsDenial
      ? 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]'
      : 'border-[#38BDF8] bg-[#0B1E2D]/90 text-[#BAE6FD]';
    action = () => onCompleteGs(gsDenial ? 'fallbackTiming' : 'visual');
    secondary = {
      label: 'REV ETA',
      onClick: () => onCompleteGs('reviseEta'),
    };
  } else if (g.opsCheck.status !== 'done' && g.opsCheck.status !== 'compressed') {
    const checkedCount = Object.values(snapshot.systems).filter((s) => s.checked).length;
    badge = '6';
    label = `OPS (${checkedCount}/4)`;
    hotkey = '[6]';
    accent = 'border-[#38BDF8] bg-[#0B1E2D]/90 text-[#BAE6FD]';
    action = onOpenSystems;
    secondary = {
      label: 'FUEL ONLY',
      onClick: onCompleteOpsCompress,
      className: 'border-[#F59E0B]/80 bg-[#2D2108]/90 text-[#FDE68A] hover:bg-[#3e2d0b]',
    };
  } else if (g.tpBrief.status !== 'done' && g.tpBrief.status !== 'fallback') {
    const nextPart = !snapshot.tpBrief.big ? 'BIG' : !snapshot.tpBrief.medium ? 'MED' : 'SMALL';
    badge = '7';
    label = tpDenial ? 'TP: BIG+MED FB' : `TP: ${nextPart}`;
    hotkey = '[7]';
    accent = tpDenial
      ? 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]'
      : 'border-[#10B981] bg-[#0C2B22]/90 text-[#A7F3D0]';
    action = () => onAdvanceTp(Boolean(tpDenial));
    secondary = {
      label: 'MAP',
      onClick: onOpenMap,
    };
  } else if (g.nextLegPrep.status !== 'done') {
    const order = [
      ['nextTrack', 'TRACK'],
      ['nextSpeed', 'SPEED'],
      ['nextThreats', 'THREATS'],
    ] as const;
    const nextItem = order.find(([k]) => !snapshot.nextLegPrep[k]);
    badge = '8';
    label = `NEXT: ${nextItem ? nextItem[1] : 'DONE'}`;
    hotkey = '[8]';
    accent = 'border-[#F59E0B] bg-[#2D2108]/92 text-[#FDE68A]';
    action = onAdvanceNextLeg;
  }

  return (
    <div
      id="workflow-strip"
      className="absolute top-2.5 left-2.5 z-[23] flex flex-wrap items-center gap-1.5 pointer-events-none max-w-[82vw]"
    >
      {/* Active Single-Gate Prompt Pill */}
      <div className="pointer-events-auto flex items-center gap-1">
        {action ? (
          <button
            id="btn-workflow-next"
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              action();
            }}
            className={`px-2.5 py-1 rounded border font-mono text-[10px] font-bold flex items-center gap-1.5 shadow-lg cursor-pointer backdrop-blur-sm ${accent} ${
              preIp && g.hack.status !== 'done' ? '' : ''
            }`}
          >
            <span className="px-1 rounded bg-black/35 text-[9px] tabular-nums">{badge}</span>
            <span>{label}</span>
            {hotkey && <span className="opacity-70 text-[9px] hidden sm:inline">{hotkey}</span>}
          </button>
        ) : (
          <div className={`px-2.5 py-1 rounded border font-mono text-[10px] font-bold flex items-center gap-1.5 shadow-lg backdrop-blur-sm ${accent}`}>
            <CheckCircle2 className="w-3 h-3" />
            <span>{label}</span>
          </div>
        )}

        {secondary && (
          <button
            id="btn-workflow-secondary"
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              secondary.onClick();
            }}
            className={`px-2 py-1 rounded border font-mono text-[9.5px] font-bold flex items-center gap-1 shadow-lg cursor-pointer backdrop-blur-sm ${
              secondary.className ??
              'border-[#334155] bg-[#0B0E11]/88 text-[#CBD5E1] hover:border-[#64748B]'
            }`}
          >
            {secondary.label === 'FUEL ONLY' && <Zap className="w-2.5 h-2.5" />}
            {secondary.label}
          </button>
        )}
      </div>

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
