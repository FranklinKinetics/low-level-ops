import type { DifficultyMode, ScheduledChaosEvent } from './types';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function buildChaosSchedule(
  difficulty: DifficultyMode,
  seed: number = Date.now(),
): ScheduledChaosEvent[] {
  if (difficulty === 'crawl') {
    return [];
  }

  const rand = seededRand(seed);

  if (difficulty === 'walk') {
    const leg1Factor = rand() >= 0.4;
    const leg1UseWind = rand() >= 0.5;
    const leg2DenialGs = rand() >= 0.5;
    const towerRight = rand() >= 0.5;

    const events: ScheduledChaosEvent[] = [
      {
        id: 'w-l1-radio-1',
        leg: 1,
        triggerAt: 52,
        kind: 'radio',
        triggered: false,
        payload: {
          radioIndex: leg1Factor ? 0 : 1,
          isFactor: leg1Factor,
        },
      },
      ...(leg1UseWind
        ? [
            {
              id: 'w-l1-wind-1',
              leg: 1 as const,
              triggerAt: 48,
              kind: 'windShift' as const,
              triggered: false,
              payload: {
                headwindDelta: -22,
                crosswindDriftDeg: 8,
                windLabel: 'UNBRIEFED HEADWIND + X-WIND (22 KT)',
              },
            },
            {
              id: 'w-l1-tower-sec',
              leg: 1 as const,
              triggerAt: 102,
              kind: 'hazard' as const,
              triggered: false,
              payload: {
                hazardKind: 'tower' as const,
                hazardLabel: "300' GUYED TOWER",
                hazardDuration: 22,
                hazardXOffset: towerRight ? 0.42 : -0.42,
                hazardBearingOffsetDeg: towerRight ? 42 : -42,
                hazardHeightFt: 300,
                hazardSector: 'secondary' as const,
              },
            },
          ]
        : [
            {
              id: 'w-l1-tower-1',
              leg: 1 as const,
              triggerAt: 106,
              kind: 'hazard' as const,
              triggered: false,
              payload: {
                hazardKind: 'tower' as const,
                hazardLabel: "300' GUYED TOWER",
                hazardDuration: 22,
                hazardXOffset: towerRight ? 0.44 : -0.44,
                hazardBearingOffsetDeg: towerRight ? 42 : -42,
                hazardHeightFt: 300,
                hazardSector: 'secondary' as const,
              },
            },
          ]),
      {
        id: 'w-l2-denial-1',
        leg: 2,
        triggerAt: leg2DenialGs ? 76 : 138,
        kind: 'visualDenial',
        triggered: false,
        payload: {
          denialKind: leg2DenialGs ? 'haze' : 'glare',
          denialTarget: leg2DenialGs ? 'gsCheck' : 'tpSmall',
          denialDuration: 26,
        },
      },
      {
        id: 'w-l2-radio-1',
        leg: 2,
        triggerAt: 112,
        kind: 'radio',
        triggered: false,
        payload: {
          radioIndex: leg1Factor ? 3 : 2,
          isFactor: !leg1Factor,
        },
      },
      {
        id: 'w-l2-traffic-ter',
        leg: 2,
        triggerAt: 124,
        kind: 'hazard',
        triggered: false,
        payload: {
          hazardKind: 'traffic',
          hazardLabel: "CROSSING TRAFFIC 500'",
          hazardDuration: 20,
          hazardXOffset: towerRight ? -0.58 : 0.58,
          hazardBearingOffsetDeg: towerRight ? -66 : 66,
          hazardHeightFt: 500,
          hazardSector: 'tertiary',
        },
      },
    ];
    return events.sort((a, b) => a.leg - b.leg || a.triggerAt - b.triggerAt);
  }

  // difficulty === 'run' (Overload Mode)
  return [
    // Leg 1: wind shift post-5T, overlapping factor radio + Primary comms mast + oil trend + Secondary 300' tower, glare & non-factor
    {
      id: 'r-l1-wind-1',
      leg: 1,
      triggerAt: 42,
      kind: 'windShift',
      triggered: false,
      payload: {
        headwindDelta: -22,
        crosswindDriftDeg: 10,
        windLabel: 'SEVERE HEADWIND -22 KT / R-DRIFT +10°',
      },
    },
    {
      id: 'r-l1-radio-1',
      leg: 1,
      triggerAt: 96,
      kind: 'radio',
      triggered: false,
      payload: {
        radioIndex: 0,
        isFactor: true,
      },
    },
    {
      id: 'r-l1-tower-1',
      leg: 1,
      triggerAt: 104,
      kind: 'hazard',
      triggered: false,
      payload: {
        hazardKind: 'tower',
        hazardLabel: "480' COMMS MAST",
        hazardDuration: 18,
        hazardXOffset: 0.16,
        hazardBearingOffsetDeg: 16,
        hazardHeightFt: 480,
        hazardSector: 'primary',
      },
    },
    {
      id: 'r-l1-tower-sec',
      leg: 1,
      triggerAt: 118,
      kind: 'hazard',
      triggered: false,
      payload: {
        hazardKind: 'tower',
        hazardLabel: "300' GUYED TOWER",
        hazardDuration: 22,
        hazardXOffset: -0.44,
        hazardBearingOffsetDeg: -44,
        hazardHeightFt: 300,
        hazardSector: 'secondary',
      },
    },
    {
      id: 'r-l1-gauge-1',
      leg: 1,
      triggerAt: 106,
      kind: 'gaugeTrend',
      triggered: false,
      payload: {
        gaugeKey: 'oilPressure',
        gaugeValue: 54,
        gaugeNote: 'TREND LOW — MONITOR',
      },
    },
    {
      id: 'r-l1-denial-1',
      leg: 1,
      triggerAt: 140,
      kind: 'visualDenial',
      triggered: false,
      payload: {
        denialKind: 'glare',
        denialTarget: 'tpSmall',
        denialDuration: 28,
      },
    },
    {
      id: 'r-l1-radio-2',
      leg: 1,
      triggerAt: 152,
      kind: 'radio',
      triggered: false,
      payload: {
        radioIndex: 1,
        isFactor: false,
      },
    },

    // Leg 2: birds (Secondary) + non-factor call, haze on GS checkpoint, factor conflict + Tertiary crossing traffic, wind shift
    {
      id: 'r-l2-birds-1',
      leg: 2,
      triggerAt: 50,
      kind: 'hazard',
      triggered: false,
      payload: {
        hazardKind: 'birds',
        hazardLabel: "WATERFOWL FLOCK 500'",
        hazardDuration: 18,
        hazardXOffset: -0.38,
        hazardBearingOffsetDeg: -38,
        hazardHeightFt: 500,
        hazardSector: 'secondary',
      },
    },
    {
      id: 'r-l2-radio-1',
      leg: 2,
      triggerAt: 58,
      kind: 'radio',
      triggered: false,
      payload: {
        radioIndex: 3,
        isFactor: false,
      },
    },
    {
      id: 'r-l2-denial-1',
      leg: 2,
      triggerAt: 76,
      kind: 'visualDenial',
      triggered: false,
      payload: {
        denialKind: 'haze',
        denialTarget: 'gsCheck',
        denialDuration: 26,
      },
    },
    {
      id: 'r-l2-radio-2',
      leg: 2,
      triggerAt: 106,
      kind: 'radio',
      triggered: false,
      payload: {
        radioIndex: 2,
        isFactor: true,
      },
    },
    {
      id: 'r-l2-traffic-1',
      leg: 2,
      triggerAt: 112,
      kind: 'hazard',
      triggered: false,
      payload: {
        hazardKind: 'traffic',
        hazardLabel: "CROSSING HELO 500'",
        hazardDuration: 22,
        hazardXOffset: 0.62,
        hazardBearingOffsetDeg: 68,
        hazardHeightFt: 500,
        hazardSector: 'tertiary',
      },
    },
    {
      id: 'r-l2-wind-1',
      leg: 2,
      triggerAt: 130,
      kind: 'windShift',
      triggered: false,
      payload: {
        headwindDelta: -20,
        crosswindDriftDeg: -9,
        windLabel: 'LEFT CROSSWIND -9° / HEADWIND -20 KT',
      },
    },
  ];
}
