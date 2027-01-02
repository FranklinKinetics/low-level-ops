export type DifficultyMode = 'crawl' | 'walk' | 'run';
export type TimeCompression = 1 | 1.5;
export type InputMode = 'silent' | 'voice';
export type AltitudeMode = 'visual' | 'radalt';
export type TargetAidMode = 'easy' | 'hard';
export type DrawerTab = 'kneeboard' | 'systems' | null;
export type FocusZone = 'outside' | 'flight' | 'comms' | 'systems' | 'map';
export type SimPhase = 'preflight' | 'flying' | 'debrief';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export type GateId =
  | 'hack'
  | 'haa'
  | 'fiveT'
  | 'haal'
  | 'gsCheck'
  | 'opsCheck'
  | 'tpBrief'
  | 'nextLegPrep';

export type GateStatus =
  | 'pending'
  | 'active'
  | 'done'
  | 'compressed'
  | 'fallback'
  | 'missed';

export interface GateState {
  status: GateStatus;
  completedAt: number | null; // leg-relative sim seconds
  idealStart: number;
  idealEnd: number;
  onTime: boolean;
}

export interface FiveTSubItems {
  time: boolean;
  turn: boolean;
  track: boolean;
  throttle: boolean;
  talk: boolean;
}

export interface TPBriefSubItems {
  big: boolean;
  medium: boolean;
  small: boolean;
  fallbackUsed: boolean;
}

export interface NextLegSubItems {
  nextTrack: boolean;
  nextSpeed: boolean;
  nextThreats: boolean;
}

export type GaugeKey = 'fuel' | 'hydraulics' | 'engineTemp' | 'oilPressure';

export interface GaugeState {
  key: GaugeKey;
  label: string;
  value: number;
  unit: string;
  status: 'normal' | 'caution';
  checked: boolean;
  note: string;
}

export type SystemsGauges = Record<GaugeKey, GaugeState>;

export type HazardKind = 'tower' | 'traffic' | 'birds';

export interface WindscreenHazard {
  id: string;
  kind: HazardKind;
  label: string;
  spawnedAt: number; // leg-relative sim sec
  passAt: number; // leg-relative sim sec
  xOffset: number; // -0.6 to 0.6 normalized screen offset
  bearingOffsetDeg: number; // relative to planned track (-78..+78)
  heightFt: number; // physical height (e.g. 300 ft for guyed towers)
  sector: 'primary' | 'secondary' | 'tertiary';
  acknowledged: boolean;
  acknowledgedAt: number | null;
  missed: boolean;
  geoPoint?: GeoPoint;
  headingDeg?: number;
  speedKts?: number;
  altitudeAglFt?: number;
  isAmbient?: boolean;
  chartedTowerId?: string;
}

export interface RadioCallTemplate {
  callsign: string;
  message: string;
  isFactor: boolean;
  altitudeText: string;
  bearingText: string;
}

export type RadioAction = 'none' | 'ignored' | 'position' | 'conflict';

export interface RadioCall {
  id: string;
  leg: 1 | 2;
  callsign: string;
  message: string;
  isFactor: boolean;
  altitudeText: string;
  bearingText: string;
  spawnedAt: number; // leg-relative sim sec
  expiresAt: number; // leg-relative sim sec
  handled: RadioAction;
  handledAt: number | null; // total sim sec
  spawnedTotalAt: number; // total sim sec
}

export interface VisualDenial {
  active: boolean;
  kind: 'glare' | 'haze';
  target: 'gsCheck' | 'tpSmall';
  startTime: number; // leg-relative sim sec
  endTime: number; // leg-relative sim sec
  resolvedByFallback: boolean;
  sunHeadingDeg?: number;
}

export interface TerrainFeature {
  kind: 'river' | 'road' | 'rail' | 'town' | 'forest' | 'ridge';
  lateralOffset: number; // -1.2 to 1.2
  width: number;
  color: string;
  startNm: number;
  endNm: number;
  label?: string;
}

export interface LegPlan {
  legNumber: 1 | 2;
  name: string;
  plannedTrackDeg: number;
  distanceNm: number;
  durationSec: number; // 180s = 3:00 at 240 kts GS
  targetAltFt: number;
  targetGsKts: number;
  startPoint: GeoPoint;
  gsPoint: GeoPoint;
  endPoint: GeoPoint;
  terrainElevation: {
    baseFt: number;
    minFt: number;
    maxFt: number;
    amp1Ft: number;
    amp2Ft: number;
    phase: number;
  };
  tadFeature: {
    name: string;
    description: string;
  };
  gsCheckpoint: {
    name: string;
    kind: 'bridge' | 'quarry' | 'solar' | 'railyard' | 'sawmill' | 'gravel';
    distanceNm: number;
    splitSec: number;
  };
  turnPoint: {
    name: string;
    big: string;
    medium: string;
    small: string;
    bigKind: 'lake' | 'interchange' | 'riverBend' | 'reservoir' | 'industrial';
    mediumKind: 'dam' | 'grain' | 'windmills' | 'pump' | 'marina' | 'racetrack';
    smallKind: 'waterTower' | 'silo' | 'barn' | 'relayTower' | 'lodge' | 'fuelDepot';
  };
  nextLegThreats: string[];
  terrainFeatures: TerrainFeature[];
}

export interface RouteTemplate {
  id: string;
  name: string;
  callsign: string;
  sector: string;
  initialFuelLb: number;
  ipVisualLandmark: string;
  description: string;
  legs: [LegPlan, LegPlan];
  radioPool: RadioCallTemplate[];
}

export type ChaosEventKind =
  | 'radio'
  | 'hazard'
  | 'visualDenial'
  | 'windShift'
  | 'gaugeTrend';

export interface ScheduledChaosEvent {
  id: string;
  leg: 1 | 2;
  triggerAt: number; // leg-relative sim sec
  kind: ChaosEventKind;
  triggered: boolean;
  payload: {
    radioIndex?: number;
    isFactor?: boolean;
    hazardKind?: HazardKind;
    hazardLabel?: string;
    hazardDuration?: number;
    hazardXOffset?: number;
    hazardBearingOffsetDeg?: number;
    hazardHeightFt?: number;
    hazardSector?: 'primary' | 'secondary' | 'tertiary';
    denialKind?: 'glare' | 'haze';
    denialTarget?: 'gsCheck' | 'tpSmall';
    denialDuration?: number;
    headwindDelta?: number; // negative = headwind reduces GS
    crosswindDriftDeg?: number; // positive = pushes track right
    windLabel?: string;
    gaugeKey?: GaugeKey;
    gaugeValue?: number;
    gaugeNote?: string;
  };
}

export type SimEventCategory =
  | 'system'
  | 'gate'
  | 'haal'
  | 'disruption'
  | 'radio'
  | 'hazard'
  | 'penalty'
  | 'triage'
  | 'leg';

export interface SimEvent {
  id: number;
  totalTime: number;
  leg: 1 | 2;
  legTime: number;
  category: SimEventCategory;
  code: string;
  message: string;
  severity: 'info' | 'good' | 'caution' | 'critical';
  meta?: Record<string, number | string | boolean>;
}

export interface TelemetrySample {
  totalTime: number;
  leg: 1 | 2;
  legTime: number;
  lat: number;
  lng: number;
  crossTrackNm: number;
  altitudeFt: number;
  mslAltitudeFt: number;
  terrainElevationFt: number;
  headingDeg: number;
  groundTrackDeg: number;
  plannedTrackDeg: number;
  iasKts: number;
  groundSpeedKts: number;
  haalScanAgeSec: number;
  drawerOpen: boolean;
  headsDownDurationSec: number;
  inAltitudeExcursion: boolean;
  inCriticalAltitude: boolean;
  inSpeedExcursion: boolean;
  inHeadingExcursion: boolean;
}

export interface DisruptionRecord {
  id: string;
  leg: 1 | 2;
  kind: ChaosEventKind;
  label: string;
  startedAt: number; // total sim sec
  startedLegTime: number;
  clearedAt: number | null; // total sim sec
  recoveredHaalAt: number | null;
  recoveredGateAt: number | null;
  recoverySec: number | null;
}

export interface CompletedLegSummary {
  legNumber: 1 | 2;
  durationSec: number;
  distanceNm: number;
  gates: Record<GateId, GateState>;
  disruptions: DisruptionRecord[];
  opsCheckBeforeTp: boolean;
  triageCompressed: boolean;
  hadMidLegDisruption: boolean;
  tpAndNextLegOnTime: boolean;
  missedNextLegPrep: boolean;
  revisedEtaSec: number | null;
}

export interface AlertBanner {
  id: number;
  text: string;
  severity: 'info' | 'good' | 'caution' | 'critical';
  expiresAt: number; // real timestamp or total sim sec
}

export interface SimSnapshot {
  phase: SimPhase;
  paused: boolean;
  difficulty: DifficultyMode;
  timeCompression: TimeCompression;
  inputMode: InputMode;
  altitudeMode: AltitudeMode;
  targetAidMode: TargetAidMode;
  muted: boolean;
  route: RouteTemplate;

  totalSimTime: number;
  legNumber: 1 | 2;
  legSimTime: number;
  legDistanceNm: number;
  revisedEtaSec: number | null;
  ipCrossed: boolean;
  preIpRemainingSec: number;
  mapStudyRemainingSec: number;
  clockRunning: boolean;
  clockElapsedSec: number;

  // Aircraft state
  lat: number;
  lng: number;
  crossTrackNm: number;
  headingDeg: number;
  groundTrackDeg: number;
  plannedTrackDeg: number;
  altitudeFt: number;
  mslAltitudeFt: number;
  terrainElevationFt: number;
  vsiFpm: number;
  bankDeg: number;
  pitchDeg: number;
  throttlePct: number;
  torquePct: number;
  iasKts: number;
  groundSpeedKts: number;
  windHeadwindKts: number;
  crosswindDriftDeg: number;
  windActiveLabel: string | null;

  // Drift & HAAL
  haalScanAgeSec: number;
  longestHaalGapSec: number;
  driftMultiplier: number;
  bankVisualDeg: number;
  pitchVisualDeg: number;

  // Gaze focus / Heads-down drawer
  focusZone: FocusZone;
  drawerTab: DrawerTab;
  headsDownDurationSec: number;
  kneeboardLockedRemainingSec: number;
  leg1PrepMissedPenalty: boolean;

  // Workflow state
  gates: Record<GateId, GateState>;
  fiveT: FiveTSubItems;
  tpBrief: TPBriefSubItems;
  nextLegPrep: NextLegSubItems;
  systems: SystemsGauges;

  // Active disruptions
  activeHazards: WindscreenHazard[];
  activeRadio: RadioCall | null;
  radioBanner: RadioCall | null;
  visualDenial: VisualDenial | null;
  disruptionsSoFarThisLeg: number;

  // Notifications
  alertBanner: AlertBanner | null;
  lastVoiceTranscript: string;
  voiceListening: boolean;

  // Debrief
  debrief: DebriefReport | null;
}

export interface CoachingCallout {
  timestamp: string;
  severity: 'good' | 'caution' | 'critical' | 'info';
  title: string;
  detail: string;
}

export interface DebriefReport {
  route: RouteTemplate;
  routeName: string;
  difficulty: DifficultyMode;
  altitudeMode: AltitudeMode;
  timeCompression: TimeCompression;
  totalDurationSec: number;
  completedBothLegs: boolean;
  overallScore: number; // 0-100
  grade: 'CHECKRIDE PASS' | 'PROFICIENT' | 'MARGINAL' | 'UNSATISFACTORY';
  trackStats: {
    maxCrossTrackNm: number;
    avgCrossTrackNm: number;
    onCorridorPct: number;
  };

  // Priority pillar scores (normalized 0-100 for display)
  aviateScore: number;
  navigateScore: number;
  communicateScore: number;
  housekeepingScore: number;

  // Core metrics
  haalDisciplinePct: number;
  altitudeSafePct: number;
  speedSafePct: number;
  headingSafePct: number;
  longestHaalGapSec: number;
  maxHeadsDownStareSec: number;
  avgRecoveryTimeSec: number | null;
  triageBonusPts: number;
  penaltyPts: number;

  gateCounts: {
    onTime: number;
    smartCompressed: number;
    late: number;
    missed: number;
  };

  hazardStats: {
    total: number;
    acknowledged: number;
    missed: number;
  };

  radioStats: {
    total: number;
    factorHandled: number;
    factorMissed: number;
    nonFactorIgnored: number;
    nonFactorInversions: number;
  };

  legs: CompletedLegSummary[];
  telemetry: TelemetrySample[];
  events: SimEvent[];
  disruptions: DisruptionRecord[];
  coachingCallouts: CoachingCallout[];
}

export const GATE_ORDER: GateId[] = [
  'hack',
  'haa',
  'fiveT',
  'haal',
  'gsCheck',
  'opsCheck',
  'tpBrief',
  'nextLegPrep',
];

export const GATE_LABELS: Record<GateId, string> = {
  hack: 'HACK',
  haa: 'HAA',
  fiveT: '5T',
  haal: 'HAAL',
  gsCheck: 'GS CHK',
  opsCheck: 'OPS CHK',
  tpBrief: 'TP BRIEF',
  nextLegPrep: 'NEXT LEG',
};

export const GATE_IDEAL_WINDOWS: Record<
  Exclude<GateId, 'haal'>,
  { start: number; end: number }
> = {
  hack: { start: 0, end: 12 },
  haa: { start: 5, end: 28 },
  fiveT: { start: 15, end: 55 },
  gsCheck: { start: 75, end: 105 },
  opsCheck: { start: 105, end: 135 },
  tpBrief: { start: 135, end: 168 },
  nextLegPrep: { start: 150, end: 178 },
};
