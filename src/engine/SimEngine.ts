import { buildChaosSchedule } from './ChaosScheduler';
import { bearingAndDistanceNm, destinationPoint, projectOnLeg } from './geo';
import { buildLegTowers, getTerrainElevationAt, HARVARD_BURN_LB_PER_SEC, pickRandomRoute, type ChartedTower } from './routes';
import { angleDiffDeg, formatSimTime, generateDebriefReport, normalizeDeg } from './ScoringEngine';
import type {
  AlertBanner,
  AltitudeMode,
  CompletedLegSummary,
  DebriefReport,
  DifficultyMode,
  DisruptionRecord,
  DrawerTab,
  FiveTSubItems,
  FocusZone,
  GateId,
  GateState,
  GaugeKey,
  InputMode,
  NextLegSubItems,
  RadioAction,
  RadioCall,
  RouteTemplate,
  ScheduledChaosEvent,
  SimEvent,
  SimPhase,
  SimSnapshot,
  SystemsGauges,
  TargetAidMode,
  TelemetrySample,
  TimeCompression,
  TPBriefSubItems,
  VisualDenial,
  WindscreenHazard,
} from './types';
import { GATE_IDEAL_WINDOWS } from './types';

export interface SimCallbacks {
  onRadioCall?: (call: RadioCall) => void;
  onAlertTone?: (kind: 'gate' | 'caution' | 'critical' | 'hazard' | 'triage') => void;
}

const TICK_SEC = 0.1;
const TELEMETRY_INTERVAL_SEC = 0.5;
const LEG_DISTANCE_TARGET_NM = 12.0;
const LEG_TIMEOUT_SEC = 195.0; // Safety cap if flying very slow
const PRE_IP_SEC = 10.0; // 10s visual run-in prior to IP
const MAP_STUDY_SEC = 10.0; // 10s pre-route quick map study

const NEARBY_TRAFFIC_POOL: Array<{
  label: string;
  speedKts: number;
  altitudeAglFt: number;
  relBearingDeg: number;
  distNm: number;
  hdgOffsetDeg: number;
}> = [
  { label: "C-GAVT · C172 650'", speedKts: 115, altitudeAglFt: 650, relBearingDeg: 28, distNm: 1.9, hdgOffsetDeg: -95 },
  { label: "HARVARD 24 · CT-156 800'", speedKts: 215, altitudeAglFt: 800, relBearingDeg: -42, distNm: 2.3, hdgOffsetDeg: 65 },
  { label: "C-FBEL · B206 HELI 450'", speedKts: 110, altitudeAglFt: 450, relBearingDeg: 58, distNm: 2.0, hdgOffsetDeg: -115 },
  { label: "C-FSKY · PA28 700'", speedKts: 125, altitudeAglFt: 700, relBearingDeg: -18, distNm: 2.5, hdgOffsetDeg: 110 },
  { label: "C-GPRC · C182 550'", speedKts: 140, altitudeAglFt: 550, relBearingDeg: 72, distNm: 2.4, hdgOffsetDeg: -140 },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createInitialGates(): Record<GateId, GateState> {
  return {
    hack: { status: 'active', completedAt: null, idealStart: GATE_IDEAL_WINDOWS.hack.start, idealEnd: GATE_IDEAL_WINDOWS.hack.end, onTime: false },
    haa: { status: 'pending', completedAt: null, idealStart: GATE_IDEAL_WINDOWS.haa.start, idealEnd: GATE_IDEAL_WINDOWS.haa.end, onTime: false },
    fiveT: { status: 'pending', completedAt: null, idealStart: GATE_IDEAL_WINDOWS.fiveT.start, idealEnd: GATE_IDEAL_WINDOWS.fiveT.end, onTime: false },
    haal: { status: 'active', completedAt: null, idealStart: 0, idealEnd: 180, onTime: true },
    gsCheck: { status: 'pending', completedAt: null, idealStart: GATE_IDEAL_WINDOWS.gsCheck.start, idealEnd: GATE_IDEAL_WINDOWS.gsCheck.end, onTime: false },
    opsCheck: { status: 'pending', completedAt: null, idealStart: GATE_IDEAL_WINDOWS.opsCheck.start, idealEnd: GATE_IDEAL_WINDOWS.opsCheck.end, onTime: false },
    tpBrief: { status: 'pending', completedAt: null, idealStart: GATE_IDEAL_WINDOWS.tpBrief.start, idealEnd: GATE_IDEAL_WINDOWS.tpBrief.end, onTime: false },
    nextLegPrep: { status: 'pending', completedAt: null, idealStart: GATE_IDEAL_WINDOWS.nextLegPrep.start, idealEnd: GATE_IDEAL_WINDOWS.nextLegPrep.end, onTime: false },
  };
}

function createInitialSystems(startFuelLb = 750): SystemsGauges {
  return {
    fuel: { key: 'fuel', label: 'FUEL REM', value: startFuelLb, unit: 'LB', status: 'normal', checked: false, note: 'BALANCED' },
    hydraulics: { key: 'hydraulics', label: 'HYD PRESS', value: 2980, unit: 'PSI', status: 'normal', checked: false, note: 'NOMINAL' },
    engineTemp: { key: 'engineTemp', label: 'ITT / EGT', value: 642, unit: '°C', status: 'normal', checked: false, note: 'NOMINAL' },
    oilPressure: { key: 'oilPressure', label: 'OIL PRESS', value: 78, unit: 'PSI', status: 'normal', checked: false, note: 'NOMINAL' },
  };
}

function createFiveT(): FiveTSubItems {
  return { time: false, turn: false, track: false, throttle: false, talk: false };
}

function createTpBrief(): TPBriefSubItems {
  return { big: false, medium: false, small: false, fallbackUsed: false };
}

function createNextLegPrep(): NextLegSubItems {
  return { nextTrack: false, nextSpeed: false, nextThreats: false };
}

export class SimEngine {
  private callbacks: SimCallbacks;
  private listeners = new Set<(snap: SimSnapshot) => void>();
  private timerId: ReturnType<typeof setInterval> | null = null;
  private lastWallMs = 0;
  private accumulatorSec = 0;
  private eventSeq = 1;
  private bannerSeq = 1;

  // Session config
  private phase: SimPhase = 'preflight';
  private paused = false;
  private difficulty: DifficultyMode = 'walk';
  private timeCompression: TimeCompression = 1;
  private inputMode: InputMode = 'silent';
  private altitudeMode: AltitudeMode = 'visual';
  private targetAidMode: TargetAidMode = 'easy';
  private muted = false;
  private route: RouteTemplate = pickRandomRoute();

  // Timers & leg state
  private totalSimTime = 0;
  private legNumber: 1 | 2 = 1;
  private legSimTime = 0;
  private legDistanceNm = 0;
  private revisedEtaSec: number | null = null;
  private lastTelemetryAt = -1;
  private fuelExactLb = 750;
  private ipCrossed = false;
  private clockRunning = false;
  private clockElapsedSec = 0;
  private mapStudyRemainingSec = 0;
  private mapOpenInTpWindowSec = 0;
  private mapOpenInNextLegWindowSec = 0;
  private legTowers: ChartedTower[] = [];
  private spawnedTowerIds = new Set<string>();
  private trafficSpawnedCount = 0;
  private nextTrafficSpawnLegTime = -6;

  // Aircraft physics
  private lat = 50.435;
  private lng = -105.51;
  private crossTrackNm = 0;
  private headingDeg = 48;
  private altitudeFt = 500;
  private mslAltitudeFt = 2365;
  private vsiFpm = 0;
  private stickX = 0;
  private stickY = 0;
  private bankDeg = 0;
  private pitchDeg = 0;
  private throttlePct = 60; // 60% TRQ = 240 kt IAS (1% TRQ = 2 kts: 120 + torquePct * 2)
  private torquePct = 60;
  private iasKts = 240;
  private windHeadwindKts = 0;
  private crosswindDriftDeg = 0;
  private windActiveLabel: string | null = null;
  private bankVisualDeg = 0;
  private pitchVisualDeg = 0;

  // HAAL & drift tracking
  private haalScanAgeSec = 0;
  private longestHaalGapSec = 0;
  private haalLapseLoggedThisGap = false;
  private lowAltWarnCooldown = 0;

  // Gaze focus / Heads-down tracking
  private focusZone: FocusZone = 'outside';
  private drawerTab: DrawerTab = null;
  private headsDownDurationSec = 0;
  private maxHeadsDownStareSec = 0;
  private tunnelingLoggedThisStare = false;
  private tunnelingMinAlt = 500;
  private tunnelingMaxAlt = 500;
  private kneeboardLockedUntil = 0;
  private leg1PrepMissedPenalty = false;

  // Gates & sub-items
  private gates: Record<GateId, GateState> = createInitialGates();
  private fiveT: FiveTSubItems = createFiveT();
  private tpBrief: TPBriefSubItems = createTpBrief();
  private nextLegPrep: NextLegSubItems = createNextLegPrep();
  private systems: SystemsGauges = createInitialSystems();

  // Chaos & disruptions
  private schedule: ScheduledChaosEvent[] = [];
  private activeHazards: WindscreenHazard[] = [];
  private activeRadio: RadioCall | null = null;
  private radioBanner: RadioCall | null = null;
  private visualDenial: VisualDenial | null = null;
  private disruptionsSoFarThisLeg = 0;
  private opsCheckTime: number | null = null;
  private disruptions: DisruptionRecord[] = [];
  private events: SimEvent[] = [];
  private telemetry: TelemetrySample[] = [];
  private completedLegs: CompletedLegSummary[] = [];

  // Stats
  private hazardStats = { total: 0, acknowledged: 0, missed: 0 };
  private radioStats = {
    total: 0,
    factorHandled: 0,
    factorMissed: 0,
    nonFactorIgnored: 0,
    nonFactorInversions: 0,
  };

  // UI feedback
  private alertBanner: AlertBanner | null = null;
  private lastVoiceTranscript = '';
  private voiceListening = false;
  private debrief: DebriefReport | null = null;

  constructor(callbacks: SimCallbacks = {}) {
    this.callbacks = callbacks;
    this.headingDeg = this.route.legs[0].plannedTrackDeg;
  }

  public setCallbacks(callbacks: SimCallbacks): void {
    this.callbacks = callbacks;
  }

  public subscribe(listener: (snap: SimSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public startLoop(): void {
    if (this.timerId !== null) return;
    this.lastWallMs = Date.now();
    this.timerId = setInterval(() => {
      const now = Date.now();
      const realDelta = Math.min(0.25, (now - this.lastWallMs) / 1000);
      this.lastWallMs = now;

      if (this.phase !== 'flying' || this.paused) {
        return;
      }

      if (this.mapStudyRemainingSec > 0) {
        this.mapStudyRemainingSec = Math.max(0, this.mapStudyRemainingSec - realDelta);
        if (this.mapStudyRemainingSec <= 0) {
          this.skipMapStudy();
        } else {
          this.emit();
        }
        return;
      }

      this.accumulatorSec += realDelta * this.timeCompression;
      let stepped = false;
      while (this.accumulatorSec >= TICK_SEC) {
        this.step(TICK_SEC);
        this.accumulatorSec -= TICK_SEC;
        stepped = true;
      }
      if (stepped) {
        this.emit();
      }
    }, 50);
  }

  public stopLoop(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public configurePreFlight(opts: {
    difficulty?: DifficultyMode;
    timeCompression?: TimeCompression;
    inputMode?: InputMode;
    altitudeMode?: AltitudeMode;
    targetAidMode?: TargetAidMode;
    route?: RouteTemplate;
    muted?: boolean;
  }): void {
    if (opts.difficulty !== undefined) this.difficulty = opts.difficulty;
    if (opts.timeCompression !== undefined) this.timeCompression = opts.timeCompression;
    if (opts.inputMode !== undefined) this.inputMode = opts.inputMode;
    if (opts.altitudeMode !== undefined) this.altitudeMode = opts.altitudeMode;
    if (opts.targetAidMode !== undefined) this.targetAidMode = opts.targetAidMode;
    if (opts.route !== undefined) {
      this.route = opts.route;
      if (this.phase === 'preflight') {
        this.headingDeg = this.route.legs[0].plannedTrackDeg;
        this.mslAltitudeFt = Math.round(getTerrainElevationAt(this.route.legs[0], 0) + 500);
      }
    }
    if (opts.muted !== undefined) this.muted = opts.muted;
    this.emit();
  }

  public setAltitudeMode(mode: AltitudeMode): void {
    this.altitudeMode = mode;
    this.emit();
  }

  public setTargetAidMode(mode: TargetAidMode): void {
    this.targetAidMode = mode;
    this.emit();
  }

  public setTimeCompression(tc: TimeCompression): void {
    this.timeCompression = tc;
    this.emit();
  }

  public setInputMode(mode: InputMode): void {
    this.inputMode = mode;
    if (mode === 'silent') this.voiceListening = false;
    this.emit();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.emit();
  }

  public setVoiceState(listening: boolean, transcript?: string): void {
    this.voiceListening = listening;
    if (transcript !== undefined) this.lastVoiceTranscript = transcript;
    this.emit();
  }

  public togglePause(): void {
    if (this.phase !== 'flying') return;
    this.paused = !this.paused;
    this.lastWallMs = Date.now();
    this.emit();
  }

  public returnToPreFlight(): void {
    this.stopLoop();
    this.phase = 'preflight';
    this.paused = false;
    this.mapStudyRemainingSec = 0;
    this.drawerTab = null;
    this.debrief = null;
    this.emit();
  }

  public startSortie(opts?: {
    difficulty?: DifficultyMode;
    timeCompression?: TimeCompression;
    altitudeMode?: AltitudeMode;
    targetAidMode?: TargetAidMode;
    route?: RouteTemplate;
    seed?: number;
    startMapStudy?: boolean;
  }): void {
    if (opts?.difficulty) this.difficulty = opts.difficulty;
    if (opts?.timeCompression) this.timeCompression = opts.timeCompression;
    if (opts?.altitudeMode) this.altitudeMode = opts.altitudeMode;
    if (opts?.targetAidMode) this.targetAidMode = opts.targetAidMode;
    if (opts?.route) this.route = opts.route;

    this.mapOpenInTpWindowSec = 0;
    this.mapOpenInNextLegWindowSec = 0;

    this.phase = 'flying';
    this.paused = false;
    this.totalSimTime = 0;
    this.legNumber = 1;
    this.legSimTime = -PRE_IP_SEC;
    this.revisedEtaSec = null;
    this.lastTelemetryAt = -1;
    this.accumulatorSec = 0;
    this.lastWallMs = Date.now();
    this.ipCrossed = false;
    this.clockRunning = false;
    this.clockElapsedSec = 0;

    const leg1 = this.route.legs[0];
    const preIpNm = (240 / 3600) * PRE_IP_SEC;
    const spawnPt = destinationPoint(
      leg1.startPoint,
      (leg1.plannedTrackDeg + 180) % 360,
      preIpNm,
    );
    const startTerr = getTerrainElevationAt(leg1, 0);
    this.lat = spawnPt.lat;
    this.lng = spawnPt.lng;
    this.legDistanceNm = -preIpNm;
    this.crossTrackNm = 0;
    this.headingDeg = leg1.plannedTrackDeg;
    this.mslAltitudeFt = startTerr + 500;
    this.altitudeFt = 500;
    this.vsiFpm = 0;
    this.stickX = 0;
    this.stickY = 0;
    this.bankDeg = 0;
    this.pitchDeg = 0;
    this.throttlePct = 60;
    this.torquePct = 60;
    this.iasKts = 240;
    this.windHeadwindKts = 0;
    this.crosswindDriftDeg = 0;
    this.windActiveLabel = null;
    this.bankVisualDeg = 0;
    this.pitchVisualDeg = 0;

    this.haalScanAgeSec = 0;
    this.longestHaalGapSec = 0;
    this.haalLapseLoggedThisGap = false;
    this.lowAltWarnCooldown = 0;

    const useMapStudy = Boolean(opts?.startMapStudy);
    this.mapStudyRemainingSec = useMapStudy ? MAP_STUDY_SEC : 0;
    this.focusZone = useMapStudy ? 'map' : 'outside';
    this.drawerTab = useMapStudy ? 'kneeboard' : null;
    this.headsDownDurationSec = 0;
    this.maxHeadsDownStareSec = 0;
    this.tunnelingLoggedThisStare = false;
    this.kneeboardLockedUntil = 0;
    this.leg1PrepMissedPenalty = false;

    this.gates = createInitialGates();
    this.fiveT = createFiveT();
    this.tpBrief = createTpBrief();
    this.nextLegPrep = createNextLegPrep();
    this.fuelExactLb = this.route.initialFuelLb;
    this.systems = createInitialSystems(this.route.initialFuelLb);

    this.schedule = buildChaosSchedule(this.difficulty, opts?.seed);
    this.activeHazards = [];
    this.legTowers = buildLegTowers(leg1);
    this.spawnedTowerIds.clear();
    this.trafficSpawnedCount = 0;
    this.nextTrafficSpawnLegTime = 22;
    this.activateNearbyTowers();
    this.spawnNearbyTraffic();

    this.activeRadio = null;
    this.radioBanner = null;
    this.visualDenial = null;
    this.disruptionsSoFarThisLeg = 0;
    this.opsCheckTime = null;
    this.disruptions = [];
    this.events = [];
    this.telemetry = [];
    this.completedLegs = [];
    this.hazardStats = { total: 0, acknowledged: 0, missed: 0 };
    this.radioStats = {
      total: 0,
      factorHandled: 0,
      factorMissed: 0,
      nonFactorIgnored: 0,
      nonFactorInversions: 0,
    };
    this.debrief = null;
    this.alertBanner = null;
    this.lastVoiceTranscript = '';

    this.logEvent('system', 'SORTIE_START', `Sortie launched: ${this.route.name} (${this.difficulty.toUpperCase()})`, 'info');
    if (useMapStudy) {
      this.pushBanner('QUICK MAP STUDY (10s): Check red ^ towers, dog boxes & turn points', 'info', 10);
    } else {
      this.pushBanner(`RUN-IN (10s): HACK OVER ${this.route.ipVisualLandmark.toUpperCase()}`, 'info', 9);
    }
    this.startLoop();
    this.emit();
  }

  public skipMapStudy(): void {
    if (this.phase !== 'flying' || this.mapStudyRemainingSec <= 0) return;
    this.mapStudyRemainingSec = 0;
    this.focusZone = 'outside';
    this.drawerTab = null;
    this.headsDownDurationSec = 0;
    this.tunnelingLoggedThisStare = false;
    this.haalScanAgeSec = 0;
    this.lastWallMs = Date.now();
    this.accumulatorSec = 0;
    this.pushBanner(`RUN-IN (10s): HACK OVER ${this.route.ipVisualLandmark.toUpperCase()}`, 'info', 9);
    this.emit();
  }

  public abortToDebrief(): void {
    if (this.phase !== 'flying') return;
    this.finalizeCurrentLeg(false);
    this.finishSortie(false);
  }

  /** Deterministic single fixed tick (default 0.1s). Exported for unit testing. */
  public step(dt: number = TICK_SEC): void {
    if (this.phase !== 'flying' || this.paused) return;

    if (this.mapStudyRemainingSec > 0) {
      this.mapStudyRemainingSec = Math.max(0, this.mapStudyRemainingSec - dt);
      if (this.mapStudyRemainingSec <= 0) {
        this.skipMapStudy();
      }
      return;
    }

    this.totalSimTime += dt;
    this.legSimTime += dt;
    if (this.clockRunning) {
      this.clockElapsedSec += dt;
    }
    this.haalScanAgeSec += dt;
    if (this.haalScanAgeSec > this.longestHaalGapSec) {
      this.longestHaalGapSec = this.haalScanAgeSec;
    }

    // Track HAAL lapse > 12s
    if (this.haalScanAgeSec > 12 && !this.haalLapseLoggedThisGap) {
      this.haalLapseLoggedThisGap = true;
      this.logEvent(
        'haal',
        'HAAL_LAPSE',
        `No HAAL scan for 12s — drift rate accelerated (1.75x)`,
        'caution',
      );
      this.pushBanner('HAAL SCAN LAPSE — DRIFT ACCELERATED', 'caution', 4);
      this.callbacks.onAlertTone?.('caution');
    }

    // Heads-down gaze tracking & tunneling penalty (any interior zone)
    if (this.focusZone !== 'outside') {
      this.headsDownDurationSec += dt;
      if (this.headsDownDurationSec > this.maxHeadsDownStareSec) {
        this.maxHeadsDownStareSec = this.headsDownDurationSec;
      }
      this.tunnelingMinAlt = Math.min(this.tunnelingMinAlt, this.altitudeFt);
      this.tunnelingMaxAlt = Math.max(this.tunnelingMaxAlt, this.altitudeFt);

      if (this.headsDownDurationSec > 6.0 && !this.tunnelingLoggedThisStare) {
        this.tunnelingLoggedThisStare = true;
        const zoneLabel =
          this.focusZone === 'map'
            ? 'VFR Map / Kneeboard'
            : this.focusZone === 'systems'
              ? 'Engine & Systems'
              : this.focusZone === 'comms'
                ? 'Clock / Radio / GPS'
                : 'Flight Instruments';
        this.logEvent(
          'penalty',
          'HEADS_DOWN_TUNNELING',
          `Tunneled on ${zoneLabel} >6s (alt ${Math.round(this.altitudeFt)}' AGL). Glance in 2–4s bursts.`,
          'critical',
        );
        this.pushBanner('EYES OUTSIDE! HEADS-DOWN TUNNELING (>6s)', 'critical', 4);
        this.callbacks.onAlertTone?.('critical');
      }
    }

    // Active drift physics
    const mult = this.getDriftMultiplier();
    const t = this.totalSimTime;
    // Smooth deterministic turbulence + subtle natural tendency to wander
    const altDrift =
      (Math.sin(t * 0.43) * 2.1 + Math.cos(t * 0.97) * 1.4 - 0.55) * mult * dt;
    const hdgDrift =
      (Math.sin(t * 0.31 + 1.2) * 0.55 + Math.cos(t * 0.67) * 0.35) * mult * dt;
    const iasDrift =
      (Math.sin(t * 0.29 + 2.5) * 0.85 - 0.22) * mult * dt;

    // Smooth continuous virtual stick & throttle dynamics (realistic low-level pitch ±5.5° at 240 kts)
    const targetBank = this.stickX * 32;
    const targetPitch = this.stickY * 5.5;
    this.bankDeg += (targetBank - this.bankDeg) * Math.min(1, dt * 6.5);
    this.pitchDeg += (targetPitch - this.pitchDeg) * Math.min(1, dt * 3.8);
    if (Math.abs(this.stickX) < 0.01 && Math.abs(this.bankDeg) < 0.05) this.bankDeg = 0;
    if (Math.abs(this.stickY) < 0.01 && Math.abs(this.pitchDeg) < 0.05) this.pitchDeg = 0;

    // Exact power calibration: 60% TRQ = 240 KIAS, 1% TRQ = 2 KIAS (120 + torquePct * 2)
    this.torquePct = Math.round(clamp(this.throttlePct, 15, 100));
    const targetIas = clamp(120 + this.torquePct * 2, 150, 320);
    if (Math.abs(this.stickY) > 0.02) {
      this.iasKts = clamp(this.iasKts + (targetIas - this.iasKts) * Math.min(1, dt * 0.6) - this.pitchDeg * 0.25 * dt + iasDrift, 150, 320);
    } else {
      this.iasKts = clamp(this.iasKts + iasDrift, 150, 320);
    }

    // Heading & ground track
    this.headingDeg = normalizeDeg(this.headingDeg + this.bankDeg * 0.44 * dt + hdgDrift);
    const gsKts = this.getGroundSpeedKts();
    const trkDeg = this.getGroundTrackDeg();
    const stepNm = (gsKts / 3600) * dt;

    // Advance real geodetic position along ground track & project onto leg (signed during 10s pre-IP run-in)
    const leg = this.getCurrentLeg();
    const nextPos = destinationPoint({ lat: this.lat, lng: this.lng }, trkDeg, stepNm);
    this.lat = nextPos.lat;
    this.lng = nextPos.lng;
    const proj = projectOnLeg(nextPos, leg.startPoint, leg.endPoint, leg.plannedTrackDeg);
    this.legDistanceNm = proj.alongTrackNm;
    this.crossTrackNm = proj.crossTrackNm;

    if (this.legNumber === 1 && !this.ipCrossed && this.legDistanceNm >= 0) {
      this.ipCrossed = true;
      this.logEvent('leg', 'IP_CROSSED', `Crossed IP (${this.route.ipVisualLandmark})`, 'info');
    }

    // Active altitude dynamics (stick pitch climb/descent + MSL drift over undulating terrain)
    const prevMsl = this.mslAltitudeFt;
    const terrFt = getTerrainElevationAt(leg, Math.max(0, this.legDistanceNm));
    const climbFt = this.pitchDeg * 7.0 * dt;
    this.mslAltitudeFt = clamp(this.mslAltitudeFt + altDrift + climbFt, terrFt + 180, terrFt + 1050);
    this.altitudeFt = clamp(this.mslAltitudeFt - terrFt, 180, 1050);
    const instVsi = ((this.mslAltitudeFt - prevMsl) / dt) * 60;
    this.vsiFpm = this.vsiFpm * 0.82 + instVsi * 0.18;

    // Smooth visual bank & pitch follow physical attitude
    this.bankVisualDeg = this.bankVisualDeg * Math.pow(0.18, dt) + this.bankDeg * (1 - Math.pow(0.25, dt)) * 0.2;
    this.pitchVisualDeg = this.pitchVisualDeg * Math.pow(0.22, dt) + this.pitchDeg * (1 - Math.pow(0.25, dt)) * 0.2;

    // Authentic CT-156 Harvard II fuel burn (10 lb/min)
    this.fuelExactLb = Math.max(120, this.fuelExactLb - HARVARD_BURN_LB_PER_SEC * dt);
    this.systems.fuel.value = Math.round(this.fuelExactLb);
    if (this.fuelExactLb <= 300) {
      this.systems.fuel.status = 'caution';
      this.systems.fuel.note = 'LOW FUEL';
    }

    // Low altitude GPWS alert (delayed to <325' without exact AGL leak in visual mode)
    const warnThreshold = this.altitudeMode === 'visual' ? 325 : 350;
    if (this.lowAltWarnCooldown > 0) this.lowAltWarnCooldown -= dt;
    if (this.altitudeFt < warnThreshold && this.lowAltWarnCooldown <= 0) {
      this.lowAltWarnCooldown = 6.0;
      this.logEvent(
        'haal',
        'LOW_ALT_CRITICAL',
        `Critical low altitude: ${Math.round(this.altitudeFt)}' AGL`,
        'critical',
      );
      this.callbacks.onAlertTone?.('critical');
    }

    // Expire alert banner
    if (this.alertBanner && this.totalSimTime >= this.alertBanner.expiresAt) {
      this.alertBanner = null;
    }

    // Expire radio banner after 16s
    if (this.radioBanner && this.legSimTime >= this.radioBanner.expiresAt + 3) {
      this.radioBanner = null;
    }

    // Process scheduled chaos events
    this.processChaosEvents();

    // Update active radio expiration
    if (this.activeRadio && this.legSimTime >= this.activeRadio.expiresAt) {
      const r = this.activeRadio;
      if (r.isFactor) {
        this.radioStats.factorMissed++;
        this.logEvent('radio', 'RADIO_FACTOR_MISSED', `Missed factor 126.7 call from ${r.callsign}`, 'critical');
      } else {
        this.radioStats.nonFactorIgnored++;
        this.logEvent('radio', 'RADIO_NONFACTOR_IGNORED', `Cleanly ignored non-factor call from ${r.callsign}`, 'good');
      }
      r.handled = 'ignored';
      r.handledAt = this.totalSimTime;
      this.markDisruptionCleared(r.id);
      this.activeRadio = null;
    }

    // Activate charted leg towers & spawn/advance nearby moving traffic
    this.activateNearbyTowers();
    if (this.legSimTime >= this.nextTrafficSpawnLegTime) {
      const ambientTrafficCount = this.activeHazards.filter((h) => h.isAmbient && h.kind === 'traffic').length;
      if (ambientTrafficCount < 3) {
        this.spawnNearbyTraffic();
      }
      this.nextTrafficSpawnLegTime = this.legSimTime + 32;
    }

    // Move ambient/geodetic traffic aircraft along their 3D tracks
    for (const h of this.activeHazards) {
      if (h.geoPoint && h.headingDeg !== undefined && h.speedKts) {
        h.geoPoint = destinationPoint(h.geoPoint, h.headingDeg, (h.speedKts / 3600) * dt);
      }
    }

    // Update active hazards (ambient towers & nearby traffic do NOT trigger missed-hazard penalties)
    for (const h of this.activeHazards) {
      if (!h.isAmbient && !h.acknowledged && !h.missed && this.legSimTime >= h.passAt) {
        h.missed = true;
        this.hazardStats.missed++;
        this.logEvent('hazard', 'HAZARD_MISSED', `Passed ${h.label} without visual acknowledgement`, 'critical');
        this.pushBanner(`MISSED HAZARD: ${h.label}`, 'critical', 4);
        this.callbacks.onAlertTone?.('critical');
        this.markDisruptionCleared(h.id);
      }
    }
    this.activeHazards = this.activeHazards.filter((h) => {
      if (h.isAmbient) {
        if (this.legSimTime >= h.passAt) return false;
        if (h.geoPoint) {
          const distNm = bearingAndDistanceNm({ lat: this.lat, lng: this.lng }, h.geoPoint).distanceNm;
          if (distNm > 6.5) return false;
        }
        if (h.chartedTowerId) {
          const tw = this.legTowers.find((t) => t.id === h.chartedTowerId);
          if (tw && this.legDistanceNm > tw.distanceNm + 1.0) return false;
        }
        return true;
      }
      return this.legSimTime < h.passAt + 2.5;
    });

    // Update visual denial window
    if (this.visualDenial && this.visualDenial.active && this.legSimTime >= this.visualDenial.endTime) {
      this.visualDenial.active = false;
      this.markDisruptionCleared(`denial-${this.legNumber}-${Math.round(this.visualDenial.startTime)}`);
    }

    // Sample telemetry every 0.5s
    if (this.totalSimTime - this.lastTelemetryAt >= TELEMETRY_INTERVAL_SEC - 0.001) {
      this.lastTelemetryAt = this.totalSimTime;
      const plannedTrack = this.getCurrentLeg().plannedTrackDeg;
      const trk = this.getGroundTrackDeg();
      this.telemetry.push({
        totalTime: Number(this.totalSimTime.toFixed(1)),
        leg: this.legNumber,
        legTime: Number(this.legSimTime.toFixed(1)),
        lat: this.lat,
        lng: this.lng,
        crossTrackNm: Number(this.crossTrackNm.toFixed(2)),
        altitudeFt: Math.round(this.altitudeFt),
        mslAltitudeFt: Math.round(this.mslAltitudeFt),
        terrainElevationFt: Math.round(terrFt),
        headingDeg: Math.round(this.headingDeg),
        groundTrackDeg: Math.round(trk),
        plannedTrackDeg: plannedTrack,
        iasKts: Math.round(this.iasKts),
        groundSpeedKts: Math.round(gsKts),
        haalScanAgeSec: Number(this.haalScanAgeSec.toFixed(1)),
        drawerOpen: this.drawerTab !== null,
        headsDownDurationSec: Number(this.headsDownDurationSec.toFixed(1)),
        inAltitudeExcursion: this.altitudeFt < 425 || this.altitudeFt > 600,
        inCriticalAltitude: this.altitudeFt < 350,
        inSpeedExcursion: gsKts < 230 || gsKts > 250,
        inHeadingExcursion: Math.abs(angleDiffDeg(trk, plannedTrack)) > 10,
      });
    }

    // Silent HAA auto-completion (no prompt/banner needed — pilot flies stable or checks flight instruments)
    if (this.gates.hack.status === 'done' && this.gates.haa.status !== 'done') {
      const haaStable =
        this.legSimTime >= 2 &&
        this.altitudeFt >= 425 &&
        this.altitudeFt <= 575 &&
        Math.abs(angleDiffDeg(trkDeg, this.getCurrentLeg().plannedTrackDeg)) <= 10 &&
        gsKts >= 225 &&
        gsKts <= 255;
      if (haaStable || this.focusZone === 'flight') {
        this.completeGate('haa', 'done', this.legSimTime <= GATE_IDEAL_WINDOWS.haa.end);
        if (this.gates.fiveT.status === 'pending') this.gates.fiveT.status = 'active';
      }
    }

    // Auto-detect 5T sub-items (Time on Hack, Turn/Track/Throttle from flight state; pilot clicks RMU for Talk)
    if (this.gates.hack.status === 'done' && this.gates.fiveT.status !== 'done') {
      const activeLeg = this.getCurrentLeg();
      if (!this.fiveT.turn && Math.abs(angleDiffDeg(this.headingDeg, activeLeg.plannedTrackDeg)) <= 8) {
        this.fiveT.turn = true;
      }
      if (!this.fiveT.track && this.focusZone === 'outside' && Math.abs(this.crossTrackNm) <= 0.45) {
        this.fiveT.track = true;
      }
      if (!this.fiveT.throttle && Math.abs(gsKts - 240) <= 14) {
        this.fiveT.throttle = true;
      }
      if (Object.values(this.fiveT).every(Boolean)) {
        const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.fiveT.end;
        this.completeGate('fiveT', 'done', onTime);
        this.logEvent(
          'gate',
          'GATE_5T',
          `5T Check complete (TAD confirmed on ${activeLeg.tadFeature.name})`,
          onTime ? 'good' : 'caution',
        );
        this.pushBanner('5T COMPLETE', 'good', 3);
        this.callbacks.onAlertTone?.('gate');
        this.markWorkflowResumeForRecovery();
      }
    }

    // VFR Map study auto-credit for TP Brief (>= 120s) and Next Leg Prep (>= 135s)
    if (
      this.focusZone === 'map' &&
      this.mapStudyRemainingSec <= 0 &&
      this.totalSimTime >= this.kneeboardLockedUntil
    ) {
      if (
        this.legSimTime >= 120 &&
        this.gates.tpBrief.status !== 'done' &&
        this.gates.tpBrief.status !== 'fallback'
      ) {
        this.mapOpenInTpWindowSec += dt;
        if (this.mapOpenInTpWindowSec >= 1.2) {
          const tpDenialActive = this.visualDenial?.active && this.visualDenial.target === 'tpSmall';
          if (tpDenialActive) {
            this.advanceTpBrief('fallbackBigMed');
          } else {
            this.completeTpBriefAll();
          }
        }
      }
      if (this.legSimTime >= 135 && this.gates.nextLegPrep.status !== 'done') {
        this.mapOpenInNextLegWindowSec += dt;
        if (this.mapOpenInNextLegWindowSec >= 1.2) {
          this.nextLegPrep = { nextTrack: true, nextSpeed: true, nextThreats: true };
          const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.nextLegPrep.end;
          this.completeGate('nextLegPrep', 'done', onTime);
          this.logEvent('gate', 'GATE_NEXT_LEG', 'Next Leg Prep complete (Track / Speed / Threats verified on map)', 'good');
          this.pushBanner('NEXT LEG PREP COMPLETE', 'good', 3.5);
          this.callbacks.onAlertTone?.('gate');
          this.markWorkflowResumeForRecovery();
        }
      }
    } else {
      this.mapOpenInTpWindowSec = 0;
      this.mapOpenInNextLegWindowSec = 0;
    }

    // Auto-highlight active ideal gate windows
    this.updateActiveGateStatuses();

    // Check leg transition (Turn Point reached at 12.0 NM, lead turn onto Leg 2 near TP1, or safety timeout)
    const leadTurnToLeg2 =
      this.legNumber === 1 &&
      this.legDistanceNm >= LEG_DISTANCE_TARGET_NM - 0.65 &&
      Math.abs(angleDiffDeg(this.headingDeg, this.route.legs[1].plannedTrackDeg)) <= 35;
    const legTimeoutSec = this.legNumber === 2 ? 210 : LEG_TIMEOUT_SEC;
    if (this.legDistanceNm >= LEG_DISTANCE_TARGET_NM || leadTurnToLeg2 || this.legSimTime >= legTimeoutSec) {
      this.finalizeCurrentLeg(true);
      if (this.legNumber === 1) {
        this.transitionToLeg2();
      } else {
        this.finishSortie(true);
      }
    }
  }

  private processChaosEvents(): void {
    for (const ev of this.schedule) {
      if (ev.triggered || ev.leg !== this.legNumber || this.legSimTime < ev.triggerAt) continue;
      ev.triggered = true;

      if (ev.kind === 'radio') {
        const pool = this.route.radioPool;
        const tpl = pool[(ev.payload.radioIndex ?? 0) % pool.length];
        const call: RadioCall = {
          id: ev.id,
          leg: ev.leg,
          callsign: tpl.callsign,
          message: tpl.message,
          isFactor: ev.payload.isFactor ?? tpl.isFactor,
          altitudeText: tpl.altitudeText,
          bearingText: tpl.bearingText,
          spawnedAt: this.legSimTime,
          expiresAt: this.legSimTime + 15,
          handled: 'none',
          handledAt: null,
          spawnedTotalAt: this.totalSimTime,
        };
        this.activeRadio = call;
        this.radioBanner = call;
        this.radioStats.total++;
        this.disruptionsSoFarThisLeg++;
        this.addDisruptionRecord(ev.id, 'radio', `126.7 ${call.isFactor ? 'Factor' : 'Non-Factor'}: ${call.callsign}`);
        this.logEvent('disruption', 'RADIO_CALL', `126.7 call (${call.isFactor ? 'FACTOR' : 'Non-Factor'}): ${call.callsign} — ${call.altitudeText}`, call.isFactor ? 'caution' : 'info');
        this.callbacks.onRadioCall?.(call);
      } else if (ev.kind === 'hazard') {
        const xOff = ev.payload.hazardXOffset ?? 0.1;
        const bOff = ev.payload.hazardBearingOffsetDeg ?? Math.round(xOff * 48);
        const absB = Math.abs(bOff);
        const defaultSector: 'primary' | 'secondary' | 'tertiary' =
          absB <= 25 ? 'primary' : absB <= 54 ? 'secondary' : 'tertiary';
        const hazard: WindscreenHazard = {
          id: ev.id,
          kind: ev.payload.hazardKind ?? 'tower',
          label: ev.payload.hazardLabel ?? "300' GUYED TOWER",
          spawnedAt: this.legSimTime,
          passAt: this.legSimTime + (ev.payload.hazardDuration ?? 20),
          xOffset: xOff,
          bearingOffsetDeg: bOff,
          heightFt: ev.payload.hazardHeightFt ?? (ev.payload.hazardKind === 'tower' ? 300 : 500),
          sector: ev.payload.hazardSector ?? defaultSector,
          acknowledged: false,
          acknowledgedAt: null,
          missed: false,
        };
        this.activeHazards.push(hazard);
        this.hazardStats.total++;
        this.disruptionsSoFarThisLeg++;
        this.addDisruptionRecord(ev.id, 'hazard', hazard.label);
        this.logEvent('disruption', 'HAZARD_SPAWN', `Pop-up obstacle (${hazard.sector.toUpperCase()}): ${hazard.label}`, 'critical');
        this.callbacks.onAlertTone?.('hazard');
      } else if (ev.kind === 'visualDenial') {
        const duration = ev.payload.denialDuration ?? 26;
        const denialKind = ev.payload.denialKind ?? 'glare';
        const denial: VisualDenial = {
          active: true,
          kind: denialKind,
          target: ev.payload.denialTarget ?? 'tpSmall',
          startTime: this.legSimTime,
          endTime: this.legSimTime + duration,
          resolvedByFallback: false,
          sunHeadingDeg:
            denialKind === 'glare'
              ? normalizeDeg(this.getCurrentLeg().plannedTrackDeg + 6)
              : undefined,
        };
        this.visualDenial = denial;
        this.disruptionsSoFarThisLeg++;
        const label =
          denial.target === 'gsCheck'
            ? `${denial.kind === 'haze' ? 'Weather haze' : 'Sun glare'} obscuring GS Checkpoint`
            : `${denial.kind === 'haze' ? 'Weather haze' : 'Sun glare'} obscuring TP Small feature`;
        this.addDisruptionRecord(`denial-${this.legNumber}-${Math.round(denial.startTime)}`, 'visualDenial', label);
        this.logEvent('disruption', 'VISUAL_DENIAL', `${label} — use fallback!`, 'caution');
        this.pushBanner(`VISUAL DENIAL: ${label}`, 'caution', 6);
        this.callbacks.onAlertTone?.('caution');
      } else if (ev.kind === 'windShift') {
        this.windHeadwindKts = ev.payload.headwindDelta ?? -22;
        this.crosswindDriftDeg = ev.payload.crosswindDriftDeg ?? 9;
        this.windActiveLabel = ev.payload.windLabel ?? 'UNBRIEFED WIND SHIFT';
        this.disruptionsSoFarThisLeg++;
        this.addDisruptionRecord(ev.id, 'windShift', this.windActiveLabel);
        this.logEvent('disruption', 'WIND_SHIFT', `Wind shift active: ${this.windActiveLabel} (watch IAS vs GPS GS)`, 'caution');
        this.pushBanner(`WIND SHIFT: Check IAS vs GPS GS & Track!`, 'caution', 5);
        this.callbacks.onAlertTone?.('caution');
        // Wind shift is considered "cleared" once observed/corrected; auto-clear after 12s if not via throttle/hdg
      } else if (ev.kind === 'gaugeTrend') {
        const key = ev.payload.gaugeKey ?? 'oilPressure';
        this.systems[key].status = 'caution';
        this.systems[key].value = ev.payload.gaugeValue ?? 54;
        this.systems[key].note = ev.payload.gaugeNote ?? 'TREND LOW';
        this.logEvent('disruption', 'GAUGE_TREND', `Systems trend: ${this.systems[key].label} yellow (${this.systems[key].value} ${this.systems[key].unit})`, 'caution');
      }
    }
  }

  private updateActiveGateStatuses(): void {
    const t = this.legSimTime;
    const keys: Exclude<GateId, 'haal'>[] = [
      'hack',
      'haa',
      'fiveT',
      'gsCheck',
      'opsCheck',
      'tpBrief',
      'nextLegPrep',
    ];
    for (const k of keys) {
      const g = this.gates[k];
      if (g.status === 'pending' && t >= g.idealStart && t <= g.idealEnd + 15) {
        g.status = 'active';
      }
    }
  }

  private finalizeCurrentLeg(reachedTurnPoint: boolean): void {
    // Capture final position sample so debrief track map always ends at actual exit/abort point
    const lastSample = this.telemetry[this.telemetry.length - 1];
    if (!lastSample || Math.abs(lastSample.totalTime - this.totalSimTime) > 0.05) {
      const leg = this.getCurrentLeg();
      const plannedTrack = leg.plannedTrackDeg;
      const trk = this.getGroundTrackDeg();
      const gsKts = this.getGroundSpeedKts();
      const terrFt = getTerrainElevationAt(leg, Math.max(0, this.legDistanceNm));
      this.telemetry.push({
        totalTime: Number(this.totalSimTime.toFixed(1)),
        leg: this.legNumber,
        legTime: Number(this.legSimTime.toFixed(1)),
        lat: this.lat,
        lng: this.lng,
        crossTrackNm: Number(this.crossTrackNm.toFixed(2)),
        altitudeFt: Math.round(this.altitudeFt),
        mslAltitudeFt: Math.round(this.mslAltitudeFt),
        terrainElevationFt: Math.round(terrFt),
        headingDeg: Math.round(this.headingDeg),
        groundTrackDeg: Math.round(trk),
        plannedTrackDeg: plannedTrack,
        iasKts: Math.round(this.iasKts),
        groundSpeedKts: Math.round(gsKts),
        haalScanAgeSec: Number(this.haalScanAgeSec.toFixed(1)),
        drawerOpen: this.drawerTab !== null,
        headsDownDurationSec: Number(this.headsDownDurationSec.toFixed(1)),
        inAltitudeExcursion: this.altitudeFt < 425 || this.altitudeFt > 600,
        inCriticalAltitude: this.altitudeFt < 350,
        inSpeedExcursion: gsKts < 230 || gsKts > 250,
        inHeadingExcursion: Math.abs(angleDiffDeg(trk, plannedTrack)) > 10,
      });
    }

    // Close any open heads-down stare message
    if (this.drawerTab !== null && this.tunnelingLoggedThisStare) {
      this.logEvent(
        'system',
        'HEADS_DOWN_CLOSED',
        `Closed ${this.drawerTab} after ${this.headsDownDurationSec.toFixed(1)}s (min ${Math.round(this.tunnelingMinAlt)}' / max ${Math.round(this.tunnelingMaxAlt)}' AGL)`,
        'info',
      );
    }

    // Mark remaining incomplete gates as missed if TP reached
    const missedNextLegPrep =
      this.gates.nextLegPrep.status === 'pending' || this.gates.nextLegPrep.status === 'active';
    if (reachedTurnPoint) {
      const keys: Exclude<GateId, 'haal'>[] = [
        'hack',
        'haa',
        'fiveT',
        'gsCheck',
        'opsCheck',
        'tpBrief',
        'nextLegPrep',
      ];
      for (const k of keys) {
        if (this.gates[k].status === 'pending' || this.gates[k].status === 'active') {
          this.gates[k].status = 'missed';
        }
      }
    }

    const legDisruptions = this.disruptions.filter((d) => d.leg === this.legNumber);
    const hadMidLegDisruption = legDisruptions.some(
      (d) => d.startedLegTime >= 35 && d.startedLegTime <= (this.opsCheckTime ?? 140),
    );
    const tpAndNextLegOnTime =
      (this.gates.tpBrief.status === 'done' || this.gates.tpBrief.status === 'fallback') &&
      this.gates.tpBrief.onTime &&
      this.gates.nextLegPrep.status === 'done' &&
      this.gates.nextLegPrep.onTime;

    this.completedLegs.push({
      legNumber: this.legNumber,
      durationSec: Number(this.legSimTime.toFixed(1)),
      distanceNm: Number(this.legDistanceNm.toFixed(2)),
      gates: structuredClone(this.gates),
      disruptions: structuredClone(legDisruptions),
      opsCheckBeforeTp:
        this.gates.opsCheck.completedAt !== null &&
        (this.gates.tpBrief.completedAt === null ||
          this.gates.opsCheck.completedAt <= this.gates.tpBrief.completedAt),
      triageCompressed: this.gates.opsCheck.status === 'compressed',
      hadMidLegDisruption,
      tpAndNextLegOnTime,
      missedNextLegPrep,
      revisedEtaSec: this.revisedEtaSec,
    });
  }

  private transitionToLeg2(): void {
    const leg1MissedPrep = this.completedLegs[0]?.missedNextLegPrep ?? false;
    const leg2 = this.route.legs[1];
    const leg2Terr = getTerrainElevationAt(leg2, 0);

    this.legNumber = 2;
    this.legSimTime = 0;
    this.ipCrossed = true;
    // Do NOT overwrite lat, lng, headingDeg, bankDeg, pitchDeg, stickX, stickY:
    // Pilot must manually bank and turn onto Leg 2!
    const proj2 = projectOnLeg(
      { lat: this.lat, lng: this.lng },
      leg2.startPoint,
      leg2.endPoint,
      leg2.plannedTrackDeg,
    );
    this.legDistanceNm = proj2.alongTrackNm;
    this.crossTrackNm = proj2.crossTrackNm;
    this.focusZone = 'outside';
    this.mslAltitudeFt = clamp(this.mslAltitudeFt, leg2Terr + 180, leg2Terr + 1050);
    this.altitudeFt = clamp(this.mslAltitudeFt - leg2Terr, 180, 1050);
    this.revisedEtaSec = null;
    this.windHeadwindKts = 0;
    this.crosswindDriftDeg = 0;
    this.windActiveLabel = null;
    this.activeHazards = [];
    this.mapOpenInTpWindowSec = 0;
    this.mapOpenInNextLegWindowSec = 0;
    this.legTowers = buildLegTowers(leg2);
    this.spawnedTowerIds.clear();
    this.trafficSpawnedCount = 0;
    this.nextTrafficSpawnLegTime = 18;
    this.activateNearbyTowers();
    this.spawnNearbyTraffic();
    this.activeRadio = null;
    this.visualDenial = null;
    this.disruptionsSoFarThisLeg = 0;
    this.opsCheckTime = null;

    this.gates = createInitialGates();
    this.fiveT = createFiveT();
    if (this.clockRunning) {
      // Chronometer keeps counting up cumulatively across legs — no re-hack needed
      this.gates.hack = {
        ...this.gates.hack,
        status: 'done',
        completedAt: 0,
        onTime: true,
      };
      this.gates.haa.status = 'active';
      this.fiveT.time = true;
    }
    this.tpBrief = createTpBrief();
    this.nextLegPrep = createNextLegPrep();
    // Preserve fuel burn, reset check flags for Leg 2 Ops Check
    for (const key of ['fuel', 'hydraulics', 'engineTemp', 'oilPressure'] as GaugeKey[]) {
      this.systems[key].checked = false;
      this.systems[key].status = key === 'fuel' && this.fuelExactLb <= 300 ? 'caution' : 'normal';
      this.systems[key].note =
        key === 'fuel' ? (this.fuelExactLb <= 300 ? 'LOW FUEL' : 'BALANCED') : 'NOMINAL';
    }
    this.systems.oilPressure.value = 77;

    if (leg1MissedPrep) {
      this.leg1PrepMissedPenalty = true;
      this.kneeboardLockedUntil = this.totalSimTime + 15.0;
      this.drawerTab = null;
      this.logEvent(
        'penalty',
        'MISSED_NEXT_LEG_PREP',
        `Leg 1 Next Leg Prep skipped — VFR Map locked for 15s entering Leg 2.`,
        'critical',
      );
      this.pushBanner('NEXT LEG PREP MISSED — VFR MAP LOCKED 15s! TURN TO LEG 2', 'critical', 8);
      this.callbacks.onAlertTone?.('critical');
    } else {
      this.leg1PrepMissedPenalty = false;
      this.kneeboardLockedUntil = 0;
      this.logEvent(
        'leg',
        'LEG2_CLEAN',
        `TP1 reached — turn manually onto Leg 2 track ${String(leg2.plannedTrackDeg).padStart(3, '0')}°.`,
        'good',
      );
      this.pushBanner(
        `TP1 REACHED — TURN TO LEG 2 TRK ${String(leg2.plannedTrackDeg).padStart(3, '0')}°`,
        'good',
        7,
      );
      this.callbacks.onAlertTone?.('gate');
    }
  }

  private finishSortie(completedBothLegs: boolean): void {
    this.phase = 'debrief';
    this.paused = false;
    this.focusZone = 'outside';
    this.drawerTab = null;
    this.stopLoop();

    this.debrief = generateDebriefReport({
      route: this.route,
      routeName: this.route.name,
      difficulty: this.difficulty,
      altitudeMode: this.altitudeMode,
      timeCompression: this.timeCompression,
      totalDurationSec: Number(this.totalSimTime.toFixed(1)),
      completedBothLegs,
      legs: this.completedLegs,
      telemetry: this.telemetry,
      events: this.events,
      disruptions: this.disruptions,
      longestHaalGapSec: this.longestHaalGapSec,
      maxHeadsDownStareSec: this.maxHeadsDownStareSec,
      hazardStats: this.hazardStats,
      radioStats: this.radioStats,
    });
    this.emit();
  }

  // ── Pilot Control Inputs (Aviate / HAAL) ───────────────────────────────

  public adjustAltitude(deltaFt: number): void {
    if (this.phase !== 'flying') return;
    const terr = getTerrainElevationAt(this.getCurrentLeg(), Math.max(0, this.legDistanceNm));
    this.mslAltitudeFt = clamp(this.mslAltitudeFt + deltaFt, terr + 180, terr + 1050);
    this.altitudeFt = clamp(this.mslAltitudeFt - terr, 180, 1050);
    this.vsiFpm = clamp(this.vsiFpm + deltaFt * 14, -1800, 1800);
    this.pitchVisualDeg = clamp(deltaFt * 0.14, -6, 6);
    this.registerHaalInput();
    this.emit();
  }

  public adjustHeading(deltaDeg: number): void {
    if (this.phase !== 'flying') return;
    this.headingDeg = normalizeDeg(this.headingDeg + deltaDeg);
    this.bankVisualDeg = clamp(deltaDeg * 1.9, -16, 16);
    this.registerHaalInput();
    this.maybeRecoverWindShift();
    this.emit();
  }

  public setStickInput(x: number, y: number): void {
    this.stickX = clamp(x, -1, 1);
    this.stickY = clamp(y, -1, 1);
    if (Math.abs(this.stickX) > 0.05 || Math.abs(this.stickY) > 0.05) {
      this.registerHaalInput();
      if (Math.abs(this.stickX) > 0.05) this.maybeRecoverWindShift();
    }
  }

  public setThrottlePct(pct: number): void {
    if (this.phase !== 'flying') return;
    this.throttlePct = clamp(pct, 15, 100);
    this.torquePct = Math.round(this.throttlePct);
    this.iasKts = clamp(120 + this.torquePct * 2, 150, 320);
    this.registerHaalInput();
    this.maybeRecoverWindShift();
    this.emit();
  }

  public adjustThrottle(deltaKts: number): void {
    if (this.phase !== 'flying') return;
    this.iasKts = clamp(this.iasKts + deltaKts, 150, 320);
    this.throttlePct = clamp((this.iasKts - 120) / 2, 15, 100);
    this.torquePct = Math.round(this.throttlePct);
    this.registerHaalInput();
    this.maybeRecoverWindShift();
    this.emit();
  }

  public acknowledgeHaalScan(): void {
    if (this.phase !== 'flying') return;
    this.registerHaalInput();
    this.logEvent('haal', 'HAAL_SCAN', `HAAL scan checked (${Math.round(this.altitudeFt)}' / ${Math.round(this.getGroundSpeedKts())} kt GS / TRK ${String(Math.round(this.getGroundTrackDeg())).padStart(3, '0')}°)`, 'info');
    this.emit();
  }

  /** Called when the pilot actively pans free-look across Secondary/Tertiary lookout zones. */
  public registerLookoutScan(): void {
    if (this.phase !== 'flying') return;
    this.registerHaalInput();
    this.emit();
  }

  private registerHaalInput(): void {
    this.haalScanAgeSec = 0;
    this.haalLapseLoggedThisGap = false;

    for (const d of this.disruptions) {
      if (d.clearedAt !== null && d.recoveredHaalAt === null && this.totalSimTime >= d.clearedAt) {
        d.recoveredHaalAt = this.totalSimTime;
        this.checkDisruptionRecoveryComplete(d);
      }
    }
  }

  private maybeRecoverWindShift(): void {
    for (const d of this.disruptions) {
      if (d.kind === 'windShift' && d.clearedAt === null) {
        if (Math.abs(this.getGroundSpeedKts() - 240) <= 10 || Math.abs(angleDiffDeg(this.getGroundTrackDeg(), this.getCurrentLeg().plannedTrackDeg)) <= 6) {
          d.clearedAt = this.totalSimTime;
          d.recoveredHaalAt = this.totalSimTime;
          this.checkDisruptionRecoveryComplete(d);
        }
      }
    }
  }

  private markDisruptionCleared(id: string): void {
    const rec = this.disruptions.find((d) => d.id === id && d.clearedAt === null);
    if (rec) {
      rec.clearedAt = this.totalSimTime;
    }
  }

  private markWorkflowResumeForRecovery(): void {
    for (const d of this.disruptions) {
      if (d.clearedAt !== null && d.recoveredGateAt === null && this.totalSimTime >= d.clearedAt) {
        d.recoveredGateAt = this.totalSimTime;
        this.checkDisruptionRecoveryComplete(d);
      }
    }
  }

  private checkDisruptionRecoveryComplete(d: DisruptionRecord): void {
    if (d.clearedAt !== null && d.recoveredHaalAt !== null && d.recoveredGateAt !== null && d.recoverySec === null) {
      const doneAt = Math.max(d.recoveredHaalAt, d.recoveredGateAt);
      d.recoverySec = Number(Math.max(0.1, doneAt - d.clearedAt).toFixed(1));
    }
  }

  // ── Gaze Focus / Heads-Down Drawer ─────────────────────────────────────

  public setFocusZone(zone: FocusZone): void {
    if (this.phase !== 'flying') return;

    if (this.mapStudyRemainingSec > 0 && zone === 'outside') {
      this.skipMapStudy();
      return;
    }

    if (zone === 'map' && this.totalSimTime < this.kneeboardLockedUntil) {
      const rem = Math.ceil(this.kneeboardLockedUntil - this.totalSimTime);
      this.pushBanner(`VFR MAP LOCKED (${rem}s) — Skipped Leg 1 Next Leg Prep`, 'critical', 2.5);
      this.callbacks.onAlertTone?.('caution');
      this.emit();
      return;
    }

    const prev = this.focusZone;
    this.focusZone = zone;
    this.drawerTab = zone === 'map' ? 'kneeboard' : zone === 'systems' ? 'systems' : null;

    if (zone === 'flight') {
      // Looking at primary flight instruments refreshes the HAAL scan timer
      this.registerHaalInput();
    }

    if (prev !== 'outside' && zone === 'outside') {
      if (this.alertBanner?.text.startsWith('QUICK MAP STUDY')) {
        this.alertBanner = null;
      }
      if (this.tunnelingLoggedThisStare) {
        this.logEvent(
          'system',
          'HEADS_DOWN_CLOSED',
          `Eyes back outside from ${prev} after ${this.headsDownDurationSec.toFixed(1)}s (min ${Math.round(this.tunnelingMinAlt)}' / max ${Math.round(this.tunnelingMaxAlt)}' AGL)`,
          'info',
        );
      }
      this.headsDownDurationSec = 0;
      this.tunnelingLoggedThisStare = false;
    } else if (prev === 'outside' && zone !== 'outside') {
      this.headsDownDurationSec = 0;
      this.tunnelingLoggedThisStare = false;
      this.tunnelingMinAlt = this.altitudeFt;
      this.tunnelingMaxAlt = this.altitudeFt;
    }
    this.emit();
  }

  public setDrawerTab(tab: DrawerTab): void {
    this.setFocusZone(tab === 'kneeboard' ? 'map' : tab === 'systems' ? 'systems' : 'outside');
  }

  // ── Workflow Gate Actions ──────────────────────────────────────────────

  public triggerHack(): void {
    if (this.phase !== 'flying') return;
    if (this.gates.hack.status === 'done') return;

    const onTime = this.legSimTime >= -4.0 && this.legSimTime <= GATE_IDEAL_WINDOWS.hack.end;
    if (this.legSimTime < 0 && this.legSimTime >= -4.0) {
      this.legSimTime = 0;
      this.ipCrossed = true;
    }
    if (!this.clockRunning) {
      this.clockRunning = true;
      this.clockElapsedSec = 0;
    }
    this.completeGate('hack', 'done', onTime);
    this.fiveT.time = true;
    if (this.gates.haa.status === 'pending') this.gates.haa.status = 'active';
    this.logEvent('gate', 'GATE_HACK', `Leg ${this.legNumber} stopwatch hacked at ${formatSimTime(this.legSimTime)}`, onTime ? 'good' : 'caution');
    this.pushBanner('HACK SET — Check 126.7 RMU when ready', 'good', 3.0);
    this.callbacks.onAlertTone?.('gate');
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public triggerHaaCheck(): void {
    if (this.phase !== 'flying') return;
    this.registerHaalInput();
    if (this.gates.haa.status === 'done') {
      this.emit();
      return;
    }
    const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.haa.end;
    this.completeGate('haa', 'done', onTime);
    if (this.gates.fiveT.status === 'pending') this.gates.fiveT.status = 'active';
    this.logEvent('gate', 'GATE_HAA', `HAA Check verified (${Math.round(this.altitudeFt)}' / ${Math.round(this.getGroundSpeedKts())} kt / HDG ${String(Math.round(this.headingDeg)).padStart(3, '0')}°)`, onTime ? 'good' : 'caution');
    this.pushBanner('HAA SET — Run 5T Check (Time, Turn, Track, Throttle, Talk)', 'good', 3.5);
    this.callbacks.onAlertTone?.('gate');
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public advanceFiveT(item?: keyof FiveTSubItems): void {
    if (this.phase !== 'flying') return;
    if (this.gates.fiveT.status === 'done') return;

    if (item) {
      this.fiveT[item] = true;
    } else {
      const order: (keyof FiveTSubItems)[] = ['time', 'turn', 'track', 'throttle', 'talk'];
      const next = order.find((k) => !this.fiveT[k]);
      if (next) this.fiveT[next] = true;
    }

    if (Object.values(this.fiveT).every(Boolean)) {
      const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.fiveT.end;
      this.completeGate('fiveT', 'done', onTime);
      this.logEvent('gate', 'GATE_5T', `5T Check complete (TAD confirmed on ${this.getCurrentLeg().tadFeature.name})`, onTime ? 'good' : 'caution');
      this.pushBanner('5T COMPLETE — Maintain HAAL, prep GS Check (~1:30)', 'good', 4);
      this.callbacks.onAlertTone?.('gate');
    }
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public completeFiveTAll(): void {
    if (this.phase !== 'flying' || this.gates.fiveT.status === 'done') return;
    this.fiveT = { time: true, turn: true, track: true, throttle: true, talk: true };
    const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.fiveT.end;
    this.completeGate('fiveT', 'done', onTime);
    this.logEvent('gate', 'GATE_5T', `5T Check complete via voice/batch`, onTime ? 'good' : 'caution');
    this.pushBanner('5T COMPLETE — Maintain HAAL, prep GS Check', 'good', 3.5);
    this.callbacks.onAlertTone?.('gate');
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public completeGsCheck(mode: 'visual' | 'reviseEta' | 'fallbackTiming'): void {
    if (this.phase !== 'flying') return;
    if (this.gates.gsCheck.status === 'done' || this.gates.gsCheck.status === 'fallback') return;

    const onTime = this.legSimTime >= 65 && this.legSimTime <= GATE_IDEAL_WINDOWS.gsCheck.end;
    const gs = this.getGroundSpeedKts();
    const leg = this.getCurrentLeg();
    const remainingNm = Math.max(0, leg.distanceNm - this.legDistanceNm);
    const estRemainingSec = gs > 0 ? (remainingNm / gs) * 3600 : 90;

    if (mode === 'reviseEta') {
      this.revisedEtaSec = Math.round(this.legSimTime + estRemainingSec);
      this.completeGate('gsCheck', 'done', onTime);
      this.logEvent(
        'gate',
        'GATE_GS_REVISED',
        `GS Check: ${Math.round(gs)} kt GS — revised leg ETA to ${formatSimTime(this.revisedEtaSec)}`,
        'good',
      );
      this.pushBanner(`GS CHECK — ETA revised to ${formatSimTime(this.revisedEtaSec)}`, 'good', 4);
    } else if (mode === 'fallbackTiming') {
      const denialActive = this.visualDenial?.active && this.visualDenial.target === 'gsCheck';
      if (denialActive && this.visualDenial) {
        this.visualDenial.resolvedByFallback = true;
        this.markDisruptionCleared(`denial-${this.legNumber}-${Math.round(this.visualDenial.startTime)}`);
      }
      this.completeGate('gsCheck', 'fallback', true);
      this.logEvent(
        denialActive ? 'triage' : 'gate',
        denialActive ? 'FALLBACK_USED' : 'GATE_GS_TIMING',
        denialActive
          ? `Leg ${this.legNumber} GS checkpoint obscured — smartly used Timing Fallback (${Math.round(gs)} kt GPS GS)`
          : `GS Check completed using timing fallback`,
        denialActive ? 'good' : 'info',
      );
      this.pushBanner('GS CHECK: FALLBACK TIMING LOGGED', 'good', 3.5);
    } else {
      this.completeGate('gsCheck', 'done', onTime);
      this.logEvent(
        'gate',
        'GATE_GS_VISUAL',
        `GS Check spotted ${leg.gsCheckpoint.name} at ${formatSimTime(this.legSimTime)} (plan ${formatSimTime(leg.gsCheckpoint.splitSec)})`,
        onTime ? 'good' : 'caution',
      );
      this.pushBanner('GS CHECK LOGGED — Ready for Ops Check', 'good', 3.5);
    }

    if (this.gates.opsCheck.status === 'pending') this.gates.opsCheck.status = 'active';
    this.callbacks.onAlertTone?.(mode === 'fallbackTiming' ? 'triage' : 'gate');
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public checkSystemsGauge(key: GaugeKey): void {
    if (this.phase !== 'flying') return;
    this.systems[key].checked = true;
    this.logEvent(
      'system',
      'GAUGE_CHECK',
      `Checked ${this.systems[key].label}: ${this.systems[key].value} ${this.systems[key].unit}`,
      this.systems[key].status === 'caution' ? 'caution' : 'info',
    );
    const allChecked = (['fuel', 'hydraulics', 'engineTemp', 'oilPressure'] as GaugeKey[]).every(
      (k) => this.systems[k].checked,
    );
    if (
      allChecked &&
      this.gates.opsCheck.status !== 'done' &&
      this.gates.opsCheck.status !== 'compressed'
    ) {
      this.completeOpsCheck('full');
      return;
    }
    this.emit();
  }

  public completeOpsCheck(mode: 'full' | 'compressFuel'): void {
    if (this.phase !== 'flying') return;
    if (this.gates.opsCheck.status === 'done' || this.gates.opsCheck.status === 'compressed') return;

    // Penalize housekeeping while below 350' AGL critical altitude
    if (this.altitudeFt < 350) {
      this.logEvent(
        'penalty',
        'CRITICAL_HOUSEKEEPING',
        `Executed Ops Check while at critical altitude (${Math.round(this.altitudeFt)}' AGL). Aviate first!`,
        'critical',
      );
      this.pushBanner('PRIORITY VIOLATION: PULL UP BEFORE OPS CHECK!', 'critical', 4);
      this.callbacks.onAlertTone?.('critical');
    }

    this.opsCheckTime = this.legSimTime;
    const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.opsCheck.end;

    if (mode === 'compressFuel') {
      this.systems.fuel.checked = true;
      this.completeGate('opsCheck', 'compressed', onTime);
      const hadDisruption = this.disruptionsSoFarThisLeg > 0;
      this.logEvent(
        'triage',
        hadDisruption ? 'TRIAGE_OPS_COMPRESS' : 'GATE_OPS_COMPRESS',
        hadDisruption
          ? `Smart call compressing Ops Check to Fuel Only after mid-leg disruption — preserved Turn Point timeline.`
          : `Ops Check compressed to Fuel Only (${this.systems.fuel.value} lb).`,
        'good',
      );
      this.pushBanner(
        hadDisruption
          ? 'TRIAGE: FUEL ONLY — TIMELINE PROTECTED'
          : 'OPS CHECK: FUEL ONLY LOGGED',
        'good',
        4,
      );
      this.callbacks.onAlertTone?.('triage');
    } else {
      // Ensure all 4 gauges marked checked for full ops
      for (const k of ['fuel', 'hydraulics', 'engineTemp', 'oilPressure'] as GaugeKey[]) {
        this.systems[k].checked = true;
      }
      this.completeGate('opsCheck', 'done', onTime);
      this.logEvent(
        'gate',
        'GATE_OPS_FULL',
        `Full 4-gauge Ops Check complete at ${formatSimTime(this.legSimTime)}${onTime ? '' : ' (LATE)'}`,
        onTime ? 'good' : 'caution',
      );
      this.pushBanner(
        onTime ? 'FULL OPS CHECK COMPLETE' : 'FULL OPS CHECK COMPLETE (LATE)',
        onTime ? 'good' : 'caution',
        3.5,
      );
      this.callbacks.onAlertTone?.(onTime ? 'gate' : 'caution');
    }

    if (this.gates.tpBrief.status === 'pending') this.gates.tpBrief.status = 'active';
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public advanceTpBrief(item?: 'big' | 'medium' | 'small' | 'fallbackBigMed'): void {
    if (this.phase !== 'flying') return;
    if (this.gates.tpBrief.status === 'done' || this.gates.tpBrief.status === 'fallback') return;

    if (item === 'fallbackBigMed') {
      this.tpBrief.big = true;
      this.tpBrief.medium = true;
      this.tpBrief.fallbackUsed = true;
      const denialActive = this.visualDenial?.active && this.visualDenial.target === 'tpSmall';
      if (denialActive && this.visualDenial) {
        this.visualDenial.resolvedByFallback = true;
        this.markDisruptionCleared(`denial-${this.legNumber}-${Math.round(this.visualDenial.startTime)}`);
      }
      this.completeGate('tpBrief', 'fallback', true);
      this.logEvent(
        denialActive ? 'triage' : 'gate',
        denialActive ? 'FALLBACK_USED' : 'GATE_TP_FALLBACK',
        denialActive
          ? `Turn Point small feature washed out — pivoted to Big + Med fallback without tunneling.`
          : `Turn Point briefed via Big + Med fallback.`,
        'good',
      );
      this.pushBanner('TP BRIEF: BIG + MED FALLBACK LOCKED', 'good', 4);
      if (this.gates.nextLegPrep.status === 'pending') this.gates.nextLegPrep.status = 'active';
      this.callbacks.onAlertTone?.('triage');
      this.markWorkflowResumeForRecovery();
      this.emit();
      return;
    }

    if (item) {
      this.tpBrief[item] = true;
    } else {
      const order: ('big' | 'medium' | 'small')[] = ['big', 'medium', 'small'];
      const next = order.find((k) => !this.tpBrief[k]);
      if (next) this.tpBrief[next] = true;
    }

    if (this.tpBrief.big && this.tpBrief.medium && this.tpBrief.small) {
      const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.tpBrief.end;
      this.completeGate('tpBrief', 'done', onTime);
      this.logEvent(
        'gate',
        'GATE_TP_BRIEF',
        `TP Brief Big→Med→Small complete for ${this.getCurrentLeg().turnPoint.name}`,
        onTime ? 'good' : 'caution',
      );
      this.pushBanner('TP BRIEF COMPLETE — [8] Next Leg Prep before Turn Point', 'good', 4);
      if (this.gates.nextLegPrep.status === 'pending') this.gates.nextLegPrep.status = 'active';
      this.callbacks.onAlertTone?.('gate');
    }
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public completeTpBriefAll(): void {
    if (this.phase !== 'flying') return;
    if (this.gates.tpBrief.status === 'done' || this.gates.tpBrief.status === 'fallback') return;
    this.tpBrief = { big: true, medium: true, small: true, fallbackUsed: false };
    const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.tpBrief.end;
    this.completeGate('tpBrief', 'done', onTime);
    this.logEvent('gate', 'GATE_TP_BRIEF', `TP Brief Big→Med→Small complete`, onTime ? 'good' : 'caution');
    if (this.gates.nextLegPrep.status === 'pending') this.gates.nextLegPrep.status = 'active';
    this.callbacks.onAlertTone?.('gate');
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public advanceNextLegPrep(item?: keyof NextLegSubItems): void {
    if (this.phase !== 'flying') return;
    if (this.gates.nextLegPrep.status === 'done') return;

    if (item) {
      this.nextLegPrep[item] = true;
    } else {
      const order: (keyof NextLegSubItems)[] = ['nextTrack', 'nextSpeed', 'nextThreats'];
      const next = order.find((k) => !this.nextLegPrep[k]);
      if (next) this.nextLegPrep[next] = true;
    }

    if (Object.values(this.nextLegPrep).every(Boolean)) {
      const onTime = this.legSimTime <= GATE_IDEAL_WINDOWS.nextLegPrep.end;
      this.completeGate('nextLegPrep', 'done', onTime);
      this.logEvent('gate', 'GATE_NEXT_LEG', `Next Leg Prep complete (Track / Speed / Threats verified)`, 'good');
      this.pushBanner('NEXT LEG PREP COMPLETE — Hold HAAL to Turn Point', 'good', 4);
      this.callbacks.onAlertTone?.('gate');
    }
    this.markWorkflowResumeForRecovery();
    this.emit();
  }

  public respondRadio(action: Exclude<RadioAction, 'none'>): void {
    if (this.phase !== 'flying') return;
    const call = this.activeRadio;
    if (!call) {
      // Allow manual position check-in on 126.7 (also satisfies 5T Talk)
      if (action === 'position' && !this.fiveT.talk) {
        this.fiveT.talk = true;
        this.logEvent('radio', 'RADIO_5T_TALK', `Monitored/called 126.7 MHz Enroute ATF`, 'info');
        if (Object.values(this.fiveT).every(Boolean) && this.gates.fiveT.status !== 'done') {
          this.advanceFiveT('talk');
        } else {
          this.emit();
        }
      }
      return;
    }

    const altUnsafeForNonFactor = this.altitudeFt < 425 || this.altitudeFt > 575;
    call.handled = action;
    call.handledAt = this.totalSimTime;

    if (!call.isFactor) {
      if (action === 'ignored') {
        this.radioStats.nonFactorIgnored++;
        this.logEvent('radio', 'RADIO_NONFACTOR_IGNORED', `Recognized ${call.callsign} as non-factor and stayed on workflow.`, 'good');
        this.pushBanner('GOOD — Non-factor ignored, stay on HAAL', 'good', 3);
        this.callbacks.onAlertTone?.('gate');
      } else {
        if (altUnsafeForNonFactor) {
          this.radioStats.nonFactorInversions++;
          this.logEvent(
            'penalty',
            'PRIORITY_INVERSION_RADIO',
            `Answered non-factor 126.7 call (${call.callsign}) while at ${Math.round(this.altitudeFt)}' AGL (outside 425'–575'!).`,
            'critical',
          );
          this.pushBanner('PRIORITY INVERSION: Aviate before non-factor radio!', 'critical', 4.5);
          this.callbacks.onAlertTone?.('critical');
        } else {
          this.logEvent('radio', 'RADIO_NONFACTOR_CALLED', `Transmitted unnecessarily to non-factor ${call.callsign}`, 'caution');
          this.pushBanner('Non-factor call — conserve bandwidth', 'caution', 3);
        }
      }
    } else {
      // Factor traffic
      if (action === 'conflict' || action === 'position') {
        this.radioStats.factorHandled++;
        if (!this.fiveT.talk) this.fiveT.talk = true;
        this.logEvent('radio', 'RADIO_FACTOR_GOOD', `Handled factor 126.7 conflict (${call.callsign}, ${call.altitudeText}) via ${action === 'conflict' ? 'Conflict Call' : 'Position Call'}.`, 'good');
        this.pushBanner(`FACTOR TRAFFIC HANDLED — Snap back to HAAL!`, 'good', 3.5);
        this.callbacks.onAlertTone?.('gate');
      } else {
        this.radioStats.factorMissed++;
        this.logEvent('radio', 'RADIO_FACTOR_MISSED', `Ignored FACTOR traffic from ${call.callsign} (${call.altitudeText})!`, 'critical');
        this.pushBanner(`CAUTION: Ignored factor traffic (${call.callsign})`, 'critical', 4);
        this.callbacks.onAlertTone?.('critical');
      }
    }

    this.markDisruptionCleared(call.id);
    this.activeRadio = null;
    this.radioBanner = { ...call, expiresAt: this.legSimTime + 1.5 };
    this.emit();
  }

  public acknowledgeHazard(hazardId?: string): void {
    if (this.phase !== 'flying') return;
    const target = hazardId
      ? this.activeHazards.find((h) => h.id === hazardId && !h.acknowledged && !h.missed)
      : this.activeHazards.find((h) => !h.acknowledged && !h.missed);
    if (!target) return;

    target.acknowledged = true;
    target.acknowledgedAt = this.legSimTime;
    this.hazardStats.acknowledged++;
    this.registerHaalInput();
    if (!target.isAmbient) {
      this.markDisruptionCleared(target.id);
    }
    this.logEvent('hazard', 'HAZARD_ACK', `Spotted & acknowledged ${target.label}`, 'good');
    this.pushBanner(`VISUAL CLEAR: ${target.label}`, 'good', 3);
    this.callbacks.onAlertTone?.('gate');
    this.emit();
  }

  private activateNearbyTowers(): void {
    const pos = { lat: this.lat, lng: this.lng };
    for (const tw of this.legTowers) {
      if (this.spawnedTowerIds.has(tw.id)) continue;
      const distNm = bearingAndDistanceNm(pos, tw.point).distanceNm;
      if (distNm <= 4.6) {
        this.spawnedTowerIds.add(tw.id);
        this.activeHazards.push({
          id: tw.id,
          kind: 'tower',
          label: tw.label,
          spawnedAt: this.legSimTime,
          passAt: this.legSimTime + 90,
          xOffset: Math.max(-0.6, Math.min(0.6, tw.lateralNm * 0.45)),
          bearingOffsetDeg: tw.lateralNm * 18,
          heightFt: tw.heightFt,
          sector: tw.sector,
          acknowledged: false,
          acknowledgedAt: null,
          missed: false,
          geoPoint: { ...tw.point },
          isAmbient: true,
          chartedTowerId: tw.id,
        });
      }
    }
  }

  private spawnNearbyTraffic(): void {
    const leg = this.getCurrentLeg();
    const tpl = NEARBY_TRAFFIC_POOL[this.trafficSpawnedCount % NEARBY_TRAFFIC_POOL.length];
    const seq = this.trafficSpawnedCount++;
    const absRel = Math.abs(tpl.relBearingDeg);
    const sector: 'primary' | 'secondary' | 'tertiary' =
      absRel <= 28 ? 'primary' : absRel <= 56 ? 'secondary' : 'tertiary';
    const spawnBearing = normalizeDeg(leg.plannedTrackDeg + tpl.relBearingDeg);
    const geoPoint = destinationPoint({ lat: this.lat, lng: this.lng }, spawnBearing, tpl.distNm);
    const headingDeg = normalizeDeg(leg.plannedTrackDeg + tpl.hdgOffsetDeg);

    this.activeHazards.push({
      id: `tfc-l${this.legNumber}-${seq}`,
      kind: 'traffic',
      label: tpl.label,
      spawnedAt: this.legSimTime,
      passAt: this.legSimTime + 55,
      xOffset: Math.max(-0.6, Math.min(0.6, tpl.relBearingDeg / 85)),
      bearingOffsetDeg: tpl.relBearingDeg,
      heightFt: tpl.altitudeAglFt,
      altitudeAglFt: tpl.altitudeAglFt,
      headingDeg,
      speedKts: tpl.speedKts,
      sector,
      acknowledged: false,
      acknowledgedAt: null,
      missed: false,
      geoPoint,
      isAmbient: true,
    });
  }

  // ── Internal helpers ───────────────────────────────────────────────────

  private completeGate(
    gateId: Exclude<GateId, 'haal'>,
    status: 'done' | 'compressed' | 'fallback',
    onTime: boolean,
  ): void {
    this.gates[gateId].status = status;
    this.gates[gateId].completedAt = Number(this.legSimTime.toFixed(1));
    this.gates[gateId].onTime = onTime;
  }

  private addDisruptionRecord(id: string, kind: DisruptionRecord['kind'], label: string): void {
    this.disruptions.push({
      id,
      leg: this.legNumber,
      kind,
      label,
      startedAt: this.totalSimTime,
      startedLegTime: this.legSimTime,
      clearedAt: null,
      recoveredHaalAt: null,
      recoveredGateAt: null,
      recoverySec: null,
    });
  }

  private logEvent(
    category: SimEvent['category'],
    code: string,
    message: string,
    severity: SimEvent['severity'],
  ): void {
    this.events.push({
      id: this.eventSeq++,
      totalTime: Number(this.totalSimTime.toFixed(1)),
      leg: this.legNumber,
      legTime: Number(this.legSimTime.toFixed(1)),
      category,
      code,
      message,
      severity,
    });
  }

  private pushBanner(text: string, severity: AlertBanner['severity'], durationSec: number): void {
    this.alertBanner = {
      id: this.bannerSeq++,
      text,
      severity,
      expiresAt: this.totalSimTime + durationSec,
    };
  }

  public getCurrentLeg() {
    return this.route.legs[this.legNumber - 1];
  }

  public getGroundSpeedKts(): number {
    return clamp(this.iasKts + this.windHeadwindKts, 160, 310);
  }

  public getGroundTrackDeg(): number {
    return normalizeDeg(this.headingDeg + this.crosswindDriftDeg);
  }

  public getDriftMultiplier(): number {
    let mult = 1.0;
    if (this.focusZone === 'flight') mult *= 1.35;
    else if (this.focusZone !== 'outside') mult *= 2.0;
    if (this.haalScanAgeSec > 12) mult *= 1.75;
    return mult;
  }

  public getSnapshot(): SimSnapshot {
    const leg = this.getCurrentLeg();
    return {
      phase: this.phase,
      paused: this.paused,
      difficulty: this.difficulty,
      timeCompression: this.timeCompression,
      inputMode: this.inputMode,
      altitudeMode: this.altitudeMode,
      targetAidMode: this.targetAidMode,
      muted: this.muted,
      route: this.route,

      totalSimTime: this.totalSimTime,
      legNumber: this.legNumber,
      legSimTime: this.legSimTime,
      legDistanceNm: this.legDistanceNm,
      revisedEtaSec: this.revisedEtaSec,
      ipCrossed: this.ipCrossed,
      preIpRemainingSec: this.legNumber === 1 && !this.ipCrossed ? Math.max(0, -this.legSimTime) : 0,
      mapStudyRemainingSec: this.mapStudyRemainingSec,
      clockRunning: this.clockRunning,
      clockElapsedSec: this.clockElapsedSec,

      lat: this.lat,
      lng: this.lng,
      crossTrackNm: this.crossTrackNm,
      headingDeg: this.headingDeg,
      groundTrackDeg: this.getGroundTrackDeg(),
      plannedTrackDeg: leg.plannedTrackDeg,
      altitudeFt: this.altitudeFt,
      mslAltitudeFt: this.mslAltitudeFt,
      terrainElevationFt: getTerrainElevationAt(leg, Math.max(0, this.legDistanceNm)),
      vsiFpm: this.vsiFpm,
      bankDeg: this.bankDeg,
      pitchDeg: this.pitchDeg,
      throttlePct: this.throttlePct,
      torquePct: this.torquePct,
      iasKts: this.iasKts,
      groundSpeedKts: this.getGroundSpeedKts(),
      windHeadwindKts: this.windHeadwindKts,
      crosswindDriftDeg: this.crosswindDriftDeg,
      windActiveLabel: this.windActiveLabel,

      haalScanAgeSec: this.haalScanAgeSec,
      longestHaalGapSec: this.longestHaalGapSec,
      driftMultiplier: this.getDriftMultiplier(),
      bankVisualDeg: this.bankVisualDeg,
      pitchVisualDeg: this.pitchVisualDeg,

      focusZone: this.focusZone,
      drawerTab: this.drawerTab,
      headsDownDurationSec: this.headsDownDurationSec,
      kneeboardLockedRemainingSec: Math.max(0, this.kneeboardLockedUntil - this.totalSimTime),
      leg1PrepMissedPenalty: this.leg1PrepMissedPenalty,

      gates: {
        hack: { ...this.gates.hack },
        haa: { ...this.gates.haa },
        fiveT: { ...this.gates.fiveT },
        haal: { ...this.gates.haal },
        gsCheck: { ...this.gates.gsCheck },
        opsCheck: { ...this.gates.opsCheck },
        tpBrief: { ...this.gates.tpBrief },
        nextLegPrep: { ...this.gates.nextLegPrep },
      },
      fiveT: { ...this.fiveT },
      tpBrief: { ...this.tpBrief },
      nextLegPrep: { ...this.nextLegPrep },
      systems: {
        fuel: { ...this.systems.fuel },
        hydraulics: { ...this.systems.hydraulics },
        engineTemp: { ...this.systems.engineTemp },
        oilPressure: { ...this.systems.oilPressure },
      },

      activeHazards: this.activeHazards.map((h) => ({
        ...h,
        geoPoint: h.geoPoint ? { ...h.geoPoint } : undefined,
      })),
      activeRadio: this.activeRadio ? { ...this.activeRadio } : null,
      radioBanner: this.radioBanner ? { ...this.radioBanner } : null,
      visualDenial: this.visualDenial ? { ...this.visualDenial } : null,
      disruptionsSoFarThisLeg: this.disruptionsSoFarThisLeg,

      alertBanner: this.alertBanner ? { ...this.alertBanner } : null,
      lastVoiceTranscript: this.lastVoiceTranscript,
      voiceListening: this.voiceListening,

      debrief: this.debrief,
    };
  }
}

export { TICK_SEC };
