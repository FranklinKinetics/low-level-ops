export interface VoiceCommandAction {
  type:
    | 'hack'
    | 'haa'
    | 'fiveTItem'
    | 'fiveTAll'
    | 'haal'
    | 'gsVisual'
    | 'gsRevise'
    | 'gsFallback'
    | 'opsFull'
    | 'opsCompressFuel'
    | 'tpItem'
    | 'tpAll'
    | 'tpFallback'
    | 'nextLeg'
    | 'radioIgnore'
    | 'radioConflict'
    | 'radioPosition'
    | 'hazardAck'
    | 'openKneeboard'
    | 'openSystems'
    | 'eyesUp';
  value?: string;
}

/** Pure parser for spoken aviation phrases in Voice PTT mode. */
export function parseVoiceCommand(rawTranscript: string): VoiceCommandAction[] {
  const t = rawTranscript.toLowerCase().trim();
  if (!t) return [];

  const actions: VoiceCommandAction[] = [];

  if (/\bhack\b|\bmark\b|\bstart timer\b|\bstopwatch\b/.test(t)) {
    actions.push({ type: 'hack' });
  }

  if (/\bhaa\b|\bh a a\b|\bheading altitude airspeed\b/.test(t)) {
    actions.push({ type: 'haa' });
  }

  // 5T batch or individual sub-items
  const hasTime = /\btime\b/.test(t);
  const hasTurn = /\bturn\b/.test(t);
  const hasTrack = /\btrack\b|\btad\b/.test(t);
  const hasThrottle = /\bthrottle\b|\bpower\b/.test(t);
  const hasTalk = /\btalk\b/.test(t);
  const fiveTCount = [hasTime, hasTurn, hasTrack, hasThrottle, hasTalk].filter(Boolean).length;

  if (/\bfive t\b|\b5t\b/.test(t) || fiveTCount >= 3) {
    actions.push({ type: 'fiveTAll' });
  } else {
    if (hasTime) actions.push({ type: 'fiveTItem', value: 'time' });
    if (hasTurn) actions.push({ type: 'fiveTItem', value: 'turn' });
    if (hasTrack) actions.push({ type: 'fiveTItem', value: 'track' });
    if (hasThrottle) actions.push({ type: 'fiveTItem', value: 'throttle' });
    if (hasTalk) actions.push({ type: 'fiveTItem', value: 'talk' });
  }

  if (/\bhaal\b|\bhaul\b|\bscan ok\b|\bscan good\b|\beyes up\b/.test(t)) {
    actions.push({ type: 'haal' });
  }

  // GS Check & Visual Denial fallbacks
  if (/\bfallback timing\b|\btiming only\b|\bno visual\b|\bglare\b|\bhaze\b/.test(t)) {
    actions.push({ type: 'gsFallback' });
  } else if (/\brevise eta\b|\bnew eta\b/.test(t)) {
    actions.push({ type: 'gsRevise' });
  } else if (/\bground speed\b|\bcheckpoint\b|\bon time\b|\bgs check\b|\bspot\b/.test(t)) {
    actions.push({ type: 'gsVisual' });
  }

  // Ops Check & Triage compression
  if (/\bfuel only\b|\bfuel good\b|\bcompress\b|\bshed\b/.test(t)) {
    actions.push({ type: 'opsCompressFuel' });
  } else if (/\bfull ops\b|\bops check\b|\ball gauges\b|\bgauges good\b/.test(t)) {
    actions.push({ type: 'opsFull' });
  }

  // Turn Point Brief (Big -> Medium -> Small)
  const hasBig = /\bbig\b/.test(t);
  const hasMed = /\bmedium\b|\bmed\b/.test(t);
  const hasSmall = /\bsmall\b/.test(t);
  if (/\bfallback big\b|\bbig and medium\b|\bbig plus med\b/.test(t)) {
    actions.push({ type: 'tpFallback' });
  } else if (hasBig && hasMed && hasSmall) {
    actions.push({ type: 'tpAll' });
  } else {
    if (hasBig) actions.push({ type: 'tpItem', value: 'big' });
    if (hasMed) actions.push({ type: 'tpItem', value: 'medium' });
    if (hasSmall) actions.push({ type: 'tpItem', value: 'small' });
  }

  // Next Leg Prep
  if (/\bnext leg\b|\bnext track\b|\bthreats\b/.test(t)) {
    actions.push({ type: 'nextLeg' });
  }

  // 126.7 Radio calls
  if (/\bno factor\b|\bnon factor\b|\bignore\b/.test(t)) {
    actions.push({ type: 'radioIgnore' });
  } else if (/\bconflict\b|\btraffic\b|\bavoid\b|\blooking\b/.test(t)) {
    actions.push({ type: 'radioConflict' });
  } else if (/\bposition\b|\bone two six\b|\b126\b/.test(t)) {
    actions.push({ type: 'radioPosition' });
  }

  // Hazards
  if (/\btower\b|\bbirds\b|\bobstacle\b|\bmast\b|\bspotted\b|\bclear right\b|\bclear left\b/.test(t)) {
    actions.push({ type: 'hazardAck' });
  }

  // Heads-down drawer controls
  if (/\bkneeboard\b/.test(t)) actions.push({ type: 'openKneeboard' });
  if (/\bsystems\b/.test(t)) actions.push({ type: 'openSystems' });
  if (/\bclose drawer\b|\beyes up\b/.test(t)) actions.push({ type: 'eyesUp' });

  return actions;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

export class VoicePTTController {
  private recognition: SpeechRecognitionLike | null = null;
  private listening = false;
  private onTranscript: (text: string, isFinal: boolean) => void;
  private onStatus: (listening: boolean) => void;

  constructor(
    onTranscript: (text: string, isFinal: boolean) => void,
    onStatus: (listening: boolean) => void,
  ) {
    this.onTranscript = onTranscript;
    this.onStatus = onStatus;
  }

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  public start(): boolean {
    if (!this.isSupported() || this.listening) return false;
    try {
      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      };
      const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (!Ctor) return false;

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      rec.onresult = (ev) => {
        let interim = '';
        let finalText = '';
        for (let i = 0; i < ev.results.length; i++) {
          const res = ev.results[i];
          const text = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalText += ` ${text}`;
          } else {
            interim += ` ${text}`;
          }
        }
        if (finalText.trim()) {
          this.onTranscript(finalText.trim(), true);
        } else if (interim.trim()) {
          this.onTranscript(interim.trim(), false);
        }
      };

      rec.onerror = () => {
        this.listening = false;
        this.onStatus(false);
      };

      rec.onend = () => {
        this.listening = false;
        this.onStatus(false);
      };

      this.recognition = rec;
      this.listening = true;
      this.onStatus(true);
      rec.start();
      return true;
    } catch {
      this.listening = false;
      this.onStatus(false);
      return false;
    }
  }

  public stop(): void {
    if (!this.recognition) return;
    try {
      this.recognition.stop();
    } catch {
      // Ignore
    }
    this.listening = false;
    this.onStatus(false);
  }
}
