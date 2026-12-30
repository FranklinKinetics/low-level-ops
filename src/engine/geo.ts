import type { GeoPoint } from './types';

const EARTH_RADIUS_NM = 3440.065;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function destinationPoint(
  start: GeoPoint,
  bearingDeg: number,
  distanceNm: number,
): GeoPoint {
  const lat1 = start.lat * DEG_TO_RAD;
  const lng1 = start.lng * DEG_TO_RAD;
  const brng = bearingDeg * DEG_TO_RAD;
  const dr = distanceNm / EARTH_RADIUS_NM;

  const sinLat2 =
    Math.sin(lat1) * Math.cos(dr) +
    Math.cos(lat1) * Math.sin(dr) * Math.cos(brng);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(dr) * Math.cos(lat1),
      Math.cos(dr) - Math.sin(lat1) * Math.sin(lat2),
    );

  return {
    lat: lat2 * RAD_TO_DEG,
    lng: lng2 * RAD_TO_DEG,
  };
}

export function bearingAndDistanceNm(
  from: GeoPoint,
  to: GeoPoint,
): { bearingDeg: number; distanceNm: number } {
  const lat1 = from.lat * DEG_TO_RAD;
  const lat2 = to.lat * DEG_TO_RAD;
  const dLat = (to.lat - from.lat) * DEG_TO_RAD;
  const dLng = (to.lng - from.lng) * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const a =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  const distanceNm = EARTH_RADIUS_NM * c;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const bearingDeg = ((Math.atan2(y, x) * RAD_TO_DEG) + 360) % 360;

  return { bearingDeg, distanceNm };
}

/**
 * Projects current aircraft lat/lng onto a leg track line.
 * crossTrackNm > 0 means right of planned track, < 0 means left of track.
 */
export function projectOnLeg(
  pos: GeoPoint,
  start: GeoPoint,
  _end: GeoPoint,
  plannedTrackDeg: number,
): { alongTrackNm: number; crossTrackNm: number } {
  const { bearingDeg, distanceNm } = bearingAndDistanceNm(start, pos);
  if (distanceNm < 1e-6) {
    return { alongTrackNm: 0, crossTrackNm: 0 };
  }
  const relRad = (bearingDeg - plannedTrackDeg) * DEG_TO_RAD;
  return {
    alongTrackNm: distanceNm * Math.cos(relRad),
    crossTrackNm: distanceNm * Math.sin(relRad),
  };
}

export interface LegTimingTick {
  label: string;
  sec: number;
  distanceNm: number;
  point: GeoPoint;
  perpStart: GeoPoint;
  perpEnd: GeoPoint;
}

/** Builds 30-second timing tick marks perpendicular to the leg track for the VFR map. */
export function buildLegTickPoints(
  start: GeoPoint,
  plannedTrackDeg: number,
  durationSec: number,
  distanceNm = 12,
): LegTimingTick[] {
  const ticks: LegTimingTick[] = [];
  const stepSec = 30;
  for (let sec = stepSec; sec < durationSec; sec += stepSec) {
    const frac = sec / durationSec;
    const dist = distanceNm * frac;
    const pt = destinationPoint(start, plannedTrackDeg, dist);
    const halfLenNm = sec % 60 === 0 ? 0.45 : 0.28;
    const perpLeft = (plannedTrackDeg + 270) % 360;
    const perpRight = (plannedTrackDeg + 90) % 360;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    ticks.push({
      label: `${m}:${String(s).padStart(2, '0')}`,
      sec,
      distanceNm: dist,
      point: pt,
      perpStart: destinationPoint(pt, perpLeft, halfLenNm),
      perpEnd: destinationPoint(pt, perpRight, halfLenNm),
    });
  }
  return ticks;
}

/** Formats non-negative seconds into CT-156 SMM MM+SS notation (e.g. 180 -> "03+00"). */
export function formatSmmTime(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}+${String(s).padStart(2, '0')}`;
}
