import { describe, expect, it } from 'vitest';
import { parseVoiceCommand } from '../../audio/VoicePTT';
import { getRouteById } from '../routes';
import { angleDiffDeg } from '../ScoringEngine';
import { SimEngine } from '../SimEngine';

function stepSeconds(engine: SimEngine, sec: number) {
  const ticks = Math.round(sec / 0.1);
  for (let i = 0; i < ticks; i++) {
    engine.step(0.1);
  }
}

describe('SimEngine drift physics & penalties', () => {
  it('doubles drift multiplier when Heads-Down drawer is open and multiplies 1.75x after 12s HAAL gap', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'crawl', route: getRouteById('red-river'), seed: 42 });
    engine.stopLoop();

    expect(engine.getDriftMultiplier()).toBe(1.0);
    engine.setDrawerTab('kneeboard');
    expect(engine.getDriftMultiplier()).toBe(2.0);

    stepSeconds(engine, 12.5);
    expect(engine.getDriftMultiplier()).toBeCloseTo(3.5, 2);

    const snap = engine.getSnapshot();
    expect(snap.headsDownDurationSec).toBeGreaterThan(6.0);
    expect(snap.longestHaalGapSec).toBeGreaterThan(12.0);

    // Close drawer, check tunneling logged in debrief
    engine.setDrawerTab(null);
    engine.abortToDebrief();
    const debrief = engine.getSnapshot().debrief!;
    expect(debrief.events.some((e) => e.code === 'HEADS_DOWN_TUNNELING')).toBe(true);
    expect(debrief.penaltyPts).toBeGreaterThanOrEqual(8);
  });

  it('applies 15s kneeboard lock and heading error when Leg 1 Next Leg Prep is skipped', () => {
    const engine = new SimEngine();
    const route = getRouteById('red-river');
    engine.startSortie({ difficulty: 'crawl', route, seed: 10 });
    engine.stopLoop();

    // Fly through Leg 1 without Next Leg Prep while holding altitude/speed nominal
    for (let s = 0; s < 200; s++) {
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
    const route = getRouteById('red-river');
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
    expect(Math.abs(angleDiffDeg(snap.headingDeg, route.legs[1].plannedTrackDeg))).toBeLessThan(8);
  });
});

describe('Chaos Engine & ScoringEngine triage rules', () => {
  it('triggers wind shift pulling GPS GS down (~218 kts) and skewing ground track in Run mode', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'run', route: getRouteById('red-river'), seed: 1 });
    engine.stopLoop();

    stepSeconds(engine, 44);
    engine.adjustThrottle(240 - engine.getSnapshot().iasKts);
    const snap = engine.getSnapshot();
    expect(snap.windHeadwindKts).toBe(-22);
    expect(snap.groundSpeedKts).toBeCloseTo(218, 0);
    expect(snap.crosswindDriftDeg).toBe(10);
  });

  it('awards Triage Bonus for compressing Ops Check to Fuel Only after disruption and beats late Full Ops Check', () => {
    const route = getRouteById('red-river');

    // Run A: Compress Ops Check to Fuel Only on time under Run disruption
    const smart = new SimEngine();
    smart.startSortie({ difficulty: 'run', route, seed: 7 });
    smart.stopLoop();
    smart.triggerHack();
    smart.triggerHaaCheck();
    smart.completeFiveTAll();
    stepSeconds(smart, 90);
    smart.adjustAltitude(500 - smart.getSnapshot().altitudeFt);
    smart.completeGsCheck('visual');
    stepSeconds(smart, 20); // ~110s, after wind shift + factor radio + tower
    smart.completeOpsCheck('compressFuel');
    stepSeconds(smart, 35); // ~145s
    smart.advanceTpBrief('fallbackBigMed');
    stepSeconds(smart, 12); // ~157s
    smart.advanceNextLegPrep('nextTrack');
    smart.advanceNextLegPrep('nextSpeed');
    smart.advanceNextLegPrep('nextThreats');
    smart.abortToDebrief();

    // Run B: Same timeline, but insists on Full Ops Check LATE (148s)
    const late = new SimEngine();
    late.startSortie({ difficulty: 'run', route, seed: 7 });
    late.stopLoop();
    late.triggerHack();
    late.triggerHaaCheck();
    late.completeFiveTAll();
    stepSeconds(late, 90);
    late.adjustAltitude(500 - late.getSnapshot().altitudeFt);
    late.completeGsCheck('visual');
    stepSeconds(late, 58); // ~148s (late ops check)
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
    engine.startSortie({ difficulty: 'run', route: getRouteById('red-river'), seed: 9 });
    engine.stopLoop();

    // Step until Leg 1 Non-Factor radio call at 152s
    stepSeconds(engine, 153);
    expect(engine.getSnapshot().activeRadio?.isFactor).toBe(false);

    // Push altitude out of band (<425')
    engine.adjustAltitude(390 - engine.getSnapshot().altitudeFt);
    engine.respondRadio('position');
    engine.abortToDebrief();

    const debrief = engine.getSnapshot().debrief!;
    expect(debrief.radioStats.nonFactorInversions).toBe(1);
    expect(debrief.events.some((e) => e.code === 'PRIORITY_INVERSION_RADIO')).toBe(true);
    expect(debrief.penaltyPts).toBeGreaterThanOrEqual(10);
  });
});

describe('Voice PTT parser', () => {
  it('parses key aviation chair-fly phrases', () => {
    expect(parseVoiceCommand('hack stopwatch')[0]?.type).toBe('hack');
    expect(parseVoiceCommand('time turn track throttle talk')[0]?.type).toBe('fiveTAll');
    expect(parseVoiceCommand('fuel good')[0]?.type).toBe('opsCompressFuel');
    expect(parseVoiceCommand('big medium small')[0]?.type).toBe('tpAll');
    expect(parseVoiceCommand('traffic no factor')[0]?.type).toBe('radioIgnore');
    expect(parseVoiceCommand('tower spotted')[0]?.type).toBe('hazardAck');
  });
});

describe('Visual / MSL 500 AGL altitude cues', () => {
  it('defaults to visual/MSL mode and derives AGL over undulating terrain', () => {
    const engine = new SimEngine();
    const route = getRouteById('foothill-valley');
    engine.startSortie({ difficulty: 'crawl', route, seed: 3 });
    engine.stopLoop();

    const startSnap = engine.getSnapshot();
    expect(startSnap.altitudeMode).toBe('visual');
    expect(startSnap.altitudeFt).toBeCloseTo(500, 1);
    expect(startSnap.mslAltitudeFt).toBeCloseTo(startSnap.terrainElevationFt + 500, 1);

    // adjustAltitude moves Baro MSL directly and updates AGL
    const mslBefore = startSnap.mslAltitudeFt;
    engine.adjustAltitude(25);
    expect(engine.getSnapshot().mslAltitudeFt).toBeCloseTo(mslBefore + 25, 1);
    expect(engine.getSnapshot().altitudeFt).toBeCloseTo(525, 1);

    // Advance downrange across Foothill Valley terrain undulations
    stepSeconds(engine, 45);
    const laterSnap = engine.getSnapshot();
    expect(Math.abs(laterSnap.terrainElevationFt - startSnap.terrainElevationFt)).toBeGreaterThan(5);
    expect(laterSnap.altitudeFt).toBeCloseTo(laterSnap.mslAltitudeFt - laterSnap.terrainElevationFt, 1);
  });

  it('produces visual-cue coaching callouts for low/high excursions in visual mode', () => {
    const engine = new SimEngine();
    engine.startSortie({ difficulty: 'crawl', route: getRouteById('red-river'), seed: 4 });
    engine.stopLoop();

    // Sink low (<410' AGL)
    engine.adjustAltitude(-130);
    stepSeconds(engine, 2);
    // Climb high (>610' AGL)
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
