import { Eye, Flag, Mic, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import type { AltitudeMode, DifficultyMode, InputMode, TimeCompression } from '../engine/types';

interface TopBarProps {
  routeName: string;
  callsign: string;
  legNumber: 1 | 2;
  difficulty: DifficultyMode;
  timeCompression: TimeCompression;
  inputMode: InputMode;
  altitudeMode: AltitudeMode;
  muted: boolean;
  paused: boolean;
  voiceListening: boolean;
  onToggleTimeCompression: () => void;
  onToggleInputMode: () => void;
  onToggleAltitudeMode: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onEndDebrief: () => void;
}

const DIFF_BADGE: Record<DifficultyMode, string> = {
  crawl: 'text-[#10B981] border-[#10B981]/50 bg-[#10B981]/10',
  walk: 'text-[#F59E0B] border-[#F59E0B]/50 bg-[#F59E0B]/10',
  run: 'text-[#EF4444] border-[#EF4444]/50 bg-[#EF4444]/10',
};

export function TopBar({
  routeName,
  callsign,
  legNumber,
  difficulty,
  timeCompression,
  inputMode,
  altitudeMode,
  muted,
  paused,
  voiceListening,
  onToggleTimeCompression,
  onToggleInputMode,
  onToggleAltitudeMode,
  onToggleMute,
  onTogglePause,
  onEndDebrief,
}: TopBarProps) {
  return (
    <header className="h-11 shrink-0 border-b border-[#26313E] bg-[#0E1318] px-3 flex items-center justify-between gap-2 overflow-x-auto">
      <div className="flex items-center gap-2.5 shrink-0">
        <span className="font-mono text-xs font-bold tracking-[0.14em] text-[#EDF2F7]">
          LOW-LEVEL OPS
        </span>
        <span className="text-[#334155]">|</span>
        <span className="font-mono text-[11px] font-semibold text-[#38BDF8]">
          LEG {legNumber}/2
        </span>
        <span className="hidden md:inline font-mono text-[11px] text-[#94A3B8]">
          {callsign} · {routeName}
        </span>
        <span
          className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border uppercase tracking-[0.08em] ${DIFF_BADGE[difficulty]}`}
        >
          {difficulty}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          id="btn-topbar-altmode"
          type="button"
          onClick={onToggleAltitudeMode}
          title="Switch between Visual/MSL (no AGL readout) and RadAlt training aid"
          className={`avionics-btn px-2 py-1 rounded font-mono text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${
            altitudeMode === 'visual'
              ? 'text-[#38BDF8] border-[#38BDF8]/60'
              : 'text-[#10B981] border-[#10B981]/60'
          }`}
        >
          <Eye className="w-3 h-3" />
          <span className="hidden sm:inline">
            {altitudeMode === 'visual' ? 'ALT: VISUAL/MSL' : 'ALT: RADALT'}
          </span>
          <span className="sm:hidden">{altitudeMode === 'visual' ? 'MSL' : 'AGL'}</span>
        </button>

        <button
          id="btn-topbar-speed"
          type="button"
          onClick={onToggleTimeCompression}
          title="Toggle time compression (1x / 1.5x)"
          className={`avionics-btn px-2 py-1 rounded font-mono text-[11px] font-semibold tabular-nums cursor-pointer ${
            timeCompression === 1.5 ? 'text-[#38BDF8] border-[#38BDF8]/60' : 'text-[#CBD5E1]'
          }`}
        >
          {timeCompression === 1 ? '1.0×' : '1.5×'}
        </button>

        <button
          id="btn-topbar-mode"
          type="button"
          onClick={onToggleInputMode}
          className={`avionics-btn px-2.5 py-1 rounded font-mono text-[11px] font-medium flex items-center gap-1.5 cursor-pointer ${
            inputMode === 'voice'
              ? voiceListening
                ? 'text-[#10B981] border-[#10B981]'
                : 'text-[#38BDF8] border-[#38BDF8]/60'
              : 'text-[#CBD5E1]'
          }`}
        >
          {inputMode === 'voice' ? (
            <>
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mode: Voice (Hold Space PTT)</span>
              <span className="sm:hidden">Voice</span>
            </>
          ) : (
            <>
              <span className="hidden sm:inline">Mode: Silent (Clicks/Keys)</span>
              <span className="sm:hidden">Silent</span>
            </>
          )}
        </button>

        <button
          id="btn-topbar-mute"
          type="button"
          onClick={onToggleMute}
          title={muted ? 'Unmute audio' : 'Mute audio'}
          className={`avionics-btn p-1.5 rounded cursor-pointer ${
            muted ? 'text-[#F59E0B]' : 'text-[#CBD5E1]'
          }`}
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>

        <button
          id="btn-topbar-pause"
          type="button"
          onClick={onTogglePause}
          title={paused ? 'Resume simulation' : 'Pause simulation'}
          className={`avionics-btn px-2 py-1 rounded font-mono text-[11px] flex items-center gap-1 cursor-pointer ${
            paused ? 'text-[#F59E0B] border-[#F59E0B]/70' : 'text-[#CBD5E1]'
          }`}
        >
          {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          <span className="hidden md:inline">{paused ? 'RESUME' : 'PAUSE'}</span>
        </button>

        <button
          id="btn-topbar-debrief"
          type="button"
          onClick={onEndDebrief}
          className="avionics-btn px-2.5 py-1 rounded font-mono text-[11px] font-medium text-[#CBD5E1] hover:text-[#EDF2F7] flex items-center gap-1 cursor-pointer"
        >
          <Flag className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span className="hidden sm:inline">DEBRIEF</span>
        </button>
      </div>
    </header>
  );
}
