import type { SimSnapshot } from '../engine/types';

export type CockpitDetail = 'lite' | 'detailed';

export interface SharedCameraFrame {
  headingDeg: number;
  pitchDeg: number;
  bankDeg: number;
  altitudeFt: number;
  lookYawDeg: number;
  lookPitchDeg: number;
  fovYDeg: number;
  zoomed: boolean;
  width: number;
  height: number;
  nowMs: number;
  snapshot: SimSnapshot;
}

export interface Ct156PickResult {
  hitPanel: boolean;
  screenKey: string | null;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const BASE_FOV_DEG = 55; // Matches COCKPIT_VIEW.fovTallDeg in ct156-cockpit.js
const COCKPIT_ZOOM_TIMES = 2.5; // Matches COCKPIT_ZOOM.times in ct156-cockpit.js

/** Detects coarse-pointer or compact mobile viewports so we default to Lite 3D and lean tile/DPR budgets. */
export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  return Math.min(window.innerWidth, window.innerHeight) < 768;
}

export function getDefaultCockpitDetail(): CockpitDetail {
  return isMobileDevice() ? 'lite' : 'detailed';
}

export function getEffectiveDpr(): number {
  if (typeof window === 'undefined') return 1;
  if (isMobileDevice()) return 1;
  return Math.min(window.devicePixelRatio || 1, 1.5);
}

/** Exact vertical FOV calculation matching ct156-cockpit.js without importing Three.js into the main bundle. */
export function getCockpitFovDeg(width: number, height: number, zoomed = false): number {
  const aspect = Math.max(width, 1) / Math.max(height, 1);
  const fov =
    aspect >= 1
      ? BASE_FOV_DEG
      : 2 * Math.atan(Math.tan((BASE_FOV_DEG / 2) * DEG2RAD) / aspect) * RAD2DEG;
  return zoomed
    ? 2 * Math.atan(Math.tan((fov / 2) * DEG2RAD) / COCKPIT_ZOOM_TIMES) * RAD2DEG
    : fov;
}
