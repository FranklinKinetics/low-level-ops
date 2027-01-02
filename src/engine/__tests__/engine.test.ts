import { describe, expect, it } from 'vitest';
import { parseVoiceCommand } from '../../audio/VoicePTT';
import { computeSunGlareIntensity } from '../../components/Windscreen3D';
import { bearingAndDistanceNm, destinationPoint, formatSmmTime, projectOnLeg } from '../geo';
import { buildRouteMapFeatures } from '../mapFeatures';
import { buildCameraBasis, latLngToNormMercator, projectWorldPoint } from '../PrairieRenderer3D';
import { buildLegDogBox, buildLegSpotHeights, buildLegTowers, computeRouteMsaFt, getRouteById, ROUTE_TEMPLATES } from '../routes';
import { angleDiffDeg } from '../ScoringEngine';
import { SimEngine } from '../SimEngine';

function stepSeconds(engine: SimEngine, sec: number) {
  const ticks = Math.round(sec / 0.1);
  for (let i = 0; i < ticks; i++) {
    engine.step(0.1);
  }
}

describe('Geodetic CYMJ routes & projection math', () => {
  it('computes exact 12 NM route geometry and cross-track offsets', () => {
    const route = getRouteById('buffalo-pound');
    const l1 = route.legs[0];
    const check = bearingAndDistanceNm(l1.startPoint, l1.endPoint);
    expect(check.distanceNm).toBeCloseTo(12.0, 2);
    expect(angleDiffDeg(check.bearingDeg, l1.plannedTrackDeg)).toBeCloseTo(0, 1);

    const rightPt = destinationPoint(l1.gsPoint, (l1.plannedTrackDeg + 90) % 360, 0.75);
    const proj = projectOnLeg(rightPt, l1.startPoint, l1.endPoint, l1.plannedTrackDeg);
    expect(proj.alongTrackNm).toBeCloseTo(6.0, 1);
    expect(proj.crossTrackNm).toBeCloseTo(0.75, 1);
  });

  it('generates 6 spot heights per leg within terrain bounds and marks the highest peak', () => {
    const route = getRouteById('buffalo-pound');
    for (const leg of route.legs) {
      const spots = buildLegSpotHeights(leg);
      expect(spots).toHaveLength(6);
      const maxElev = Math.max(...spots.map((s) => s.elevationFt));
      for (const s of spots) {
        expect(s.elevationFt).toBeGreaterThanOrEqual(leg.terrainElevation.minFt - 5);
        expect(s.elevationFt).toBeLessThanOrEqual(leg.terrainElevation.maxFt + 5);
      }
      const peaks = spots.filter((s) => s.isPeak);
      expect(peaks.length).toBeGreaterThanOrEqual(1);
      expect(peaks[0].elevationFt).toBe(maxElev);
    }
  });

  it('formats CT-156 SMM MM+SS times, builds 4-cell leg dog boxes, and computes route MSA', () => {
    expect(formatSmmTime(0)).toBe('00+00');
    expect(formatSmmTime(90)).toBe('01+30');
    expect(formatSmmTime(180)).toBe('03+00');
    expect(formatSmmTime(191)).toBe('03+11');
    expect(formatSmmTime(360)).toBe('06+00');

    const route = getRouteById('buffalo-pound');
    const db1 = buildLegDogBox(route.legs[0], 0, 0, route.initialFuelLb);
    const db2 = buildLegDogBox(route.legs[1], 1, route.legs[0].durationSec, route.initialFuelLb);

    expect(db1.legNumber).toBe(1);
    expect(db1.trackDeg).toBe(48);
    expect(db1.headingDeg).toBe(48);
    expect(db1.speedKts).toBe(240);
    expect(db1.plannedTpCumSec).toBe(180);
    expect(db1.fuelRemainingLb).toBe(720);

    expect(db2.legNumber).toBe(2);
    expect(db2.trackDeg).toBe(156);
    expect(db2.plannedTpCumSec).toBe(360);
    expect(db2.fuelRemainingLb).toBe(690);

    const rouleau = getRouteById('rouleau-creek');
    const rdb1 = buildLegDogBox(rouleau.legs[0], 0, 0, rouleau.initialFuelLb);
    const rdb2 = buildLegDogBox(rouleau.legs[1], 1, rouleau.legs[0].durationSec, rouleau.initialFuelLb);
    expect(rdb1.fuelRemainingLb).toBe(360);
    expect(rdb2.fuelRemainingLb).toBe(330);

    // Verify dog box anchor sits left of track (~2.1 NM L, ~3.6 NM along)
    const p1 = projectOnLeg(db1.anchorPoint, route.legs[0].startPoint, route.legs[0].endPoint, route.legs[0].plannedTrackDeg);
    expect(p1.alongTrackNm).toBeCloseTo(3.6, 1);
    expect(p1.crossTrackNm).toBeCloseTo(-2.1, 1);

    // Buffalo Pound max terrain is 1985 ft -> 1985 + 1000 = 2985 -> ceil to 3000 ft
    expect(computeRouteMsaFt(route)).toBe(3000);
  });
});

describe('SimEngine gaze focus, stick physics & penalties', () => {
  it('applies 1.35x drift on flight focus (resetting HAAL) and 2.0x on comms/systems/map', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'crawl', route: getRouteById('buffalo-pound'), seed: 42 });
    engine.stopLoop();

    expect(engine.getDriftMultiplier()).toBe(1.0);
    stepSeconds(engine, 5);
    engine.setFocusZone('flight');
    expect(engine.getDriftMultiplier()).toBeCloseTo(1.35, 2);
    expect(engine.getSnapshot().haalScanAgeSec).toBe(0);

    engine.setFocusZone('map');
    expect(engine.getDriftMultiplier()).toBe(2.0);
    stepSeconds(engine, 12.5);
    expect(engine.getDriftMultiplier()).toBeCloseTo(3.5, 2);

    const snap = engine.getSnapshot();
    expect(snap.headsDownDurationSec).toBeGreaterThan(6.0);
    expect(snap.longestHaalGapSec).toBeGreaterThan(12.0);

    engine.setFocusZone('outside');
    engine.abortToDebrief();
    const debrief = engine.getSnapshot().debrief!;
    expect(debrief.events.some((e) => e.code === 'HEADS_DOWN_TUNNELING')).toBe(true);
    expect(debrief.penaltyPts).toBeGreaterThanOrEqual(8);
  });

  it('banks, turns, pitches, climbs, and updates real lat/lng via smooth virtual stick & throttle', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'crawl', route: getRouteById('caronport-transcanada'), seed: 11 });
    engine.stopLoop();

    const start = engine.getSnapshot();
    engine.setStickInput(0.8, 0.7);
    stepSeconds(engine, 4);
    const banked = engine.getSnapshot();

    expect(banked.bankDeg).toBeGreaterThan(15);
    expect(banked.pitchDeg).toBeGreaterThan(3);
    expect(banked.altitudeFt).toBeGreaterThan(start.altitudeFt + 30);
    expect(Math.abs(angleDiffDeg(banked.headingDeg, start.headingDeg))).toBeGreaterThan(20);
    expect(banked.lat).not.toBeCloseTo(start.lat, 4);
    expect(banked.crossTrackNm).toBeGreaterThan(0.01);

    // Release stick -> wings gently return toward level
    engine.setStickInput(0, 0);
    stepSeconds(engine, 2);
    expect(Math.abs(engine.getSnapshot().bankDeg)).toBeLessThan(2);

    // Throttle lever sets IAS & torque smoothly
    engine.setThrottlePct(85);
    expect(engine.getSnapshot().iasKts).toBeGreaterThan(255);
    expect(engine.getSnapshot().torquePct).toBeGreaterThan(75);
  });

  it('applies 15s VFR map lock and heading error when Leg 1 Next Leg Prep is skipped', () => {
    const engine = new SimEngine();
    const route = getRouteById('buffalo-pound');
    engine.startSortie({ difficulty: 'crawl', route, seed: 10 });
    engine.stopLoop();

    for (let s = 0; s < 205; s++) {
      if (engine.getSnapshot().legNumber === 2) break;
      stepSeconds(engine, 1);
      engine.adjustThrottle(240 - engine.getSnapshot().iasKts);
    }

    const snap = engine.getSnapshot();
    expect(snap.legNumber).toBe(2);
    expect(snap.leg1PrepMissedPenalty).toBe(true);
    expect(snap.kneeboardLockedRemainingSec).toBeGreaterThan(10);
    const hdgErr = Math.abs(angleDiffDeg(snap.headingDeg, route.legs[1].plannedTrackDeg));
    expect(hdgErr).toBeGreaterThanOrEqual(18);
  });

  it('transitions cleanly to Leg 2 when Leg 1 Next Leg Prep is completed', () => {
    const engine = new SimEngine();
    const route = getRouteById('buffalo-pound');
    engine.startSortie({ difficulty: 'crawl', route, seed: 10 });
    engine.stopLoop();

    engine.triggerHack();
    engine.triggerHaaCheck();
    engine.completeFiveTAll();
    stepSeconds(engine, 155);
    engine.advanceNextLegPrep('nextTrack');
    engine.advanceNextLegPrep('nextSpeed');
    engine.advanceNextLegPrep('nextThreats');

    for (let s = 0; s < 55; s++) {
      if (engine.getSnapshot().legNumber === 2) break;
      stepSeconds(engine, 1);
      engine.adjustThrottle(240 - engine.getSnapshot().iasKts);
    }

    const snap = engine.getSnapshot();
    expect(snap.legNumber).toBe(2);
    expect(snap.leg1PrepMissedPenalty).toBe(false);
    expect(snap.kneeboardLockedRemainingSec).toBe(0);
    // Aircraft must NOT auto-turn to Leg 2 heading at TP1 — pilot turns manually
    expect(Math.abs(angleDiffDeg(snap.headingDeg, route.legs[0].plannedTrackDeg))).toBeLessThan(12);
    // Cumulative chronometer keeps counting up without resetting on Leg 2
    expect(snap.clockRunning).toBe(true);
    expect(snap.clockElapsedSec).toBeGreaterThan(150);
    expect(snap.gates.hack.status).toBe('done');
  });

  it('starts 10s prior to IP, crosses IP at ~10s, burns 10 lb/min fuel, and auto-completes Full Ops Check at 4/4 gauges', () => {
    const engine = new SimEngine();
    const route = getRouteById('buffalo-pound');
    engine.startSortie({ difficulty: 'crawl', route, seed: 22 });
    engine.stopLoop();

    const s0 = engine.getSnapshot();
    expect(s0.legSimTime).toBeCloseTo(-10, 1);
    expect(s0.legDistanceNm).toBeCloseTo(-0.667, 2);
    expect(s0.ipCrossed).toBe(false);
    expect(s0.systems.fuel.value).toBe(750);

    // Hack right inside -4s window over IP snaps stopwatch to 00:00
    stepSeconds(engine, 7);
    expect(engine.getSnapshot().preIpRemainingSec).toBeCloseTo(3, 1);
    engine.triggerHack();
    expect(engine.getSnapshot().gates.hack.onTime).toBe(true);
    expect(engine.getSnapshot().ipCrossed).toBe(true);
    expect(engine.getSnapshot().legSimTime).toBeCloseTo(0, 1);

    // Verify authentic 10 lb/min burn over 60 seconds
    const beforeFuel = engine.getSnapshot().systems.fuel.value;
    stepSeconds(engine, 60);
    expect(beforeFuel - engine.getSnapshot().systems.fuel.value).toBeCloseTo(10, 0);

    // Checking all 4 gauges auto-completes Full Ops Check
    engine.checkSystemsGauge('fuel');
    engine.checkSystemsGauge('hydraulics');
    engine.checkSystemsGauge('engineTemp');
    expect(engine.getSnapshot().gates.opsCheck.status).not.toBe('done');
    engine.checkSystemsGauge('oilPressure');
    expect(engine.getSnapshot().gates.opsCheck.status).toBe('done');
  });
});

describe('Chaos Engine & ScoringEngine triage rules', () => {
  it('triggers wind shift pulling GPS GS down (~218 kts) and skewing ground track in Run mode', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'run', route: getRouteById('buffalo-pound'), seed: 1 });
    engine.stopLoop();

    stepSeconds(engine, 54); // 10s pre-IP + 44s post-IP
    engine.adjustThrottle(240 - engine.getSnapshot().iasKts);
    const snap = engine.getSnapshot();
    expect(snap.windHeadwindKts).toBe(-22);
    expect(snap.groundSpeedKts).toBeCloseTo(218, 0);
    expect(snap.crosswindDriftDeg).toBe(10);
  });

  it('awards Triage Bonus for compressing Ops Check to Fuel Only after disruption and beats late Full Ops Check', () => {
    const route = getRouteById('buffalo-pound');

    const smart = new SimEngine();
    smart.startSortie({ difficulty: 'run', route, seed: 7 });
    smart.stopLoop();
    stepSeconds(smart, 10); // cross IP
    smart.triggerHack();
    smart.triggerHaaCheck();
    smart.completeFiveTAll();
    stepSeconds(smart, 90);
    smart.adjustAltitude(500 - smart.getSnapshot().altitudeFt);
    smart.completeGsCheck('visual');
    stepSeconds(smart, 20);
    smart.completeOpsCheck('compressFuel');
    stepSeconds(smart, 35);
    smart.advanceTpBrief('fallbackBigMed');
    stepSeconds(smart, 12);
    smart.advanceNextLegPrep('nextTrack');
    smart.advanceNextLegPrep('nextSpeed');
    smart.advanceNextLegPrep('nextThreats');
    smart.abortToDebrief();

    const late = new SimEngine();
    late.startSortie({ difficulty: 'run', route, seed: 7 });
    late.stopLoop();
    stepSeconds(late, 10); // cross IP
    late.triggerHack();
    late.triggerHaaCheck();
    late.completeFiveTAll();
    stepSeconds(late, 90);
    late.adjustAltitude(500 - late.getSnapshot().altitudeFt);
    late.completeGsCheck('visual');
    stepSeconds(late, 58);
    late.completeOpsCheck('full');
    late.advanceTpBrief('fallbackBigMed');
    late.advanceNextLegPrep('nextTrack');
    late.advanceNextLegPrep('nextSpeed');
    late.advanceNextLegPrep('nextThreats');
    late.abortToDebrief();

    const smartRep = smart.getSnapshot().debrief!;
    const lateRep = late.getSnapshot().debrief!;

    expect(smartRep.triageBonusPts).toBeGreaterThanOrEqual(15);
    expect(smartRep.overallScore).toBeGreaterThan(lateRep.overallScore);
    expect(smartRep.coachingCallouts.length).toBeGreaterThanOrEqual(3);
  });

  it('penalizes answering a Non-Factor 126.7 call while altitude is outside 425-575 AGL', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'run', route: getRouteById('buffalo-pound'), seed: 9 });
    engine.stopLoop();

    stepSeconds(engine, 163); // 10s pre-IP + 153s post-IP
    expect(engine.getSnapshot().activeRadio?.isFactor).toBe(false);

    engine.adjustAltitude(390 - engine.getSnapshot().altitudeFt);
    engine.respondRadio('position');
    engine.abortToDebrief();

    const debrief = engine.getSnapshot().debrief!;
    expect(debrief.radioStats.nonFactorInversions).toBe(1);
    expect(debrief.events.some((e) => e.code === 'PRIORITY_INVERSION_RADIO')).toBe(true);
    expect(debrief.penaltyPts).toBeGreaterThanOrEqual(10);
  });
});

describe('Voice PTT & Visual / MSL altitude cues', () => {
  it('parses key aviation chair-fly phrases', () => {
    expect(parseVoiceCommand('hack stopwatch')[0]?.type).toBe('hack');
    expect(parseVoiceCommand('time turn track throttle talk')[0]?.type).toBe('fiveTAll');
    expect(parseVoiceCommand('fuel good')[0]?.type).toBe('opsCompressFuel');
    expect(parseVoiceCommand('big medium small')[0]?.type).toBe('tpAll');
    expect(parseVoiceCommand('traffic no factor')[0]?.type).toBe('radioIgnore');
    expect(parseVoiceCommand('tower spotted')[0]?.type).toBe('hazardAck');
  });

  it('defaults to visual/MSL mode and derives AGL over undulating CYMJ terrain', () => {
    const engine = new SimEngine();
    const route = getRouteById('buffalo-pound');
    engine.startSortie({ difficulty: 'crawl', route, seed: 3 });
    engine.stopLoop();

    const startSnap = engine.getSnapshot();
    expect(startSnap.altitudeMode).toBe('visual');
    expect(startSnap.altitudeFt).toBeCloseTo(500, 1);
    expect(startSnap.mslAltitudeFt).toBeCloseTo(startSnap.terrainElevationFt + 500, 1);

    const mslBefore = startSnap.mslAltitudeFt;
    engine.adjustAltitude(25);
    expect(engine.getSnapshot().mslAltitudeFt).toBeCloseTo(mslBefore + 25, 1);
    expect(engine.getSnapshot().altitudeFt).toBeCloseTo(525, 1);

    stepSeconds(engine, 55); // cross IP and fly into undulating terrain
    const laterSnap = engine.getSnapshot();
    expect(Math.abs(laterSnap.terrainElevationFt - startSnap.terrainElevationFt)).toBeGreaterThan(5);
    expect(laterSnap.altitudeFt).toBeCloseTo(laterSnap.mslAltitudeFt - laterSnap.terrainElevationFt, 1);
  });

  it('produces visual-cue coaching callouts for low/high excursions in visual mode', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'crawl', route: getRouteById('rouleau-creek'), seed: 4 });
    engine.stopLoop();

    engine.adjustAltitude(-130);
    stepSeconds(engine, 2);
    engine.adjustAltitude(270);
    stepSeconds(engine, 2);
    engine.abortToDebrief();

    const debrief = engine.getSnapshot().debrief!;
    expect(debrief.altitudeMode).toBe('visual');
    const joined = debrief.coachingCallouts.map((c) => `${c.title} ${c.detail}`).join(' ').toLowerCase();
    expect(joined).toContain('cow legs');
    expect(joined).toContain('ground rush');
    expect(joined).toContain('window');
  });
});

describe('PrairieRenderer3D 6-DOF camera projection', () => {
  it('keeps the horizon invariant across altitude changes while foreground ground shifts naturally', () => {
    const at300 = buildCameraBasis({ headingDeg: 0, pitchDeg: 0, bankDeg: 0, altitudeFt: 300, lookDownDeg: 7, fovYDeg: 48, aspect: 16 / 10 });
    const at500 = buildCameraBasis({ headingDeg: 0, pitchDeg: 0, bankDeg: 0, altitudeFt: 500, lookDownDeg: 7, fovYDeg: 48, aspect: 16 / 10 });
    const at800 = buildCameraBasis({ headingDeg: 0, pitchDeg: 0, bankDeg: 0, altitudeFt: 800, lookDownDeg: 7, fovYDeg: 48, aspect: 16 / 10 });

    const h300 = projectWorldPoint(at300, 0, 0, -1000000)!;
    const h500 = projectWorldPoint(at500, 0, 0, -1000000)!;
    const h800 = projectWorldPoint(at800, 0, 0, -1000000)!;
    expect(Math.abs(h300.ndcY - h500.ndcY)).toBeLessThan(0.002);
    expect(Math.abs(h500.ndcY - h800.ndcY)).toBeLessThan(0.002);

    // Foreground ground point 500m ahead drops lower on screen as aircraft climbs
    const fg300 = projectWorldPoint(at300, 0, 0, -500)!;
    const fg500 = projectWorldPoint(at500, 0, 0, -500)!;
    const fg800 = projectWorldPoint(at800, 0, 0, -500)!;
    expect(fg300.ndcY).toBeGreaterThan(fg500.ndcY);
    expect(fg500.ndcY).toBeGreaterThan(fg800.ndcY);
  });

  it('moves horizon down on nose-up pitch and up on nose-down pitch', () => {
    const level = buildCameraBasis({ headingDeg: 48, pitchDeg: 0, bankDeg: 0, altitudeFt: 500, lookDownDeg: 7, fovYDeg: 48, aspect: 16 / 10 });
    const noseUp = buildCameraBasis({ headingDeg: 48, pitchDeg: 4, bankDeg: 0, altitudeFt: 500, lookDownDeg: 7, fovYDeg: 48, aspect: 16 / 10 });
    const noseDn = buildCameraBasis({ headingDeg: 48, pitchDeg: -4, bankDeg: 0, altitudeFt: 500, lookDownDeg: 7, fovYDeg: 48, aspect: 16 / 10 });

    const fx = Math.sin((48 * Math.PI) / 180) * 100000;
    const fz = -Math.cos((48 * Math.PI) / 180) * 100000;
    expect(projectWorldPoint(noseUp, fx, 0, fz)!.ndcY).toBeLessThan(projectWorldPoint(level, fx, 0, fz)!.ndcY);
    expect(projectWorldPoint(noseDn, fx, 0, fz)!.ndcY).toBeGreaterThan(projectWorldPoint(level, fx, 0, fz)!.ndcY);
  });

  it('raises the right horizon and lowers the left horizon when banking right', () => {
    const bankR = buildCameraBasis({ headingDeg: 0, pitchDeg: 0, bankDeg: 20, altitudeFt: 500, lookDownDeg: 0, fovYDeg: 48, aspect: 16 / 10 });
    const leftH = projectWorldPoint(bankR, -20000, 0, -50000)!;
    const rightH = projectWorldPoint(bankR, 20000, 0, -50000)!;
    expect(rightH.ndcY).toBeGreaterThan(0);
    expect(leftH.ndcY).toBeLessThan(0);

    const m = latLngToNormMercator(50.435, -105.51);
    expect(m.nx).toBeGreaterThan(0.2);
    expect(m.nx).toBeLessThan(0.21);
    expect(m.ny).toBeGreaterThan(0.33);
    expect(m.ny).toBeLessThan(0.34);
  });

  it('rotates free-look camera yaw and pitch into Tertiary Left and cockpit look-down sectors', () => {
    const terL = buildCameraBasis({
      headingDeg: 0,
      pitchDeg: 0,
      bankDeg: 0,
      altitudeFt: 500,
      lookDownDeg: 0,
      fovYDeg: 60,
      aspect: 16 / 10,
      lookYawDeg: -75,
    });
    // Point at bearing -75° (West-Northwest) projects near center screen
    const bx = Math.sin((-75 * Math.PI) / 180) * 10000;
    const bz = -Math.cos((-75 * Math.PI) / 180) * 10000;
    const proj = projectWorldPoint(terL, bx, 0, bz)!;
    expect(Math.abs(proj.ndcX)).toBeLessThan(0.05);

    const lookDn = buildCameraBasis({
      headingDeg: 0,
      pitchDeg: 0,
      bankDeg: 0,
      altitudeFt: 500,
      lookDownDeg: 0,
      fovYDeg: 60,
      aspect: 16 / 10,
      lookPitchDeg: -20,
    });
    // Looking down moves the forward horizon UP on screen (positive ndcY)
    const pHorizon = projectWorldPoint(lookDn, 0, 0, -100000)!;
    expect(pHorizon.ndcY).toBeGreaterThan(0.4);
  });
});

describe('Charted towers, 10s map study, and nearby moving traffic', () => {
  it('generates 3 deterministic charted towers per leg with valid MSL tops and clear of dog boxes', () => {
    const route = getRouteById('buffalo-pound');
    for (let i = 0; i < 2; i++) {
      const leg = route.legs[i];
      const towers = buildLegTowers(leg);
      const dogBox = buildLegDogBox(leg, i as 0 | 1, i * leg.durationSec, route.initialFuelLb);
      expect(towers).toHaveLength(3);
      for (const tw of towers) {
        expect(tw.heightFt).toBeGreaterThanOrEqual(300);
        expect(tw.mslTopFt).toBeGreaterThan(leg.terrainElevation.minFt + tw.heightFt - 10);
        expect(tw.mslTopFt).toBeLessThanOrEqual(leg.terrainElevation.maxFt + tw.heightFt + 10);
        const distFromDogBox = bearingAndDistanceNm(tw.point, dogBox.anchorPoint).distanceNm;
        expect(distFromDogBox).toBeGreaterThan(1.0);
      }
    }
  });

  it('freezes flight clock and heads-down penalty during 10s map study and exits cleanly on skipMapStudy', () => {
    const engine = new SimEngine();
    engine.startSortie({
      difficulty: 'crawl',
      route: getRouteById('buffalo-pound'),
      seed: 15,
      startMapStudy: true,
    });
    engine.stopLoop();

    const s0 = engine.getSnapshot();
    expect(s0.mapStudyRemainingSec).toBeCloseTo(10, 1);
    expect(s0.focusZone).toBe('map');

    stepSeconds(engine, 4);
    const sMid = engine.getSnapshot();
    expect(sMid.mapStudyRemainingSec).toBeCloseTo(6, 1);
    expect(sMid.legSimTime).toBeCloseTo(-10, 2);
    expect(sMid.headsDownDurationSec).toBe(0);
    expect(sMid.totalSimTime).toBe(0);

    engine.skipMapStudy();
    const sAfter = engine.getSnapshot();
    expect(sAfter.mapStudyRemainingSec).toBe(0);
    expect(sAfter.focusZone).toBe('outside');
    expect(sAfter.headsDownDurationSec).toBe(0);

    stepSeconds(engine, 2);
    expect(engine.getSnapshot().legSimTime).toBeCloseTo(-8, 1);
  });

  it('spawns geodetic charted towers and moving nearby aircraft that can be acknowledged cleanly', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'crawl', route: getRouteById('buffalo-pound'), seed: 21 });
    engine.stopLoop();

    const s0 = engine.getSnapshot();
    const initialTower = s0.activeHazards.find((h) => h.kind === 'tower' && h.chartedTowerId);
    const initialTraffic = s0.activeHazards.find((h) => h.kind === 'traffic' && h.isAmbient);
    expect(initialTower?.geoPoint).toBeDefined();
    expect(initialTraffic?.geoPoint).toBeDefined();

    const startLat = initialTraffic!.geoPoint!.lat;
    const startLng = initialTraffic!.geoPoint!.lng;
    stepSeconds(engine, 5);
    const movedTraffic = engine.getSnapshot().activeHazards.find((h) => h.id === initialTraffic!.id);
    expect(movedTraffic?.geoPoint).toBeDefined();
    expect(
      movedTraffic!.geoPoint!.lat !== startLat || movedTraffic!.geoPoint!.lng !== startLng,
    ).toBe(true);

    engine.acknowledgeHazard(initialTraffic!.id);
    engine.acknowledgeHazard(initialTower!.id);
    const afterAck = engine.getSnapshot().activeHazards;
    expect(afterAck.find((h) => h.id === initialTraffic!.id)?.acknowledged).toBe(true);
    expect(afterAck.find((h) => h.id === initialTower!.id)?.acknowledged).toBe(true);

    // Ensure ambient traffic & towers never log missed-hazard penalties
    engine.abortToDebrief();
    expect(engine.getSnapshot().debrief!.hazardStats.missed).toBe(0);
  });
});

describe('Easy/Hard target mode & silent cockpit-driven workflow', () => {
  it('defaults targetAidMode to easy and switches cleanly to hard', () => {
    const engine = new SimEngine();
    expect(engine.getSnapshot().targetAidMode).toBe('easy');

    engine.configurePreFlight({ targetAidMode: 'hard' });
    expect(engine.getSnapshot().targetAidMode).toBe('hard');

    engine.startSortie({ difficulty: 'crawl', route: getRouteById('buffalo-pound'), seed: 3 });
    engine.stopLoop();
    expect(engine.getSnapshot().targetAidMode).toBe('hard');

    engine.setTargetAidMode('easy');
    expect(engine.getSnapshot().targetAidMode).toBe('easy');
  });

  it('silently completes HAA after Hack, auto-checks 5T Time/Turn/Track/Throttle, and credits TP/Next Leg from VFR map study', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'crawl', route: getRouteById('buffalo-pound'), seed: 5 });
    engine.stopLoop();

    stepSeconds(engine, 10); // cross IP
    engine.triggerHack();
    expect(engine.getSnapshot().fiveT.time).toBe(true);
    expect(engine.getSnapshot().gates.haa.status).not.toBe('done');

    // Fly stable for 3 seconds -> HAA silently completes & 5T Turn/Track/Throttle auto-check
    stepSeconds(engine, 3);
    const sAfterStab = engine.getSnapshot();
    expect(sAfterStab.gates.haa.status).toBe('done');
    expect(sAfterStab.fiveT.turn).toBe(true);
    expect(sAfterStab.fiveT.track).toBe(true);
    expect(sAfterStab.fiveT.throttle).toBe(true);
    expect(sAfterStab.fiveT.talk).toBe(false);

    // Click RMU (position check-in) -> completes 5T!
    engine.respondRadio('position');
    stepSeconds(engine, 0.2);
    expect(engine.getSnapshot().gates.fiveT.status).toBe('done');

    // Advance into TP / Next Leg window (legSimTime >= 135s) and open VFR Map for 1.5s
    stepSeconds(engine, 134);
    engine.setFocusZone('map');
    stepSeconds(engine, 1.5);

    const sAfterMap = engine.getSnapshot();
    expect(sAfterMap.gates.tpBrief.status).toBe('done');
    expect(sAfterMap.gates.nextLegPrep.status).toBe('done');
  });

  it('keeps chronometer stopped until Hack, counts cumulatively across legs, and requires manual turn at TP1', () => {
    const engine = new SimEngine();
    const route = getRouteById('buffalo-pound');
    engine.startSortie({ difficulty: 'crawl', route, seed: 12 });
    engine.stopLoop();

    // Fly 20s past the IP without clicking Hack -> clock must remain stopped at 00:00
    stepSeconds(engine, 30);
    const sNoHack = engine.getSnapshot();
    expect(sNoHack.legSimTime).toBeCloseTo(20, 1);
    expect(sNoHack.clockRunning).toBe(false);
    expect(sNoHack.clockElapsedSec).toBe(0);

    // Click Hack -> clock starts from 0 and increments continuously
    engine.triggerHack();
    stepSeconds(engine, 10);
    const sHacked = engine.getSnapshot();
    expect(sHacked.clockRunning).toBe(true);
    expect(sHacked.clockElapsedSec).toBeCloseTo(10, 1);

    // Fly through Leg 1 into Leg 2 -> clock keeps counting cumulatively without resetting
    let clockBeforeLeg2 = sHacked.clockElapsedSec;
    for (let s = 0; s < 170; s++) {
      const cur = engine.getSnapshot();
      if (cur.legNumber === 2) break;
      clockBeforeLeg2 = cur.clockElapsedSec;
      stepSeconds(engine, 1);
      engine.adjustThrottle(240 - cur.iasKts);
    }

    const sLeg2Start = engine.getSnapshot();
    expect(sLeg2Start.legNumber).toBe(2);
    expect(sLeg2Start.clockRunning).toBe(true);
    expect(sLeg2Start.clockElapsedSec).toBeGreaterThanOrEqual(clockBeforeLeg2);
    expect(sLeg2Start.gates.hack.status).toBe('done');
    // Still pointing near Leg 1 heading until pilot manually turns
    expect(Math.abs(angleDiffDeg(sLeg2Start.headingDeg, route.legs[0].plannedTrackDeg))).toBeLessThan(15);

    // Manual right turn via stick rotates aircraft toward Leg 2 heading (048 -> 156)
    const startHdg = sLeg2Start.headingDeg;
    engine.setStickInput(1, 0);
    stepSeconds(engine, 5);
    const sTurned = engine.getSnapshot();
    expect(sTurned.clockElapsedSec).toBeGreaterThan(sLeg2Start.clockElapsedSec + 4.5);
    expect(Math.abs(angleDiffDeg(sTurned.headingDeg, startHdg))).toBeGreaterThan(35);
    expect(Math.abs(angleDiffDeg(sTurned.headingDeg, route.legs[1].plannedTrackDeg))).toBeLessThan(
      Math.abs(angleDiffDeg(startHdg, route.legs[1].plannedTrackDeg)),
    );
  });
});

describe('Single-heading sun glare & 1% TRQ = 2 kts IAS', () => {
  it('maps each 1% torque change to exactly 2 kts of airspeed (60% TRQ = 240 KIAS)', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'crawl', route: getRouteById('buffalo-pound'), seed: 2 });
    engine.stopLoop();

    expect(engine.getSnapshot().torquePct).toBe(60);
    expect(engine.getSnapshot().throttlePct).toBe(60);
    expect(engine.getSnapshot().iasKts).toBe(240);

    engine.setThrottlePct(61);
    expect(engine.getSnapshot().torquePct).toBe(61);
    expect(engine.getSnapshot().iasKts).toBe(242);

    engine.setThrottlePct(55);
    expect(engine.getSnapshot().torquePct).toBe(55);
    expect(engine.getSnapshot().iasKts).toBe(230);

    engine.setThrottlePct(72);
    expect(engine.getSnapshot().torquePct).toBe(72);
    expect(engine.getSnapshot().iasKts).toBe(264);

    engine.adjustThrottle(2);
    expect(engine.getSnapshot().torquePct).toBe(73);
    expect(engine.getSnapshot().iasKts).toBe(266);
  });

  it('locks sun glare to a single compass heading and fades to zero away from it', () => {
    const engine = new SimEngine();
    const route = getRouteById('buffalo-pound');
    engine.startSortie({ difficulty: 'run', route, seed: 3 });
    engine.stopLoop();

    // Run mode Leg 1 glare denial triggers at 140s post-IP (10s pre-IP + 142s = 152s)
    stepSeconds(engine, 152);
    const denial = engine.getSnapshot().visualDenial;
    expect(denial?.active).toBe(true);
    expect(denial?.kind).toBe('glare');
    expect(denial?.sunHeadingDeg).toBeCloseTo((route.legs[0].plannedTrackDeg + 6) % 360, 1);

    const sunHdg = denial!.sunHeadingDeg!;
    expect(computeSunGlareIntensity(sunHdg, sunHdg)).toBeCloseTo(1.0, 3);
    expect(computeSunGlareIntensity((sunHdg + 31) % 360, sunHdg)).toBeGreaterThan(0.2);
    expect(computeSunGlareIntensity((sunHdg + 31) % 360, sunHdg)).toBeLessThan(0.7);
    expect(computeSunGlareIntensity((sunHdg + 90) % 360, sunHdg)).toBe(0);
    expect(computeSunGlareIntensity((sunHdg + 270) % 360, sunHdg)).toBe(0);
    expect(computeSunGlareIntensity((sunHdg + 180) % 360, sunHdg)).toBe(0);
  });
});

describe('Canadian VNC map features & debrief track comparison stats', () => {
  it('generates valid shared VNC roads, railroads, rivers, lakes, towns, and landmarks for every route', () => {
    for (const route of ROUTE_TEMPLATES) {
      const f = buildRouteMapFeatures(route);
      expect(f.roads.length).toBeGreaterThan(0);
      expect(f.railroads.length).toBeGreaterThan(0);
      expect(f.rivers.length).toBeGreaterThan(0);
      expect(f.lakes.length).toBeGreaterThan(0);
      expect(f.towns.length).toBeGreaterThan(0);
      expect(f.landmarks.length).toBeGreaterThan(0);

      for (const r of f.roads) {
        expect(r.points.length).toBeGreaterThanOrEqual(2);
        for (const p of r.points) {
          expect(Number.isFinite(p.lat) && Number.isFinite(p.lng)).toBe(true);
        }
      }
      for (const rr of f.railroads) {
        expect(rr.points.length).toBeGreaterThanOrEqual(2);
        for (const p of rr.points) {
          expect(Number.isFinite(p.lat) && Number.isFinite(p.lng)).toBe(true);
        }
      }
      for (const rv of f.rivers) {
        expect(rv.points.length).toBeGreaterThanOrEqual(2);
        for (const p of rv.points) {
          expect(Number.isFinite(p.lat) && Number.isFinite(p.lng)).toBe(true);
        }
      }
      for (const lk of f.lakes) {
        expect(Number.isFinite(lk.center.lat) && Number.isFinite(lk.center.lng)).toBe(true);
        expect(lk.polygon.length).toBeGreaterThanOrEqual(3);
      }
      for (const tw of f.towns) {
        expect(Number.isFinite(tw.center.lat) && Number.isFinite(tw.center.lng)).toBe(true);
        expect(tw.polygon.length).toBeGreaterThanOrEqual(3);
      }
      for (const lm of f.landmarks) {
        expect(Number.isFinite(lm.point.lat) && Number.isFinite(lm.point.lng)).toBe(true);
      }
    }
  });

  it('records geodetic telemetry and computes debrief track comparison stats when deviating off track', () => {
    const engine = new SimEngine();
    const route = getRouteById('buffalo-pound');
    engine.startSortie({ difficulty: 'crawl', route, seed: 42 });
    engine.stopLoop();

    engine.setStickInput(0.7, 0);
    stepSeconds(engine, 5);
    engine.abortToDebrief();

    const debrief = engine.getSnapshot().debrief;
    expect(debrief).not.toBeNull();
    expect(debrief!.route.id).toBe(route.id);

    const samples = debrief!.telemetry;
    expect(samples.length).toBeGreaterThan(0);
    for (const s of samples) {
      expect(Number.isFinite(s.lat)).toBe(true);
      expect(Number.isFinite(s.lng)).toBe(true);
      expect(Number.isFinite(s.crossTrackNm)).toBe(true);
    }

    expect(debrief!.trackStats.maxCrossTrackNm).toBeGreaterThan(0.05);
    expect(debrief!.trackStats.avgCrossTrackNm).toBeGreaterThan(0);
    expect(debrief!.trackStats.onCorridorPct).toBeGreaterThanOrEqual(0);
    expect(debrief!.trackStats.onCorridorPct).toBeLessThanOrEqual(100);
  });
});

