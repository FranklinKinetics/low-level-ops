import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Compass, EyeOff, LayoutDashboard, Mic, Radio, ZoomIn } from 'lucide-react';
import {
  getCockpitFovDeg,
  getEffectiveDpr,
  type SharedCameraFrame,
} from '../cockpit3d/cockpitFov';
import {
  buildCameraBasis,
  PrairieRenderer3D,
  projectWorldPoint,
  type CameraBasis,
} from '../engine/PrairieRenderer3D';
import { buildRouteMapFeatures, type RouteMapFeatures } from '../engine/mapFeatures';
import { angleDiffDeg } from '../engine/ScoringEngine';
import type { SimEngine } from '../engine/SimEngine';
import type { GeoPoint, SimSnapshot, WindscreenHazard } from '../engine/types';

interface Windscreen3DProps {
  engine: SimEngine;
  snapshot: SimSnapshot;
  lookYawDeg: number;
  lookPitchDeg: number;
  zoomed?: boolean;
  onToggleZoom?: () => void;
  onFreeLookDelta: (dYaw: number, dPitch: number) => void;
  onRecenterLook: () => void;
  onLookDownPanel?: () => void;
  onCameraFrame?: (frame: SharedCameraFrame) => void;
  onSceneClick?: (clientX: number, clientY: number) => boolean;
  onAcknowledgeHazard: (hazardId: string) => void;
  onReturnOutside: () => void;
}

interface HazardHitbox {
  id: string;
  x: number;
  y: number;
  r: number;
}

const DEG2RAD = Math.PI / 180;
const METERS_PER_DEG_LAT = 111320;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Directional sun glare intensity [0..1] anchored to one fixed world compass heading. */
export function computeSunGlareIntensity(viewHeadingDeg: number, sunHeadingDeg: number): number {
  const diff = Math.abs(angleDiffDeg(viewHeadingDeg, sunHeadingDeg));
  if (diff >= 62) return 0;
  return Math.pow(1 - diff / 62, 1.35);
}

function ndcToScreen(ndcX: number, ndcY: number, w: number, h: number): { x: number; y: number } {
  return {
    x: (ndcX * 0.5 + 0.5) * w,
    y: (0.5 - ndcY * 0.5) * h,
  };
}

/** Convert horizontal bearing/distance from aircraft into local world meters (+X=East, -Z=North). */
function bearingDistToLocalXZ(bearingDeg: number, distM: number): { x: number; z: number } {
  const rad = bearingDeg * DEG2RAD;
  return {
    x: Math.sin(rad) * distM,
    z: -Math.cos(rad) * distM,
  };
}

/** Convert a geodetic point into local world meters (+X=East, -Z=North) relative to aircraft lat/lng. */
function geoToLocalXZ(
  pt: GeoPoint,
  refLat: number,
  refLng: number,
): { x: number; z: number } {
  const cosLat = Math.cos(refLat * DEG2RAD);
  return {
    x: (pt.lng - refLng) * METERS_PER_DEG_LAT * cosLat,
    z: -(pt.lat - refLat) * METERS_PER_DEG_LAT,
  };
}

function getScanSectorLabel(yawDeg: number, pitchDeg: number): string {
  if (pitchDeg <= -14 && Math.abs(yawDeg) < 42) return 'COCKPIT';
  const a = Math.abs(yawDeg);
  if (a < 22) return 'PRIMARY';
  if (a < 58) return yawDeg < 0 ? 'SEC L' : 'SEC R';
  return yawDeg < 0 ? 'TER L' : 'TER R';
}

export function Windscreen3D({
  engine,
  snapshot,
  lookYawDeg,
  lookPitchDeg,
  zoomed = false,
  onToggleZoom,
  onFreeLookDelta,
  onRecenterLook,
  onLookDownPanel,
  onCameraFrame,
  onSceneClick,
  onAcknowledgeHazard,
  onReturnOutside,
}: Windscreen3DProps) {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PrairieRenderer3D | null>(null);
  const hitboxesRef = useRef<HazardHitbox[]>([]);
  const smoothPitchRef = useRef(0);
  const smoothBankRef = useRef(0);
  const smoothAltRef = useRef(500);
  const smoothLatRef = useRef(0);
  const smoothLngRef = useRef(0);
  const smoothHdgRef = useRef(0);
  const targetLookYawRef = useRef(lookYawDeg);
  const targetLookPitchRef = useRef(lookPitchDeg);
  const smoothLookYawRef = useRef(lookYawDeg);
  const smoothLookPitchRef = useRef(lookPitchDeg);
  const smoothZoomRef = useRef(1);
  const zoomedRef = useRef(zoomed);
  const onCameraFrameRef = useRef(onCameraFrame);
  const cameraInitRef = useRef(false);
  const lastRafMsRef = useRef(0);
  const tilesLiveRef = useRef(false);
  const [tilesLive, setTilesLive] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [draggingLook, setDraggingLook] = useState(false);
  const [inFovHazard, setInFovHazard] = useState<WindscreenHazard | null>(null);
  const inFovIdRef = useRef<string | null>(null);
  const mapFeaturesRef = useRef<{ routeId: string; features: RouteMapFeatures } | null>(null);

  // Drag-to-free-look pointer state
  const pointerStateRef = useRef<{
    active: boolean;
    id: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({ active: false, id: -1, startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false });

  useEffect(() => {
    targetLookYawRef.current = lookYawDeg;
    targetLookPitchRef.current = lookPitchDeg;
  }, [lookYawDeg, lookPitchDeg]);

  useEffect(() => {
    zoomedRef.current = zoomed;
  }, [zoomed]);

  useEffect(() => {
    onCameraFrameRef.current = onCameraFrame;
  }, [onCameraFrame]);

  // Initialize zero-dependency 6-DOF WebGL prairie renderer
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;

    let renderer: PrairieRenderer3D | null = null;
    try {
      renderer = new PrairieRenderer3D(glCanvas);
      rendererRef.current = renderer;
    } catch {
      setWebglFailed(true);
    }

    return () => {
      rendererRef.current = null;
      if (renderer) {
        renderer.dispose();
      }
    };
  }, []);

  // Unified 60fps 6-DOF WebGL render + 3D-projected ground landmarks & P/S/T hazards
  useEffect(() => {
    let rafId = 0;

    const renderFrame = (now: number) => {
      const snap = engine.getSnapshot();
      const dt =
        lastRafMsRef.current > 0
          ? clamp((now - lastRafMsRef.current) / 1000, 0.001, 0.05)
          : 1 / 60;
      lastRafMsRef.current = now;

      // Smooth 60fps interpolation of attitude, altitude, position, heading, and free-look head angles
      if (
        !cameraInitRef.current ||
        Math.abs(snap.lat - smoothLatRef.current) > 0.05 ||
        Math.abs(snap.lng - smoothLngRef.current) > 0.05
      ) {
        cameraInitRef.current = true;
        smoothLatRef.current = snap.lat;
        smoothLngRef.current = snap.lng;
        smoothHdgRef.current = snap.headingDeg;
        smoothAltRef.current = snap.altitudeFt;
        smoothPitchRef.current = snap.pitchDeg;
        smoothBankRef.current = snap.bankDeg;
        smoothLookYawRef.current = targetLookYawRef.current;
        smoothLookPitchRef.current = targetLookPitchRef.current;
      } else {
        const attAlpha = 1 - Math.exp(-14 * dt);
        const altAlpha = 1 - Math.exp(-12 * dt);
        const posAlpha = 1 - Math.exp(-14 * dt);
        const lookAlpha = 1 - Math.exp(-20 * dt);
        smoothPitchRef.current += (snap.pitchDeg - smoothPitchRef.current) * attAlpha;
        smoothBankRef.current += (snap.bankDeg - smoothBankRef.current) * attAlpha;
        smoothAltRef.current += (snap.altitudeFt - smoothAltRef.current) * altAlpha;
        smoothLatRef.current += (snap.lat - smoothLatRef.current) * posAlpha;
        smoothLngRef.current += (snap.lng - smoothLngRef.current) * posAlpha;
        smoothHdgRef.current += angleDiffDeg(snap.headingDeg, smoothHdgRef.current) * posAlpha;
        smoothLookYawRef.current += (targetLookYawRef.current - smoothLookYawRef.current) * lookAlpha;
        smoothLookPitchRef.current += (targetLookPitchRef.current - smoothLookPitchRef.current) * lookAlpha;
      }

      const canvas = fxCanvasRef.current;
      if (canvas) {
        const w = Math.max(300, Math.floor(canvas.clientWidth || 300));
        const h = Math.max(200, Math.floor(canvas.clientHeight || 200));
        const dpr = getEffectiveDpr();

        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }

        // Smooth auto-zoom on look-down so portrait phones see large legible gauges
        const isCockpitLook =
          snap.focusZone === 'flight' ||
          snap.focusZone === 'systems' ||
          snap.focusZone === 'comms';
        const isPortraitOrNarrow = w < h || w < 768;
        const targetZoom = zoomedRef.current
          ? 2.45
          : isCockpitLook
            ? isPortraitOrNarrow
              ? 1.32
              : 1.28
            : 1.0;
        const zoomAlpha = 1 - Math.exp(-12 * dt);
        smoothZoomRef.current += (targetZoom - smoothZoomRef.current) * zoomAlpha;

        // Exact FOV + zero artificial lookDownDeg so outside horizon locks 1:1 with the Three.js CT-156 cockpit
        const fovYDeg = getCockpitFovDeg(w, h, smoothZoomRef.current);
        const basis: CameraBasis = buildCameraBasis({
          headingDeg: smoothHdgRef.current,
          pitchDeg: smoothPitchRef.current,
          bankDeg: smoothBankRef.current,
          altitudeFt: smoothAltRef.current,
          lookDownDeg: 0,
          fovYDeg,
          aspect: w / h,
          lookYawDeg: smoothLookYawRef.current,
          lookPitchDeg: smoothLookPitchRef.current,
        });

        // 0. Synchronously render the 3D CT-156 cockpit overlay on the exact same camera frame
        onCameraFrameRef.current?.({
          headingDeg: smoothHdgRef.current,
          pitchDeg: smoothPitchRef.current,
          bankDeg: smoothBankRef.current,
          altitudeFt: smoothAltRef.current,
          lookYawDeg: smoothLookYawRef.current,
          lookPitchDeg: smoothLookPitchRef.current,
          fovYDeg,
          zoomed: zoomedRef.current,
          width: w,
          height: h,
          nowMs: now,
          snapshot: snap,
        });

        // 1. Render unified WebGL sky + infinite prairie + Esri z=12/z=14 satellite tiles
        const renderer = rendererRef.current;
        if (renderer && !webglFailed) {
          const { loadedTileCount } = renderer.render(
            basis,
            smoothLatRef.current,
            smoothLngRef.current,
            now,
          );
          if (loadedTileCount > 0 && !tilesLiveRef.current) {
            tilesLiveRef.current = true;
            setTilesLive(true);
          }
        }

        // 2. Render 2D FX Overlay locked to the EXACT same 3D CameraBasis (ZERO blue HUD track lines!)
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          // Automatic 2D procedural prairie fallback if WebGL is unavailable
          if (webglFailed || !renderer) {
            const hPt = bearingDistToLocalXZ(smoothHdgRef.current + smoothLookYawRef.current, 100000);
            const projH = projectWorldPoint(basis, hPt.x, 0, hPt.z);
            const horizonY = projH ? ndcToScreen(projH.ndcX, projH.ndcY, w, h).y : h * 0.36;

            const sky = ctx.createLinearGradient(0, 0, 0, Math.max(10, horizonY));
            sky.addColorStop(0, '#2b6cb5');
            sky.addColorStop(0.62, '#6da6d8');
            sky.addColorStop(1, '#cfe0e8');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, w, Math.max(0, horizonY));

            const gGrad = ctx.createLinearGradient(0, Math.max(0, horizonY), 0, h);
            gGrad.addColorStop(0, '#9aa882');
            gGrad.addColorStop(0.35, '#637350');
            gGrad.addColorStop(1, '#3f4d34');
            ctx.fillStyle = gGrad;
            ctx.fillRect(0, Math.max(0, horizonY), w, h - Math.max(0, horizonY));
          }

          const leg = snap.route.legs[snap.legNumber - 1];

          // Helper: project a 3D world polygon on the ground/sky plane
          const drawWorldPoly = (
            pts: Array<[number, number, number]>,
            fill?: string,
            stroke?: string,
            lineWidth = 1.5,
          ) => {
            const screenPts: Array<{ x: number; y: number }> = [];
            for (const [x, y, z] of pts) {
              const p = projectWorldPoint(basis, x, y, z);
              if (!p) return false;
              screenPts.push(ndcToScreen(p.ndcX, p.ndcY, w, h));
            }
            if (screenPts.length < 2) return false;
            ctx.beginPath();
            ctx.moveTo(screenPts[0].x, screenPts[0].y);
            for (let i = 1; i < screenPts.length; i++) {
              ctx.lineTo(screenPts[i].x, screenPts[i].y);
            }
            if (pts.length >= 3) ctx.closePath();
            if (fill) {
              ctx.fillStyle = fill;
              ctx.fill();
            }
            if (stroke) {
              ctx.strokeStyle = stroke;
              ctx.lineWidth = lineWidth;
              ctx.stroke();
            }
            return true;
          };

          // Helper: render a realistic prairie grain elevator + twin silos
          const drawGrainElevator = (cx: number, cz: number, elevH = 28, paintMain = '#b9312a') => {
            const pBase = projectWorldPoint(basis, cx, 0, cz);
            const pTop = projectWorldPoint(basis, cx, elevH, cz);
            if (!pBase || !pTop || pBase.depthM > 6500) return;
            const sb = ndcToScreen(pBase.ndcX, pBase.ndcY, w, h);
            const sTop = ndcToScreen(pTop.ndcX, pTop.ndcY, w, h);
            const pxH = Math.max(4, Math.hypot(sb.x - sTop.x, sb.y - sTop.y));
            const halfW = Math.max(2.5, pxH * 0.28);

            // Tall timber/metal crib tower (red-brown prairie elevator with white fascia cap)
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            ctx.fillRect(sb.x - halfW * 1.1, sb.y - 2, halfW * 2.5, 4);

            ctx.fillStyle = paintMain;
            ctx.strokeStyle = '#331c18';
            ctx.lineWidth = 1;
            ctx.fillRect(sb.x - halfW, sTop.y + pxH * 0.16, halfW * 2, pxH * 0.84);
            ctx.strokeRect(sb.x - halfW, sTop.y + pxH * 0.16, halfW * 2, pxH * 0.84);

            // White headhouse cap + pitched roof
            ctx.fillStyle = '#f1f5f9';
            ctx.fillRect(sb.x - halfW * 0.72, sTop.y, halfW * 1.44, pxH * 0.22);
            ctx.fillStyle = '#475569';
            ctx.beginPath();
            ctx.moveTo(sb.x - halfW * 0.82, sTop.y + 1);
            ctx.lineTo(sb.x, sTop.y - Math.max(2, pxH * 0.1));
            ctx.lineTo(sb.x + halfW * 0.82, sTop.y + 1);
            ctx.closePath();
            ctx.fill();

            // Twin silver cylindrical grain silos beside elevator
            const siloW = Math.max(2, halfW * 0.65);
            const siloH = pxH * 0.62;
            for (const ox of [halfW * 1.45, halfW * 2.25]) {
              ctx.fillStyle = '#cbd5e1';
              ctx.strokeStyle = '#64748b';
              ctx.fillRect(sb.x + ox, sb.y - siloH, siloW, siloH);
              ctx.strokeRect(sb.x + ox, sb.y - siloH, siloW, siloH);
              ctx.fillStyle = '#e2e8f0';
              ctx.beginPath();
              ctx.arc(sb.x + ox + siloW / 2, sb.y - siloH, siloW / 2, Math.PI, 0);
              ctx.fill();
            }
            ctx.restore();
          };

          // ── Shared 1:1 Geodetic Map-Reading Features (Lakes, Rivers, Highways, Railroads, Towns, Landmarks) ──
          if (!mapFeaturesRef.current || mapFeaturesRef.current.routeId !== snap.route.id) {
            mapFeaturesRef.current = {
              routeId: snap.route.id,
              features: buildRouteMapFeatures(snap.route),
            };
          }
          const mapFeatures = mapFeaturesRef.current.features;
          const acLat = smoothLatRef.current;
          const acLng = smoothLngRef.current;
          const MAX_DRAW_M = 9500;

          // Helper: render a segmented 3D corridor ribbon (prevents near-plane polygon drop)
          const drawRibbon = (
            geoPts: GeoPoint[],
            halfW: number,
            y: number,
            fill: string,
            edgeColor?: string,
            centerDash?: { color: string; width: number },
          ) => {
            for (let i = 1; i < geoPts.length; i++) {
              const a = geoToLocalXZ(geoPts[i - 1], acLat, acLng);
              const b = geoToLocalXZ(geoPts[i], acLat, acLng);
              const dA = Math.hypot(a.x, a.z);
              const dB = Math.hypot(b.x, b.z);
              if (dA > MAX_DRAW_M && dB > MAX_DRAW_M) continue;
              const dx = b.x - a.x;
              const dz = b.z - a.z;
              const segLen = Math.hypot(dx, dz);
              if (segLen < 1) continue;
              const nx = (-dz / segLen) * halfW;
              const nz = (dx / segLen) * halfW;
              drawWorldPoly(
                [
                  [a.x - nx, y, a.z - nz],
                  [a.x + nx, y, a.z + nz],
                  [b.x + nx, y, b.z + nz],
                  [b.x - nx, y, b.z - nz],
                ],
                fill,
                edgeColor,
                0.7,
              );
              if (centerDash && i % 2 === 1 && Math.min(dA, dB) < 6200) {
                drawWorldPoly(
                  [
                    [a.x, y + 0.25, a.z],
                    [b.x, y + 0.25, b.z],
                  ],
                  undefined,
                  centerDash.color,
                  centerDash.width,
                );
              }
            }
          };

          // 1. Lakes (broad water body + tan shoreline)
          for (const lk of mapFeatures.lakes) {
            const lc = geoToLocalXZ(lk.center, acLat, acLng);
            if (Math.hypot(lc.x, lc.z) > 10500) continue;
            const poly3d: Array<[number, number, number]> = lk.polygon.map((gp) => {
              const l = geoToLocalXZ(gp, acLat, acLng);
              return [l.x, 0.22, l.z];
            });
            // Draw triangle fan around lake center so partial-edge clipping never deletes whole lake
            const ctr: [number, number, number] = [lc.x, 0.22, lc.z];
            for (let i = 0; i < poly3d.length; i++) {
              const p1 = poly3d[i];
              const p2 = poly3d[(i + 1) % poly3d.length];
              drawWorldPoly([ctr, p1, p2], 'rgba(37, 99, 175, 0.78)');
              drawWorldPoly([p1, p2], undefined, '#d6c7a1', 1.5);
            }
          }

          // 2. Rivers & Creeks (blue water ribbon + shoreline highlight)
          for (const rv of mapFeatures.rivers) {
            drawRibbon(rv.points, rv.widthM * 0.5, 0.26, 'rgba(29, 111, 165, 0.86)', '#7dd3fc');
          }

          // 3. Highways & Secondary Grid Roads (dual lanes for divided TC Hwy 1!)
          for (const rd of mapFeatures.roads) {
            if (rd.kind === 'divided') {
              drawRibbon(rd.points, rd.widthM * 0.55, 0.34, '#374151', '#e2e8f0', {
                color: '#cbd5e1',
                width: 1.8,
              });
              drawRibbon(rd.points, 2.2, 0.55, '#6b7280'); // median strip
            } else if (rd.kind === 'highway') {
              drawRibbon(rd.points, rd.widthM * 0.5, 0.32, '#3b4048', '#e2e8f0', {
                color: 'rgba(248,250,252,0.9)',
                width: 1.3,
              });
            } else {
              drawRibbon(rd.points, rd.widthM * 0.48, 0.28, '#9ca3af', 'rgba(71,85,105,0.45)');
            }
          }

          // 4. Railroads (gravel ballast + twin steel rails + wooden crossties < 2200 m)
          for (const rr of mapFeatures.railroads) {
            drawRibbon(rr.points, 7.5, 0.36, '#57534e', '#292524');
            for (let i = 1; i < rr.points.length; i++) {
              const a = geoToLocalXZ(rr.points[i - 1], acLat, acLng);
              const b = geoToLocalXZ(rr.points[i], acLat, acLng);
              const minD = Math.min(Math.hypot(a.x, a.z), Math.hypot(b.x, b.z));
              if (minD > MAX_DRAW_M) continue;
              const dx = b.x - a.x;
              const dz = b.z - a.z;
              const segLen = Math.hypot(dx, dz);
              if (segLen < 1) continue;
              const nx = -dz / segLen;
              const nz = dx / segLen;
              // Twin steel rails
              drawWorldPoly(
                [
                  [a.x - nx * 2.1, 0.55, a.z - nz * 2.1],
                  [b.x - nx * 2.1, 0.55, b.z - nz * 2.1],
                ],
                undefined,
                '#1e293b',
                1.2,
              );
              drawWorldPoly(
                [
                  [a.x + nx * 2.1, 0.55, a.z + nz * 2.1],
                  [b.x + nx * 2.1, 0.55, b.z + nz * 2.1],
                ],
                undefined,
                '#1e293b',
                1.2,
              );
              // Visible wooden crossties inside 2200m
              if (minD < 2200) {
                for (let f = 0.2; f <= 0.85; f += 0.3) {
                  const tx = a.x + dx * f;
                  const tz = a.z + dz * f;
                  drawWorldPoly(
                    [
                      [tx - nx * 3.6, 0.48, tz - nz * 3.6],
                      [tx + nx * 3.6, 0.48, tz + nz * 3.6],
                    ],
                    undefined,
                    '#44403c',
                    1.0,
                  );
                }
              }
            }
          }

          // 5. Towns & Villages (light town grid pad + deterministic 3D pitched-roof buildings)
          for (const tw of mapFeatures.towns) {
            const tc = geoToLocalXZ(tw.center, acLat, acLng);
            const tDist = Math.hypot(tc.x, tc.z);
            if (tDist > MAX_DRAW_M) continue;
            const poly3d: Array<[number, number, number]> = tw.polygon.map((gp) => {
              const l = geoToLocalXZ(gp, acLat, acLng);
              return [l.x, 0.24, l.z];
            });
            drawWorldPoly(poly3d, 'rgba(148, 140, 126, 0.55)', '#64748b', 0.9);
            const bldgCount = tw.size === 'town' ? 9 : 5;
            const spread = tw.size === 'town' ? 290 : 165;
            for (let b = 0; b < bldgCount; b++) {
              const ang = (b / bldgCount) * Math.PI * 2 + tw.center.lat * 13;
              const rad = spread * (0.28 + ((b * 37) % 10) * 0.068);
              const bx = tc.x + Math.cos(ang) * rad;
              const bz = tc.z + Math.sin(ang) * rad;
              const bh = b % 3 === 0 ? 15 : 10;
              const pBase = projectWorldPoint(basis, bx, 0, bz);
              const pTop = projectWorldPoint(basis, bx, bh, bz);
              if (!pBase || !pTop || pBase.depthM > 8000) continue;
              const sb = ndcToScreen(pBase.ndcX, pBase.ndcY, w, h);
              const st = ndcToScreen(pTop.ndcX, pTop.ndcY, w, h);
              const pxH = Math.max(3, sb.y - st.y);
              const bw = pxH * (b % 2 === 0 ? 1.8 : 1.3);
              ctx.fillStyle = b % 3 === 0 ? '#e2e8f0' : b % 2 === 0 ? '#d6d3d1' : '#cbd5e1';
              ctx.strokeStyle = '#334155';
              ctx.lineWidth = 0.7;
              ctx.fillRect(sb.x - bw / 2, st.y, bw, pxH);
              ctx.strokeRect(sb.x - bw / 2, st.y, bw, pxH);
              // Roof cap
              ctx.fillStyle = b % 4 === 0 ? '#991b1b' : '#475569';
              ctx.fillRect(sb.x - bw / 2 - 1, st.y - 1.5, bw + 2, 2.5);
            }
          }

          // 6. Obvious IP / GS / TP Point Landmarks
          for (const lm of mapFeatures.landmarks) {
            const l = geoToLocalXZ(lm.point, acLat, acLng);
            const dist = Math.hypot(l.x, l.z);
            if (dist > 8500) continue;

            if (lm.kind === 'elevator' || lm.kind === 'siloCluster') {
              drawGrainElevator(l.x, l.z, lm.heightM, lm.kind === 'elevator' ? '#b9312a' : '#64748b');
            } else if (lm.kind === 'waterTower') {
              const pBase = projectWorldPoint(basis, l.x, 0, l.z);
              const pTop = projectWorldPoint(basis, l.x, lm.heightM, l.z);
              if (pBase && pTop && pBase.depthM < 8500) {
                const sb = ndcToScreen(pBase.ndcX, pBase.ndcY, w, h);
                const st = ndcToScreen(pTop.ndcX, pTop.ndcY, w, h);
                const pxH = Math.max(5, sb.y - st.y);
                ctx.save();
                ctx.strokeStyle = '#475569';
                ctx.lineWidth = Math.max(1, pxH * 0.055);
                ctx.beginPath();
                ctx.moveTo(sb.x - pxH * 0.16, sb.y);
                ctx.lineTo(st.x - pxH * 0.08, st.y + pxH * 0.28);
                ctx.moveTo(sb.x + pxH * 0.16, sb.y);
                ctx.lineTo(st.x + pxH * 0.08, st.y + pxH * 0.28);
                ctx.stroke();
                ctx.fillStyle = '#f8fafc';
                ctx.strokeStyle = '#334155';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.ellipse(st.x, st.y + pxH * 0.18, Math.max(3, pxH * 0.24), Math.max(2.5, pxH * 0.18), 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
              }
            } else if (lm.kind === 'bridge' || lm.kind === 'dam') {
              const perpRad = (lm.bearingDeg + 90) * DEG2RAD;
              const fwdRad = lm.bearingDeg * DEG2RAD;
              const pxDir = Math.sin(perpRad);
              const pzDir = -Math.cos(perpRad);
              const fxDir = Math.sin(fwdRad);
              const fzDir = -Math.cos(fwdRad);
              const spanHalf = lm.kind === 'dam' ? 95 : 40;
              const depthHalf = lm.kind === 'dam' ? 30 : 24;
              drawWorldPoly(
                [
                  [l.x - pxDir * spanHalf - fxDir * depthHalf, 1.9, l.z - pzDir * spanHalf - fzDir * depthHalf],
                  [l.x + pxDir * spanHalf - fxDir * depthHalf, 1.9, l.z + pzDir * spanHalf - fzDir * depthHalf],
                  [l.x + pxDir * spanHalf + fxDir * depthHalf, 1.9, l.z + pzDir * spanHalf + fzDir * depthHalf],
                  [l.x - pxDir * spanHalf + fxDir * depthHalf, 1.9, l.z - pzDir * spanHalf + fzDir * depthHalf],
                ],
                lm.kind === 'dam' ? '#cbd5e1' : '#e2ddd2',
                '#475569',
                1.2,
              );
            } else if (lm.kind === 'potash') {
              const pBase = projectWorldPoint(basis, l.x, 0, l.z);
              const pTop = projectWorldPoint(basis, l.x, lm.heightM, l.z);
              if (pBase && pTop && pBase.depthM < 8500) {
                const sb = ndcToScreen(pBase.ndcX, pBase.ndcY, w, h);
                const st = ndcToScreen(pTop.ndcX, pTop.ndcY, w, h);
                const pxH = Math.max(5, sb.y - st.y);
                ctx.fillStyle = '#e5e7eb';
                ctx.strokeStyle = '#475569';
                ctx.lineWidth = 1;
                ctx.fillRect(sb.x - pxH * 0.9, sb.y - pxH * 0.55, pxH * 1.8, pxH * 0.55);
                ctx.strokeRect(sb.x - pxH * 0.9, sb.y - pxH * 0.55, pxH * 1.8, pxH * 0.55);
                // Industrial stack
                ctx.fillStyle = '#9ca3af';
                ctx.fillRect(sb.x + pxH * 0.5, st.y, Math.max(2, pxH * 0.16), pxH);
                ctx.strokeRect(sb.x + pxH * 0.5, st.y, Math.max(2, pxH * 0.16), pxH);
              }
            } else if (lm.kind === 'solarArray') {
              drawWorldPoly(
                [
                  [l.x - 110, 0.5, l.z - 65],
                  [l.x + 110, 0.5, l.z - 65],
                  [l.x + 110, 0.5, l.z + 65],
                  [l.x - 110, 0.5, l.z + 65],
                ],
                'rgba(30, 58, 138, 0.82)',
                '#93c5fd',
                1.0,
              );
            } else if (lm.kind === 'farmstead') {
              const pFarm = projectWorldPoint(basis, l.x, 0, l.z);
              const pFarmTop = projectWorldPoint(basis, l.x, lm.heightM, l.z);
              if (pFarm && pFarmTop && pFarm.depthM < 6500) {
                const sb = ndcToScreen(pFarm.ndcX, pFarm.ndcY, w, h);
                const st = ndcToScreen(pFarmTop.ndcX, pFarmTop.ndcY, w, h);
                const fh = Math.max(5, sb.y - st.y);
                ctx.fillStyle = '#a8322a';
                ctx.strokeStyle = '#331c18';
                ctx.lineWidth = 1;
                ctx.fillRect(sb.x - fh * 1.15, st.y + fh * 0.25, fh * 2.3, fh * 0.75);
                ctx.strokeRect(sb.x - fh * 1.15, st.y + fh * 0.25, fh * 2.3, fh * 0.75);
                ctx.fillStyle = '#f8fafc';
                ctx.beginPath();
                ctx.moveTo(sb.x - fh * 1.25, st.y + fh * 0.28);
                ctx.lineTo(sb.x, st.y);
                ctx.lineTo(sb.x + fh * 1.25, st.y + fh * 0.28);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = '#f1f5f9';
                ctx.fillRect(sb.x - fh * 2.25, sb.y - fh * 0.55, fh * 0.9, fh * 0.55);
                ctx.strokeRect(sb.x - fh * 2.25, sb.y - fh * 0.55, fh * 0.9, fh * 0.55);
              }
            }
          }

          // ── Realistic 3D Hazards across Primary / Secondary / Tertiary Free-Look Zones ──
          const easyTargets = snap.targetAidMode === 'easy';
          const nextHitboxes: HazardHitbox[] = [];
          const nowMs = performance.now();
          const blinkOn = Math.floor(nowMs / 260) % 2 === 0;
          const pulsePhase = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
          let foundInFov: WindscreenHazard | null = null;
          let foundScore = Infinity;

          for (const hz of snap.activeHazards as WindscreenHazard[]) {
            if (hz.missed) continue;
            const totalDur = Math.max(1, hz.passAt - hz.spawnedAt);
            const progress = clamp((snap.legSimTime - hz.spawnedAt) / totalDur, 0, 1);

            let wx: number;
            let wz: number;
            if (hz.geoPoint) {
              const local = geoToLocalXZ(hz.geoPoint, smoothLatRef.current, smoothLngRef.current);
              wx = local.x;
              wz = local.z;
            } else {
              const distFallbackM = (4.2 * (1 - progress) + 0.25) * 1852;
              const hazardBearingDeg = (leg.plannedTrackDeg + hz.bearingOffsetDeg + 360) % 360;
              const local = bearingDistToLocalXZ(hazardBearingDeg, distFallbackM);
              wx = local.x;
              wz = local.z;
            }

            const distM = Math.hypot(wx, wz);
            if (distM > 10500 || distM < 25) continue;
            const topAltM = (hz.altitudeAglFt ?? hz.heightFt) * 0.3048;

            const pBase = projectWorldPoint(basis, wx, 0, wz);
            const pTop = projectWorldPoint(basis, wx, topAltM, wz);
            if (!pBase || !pTop) continue;

            const sBase = ndcToScreen(pBase.ndcX, pBase.ndcY, w, h);
            const sTop = ndcToScreen(pTop.ndcX, pTop.ndcY, w, h);
            const inFov =
              Math.abs(pTop.ndcX) < 0.92 &&
              Math.abs(pTop.ndcY) < 0.92 &&
              pTop.depthM > 40;

            if (hz.kind === 'tower') {
              // True 3-legged triangular tapered 3D lattice truss tower
              const numSegs = 6;
              const baseR = 9.0;
              const topR = 2.2;
              const legAngles = [0, 120, 240].map((a) => (a + hz.bearingOffsetDeg) * DEG2RAD);
              const pxH = Math.max(12, Math.hypot(sBase.x - sTop.x, sBase.y - sTop.y));

              // Subtle ground shadow polygon
              const pShadowTip = projectWorldPoint(basis, wx + topAltM * 0.55, 0.2, wz + topAltM * 0.28);
              if (pShadowTip) {
                const sShTip = ndcToScreen(pShadowTip.ndcX, pShadowTip.ndcY, w, h);
                ctx.save();
                ctx.strokeStyle = 'rgba(15, 23, 42, 0.26)';
                ctx.lineWidth = clamp(pxH * 0.045, 2, 7);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(sBase.x, sBase.y);
                ctx.lineTo(sShTip.x, sShTip.y);
                ctx.stroke();
                ctx.restore();
              }

              // Concrete base equipment shack
              const shackW = clamp(pxH * 0.09, 4, 14);
              ctx.fillStyle = '#d6d3d1';
              ctx.strokeStyle = '#57534e';
              ctx.lineWidth = 0.8;
              ctx.fillRect(sBase.x - shackW * 0.9, sBase.y - shackW * 0.55, shackW * 1.8, shackW * 0.55);
              ctx.strokeRect(sBase.x - shackW * 0.9, sBase.y - shackW * 0.55, shackW * 1.8, shackW * 0.55);

              // Two tiers of 3 ground-anchored diagonal steel guy wires (45% and 80% height -> 135m piers)
              ctx.strokeStyle = 'rgba(51, 65, 85, 0.48)';
              ctx.lineWidth = 0.85;
              for (const attachFrac of [0.45, 0.80]) {
                const pAttach = projectWorldPoint(basis, wx, topAltM * attachFrac, wz);
                if (!pAttach) continue;
                const sAttach = ndcToScreen(pAttach.ndcX, pAttach.ndcY, w, h);
                const pierDist = attachFrac > 0.6 ? 135 : 85;
                for (const ar of legAngles) {
                  const pAnchor = projectWorldPoint(
                    basis,
                    wx + Math.sin(ar) * pierDist,
                    0,
                    wz - Math.cos(ar) * pierDist,
                  );
                  if (pAnchor) {
                    const sAnchor = ndcToScreen(pAnchor.ndcX, pAnchor.ndcY, w, h);
                    ctx.beginPath();
                    ctx.moveTo(sAttach.x, sAttach.y);
                    ctx.lineTo(sAnchor.x, sAnchor.y);
                    ctx.stroke();
                  }
                }
              }

              // Project 3 corner rings at every tier boundary
              const rings: Array<Array<{ x: number; y: number } | null>> = [];
              for (let i = 0; i <= numSegs; i++) {
                const t = i / numSegs;
                const y = topAltM * t;
                const r = baseR + (topR - baseR) * t;
                const ring = legAngles.map((ar) => {
                  const pt = projectWorldPoint(basis, wx + Math.sin(ar) * r, y, wz - Math.cos(ar) * r);
                  return pt ? ndcToScreen(pt.ndcX, pt.ndcY, w, h) : null;
                });
                rings.push(ring);
              }

              // Draw alternating red & white 3D triangular truss tiers (legs + horizontal struts + X-bracing)
              const legStrokeW = clamp(pxH * 0.022, 1.3, 3.0);
              const braceStrokeW = clamp(pxH * 0.012, 0.8, 1.8);
              ctx.save();
              ctx.lineCap = 'round';
              for (let i = 0; i < numSegs; i++) {
                const color = hz.acknowledged
                  ? '#10B981'
                  : i % 2 === 0
                    ? '#dc2626'
                    : '#f8fafc';
                const r0 = rings[i];
                const r1 = rings[i + 1];

                // Diagonal X-bracing & top horizontal tie
                ctx.strokeStyle = color;
                ctx.lineWidth = braceStrokeW;
                for (let c = 0; c < 3; c++) {
                  const cn = (c + 1) % 3;
                  const a0 = r0[c];
                  const b0 = r0[cn];
                  const a1 = r1[c];
                  const b1 = r1[cn];
                  if (a0 && b1) {
                    ctx.beginPath();
                    ctx.moveTo(a0.x, a0.y);
                    ctx.lineTo(b1.x, b1.y);
                    ctx.stroke();
                  }
                  if (b0 && a1) {
                    ctx.beginPath();
                    ctx.moveTo(b0.x, b0.y);
                    ctx.lineTo(a1.x, a1.y);
                    ctx.stroke();
                  }
                  if (a1 && b1) {
                    ctx.beginPath();
                    ctx.moveTo(a1.x, a1.y);
                    ctx.lineTo(b1.x, b1.y);
                    ctx.stroke();
                  }
                }

                // Primary 3 vertical corner legs
                ctx.strokeStyle = color;
                ctx.lineWidth = legStrokeW;
                for (let c = 0; c < 3; c++) {
                  const a0 = r0[c];
                  const a1 = r1[c];
                  if (a0 && a1) {
                    ctx.beginPath();
                    ctx.moveTo(a0.x, a0.y);
                    ctx.lineTo(a1.x, a1.y);
                    ctx.stroke();
                  }
                }
              }
              ctx.restore();

              // Pulsing aviation obstruction strobe with radial glow halo at apex
              if (hz.acknowledged || blinkOn) {
                const strobeR = hz.acknowledged ? 3.5 : clamp(pxH * 0.04, 2.8, 6.0);
                if (!hz.acknowledged) {
                  const halo = ctx.createRadialGradient(sTop.x, sTop.y, 0.5, sTop.x, sTop.y, strobeR * 3.2);
                  halo.addColorStop(0, 'rgba(239, 68, 68, 0.95)');
                  halo.addColorStop(0.4, 'rgba(239, 68, 68, 0.42)');
                  halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
                  ctx.fillStyle = halo;
                  ctx.beginPath();
                  ctx.arc(sTop.x, sTop.y, strobeR * 3.2, 0, Math.PI * 2);
                  ctx.fill();
                }
                ctx.fillStyle = hz.acknowledged ? '#10B981' : '#ff4d4d';
                ctx.beginPath();
                ctx.arc(sTop.x, sTop.y, strobeR, 0, Math.PI * 2);
                ctx.fill();
              }
            } else if (hz.kind === 'traffic') {
              // True 3D-projected moving aircraft oriented along hz.headingDeg
              const acHdgRad = ((hz.headingDeg ?? (leg.plannedTrackDeg + 90)) % 360) * DEG2RAD;
              const fx = Math.sin(acHdgRad);
              const fz = -Math.cos(acHdgRad);
              const rx = Math.cos(acHdgRad);
              const rz = Math.sin(acHdgRad);
              const halfSpan = clamp(Math.max(16, distM * 0.013), 16, 85);
              const fuseFwd = halfSpan * 0.58;
              const fuseAft = halfSpan * 0.72;
              const finH = halfSpan * 0.34;
              const stabSpan = halfSpan * 0.36;

              const pNose = projectWorldPoint(basis, wx + fx * fuseFwd, topAltM, wz + fz * fuseFwd);
              const pTail = projectWorldPoint(basis, wx - fx * fuseAft, topAltM, wz - fz * fuseAft);
              const pWingL = projectWorldPoint(basis, wx - rx * halfSpan, topAltM, wz - rz * halfSpan);
              const pWingR = projectWorldPoint(basis, wx + rx * halfSpan, topAltM, wz + rz * halfSpan);
              const pTailTop = projectWorldPoint(basis, wx - fx * fuseAft, topAltM + finH, wz - fz * fuseAft);
              const pStabL = projectWorldPoint(basis, wx - fx * fuseAft - rx * stabSpan, topAltM + finH * 0.12, wz - fz * fuseAft - rz * stabSpan);
              const pStabR = projectWorldPoint(basis, wx - fx * fuseAft + rx * stabSpan, topAltM + finH * 0.12, wz - fz * fuseAft + rz * stabSpan);

              const mainColor = hz.acknowledged ? '#10B981' : '#1e293b';
              const topHighlight = hz.acknowledged ? '#6EE7B7' : '#e2e8f0';

              if (pNose && pTail && pWingL && pWingR) {
                const sNose = ndcToScreen(pNose.ndcX, pNose.ndcY, w, h);
                const sTail = ndcToScreen(pTail.ndcX, pTail.ndcY, w, h);
                const sWingL = ndcToScreen(pWingL.ndcX, pWingL.ndcY, w, h);
                const sWingR = ndcToScreen(pWingR.ndcX, pWingR.ndcY, w, h);
                const sTailTop = pTailTop ? ndcToScreen(pTailTop.ndcX, pTailTop.ndcY, w, h) : null;
                const sStabL = pStabL ? ndcToScreen(pStabL.ndcX, pStabL.ndcY, w, h) : null;
                const sStabR = pStabR ? ndcToScreen(pStabR.ndcX, pStabR.ndcY, w, h) : null;

                const pxSpan = Math.max(12, Math.hypot(sWingR.x - sWingL.x, sWingR.y - sWingL.y));
                ctx.save();
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';

                // Horizontal stabilizer
                if (sStabL && sStabR) {
                  ctx.strokeStyle = mainColor;
                  ctx.lineWidth = clamp(pxSpan * 0.085, 1.5, 4.0);
                  ctx.beginPath();
                  ctx.moveTo(sStabL.x, sStabL.y);
                  ctx.lineTo(sStabR.x, sStabR.y);
                  ctx.stroke();
                }

                // Wings (dark base + sunlit top edge)
                ctx.strokeStyle = mainColor;
                ctx.lineWidth = clamp(pxSpan * 0.11, 2.2, 5.5);
                ctx.beginPath();
                ctx.moveTo(sWingL.x, sWingL.y);
                ctx.lineTo(sWingR.x, sWingR.y);
                ctx.stroke();

                ctx.strokeStyle = topHighlight;
                ctx.lineWidth = clamp(pxSpan * 0.04, 0.9, 1.9);
                ctx.beginPath();
                ctx.moveTo(sWingL.x, sWingL.y - 0.7);
                ctx.lineTo(sWingR.x, sWingR.y - 0.7);
                ctx.stroke();

                // Fuselage
                ctx.strokeStyle = mainColor;
                ctx.lineWidth = clamp(pxSpan * 0.13, 2.6, 6.2);
                ctx.beginPath();
                ctx.moveTo(sNose.x, sNose.y);
                ctx.lineTo(sTail.x, sTail.y);
                ctx.stroke();

                ctx.strokeStyle = topHighlight;
                ctx.lineWidth = clamp(pxSpan * 0.05, 1.0, 2.2);
                ctx.beginPath();
                ctx.moveTo(sNose.x, sNose.y - 0.8);
                ctx.lineTo(sTail.x, sTail.y - 0.8);
                ctx.stroke();

                // Vertical tailfin
                if (sTailTop) {
                  ctx.strokeStyle = mainColor;
                  ctx.lineWidth = clamp(pxSpan * 0.09, 1.8, 4.2);
                  ctx.beginPath();
                  ctx.moveTo(sTail.x, sTail.y);
                  ctx.lineTo(sTailTop.x, sTailTop.y);
                  ctx.stroke();
                }

                // Port (red) & Starboard (green) nav lights
                ctx.fillStyle = hz.acknowledged ? '#10B981' : '#ef4444';
                ctx.beginPath();
                ctx.arc(sWingL.x, sWingL.y, clamp(pxSpan * 0.06, 2.0, 3.6), 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = hz.acknowledged ? '#10B981' : '#22c55e';
                ctx.beginPath();
                ctx.arc(sWingR.x, sWingR.y, clamp(pxSpan * 0.06, 2.0, 3.6), 0, Math.PI * 2);
                ctx.fill();

                // Blinking white wingtip strobes
                if (blinkOn && !hz.acknowledged) {
                  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
                  ctx.beginPath();
                  ctx.arc(sWingL.x, sWingL.y, clamp(pxSpan * 0.11, 2.8, 5.2), 0, Math.PI * 2);
                  ctx.arc(sWingR.x, sWingR.y, clamp(pxSpan * 0.11, 2.8, 5.2), 0, Math.PI * 2);
                  ctx.fill();
                }

                // Emerald acknowledgement ring/brackets when spotted (Easy mode only)
                if (hz.acknowledged && easyTargets) {
                  ctx.strokeStyle = '#10B981';
                  ctx.lineWidth = 1.6;
                  ctx.beginPath();
                  ctx.arc(sTop.x, sTop.y, Math.max(12, pxSpan * 0.65), 0, Math.PI * 2);
                  ctx.stroke();
                }
                ctx.restore();
              }
            } else {
              // Natural dark waterfowl flock V-formation
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#1f2937';
              ctx.lineWidth = 1.9;
              for (const ox of [-14, -6, 0, 7, 15]) {
                const oy = Math.abs(ox) * 0.35;
                ctx.beginPath();
                ctx.moveTo(sTop.x + ox - 4, sTop.y + oy - 1.5);
                ctx.lineTo(sTop.x + ox, sTop.y + oy + 1.5);
                ctx.lineTo(sTop.x + ox + 4, sTop.y + oy - 1.5);
                ctx.stroke();
              }
            }

            // Easy mode pulsing highlight ring around unacknowledged/acknowledged targets in FOV
            if (easyTargets && inFov) {
              const ringCx = hz.kind === 'tower' ? (sBase.x + sTop.x) / 2 : sTop.x;
              const ringCy = hz.kind === 'tower' ? (sBase.y + sTop.y) / 2 : sTop.y;
              const pxSize =
                hz.kind === 'tower'
                  ? Math.hypot(sBase.x - sTop.x, sBase.y - sTop.y)
                  : 26;
              const baseRadius =
                hz.kind === 'tower'
                  ? clamp(pxSize * 0.6, 20, 38)
                  : clamp(pxSize * 0.85, 18, 34);

              ctx.save();
              if (hz.acknowledged) {
                if (hz.kind === 'tower') {
                  ctx.strokeStyle = '#10B981';
                  ctx.lineWidth = 1.8;
                  ctx.beginPath();
                  ctx.arc(ringCx, ringCy, baseRadius, 0, Math.PI * 2);
                  ctx.stroke();
                }
              } else {
                const rPulse = baseRadius + pulsePhase * 5;
                ctx.strokeStyle =
                  hz.kind === 'tower'
                    ? `rgba(239, 68, 68, ${(0.55 + pulsePhase * 0.4).toFixed(2)})`
                    : `rgba(56, 189, 248, ${(0.55 + pulsePhase * 0.4).toFixed(2)})`;
                ctx.lineWidth = 2.0;
                if (hz.kind === 'tower') {
                  ctx.setLineDash([6, 4]);
                }
                ctx.beginPath();
                ctx.arc(ringCx, ringCy, rPulse, 0, Math.PI * 2);
                ctx.stroke();
              }
              ctx.restore();
            }

            if (!hz.acknowledged && inFov) {
              const cx = hz.kind === 'tower' ? (sBase.x + sTop.x) / 2 : sTop.x;
              const cy = hz.kind === 'tower' ? (sBase.y + sTop.y) / 2 : sTop.y;
              nextHitboxes.push({
                id: hz.id,
                x: cx,
                y: cy,
                r: Math.max(42, 26 + progress * 22),
              });
              // Prioritize non-ambient hazards first, then closest to screen center
              const score = (hz.isAmbient ? 10 : 0) + Math.hypot(pTop.ndcX, pTop.ndcY);
              if (score < foundScore) {
                foundScore = score;
                foundInFov = hz;
              }
            }
          }
          hitboxesRef.current = nextHitboxes;

          const nextId = foundInFov ? foundInFov.id : null;
          if (nextId !== inFovIdRef.current) {
            inFovIdRef.current = nextId;
            setInFovHazard(foundInFov);
          }

          // Visual Denial Overlays (Sun Glare / Weather Haze — ONLY when chaos denial event is active!)
          if (snap.visualDenial?.active && !snap.visualDenial.resolvedByFallback) {
            const hPt = bearingDistToLocalXZ(smoothHdgRef.current + smoothLookYawRef.current, 100000);
            const projH = projectWorldPoint(basis, hPt.x, 0, hPt.z);
            const hy = projH ? clamp(ndcToScreen(projH.ndcX, projH.ndcY, w, h).y, 0, h) : h * 0.36;

            if (snap.visualDenial.kind === 'glare') {
              const sunHdg = snap.visualDenial.sunHeadingDeg ?? leg.plannedTrackDeg;
              const viewHdg = (smoothHdgRef.current + smoothLookYawRef.current + 360) % 360;
              const intensity = computeSunGlareIntensity(viewHdg, sunHdg);
              if (intensity > 0.01) {
                const sunElevRad = 4.5 * DEG2RAD;
                const sunDist = 100000;
                const horiz = bearingDistToLocalXZ(sunHdg, sunDist * Math.cos(sunElevRad));
                const pSun = projectWorldPoint(
                  basis,
                  horiz.x,
                  sunDist * Math.sin(sunElevRad),
                  horiz.z,
                );
                if (pSun) {
                  const { x: gx, y: gy } = ndcToScreen(pSun.ndcX, pSun.ndcY, w, h);
                  const glare = ctx.createRadialGradient(gx, gy, 18, gx, gy + 12, w * 0.45);
                  glare.addColorStop(0, `rgba(255, 247, 205, ${(0.93 * intensity).toFixed(3)})`);
                  glare.addColorStop(0.35, `rgba(254, 215, 130, ${(0.65 * intensity).toFixed(3)})`);
                  glare.addColorStop(0.75, `rgba(251, 191, 36, ${(0.18 * intensity).toFixed(3)})`);
                  glare.addColorStop(1, 'rgba(251, 191, 36, 0)');
                  ctx.fillStyle = glare;
                  ctx.fillRect(0, 0, w, h);
                }
              }
            } else {
              const haze = ctx.createLinearGradient(0, hy - 40, 0, h);
              haze.addColorStop(0, 'rgba(180, 192, 204, 0.58)');
              haze.addColorStop(0.5, 'rgba(170, 182, 194, 0.78)');
              haze.addColorStop(1, 'rgba(118, 130, 144, 0.48)');
              ctx.fillStyle = haze;
              ctx.fillRect(0, hy - 40, w, h - (hy - 40));
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [engine, webglFailed]);

  const headsDown = snapshot.focusZone !== 'outside';
  const isVisualAlt = snapshot.altitudeMode === 'visual';
  const criticalAlt = isVisualAlt ? snapshot.altitudeFt < 325 : snapshot.altitudeFt < 350;
  const activeDenial =
    snapshot.visualDenial?.active && !snapshot.visualDenial.resolvedByFallback
      ? snapshot.visualDenial
      : null;
  const isLookPanned = Math.abs(lookYawDeg) > 8 || Math.abs(lookPitchDeg) > 8;
  const sectorLabel = getScanSectorLabel(lookYawDeg, lookPitchDeg);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only initiate drag/tap on windscreen background (buttons stopPropagation)
    pointerStateRef.current = {
      active: true,
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ps = pointerStateRef.current;
    if (!ps.active || ps.id !== e.pointerId) return;
    const totalDist = Math.hypot(e.clientX - ps.startX, e.clientY - ps.startY);
    if (!ps.moved && totalDist > 6) {
      ps.moved = true;
      setDraggingLook(true);
    }
    if (ps.moved) {
      const dx = e.clientX - ps.lastX;
      const dy = e.clientY - ps.lastY;
      ps.lastX = e.clientX;
      ps.lastY = e.clientY;
      onFreeLookDelta(-dx * 0.28, dy * 0.24);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const ps = pointerStateRef.current;
    if (!ps.active || ps.id !== e.pointerId) return;
    const wasDrag = ps.moved;
    ps.active = false;
    ps.moved = false;
    setDraggingLook(false);

    if (wasDrag) return;

    // Plain click/tap (no drag): check outside hazard hitboxes, then 3D cockpit raycast, else return outside
    if (!headsDown) {
      const canvas = fxCanvasRef.current;
      const rect = canvas ? canvas.getBoundingClientRect() : e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      for (const hb of hitboxesRef.current) {
        if (Math.hypot(x - hb.x, y - hb.y) <= hb.r) {
          onAcknowledgeHazard(hb.id);
          return;
        }
      }
    }

    if (onSceneClick?.(e.clientX, e.clientY)) {
      return;
    }

    if (headsDown) {
      onReturnOutside();
    }
  };

  return (
    <section
      id="windscreen-3d"
      aria-label="CT-156 Harvard II Forward Windscreen"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        pointerStateRef.current.active = false;
        pointerStateRef.current.moved = false;
        setDraggingLook(false);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onRecenterLook();
      }}
      className={`absolute inset-0 w-full h-full overflow-hidden bg-[#cfe0e8] select-none touch-none ${
        draggingLook ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Dedicated Outside World Layer — genuinely blurred when looking inside cockpit or map! */}
      <div
        id="outside-world-layer"
        className={`absolute inset-0 w-full h-full gaze-transition ${
          headsDown ? 'outside-blurred' : 'gaze-sharp'
        }`}
      >
        {/* Layer 1: Dedicated 6-DOF WebGL Sky + Esri Satellite Prairie Renderer (zero horizon glitches!) */}
        <canvas
          ref={glCanvasRef}
          id="windscreen-gl"
          className="absolute inset-0 w-full h-full"
        />

        {/* Layer 2: 3D-Projected 2D FX Overlay (physical IP/GS/TP landmarks, 300' towers, active denial, 2D fallback) */}
        <canvas
          ref={fxCanvasRef}
          id="windscreen-canvas"
          className="absolute inset-0 w-full h-full pointer-events-none"
        />
      </div>

      {/* Low Altitude / Instructor Warning (always visible in peripheral view) */}
      {criticalAlt && (
        <div
          id="gpws-warning"
          className="absolute top-12 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded bg-[#EF4444]/92 border border-[#FCA5A5] font-mono text-[11px] font-bold tracking-[0.08em] text-white critical-strobe pointer-events-none flex items-center gap-1.5 z-20 whitespace-nowrap"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {isVisualAlt
            ? 'TOO LOW — COW LEGS / GROUND RUSH! PULL [S]'
            : `LOW ALT (${Math.round(snapshot.altitudeFt)}') — PULL [S]`}
        </div>
      )}

      {/* Visual Denial Status Pill */}
      {activeDenial && (
        <div
          id="visual-denial-badge"
          className="absolute top-12 right-3 px-2.5 py-1 rounded bg-[#0B0E11]/88 border border-[#F59E0B] font-mono text-[10px] font-semibold text-[#FCD34D] flex items-center gap-1.5 pointer-events-none z-20"
        >
          <EyeOff className="w-3.5 h-3.5" />
          {activeDenial.kind === 'glare'
            ? `SUN GLARE (${String(Math.round(activeDenial.sunHeadingDeg ?? snapshot.plannedTrackDeg)).padStart(3, '0')}°) — USE FALLBACK`
            : 'WEATHER HAZE — USE FALLBACK'}
        </div>
      )}

      {/* Active Hazard Button — ONLY shown in Easy mode when the hazard is inside the current camera FOV */}
      {!headsDown && snapshot.targetAidMode === 'easy' && inFovHazard && (
        <button
          id="btn-ack-hazard"
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onAcknowledgeHazard(inFovHazard.id);
          }}
          className={`absolute top-20 left-1/2 -translate-x-1/2 px-3 py-1 rounded font-mono text-[11px] font-bold tracking-[0.05em] border hazard-pulse cursor-pointer flex items-center gap-1.5 shadow-lg z-20 ${
            inFovHazard.kind === 'traffic'
              ? 'bg-[#0284C7] text-white border-[#BAE6FD]'
              : 'bg-[#EF4444] text-white border-[#FCA5A5]'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {inFovHazard.kind === 'traffic'
            ? `SPOT TRAFFIC: ${inFovHazard.label}`
            : inFovHazard.kind === 'tower'
              ? `SPOT TOWER: ${inFovHazard.label}`
              : `SPOT: ${inFovHazard.label}`}
        </button>
      )}

      {/* Free-Look Scan Sector & Quick Panel Pill */}
      <div className="absolute top-3 right-2.5 z-[23] flex items-center gap-1.5">
        {onToggleZoom && (
          <button
            id="btn-toggle-zoom"
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleZoom();
            }}
            aria-label="Toggle close-up zoom"
            className={`px-2 py-1 rounded border font-mono text-[10px] font-bold flex items-center gap-1 cursor-pointer shadow-lg transition-colors ${
              zoomed
                ? 'bg-[#0284C7]/90 border-[#7DD3FC] text-white'
                : 'bg-[#0B0E11]/82 hover:bg-[#1E293B]/90 border-[#475569] text-[#E2E8F0]'
            }`}
          >
            <ZoomIn className="w-3 h-3" />
            <span className="hidden sm:inline">{zoomed ? '2.5×' : 'ZOOM'}</span>
          </button>
        )}

        {onLookDownPanel && (
          <button
            id="btn-toggle-panel"
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (headsDown) onRecenterLook();
              else onLookDownPanel();
            }}
            className={`px-2 py-1 rounded border font-mono text-[10px] font-bold flex items-center gap-1 cursor-pointer shadow-lg transition-colors ${
              headsDown
                ? 'bg-[#0284C7]/90 border-[#7DD3FC] text-white'
                : 'bg-[#0B0E11]/82 hover:bg-[#1E293B]/90 border-[#475569] text-[#E2E8F0]'
            }`}
          >
            <LayoutDashboard className="w-3 h-3" />
            <span>{headsDown ? 'OUT [R]' : 'PANEL [F]'}</span>
          </button>
        )}

        {isLookPanned && !(headsDown && sectorLabel === 'COCKPIT') && (
          <div
            id="freelook-sector-pill"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B0E11]/88 border border-[#38BDF8]/70 font-mono text-[10px] font-bold text-[#E0F2FE] shadow-lg"
          >
            <Compass className="w-3 h-3 text-[#38BDF8]" />
            <span>{sectorLabel}</span>
            <button
              id="btn-recenter-look"
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onRecenterLook();
              }}
              className="ml-0.5 px-1.5 py-0.5 rounded bg-[#1E293B] hover:bg-[#334155] border border-[#475569] text-[9px] text-[#FDE68A] cursor-pointer"
            >
              [R]
            </button>
          </div>
        )}
      </div>

      {/* 126.7 MHz Radio Transcript Banner (always readable when muted) */}
      {snapshot.radioBanner && (
        <div
          id="radio-transcript-banner"
          className={`absolute top-14 left-2.5 max-w-[310px] sm:max-w-[380px] rounded px-2.5 py-1.5 border backdrop-blur-sm pointer-events-none z-[22] ${
            snapshot.radioBanner.isFactor
              ? 'bg-[#2A1D09]/92 border-[#F59E0B] text-[#FDE68A]'
              : 'bg-[#121820]/90 border-[#3B4B5F] text-[#E2E8F0]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] font-bold tracking-[0.07em]">
            <span className="inline-flex items-center gap-1">
              <Radio className="w-3 h-3" />
              126.7 · {snapshot.radioBanner.callsign}
            </span>
            <span
              className={`px-1 rounded text-[9px] ${
                snapshot.radioBanner.isFactor
                  ? 'bg-[#F59E0B] text-[#0B0E11]'
                  : 'bg-[#334155] text-[#CBD5E1]'
              }`}
            >
              {snapshot.radioBanner.altitudeText}
            </span>
          </div>
          <p className="text-[11px] leading-snug mt-0.5">{snapshot.radioBanner.message}</p>
        </div>
      )}

      {/* Transient Alert Banner */}
      {snapshot.alertBanner && !criticalAlt && (
        <div
          id="sim-alert-banner"
          className={`absolute ${
            snapshot.radioBanner ? 'top-28' : 'top-11 sm:top-3'
          } left-1/2 -translate-x-1/2 max-w-[92%] sm:max-w-[52%] truncate px-3 py-1 rounded font-mono text-[10px] sm:text-[10.5px] font-semibold border pointer-events-none z-[22] ${
            snapshot.alertBanner.severity === 'critical'
              ? 'bg-[#3B1215]/92 border-[#EF4444] text-[#FCA5A5]'
              : snapshot.alertBanner.severity === 'caution'
                ? 'bg-[#33240B]/92 border-[#F59E0B] text-[#FDE68A]'
                : snapshot.alertBanner.severity === 'good'
                  ? 'bg-[#0C2B22]/92 border-[#10B981] text-[#A7F3D0]'
                  : 'bg-[#0E1821]/90 border-[#38BDF8]/70 text-[#BAE6FD]'
          }`}
        >
          {snapshot.alertBanner.text}
        </div>
      )}

      {/* Voice PTT Live Transcript Pill */}
      {snapshot.inputMode === 'voice' && (snapshot.voiceListening || snapshot.lastVoiceTranscript) && (
        <div
          id="voice-transcript-pill"
          className={`absolute ${isLookPanned ? 'top-12' : 'top-3'} right-2.5 px-2.5 py-1 rounded font-mono text-[10px] border flex items-center gap-1.5 pointer-events-none z-20 ${
            snapshot.voiceListening
              ? 'bg-[#0C2B22]/92 border-[#10B981] text-[#6EE7B7]'
              : 'bg-[#121820]/88 border-[#334155] text-[#94A3B8]'
          }`}
        >
          <Mic className={`w-3 h-3 ${snapshot.voiceListening ? 'hazard-pulse' : ''}`} />
          <span className="max-w-[160px] truncate">
            {snapshot.voiceListening ? snapshot.lastVoiceTranscript || 'LISTENING...' : snapshot.lastVoiceTranscript}
          </span>
        </div>
      )}

      {/* Attribution */}
      <div className="absolute bottom-1 right-2 text-[9px] font-mono text-white/65 pointer-events-none z-10">
        {webglFailed ? 'Procedural Prairie Fallback' : tilesLive ? 'Imagery © Esri, Maxar' : 'Loading Esri Imagery...'}
      </div>
    </section>
  );
}
