// The T-6A's thrust and drag, worked from published figures and, for the gear's drag, one
// SMM figure. Nothing here is read off a performance chart.
//
// Two things about the aeroplane are not published: its zero-lift drag and how much of the engine's power the propeller
// turns into thrust. Two published performance figures settle them (solveAirframe): the top level speed and the initial
// rate of climb. Everything else the model says (turns, glide, climb with height) follows by standard aerodynamics.
//
// Sources, all public:
//  [EASA]  EASA type certificate data sheet EASA.IM.A.636 issue 4, Model 3000 (T-6A family), 6 March 2020
//  [ENG]   EASA type certificate data sheet EASA.IM.E.038 issue 1, PT6A-68 series, 20 April 2016
//  [TXT]   Textron T-6C Texan II data sheet, 2015
//  [USAF]  US Air Force fact sheet, T-6A Texan II
//  [USN]   US Navy fact file, T-6A Texan II
//  [USNI]  "Pilot's Report: Flying the JPATS Winner, the Beech Mk II", US Naval Institute Proceedings, June 1996
//  [SMM]   CT-156 Harvard II Standard Manoeuvre Manual, 28 August 2024
//  [BOOK]  J. Roskam, Airplane Design Part I, Table 3.6: usual drag increments and span efficiencies
import { FT_PER_NM, KT_TO_FTPS, SEA_LEVEL_DENSITY_SLUG_FT3 } from './units.js';
import { isaDensityRatio } from './atmosphere.js';
import { propellerThrustLb } from './aircraft-performance.js';

/** The published figures, and the estimates (marked) the working needs. */
export const T6A_AIRFRAME = Object.freeze({
  wingAreaSqFt: 175.3,          // [TXT]
  spanFt: 33 + 5 / 12,          // [EASA], [TXT]
  propDiameterFt: 97 / 12,      // [EASA]
  shaftHp: 1100,                // [EASA], take-off and maximum continuous
  uncappedShaftHp: 1700,        // [USNI]: flat-rated to 1,100 from 1,700. Sets the height full power is held to
  jetThrustLbPerShp: 185 / 1250, // [ENG]: 823 N at 932 kW
  lapseExponent: 0.9,           // estimate: power falls with density to this power once it is no longer flat-rated. The usual
                                // range is 0.7 to 1; 0.9 gives 18,000 ft in 6.0 min ([USAF]: under 6) and 306 KTAS at 29,000 ft
                                // ([USNI]: 305)
  weightLb: 6500,               // [USN]: maximum take-off weight, which the published performance is taken to belong to
  flownWeightLb: 6100,          // the weight the model flies at: a normal ride mid-sortie (the owner's ruling). Basic weight 5,170 lb
                                // [TXT], two crew (400 lb, an estimate) and half the 1,100 lb of fuel [EASA] come to 6,120. Drag,
                                // climb and the stall speed all follow it
  topSpeed: Object.freeze({ ktas: 270, altFt: 1000 }),          // [USN]: 270 kt at 1,000 ft, level
  climb: Object.freeze({ fpm: 3100, kias: 140, altFt: 0 }),     // [USAF] the rate, taken as sea level; [USNI] the speed
  oswaldE: 0.8,                 // estimate: [BOOK] gives 0.80 to 0.85 clean
  // Extra zero-lift drag, as coefficients on the wing area.
  // The gear is a compromise between two [SMM] figures that no single drag number meets. A gear-down orbit at 120 KIAS and 30°
  // of bank should lose about 2,600 ft (13.6 para 13), which needs about 0.05; here it loses about 2,150. Level flight at
  // 120 KIAS with gear and take-off flap should take about 35% torque (4.21 para 51), which needs less; here it takes 37.
  gearCd: 0.030,                // [BOOK]'s range starts at 0.015
  // The low end of [BOOK]'s ranges, tuned: level at 120 KIAS with gear and flap should take about 35% torque with
  // take-off flap and 55% with landing flap ([SMM] low approach, para 51). Here 37 and 56.
  takeoffFlapCd: 0.010,         // 0.010 to 0.020
  landingFlapCd: 0.055,         // 0.055 to 0.075
  windmillingPropCd: 0.029,     // estimate: a drag coefficient of 0.1 on the propeller disc
});

const Q_PER_KT2 = 0.5 * SEA_LEVEL_DENSITY_SLUG_FT3 * KT_TO_FTPS * KT_TO_FTPS; // dynamic pressure per KIAS², lb/ft²

/**
 * The thrust and drag numbers for an airframe, in the shape makePerformance's fit takes. Drag ÷ weight is
 * dragA × KIAS² + dragB × G² ÷ KIAS². Thrust is propellerThrustLb's, with prop.recovery the share of the ideal
 * propeller's thrust the real one gives. Both unknowns are solved at the weight the published figures belong to
 * (airframe.weightLb); weightLb then sets the weight the aeroplane is flown at.
 */
export function solveAirframe(airframe, weightLb = airframe.weightLb) {
  const a = airframe;
  const aspectRatio = a.spanFt * a.spanFt / a.wingAreaSqFt;
  const inducedLb = (w) => w * w / (Q_PER_KT2 * a.wingAreaSqFt * Math.PI * a.oswaldE * aspectRatio); // × G² ÷ KIAS², in lb
  const prop = {
    shaftHp: a.shaftHp, uncappedShaftHp: a.uncappedShaftHp, diskSqFt: Math.PI * (a.propDiameterFt / 2) ** 2,
    lapseExponent: a.lapseExponent, jetThrustLbPerShp: a.jetThrustLbPerShp, recovery: 1,
  };
  // Thrust = recovery × ideal + jet, and drag = zero-lift part × cd0 + induced part, so each figure is one straight-line
  // equation in the two unknowns: recovery × ideal − cd0 × zeroLift = needed − jet.
  const equation = (ktas, altFt, sinClimb) => {
    const sigma = isaDensityRatio(altFt);
    const kias2 = ktas * ktas * sigma;
    const both = propellerThrustLb(prop, ktas, sigma);
    const jet = propellerThrustLb({ ...prop, recovery: 0 }, ktas, sigma);
    return {
      ideal: both - jet,
      zeroLift: Q_PER_KT2 * a.wingAreaSqFt * kias2,
      needed: inducedLb(a.weightLb) * (1 - sinClimb * sinClimb) / kias2 + a.weightLb * sinClimb - jet,
    };
  };
  const top = equation(a.topSpeed.ktas, a.topSpeed.altFt, 0);
  const climbKtas = a.climb.kias / Math.sqrt(isaDensityRatio(a.climb.altFt));
  const up = equation(climbKtas, a.climb.altFt, a.climb.fpm / 60 / (climbKtas * KT_TO_FTPS));
  const recovery = (up.needed * top.zeroLift - top.needed * up.zeroLift) / (up.ideal * top.zeroLift - top.ideal * up.zeroLift);
  const cd0 = (recovery * top.ideal - top.needed) / top.zeroLift;
  return Object.freeze({
    cd0,
    dragA: Q_PER_KT2 * a.wingAreaSqFt * cd0 / weightLb,
    dragB: inducedLb(weightLb) / weightLb,
    weightLb,
    prop: Object.freeze({ ...prop, recovery }),
  });
}

/** The T-6A's thrust and drag, at the weight it is flown at. */
export const T6A_FIT = solveAirframe(T6A_AIRFRAME, T6A_AIRFRAME.flownWeightLb);

/**
 * The clean 1 G stall in KIAS at a weight, to the nearest knot: the PC-9M's, 77 KCAS at 5,180 lb (Pilatus PC-9M data sheet),
 * scaled with the square root of weight. It has the same wing area, 175.27 ft² (the T-6A's is 175.3, [TXT]). 86 at 6,500 lb.
 * Check: manoeuvring speed is at most the stall speed times the square root of the limit load factor (CS 23.1507), and
 * [EASA] gives 227 KIAS and 7 G, so the stall is at least 85.8 at maximum weight.
 */
export const stallKiasAtWeight = (weightLb) => Math.round(77 * Math.sqrt(weightLb / 5180));

/**
 * The best power-off glide with extra zero-lift drag: the ratio ½√(π e AR ÷ CD0) and its speed, both standard results.
 * nmPer1000Ft is the still-air distance; kias is to the nearest 5 kt.
 */
export function bestGlide(extraCd, fit = T6A_FIT) {
  const dragA = fit.dragA * (fit.cd0 + extraCd) / fit.cd0;
  return {
    kias: 5 * Math.round((fit.dragB / dragA) ** 0.25 / 5),
    nmPer1000Ft: 1000 / (2 * Math.sqrt(dragA * fit.dragB)) / FT_PER_NM,
  };
}
