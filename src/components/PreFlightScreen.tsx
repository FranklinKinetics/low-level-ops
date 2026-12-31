import { Activity, Compass, Cpu, Eye, Mic, Play, Radio, ShieldAlert, Shuffle, Volume2 } from 'lucide-react';
import type { CockpitDetail } from '../cockpit3d/cockpitFov';
import { ROUTE_TEMPLATES } from '../engine/routes';
import type {
  AltitudeMode,
  DifficultyMode,
  InputMode,
  RouteTemplate,
  TargetAidMode,
  TimeCompression,
} from '../engine/types';

interface PreFlightScreenProps {
  difficulty: DifficultyMode;
  timeCompression: TimeCompression;
  inputMode: InputMode;
  altitudeMode: AltitudeMode;
  targetAidMode: TargetAidMode;
  cockpitDetail: CockpitDetail;
  selectedRouteId: string;
  voiceSupported: boolean;
  onSelectDifficulty: (d: DifficultyMode) => void;
  onSelectTimeCompression: (tc: TimeCompression) => void;
  onSelectInputMode: (m: InputMode) => void;
  onSelectAltitudeMode: (a: AltitudeMode) => void;
  onSelectTargetAidMode: (t: TargetAidMode) => void;
  onSelectCockpitDetail: (detail: CockpitDetail) => void;
  onSelectRoute: (routeId: string) => void;
  onLaunch: () => void;
}

const DIFFICULTY_OPTIONS: Array<{
  id: DifficultyMode;
  label: string;
  tag: string;
  summary: string;
  accent: string;
}> = [
  {
    id: 'crawl',
    label: 'CRAWL',
    tag: 'CLEAN LEG',
    summary: 'Zero random disruptions. Build pure pacing, HAAL scan rhythm, and Leg 1 → 2 continuity.',
    accent: 'border-[#10B981]/70 bg-[#10B981]/10 text-[#10B981]',
  },
  {
    id: 'walk',
    label: 'WALK',
    tag: 'SINGLE CURVEBALL',
    summary: '1–2 spaced disruptions per leg. Train the Handle → HAAL → Resume loop without tunneling.',
    accent: 'border-[#F59E0B]/70 bg-[#F59E0B]/10 text-[#F59E0B]',
  },
  {
    id: 'run',
    label: 'RUN',
    tag: 'OVERLOAD MODE',
    summary: 'Overlapping 126.7 conflicts, pop-up hazards, wind shifts, and visual denial. Shed housekeeping to survive.',
    accent: 'border-[#EF4444]/70 bg-[#EF4444]/10 text-[#EF4444]',
  },
];

export function PreFlightScreen({
  difficulty,
  timeCompression,
  inputMode,
  altitudeMode,
  targetAidMode,
  cockpitDetail,
  selectedRouteId,
  voiceSupported,
  onSelectDifficulty,
  onSelectTimeCompression,
  onSelectInputMode,
  onSelectAltitudeMode,
  onSelectTargetAidMode,
  onSelectCockpitDetail,
  onSelectRoute,
  onLaunch,
}: PreFlightScreenProps) {
  const previewRoute: RouteTemplate =
    ROUTE_TEMPLATES.find((r) => r.id === selectedRouteId) ?? ROUTE_TEMPLATES[0];

  return (
    <div className="min-h-screen bg-[#0B0E11] text-[#EDF2F7] flex flex-col">
      {/* Subtle tactical top header */}
      <header className="h-12 border-b border-[#26313E] bg-[#0E1318] px-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Compass className="w-4 h-4 text-[#38BDF8]" />
          <span className="font-mono text-sm font-semibold tracking-[0.14em] text-[#EDF2F7]">
            LOW-LEVEL OPS
          </span>
          <span className="text-[#64748B] font-mono text-xs">|</span>
          <span className="font-mono text-[11px] tracking-[0.08em] text-[#94A3B8]">
            CT-156 HARVARD II · CYMJ · 500&apos; AGL / 240 KT
          </span>
        </div>
        <div className="font-mono text-[11px] text-[#64748B] hidden sm:flex items-center gap-4">
          <span>AVIATE</span>
          <span className="text-[#334155]">›</span>
          <span>NAVIGATE</span>
          <span className="text-[#334155]">›</span>
          <span>COMMUNICATE</span>
          <span className="text-[#334155]">›</span>
          <span>HOUSEKEEPING</span>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-7 flex flex-col gap-6 justify-center">
        {/* Briefing title block */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#26313E] pb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#EDF2F7]">
              Pre-Flight Mission Briefing
            </h1>
            <p className="text-sm text-[#94A3B8] mt-1.5 max-w-2xl leading-relaxed">
              CT-156 Harvard II low-level visual navigation trainer over real Saskatchewan satellite
              terrain near 15 Wing Moose Jaw (CYMJ). Keep eyes outside—gauges stay blurred until
              focused, and the pull-up VFR map has no GPS dot.
            </p>
          </div>
          <button
            id="btn-launch-sortie"
            onClick={onLaunch}
            className="shrink-0 inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded font-mono text-sm font-semibold tracking-[0.08em] bg-[#38BDF8] text-[#071119] hover:bg-[#56CAF9] active:translate-y-px transition cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            LAUNCH SORTIE
          </button>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left column: Difficulty + Pacing + Input */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* Difficulty Selector */}
            <section className="avionics-panel rounded-md p-4">
              <div className="flex items-center gap-2 mb-3">
                <ShieldAlert className="w-4 h-4 text-[#F59E0B]" />
                <h2 className="font-mono text-xs font-semibold tracking-[0.12em] text-[#94A3B8]">
                  CHAOS PROFILE
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const selected = difficulty === opt.id;
                  return (
                    <button
                      key={opt.id}
                      id={`btn-difficulty-${opt.id}`}
                      type="button"
                      onClick={() => onSelectDifficulty(opt.id)}
                      className={`text-left rounded p-3 border transition cursor-pointer ${
                        selected
                          ? opt.accent
                          : 'border-[#26313E] bg-[#141A21] text-[#CBD5E1] hover:border-[#3E4F63]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-sm font-bold tracking-[0.08em]">
                          {opt.label}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] tracking-[0.08em] opacity-80 mt-0.5">
                        {opt.tag}
                      </div>
                      <p className="text-[11.5px] leading-snug text-[#94A3B8] mt-2">
                        {opt.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Time Compression + Input Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <section className="avionics-panel rounded-md p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Activity className="w-4 h-4 text-[#38BDF8]" />
                  <h2 className="font-mono text-xs font-semibold tracking-[0.12em] text-[#94A3B8]">
                    TIME COMPRESSION
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {([1, 1.5] as TimeCompression[]).map((tc) => (
                    <button
                      key={tc}
                      id={`btn-speed-${tc === 1 ? '1x' : '1.5x'}`}
                      type="button"
                      onClick={() => onSelectTimeCompression(tc)}
                      className={`py-2.5 px-3 rounded border font-mono text-xs font-semibold tracking-[0.06em] cursor-pointer transition ${
                        timeCompression === tc
                          ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                          : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                      }`}
                    >
                      {tc === 1 ? '1.0× REAL TIME' : '1.5× COMPRESSED'}
                      <div className="text-[10px] font-normal opacity-75 mt-0.5">
                        {tc === 1 ? '3:00 / leg' : '2:00 real / leg'}
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              <section className="avionics-panel rounded-md p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Mic className="w-4 h-4 text-[#10B981]" />
                  <h2 className="font-mono text-xs font-semibold tracking-[0.12em] text-[#94A3B8]">
                    INPUT MODE
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    id="btn-mode-silent"
                    type="button"
                    onClick={() => onSelectInputMode('silent')}
                    className={`py-2.5 px-2 rounded border font-mono text-xs font-semibold cursor-pointer transition ${
                      inputMode === 'silent'
                        ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                        : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                    }`}
                  >
                    <Volume2 className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                    SILENT
                    <div className="text-[10px] font-normal opacity-75 mt-0.5">Clicks &amp; Keys</div>
                  </button>
                  <button
                    id="btn-mode-voice"
                    type="button"
                    onClick={() => onSelectInputMode('voice')}
                    className={`py-2.5 px-2 rounded border font-mono text-xs font-semibold cursor-pointer transition ${
                      inputMode === 'voice'
                        ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                        : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                    VOICE PTT
                    <div className="text-[10px] font-normal opacity-75 mt-0.5">
                      {voiceSupported ? 'Hold Space' : 'Fallback Keys'}
                    </div>
                  </button>
                </div>
              </section>
            </div>

            {/* Altitude Cues Selector (Visual/MSL Realistic vs RadAlt Aid) */}
            <section className="avionics-panel rounded-md p-4">
              <div className="flex items-center gap-2 mb-3">
                <Eye className="w-4 h-4 text-[#38BDF8]" />
                <h2 className="font-mono text-xs font-semibold tracking-[0.12em] text-[#94A3B8]">
                  ALTITUDE CUES (500&apos; AGL)
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  id="btn-altmode-visual"
                  type="button"
                  onClick={() => onSelectAltitudeMode('visual')}
                  className={`text-left py-2.5 px-3 rounded border cursor-pointer transition ${
                    altitudeMode === 'visual'
                      ? 'border-[#38BDF8] bg-[#38BDF8]/12 text-[#EDF2F7]'
                      : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                  }`}
                >
                  <div className="font-mono text-xs font-bold text-[#38BDF8]">
                    VISUAL / MSL (REALISTIC)
                  </div>
                  <p className="text-[11px] text-[#94A3B8] mt-1 leading-snug">
                    No AGL gauge. Judge 500&apos; via car size, building windows, cows (no legs),
                    and ground rush + Baro MSL.
                  </p>
                </button>
                <button
                  id="btn-altmode-radalt"
                  type="button"
                  onClick={() => onSelectAltitudeMode('radalt')}
                  className={`text-left py-2.5 px-3 rounded border cursor-pointer transition ${
                    altitudeMode === 'radalt'
                      ? 'border-[#10B981] bg-[#10B981]/12 text-[#EDF2F7]'
                      : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                  }`}
                >
                  <div className="font-mono text-xs font-bold text-[#10B981]">
                    RADALT AID
                  </div>
                  <p className="text-[11px] text-[#94A3B8] mt-1 leading-snug">
                    Training assist with live digital AGL readout and safe-band deviation bar.
                  </p>
                </button>
              </div>
            </section>

            {/* Target Highlight Mode (Easy Highlighted + Prompt vs Hard Raw Visual) */}
            <section className="avionics-panel rounded-md p-4">
              <div className="flex items-center gap-2 mb-3">
                <ShieldAlert className="w-4 h-4 text-[#F59E0B]" />
                <h2 className="font-mono text-xs font-semibold tracking-[0.12em] text-[#94A3B8]">
                  TARGETS (TOWERS &amp; TRAFFIC)
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  id="btn-targets-easy"
                  type="button"
                  onClick={() => onSelectTargetAidMode('easy')}
                  className={`text-left py-2.5 px-3 rounded border cursor-pointer transition ${
                    targetAidMode === 'easy'
                      ? 'border-[#38BDF8] bg-[#38BDF8]/12 text-[#EDF2F7]'
                      : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                  }`}
                >
                  <div className="font-mono text-xs font-bold text-[#38BDF8]">
                    EASY (HIGHLIGHTED)
                  </div>
                  <p className="text-[11px] text-[#94A3B8] mt-1 leading-snug">
                    Pulsing target circle + in-FOV SPOT prompt button.
                  </p>
                </button>
                <button
                  id="btn-targets-hard"
                  type="button"
                  onClick={() => onSelectTargetAidMode('hard')}
                  className={`text-left py-2.5 px-3 rounded border cursor-pointer transition ${
                    targetAidMode === 'hard'
                      ? 'border-[#F59E0B] bg-[#F59E0B]/12 text-[#EDF2F7]'
                      : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                  }`}
                >
                  <div className="font-mono text-xs font-bold text-[#F59E0B]">
                    HARD (RAW VISUAL)
                  </div>
                  <p className="text-[11px] text-[#94A3B8] mt-1 leading-snug">
                    No circle or prompt. Scan visually and click the tower or aircraft directly.
                  </p>
                </button>
              </div>
            </section>

            {/* 3D Cockpit Quality Selector (Mobile Lite zero-GLB vs Desktop Detailed GLB) */}
            <section className="avionics-panel rounded-md p-4">
              <div className="flex items-center gap-2 mb-3">
                <Cpu className="w-4 h-4 text-[#F59E0B]" />
                <h2 className="font-mono text-xs font-semibold tracking-[0.12em] text-[#94A3B8]">
                  3D COCKPIT
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  id="btn-cockpit-lite"
                  type="button"
                  onClick={() => onSelectCockpitDetail('lite')}
                  className={`text-left py-2 px-3 rounded border cursor-pointer transition ${
                    cockpitDetail === 'lite'
                      ? 'border-[#10B981] bg-[#10B981]/12 text-[#EDF2F7]'
                      : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                  }`}
                >
                  <div className="font-mono text-xs font-bold text-[#10B981]">
                    LITE 3D (FAST)
                  </div>
                  <div className="text-[10px] text-[#94A3B8] mt-0.5">
                    Zero-GLB instant load · Mobile 5G
                  </div>
                </button>
                <button
                  id="btn-cockpit-detailed"
                  type="button"
                  onClick={() => onSelectCockpitDetail('detailed')}
                  className={`text-left py-2 px-3 rounded border cursor-pointer transition ${
                    cockpitDetail === 'detailed'
                      ? 'border-[#38BDF8] bg-[#38BDF8]/12 text-[#EDF2F7]'
                      : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                  }`}
                >
                  <div className="font-mono text-xs font-bold text-[#38BDF8]">
                    DETAILED GLB
                  </div>
                  <div className="text-[10px] text-[#94A3B8] mt-0.5">
                    Blender GLB + baked AO (~1.7 MB)
                  </div>
                </button>
              </div>
            </section>

            {/* Compact Keybind Cheat Sheet */}
            <section className="avionics-panel rounded-md p-4">
              <div className="flex items-center gap-2 mb-2.5">
                <Radio className="w-4 h-4 text-[#94A3B8]" />
                <h2 className="font-mono text-xs font-semibold tracking-[0.12em] text-[#94A3B8]">
                  COCKPIT HOTKEYS
                </h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 font-mono text-[11px]">
                <div><kbd className="px-1.5 py-0.5 bg-[#1D2630] border border-[#334155] rounded text-[#EDF2F7]">WASD</kbd> <span className="text-[#94A3B8]">Stick (Inv)</span></div>
                <div><kbd className="px-1.5 py-0.5 bg-[#1D2630] border border-[#334155] rounded text-[#EDF2F7]">Q/E</kbd> <span className="text-[#94A3B8]">Throttle</span></div>
                <div><kbd className="px-1.5 py-0.5 bg-[#1D2630] border border-[#334155] rounded text-[#EDF2F7]">F</kbd> <span className="text-[#94A3B8]">Flight</span></div>
                <div><kbd className="px-1.5 py-0.5 bg-[#1D2630] border border-[#334155] rounded text-[#EDF2F7]">C</kbd> <span className="text-[#94A3B8]">Clk/Rad/GPS</span></div>
                <div><kbd className="px-1.5 py-0.5 bg-[#1D2630] border border-[#334155] rounded text-[#EDF2F7]">Y</kbd> <span className="text-[#94A3B8]">Eng/Fuel</span></div>
                <div><kbd className="px-1.5 py-0.5 bg-[#1D2630] border border-[#334155] rounded text-[#EDF2F7]">M</kbd> <span className="text-[#94A3B8]">VFR Map</span></div>
                <div><kbd className="px-1.5 py-0.5 bg-[#1D2630] border border-[#334155] rounded text-[#EDF2F7]">Esc</kbd> <span className="text-[#94A3B8]">Eyes Out</span></div>
                <div><kbd className="px-1.5 py-0.5 bg-[#1D2630] border border-[#334155] rounded text-[#EDF2F7]">Space</kbd> <span className="text-[#94A3B8]">Voice PTT</span></div>
              </div>
            </section>
          </div>

          {/* Right column: Route selection & leg card preview */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <section className="avionics-panel rounded-md p-4 flex-1 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-mono text-xs font-semibold tracking-[0.12em] text-[#94A3B8]">
                  ROUTE TEMPLATE
                </h2>
                <button
                  type="button"
                  id="btn-route-random"
                  onClick={() => onSelectRoute('random')}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border font-mono text-[10px] tracking-[0.06em] cursor-pointer transition ${
                    selectedRouteId === 'random'
                      ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                      : 'border-[#26313E] bg-[#141A21] text-[#94A3B8] hover:border-[#3E4F63]'
                  }`}
                >
                  <Shuffle className="w-3 h-3" />
                  RANDOM
                </button>
              </div>

              <div className="flex flex-col gap-2 mb-4">
                {ROUTE_TEMPLATES.map((r) => {
                  const selected = selectedRouteId === r.id;
                  return (
                    <button
                      key={r.id}
                      id={`btn-route-${r.id}`}
                      type="button"
                      onClick={() => onSelectRoute(r.id)}
                      className={`text-left px-3 py-2 rounded border transition cursor-pointer ${
                        selected
                          ? 'border-[#38BDF8] bg-[#38BDF8]/12'
                          : 'border-[#26313E] bg-[#141A21] hover:border-[#3E4F63]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[#EDF2F7]">
                          {r.name}
                        </span>
                        <span className="font-mono text-[10px] text-[#38BDF8]">
                          {String(r.legs[0].plannedTrackDeg).padStart(3, '0')}° →{' '}
                          {String(r.legs[1].plannedTrackDeg).padStart(3, '0')}°
                        </span>
                      </div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5">{r.sector}</div>
                    </button>
                  );
                })}
              </div>

              {/* Preview of legs */}
              <div className="mt-auto border-t border-[#26313E] pt-3 space-y-2.5 font-mono text-[11px]">
                {previewRoute.legs.map((leg) => (
                  <div key={leg.legNumber} className="bg-[#0E1318] border border-[#222C38] rounded p-2.5">
                    <div className="flex items-center justify-between text-[#38BDF8] font-semibold">
                      <span>LEG {leg.legNumber}</span>
                      <span>
                        TRK {String(leg.plannedTrackDeg).padStart(3, '0')}° · 12 NM · 03:00
                      </span>
                    </div>
                    <div className="text-[#CBD5E1] mt-1">{leg.name}</div>
                    <div className="text-[#94A3B8] text-[10px] mt-1">
                      GS: {leg.gsCheckpoint.name} (01:30) · TP: {leg.turnPoint.big}
                    </div>
                  </div>
                ))}
                <p className="text-[10.5px] font-sans text-[#64748B] leading-snug pt-1">
                  Reminder: Peripheral exterior view stays live while unfocused cockpit gauges stay
                  fuzzy. Glance inside in 2–4 second chunks to avoid accelerated HAAL drift and
                  tunneling penalties.
                </p>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
