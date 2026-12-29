import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, EyeOff, Mic, Radio } from 'lucide-react';
import { destinationPoint } from '../engine/geo';
import { angleDiffDeg } from '../engine/ScoringEngine';
import type { SimEngine } from '../engine/SimEngine';
import type { SimSnapshot, WindscreenHazard } from '../engine/types';

interface Windscreen3DProps {
  engine: SimEngine;
  snapshot: SimSnapshot;
  onAcknowledgeHazard: (hazardId: string) => void;
  onReturnOutside: () => void;
}

interface HazardHitbox {
  id: string;
  x: number;
  y: number;
  r: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function Windscreen3D({
  engine,
  snapshot,
  onAcknowledgeHazard,
  onReturnOutside,
}: Windscreen3DProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitboxesRef = useRef<HazardHitbox[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);

  // Initialize MapLibre GL JS 3D Satellite Free Camera
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let map: maplibregl.Map | null = null;
    try {
      const s = engine.getSnapshot();
      map = new maplibregl.Map({
        container,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        maxPitch: 85,
        minZoom: 8,
        maxZoom: 18,
        style: {
          version: 8,
          sources: {
            esriSat: {
              type: 'raster',
              tiles: [
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              ],
              tileSize: 256,
              maxzoom: 17,
              attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
            },
          },
          layers: [
            {
              id: 'sky-bg',
              type: 'background',
              paint: { 'background-color': '#667956' },
            },
            {
              id: 'sat-layer',
              type: 'raster',
              source: 'esriSat',
              paint: {
                'raster-resampling': 'linear',
                'raster-saturation': 0.04,
                'raster-contrast': 0.06,
                'raster-brightness-min': 0.06,
              },
            },
          ],
        },
        center: [s.lng, s.lat],
        zoom: 14.5,
        pitch: 80,
        bearing: s.headingDeg,
      });

      map.on('load', () => {
        setMapReady(true);
      });

      map.on('error', () => {
        // Keep trying tiles silently; only fall back if WebGL itself died
      });

      mapRef.current = map;
    } catch {
      setMapFailed(true);
    }

    return () => {
      mapRef.current = null;
      if (map) {
        try {
          map.remove();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [engine]);

  // 60fps camera sync + FX canvas (hazards, visual denial, fallback prairie terrain)
  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const snap = engine.getSnapshot();

      // 1. Update MapLibre 3D Camera (look ahead of nose, altitude-coupled zoom for ground rush)
      const map = mapRef.current;
      if (map && map.isStyleLoaded()) {
        try {
          const altFt = Math.max(180, snap.altitudeFt);
          const lookAheadNm = clamp(0.55 * (altFt / 500), 0.28, 1.05);
          const target = destinationPoint(
            { lat: snap.lat, lng: snap.lng },
            snap.headingDeg,
            lookAheadNm,
          );
          const zoom = clamp(15.0 - Math.log2(altFt / 500) * 1.1, 13.4, 16.6);
          const pitch = clamp(82.5 - snap.pitchDeg * 0.75, 70, 84.8);
          map.jumpTo({
            center: [target.lng, target.lat],
            zoom,
            pitch,
            bearing: snap.headingDeg,
          });
        } catch {
          // Ignore transient resize/camera errors
        }
      }

      // 2. Sync FX Overlay Canvas (fallback ground if WebGL failed + hazards + visual denial)
      const canvas = fxCanvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(300, Math.floor(rect.width));
        const h = Math.max(160, Math.floor(rect.height));

        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          const horizonY = h * 0.34 + snap.pitchDeg * 4.4;
          const bankRad = (snap.bankDeg * Math.PI) / 180;
          const leg = snap.route.legs[snap.legNumber - 1];

          // Always render crisp daytime Saskatchewan atmospheric sky gradient fading cleanly into satellite horizon
          const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 34);
          sky.addColorStop(0, '#3474bc');
          sky.addColorStop(0.55, '#78b0de');
          sky.addColorStop(0.86, 'rgba(214, 227, 223, 0.94)');
          sky.addColorStop(1, 'rgba(214, 227, 223, 0)');
          ctx.fillStyle = sky;
          ctx.fillRect(0, 0, w, horizonY + 34);

          // Procedural Saskatchewan prairie fallback if WebGL failed or style hasn't loaded yet
          if (mapFailed || !mapReady) {
            ctx.save();
            ctx.translate(w / 2, horizonY);
            ctx.rotate(-bankRad * 0.55);
            const gGrad = ctx.createLinearGradient(0, 0, 0, h - horizonY + 60);
            gGrad.addColorStop(0, '#8a9670');
            gGrad.addColorStop(0.28, '#637350');
            gGrad.addColorStop(1, '#3f4d34');
            ctx.fillStyle = gGrad;
            ctx.fillRect(-w * 0.85, 0, w * 1.7, h * 0.95);

            const heightScale = clamp(500 / Math.max(220, snap.altitudeFt), 0.55, 2.25);
            const groundH = Math.max(80, h - horizonY);
            const hdgOffset = angleDiffDeg(snap.plannedTrackDeg, snap.headingDeg) * 5;
            const proj = (lat: number, distNm: number) => {
              const p = 1 / ((Math.max(0.16, distNm) * 0.85 + 0.3) / heightScale);
              return {
                x: lat * w * 0.56 * p + hdgOffset * (1 - Math.min(1, p) * 0.25),
                y: groundH * Math.min(1.35, p * 0.55),
                s: p,
              };
            };

            const colors = ['#5d6847', '#7b6f47', '#425238', '#686b4d', '#544e39'];
            const tileLen = 0.75;
            const baseIdx = Math.floor(snap.legDistanceNm / tileLen);
            for (let ti = 0; ti < 8; ti++) {
              const tIdx = baseIdx + ti;
              const tN = Math.max(0.16, tIdx * tileLen - snap.legDistanceNm);
              const tF = Math.min(6.0, (tIdx + 1) * tileLen - snap.legDistanceNm);
              if (tF < 0.2 || tN > 5.8) continue;
              for (let lane = -4; lane <= 3; lane++) {
                const a = proj(lane * 0.55, tN);
                const b = proj((lane + 1) * 0.55, tN);
                const c = proj((lane + 1) * 0.55, tF);
                const d = proj(lane * 0.55, tF);
                const hash = Math.abs(Math.imul(tIdx + 17, 31) + (lane + 5) * 13);
                ctx.fillStyle = colors[hash % colors.length];
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.lineTo(c.x, c.y);
                ctx.lineTo(d.x, d.y);
                ctx.closePath();
                ctx.fill();
              }
            }
            ctx.restore();
          }

          // Subtle cross-check waypoint cue at horizon edge (never cheats exact target)
          const groundH = Math.max(90, h - horizonY);
          const heightScale = clamp(500 / Math.max(220, snap.altitudeFt), 0.55, 2.25);
          const proj = (lateral: number, distAheadNm: number) => {
            const z = Math.max(0.18, distAheadNm);
            const persp = 1 / ((z * 0.85 + 0.3) / heightScale);
            const x = lateral * w * 0.56 * persp;
            const y = groundH * Math.min(1.25, persp * 0.55);
            return { x, y, scale: persp };
          };

          // Subtle translucent cyan TAD hint during first 3 NM (aligned to track, no cheating map dot)
          if (snap.legDistanceNm < 2.8 && snap.focusZone === 'outside') {
            ctx.save();
            ctx.translate(w / 2, horizonY);
            ctx.rotate(-bankRad * 0.45);
            const hdgErrPx = angleDiffDeg(snap.plannedTrackDeg, snap.headingDeg) * 5.2;
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
            ctx.lineWidth = 2;
            ctx.setLineDash([7, 7]);
            ctx.beginPath();
            ctx.moveTo(hdgErrPx * 0.3, 18);
            ctx.lineTo(hdgErrPx * 0.9, groundH * 0.72);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(11, 14, 17, 0.72)';
            ctx.fillRect(-94, 4, 188, 16);
            ctx.fillStyle = '#38BDF8';
            ctx.font = '600 9.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`TAD: ${leg.tadFeature.name.toUpperCase()}`, 0, 15);
            ctx.restore();
          }

          // Clickable Lookout Hazards (Towers, Crossing Traffic, Bird Flocks)
          const nextHitboxes: HazardHitbox[] = [];
          const blinkOn = Math.floor(performance.now() / 220) % 2 === 0;
          ctx.save();
          ctx.translate(w / 2, horizonY);
          ctx.rotate(-bankRad * 0.45);

          for (const hz of snap.activeHazards as WindscreenHazard[]) {
            if (hz.missed) continue;
            const totalDur = Math.max(1, hz.passAt - hz.spawnedAt);
            const progress = clamp((snap.legSimTime - hz.spawnedAt) / totalDur, 0, 1);
            const distAhead = 3.8 * (1 - progress) + 0.35;
            const p = proj(hz.xOffset, distAhead);
            const size = 14 + progress * 24;
            const screenX = w / 2 + p.x;
            const screenY = horizonY + p.y - size * 0.8;

            if (hz.kind === 'tower') {
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#EF4444';
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(p.x, p.y - size * 1.9);
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(p.x - size * 0.35, p.y - size * 1.2);
              ctx.lineTo(p.x + size * 0.35, p.y - size * 1.2);
              ctx.stroke();
              if (hz.acknowledged || blinkOn) {
                ctx.fillStyle = hz.acknowledged ? '#10B981' : '#EF4444';
                ctx.beginPath();
                ctx.arc(p.x, p.y - size * 1.95, hz.acknowledged ? 4 : 6.5, 0, Math.PI * 2);
                ctx.fill();
              }
            } else if (hz.kind === 'traffic') {
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#F59E0B';
              ctx.lineWidth = 2.5;
              const ty = p.y - size * 1.15;
              ctx.beginPath();
              ctx.moveTo(p.x - size * 0.78, ty);
              ctx.lineTo(p.x + size * 0.78, ty);
              ctx.moveTo(p.x, ty - size * 0.35);
              ctx.lineTo(p.x, ty + size * 0.3);
              ctx.stroke();
            } else {
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#F59E0B';
              ctx.lineWidth = 2.2;
              const by = p.y - size * 1.05;
              for (const ox of [-14, 0, 12, -7, 7]) {
                const oy = Math.abs(ox) * 0.35;
                ctx.beginPath();
                ctx.moveTo(p.x + ox - 5, by + oy - 2);
                ctx.lineTo(p.x + ox, by + oy + 2);
                ctx.lineTo(p.x + ox + 5, by + oy - 2);
                ctx.stroke();
              }
            }

            if (!hz.acknowledged) {
              const ry = p.y - size * 1.0;
              ctx.strokeStyle = hz.kind === 'tower' ? '#EF4444' : '#F59E0B';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(p.x, ry, size * 0.95, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle = 'rgba(11,14,17,0.88)';
              ctx.fillRect(p.x - 70, ry + size * 0.95 + 3, 140, 16);
              ctx.fillStyle = hz.kind === 'tower' ? '#FCA5A5' : '#FCD34D';
              ctx.font = '700 9.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(`SPOT: ${hz.label}`, p.x, ry + size * 0.95 + 14);

              nextHitboxes.push({
                id: hz.id,
                x: screenX,
                y: screenY,
                r: Math.max(40, size * 1.4),
              });
            }
          }
          hitboxesRef.current = nextHitboxes;
          ctx.restore();

          // Visual Denial Overlays (Sun Glare / Weather Haze)
          if (snap.visualDenial?.active && !snap.visualDenial.resolvedByFallback) {
            if (snap.visualDenial.kind === 'glare') {
              const glare = ctx.createRadialGradient(
                w * 0.56,
                horizonY + 12,
                18,
                w * 0.56,
                horizonY + 24,
                w * 0.45,
              );
              glare.addColorStop(0, 'rgba(255, 247, 205, 0.93)');
              glare.addColorStop(0.35, 'rgba(254, 215, 130, 0.65)');
              glare.addColorStop(0.75, 'rgba(251, 191, 36, 0.18)');
              glare.addColorStop(1, 'rgba(251, 191, 36, 0)');
              ctx.fillStyle = glare;
              ctx.fillRect(0, 0, w, h);
            } else {
              const haze = ctx.createLinearGradient(0, horizonY - 40, 0, h);
              haze.addColorStop(0, 'rgba(180, 192, 204, 0.58)');
              haze.addColorStop(0.5, 'rgba(170, 182, 194, 0.78)');
              haze.addColorStop(1, 'rgba(118, 130, 144, 0.48)');
              ctx.fillStyle = haze;
              ctx.fillRect(0, horizonY - 40, w, h - (horizonY - 40));
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [engine, mapReady, mapFailed]);

  const headsDown = snapshot.focusZone !== 'outside';
  const tunneling = headsDown && snapshot.headsDownDurationSec >= 6.0;
  const isVisualAlt = snapshot.altitudeMode === 'visual';
  const criticalAlt = isVisualAlt ? snapshot.altitudeFt < 325 : snapshot.altitudeFt < 350;
  const activeDenial =
    snapshot.visualDenial?.active && !snapshot.visualDenial.resolvedByFallback
      ? snapshot.visualDenial
      : null;

  // AoA indexer cues based on airspeed deviation from 240 kt
  const aoaFast = snapshot.iasKts > 250;
  const aoaSlow = snapshot.iasKts < 228;
  const aoaOn = !aoaFast && !aoaSlow;

  const handleClickWindscreen = (e: React.MouseEvent<HTMLDivElement>) => {
    if (headsDown) {
      onReturnOutside();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    for (const hb of hitboxesRef.current) {
      if (Math.hypot(x - hb.x, y - hb.y) <= hb.r) {
        onAcknowledgeHazard(hb.id);
        return;
      }
    }
    const firstActive = snapshot.activeHazards.find((h) => !h.acknowledged && !h.missed);
    if (firstActive) {
      onAcknowledgeHazard(firstActive.id);
    }
  };

  // Precompute 11 canopy arch bolts along M -20,255 Q 600,32 1220,255
  const archBolts = Array.from({ length: 11 }, (_, idx) => {
    const u = 0.15 + (idx / 10) * 0.7;
    const om = 1 - u;
    const bx = om * om * -20 + 2 * om * u * 600 + u * u * 1220;
    const by = om * om * 255 + 2 * om * u * 32 + u * u * 255;
    return { bx, by };
  });

  return (
    <section
      id="windscreen-3d"
      aria-label="CT-156 Harvard II Forward Windscreen"
      onClick={handleClickWindscreen}
      className="absolute inset-0 w-full h-full overflow-hidden bg-[#3b78bd] select-none cursor-crosshair"
    >
      {/* Layer 1: Full-Viewport Real Satellite 3D View (peripheral view NEVER blurs or darkens) */}
      <div className="absolute inset-0 overflow-hidden">
        <div
          ref={mapContainerRef}
          className="w-full h-full"
          style={{
            transform: `rotate(${(-snapshot.bankDeg * 0.5).toFixed(2)}deg) scale(1.22)`,
            transformOrigin: 'center 42%',
          }}
        />
        {/* Layer 2: Synced FX Canvas (sky, fallback terrain, hazards, glare/haze) */}
        <canvas
          ref={fxCanvasRef}
          id="windscreen-canvas"
          className="absolute inset-0 w-full h-full pointer-events-none"
        />
      </div>

      {/* Layer 3a: Top-anchored Open Bubble Canopy Arch, Bolts & Mirrors (never clipped on wide/short screens!) */}
      <svg
        viewBox="0 0 1200 265"
        preserveAspectRatio="xMidYMin meet"
        className="absolute inset-x-0 top-0 w-full max-h-[46%] pointer-events-none"
      >
        {/* Thin outer windscreen bow frame (open bright blue sky visible above and around) */}
        <path
          d="M -20,175 Q 600,-18 1220,175"
          fill="none"
          stroke="#1c222a"
          strokeWidth="9"
        />

        {/* Hollow structural canopy arch hoop (no solid ceiling fill!) */}
        <path
          d="M -20,255 Q 600,32 1220,255"
          fill="none"
          stroke="#12161b"
          strokeWidth="24"
        />
        <path
          d="M -20,255 Q 600,32 1220,255"
          fill="none"
          stroke="#2b333d"
          strokeWidth="16"
        />
        <path
          d="M -20,255 Q 600,32 1220,255"
          fill="none"
          stroke="#4b5868"
          strokeWidth="2"
          opacity="0.9"
        />

        {/* 11 round canopy bow fasteners along the arch hoop */}
        {archBolts.map(({ bx, by }, i) => (
          <circle
            key={i}
            cx={bx.toFixed(1)}
            cy={by.toFixed(1)}
            r="3.2"
            fill="#94a3b8"
            stroke="#0f172a"
            strokeWidth="1.2"
          />
        ))}

        {/* Twin light-grey angled rear-view mirrors mounted below canopy arch */}
        <g transform="translate(355, 118) rotate(-10)">
          <line x1="0" y1="-16" x2="0" y2="-38" stroke="#1e293b" strokeWidth="4" />
          <rect x="-32" y="-12" width="64" height="22" rx="4" fill="#cbd5e1" stroke="#1e293b" strokeWidth="2.5" />
          <rect x="-26" y="-8" width="52" height="14" rx="2" fill="#3b4d5e" opacity="0.72" />
        </g>
        <g transform="translate(845, 118) rotate(10)">
          <line x1="0" y1="-16" x2="0" y2="-38" stroke="#1e293b" strokeWidth="4" />
          <rect x="-32" y="-12" width="64" height="22" rx="4" fill="#cbd5e1" stroke="#1e293b" strokeWidth="2.5" />
          <rect x="-26" y="-8" width="52" height="14" rx="2" fill="#3b4d5e" opacity="0.72" />
        </g>
      </svg>

      {/* Layer 3b: Bottom-anchored Nose Cowling, Glareshield, AoA Indexer & Whiskey Compass */}
      <svg
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >

        {/* Tapered dark blue-and-white Harvard II nose cowling */}
        <g>
          <path
            d="M 485,540 L 560,408 Q 600,395 640,408 L 715,540 Z"
            fill="#1b3a5f"
            stroke="#0d141c"
            strokeWidth="2.5"
          />
          {/* White racing stripe down center of cowling */}
          <path d="M 556,540 L 586,401 L 614,401 L 644,540 Z" fill="#dbe3ec" opacity="0.94" />
          {/* Center anti-glare strip */}
          <path d="M 578,540 L 594,401 L 606,401 L 622,540 Z" fill="#1e293b" opacity="0.9" />
          {/* Dual canopy-bow bracket prong on nose */}
          <rect x="593" y="394" width="14" height="9" rx="2" fill="#27313d" />
        </g>

        {/* Tapered trapezoidal black glareshield coaming (leaves open prairie flanking left & right) */}
        <path
          d="M 135,720 L 165,532 Q 600,486 1035,532 L 1065,720 Z"
          fill="#14181d"
          stroke="#2d3642"
          strokeWidth="2.5"
        />

        {/* Master Caution / Warning brow indicators */}
        <rect
          x="548"
          y="502"
          width="28"
          height="10"
          rx="1.5"
          fill={criticalAlt || tunneling ? '#ef4444' : '#3a2222'}
        />
        <rect
          x="586"
          y="502"
          width="28"
          height="10"
          rx="1.5"
          fill={
            snapshot.activeRadio?.isFactor || snapshot.haalScanAgeSec > 12 || tunneling
              ? '#f59e0b'
              : '#38301d'
          }
        />
        <rect x="624" y="502" width="28" height="10" rx="1.5" fill="#1e2630" />

        {/* Left glareshield AoA Indexer pod */}
        <g transform="translate(245, 456)">
          <rect x="0" y="0" width="24" height="62" rx="4" fill="#12161b" stroke="#2d3748" strokeWidth="2" />
          {/* Red chevron (too slow) */}
          <path d="M 6,16 L 12,8 L 18,16" fill="none" stroke={aoaSlow ? '#ef4444' : '#3b1c1c'} strokeWidth="3" strokeLinecap="round" />
          {/* Amber circle (on-speed) */}
          <circle cx="12" cy="31" r="4.5" fill="none" stroke={aoaOn ? '#f59e0b' : '#3d3018'} strokeWidth="3" />
          {/* Green chevron (fast) */}
          <path d="M 6,46 L 12,54 L 18,46" fill="none" stroke={aoaFast ? '#10b981' : '#18362a'} strokeWidth="3" strokeLinecap="round" />
        </g>

        {/* Right canopy-sill Standby Whiskey Compass */}
        <g transform="translate(955, 428)">
          <rect x="-24" y="28" width="48" height="62" fill="#334155" stroke="#111827" strokeWidth="2" rx="3" />
          <rect x="-32" y="-14" width="64" height="44" rx="8" fill="#14181d" stroke="#2d3748" strokeWidth="2.5" />
          <rect x="-23" y="-4" width="46" height="22" rx="2" fill="#090c10" />
          <text
            x="0"
            y="12"
            fill="#e2e8f0"
            fontFamily="JetBrains Mono, monospace"
            fontSize="13"
            fontWeight="700"
            textAnchor="middle"
          >
            {String(Math.round(snapshot.headingDeg) % 360).padStart(3, '0')}°
          </text>
          <line x1="0" y1="-4" x2="0" y2="18" stroke="#ef4444" strokeWidth="1.3" opacity="0.85" />
        </g>
      </svg>

      {/* Low Altitude / Instructor Warning (always visible in peripheral view) */}
      {criticalAlt && (
        <div
          id="gpws-warning"
          className="absolute top-12 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded bg-[#EF4444]/92 border border-[#FCA5A5] font-mono text-[11px] font-bold tracking-[0.08em] text-white critical-strobe pointer-events-none flex items-center gap-1.5 z-20 whitespace-nowrap"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {isVisualAlt
            ? 'TOO LOW — COW LEGS / GROUND RUSH! PULL [W]'
            : `LOW ALT (${Math.round(snapshot.altitudeFt)}') — PULL [W]`}
        </div>
      )}

      {/* Visual Denial Status Pill */}
      {activeDenial && (
        <div
          id="visual-denial-badge"
          className="absolute top-12 right-3 px-2.5 py-1 rounded bg-[#0B0E11]/88 border border-[#F59E0B] font-mono text-[10px] font-semibold text-[#FCD34D] flex items-center gap-1.5 pointer-events-none z-20"
        >
          <EyeOff className="w-3.5 h-3.5" />
          {activeDenial.kind === 'glare' ? 'SUN GLARE' : 'WEATHER HAZE'} — USE FALLBACK
        </div>
      )}

      {/* Active Hazard Accessible Button */}
      {snapshot.activeHazards
        .filter((h) => !h.acknowledged && !h.missed)
        .slice(0, 1)
        .map((hz) => (
          <button
            key={hz.id}
            id="btn-ack-hazard"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAcknowledgeHazard(hz.id);
            }}
            className="absolute bottom-[190px] md:bottom-[215px] left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-[#EF4444] text-white font-mono text-[11px] font-bold tracking-[0.05em] border border-[#FCA5A5] hazard-pulse cursor-pointer flex items-center gap-1.5 shadow-lg z-20"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            SPOT: {hz.label}
          </button>
        ))}

      {/* 126.7 MHz Radio Transcript Banner (always readable when muted) */}
      {snapshot.radioBanner && (
        <div
          id="radio-transcript-banner"
          className={`absolute top-3 left-2.5 max-w-[310px] sm:max-w-[380px] rounded px-2.5 py-1.5 border backdrop-blur-sm pointer-events-none z-20 ${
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
          className={`absolute top-3 left-1/2 -translate-x-1/2 max-w-[92%] sm:max-w-[56%] truncate px-3 py-1 rounded font-mono text-[10px] sm:text-[10.5px] font-semibold border pointer-events-none z-20 ${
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
          className={`absolute top-3 right-2.5 px-2.5 py-1 rounded font-mono text-[10px] border flex items-center gap-1.5 pointer-events-none z-20 ${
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
        {mapFailed || !mapReady ? 'Procedural Prairie Fallback' : 'Imagery © Esri, Maxar'}
      </div>
    </section>
  );
}
