import { destinationPoint } from './geo';
import type { GeoPoint, LegPlan, RouteTemplate } from './types';

export interface VncRoad {
  id: string;
  kind: 'highway' | 'divided' | 'secondary';
  points: GeoPoint[];
  widthM: number;
  label?: string;
}

export interface VncRailroad {
  id: string;
  points: GeoPoint[];
  label?: string;
}

export interface VncRiver {
  id: string;
  points: GeoPoint[];
  widthM: number;
  label?: string;
}

export interface VncLake {
  id: string;
  polygon: GeoPoint[];
  center: GeoPoint;
  label: string;
}

export interface VncTown {
  id: string;
  polygon: GeoPoint[];
  center: GeoPoint;
  name: string;
  size: 'town' | 'village';
}

export type VncLandmarkKind =
  | 'elevator'
  | 'waterTower'
  | 'bridge'
  | 'dam'
  | 'siloCluster'
  | 'farmstead'
  | 'potash'
  | 'solarArray';

export interface VncLandmark {
  id: string;
  point: GeoPoint;
  kind: VncLandmarkKind;
  label: string;
  heightM: number;
  bearingDeg: number;
}

export interface RouteMapFeatures {
  roads: VncRoad[];
  railroads: VncRailroad[];
  rivers: VncRiver[];
  lakes: VncLake[];
  towns: VncTown[];
  landmarks: VncLandmark[];
}

export const CYMJ_AIRSPACE = {
  center: { lat: 50.3303, lng: -105.5592 } as GeoPoint,
  radiusNm: 5.0,
  label: "CYMJ CZ · D 4500' · 126.2",
};

export const MAG_VAR_LABEL = '11°E VAR';

const NM_PER_220M = 220 / 1852;

function normDeg(deg: number): number {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

/** Point offset along leg (alongNm) and perpendicular (crossNm, +right / -left). */
function legPoint(leg: LegPlan, alongNm: number, crossNm: number): GeoPoint {
  const fwd =
    alongNm >= 0
      ? destinationPoint(leg.startPoint, leg.plannedTrackDeg, alongNm)
      : destinationPoint(leg.startPoint, normDeg(leg.plannedTrackDeg + 180), -alongNm);
  if (Math.abs(crossNm) < 1e-6) return fwd;
  const perp = normDeg(leg.plannedTrackDeg + (crossNm >= 0 ? 90 : 270));
  return destinationPoint(fwd, perp, Math.abs(crossNm));
}

/** Densified line along a leg from startNm to endNm with optional gentle sinusoidal meander. */
function buildCorridorLine(
  leg: LegPlan,
  startNm: number,
  endNm: number,
  lateralNm: number,
  meanderAmpNm = 0,
  meanderFreq = 0.85,
  phase = 0,
  stepNm = NM_PER_220M,
): GeoPoint[] {
  const pts: GeoPoint[] = [];
  const total = Math.max(0.01, endNm - startNm);
  const steps = Math.max(2, Math.ceil(total / stepNm));
  for (let i = 0; i <= steps; i++) {
    const along = startNm + (total * i) / steps;
    const wave = meanderAmpNm ? Math.sin(along * meanderFreq + phase) * meanderAmpNm : 0;
    pts.push(legPoint(leg, along, lateralNm + wave));
  }
  return pts;
}

/** Densified perpendicular crossing line centered at alongNm spanning [-halfSpanNm, +halfSpanNm]. */
function buildCrossingLine(
  leg: LegPlan,
  alongNm: number,
  halfSpanNm: number,
  skewDeg = 0,
  meanderAmpNm = 0,
  phase = 0,
  stepNm = NM_PER_220M,
): GeoPoint[] {
  const center = legPoint(leg, alongNm, 0);
  const axisDeg = normDeg(leg.plannedTrackDeg + 90 + skewDeg);
  const revDeg = normDeg(axisDeg + 180);
  const perpDeg = normDeg(axisDeg + 90);
  const steps = Math.max(4, Math.ceil((halfSpanNm * 2) / stepNm));
  const pts: GeoPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = -halfSpanNm + (halfSpanNm * 2 * i) / steps;
    const base = s >= 0 ? destinationPoint(center, axisDeg, s) : destinationPoint(center, revDeg, -s);
    const wave = meanderAmpNm ? Math.sin(s * 1.45 + phase) * meanderAmpNm : 0;
    if (Math.abs(wave) > 1e-6) {
      pts.push(destinationPoint(base, wave >= 0 ? perpDeg : normDeg(perpDeg + 180), Math.abs(wave)));
    } else {
      pts.push(base);
    }
  }
  return pts;
}

/** Organic polygon around a center point for lakes/sloughs. */
function buildLakePolygon(
  center: GeoPoint,
  bearingDeg: number,
  lengthNm: number,
  widthNm: number,
  seed: number,
  vertices = 20,
): GeoPoint[] {
  const pts: GeoPoint[] = [];
  const fwdRad = (bearingDeg * Math.PI) / 180;
  const rxRad = ((bearingDeg + 90) * Math.PI) / 180;
  const a = lengthNm / 2;
  const b = widthNm / 2;
  for (let i = 0; i < vertices; i++) {
    const ang = (i / vertices) * Math.PI * 2;
    const wobble =
      1 +
      0.16 * Math.sin(ang * 3 + seed) +
      0.09 * Math.cos(ang * 5 - seed * 1.4);
    const dx = Math.cos(ang) * a * wobble;
    const dy = Math.sin(ang) * b * wobble;
    const eastNm = dx * Math.sin(fwdRad) + dy * Math.sin(rxRad);
    const northNm = dx * Math.cos(fwdRad) + dy * Math.cos(rxRad);
    const distNm = Math.hypot(eastNm, northNm);
    const brg = normDeg((Math.atan2(eastNm, northNm) * 180) / Math.PI);
    pts.push(destinationPoint(center, brg, distNm));
  }
  return pts;
}

/** Angled rectangular/slightly notched town footprint polygon. */
function buildTownPolygon(
  center: GeoPoint,
  bearingDeg: number,
  lengthNm: number,
  widthNm: number,
): GeoPoint[] {
  const halfL = lengthNm / 2;
  const halfW = widthNm / 2;
  const corners: Array<[number, number]> = [
    [-halfL, -halfW],
    [halfL * 0.72, -halfW],
    [halfL, -halfW * 0.45],
    [halfL, halfW],
    [-halfL * 0.85, halfW],
    [-halfL, halfW * 0.55],
  ];
  const fwdRad = (bearingDeg * Math.PI) / 180;
  const rxRad = ((bearingDeg + 90) * Math.PI) / 180;
  return corners.map(([dx, dy]) => {
    const eastNm = dx * Math.sin(fwdRad) + dy * Math.sin(rxRad);
    const northNm = dx * Math.cos(fwdRad) + dy * Math.cos(rxRad);
    const distNm = Math.hypot(eastNm, northNm);
    const brg = normDeg((Math.atan2(eastNm, northNm) * 180) / Math.PI);
    return destinationPoint(center, brg, distNm);
  });
}

const NON_TOWN_WORDS = new Set(['HWY', 'HIGHWAY', 'TC', 'TRANS', 'NORTH', 'SOUTH', 'EAST', 'WEST', 'GRID', 'RAIL', 'SECTION', 'CPR', 'CN']);

function cleanShortLabel(raw: string, fallback: string): string {
  const words = raw.trim().split(/\s+/);
  const first = (words[0] ?? '').toUpperCase().replace(/[^A-Z0-9’'-]/g, '');
  if (first === 'BELLE' && (words[1] ?? '').toUpperCase().startsWith('PLAIN')) {
    return 'BELLE PLAINE';
  }
  if (first === 'BUFFALO' && (words[1] ?? '').toUpperCase().startsWith('POUND')) {
    return 'MARQUIS';
  }
  if (!first || first.length < 2 || NON_TOWN_WORDS.has(first)) {
    return fallback;
  }
  return first;
}

/**
 * Generates deterministic, realistic geodetic map-reading features shared 1:1
 * between the Canadian VNC chart, the Debrief Track Comparison Map, and the 3D windscreen.
 */
export function buildRouteMapFeatures(route: RouteTemplate): RouteMapFeatures {
  const roads: VncRoad[] = [];
  const railroads: VncRailroad[] = [];
  const rivers: VncRiver[] = [];
  const lakes: VncLake[] = [];
  const towns: VncTown[] = [];
  const landmarks: VncLandmark[] = [];

  const leg1 = route.legs[0];
  const leg2 = route.legs[1];

  // ── 1. IP (Hack Point) — Unmistakable Crossing Highway + Bridge + Elevator + Farmstead ──
  const ipHwyLabel =
    route.id === 'buffalo-pound'
      ? 'HWY 2'
      : route.id === 'caronport-transcanada'
        ? 'TC HWY 1'
        : 'HWY 39';
  roads.push({
    id: 'ip-cross-hwy',
    kind: route.id === 'caronport-transcanada' ? 'divided' : 'highway',
    points: buildCrossingLine(leg1, 0, 2.8, 0),
    widthM: route.id === 'caronport-transcanada' ? 38 : 26,
    label: ipHwyLabel,
  });
  landmarks.push(
    {
      id: 'ip-bridge',
      point: leg1.startPoint,
      kind: 'bridge',
      label: 'IP OVERPASS',
      heightM: 4,
      bearingDeg: leg1.plannedTrackDeg,
    },
    {
      id: 'ip-elevator',
      point: legPoint(leg1, 0.04, 0.34),
      kind: 'elevator',
      label: 'IP ELEVATOR',
      heightM: 46,
      bearingDeg: leg1.plannedTrackDeg,
    },
    {
      id: 'ip-farmstead',
      point: legPoint(leg1, -0.02, -0.34),
      kind: 'farmstead',
      label: 'IP FARMSTEAD',
      heightM: 22,
      bearingDeg: leg1.plannedTrackDeg,
    },
  );

  // Subtle flanking prairie town near IP so start area feels anchored on the VNC
  const ipVillageCenter = legPoint(leg1, -0.45, route.id === 'caronport-transcanada' ? -1.1 : 1.35);
  towns.push({
    id: 'ip-village',
    center: ipVillageCenter,
    polygon: buildTownPolygon(ipVillageCenter, leg1.plannedTrackDeg, 0.58, 0.42),
    name:
      route.id === 'buffalo-pound'
        ? 'TUXFORD'
        : route.id === 'caronport-transcanada'
          ? 'CARONPORT'
          : 'TILNEY',
    size: 'village',
  });

  // ── 2. Per-Leg Corridors, GS Checkpoints & Turn Points ──
  for (const leg of [leg1, leg2]) {
    const tag = `l${leg.legNumber}`;

    // Convert leg terrainFeatures into densified geodetic corridors
    leg.terrainFeatures.forEach((tf, idx) => {
      const latNm = tf.lateralOffset * 1.45;
      if (tf.kind === 'road') {
        const isDivided = (tf.label ?? '').includes('TC HWY 1');
        roads.push({
          id: `${tag}-road-${idx}`,
          kind: tf.label ? (isDivided ? 'divided' : 'highway') : 'secondary',
          points: buildCorridorLine(leg, tf.startNm - 0.3, tf.endNm + 0.3, latNm),
          widthM: isDivided ? 34 : tf.label ? 22 : 13,
          label: tf.label,
        });
      } else if (tf.kind === 'rail') {
        railroads.push({
          id: `${tag}-rail-${idx}`,
          points: buildCorridorLine(leg, tf.startNm - 0.4, tf.endNm + 0.4, latNm),
          label: tf.label ? `${tf.label} RAIL` : 'CPR',
        });
      } else if (tf.kind === 'river') {
        rivers.push({
          id: `${tag}-river-${idx}`,
          points: buildCorridorLine(
            leg,
            tf.startNm - 0.4,
            tf.endNm + 0.5,
            latNm,
            0.22,
            0.78,
            leg.legNumber * 1.3 + idx,
          ),
          widthM: Math.max(46, Math.round(tf.width * 520)),
          label:
            route.id === 'buffalo-pound' && leg.legNumber === 1
              ? 'QU’APPELLE R.'
              : 'MOOSE JAW CR.',
        });
      } else if (tf.kind === 'town') {
        const mid = (tf.startNm + tf.endNm) / 2;
        const c = legPoint(leg, mid, latNm * 1.05);
        towns.push({
          id: `${tag}-tf-town-${idx}`,
          center: c,
          polygon: buildTownPolygon(c, leg.plannedTrackDeg, 0.78, 0.5),
          name: cleanShortLabel(leg.turnPoint.name, 'SETTLEMENT'),
          size: 'village',
        });
      }
    });

    // Add one clean secondary section-grid road crossing at 3.0 NM & 9.0 NM for prairie map reading
    roads.push({
      id: `${tag}-sec-3nm`,
      kind: 'secondary',
      points: buildCrossingLine(leg, 3.0, 2.2, 0),
      widthM: 12,
    });
    roads.push({
      id: `${tag}-sec-9nm`,
      kind: 'secondary',
      points: buildCrossingLine(leg, 9.0, 2.3, 0),
      widthM: 12,
    });

    // Ensure every leg has at least one obvious railroad for map reading (CPR / CN prairie lines)
    const hasRail = leg.terrainFeatures.some((tf) => tf.kind === 'rail');
    if (!hasRail) {
      railroads.push({
        id: `${tag}-rail-auto`,
        points: buildCorridorLine(
          leg,
          -0.3,
          12.3,
          leg.legNumber === 1 ? -0.95 : 0.88,
        ),
        label: leg.legNumber === 1 ? 'CN RAIL' : 'CPR RAIL',
      });
    }

    // Small prairie slough / dugout lake for extra visual triangulation
    const sloughCenter = legPoint(leg, leg.legNumber === 1 ? 4.4 : 8.1, leg.legNumber === 1 ? 1.55 : -1.52);
    lakes.push({
      id: `${tag}-slough`,
      center: sloughCenter,
      polygon: buildLakePolygon(sloughCenter, leg.plannedTrackDeg + 32, 0.95, 0.42, leg.legNumber * 2.1),
      label: leg.legNumber === 1 ? 'ALKALI SLOUGH' : 'PRAIRIE LAKE',
    });

    // ── GS Checkpoint (6.0 NM) — Strong Perpendicular Crossing Matching gsCheckpoint.kind ──
    const gsKind = leg.gsCheckpoint.kind;
    if (gsKind === 'bridge') {
      rivers.push({
        id: `${tag}-gs-river`,
        points: buildCrossingLine(leg, 6.0, 3.4, 8, 0.16, leg.legNumber * 0.9),
        widthM: 76,
        label: leg.legNumber === 1 ? 'QU’APPELLE R.' : 'CREEK',
      });
      roads.push({
        id: `${tag}-gs-road`,
        kind: 'highway',
        points: buildCrossingLine(leg, 6.0, 2.8, 0),
        widthM: 20,
      });
      landmarks.push(
        {
          id: `${tag}-gs-bridge`,
          point: leg.gsPoint,
          kind: 'bridge',
          label: leg.gsCheckpoint.name,
          heightM: 5,
          bearingDeg: leg.plannedTrackDeg,
        },
        {
          id: `${tag}-gs-elev`,
          point: legPoint(leg, 6.05, -0.28),
          kind: 'elevator',
          label: 'GS ELEVATOR',
          heightM: 34,
          bearingDeg: leg.plannedTrackDeg,
        },
      );
    } else if (gsKind === 'railyard') {
      railroads.push({
        id: `${tag}-gs-rail-cross`,
        points: buildCrossingLine(leg, 6.0, 3.2, -5),
        label: 'CPR SIDING',
      });
      railroads.push({
        id: `${tag}-gs-rail-siding`,
        points: buildCrossingLine(leg, 5.93, 1.0, -5),
      });
      roads.push({
        id: `${tag}-gs-road-cross`,
        kind: 'secondary',
        points: buildCrossingLine(leg, 6.08, 2.4, 0),
        widthM: 14,
      });
      landmarks.push({
        id: `${tag}-gs-silo`,
        point: legPoint(leg, 5.94, 0.24),
        kind: 'siloCluster',
        label: leg.gsCheckpoint.name,
        heightM: 32,
        bearingDeg: leg.plannedTrackDeg,
      });
      const yardVillage = legPoint(leg, 6.0, -0.95);
      towns.push({
        id: `${tag}-gs-hamlet`,
        center: yardVillage,
        polygon: buildTownPolygon(yardVillage, leg.plannedTrackDeg, 0.45, 0.34),
        name: cleanShortLabel(leg.gsCheckpoint.name, 'SIDING'),
        size: 'village',
      });
    } else {
      roads.push({
        id: `${tag}-gs-grid`,
        kind: 'highway',
        points: buildCrossingLine(leg, 6.0, 2.6, 0),
        widthM: 20,
      });
      landmarks.push(
        {
          id: `${tag}-gs-feature`,
          point: legPoint(leg, 6.0, 0.28),
          kind: gsKind === 'solar' ? 'solarArray' : 'farmstead',
          label: leg.gsCheckpoint.name,
          heightM: gsKind === 'solar' ? 8 : 22,
          bearingDeg: leg.plannedTrackDeg,
        },
        {
          id: `${tag}-gs-farm`,
          point: legPoint(leg, 5.95, -0.34),
          kind: 'elevator',
          label: 'GS MARK',
          heightM: 28,
          bearingDeg: leg.plannedTrackDeg,
        },
      );
    }

    // ── Turn Point (12.0 NM) — Big → Medium → Small Real-World Landmarks ──
    const tp = leg.turnPoint;
    if (tp.bigKind === 'lake') {
      const lakeCenter = legPoint(leg, 12.45, 0.25);
      lakes.push({
        id: `${tag}-tp-lake`,
        center: lakeCenter,
        polygon: buildLakePolygon(lakeCenter, leg.plannedTrackDeg + 68, 3.3, 0.92, leg.legNumber * 0.7, 26),
        label: 'BUFFALO POUND LAKE',
      });
      roads.push({
        id: `${tag}-tp-causeway`,
        kind: 'highway',
        points: buildCrossingLine(leg, 12.0, 2.4, 2),
        widthM: 22,
        label: 'HWY 301',
      });
      landmarks.push(
        {
          id: `${tag}-tp-dam`,
          point: leg.endPoint,
          kind: 'dam',
          label: tp.medium,
          heightM: 16,
          bearingDeg: leg.plannedTrackDeg,
        },
        {
          id: `${tag}-tp-wt`,
          point: legPoint(leg, 11.96, 0.26),
          kind: 'waterTower',
          label: tp.small,
          heightM: 38,
          bearingDeg: leg.plannedTrackDeg,
        },
      );
    } else if (tp.bigKind === 'interchange') {
      roads.push({
        id: `${tag}-tp-hwy1`,
        kind: 'divided',
        points: buildCrossingLine(leg, 12.0, 3.6, 0),
        widthM: 40,
        label: 'TC HWY 1',
      });
      roads.push({
        id: `${tag}-tp-hwy-stem`,
        kind: 'highway',
        points: buildCorridorLine(leg, 10.6, 13.4, 0),
        widthM: 24,
      });
      const tpTownCenter = legPoint(leg, 12.35, -0.82);
      towns.push({
        id: `${tag}-tp-town`,
        center: tpTownCenter,
        polygon: buildTownPolygon(tpTownCenter, leg.plannedTrackDeg, 1.05, 0.68),
        name: cleanShortLabel(tp.name, 'JUNCTION'),
        size: 'town',
      });
      landmarks.push(
        {
          id: `${tag}-tp-ind`,
          point: legPoint(leg, 12.05, 0.42),
          kind: tp.mediumKind === 'grain' ? 'potash' : 'siloCluster',
          label: tp.medium,
          heightM: 42,
          bearingDeg: leg.plannedTrackDeg,
        },
        {
          id: `${tag}-tp-small`,
          point: legPoint(leg, 11.92, -0.22),
          kind: tp.smallKind === 'waterTower' ? 'waterTower' : 'elevator',
          label: tp.small,
          heightM: 38,
          bearingDeg: leg.plannedTrackDeg,
        },
      );
    } else {
      // riverBend
      rivers.push({
        id: `${tag}-tp-river`,
        points: buildCrossingLine(leg, 12.15, 3.5, -18, 0.28, leg.legNumber * 1.8),
        widthM: 84,
        label: 'MOOSE JAW CR.',
      });
      const tpTownCenter = legPoint(leg, 12.1, 0.58);
      towns.push({
        id: `${tag}-tp-town`,
        center: tpTownCenter,
        polygon: buildTownPolygon(tpTownCenter, leg.plannedTrackDeg, 0.92, 0.62),
        name: cleanShortLabel(tp.name, 'TOWN'),
        size: 'town',
      });
      landmarks.push(
        {
          id: `${tag}-tp-silos`,
          point: legPoint(leg, 11.95, 0.18),
          kind: 'elevator',
          label: tp.small,
          heightM: 44,
          bearingDeg: leg.plannedTrackDeg,
        },
        {
          id: `${tag}-tp-wt`,
          point: legPoint(leg, 12.08, -0.24),
          kind: 'waterTower',
          label: tp.medium,
          heightM: 36,
          bearingDeg: leg.plannedTrackDeg,
        },
      );
    }
  }

  return { roads, railroads, rivers, lakes, towns, landmarks };
}
