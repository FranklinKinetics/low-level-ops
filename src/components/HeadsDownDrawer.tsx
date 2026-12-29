import { AlertTriangle, Check, Eye, Lock, Zap } from 'lucide-react';
import { formatSimTime } from '../engine/ScoringEngine';
import type { GaugeKey, SimSnapshot } from '../engine/types';

interface HeadsDownDrawerProps {
  snapshot: SimSnapshot;
  onClose: () => void;
  onCheckGauge: (key: GaugeKey) => void;
  onCompleteOps: (mode: 'full' | 'compressFuel') => void;
}

export function HeadsDownDrawer({
  snapshot,
  onClose,
  onCheckGauge,
  onCompleteOps,
}: HeadsDownDrawerProps) {
  if (snapshot.drawerTab === null) return null;

  const isKneeboard = snapshot.drawerTab === 'kneeboard';
  const currentLeg = snapshot.route.legs[snapshot.legNumber - 1];
  const nextLeg = snapshot.route.legs[1];
  const checkedCount = (['fuel', 'hydraulics', 'engineTemp', 'oilPressure'] as GaugeKey[]).filter(
    (k) => snapshot.systems[k].checked,
  ).length;
  const opsDone =
    snapshot.gates.opsCheck.status === 'done' ||
    snapshot.gates.opsCheck.status === 'compressed';
  const kneeboardLocked = snapshot.kneeboardLockedRemainingSec > 0;

  return (
    <div
      id="heads-down-drawer"
      className="shrink-0 bg-[#10151B] border-t-2 border-[#F59E0B] px-3 py-2.5 shadow-2xl"
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-[0.1em]">
          <span className="text-[#F59E0B]">
            {isKneeboard ? 'KNEEBOARD LEG CARD' : 'AIRCRAFT SYSTEMS PANEL'}
          </span>
          <span className="text-[#64748B]">·</span>
          <span
            className={`tabular-nums text-[11px] ${
              snapshot.headsDownDurationSec >= 6 ? 'text-[#EF4444]' : 'text-[#FDE68A]'
            }`}
          >
            HEADS-DOWN {snapshot.headsDownDurationSec.toFixed(1)}s (2× DRIFT)
          </span>
        </div>
        <button
          id="btn-eyes-up"
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 rounded bg-[#10B981]/20 border border-[#10B981] text-[#6EE7B7] font-mono text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#10B981]/30"
        >
          <Eye className="w-3.5 h-3.5" />
          [ESC] EYES UP
        </button>
      </div>

      {isKneeboard ? (
        kneeboardLocked ? (
          <div className="bg-[#2B1416] border border-[#EF4444] rounded p-4 text-center font-mono">
            <Lock className="w-5 h-5 text-[#EF4444] mx-auto mb-1" />
            <div className="text-sm font-bold text-[#FCA5A5]">
              KNEEBOARD LOCKED ({Math.ceil(snapshot.kneeboardLockedRemainingSec)}s)
            </div>
            <p className="text-xs text-[#CBD5E1] font-sans mt-1">
              Leg 1 Next Leg Prep was skipped — recovering flight card. Maintain eyes outside and
              roll toward {String(currentLeg.plannedTrackDeg).padStart(3, '0')}°.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2 font-mono text-[11px]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {/* Current Leg Card */}
              <div className="bg-[#0B0E11] border border-[#26313E] rounded p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[#38BDF8] font-bold">
                  <span>ACTIVE: LEG {currentLeg.legNumber}</span>
                  <span>
                    TRK {String(currentLeg.plannedTrackDeg).padStart(3, '0')}° · 12 NM ·{' '}
                    {formatSimTime(currentLeg.durationSec)}
                  </span>
                </div>
                <div className="text-[#EDF2F7]">{currentLeg.name}</div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 border-t border-[#1E2733] text-[10.5px]">
                  <div>
                    <span className="text-[#64748B]">TAD:</span>{' '}
                    <span className="text-[#CBD5E1]">{currentLeg.tadFeature.name}</span>
                  </div>
                  <div>
                    <span className="text-[#64748B]">GS CHK:</span>{' '}
                    <span className="text-[#CBD5E1]">
                      {currentLeg.gsCheckpoint.name} ({formatSimTime(currentLeg.gsCheckpoint.splitSec)})
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[#64748B]">TERR ELEV:</span>{' '}
                    <span className="text-[#FDE68A]">
                      {currentLeg.terrainElevation.minFt.toLocaleString()}&apos;–
                      {currentLeg.terrainElevation.maxFt.toLocaleString()}&apos; MSL
                    </span>{' '}
                    <span className="text-[#94A3B8]">
                      (500&apos; AGL ≈ {(currentLeg.terrainElevation.minFt + 500).toLocaleString()}&apos;–
                      {(currentLeg.terrainElevation.maxFt + 500).toLocaleString()}&apos; MSL)
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[#64748B]">TP B/M/S:</span>{' '}
                    <span className="text-[#CBD5E1]">
                      {currentLeg.turnPoint.big} → {currentLeg.turnPoint.medium} →{' '}
                      {currentLeg.turnPoint.small}
                    </span>
                  </div>
                </div>
              </div>

              {/* Next Leg Threats / Card */}
              <div className="bg-[#0B0E11] border border-[#26313E] rounded p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[#F59E0B] font-bold">
                  <span>
                    {snapshot.legNumber === 1
                      ? `NEXT: LEG 2 (${String(nextLeg.plannedTrackDeg).padStart(3, '0')}°)`
                      : 'EGRESS & THREAT BRIEF'}
                  </span>
                  <span>240 KT GS</span>
                </div>
                <ul className="space-y-1 text-[10.5px] font-sans text-[#CBD5E1]">
                  {currentLeg.nextLegThreats.map((threat, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3 h-3 text-[#F59E0B] shrink-0 mt-0.5" />
                      <span>{threat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Compact 500' AGL Visual Sight-Picture Card */}
            <div className="grid grid-cols-3 gap-2 bg-[#0B0E11] border border-[#26313E] rounded px-2.5 py-1.5 text-[10px] leading-snug">
              <div>
                <span className="font-bold text-[#F59E0B]">HIGH (&gt;590&apos;)</span>
                <div className="text-[#94A3B8] font-sans">
                  Cars = specks · No windows · Cows = dots · Slow ground rush
                </div>
              </div>
              <div className="border-x border-[#1E2733] px-2">
                <span className="font-bold text-[#10B981]">500&apos; TARGET</span>
                <div className="text-[#CBD5E1] font-sans">
                  Cars clearly shaped · Windows resolve · Cows (no legs)
                </div>
              </div>
              <div>
                <span className="font-bold text-[#EF4444]">LOW (&lt;425&apos;)</span>
                <div className="text-[#FCA5A5]/90 font-sans">
                  Glass &amp; framed panes · Cow legs visible · Fast rush
                </div>
              </div>
            </div>
          </div>
        )
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {(['fuel', 'hydraulics', 'engineTemp', 'oilPressure'] as GaugeKey[]).map((key) => {
              const g = snapshot.systems[key];
              const isCaution = g.status === 'caution';
              return (
                <button
                  key={key}
                  id={`btn-gauge-${key}`}
                  type="button"
                  onClick={() => onCheckGauge(key)}
                  className={`text-left rounded p-2 border transition cursor-pointer ${
                    g.checked
                      ? 'border-[#10B981]/70 bg-[#10B981]/10'
                      : isCaution
                        ? 'border-[#F59E0B] bg-[#F59E0B]/10'
                        : 'border-[#26313E] bg-[#0B0E11] hover:border-[#38BDF8]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-[#94A3B8]">
                    <span>{g.label}</span>
                    {g.checked ? (
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    ) : (
                      <span className="text-[9px] text-[#38BDF8]">VERIFY</span>
                    )}
                  </div>
                  <div
                    className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                      isCaution ? 'text-[#F59E0B]' : 'text-[#EDF2F7]'
                    }`}
                  >
                    {g.value}{' '}
                    <span className="text-[10px] font-normal text-[#94A3B8]">{g.unit}</span>
                  </div>
                  <div
                    className={`font-mono text-[9.5px] ${
                      isCaution ? 'text-[#FCD34D] font-semibold' : 'text-[#64748B]'
                    }`}
                  >
                    {g.note}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              id="btn-drawer-ops-compress"
              type="button"
              disabled={opsDone}
              onClick={() => {
                onCompleteOps('compressFuel');
                onClose();
              }}
              className="px-3 py-1 rounded border border-[#38BDF8] bg-[#38BDF8]/20 text-[#7DD3FC] font-mono text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Zap className="w-3 h-3" />
              Compress: Fuel Only
            </button>
            <button
              id="btn-drawer-ops-full"
              type="button"
              disabled={opsDone || checkedCount < 4}
              onClick={() => {
                onCompleteOps('full');
                onClose();
              }}
              className="px-3 py-1 rounded border border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7] font-mono text-[11px] font-bold cursor-pointer disabled:opacity-40"
            >
              Complete Full Ops Check ({checkedCount}/4)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
