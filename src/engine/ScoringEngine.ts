import type {
  AltitudeMode,
  CoachingCallout,
  CompletedLegSummary,
  DebriefReport,
  DifficultyMode,
  DisruptionRecord,
  GateId,
  RouteTemplate,
  SimEvent,
  TelemetrySample,
  TimeCompression,
} from './types';

export function formatSimTime(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

export function angleDiffDeg(a: number, b: number): number {
  let diff = ((a - b + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

export interface ScoringInput {
  route: RouteTemplate;
  routeName: string;
  difficulty: DifficultyMode;
  altitudeMode: AltitudeMode;
  timeCompression: TimeCompression;
  totalDurationSec: number;
  completedBothLegs: boolean;
  legs: CompletedLegSummary[];
  telemetry: TelemetrySample[];
  events: SimEvent[];
  disruptions: DisruptionRecord[];
  longestHaalGapSec: number;
  maxHeadsDownStareSec: number;
  hazardStats: { total: number; acknowledged: number; missed: number };
  radioStats: {
    total: number;
    factorHandled: number;
    factorMissed: number;
    nonFactorIgnored: number;
    nonFactorInversions: number;
  };
}

const SCORED_GATES: Exclude<GateId, 'haal'>[] = [
  'hack',
  'haa',
  'fiveT',
  'gsCheck',
  'opsCheck',
  'tpBrief',
  'nextLegPrep',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function generateDebriefReport(input: ScoringInput): DebriefReport {
  const {
    route,
    routeName,
    difficulty,
    altitudeMode,
    timeCompression,
    totalDurationSec,
    completedBothLegs,
    legs,
    telemetry,
    events,
    disruptions,
    longestHaalGapSec,
    maxHeadsDownStareSec,
    hazardStats,
    radioStats,
  } = input;

  // ── 1. HAAL Telemetry compliance ───────────────────────────────────────
  const sampleCount = telemetry.length || 1;
  let altSafe = 0;
  let spdSafe = 0;
  let hdgSafe = 0;
  let allSafe = 0;
  let criticalCount = 0;
  let maxXtk = 0;
  let sumXtk = 0;
  let onCorridor = 0;

  for (const s of telemetry) {
    const aOk = s.altitudeFt >= 450 && s.altitudeFt <= 550;
    const spOk = s.groundSpeedKts >= 230 && s.groundSpeedKts <= 250;
    const hOk = Math.abs(angleDiffDeg(s.groundTrackDeg, s.plannedTrackDeg)) <= 10;
    const absXtk = Math.abs(s.crossTrackNm ?? 0);
    if (absXtk > maxXtk) maxXtk = absXtk;
    sumXtk += absXtk;
    if (absXtk <= 0.5) onCorridor++;
    if (aOk) altSafe++;
    if (spOk) spdSafe++;
    if (hOk) hdgSafe++;
    if (aOk && spOk && hOk) allSafe++;
    if (s.inCriticalAltitude) criticalCount++;
  }

  const trackStats = {
    maxCrossTrackNm: Number(maxXtk.toFixed(2)),
    avgCrossTrackNm: telemetry.length ? Number((sumXtk / telemetry.length).toFixed(2)) : 0,
    onCorridorPct: telemetry.length ? Math.round((onCorridor / telemetry.length) * 100) : 100,
  };

  const altitudeSafePct = telemetry.length ? Math.round((altSafe / sampleCount) * 100) : 100;
  const speedSafePct = telemetry.length ? Math.round((spdSafe / sampleCount) * 100) : 100;
  const headingSafePct = telemetry.length ? Math.round((hdgSafe / sampleCount) * 100) : 100;
  const haalDisciplinePct = telemetry.length ? Math.round((allSafe / sampleCount) * 100) : 100;

  // ── 2. Gate Integrity & Triage Bonus ───────────────────────────────────
  const gateCounts = {
    onTime: 0,
    smartCompressed: 0,
    late: 0,
    missed: 0,
  };

  let triageBonusPts = 0;
  let navEarned = 0;
  let navPossible = 0;

  for (const leg of legs) {
    for (const gid of SCORED_GATES) {
      const g = leg.gates[gid];
      const weight = gid === 'opsCheck' ? 10 : gid === 'nextLegPrep' || gid === 'tpBrief' ? 18 : 14;
      navPossible += weight;

      if (g.status === 'compressed') {
        gateCounts.smartCompressed++;
        // Smart compression counts at full weight for navigation timing if completed on time
        navEarned += g.onTime ? weight : weight * 0.7;
      } else if (g.status === 'fallback') {
        gateCounts.smartCompressed++;
        navEarned += weight * 0.95;
      } else if (g.status === 'done') {
        if (g.onTime) {
          gateCounts.onTime++;
          navEarned += weight;
        } else {
          gateCounts.late++;
          // Late Full Ops Check intentionally scores lower than smart compressed Ops Check under disruption
          navEarned += gid === 'opsCheck' ? weight * 0.35 : weight * 0.6;
        }
      } else {
        gateCounts.missed++;
      }
    }

    // Explicit Smart Shedding / Triage Bonus:
    // Reward compressing Ops Check to Fuel Only after a mid-leg disruption while keeping TP Brief & Next Leg Prep on time
    if (leg.triageCompressed && leg.hadMidLegDisruption && leg.tpAndNextLegOnTime) {
      triageBonusPts += 15;
    } else if (leg.triageCompressed && leg.tpAndNextLegOnTime) {
      triageBonusPts += 8;
    }
  }

  // ── 3. Priority Inversion & Tunneling Penalties ────────────────────────
  const penaltyEvents = events.filter((e) => e.category === 'penalty');
  let penaltyPts = 0;
  for (const ev of penaltyEvents) {
    if (ev.code === 'PRIORITY_INVERSION_RADIO') penaltyPts += 10;
    else if (ev.code === 'HEADS_DOWN_TUNNELING') penaltyPts += 8;
    else if (ev.code === 'CRITICAL_HOUSEKEEPING') penaltyPts += 12;
    else if (ev.code === 'MISSED_NEXT_LEG_PREP') penaltyPts += 8;
    else penaltyPts += 4;
  }

  // ── 4. Priority Pillar Scores (0-100) ──────────────────────────────────
  const hazardRatio =
    hazardStats.total > 0 ? hazardStats.acknowledged / hazardStats.total : 1;
  const criticalPenalty = clamp((criticalCount / sampleCount) * 80, 0, 35);
  const aviateScore = clamp(
    Math.round(
      altitudeSafePct * 0.45 +
        hazardRatio * 35 +
        headingSafePct * 0.1 +
        speedSafePct * 0.1 -
        criticalPenalty,
    ),
    0,
    100,
  );

  const navigateScore = clamp(
    navPossible > 0 ? Math.round((navEarned / navPossible) * 100) : 0,
    0,
    100,
  );

  let communicateScore = 100;
  if (radioStats.total > 0) {
    const goodRadio = radioStats.factorHandled + radioStats.nonFactorIgnored;
    communicateScore = clamp(
      Math.round((goodRadio / radioStats.total) * 100 - radioStats.nonFactorInversions * 20),
      0,
      100,
    );
  }

  const opsScores: number[] = [];
  for (const leg of legs) {
    const ops = leg.gates.opsCheck;
    if (ops.status === 'compressed') {
      opsScores.push(leg.hadMidLegDisruption && leg.tpAndNextLegOnTime ? 100 : ops.onTime ? 85 : 65);
    } else if (ops.status === 'done') {
      opsScores.push(ops.onTime ? 90 : 50);
    } else {
      opsScores.push(0);
    }
  }
  const avgOps = opsScores.length
    ? opsScores.reduce((a, b) => a + b, 0) / opsScores.length
    : 0;
  const housekeepingScore = clamp(Math.round(avgOps + triageBonusPts * 0.5 - penaltyPts * 0.4), 0, 100);

  // Weighted overall score strictly following Aviate (40%) > Navigate (30%) > Communicate (15%) > Housekeeping (15%)
  const rawOverall =
    aviateScore * 0.4 +
    navigateScore * 0.3 +
    communicateScore * 0.15 +
    housekeepingScore * 0.15 +
    triageBonusPts * 0.5 -
    penaltyPts * 0.65;
  const overallScore = clamp(Math.round(rawOverall), 0, 100);

  const grade: DebriefReport['grade'] =
    overallScore >= 85
      ? 'CHECKRIDE PASS'
      : overallScore >= 70
        ? 'PROFICIENT'
        : overallScore >= 52
          ? 'MARGINAL'
          : 'UNSATISFACTORY';

  // ── 5. Average Recovery Time ───────────────────────────────────────────
  const recoveryValues = disruptions
    .map((d) => d.recoverySec)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgRecoveryTimeSec =
    recoveryValues.length > 0
      ? Number((recoveryValues.reduce((a, b) => a + b, 0) / recoveryValues.length).toFixed(1))
      : null;

  // ── 6. Timestamped Coaching Callouts (3-5 concrete bullets) ────────────
  const coachingCallouts: CoachingCallout[] = [];

  // Triage wins
  for (const ev of events) {
    if (ev.code === 'TRIAGE_OPS_COMPRESS' && coachingCallouts.length < 5) {
      coachingCallouts.push({
        timestamp: formatSimTime(ev.totalTime),
        severity: 'good',
        title: 'Smart task shedding on Ops Check',
        detail: ev.message,
      });
    }
    if (ev.code === 'FALLBACK_USED' && coachingCallouts.length < 5) {
      coachingCallouts.push({
        timestamp: formatSimTime(ev.totalTime),
        severity: 'good',
        title: 'Recognized visual denial early',
        detail: ev.message,
      });
    }
  }

  // Priority inversions & tunneling
  for (const ev of events) {
    if (ev.code === 'HEADS_DOWN_TUNNELING' && coachingCallouts.length < 5) {
      coachingCallouts.push({
        timestamp: formatSimTime(ev.totalTime),
        severity: 'critical',
        title: 'Heads-down tunneling detected',
        detail: ev.message,
      });
    }
    if (ev.code === 'PRIORITY_INVERSION_RADIO' && coachingCallouts.length < 5) {
      coachingCallouts.push({
        timestamp: formatSimTime(ev.totalTime),
        severity: 'critical',
        title: 'Priority inversion on 126.7 MHz',
        detail: ev.message,
      });
    }
    if (ev.code === 'CRITICAL_HOUSEKEEPING' && coachingCallouts.length < 5) {
      coachingCallouts.push({
        timestamp: formatSimTime(ev.totalTime),
        severity: 'critical',
        title: 'Housekeeping below 350\' AGL',
        detail: ev.message,
      });
    }
    if (ev.code === 'MISSED_NEXT_LEG_PREP' && coachingCallouts.length < 5) {
      coachingCallouts.push({
        timestamp: formatSimTime(ev.totalTime),
        severity: 'caution',
        title: 'Entered Leg 2 behind the aircraft',
        detail: ev.message,
      });
    }
  }

  // Missed hazards
  const missedHazard = events.find((e) => e.code === 'HAZARD_MISSED');
  if (missedHazard && coachingCallouts.length < 5) {
    coachingCallouts.push({
      timestamp: formatSimTime(missedHazard.totalTime),
      severity: 'critical',
      title: 'Unspotted windscreen obstacle',
      detail: missedHazard.message,
    });
  }

  // HAAL gap warning
  const haalLapse = events.find((e) => e.code === 'HAAL_LAPSE');
  if (haalLapse && coachingCallouts.length < 5) {
    coachingCallouts.push({
      timestamp: formatSimTime(haalLapse.totalTime),
      severity: 'caution',
      title: `HAAL scan gap (${longestHaalGapSec.toFixed(1)}s max)`,
      detail: 'Reset the HAAL pulse every 8–10s to prevent turbulence and crosswind drift from compounding.',
    });
  }

  // Factor radio win
  const factorGood = events.find((e) => e.code === 'RADIO_FACTOR_GOOD');
  if (factorGood && coachingCallouts.length < 5) {
    coachingCallouts.push({
      timestamp: formatSimTime(factorGood.totalTime),
      severity: 'good',
      title: 'Factor traffic conflict handled',
      detail: factorGood.message,
    });
  }

  // Late full ops check warning
  const lateOps = legs.find(
    (l) => l.gates.opsCheck.status === 'done' && !l.gates.opsCheck.onTime && l.hadMidLegDisruption,
  );
  if (lateOps && coachingCallouts.length < 5) {
    const t = lateOps.gates.opsCheck.completedAt ?? 0;
    coachingCallouts.push({
      timestamp: formatSimTime((lateOps.legNumber - 1) * 180 + t),
      severity: 'caution',
      title: 'Completed Full Ops Check late under workload',
      detail:
        'Under disruptions, compress Ops Check to Fuel Only to protect your Turn Point Brief and Next Leg Prep.',
    });
  }

  // Visual height cue coaching callouts in realistic Visual / MSL mode
  if (altitudeMode === 'visual' && telemetry.length > 0) {
    let minSample = telemetry[0];
    let maxSample = telemetry[0];
    for (const s of telemetry) {
      if (s.altitudeFt < minSample.altitudeFt) minSample = s;
      if (s.altitudeFt > maxSample.altitudeFt) maxSample = s;
    }

    if (minSample.altitudeFt < 410 && coachingCallouts.length < 5) {
      coachingCallouts.unshift({
        timestamp: formatSimTime(minSample.totalTime),
        severity: minSample.altitudeFt < 350 ? 'critical' : 'caution',
        title: `Sank low to ${minSample.altitudeFt}' AGL over rising terrain`,
        detail:
          'Visible cow legs, crisp window frames, larger road vehicles, and faster prairie ground rush were your visual cues to pull up.',
      });
    }
    if (maxSample.altitudeFt > 610 && coachingCallouts.length < 5) {
      coachingCallouts.push({
        timestamp: formatSimTime(maxSample.totalTime),
        severity: 'caution',
        title: `Floated high to ${maxSample.altitudeFt}' AGL`,
        detail:
          'Buildings losing window detail, cars shrinking to specks, cattle appearing as dots, and slower ground rush signaled a high drift.',
      });
    }
  }

  // Ensure at least 3 useful callouts
  if (coachingCallouts.length < 3) {
    coachingCallouts.push({
      timestamp: formatSimTime(totalDurationSec * 0.5),
      severity: altitudeSafePct >= 80 ? 'good' : 'caution',
      title: `Altitude corridor compliance: ${altitudeSafePct}%`,
      detail:
        altitudeSafePct >= 80
          ? 'Consistent vertical control inside 450\'–550\' AGL freed bandwidth for navigation gates.'
          : 'Prioritize W/S pitch corrections before opening the Kneeboard or answering non-factor calls.',
    });
  }
  if (coachingCallouts.length < 3) {
    coachingCallouts.push({
      timestamp: formatSimTime(Math.min(totalDurationSec, 180)),
      severity: avgRecoveryTimeSec !== null && avgRecoveryTimeSec <= 8 ? 'good' : 'info',
      title:
        avgRecoveryTimeSec !== null
          ? `Average recovery loop: ${avgRecoveryTimeSec.toFixed(1)}s`
          : 'Clean baseline run (zero disruptions)',
      detail:
        avgRecoveryTimeSec !== null
          ? 'Target Handle → HAAL → Resume inside 6–8 seconds after clearing each radio or obstacle event.'
          : 'Ready to step up to Walk or Run (Overload) mode to train task shedding under interruptions.',
    });
  }
  if (coachingCallouts.length < 3) {
    coachingCallouts.push({
      timestamp: formatSimTime(totalDurationSec),
      severity: gateCounts.missed === 0 ? 'good' : 'caution',
      title: `Workflow integrity: ${gateCounts.onTime + gateCounts.smartCompressed} on-time/triaged, ${gateCounts.missed} missed`,
      detail:
        gateCounts.missed === 0
          ? 'Maintained complete gate flow through Turn Point transitions.'
          : 'Keep each leg paced: Hack (0:00), 5T (<0:55), GS Check (~1:30), TP Brief (>2:15), Next Leg Prep (>2:30).',
    });
  }

  return {
    route,
    routeName,
    difficulty,
    altitudeMode,
    timeCompression,
    totalDurationSec,
    completedBothLegs,
    overallScore,
    grade,
    trackStats,
    aviateScore,
    navigateScore,
    communicateScore,
    housekeepingScore,
    haalDisciplinePct,
    altitudeSafePct,
    speedSafePct,
    headingSafePct,
    longestHaalGapSec: Number(longestHaalGapSec.toFixed(1)),
    maxHeadsDownStareSec: Number(maxHeadsDownStareSec.toFixed(1)),
    avgRecoveryTimeSec,
    triageBonusPts,
    penaltyPts,
    gateCounts,
    hazardStats,
    radioStats,
    legs,
    telemetry,
    events,
    disruptions,
    coachingCallouts: coachingCallouts.slice(0, 5),
  };
}
