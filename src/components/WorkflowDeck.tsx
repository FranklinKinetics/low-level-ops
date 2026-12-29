import { BookOpen, Check, Gauge, Lock, Radio, Zap } from 'lucide-react';
import { useState } from 'react';
import { formatSimTime } from '../engine/ScoringEngine';
import type {
  DrawerTab,
  FiveTSubItems,
  GateId,
  GaugeKey,
  NextLegSubItems,
  RadioAction,
  SimSnapshot,
} from '../engine/types';
import { GATE_LABELS, GATE_ORDER } from '../engine/types';

interface WorkflowDeckProps {
  snapshot: SimSnapshot;
  onTriggerHack: () => void;
  onTriggerHaa: () => void;
  onAdvanceFiveT: (item?: keyof FiveTSubItems) => void;
  onAckHaal: () => void;
  onCompleteGs: (mode: 'visual' | 'reviseEta' | 'fallbackTiming') => void;
  onCompleteOps: (mode: 'full' | 'compressFuel') => void;
  onAdvanceTp: (item?: 'big' | 'medium' | 'small' | 'fallbackBigMed') => void;
  onAdvanceNextLeg: (item?: keyof NextLegSubItems) => void;
  onRespondRadio: (action: Exclude<RadioAction, 'none'>) => void;
  onToggleDrawer: (tab: DrawerTab) => void;
}

const GATE_KEY: Record<GateId, string> = {
  hack: '1',
  haa: '2',
  fiveT: '3',
  haal: '4',
  gsCheck: '5',
  opsCheck: '6',
  tpBrief: '7',
  nextLegPrep: '8',
};

export function WorkflowDeck({
  snapshot,
  onTriggerHack,
  onTriggerHaa,
  onAdvanceFiveT,
  onAckHaal,
  onCompleteGs,
  onCompleteOps,
  onAdvanceTp,
  onAdvanceNextLeg,
  onRespondRadio,
  onToggleDrawer,
}: WorkflowDeckProps) {
  const [selectedGate, setSelectedGate] = useState<GateId | null>(null);
  const leg = snapshot.route.legs[snapshot.legNumber - 1];
  const checkedGauges = (['fuel', 'hydraulics', 'engineTemp', 'oilPressure'] as GaugeKey[]).filter(
    (k) => snapshot.systems[k].checked,
  ).length;

  // Determine which contextual sub-panel to display automatically if user hasn't picked one
  const getFocusGate = (): GateId => {
    if (selectedGate) return selectedGate;
    if (snapshot.gates.hack.status !== 'done') return 'hack';
    if (snapshot.gates.haa.status !== 'done') return 'haa';
    if (snapshot.gates.fiveT.status !== 'done') return 'fiveT';
    if (
      snapshot.gates.gsCheck.status !== 'done' &&
      snapshot.gates.gsCheck.status !== 'fallback' &&
      snapshot.legSimTime >= 60
    ) {
      return 'gsCheck';
    }
    if (
      snapshot.gates.opsCheck.status !== 'done' &&
      snapshot.gates.opsCheck.status !== 'compressed' &&
      snapshot.legSimTime >= 95
    ) {
      return 'opsCheck';
    }
    if (
      snapshot.gates.tpBrief.status !== 'done' &&
      snapshot.gates.tpBrief.status !== 'fallback' &&
      snapshot.legSimTime >= 125
    ) {
      return 'tpBrief';
    }
    if (snapshot.gates.nextLegPrep.status !== 'done' && snapshot.legSimTime >= 142) {
      return 'nextLegPrep';
    }
    return 'haal';
  };

  const focusGate = getFocusGate();
  const gsDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'gsCheck';
  const tpDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'tpSmall';
  const kneeboardLocked = snapshot.kneeboardLockedRemainingSec > 0;

  const handleGateButton = (gid: GateId) => {
    setSelectedGate(gid);
    if (gid === 'hack') onTriggerHack();
    else if (gid === 'haa') onTriggerHaa();
    else if (gid === 'fiveT') onAdvanceFiveT();
    else if (gid === 'haal') onAckHaal();
    else if (gid === 'gsCheck') {
      if (snapshot.gates.gsCheck.status === 'pending' || snapshot.gates.gsCheck.status === 'active') {
        if (gsDenial) onCompleteGs('fallbackTiming');
      }
    } else if (gid === 'opsCheck') {
      // Opens contextual strip so student explicitly chooses Full vs Compress: Fuel Only
    } else if (gid === 'tpBrief') {
      // Opens Big→Med→Small strip
    } else if (gid === 'nextLegPrep') {
      // Opens Next Leg Prep strip
    }
  };

  const gateStyle = (gid: GateId) => {
    const g = snapshot.gates[gid];
    if (gid === 'haal') {
      return snapshot.haalScanAgeSec > 12
        ? 'border-[#EF4444] bg-[#EF4444]/15 text-[#FCA5A5]'
        : 'border-[#10B981]/50 bg-[#10B981]/10 text-[#6EE7B7]';
    }
    if (g.status === 'done') return 'border-[#10B981]/70 bg-[#10B981]/15 text-[#6EE7B7]';
    if (g.status === 'compressed' || g.status === 'fallback')
      return 'border-[#38BDF8]/80 bg-[#38BDF8]/15 text-[#7DD3FC]';
    if (g.status === 'missed') return 'border-[#EF4444]/70 bg-[#EF4444]/15 text-[#FCA5A5]';
    if (g.status === 'active') return 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FDE68A]';
    return 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]';
  };

  return (
    <section
      aria-label="Workflow Action Deck"
      className="shrink-0 bg-[#0E1318] border-t border-[#26313E] px-2.5 py-2 flex flex-col gap-2"
    >
      {/* Row 1: 8-Gate Workflow Bar */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
        {GATE_ORDER.map((gid) => {
          const g = snapshot.gates[gid];
          const isFocused = focusGate === gid;
          return (
            <button
              key={gid}
              id={`btn-gate-${gid}`}
              type="button"
              onClick={() => handleGateButton(gid)}
              className={`relative px-2 py-1.5 rounded border font-mono text-[10.5px] font-semibold tracking-[0.04em] transition cursor-pointer flex items-center justify-center gap-1 ${gateStyle(
                gid,
              )} ${isFocused ? 'ring-1 ring-[#EDF2F7]/50' : ''}`}
            >
              <span className="opacity-65">[{GATE_KEY[gid]}]</span>
              <span className="truncate">{GATE_LABELS[gid]}</span>
              {(g.status === 'done' || g.status === 'compressed' || g.status === 'fallback') && (
                <Check className="w-3 h-3 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* Row 2: Active Gate Sub-Controls (stable height to avoid layout shift) */}
      <div className="avionics-panel rounded px-3 py-2 min-h-[54px] flex flex-wrap items-center justify-between gap-2">
        {focusGate === 'hack' && (
          <div className="flex flex-wrap items-center gap-2 w-full justify-between">
            <span className="font-mono text-[11px] text-[#CBD5E1]">
              <strong className="text-[#F59E0B]">GATE 1 — HACK:</strong> Start leg stopwatch crossing IP ({leg.name})
            </span>
            <button
              id="btn-action-hack"
              type="button"
              disabled={snapshot.gates.hack.status === 'done'}
              onClick={onTriggerHack}
              className="px-3 py-1 rounded bg-[#F59E0B] text-[#0B0E11] font-mono text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              [1] HACK STOPWATCH
            </button>
          </div>
        )}

        {focusGate === 'haa' && (
          <div className="flex flex-wrap items-center gap-2 w-full justify-between">
            <span className="font-mono text-[11px] text-[#CBD5E1]">
              <strong className="text-[#F59E0B]">GATE 2 — HAA:</strong> Stabilize HDG {String(leg.plannedTrackDeg).padStart(3, '0')}° · 500&apos; AGL · 240 kt GS
            </span>
            <button
              id="btn-action-haa"
              type="button"
              disabled={snapshot.gates.haa.status === 'done'}
              onClick={onTriggerHaa}
              className="px-3 py-1 rounded bg-[#10B981] text-[#06130E] font-mono text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              [2] CONFIRM HAA SET
            </button>
          </div>
        )}

        {focusGate === 'fiveT' && (
          <div className="flex flex-wrap items-center gap-1.5 w-full justify-between">
            <span className="font-mono text-[11px] text-[#94A3B8] mr-1">
              <strong className="text-[#38BDF8]">5T CHECK</strong> (TAD: {leg.tadFeature.name}):
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['time', 'Time'],
                  ['turn', 'Turn'],
                  ['track', 'Track/TAD'],
                  ['throttle', 'Throttle'],
                  ['talk', 'Talk 126.7'],
                ] as Array<[keyof FiveTSubItems, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  id={`btn-5t-${key}`}
                  type="button"
                  onClick={() => onAdvanceFiveT(key)}
                  className={`px-2.5 py-1 rounded border font-mono text-[11px] font-semibold cursor-pointer transition ${
                    snapshot.fiveT[key]
                      ? 'border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7]'
                      : 'border-[#334155] bg-[#181F27] text-[#CBD5E1] hover:border-[#38BDF8]'
                  }`}
                >
                  {snapshot.fiveT[key] ? '✓ ' : ''}
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {focusGate === 'haal' && (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] text-[#CBD5E1]">
              <strong className="text-[#10B981]">CONTINUOUS HAAL:</strong> Hold 500&apos; AGL · 240 kt GS · Track {String(leg.plannedTrackDeg).padStart(3, '0')}° · Lookout clear
            </span>
            <div className="flex items-center gap-2">
              <button
                id="btn-action-haal"
                type="button"
                onClick={onAckHaal}
                className="px-2.5 py-1 rounded border border-[#10B981]/60 bg-[#10B981]/15 text-[#6EE7B7] font-mono text-[11px] font-semibold cursor-pointer"
              >
                [4] SCAN OK ({snapshot.haalScanAgeSec.toFixed(0)}s)
              </button>
            </div>
          </div>
        )}

        {focusGate === 'gsCheck' && (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] text-[#CBD5E1]">
              <strong className="text-[#38BDF8]">GS CHK:</strong> {leg.gsCheckpoint.name} · Plan{' '}
              {formatSimTime(leg.gsCheckpoint.splitSec)} · Now {formatSimTime(snapshot.legSimTime)}
              {gsDenial && <span className="text-[#F59E0B] font-bold ml-1.5">(OBSCURED!)</span>}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                id="btn-gs-visual"
                type="button"
                disabled={
                  snapshot.gates.gsCheck.status === 'done' ||
                  snapshot.gates.gsCheck.status === 'fallback'
                }
                onClick={() => onCompleteGs('visual')}
                className="avionics-btn px-2.5 py-1 rounded font-mono text-[11px] font-semibold text-[#10B981] cursor-pointer"
              >
                Spot &amp; Confirm
              </button>
              <button
                id="btn-gs-revise"
                type="button"
                disabled={
                  snapshot.gates.gsCheck.status === 'done' ||
                  snapshot.gates.gsCheck.status === 'fallback'
                }
                onClick={() => onCompleteGs('reviseEta')}
                className="avionics-btn px-2.5 py-1 rounded font-mono text-[11px] font-semibold text-[#38BDF8] cursor-pointer"
              >
                Revise ETA
              </button>
              <button
                id="btn-gs-fallback"
                type="button"
                disabled={
                  snapshot.gates.gsCheck.status === 'done' ||
                  snapshot.gates.gsCheck.status === 'fallback'
                }
                onClick={() => onCompleteGs('fallbackTiming')}
                className={`px-2.5 py-1 rounded border font-mono text-[11px] font-bold cursor-pointer disabled:opacity-40 ${
                  gsDenial
                    ? 'border-[#F59E0B] bg-[#F59E0B] text-[#0B0E11] hazard-pulse'
                    : 'border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#7DD3FC]'
                }`}
              >
                [Fallback: Timing]
              </button>
            </div>
          </div>
        )}

        {focusGate === 'opsCheck' && (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] text-[#CBD5E1]">
              <strong className="text-[#F59E0B]">OPS CHECK:</strong> Open Systems [Y] ({checkedGauges}/4 verified)
              {snapshot.disruptionsSoFarThisLeg > 0 && (
                <span className="text-[#38BDF8] ml-1.5">— Disruption active: triage recommended</span>
              )}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                id="btn-ops-full"
                type="button"
                disabled={
                  snapshot.gates.opsCheck.status === 'done' ||
                  snapshot.gates.opsCheck.status === 'compressed' ||
                  checkedGauges < 4
                }
                onClick={() => onCompleteOps('full')}
                className="avionics-btn px-2.5 py-1 rounded font-mono text-[11px] font-semibold text-[#10B981] cursor-pointer"
              >
                [Full Ops Check ({checkedGauges}/4)]
              </button>
              <button
                id="btn-ops-compress"
                type="button"
                disabled={
                  snapshot.gates.opsCheck.status === 'done' ||
                  snapshot.gates.opsCheck.status === 'compressed'
                }
                onClick={() => onCompleteOps('compressFuel')}
                className="px-2.5 py-1 rounded border border-[#38BDF8] bg-[#38BDF8]/20 text-[#7DD3FC] hover:bg-[#38BDF8]/30 font-mono text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Zap className="w-3 h-3" />
                [Compress: Fuel Only]
              </button>
            </div>
          </div>
        )}

        {focusGate === 'tpBrief' && (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] text-[#94A3B8]">
              <strong className="text-[#10B981]">TP{snapshot.legNumber} BRIEF:</strong>{' '}
              {leg.turnPoint.name}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                id="btn-tp-big"
                type="button"
                onClick={() => onAdvanceTp('big')}
                className={`px-2 py-1 rounded border font-mono text-[10.5px] font-semibold cursor-pointer ${
                  snapshot.tpBrief.big
                    ? 'border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7]'
                    : 'border-[#334155] bg-[#181F27] text-[#CBD5E1]'
                }`}
              >
                {snapshot.tpBrief.big ? '✓ ' : ''}Big: {leg.turnPoint.big.split(' (')[0]}
              </button>
              <button
                id="btn-tp-medium"
                type="button"
                onClick={() => onAdvanceTp('medium')}
                className={`px-2 py-1 rounded border font-mono text-[10.5px] font-semibold cursor-pointer ${
                  snapshot.tpBrief.medium
                    ? 'border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7]'
                    : 'border-[#334155] bg-[#181F27] text-[#CBD5E1]'
                }`}
              >
                {snapshot.tpBrief.medium ? '✓ ' : ''}Med: {leg.turnPoint.medium}
              </button>
              <button
                id="btn-tp-small"
                type="button"
                onClick={() => onAdvanceTp('small')}
                className={`px-2 py-1 rounded border font-mono text-[10.5px] font-semibold cursor-pointer ${
                  snapshot.tpBrief.small
                    ? 'border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7]'
                    : tpDenial
                      ? 'border-[#EF4444]/60 bg-[#3B1215]/60 text-[#FCA5A5] line-through'
                      : 'border-[#334155] bg-[#181F27] text-[#CBD5E1]'
                }`}
              >
                {snapshot.tpBrief.small ? '✓ ' : ''}Small: {leg.turnPoint.small}
              </button>
              <button
                id="btn-tp-fallback"
                type="button"
                disabled={
                  snapshot.gates.tpBrief.status === 'done' ||
                  snapshot.gates.tpBrief.status === 'fallback'
                }
                onClick={() => onAdvanceTp('fallbackBigMed')}
                className={`px-2.5 py-1 rounded border font-mono text-[10.5px] font-bold cursor-pointer disabled:opacity-40 ${
                  tpDenial
                    ? 'border-[#F59E0B] bg-[#F59E0B] text-[#0B0E11] hazard-pulse'
                    : 'border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#7DD3FC]'
                }`}
              >
                [Fallback: Big+Med]
              </button>
            </div>
          </div>
        )}

        {focusGate === 'nextLegPrep' && (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] text-[#94A3B8]">
              <strong className="text-[#38BDF8]">NEXT LEG PREP:</strong> Avoid Leg 2 15s kneeboard lock &amp; HDG error
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['nextTrack', `Next Track (${snapshot.legNumber === 1 ? String(snapshot.route.legs[1].plannedTrackDeg).padStart(3, '0') + '°' : 'EGRESS'})`],
                  ['nextSpeed', 'Next Speed (240 kt)'],
                  ['nextThreats', 'Next Threats'],
                ] as Array<[keyof NextLegSubItems, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  id={`btn-next-${key}`}
                  type="button"
                  onClick={() => onAdvanceNextLeg(key)}
                  className={`px-2.5 py-1 rounded border font-mono text-[11px] font-semibold cursor-pointer ${
                    snapshot.nextLegPrep[key]
                      ? 'border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7]'
                      : 'border-[#334155] bg-[#181F27] text-[#CBD5E1] hover:border-[#38BDF8]'
                  }`}
                >
                  {snapshot.nextLegPrep[key] ? '✓ ' : ''}
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Row 3: 126.7 Radio Bar + Heads-Down Drawer Toggle Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`font-mono text-[10.5px] font-semibold tracking-[0.08em] flex items-center gap-1 mr-1 ${
              snapshot.activeRadio ? 'text-[#F59E0B] hazard-pulse' : 'text-[#64748B]'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            126.7
          </span>
          <button
            id="btn-radio-ignore"
            type="button"
            disabled={!snapshot.activeRadio}
            onClick={() => onRespondRadio('ignored')}
            className="avionics-btn px-2.5 py-1 rounded font-mono text-[11px] text-[#CBD5E1] cursor-pointer"
          >
            Ignore (Non-Factor)
          </button>
          <button
            id="btn-radio-position"
            type="button"
            onClick={() => onRespondRadio('position')}
            className="avionics-btn px-2.5 py-1 rounded font-mono text-[11px] text-[#38BDF8] cursor-pointer"
          >
            Transmit Position
          </button>
          <button
            id="btn-radio-conflict"
            type="button"
            disabled={!snapshot.activeRadio}
            onClick={() => onRespondRadio('conflict')}
            className={`px-2.5 py-1 rounded border font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-40 ${
              snapshot.activeRadio
                ? 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE68A] hover:bg-[#F59E0B]/30'
                : 'border-[#26313E] bg-[#141A21] text-[#64748B]'
            }`}
          >
            Conflict Call
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            id="btn-drawer-kneeboard"
            type="button"
            onClick={() =>
              onToggleDrawer(snapshot.drawerTab === 'kneeboard' ? null : 'kneeboard')
            }
            className={`avionics-btn px-2.5 py-1 rounded font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
              kneeboardLocked
                ? 'border-[#EF4444]/80 text-[#FCA5A5]'
                : snapshot.drawerTab === 'kneeboard'
                  ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FDE68A]'
                  : 'text-[#CBD5E1]'
            }`}
          >
            {kneeboardLocked ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                KNEEBOARD ({Math.ceil(snapshot.kneeboardLockedRemainingSec)}s)
              </>
            ) : (
              <>
                <BookOpen className="w-3.5 h-3.5 text-[#38BDF8]" />
                [K] KNEEBOARD
              </>
            )}
          </button>
          <button
            id="btn-drawer-systems"
            type="button"
            onClick={() =>
              onToggleDrawer(snapshot.drawerTab === 'systems' ? null : 'systems')
            }
            className={`avionics-btn px-2.5 py-1 rounded font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
              snapshot.drawerTab === 'systems'
                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FDE68A]'
                : 'text-[#CBD5E1]'
            }`}
          >
            <Gauge className="w-3.5 h-3.5 text-[#F59E0B]" />
            [Y] SYSTEMS
          </button>
        </div>
      </div>
    </section>
  );
}
