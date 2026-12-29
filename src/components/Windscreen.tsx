import { useEffect, useRef } from 'react';
import { AlertTriangle, EyeOff, Mic, Radio } from 'lucide-react';
import { angleDiffDeg } from '../engine/ScoringEngine';
import type { SimEngine } from '../engine/SimEngine';
import type { SimSnapshot, WindscreenHazard } from '../engine/types';

interface WindscreenProps {
  engine: SimEngine;
  snapshot: SimSnapshot;
  onAcknowledgeHazard: (hazardId: string) => void;
}

interface HazardHitbox {
  id: string;
  x: number;
  y: number;
  r: number;
}

function drawCompassTape(ctx: CanvasRenderingContext2D, w: number, snap: SimSnapshot) {
  const tapeW = Math.min(440, w - 40);
  const left = (w - tapeW) / 2;
  const top = 12;
  const h = 30;
  const pxPerDeg = tapeW / 90;

  ctx.save();
  ctx.fillStyle = 'rgba(11, 14, 17, 0.78)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(left, top, tapeW, h, 3);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.rect(left + 2, top, tapeW - 4, h);
  ctx.clip();

  const center = w / 2;
  const startDeg = Math.floor(snap.headingDeg - 48);
  const endDeg = Math.ceil(snap.headingDeg + 48);

  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  for (let d = startDeg; d <= endDeg; d++) {
    const norm = ((d % 360) + 360) % 360;
    const x = center + (d - snap.headingDeg) * pxPerDeg;
    if (norm % 10 === 0) {
      ctx.strokeStyle = '#94A3B8';
      ctx.beginPath();
      ctx.moveTo(x, top + h - 8);
      ctx.lineTo(x, top + h);
      ctx.stroke();
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(String(norm).padStart(3, '0'), x, top + 5);
    } else if (norm % 5 === 0) {
      ctx.strokeStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(x, top + h - 5);
      ctx.lineTo(x, top + h);
      ctx.stroke();
    }
  }

  // Planned track cyan bug
  const ptkDiff = angleDiffDeg(snap.plannedTrackDeg, snap.headingDeg);
  const ptkX = center + ptkDiff * pxPerDeg;
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.moveTo(ptkX, top + h);
  ctx.lineTo(ptkX - 6, top + h - 8);
  ctx.lineTo(ptkX + 6, top + h - 8);
  ctx.closePath();
  ctx.fill();

  // Ground track amber caret (when crosswind shifts track off heading)
  const trkDiff = angleDiffDeg(snap.groundTrackDeg, snap.headingDeg);
  if (Math.abs(trkDiff) >= 1.5) {
    const trkX = center + trkDiff * pxPerDeg;
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(trkX, top + 2);
    ctx.lineTo(trkX, top + h - 2);
    ctx.stroke();
  }

  ctx.restore();

  // Heading center lubber line & box
  ctx.save();
  ctx.fillStyle = '#0B0E11';
  ctx.strokeStyle = '#EDF2F7';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(center - 24, top - 2, 48, 22, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#EDF2F7';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${String(Math.round(snap.headingDeg) % 360).padStart(3, '0')}°`, center, top + 9);
  ctx.restore();
}

/** Prairie pasture with cattle: specks (>590'), bodies only (425'-590'), 4 distinct legs (<425'). */
function drawCowPasture(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  baseScale: number,
  aglFt: number,
) {
  const s = Math.max(0.28, baseScale);
  ctx.save();
  ctx.translate(x, y);

  // Pasture patch with wooden fence perimeter
  ctx.fillStyle = 'rgba(42, 74, 46, 0.88)';
  ctx.strokeStyle = 'rgba(120, 98, 68, 0.65)';
  ctx.lineWidth = Math.max(0.8, s * 1.1);
  ctx.beginPath();
  ctx.ellipse(0, 0, 34 * s, 11 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const cowOffsets = [
    { ox: -18, oy: -2, dir: 1 },
    { ox: -6, oy: 2.5, dir: -1 },
    { ox: 6, oy: -3, dir: 1 },
    { ox: 17, oy: 1.5, dir: -1 },
    { ox: 0, oy: 4.5, dir: 1 },
  ];

  const tooHigh = aglFt > 590;
  const tooLow = aglFt < 425;
  const veryLow = aglFt < 380;

  for (const c of cowOffsets) {
    const cx = c.ox * s;
    const cy = c.oy * s;

    if (tooHigh) {
      // High altitude (>590'): cattle shrink to ambiguous dark dots/specks
      ctx.fillStyle = '#14110f';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1.2, 1.8 * s), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const bodyW = (tooLow ? 7.8 : 5.6) * s;
    const bodyH = (tooLow ? 4.0 : 2.8) * s;

    // Ground shadow when low
    if (tooLow) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(cx + 1 * s, cy + bodyH * 0.9, bodyW * 0.65, Math.max(1, bodyH * 0.32), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distinct 4 legs appear when sinking below ~425' AGL
    if (tooLow) {
      ctx.strokeStyle = veryLow ? '#0b0908' : '#211812';
      ctx.lineWidth = Math.max(1.1, (veryLow ? 1.85 : 1.35) * s);
      const legTop = cy + bodyH * 0.25;
      const legBot = cy + bodyH * (veryLow ? 1.35 : 1.05);
      for (const lx of [-0.36, -0.14, 0.14, 0.36]) {
        ctx.beginPath();
        ctx.moveTo(cx + bodyW * lx, legTop);
        ctx.lineTo(cx + bodyW * lx, legBot);
        ctx.stroke();
      }
    }

    // Cow torso (dark hide with cream/brown spot)
    ctx.fillStyle = '#291c15';
    ctx.beginPath();
    ctx.roundRect(cx - bodyW / 2, cy - bodyH / 2, bodyW, bodyH, Math.max(1, 1.4 * s));
    ctx.fill();

    // Small lighter patch for Holstein/Hereford readability
    ctx.fillStyle = '#c8bfb0';
    ctx.fillRect(cx - bodyW * 0.12, cy - bodyH * 0.35, bodyW * 0.32, bodyH * 0.45);

    // Head
    ctx.fillStyle = '#1f150f';
    ctx.beginPath();
    ctx.arc(cx + c.dir * bodyW * 0.56, cy - bodyH * 0.15, Math.max(1, bodyH * 0.42), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** Prairie farmhouse/barn: solid walls (>590'), crisp windows resolve (425'-590'), framed multi-pane & brace (<425'). */
function drawFarmstead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  baseScale: number,
  aglFt: number,
) {
  const s = Math.max(0.32, baseScale);
  const tooHigh = aglFt > 590;
  const tooLow = aglFt < 425;

  ctx.save();
  ctx.translate(x, y);

  // Dirt yard pad
  ctx.fillStyle = 'rgba(92, 82, 66, 0.55)';
  ctx.beginPath();
  ctx.ellipse(0, 2 * s, 32 * s, 9 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Barn body
  const bw = 22 * s;
  const bh = 14 * s;
  ctx.fillStyle = '#6f2e28';
  ctx.fillRect(-20 * s, -bh, bw, bh);
  // Roof
  ctx.fillStyle = '#393230';
  ctx.beginPath();
  ctx.moveTo(-22 * s, -bh);
  ctx.lineTo(-9 * s, -bh - 7 * s);
  ctx.lineTo(4 * s, -bh);
  ctx.closePath();
  ctx.fill();

  // Farmhouse next to barn
  const hw = 16 * s;
  const hh = 11 * s;
  ctx.fillStyle = '#b6aa95';
  ctx.fillRect(6 * s, -hh, hw, hh);
  ctx.fillStyle = '#47423c';
  ctx.beginPath();
  ctx.moveTo(4 * s, -hh);
  ctx.lineTo(14 * s, -hh - 5.5 * s);
  ctx.lineTo(24 * s, -hh);
  ctx.closePath();
  ctx.fill();

  // Window & door detail strictly keyed to AGL band
  if (!tooHigh) {
    // Barn loft & farmhouse windows resolve around 500' AGL
    ctx.fillStyle = tooLow ? '#dbeafe' : '#cbd5e1';
    const winW = (tooLow ? 3.2 : 2.3) * s;
    const winH = (tooLow ? 3.0 : 2.1) * s;

    // Farmhouse windows
    ctx.fillRect(8.5 * s, -hh + 3 * s, winW, winH);
    ctx.fillRect(15.5 * s, -hh + 3 * s, winW, winH);

    // Barn loft window
    ctx.fillRect(-10.5 * s, -bh + 2.5 * s, winW, winH);

    if (tooLow) {
      // Crisp multi-pane window frames & barn door X-bracing appear below ~425' AGL
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(0.7, 0.85 * s);
      ctx.strokeRect(8.5 * s, -hh + 3 * s, winW, winH);
      ctx.strokeRect(15.5 * s, -hh + 3 * s, winW, winH);
      ctx.strokeRect(-10.5 * s, -bh + 2.5 * s, winW, winH);

      // Crossed panes
      ctx.beginPath();
      ctx.moveTo(8.5 * s + winW / 2, -hh + 3 * s);
      ctx.lineTo(8.5 * s + winW / 2, -hh + 3 * s + winH);
      ctx.moveTo(15.5 * s + winW / 2, -hh + 3 * s);
      ctx.lineTo(15.5 * s + winW / 2, -hh + 3 * s + winH);
      ctx.stroke();

      // Barn double door with X-brace
      ctx.fillStyle = '#4a1e1a';
      ctx.fillRect(-14 * s, -6.5 * s, 10 * s, 6.5 * s);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = Math.max(0.8, 0.9 * s);
      ctx.strokeRect(-14 * s, -6.5 * s, 10 * s, 6.5 * s);
      ctx.beginPath();
      ctx.moveTo(-14 * s, -6.5 * s);
      ctx.lineTo(-4 * s, 0);
      ctx.moveTo(-4 * s, -6.5 * s);
      ctx.lineTo(-14 * s, 0);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/** Highway/section-road cars & pickups: specks (>590'), clear chassis (425'-590'), glass windshields & shadows (<425'). */
function drawRoadVehicles(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  baseScale: number,
  aglFt: number,
  color: string,
) {
  const s = Math.max(0.28, baseScale);
  ctx.save();
  ctx.translate(x, y);

  if (aglFt > 590) {
    // High altitude: cars appear as tiny moving specks
    ctx.fillStyle = color;
    ctx.fillRect(-1.8 * s, -1.1 * s, 3.6 * s, 2.2 * s);
    ctx.restore();
    return;
  }

  const tooLow = aglFt < 425;
  const cw = (tooLow ? 13 : 9.2) * s;
  const ch = (tooLow ? 6.2 : 4.2) * s;

  if (tooLow) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(-cw * 0.45, ch * 0.35, cw * 1.05, Math.max(1.5, ch * 0.35));
  }

  // Body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-cw / 2, -ch / 2, cw, ch, Math.max(1, 1.4 * s));
  ctx.fill();

  // Roof / cabin contrast
  ctx.fillStyle = 'rgba(241, 245, 249, 0.45)';
  ctx.fillRect(-cw * 0.25, -ch * 0.72, cw * 0.5, ch * 0.42);

  if (tooLow) {
    // Bright glass windshield + headlights visible low
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(-cw * 0.22, -ch * 0.65, cw * 0.44, ch * 0.34);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-cw * 0.32, ch * 0.1, Math.max(1, 1.2 * s), 0, Math.PI * 2);
    ctx.arc(cw * 0.32, ch * 0.1, Math.max(1, 1.2 * s), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function Windscreen({ engine, snapshot, onAcknowledgeHazard }: WindscreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitboxesRef = useRef<HazardHitbox[]>([]);

  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(320, Math.floor(rect.width));
        const h = Math.max(180, Math.floor(rect.height));

        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const snap = engine.getSnapshot();
          const leg = snap.route.legs[snap.legNumber - 1];
          const altRatio = Math.max(0.45, Math.min(1.65, snap.altitudeFt / 500));
          const horizonY = h * 0.42 + snap.pitchVisualDeg * 4 - (altRatio - 1) * 14;
          const bankRad = (snap.bankVisualDeg * Math.PI) / 180;
          const headingOffsetPx = angleDiffDeg(snap.plannedTrackDeg, snap.headingDeg) * 5.2;

          ctx.clearRect(0, 0, w, h);

          // ── Sky gradient (matte dusk-day low-level atmosphere) ────────
          const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
          sky.addColorStop(0, '#0f1c28');
          sky.addColorStop(0.65, '#1c3142');
          sky.addColorStop(1, '#314957');
          ctx.fillStyle = sky;
          ctx.fillRect(0, 0, w, Math.max(0, horizonY + 12));

          // ── Ground plane rotated subtly by bank ───────────────────────
          ctx.save();
          ctx.translate(w / 2, horizonY);
          ctx.rotate(-bankRad * 0.45);

          const ground = ctx.createLinearGradient(0, 0, 0, h - horizonY + 60);
          ground.addColorStop(0, '#2a332b');
          ground.addColorStop(0.28, '#222d24');
          ground.addColorStop(1, '#151c17');
          ctx.fillStyle = ground;
          ctx.fillRect(-w * 0.8, 0, w * 1.6, h * 0.95);

          // Horizon mist band
          const mist = ctx.createLinearGradient(0, -18, 0, 26);
          mist.addColorStop(0, 'rgba(130, 165, 178, 0)');
          mist.addColorStop(0.5, 'rgba(130, 165, 178, 0.22)');
          mist.addColorStop(1, 'rgba(42, 51, 43, 0)');
          ctx.fillStyle = mist;
          ctx.fillRect(-w * 0.8, -18, w * 1.6, 44);

          // Distant low ridge silhouettes on horizon
          ctx.fillStyle = '#1e2827';
          ctx.beginPath();
          ctx.moveTo(-w * 0.7, 0);
          for (let i = -10; i <= 10; i++) {
            const rx = i * (w * 0.08) + headingOffsetPx * 0.3;
            const ry = -6 - Math.abs(Math.sin(i * 1.7 + snap.legNumber)) * 14;
            ctx.lineTo(rx, ry);
          }
          ctx.lineTo(w * 0.7, 0);
          ctx.closePath();
          ctx.fill();

          // Perspective helper: altitude-coupled optical flow ("ground rush")
          const heightScale = Math.max(0.55, Math.min(2.25, 500 / Math.max(220, snap.altitudeFt)));
          const groundH = Math.max(80, h - horizonY);
          const project = (lateral: number, distAheadNm: number) => {
            const z = Math.max(0.16, distAheadNm);
            const persp = 1 / ((z * 0.85 + 0.3) / heightScale);
            const x = lateral * w * 0.56 * persp + headingOffsetPx * (1 - Math.min(1, persp) * 0.25);
            const y = groundH * Math.min(1.35, persp * 0.52);
            return { x, y, scale: persp };
          };

          // Prairie section-grid patchwork fields (muted wheat, dark loam, sage pasture)
          const fieldColors = ['#2d3528', '#3c3926', '#232e26', '#2f342c', '#353123'];
          const tileLenNm = 0.75;
          const baseTileIdx = Math.floor(snap.legDistanceNm / tileLenNm);
          for (let ti = 0; ti < 9; ti++) {
            const tileIdx = baseTileIdx + ti;
            const tNear = Math.max(0.16, tileIdx * tileLenNm - snap.legDistanceNm);
            const tFar = Math.min(6.4, (tileIdx + 1) * tileLenNm - snap.legDistanceNm);
            if (tFar < 0.2 || tNear > 6.2) continue;

            for (let lane = -2; lane <= 1; lane++) {
              const l0 = lane * 0.55;
              const l1 = (lane + 1) * 0.55;
              const p0 = project(l0, tNear);
              const p1 = project(l1, tNear);
              const p2 = project(l1, tFar);
              const p3 = project(l0, tFar);
              const hash = Math.abs(Math.imul(tileIdx + 17, 31) + (lane + 5) * 13);
              ctx.fillStyle = fieldColors[hash % fieldColors.length];
              ctx.beginPath();
              ctx.moveTo(p0.x, p0.y);
              ctx.lineTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p2.y);
              ctx.lineTo(p3.x, p3.y);
              ctx.closePath();
              ctx.fill();
            }
          }

          // Subtle scrolling section-line boundaries & fence posts (ground rush speed cue)
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          const scrollNm = snap.legDistanceNm % 0.75;
          for (let i = 0; i < 9; i++) {
            const d = i * 0.75 + (0.75 - scrollNm);
            const p = project(0, d);
            if (p.y >= 2 && p.y <= groundH + 50) {
              ctx.beginPath();
              ctx.moveTo(-w * 0.85, p.y);
              ctx.lineTo(w * 0.85, p.y);
              ctx.stroke();
            }
          }

          // Corridor centerline ticks
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
          ctx.setLineDash([6, 8]);
          ctx.beginPath();
          const cFar = project(0, 5.5);
          const cNear = project(0, 0.25);
          ctx.moveTo(cFar.x, cFar.y);
          ctx.lineTo(cNear.x, cNear.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Terrain features (rivers, roads, rail, forests, towns)
          for (const tf of leg.terrainFeatures) {
            const nearDist = Math.max(0.18, tf.startNm - snap.legDistanceNm);
            const farDist = Math.min(6.2, tf.endNm - snap.legDistanceNm);
            if (farDist < 0.2 || nearDist > 6.0) continue;

            const a = project(tf.lateralOffset - tf.width / 2, nearDist);
            const b = project(tf.lateralOffset + tf.width / 2, nearDist);
            const c = project(tf.lateralOffset + tf.width / 2, farDist);
            const d = project(tf.lateralOffset - tf.width / 2, farDist);

            ctx.fillStyle = tf.color;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(c.x, c.y);
            ctx.lineTo(d.x, d.y);
            ctx.closePath();
            ctx.fill();

            if (tf.kind === 'rail') {
              ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
              ctx.lineWidth = 1;
              ctx.setLineDash([3, 5]);
              ctx.beginPath();
              ctx.moveTo((a.x + b.x) / 2, a.y);
              ctx.lineTo((c.x + d.x) / 2, c.y);
              ctx.stroke();
              ctx.setLineDash([]);
            }

            if (tf.label && nearDist < 2.2 && farDist > 0.5 && snap.legDistanceNm >= 3.4) {
              const mid = project(tf.lateralOffset, Math.max(0.9, (nearDist + farDist) * 0.42));
              ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
              ctx.font = '600 9.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(tf.label, mid.x, mid.y - 4);
            }
          }

          // Vertical prairie section road right alongside corridor for vehicle size cue
          const cueRoadNear = project(0.32, 0.16);
          const cueRoadFar = project(0.32, 5.8);
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.62)';
          ctx.lineWidth = Math.max(2, 6 * heightScale * 0.65);
          ctx.beginPath();
          ctx.moveTo(cueRoadFar.x, cueRoadFar.y);
          ctx.lineTo(cueRoadNear.x, cueRoadNear.y);
          ctx.stroke();

          // Continuous prairie visual 500' AGL cue vignettes (always unoccluded on top of base terrain)
          const clusterSpacingNm = 0.9;
          const baseCluster = Math.floor(snap.legDistanceNm / clusterSpacingNm);
          for (let ci = 0; ci < 5; ci++) {
            const idx = baseCluster + ci;
            const cDist = idx * clusterSpacingNm + 0.35 - snap.legDistanceNm;
            if (cDist < 0.22 || cDist > 4.2) continue;

            const cowSide = idx % 2 === 0 ? -0.54 : -0.22;
            const cp = project(cowSide, cDist);
            if (cp.y > 4 && cp.y < groundH + 30) {
              drawCowPasture(ctx, cp.x, cp.y, cp.scale * 1.18, snap.altitudeFt);
            }

            const farmSide = idx % 2 === 0 ? 0.56 : 0.66;
            const fp = project(farmSide, cDist + 0.22);
            if (fp.y > 4 && fp.y < groundH + 30) {
              drawFarmstead(ctx, fp.x, fp.y, fp.scale * 1.22, snap.altitudeFt);
            }

            const carDist = (((idx * 0.9 + 0.55 - snap.legDistanceNm * 1.15) % 4.5) + 4.5) % 4.5 + 0.22;
            if (carDist < 3.6) {
              const vp = project(0.32, carDist);
              if (vp.y > 4 && vp.y < groundH + 25) {
                const carColors = ['#dc2626', '#e2e8f0', '#2563eb', '#d97706'];
                drawRoadVehicles(
                  ctx,
                  vp.x,
                  vp.y,
                  vp.scale * 1.18,
                  snap.altitudeFt,
                  carColors[Math.abs(idx) % carColors.length],
                );
              }
            }
          }

          // ── TAD Departure Reference Line (first 3.2 NM / ~48s) ───────
          if (snap.legDistanceNm < 3.4) {
            const p1 = project(0, 0.3);
            const p2 = project(0, 3.6 - snap.legDistanceNm);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();

            const tadText = `TAD: ${leg.tadFeature.name.toUpperCase()}`;
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            const tw = ctx.measureText(tadText).width + 12;
            ctx.fillStyle = 'rgba(11, 14, 17, 0.85)';
            ctx.fillRect(p2.x - tw / 2, p2.y - 22, tw, 16);
            ctx.fillStyle = '#38BDF8';
            ctx.fillText(tadText, p2.x, p2.y - 10);
          }

          // ── GS Checkpoint (around 6.0 NM / 1:30 split) ───────────────
          const gsAhead = leg.gsCheckpoint.distanceNm - snap.legDistanceNm;
          const gsDenied =
            snap.visualDenial?.active && snap.visualDenial.target === 'gsCheck';
          if (gsAhead > -0.4 && gsAhead < 4.5) {
            const p = project(0.05, Math.max(0.25, gsAhead));
            const s = Math.max(8, 28 * p.scale);
            ctx.save();
            ctx.globalAlpha = gsDenied ? 0.16 : 1;

            // Draw recognizable geometric landmark
            ctx.fillStyle = '#64748B';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 1.5;
            ctx.fillRect(p.x - s * 1.1, p.y - s * 0.25, s * 2.2, s * 0.45);
            ctx.strokeRect(p.x - s * 1.1, p.y - s * 0.25, s * 2.2, s * 0.45);

            // Arches / truss highlights
            ctx.beginPath();
            ctx.arc(p.x - s * 0.45, p.y - s * 0.25, s * 0.35, Math.PI, 0);
            ctx.arc(p.x + s * 0.45, p.y - s * 0.25, s * 0.35, Math.PI, 0);
            ctx.stroke();

            if (!gsDenied) {
              ctx.fillStyle = '#0B0E11';
              ctx.fillRect(p.x - 68, p.y - s * 0.9 - 13, 136, 15);
              ctx.fillStyle = '#38BDF8';
              ctx.font = '700 9.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(
                `GS: ${leg.gsCheckpoint.name.toUpperCase()} (${Math.max(0, gsAhead).toFixed(1)} NM)`,
                p.x,
                p.y - s * 0.9 - 2,
              );
            }
            ctx.restore();
          }

          // ── Turn Point Progressive Landmarks (Big → Med → Small) ─────
          const tpAhead = leg.distanceNm - snap.legDistanceNm;
          const tpSmallDenied =
            snap.visualDenial?.active && snap.visualDenial.target === 'tpSmall';
          if (tpAhead > -0.3 && tpAhead < 5.8) {
            const p = project(0.0, Math.max(0.28, tpAhead));
            const sc = Math.max(0.28, p.scale * 0.85);

            // BIG feature (Lake / Interchange / River Bend)
            ctx.fillStyle = 'rgba(29, 78, 104, 0.9)';
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.ellipse(p.x - 28 * sc, p.y, 92 * sc, 24 * sc, -0.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // MEDIUM feature (Dam / Town / Grain Co-op / Marina)
            if (tpAhead < 4.2) {
              ctx.fillStyle = '#475569';
              ctx.strokeStyle = '#94A3B8';
              ctx.fillRect(p.x - 24 * sc, p.y - 16 * sc, 48 * sc, 16 * sc);
              ctx.strokeRect(p.x - 24 * sc, p.y - 16 * sc, 48 * sc, 16 * sc);
            }

            // SMALL feature (Water tower / Silo / Lodge / Relay tower)
            if (tpAhead < 3.1) {
              ctx.save();
              ctx.globalAlpha = tpSmallDenied ? 0.12 : 1;
              ctx.strokeStyle = '#E2E8F0';
              ctx.fillStyle = '#F8FAFC';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(p.x + 26 * sc, p.y - 4 * sc);
              ctx.lineTo(p.x + 26 * sc, p.y - 34 * sc);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(p.x + 26 * sc, p.y - 38 * sc, Math.max(4, 10 * sc), 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }

            // Labels
            ctx.font = '700 9.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#0B0E11';
            ctx.fillRect(p.x - 74, p.y - Math.max(46, 56 * sc), 148, 15);
            ctx.fillStyle = '#10B981';
            ctx.fillText(
              `TP${snap.legNumber}: ${leg.turnPoint.name.toUpperCase()} (${Math.max(0, tpAhead).toFixed(1)} NM)`,
              p.x,
              p.y - Math.max(46, 56 * sc) + 11,
            );
          }

          // ── Clickable Lookout Hazards (Towers / Traffic / Birds) ─────
          const nextHitboxes: HazardHitbox[] = [];
          const blinkOn = Math.floor(performance.now() / 220) % 2 === 0;

          for (const hz of snap.activeHazards as WindscreenHazard[]) {
            if (hz.missed) continue;
            const totalDur = Math.max(1, hz.passAt - hz.spawnedAt);
            const progress = Math.max(0, Math.min(1, (snap.legSimTime - hz.spawnedAt) / totalDur));
            const distAhead = 3.8 * (1 - progress) + 0.35;
            const p = project(hz.xOffset, distAhead);
            const size = 14 + progress * 24;

            const screenX = w / 2 + p.x;
            const screenY = horizonY + p.y - (hz.kind === 'tower' ? size * 0.6 : size * 0.9);
            const baseX = p.x;
            const baseY = p.y;

            if (hz.kind === 'tower') {
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#EF4444';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(baseX, baseY);
              ctx.lineTo(baseX, baseY - size * 1.9);
              ctx.stroke();
              // Cross arms
              ctx.beginPath();
              ctx.moveTo(baseX - size * 0.35, baseY - size * 1.2);
              ctx.lineTo(baseX + size * 0.35, baseY - size * 1.2);
              ctx.stroke();
              // Strobe light
              if (hz.acknowledged || blinkOn) {
                ctx.fillStyle = hz.acknowledged ? '#10B981' : '#EF4444';
                ctx.beginPath();
                ctx.arc(baseX, baseY - size * 1.95, hz.acknowledged ? 4 : 6, 0, Math.PI * 2);
                ctx.fill();
              }
            } else if (hz.kind === 'traffic') {
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#F59E0B';
              ctx.fillStyle = hz.acknowledged ? '#10B981' : '#F59E0B';
              ctx.lineWidth = 2.5;
              const ty = baseY - size * 1.2;
              // Aircraft wing + fuselage icon
              ctx.beginPath();
              ctx.moveTo(baseX - size * 0.75, ty);
              ctx.lineTo(baseX + size * 0.75, ty);
              ctx.moveTo(baseX, ty - size * 0.35);
              ctx.lineTo(baseX, ty + size * 0.3);
              ctx.stroke();
            } else {
              // Bird flock (V-formation marks)
              ctx.strokeStyle = hz.acknowledged ? '#10B981' : '#F59E0B';
              ctx.lineWidth = 2;
              const by = baseY - size * 1.05;
              for (const ox of [-14, 0, 12, -7, 7]) {
                const oy = Math.abs(ox) * 0.35;
                ctx.beginPath();
                ctx.moveTo(baseX + ox - 5, by + oy - 2);
                ctx.lineTo(baseX + ox, by + oy + 2);
                ctx.lineTo(baseX + ox + 5, by + oy - 2);
                ctx.stroke();
              }
            }

            // Target reticle
            const ry = baseY - size * 1.0;
            if (!hz.acknowledged) {
              ctx.strokeStyle = hz.kind === 'tower' ? '#EF4444' : '#F59E0B';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(baseX, ry, size * 0.95, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle = 'rgba(11,14,17,0.88)';
              ctx.fillRect(baseX - 66, ry + size * 0.95 + 3, 132, 16);
              ctx.fillStyle = hz.kind === 'tower' ? '#FCA5A5' : '#FCD34D';
              ctx.font = '700 9.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(`CLICK: ${hz.label}`, baseX, ry + size * 0.95 + 14);

              nextHitboxes.push({
                id: hz.id,
                x: screenX,
                y: screenY,
                r: Math.max(36, size * 1.35),
              });
            }
          }
          hitboxesRef.current = nextHitboxes;

          ctx.restore();

          // ── Visual Denial Overlays (Sun Glare or Weather Haze) ───────
          if (snap.visualDenial?.active && !snap.visualDenial.resolvedByFallback) {
            if (snap.visualDenial.kind === 'glare') {
              const glare = ctx.createRadialGradient(
                w * 0.56,
                horizonY + 12,
                16,
                w * 0.56,
                horizonY + 24,
                w * 0.44,
              );
              glare.addColorStop(0, 'rgba(255, 247, 205, 0.92)');
              glare.addColorStop(0.32, 'rgba(254, 215, 130, 0.65)');
              glare.addColorStop(0.7, 'rgba(251, 191, 36, 0.18)');
              glare.addColorStop(1, 'rgba(251, 191, 36, 0)');
              ctx.fillStyle = glare;
              ctx.fillRect(0, 0, w, h);
            } else {
              // Weather haze
              const haze = ctx.createLinearGradient(0, horizonY - 40, 0, h);
              haze.addColorStop(0, 'rgba(148, 163, 184, 0.52)');
              haze.addColorStop(0.45, 'rgba(148, 163, 184, 0.72)');
              haze.addColorStop(1, 'rgba(100, 116, 139, 0.45)');
              ctx.fillStyle = haze;
              ctx.fillRect(0, horizonY - 40, w, h - (horizonY - 40));
            }
          }

          // ── Subtle aircraft nose / windscreen frame reference ────────
          ctx.strokeStyle = 'rgba(237, 242, 247, 0.35)';
          ctx.lineWidth = 1.5;
          const cx = w / 2;
          const cy = horizonY;
          ctx.beginPath();
          ctx.moveTo(cx - 26, cy);
          ctx.lineTo(cx - 8, cy);
          ctx.lineTo(cx - 8, cy + 5);
          ctx.moveTo(cx + 26, cy);
          ctx.lineTo(cx + 8, cy);
          ctx.lineTo(cx + 8, cy + 5);
          ctx.stroke();

          // Left BARO MSL (visual mode) or AGL (radalt aid) & Right GS mini HUD bugs inside windscreen
          ctx.font = '600 11px "JetBrains Mono", monospace';
          if (snap.altitudeMode === 'visual') {
            ctx.fillStyle = '#CBD5E1';
            ctx.textAlign = 'left';
            ctx.fillText(`BARO ${Math.round(snap.mslAltitudeFt).toLocaleString()}' MSL`, 14, h - 14);
          } else {
            ctx.fillStyle =
              snap.altitudeFt < 350
                ? '#EF4444'
                : snap.altitudeFt < 425 || snap.altitudeFt > 600
                  ? '#F59E0B'
                  : '#10B981';
            ctx.textAlign = 'left';
            ctx.fillText(`AGL ${Math.round(snap.altitudeFt)}'`, 14, h - 14);
          }

          ctx.fillStyle =
            snap.groundSpeedKts < 230 || snap.groundSpeedKts > 250 ? '#F59E0B' : '#10B981';
          ctx.textAlign = 'right';
          ctx.fillText(`GS ${Math.round(snap.groundSpeedKts)} KT`, w - 14, h - 14);

          // Top compass tape
          drawCompassTape(ctx, w, snap);
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [engine]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    for (const hb of hitboxesRef.current) {
      const dist = Math.hypot(x - hb.x, y - hb.y);
      if (dist <= hb.r) {
        onAcknowledgeHazard(hb.id);
        return;
      }
    }
    // Convenience: clicking windscreen when a hazard is visible acknowledges the closest unspotted hazard
    const firstActive = snapshot.activeHazards.find((h) => !h.acknowledged && !h.missed);
    if (firstActive && snapshot.drawerTab === null) {
      onAcknowledgeHazard(firstActive.id);
    }
  };

  const headsDown = snapshot.drawerTab !== null;
  const tunneling = headsDown && snapshot.headsDownDurationSec >= 6.0;
  const isVisualAlt = snapshot.altitudeMode === 'visual';
  const criticalAlt = isVisualAlt ? snapshot.altitudeFt < 325 : snapshot.altitudeFt < 350;
  const activeDenial =
    snapshot.visualDenial?.active && !snapshot.visualDenial.resolvedByFallback
      ? snapshot.visualDenial
      : null;

  return (
    <section
      aria-label="Live Forward Windscreen"
      className="relative w-full h-full min-h-[210px] bg-[#0B0E11] overflow-hidden border-b border-[#26313E] select-none"
    >
      <canvas
        ref={canvasRef}
        id="windscreen-canvas"
        onClick={handleCanvasClick}
        className={`w-full h-full block windscreen-blur-transition cursor-crosshair ${
          headsDown ? 'windscreen-heads-down' : ''
        }`}
      />

      {/* GPWS / Instructor Low Altitude Warning */}
      {!headsDown && criticalAlt && (
        <div
          id="gpws-warning"
          className="absolute top-14 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded bg-[#EF4444]/90 border border-[#FCA5A5] font-mono text-xs font-bold tracking-[0.1em] text-white critical-strobe pointer-events-none flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4" />
          {isVisualAlt
            ? 'INSTRUCTOR: TOO LOW — COW LEGS / GROUND RUSH! PULL UP [W]'
            : `LOW ALTITUDE (${Math.round(snapshot.altitudeFt)}') — PULL UP [W]`}
        </div>
      )}

      {/* Visual Denial Status Pill */}
      {!headsDown && activeDenial && (
        <div
          id="visual-denial-badge"
          className="absolute top-12 right-3 px-2.5 py-1 rounded bg-[#0B0E11]/88 border border-[#F59E0B]/80 font-mono text-[10.5px] font-semibold text-[#FCD34D] flex items-center gap-1.5 pointer-events-none"
        >
          <EyeOff className="w-3.5 h-3.5" />
          {activeDenial.kind === 'glare' ? 'SUN GLARE' : 'WEATHER HAZE'} —{' '}
          {activeDenial.target === 'gsCheck' ? 'GS CHK OBSCURED' : 'TP SMALL OBSCURED'}
        </div>
      )}

      {/* Active Hazard Quick Button (accessible mirror for keyboard/screen-reader users) */}
      {!headsDown &&
        snapshot.activeHazards
          .filter((h) => !h.acknowledged && !h.missed)
          .slice(0, 1)
          .map((hz) => (
            <button
              key={hz.id}
              id="btn-ack-hazard"
              type="button"
              onClick={() => onAcknowledgeHazard(hz.id)}
              className="absolute bottom-9 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-[#EF4444] text-white font-mono text-[11px] font-bold tracking-[0.06em] border border-[#FCA5A5] hazard-pulse cursor-pointer flex items-center gap-1.5 shadow-lg"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              SPOT &amp; AVOID: {hz.label}
            </button>
          ))}

      {/* 126.7 MHz Radio Transcript Banner (always readable when muted) */}
      {snapshot.radioBanner && (
        <div
          id="radio-transcript-banner"
          className={`absolute top-12 left-3 max-w-[360px] rounded px-3 py-2 border backdrop-blur-sm pointer-events-none ${
            snapshot.radioBanner.isFactor
              ? 'bg-[#2A1D09]/92 border-[#F59E0B] text-[#FDE68A]'
              : 'bg-[#121820]/90 border-[#3B4B5F] text-[#E2E8F0]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold tracking-[0.08em]">
            <span className="inline-flex items-center gap-1">
              <Radio className="w-3 h-3" />
              126.7 MHz · {snapshot.radioBanner.callsign}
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
          <p className="text-[11.5px] leading-snug mt-0.5">{snapshot.radioBanner.message}</p>
        </div>
      )}

      {/* Transient Alert Banner */}
      {!headsDown && snapshot.alertBanner && !criticalAlt && (
        <div
          id="sim-alert-banner"
          className={`absolute bottom-2.5 left-1/2 -translate-x-1/2 max-w-[92%] truncate px-3 py-1 rounded font-mono text-[11px] font-semibold border pointer-events-none ${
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
          className={`absolute bottom-9 right-3 px-2.5 py-1 rounded font-mono text-[10.5px] border flex items-center gap-1.5 pointer-events-none ${
            snapshot.voiceListening
              ? 'bg-[#0C2B22]/92 border-[#10B981] text-[#6EE7B7]'
              : 'bg-[#121820]/88 border-[#334155] text-[#94A3B8]'
          }`}
        >
          <Mic className={`w-3 h-3 ${snapshot.voiceListening ? 'hazard-pulse' : ''}`} />
          <span className="max-w-[200px] truncate">
            {snapshot.voiceListening
              ? snapshot.lastVoiceTranscript || 'LISTENING...'
              : snapshot.lastVoiceTranscript}
          </span>
        </div>
      )}

      {/* Heads-Down Ergonomic Penalty Overlay */}
      {headsDown && (
        <div
          id="heads-down-overlay"
          className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none bg-[#0B0E11]/35"
        >
          <div
            className={`px-5 py-2.5 rounded border-2 font-mono text-center shadow-xl ${
              tunneling
                ? 'bg-[#3B1215]/95 border-[#EF4444] text-[#FCA5A5]'
                : 'bg-[#2B1F0B]/95 border-[#F59E0B] text-[#FDE68A]'
            }`}
          >
            <div className="text-sm font-bold tracking-[0.12em]">
              HEADS DOWN — 2× DRIFT ACTIVE
            </div>
            <div className="text-xs tabular-nums mt-0.5">
              {snapshot.headsDownDurationSec.toFixed(1)}s continuous ·{' '}
              {tunneling ? 'TUNNELING PENALTY (>6s)' : 'Glance 2–4s then [ESC] Eyes Up'}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
