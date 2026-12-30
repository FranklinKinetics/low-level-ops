// The one T-6A performance model every module reads. Each module keeps its own flying; this only holds the aircraft's
// numbers. They come from published figures, listed with their sources in t6a-airframe.js, and from estimates labelled
// as such. None is read off a performance chart.
//
// Since Traffic plan Step 5c Phase 1 the formulas live in aircraft-performance.js (makePerformance) and this file
// holds the T-6A's numbers and builds its set with them (T6A_PERFORMANCE). Every name it exported before is still
// exported here. The split S stays here.
//
// Speeds are knots: KIAS where the published figures use indicated airspeed, KTAS where
// the motion needs true airspeed. Altitudes are feet, pressure altitude on a
// standard day. G is the load factor.
import { G_FTPS2, KT_TO_FTPS } from './units.js';
import { isaDensityRatio, speedOfSoundKt } from './atmosphere.js';
import { T6A_AIRFRAME, T6A_FIT, bestGlide, stallKiasAtWeight } from './t6a-airframe.js';
import { stepPointMass, pointMassState, pointMassFlight } from './point-mass.js';
import { makePerformance, iasToTasKt, tasToIasKt, machToKiasKt, thrustAtShaftHp, shaftHpForThrust } from './aircraft-performance.js';

/**
 * The T-6A's flight envelope and airspeed limits, clean, at weightLb.
 *  - maxG, minG, voKias, vmoKias, mmo: EASA type certificate data sheet EASA.IM.A.636.
 *  - stallKias, the 1 G stall at weightLb: stallKiasAtWeight, 84 KIAS at 6,100 lb.
 *  - rollingMaxG 4.7: two thirds of the limit load factor (CS 23.349). rollingMinG 0: the trainer's published
 *    requirement of +4 to 0 G rolling (AFIT T-6A Systems Engineering Case Study, p. 24).
 */
export const T6A_LIMITS = Object.freeze({
  maxG: 7, minG: -3.5, rollingMaxG: 4.7, rollingMinG: 0,
  stallKias: stallKiasAtWeight(T6A_FIT.weightLb), voKias: 227, vmoKias: 316, mmo: 0.67, weightLb: T6A_FIT.weightLb,
});

/**
 * The T-6A's roll and G onset: the one aircraft limit every module stays under (the owner's ruling; whole-tool decision with the Docs keeper; Formation's part TS-85). ESTIMATES from standard aerodynamics (the review's
 * performance audit, 5 Oct 21:59Z-22:01Z): no manual among the sources gives them, so they stay estimates until the owner
 * corrects them.
 *  - full-stick roll rate: rollPerKtasDps per knot of TRUE airspeed (a roll rate at a fixed helix angle grows with true
 *    airspeed), capped at maxRateDps: about 131°/s at 200 KIAS and 8,000 ft, the cap from about 345 KTAS (only near VMO at
 *    height). 0.58 is a typical value, set by the owner's recall of a full-stick 360° roll at about 200 KIAS: "Probably 3 seconds"
 *    (23 Dec 2026), stick over to wings level; real rates probably vary from day to day (his words the same day). Standard
 *    aerodynamics on the airframe gives the same figure (aileron travel 20° up and 11° down, EASA.IM.A.636; helix angle pb/2V
 *    about 0.10, range 0.07-0.14; ALL-39, with its 200°/s cap). His own rolls recorded in 2022 (GoPro telemetry) reached
 *    83-100°/s at about 110-140 KTAS, above this, so on some days, or at low speed, the real figure is up to about 0.72;
 *  - roll acceleration: full rate in fullRateSec, the acceleration itself built over onsetSec (the owner's ruling, from the review's estimate of a brisk full stick throw; his 02:08Z ask, "the roll rate itself just
 *    needs to be realistic and smoothed (not instant acceleration)"). Only a roll that carries its acceleration uses it
 *    (core easeRoll's onsetSec: the Formation's #2, TS-196); the limits below leave it out;
 *  - G onset (T6A_G_ONSET): 4 G per second, building at 16 G/s² (the Formation fluid Lead's number, design 5.3).
 * A module's own gentler rate (a pilot's) is its choice; it never goes past these (rollWithinT6A).
 */
export const T6A_ROLL = Object.freeze({ rollPerKtasDps: 0.58, maxRateDps: 200, fullRateSec: 0.3, onsetSec: 0.2 });
/** The T-6A's G onset in easeValue's shape (flight-math.js): G per second, and per second². An estimate (T6A_ROLL). */
export const T6A_G_ONSET = Object.freeze({ maxRateDps: 4, maxAccelDps2: 16 });
/**
 * The fastest G ever builds, G per second: the ceiling the envelope gates hold every roll-in under (Formation handling.js,
 * Traffic envelope.js). 6 G/s (ALL-40, the owner's ruling; it was 8, twice T6A_G_ONSET): no
 * pilot source supports more (centrifuge training tops out about 6 G/s; the owner's recorded pulls peak under 3 G/s). An estimate.
 */
export const T6A_G_ONSET_CEILING_GPS = 6;

/**
 * Pitch attitude: the angle of attack the wing needs on top of the flight path
 * angle. AoA = (aoa180Deg / liftBoost) × G × (180 ÷ KIAS)² + flapDelta, an estimate (TR-281) set so
 * the owner's locked high-speed / ground attitudes stay exact (2.5° on the gear on level ground,
 * ~0° level at 180 KIAS, -0.8° at 220 KIAS; the owner's ruling & 11 Oct 2026) while slow-speed
 * attitudes rise naturally through downwind, final, threshold and flare (est.; ~+3.2° at 120 T/O DW,
 * ~+1.0° at 110 -3° LDG final, ~+2.8° at 100 -3° threshold, ~+7–8.5° flare). The wing's lift slope from standard
 * finite-wing theory gives 3.3 to 4.2 for aoa180Deg between 5,200 and 6,500 lb. propwashK models the
 * PT6A-68 slipstream lift boost over the inboard flapped wing when throttle > 0 (est., 8.1 ft prop) so full-power 6° takeoff rotation at 95 KIAS climbs cleanly off the runway.
 */
export const T6A_PITCH = Object.freeze({
  aoa180Deg: 3.2,
  datumDeg: 2.95,
  takeoffFlapAoADeg: -1.1,
  landingFlapAoADeg: -1.6,
  /** Full-power propeller slipstream lift-boost constant, ft²/s² (est.). */
  propwashK: 23600,
  /** On the wheels, level ground: the gear holds the nose 2.5° up (the owner's ruling and 11 Oct 2026 01:26Z). Traffic's
   * path-follower.js GROUND_ATTITUDE_DEG is the same number, kept there until the owner points it here. */
  onGearDeg: 2.5,
});

/**
 * The T-6A's best glide with the engine out, by configuration, in still air: worked from the clean drag plus the usual
 * extra drag of gear, flap or a windmilling propeller (bestGlide, T6A_AIRFRAME). All estimates. The extra drag of a
 * feathered propeller is left out, so the clean glide is a little kind. kias is the model's own best glide speed at
 * T6A_LIMITS.weightLb, not a checklist speed.
 */
const glideRow = (extraCd, prop = 'feathered') => Object.freeze({ ...bestGlide(extraCd), prop });
export const T6A_GLIDE = Object.freeze({
  clean: glideRow(0),
  gearDown: glideRow(T6A_AIRFRAME.gearCd),
  flapsTakeoff: glideRow(T6A_AIRFRAME.gearCd + T6A_AIRFRAME.takeoffFlapCd),
  landing: glideRow(T6A_AIRFRAME.gearCd + T6A_AIRFRAME.landingFlapCd),
  windmilling: glideRow(T6A_AIRFRAME.windmillingPropCd, 'windmilling'),
});

/**
 * How the model flies a manoeuvre (the owner, 2026-09-30 09:27Z; SMM 14.16).
 * - shakerMarginKt: pulls fly in the stick shaker, not on the stall line. The
 *   warning must start at least 5 kt above the stall (14 CFR 23.207, 2011); 7 kt here, an estimate.
 * - splitSMaxG: the most G the split S pulls; the owner's ruling
 *   (AIF 2410's maximum; SMM Table 14.1 gives about 4 G).
 * - rollRateDegPerSec: the roll inverted, at SPEC-turn-fight's 90°/s default
 *   (no manual gives one).
 * - splitSNoseUpDeg, splitSRollG: the split S raises the nose to about 20° up,
 *   then rolls inverted at about 0.5 G (SMM 14.16 para 41).
 */
export const T6A_MANOEUVRE = Object.freeze({
  shakerMarginKt: 7, splitSMaxG: 5, rollRateDegPerSec: 90, splitSNoseUpDeg: 20, splitSRollG: 0.5,
});

/**
 * The T-6A's performance set: the numbers above put through the one set of formulas (aircraft-performance.js
 * makePerformance; Traffic plan Step 5c Phase 1). Every function this file exports under its own name below is this
 * set's, so a caller reads the same numbers it always has. Another aircraft is another set (ct102b-performance.js).
 */
export const T6A_PERFORMANCE = makePerformance({
  name: 'T-6A',
  fit: T6A_FIT,
  limits: T6A_LIMITS,
  roll: T6A_ROLL,
  gOnset: T6A_G_ONSET,
  pitch: T6A_PITCH,
  glide: { table: T6A_GLIDE, gearDragFactor: 1 },
  manoeuvre: T6A_MANOEUVRE,
});

/** The most G the wing gives at this speed before it stalls: (KIAS ÷ stall speed)². */
export const stallLimitG = T6A_PERFORMANCE.stallLimitG;

/** The G the aircraft can pull now: the stall line, capped at +7 G (+4.7 G while rolling). */
export const availableG = T6A_PERFORMANCE.availableG;

/** The T-6A's roll limits at a true airspeed (knots), in easeRoll's shape { maxRateDps, maxAccelDps2 }. Estimates (T6A_ROLL). */
export const rollLimitsAtKtasT6A = T6A_PERFORMANCE.rollLimitsAtKtas;

/**
 * A module's roll limits held under the aircraft's at a true airspeed: the lower rate and the lower acceleration of the
 * two. limits: { maxRateDps, maxAccelDps2 } (a pilot's, a formation's); ktas: knots.
 */
export const rollWithinT6A = T6A_PERFORMANCE.rollWithin;

// The speed of sound and the pressure ratio live in atmosphere.js; speedOfSoundKt
// is exported here too, under the same name, for the modules that read it from this file.
export { speedOfSoundKt };

// True airspeed from indicated and back (IAS ÷ √σ, no compressibility; σ the standard day's unless the caller passes
// the day's own), and the KIAS an indicator reads at a Mach number: the same for every aircraft, so they live in
// aircraft-performance.js and are exported here too, under the same names, for the modules that read them from this file.
export { iasToTasKt, tasToIasKt, machToKiasKt };

/**
 * The fastest the T-6A may fly at altFt, in KIAS: VMO 316, or Mmo 0.67 where that is slower (above about
 * 18,900 ft; 279 KIAS at 25,000 ft). This is the airspeed indicator's reading,
 * for showing a pilot. Do not hold a model's IAS (TAS × √σ, iasToTasKt) to it:
 * that flies about Mach 0.69 at 25,000 ft. Use modelMaxIasT6A for that.
 * altFt must be finite, or it throws a RangeError.
 */
export const maxKiasT6A = T6A_PERFORMANCE.maxKias;

/**
 * The same limit on the model's own IAS (TAS × √σ, no compressibility), for
 * holding a flown aircraft to it: VMO 316, or the IAS at a true Mach 0.67
 * where that is slower (from about 17,600 ft; 270 at 25,000 ft). Flown at this
 * speed the model is never over Mach 0.67. altFt must be finite, or it throws
 * a RangeError.
 */
export const modelMaxIasT6A = T6A_PERFORMANCE.modelMaxIas;

/** Energy height in feet: altitude + V²/2g, V true airspeed. */
export function energyHeightFt(altFt, ktas) {
  const v = ktas * KT_TO_FTPS;
  return altFt + v * v / (2 * G_FTPS2);
}

/**
 * Maximum-power thrust ÷ weight (propellerThrustLb with T6A_FIT): falls with true airspeed, and holds its power to about
 * 15,500 ft before falling with density.
 */
export const thrustPerWeight = T6A_PERFORMANCE.thrustPerWeight;

/** The torque gauge, percent of the rated 1,100 shp, that gives a thrust ÷ weight at this speed and height. Not capped. */
export function torquePctForThrust(thrustPerW, kias, altFt) {
  const shp = shaftHpForThrust(T6A_FIT.prop, thrustPerW * T6A_FIT.weightLb, iasToTasKt(kias, altFt), isaDensityRatio(altFt));
  return 100 * shp / T6A_FIT.prop.shaftHp;
}

/** The thrust ÷ weight at a torque in percent: torquePctForThrust turned round. */
export function thrustAtTorquePct(pct, kias, altFt) {
  return thrustAtShaftHp(T6A_FIT.prop, pct / 100 * T6A_FIT.prop.shaftHp, iasToTasKt(kias, altFt), isaDensityRatio(altFt)) / T6A_FIT.weightLb;
}

/**
 * Drag ÷ weight, clean: a zero-lift part growing with KIAS² and a part growing
 * with G² ÷ KIAS² (T6A_FIT). At a given IAS it is
 * the same at any height; altFt is there so every function reads alike.
 */
export const dragPerWeight = T6A_PERFORMANCE.dragPerWeight;

/** (Thrust − drag) ÷ weight at maximum power: what is left to climb or speed up with. */
export const excessThrustPerWeight = T6A_PERFORMANCE.excessThrustPerWeight;

/**
 * Pitch attitude in degrees, nose up positive: flight path angle (climb rate ÷
 * true airspeed, both ft/s) plus angle of attack at this KIAS and G (T6A_PITCH),
 * adjusted for flap configuration when provided.
 */
export const pitchDegFromClimb = T6A_PERFORMANCE.pitchDegFromClimb;

/**
 * The pitch attitude the pilot sees, in degrees nose up: pitchDegFromClimb less T6A_PITCH.datumDeg, the angle the
 * fuselage sits nose-down from the wing's zero-lift line. Fitted (TR-281, est.) to the owner's locked attitudes
 * (-0.5 to -1° level at 220 KIAS, ~0° level at 180 KIAS, 2.5° on the gear on level ground; 6 Oct & 11 Oct 2026)
 * with realistic slow-speed AoA rise through downwind, final, threshold, and flare, and optional full-power
 * propwash lift credit (throttle 0..1) during takeoff/climb-out. For display and attitude targets; pitchDegFromClimb
 * itself is unchanged for the code that already uses it.
 */
export const attitudeDegFromClimb = T6A_PERFORMANCE.attitudeDegFromClimb;

/** excessThrustPerWeight as stepPointMass's excessFn, which passes true airspeed. */
export const t6aExcessFn = T6A_PERFORMANCE.excessFn;

/** The excess-power callback for the point-mass step at part throttle: thrust scales with `throttle` (0 to 1), drag does not. Full throttle is t6aExcessFn itself. */
export const excessFnFor = T6A_PERFORMANCE.excessFnFor;

/**
 * Sink rate in ft/min for a T6A_GLIDE configuration ('clean', 'gearDown',
 * 'flapsTakeoff', 'landing', 'windmilling') at kias: true airspeed ÷ the glide ratio. The
 * ratio is fixed through the air, so the sink rate grows with height.
 */
export const glideSinkFpm = T6A_PERFORMANCE.glideSinkFpm;

/**
 * The glide ratio through the air for a T6A_GLIDE configuration: feet flown
 * for each foot of height lost (clean, about 12). Estimates (T6A_GLIDE).
 */
export const glideRatio = T6A_PERFORMANCE.glideRatio;

/**
 * Drag ÷ weight, engine off and prop feathered, for a T6A_GLIDE configuration ('clean', 'gearDown', 'flapsTakeoff',
 * 'landing') at kias, altFt and g: the clean drag with the zero-lift part raised by the gear's and flap's (T6A_GLIDE).
 */
export const glideDragPerWeight = T6A_PERFORMANCE.glideDragPerWeight;

const SPLIT_S_MIN_KIAS = 1;     // the point-mass step needs a speed; slower than this is a tail slide
const SPLIT_S_STEP_SEC = 0.02;
const SPLIT_S_MAX_SEC = 120;    // a guard: the slowest entry takes about 30 s (at 30,000 ft)

/**
 * The angle of attack indexer, in units (the owner's ruling: the stick shaker comes on at 15 units, and a pilot may
 * ease on to 17; SMM 14.14 para 33: 17 units is just under the 18-unit stall).
 */
export const T6A_AOA = Object.freeze({ shakerUnits: 15, stallUnits: 18 });

/**
 * The G a pull at an AOA indexer reading (units) gives at this speed. The lift is taken as rising evenly with the units
 * from the shaker's (15 units: shakerG, 1 G at the shaker speed) to the stall line's (18 units); an estimate, as is the
 * shaker's margin. 17 units is about 95% of the stall line's G, 11% above the shaker's. At most maxG.
 */
export function gAtAoaUnits(kias, units, { stallKias = T6A_LIMITS.stallKias, marginKt = T6A_MANOEUVRE.shakerMarginKt, maxG = T6A_LIMITS.maxG } = {}) {
  const atShaker = (stallKias / (stallKias + marginKt)) ** 2; // the shaker's share of the stall line's lift
  const share = atShaker + ((units - T6A_AOA.shakerUnits) / (T6A_AOA.stallUnits - T6A_AOA.shakerUnits)) * (1 - atShaker);
  return Math.min(share * (kias / stallKias) ** 2, maxG);
}

/**
 * The G a pull in the stick shaker gives at this speed: 1 G at the shaker
 * speed (stall + margin, 91 KIAS), growing with KIAS², at most maxG (the
 * envelope's 7 G unless told). With no margin it is the stall line.
 */
export const shakerG = T6A_PERFORMANCE.shakerG;

/**
 * The split S as the SMM flies it (14.16 para 41), at full power: raise the
 * nose to 20° up in the shaker, roll inverted at 0.5 G at the roll rate, then
 * pull through in the shaker until level, up to 5 G (the owner's cap, not the
 * SMM's: its Table 14.1 gives about 4 G). Below the shaker speed
 * (91 KIAS) the nose can't come up without stalling, so the split S starts
 * with the roll: it gains no height first and loses about 300 ft more from
 * the entry, while the loss from the top hardly changes.
 *
 * options (each defaults to T6A_LIMITS or T6A_MANOEUVRE): stallKias,
 * marginKt, maxG (the pull's cap, default splitSMaxG), rollRateDegPerSec,
 * noseUpDeg, rollG, and rollLeft (default false: rolls right).
 * kias from 1 to VMO (316) and a finite altFt, or it throws a RangeError.
 *
 * Returns lossFt (the height lost from the entry altitude, the owner's measure),
 * fromTopFt (from the top of the nose-up), exitKias, peakG, timeSec, turnDeg
 * (the heading change, −180 to 180°, + counter-clockwise: near ±180°, since
 * the split S reverses the heading), exitClimbDeg, exitUpright, and completed
 * (false when it could not pull through to level, for example with maxG at
 * 1 G, and stopped after 120 s). About 800 steps: fine for a readout or a
 * deck check, not once per frame.
 */
export function splitST6A(kias, altFt, options = {}) {
  if (!(kias >= SPLIT_S_MIN_KIAS && kias <= T6A_LIMITS.vmoKias && Number.isFinite(altFt))) {
    throw new RangeError(`split S from ${kias} KIAS at ${altFt} ft: needs ${SPLIT_S_MIN_KIAS} to ${T6A_LIMITS.vmoKias} KIAS and a finite height`);
  }
  const m = T6A_MANOEUVRE;
  const {
    stallKias = T6A_LIMITS.stallKias, marginKt = m.shakerMarginKt, maxG = m.splitSMaxG,
    rollRateDegPerSec = m.rollRateDegPerSec, noseUpDeg = m.splitSNoseUpDeg, rollG = m.splitSRollG, rollLeft = false,
  } = options;
  const shaker = { stallKias, marginKt, maxG };
  let s = pointMassState({ altFt, ktas: iasToTasKt(kias, altFt), headingRad: 0 });
  let t = 0, peakG = 0, topFt = altFt, bank = 0;
  const now = () => pointMassFlight(s);
  const pull = () => { const f = now(); return shakerG(tasToIasKt(f.ktas, f.altFt), shaker); };
  const fly = (g, bankRad) => {
    s = stepPointMass(s, { g, bankRad }, SPLIT_S_STEP_SEC, t6aExcessFn);
    t += SPLIT_S_STEP_SEC;
    peakG = Math.max(peakG, g);
    topFt = Math.max(topFt, s.z);
  };
  const going = () => t < SPLIT_S_MAX_SEC;
  const noseUp = noseUpDeg * Math.PI / 180;
  while (now().climbRad < noseUp && pull() > 1 && going()) fly(pull(), 0);
  const side = rollLeft ? -1 : 1;
  while (bank < Math.PI && going()) {
    bank = Math.min(Math.PI, bank + rollRateDegPerSec * Math.PI / 180 * SPLIT_S_STEP_SEC);
    fly(rollG, side * bank);
  }
  let down = false, completed = false;
  while (going()) {
    const climb = now().climbRad;
    if (climb < 0) down = true;
    if (down && climb >= 0) { completed = true; break; }
    fly(pull(), side * Math.PI);
  }
  const f = now();
  return {
    lossFt: altFt - s.z,
    fromTopFt: topFt - s.z,
    exitKias: tasToIasKt(f.ktas, f.altFt),
    peakG,
    timeSec: t,
    turnDeg: f.headingRad * 180 / Math.PI,
    exitClimbDeg: f.climbRad * 180 / Math.PI,
    // With the bank at 180°, the lift points up (upright) when the carried up points down.
    exitUpright: Math.cos(bank) * s.up.z > 0,
    completed,
  };
}
