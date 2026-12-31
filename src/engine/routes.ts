import { destinationPoint } from './geo';
import type { GeoPoint, LegPlan, RouteTemplate } from './types';

function buildLegWaypoints(startPoint: GeoPoint, plannedTrackDeg: number, distanceNm = 12) {
  return {
    startPoint,
    gsPoint: destinationPoint(startPoint, plannedTrackDeg, distanceNm / 2),
    endPoint: destinationPoint(startPoint, plannedTrackDeg, distanceNm),
  };
}

// ── Route Alpha: Buffalo Pound Corridor (CYMJ North-East) ─────────────────
const alphaL1 = buildLegWaypoints({ lat: 50.435, lng: -105.51 }, 48, 12);
const alphaL2 = buildLegWaypoints(alphaL1.endPoint, 156, 12);

// ── Route Bravo: Caronport — Trans-Canada (CYMJ West) ───────────────────
const bravoL1 = buildLegWaypoints({ lat: 50.4554, lng: -105.8184 }, 98, 12);
const bravoL2 = buildLegWaypoints(bravoL1.endPoint, 162, 12);

// ── Route Charlie: Rouleau Creek South (CYMJ South-East) ──────────────────
const charlieL1 = buildLegWaypoints({ lat: 50.265, lng: -105.475 }, 118, 12);
const charlieL2 = buildLegWaypoints(charlieL1.endPoint, 8, 12);

export const ROUTE_TEMPLATES: RouteTemplate[] = [
  {
    id: 'buffalo-pound',
    name: 'Buffalo Pound Corridor',
    callsign: 'VIPER 21',
    sector: 'CYMJ / 15 Wing Moose Jaw North-East',
    initialFuelLb: 750,
    ipVisualLandmark: 'Hwy 2 Crossroads & Grain Elevator',
    description:
      'Real Saskatchewan prairie corridor northeast of Moose Jaw across Qu’Appelle Valley, Buffalo Pound Lake, and south toward the Trans-Canada Hwy 1.',
    legs: [
      {
        legNumber: 1,
        name: 'IP HWY 2 N → TP1 BUFFALO POUND',
        plannedTrackDeg: 48,
        distanceNm: 12,
        durationSec: 180,
        targetAltFt: 500,
        targetGsKts: 240,
        ...alphaL1,
        terrainElevation: {
          baseFt: 1865,
          minFt: 1680,
          maxFt: 1960,
          amp1Ft: 85,
          amp2Ft: 42,
          phase: 0.4,
        },
        tadFeature: {
          name: 'Hwy 2 North Alignment',
          description: 'Follow section-grid northeast off Hwy 2 toward Qu’Appelle Valley',
        },
        gsCheckpoint: {
          name: 'Qu’Appelle Crossing',
          kind: 'bridge',
          distanceNm: 6.0,
          splitSec: 90,
        },
        turnPoint: {
          name: 'Buffalo Pound Lake Dam',
          big: 'Buffalo Pound Lake Valley',
          medium: 'South Dam & Park Causeway',
          small: 'Water Treatment Intake',
          bigKind: 'lake',
          mediumKind: 'dam',
          smallKind: 'waterTower',
        },
        nextLegThreats: [
          'Steeper valley wall drop/rise along Buffalo Pound shoreline',
          'Powerline & comms masts east of Hwy 301 corridor',
          'Possible unforecast SE headwind turning 156° toward Belle Plaine',
        ],
        terrainFeatures: [
          {
            kind: 'road',
            lateralOffset: 0.02,
            width: 0.04,
            color: '#64748b',
            startNm: 0,
            endNm: 3.4,
            label: 'HWY 2 CORR',
          },
          {
            kind: 'river',
            lateralOffset: -0.25,
            width: 0.14,
            color: '#1d4e68',
            startNm: 4.0,
            endNm: 12.0,
          },
          {
            kind: 'town',
            lateralOffset: 0.55,
            width: 0.22,
            color: '#333b44',
            startNm: 9.8,
            endNm: 12.0,
          },
        ],
      },
      {
        legNumber: 2,
        name: 'TP1 BUFFALO POUND → TP2 BELLE PLAINE',
        plannedTrackDeg: 156,
        distanceNm: 12,
        durationSec: 180,
        targetAltFt: 500,
        targetGsKts: 240,
        ...alphaL2,
        terrainElevation: {
          baseFt: 1910,
          minFt: 1840,
          maxFt: 1985,
          amp1Ft: 48,
          amp2Ft: 25,
          phase: 1.7,
        },
        tadFeature: {
          name: 'Hwy 301 Rail Corridor',
          description: 'Follow section-line road/rail cut southeast 156° from lake ridge',
        },
        gsCheckpoint: {
          name: 'Hwy 301 Rail Crossing',
          kind: 'railyard',
          distanceNm: 6.0,
          splitSec: 90,
        },
        turnPoint: {
          name: 'Belle Plaine Hwy 1',
          big: 'Trans-Canada Hwy 1 Corridor',
          medium: 'Belle Plaine Potash Yard',
          small: 'East Grain Terminal',
          bigKind: 'interchange',
          mediumKind: 'grain',
          smallKind: 'silo',
        },
        nextLegThreats: [
          'Industrial stacks along Belle Plaine potash corridor',
          'Heavy vehicle traffic on Trans-Canada Hwy 1',
          'Transition climb back to CYMJ arrival corridor',
        ],
        terrainFeatures: [
          {
            kind: 'rail',
            lateralOffset: -0.02,
            width: 0.04,
            color: '#71717a',
            startNm: 0,
            endNm: 4.5,
            label: 'HWY 301',
          },
          {
            kind: 'road',
            lateralOffset: 0.45,
            width: 0.06,
            color: '#475569',
            startNm: 6.0,
            endNm: 12.0,
          },
        ],
      },
    ],
    radioPool: [
      {
        callsign: 'Cessna C-GFLX',
        message: '126.7, C-GFLX crossing Buffalo Pound south end westbound at 600 feet AGL.',
        isFactor: true,
        altitudeText: "600' AGL",
        bearingText: '12 o’clock, converging',
      },
      {
        callsign: 'Dash-8 JAZZ-42',
        message: '126.7, Jazz-42 descending through 11,000 feet, 28 miles east inbound Regina.',
        isFactor: false,
        altitudeText: "11,000' MSL",
        bearingText: '28 NM E',
      },
      {
        callsign: 'Bell 407 MED-2',
        message: '126.7, Med-2 northbound along Highway 301 at 500 feet AGL toward the lake.',
        isFactor: true,
        altitudeText: "500' AGL",
        bearingText: '1 o’clock, 4 NM',
      },
      {
        callsign: 'Piper C-FRDN',
        message: '126.7, Piper Arrow 24 miles northwest, 6,500 feet level eastbound.',
        isFactor: false,
        altitudeText: "6,500' AGL",
        bearingText: '24 NM NW',
      },
      {
        callsign: 'Ag-Cat SPRAY-7',
        message: '126.7, Spray-7 working fields 2 miles north of Belle Plaine at 400 feet AGL.',
        isFactor: true,
        altitudeText: "400' AGL",
        bearingText: '11 o’clock, 3 NM',
      },
      {
        callsign: 'Twin Otter KILO-4',
        message: '126.7, Twin Otter clear of corridor, 32 miles south at 4,500 feet.',
        isFactor: false,
        altitudeText: "4,500' AGL",
        bearingText: '32 NM S',
      },
    ],
  },
  {
    id: 'caronport-transcanada',
    name: 'Caronport — Trans-Canada',
    callsign: 'HAWK 14',
    sector: 'CYMJ / 15 Wing Moose Jaw West',
    initialFuelLb: 560,
    ipVisualLandmark: 'Caronport Hwy 1 Overpass & Silos',
    description:
      'High-speed prairie run from Caronport along the Trans-Canada Hwy 1 and CPR rail line past Boharm, turning south along Moose Jaw Creek toward Drinkwater.',
    legs: [
      {
        legNumber: 1,
        name: 'IP CARONPORT → TP1 MOOSE JAW N',
        plannedTrackDeg: 98,
        distanceNm: 12,
        durationSec: 180,
        targetAltFt: 500,
        targetGsKts: 240,
        ...bravoL1,
        terrainElevation: {
          baseFt: 1855,
          minFt: 1790,
          maxFt: 1920,
          amp1Ft: 42,
          amp2Ft: 22,
          phase: 0.9,
        },
        tadFeature: {
          name: 'Trans-Canada Hwy 1 & CPR Rail',
          description: 'Straight divided highway & rail line running eastbound past Boharm',
        },
        gsCheckpoint: {
          name: 'Boharm Rail Siding',
          kind: 'railyard',
          distanceNm: 6.0,
          splitSec: 90,
        },
        turnPoint: {
          name: 'Hwy 1 & Hwy 2 Interchange',
          big: 'Hwy 1 & Hwy 2 Interchange',
          medium: 'North Rail Yard',
          small: 'East Cloverleaf Overpass',
          bigKind: 'interchange',
          mediumKind: 'windmills',
          smallKind: 'barn',
        },
        nextLegThreats: [
          'CYMJ Class D circuit traffic south of Hwy 1 — stay clear of zone',
          'Moose Jaw water towers & north-side industrial masts',
          'Watch crosswind pushing drift toward the city edge',
        ],
        terrainFeatures: [
          {
            kind: 'road',
            lateralOffset: 0.0,
            width: 0.06,
            color: '#6b7280',
            startNm: 0,
            endNm: 12.0,
            label: 'TC HWY 1',
          },
          {
            kind: 'rail',
            lateralOffset: -0.18,
            width: 0.04,
            color: '#52525b',
            startNm: 0,
            endNm: 12.0,
          },
        ],
      },
      {
        legNumber: 2,
        name: 'TP1 MOOSE JAW N → TP2 DRINKWATER',
        plannedTrackDeg: 162,
        distanceNm: 12,
        durationSec: 180,
        targetAltFt: 500,
        targetGsKts: 240,
        ...bravoL2,
        terrainElevation: {
          baseFt: 1895,
          minFt: 1825,
          maxFt: 1965,
          amp1Ft: 48,
          amp2Ft: 24,
          phase: 2.2,
        },
        tadFeature: {
          name: 'Hwy 39 & Creek Corridor',
          description: 'Follow winding creek and straight Hwy 39 rail pair southeast',
        },
        gsCheckpoint: {
          name: 'Moose Jaw Creek Bridge',
          kind: 'bridge',
          distanceNm: 6.0,
          splitSec: 90,
        },
        turnPoint: {
          name: 'Drinkwater Grain Silo',
          big: 'Moose Jaw Creek & Hwy 39',
          medium: 'Drinkwater Town Grid',
          small: 'Concrete Grain Silo',
          bigKind: 'riverBend',
          mediumKind: 'grain',
          smallKind: 'silo',
        },
        nextLegThreats: [
          'Agricultural spray aircraft operating east of Hwy 39',
          'Unlit cellular mast 1.0 NM west of Drinkwater',
          'Complete post-turn fuel and engine check',
        ],
        terrainFeatures: [
          {
            kind: 'river',
            lateralOffset: -0.04,
            width: 0.09,
            color: '#25637d',
            startNm: 0,
            endNm: 12.0,
          },
          {
            kind: 'road',
            lateralOffset: 0.35,
            width: 0.05,
            color: '#52525b',
            startNm: 1.5,
            endNm: 12.0,
          },
        ],
      },
    ],
    radioPool: [
      {
        callsign: 'Harvard VIPER-4',
        message: '126.7, Viper-4 low-level crossing Boharm northbound at 500 feet AGL.',
        isFactor: true,
        altitudeText: "500' AGL",
        bearingText: '2 o’clock, crossing',
      },
      {
        callsign: 'WestJet C-GWJK',
        message: '126.7, flight level descending 14,000 passing 26 miles west.',
        isFactor: false,
        altitudeText: "14,000' MSL",
        bearingText: '26 NM W',
      },
      {
        callsign: 'Citabria C-GPLN',
        message: '126.7, Citabria pipeline patrol along Highway 39 at 550 feet AGL northbound.',
        isFactor: true,
        altitudeText: "550' AGL",
        bearingText: '12 o’clock, opposite',
      },
      {
        callsign: 'Caravan C-FJKL',
        message: '126.7, Caravan 30 miles northeast at 5,500 feet inbound Regina.',
        isFactor: false,
        altitudeText: "5,500' AGL",
        bearingText: '30 NM NE',
      },
      {
        callsign: 'AStar HELO-9',
        message: '126.7, Helo-9 inspecting lines east of Drinkwater at 450 feet AGL.',
        isFactor: true,
        altitudeText: "450' AGL",
        bearingText: '11 o’clock, 2 NM',
      },
      {
        callsign: 'Mooney C-GTRM',
        message: '126.7, Mooney 24 miles south at 7,500 feet westbound.',
        isFactor: false,
        altitudeText: "7,500' AGL",
        bearingText: '24 NM S',
      },
    ],
  },
  {
    id: 'rouleau-creek',
    name: 'Rouleau Creek South',
    callsign: 'NOMAD 07',
    sector: 'CYMJ / 15 Wing Moose Jaw South-East',
    initialFuelLb: 390,
    ipVisualLandmark: 'Hwy 39 Crossroads & Elevator',
    description:
      'Flat section-line run across open Saskatchewan wheatland to Rouleau, followed by a crisp northbound leg to the Trans-Canada Hwy 1.',
    legs: [
      {
        legNumber: 1,
        name: 'IP SOUTH HWY 39 → TP1 ROULEAU',
        plannedTrackDeg: 118,
        distanceNm: 12,
        durationSec: 180,
        targetAltFt: 500,
        targetGsKts: 240,
        ...charlieL1,
        terrainElevation: {
          baseFt: 1885,
          minFt: 1835,
          maxFt: 1945,
          amp1Ft: 38,
          amp2Ft: 19,
          phase: 0.6,
        },
        tadFeature: {
          name: 'Hwy 39 Diagonal Straightaway',
          description: 'Follow highway and parallel rail line 118° into Rouleau',
        },
        gsCheckpoint: {
          name: 'Drinkwater Crossing',
          kind: 'gravel',
          distanceNm: 6.0,
          splitSec: 90,
        },
        turnPoint: {
          name: 'Rouleau Grain Elevators',
          big: 'Hwy 39 & Creek Bend',
          medium: 'Rouleau Town Grid',
          small: 'Grain Elevator Yard',
          bigKind: 'riverBend',
          mediumKind: 'grain',
          smallKind: 'silo',
        },
        nextLegThreats: [
          'Tall concrete elevators on Rouleau west side (avoid overflight)',
          'Possible localized haze over open fallow fields',
          'Check crosswind correction turning sharply north (008°)',
        ],
        terrainFeatures: [
          {
            kind: 'road',
            lateralOffset: 0.04,
            width: 0.055,
            color: '#525b66',
            startNm: 0,
            endNm: 12.0,
            label: 'HWY 39',
          },
          {
            kind: 'river',
            lateralOffset: -0.38,
            width: 0.1,
            color: '#164e63',
            startNm: 2.0,
            endNm: 12.0,
          },
        ],
      },
      {
        legNumber: 2,
        name: 'TP1 ROULEAU → TP2 BELLE PLAINE',
        plannedTrackDeg: 8,
        distanceNm: 12,
        durationSec: 180,
        targetAltFt: 500,
        targetGsKts: 240,
        ...charlieL2,
        terrainElevation: {
          baseFt: 1900,
          minFt: 1845,
          maxFt: 1960,
          amp1Ft: 40,
          amp2Ft: 22,
          phase: 1.9,
        },
        tadFeature: {
          name: 'North Section-Line Grid Road',
          description: 'Straight north-south prairie grid running 008° toward Hwy 1',
        },
        gsCheckpoint: {
          name: 'Stony Beach Grid Road',
          kind: 'solar',
          distanceNm: 6.0,
          splitSec: 90,
        },
        turnPoint: {
          name: 'Belle Plaine Overpass',
          big: 'Trans-Canada Hwy 1',
          medium: 'Belle Plaine Overpass',
          small: 'White Water Tank',
          bigKind: 'interchange',
          mediumKind: 'dam',
          smallKind: 'waterTower',
        },
        nextLegThreats: [
          'Eastbound jet traffic overhead FL180+',
          'Heavy semi-truck traffic approaching Hwy 1 overpass',
          'Prepare climb back to 2,500\' MSL transition',
        ],
        terrainFeatures: [
          {
            kind: 'road',
            lateralOffset: 0.0,
            width: 0.05,
            color: '#525b66',
            startNm: 0,
            endNm: 12.0,
            label: 'GRID RD',
          },
          {
            kind: 'town',
            lateralOffset: 0.3,
            width: 0.25,
            color: '#323a45',
            startNm: 9.0,
            endNm: 12.0,
          },
        ],
      },
    ],
    radioPool: [
      {
        callsign: 'Beaver FLOAT-3',
        message: '126.7, Beaver westbound across Rouleau creek at 500 feet AGL.',
        isFactor: true,
        altitudeText: "500' AGL",
        bearingText: '1 o’clock, converging',
      },
      {
        callsign: 'Dash-8 JAZZ-81',
        message: '126.7, Dash-8 25 miles east, 9,000 feet descending into Regina.',
        isFactor: false,
        altitudeText: "9,000' MSL",
        bearingText: '25 NM E',
      },
      {
        callsign: 'Cessna C-GMNT',
        message: '126.7, Cessna southbound over Stony Beach grid, 600 feet AGL.',
        isFactor: true,
        altitudeText: "600' AGL",
        bearingText: '12 o’clock, head-on',
      },
      {
        callsign: 'Pilatus C-FPCK',
        message: '126.7, Pilatus 32 miles northwest at 11,500 feet northbound.',
        isFactor: false,
        altitudeText: "11,500' MSL",
        bearingText: '32 NM NW',
      },
      {
        callsign: 'Robinson C-GHLO',
        message: '126.7, R44 operating south of Belle Plaine overpass at 450 feet AGL.',
        isFactor: true,
        altitudeText: "450' AGL",
        bearingText: '11 o’clock, 2 NM',
      },
      {
        callsign: 'Bonanza C-FBON',
        message: '126.7, Bonanza 29 miles south at 4,200 feet southbound.',
        isFactor: false,
        altitudeText: "4,200' AGL",
        bearingText: '29 NM S',
      },
    ],
  },
];

export function pickRandomRoute(): RouteTemplate {
  const idx = Math.floor(Math.random() * ROUTE_TEMPLATES.length);
  return ROUTE_TEMPLATES[idx];
}

export function getRouteById(id: string): RouteTemplate {
  return ROUTE_TEMPLATES.find((r) => r.id === id) ?? ROUTE_TEMPLATES[0];
}

/** Deterministic undulating terrain elevation (ft MSL) along a leg at distanceNm. */
export function getTerrainElevationAt(leg: LegPlan, distanceNm: number): number {
  const { baseFt, minFt, maxFt, amp1Ft, amp2Ft, phase } = leg.terrainElevation;
  const raw =
    baseFt +
    Math.sin(distanceNm * 0.62 + phase) * amp1Ft +
    Math.cos(distanceNm * 1.18 + phase * 1.7) * amp2Ft;
  return Math.max(minFt, Math.min(maxFt, raw));
}

export interface SpotHeight {
  id: string;
  point: GeoPoint;
  elevationFt: number;
  isPeak: boolean;
}

/** Generate 6 deterministic VNC-style spot height markers flanking a leg, derived from true terrain elevation. */
export function buildLegSpotHeights(leg: LegPlan): SpotHeight[] {
  const stations = [1.4, 3.6, 5.8, 7.8, 9.8, 11.2];
  const offsets = [-1.4, 1.6, -1.7, 1.4, -1.3, 1.5];

  const items: SpotHeight[] = stations.map((distNm, idx) => {
    const alongPt = destinationPoint(leg.startPoint, leg.plannedTrackDeg, distNm);
    const latOffset = offsets[idx];
    const perpBearing = (leg.plannedTrackDeg + (latOffset >= 0 ? 90 : 270)) % 360;
    const point = destinationPoint(alongPt, perpBearing, Math.abs(latOffset));
    const elevationFt = Math.round(getTerrainElevationAt(leg, distNm) / 5) * 5;
    return {
      id: `sh-l${leg.legNumber}-${idx}`,
      point,
      elevationFt,
      isPeak: false,
    };
  });

  const maxElev = Math.max(...items.map((s) => s.elevationFt));
  return items.map((s) => (s.elevationFt === maxElev ? { ...s, isPeak: true } : s));
}

export interface ChartedTower {
  id: string;
  legNumber: 1 | 2;
  point: GeoPoint;
  distanceNm: number;
  lateralNm: number;
  heightFt: number;
  mslTopFt: number;
  label: string;
  sector: 'primary' | 'secondary' | 'tertiary';
}

/** Generate 3 deterministic charted obstacle towers per leg, clear of IP/GS/TP, spot heights, and dog boxes. */
export function buildLegTowers(leg: LegPlan): ChartedTower[] {
  const specs: Array<{ distanceNm: number; lateralNm: number; heightFt: number }> =
    leg.legNumber === 1
      ? [
          { distanceNm: 2.2, lateralNm: 0.42, heightFt: 320 },
          { distanceNm: 6.6, lateralNm: -0.52, heightFt: 380 },
          { distanceNm: 9.9, lateralNm: 0.62, heightFt: 300 },
        ]
      : [
          { distanceNm: 2.5, lateralNm: -0.45, heightFt: 340 },
          { distanceNm: 6.8, lateralNm: 0.55, heightFt: 410 },
          { distanceNm: 10.2, lateralNm: -0.58, heightFt: 310 },
        ];

  return specs.map((sp, idx) => {
    const alongPt = destinationPoint(leg.startPoint, leg.plannedTrackDeg, sp.distanceNm);
    const perpBearing = (leg.plannedTrackDeg + (sp.lateralNm >= 0 ? 90 : 270)) % 360;
    const point = destinationPoint(alongPt, perpBearing, Math.abs(sp.lateralNm));
    const terrainFt = getTerrainElevationAt(leg, sp.distanceNm);
    const mslTopFt = Math.round((terrainFt + sp.heightFt) / 5) * 5;
    return {
      id: `tw-l${leg.legNumber}-${idx}`,
      legNumber: leg.legNumber,
      point,
      distanceNm: sp.distanceNm,
      lateralNm: sp.lateralNm,
      heightFt: sp.heightFt,
      mslTopFt,
      label: `${sp.heightFt}' CHARTED TOWER`,
      sector: Math.abs(sp.lateralNm) <= 0.48 ? 'primary' : 'secondary',
    };
  });
}

export interface LegDogBox {
  legNumber: 1 | 2;
  anchorPoint: GeoPoint;
  trackDeg: number;
  headingDeg: number;
  speedKts: number;
  fuelRemainingLb: number;
  plannedTpCumSec: number;
  legDurationSec: number;
}

export const HARVARD_BURN_LB_PER_MIN = 10;
export const HARVARD_BURN_LB_PER_SEC = HARVARD_BURN_LB_PER_MIN / 60;

/** Build CT-156 SMM 4-cell dog box positioned in the open left-side pocket of a leg. */
export function buildLegDogBox(
  leg: LegPlan,
  legIndex: 0 | 1,
  prevLegsDurationSec: number,
  initialFuelLb = 750,
): LegDogBox {
  const alongPt = destinationPoint(leg.startPoint, leg.plannedTrackDeg, 3.6);
  const perpLeft = (leg.plannedTrackDeg + 270) % 360;
  const anchorPoint = destinationPoint(alongPt, perpLeft, 2.1);
  const plannedTpCumSec = prevLegsDurationSec + leg.durationSec;
  const rawFuel = initialFuelLb - HARVARD_BURN_LB_PER_SEC * plannedTpCumSec;
  const fuelRemainingLb = Math.round(rawFuel / 5) * 5;

  return {
    legNumber: (legIndex + 1) as 1 | 2,
    anchorPoint,
    trackDeg: leg.plannedTrackDeg,
    headingDeg: leg.plannedTrackDeg,
    speedKts: leg.targetGsKts,
    fuelRemainingLb,
    plannedTpCumSec,
    legDurationSec: leg.durationSec,
  };
}

/** Route Minimum Safe Altitude (ft MSL): max terrain elevation + 1000' rounded up to nearest 100'. */
export function computeRouteMsaFt(route: RouteTemplate): number {
  const maxTerrainFt = Math.max(
    ...route.legs.map((l) => l.terrainElevation.maxFt),
  );
  return Math.ceil((maxTerrainFt + 1000) / 100) * 100;
}
