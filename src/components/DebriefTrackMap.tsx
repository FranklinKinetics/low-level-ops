import { useMemo } from 'react';
import { destinationPoint, formatSmmTime } from '../engine/geo';
import {
  buildRouteMapFeatures,
  CYMJ_AIRSPACE,
  MAG_VAR_LABEL,
} from '../engine/mapFeatures';
import { buildLegSpotHeights, buildLegTowers } from '../engine/routes';
import type { DebriefReport, GeoPoint } from '../engine/types';

interface DebriefTrackMapProps {
  report: DebriefReport;
}

const SVG_W = 860;
const SVG_H = 440;
const PAD = 38;

function projectMercator(pt: GeoPoint) {
  const x = (pt.lng + 180) / 360;
  const sinLat = Math.sin((pt.lat * Math.PI) / 180);
  const clamped = Math.max(-0.9999, Math.min(0.9999, sinLat));
  const y = 0.5 - Math.log((1 + clamped) / (1 - clamped)) / (4 * Math.PI);
  return { x, y };
}

function formatDegMin(deg: number, posHem: string, negHem: string): string {
  const hem = deg >= 0 ? posHem : negHem;
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const m = Math.round((abs - d) * 60);
  return `${d}°${String(m).padStart(2, '0')}'${hem}`;
}

/**
 * Lightweight, instant-render Canadian VNC After-Action Track Comparison Map.
 * Compares the aircraft's actual flown lat/lng track (color-coded by cross-track
 * and altitude discipline) against the ideal IP -> GS1 -> TP1 -> GS2 -> TP2 track.
 */
export function DebriefTrackMap({ report }: DebriefTrackMapProps) {
  const route = report.route;
  const leg1 = route.legs[0];
  const leg2 = route.legs[1];

  const data = useMemo(() => {
    const features = buildRouteMapFeatures(route);
    const spotHeights = [...buildLegSpotHeights(leg1), ...buildLegSpotHeights(leg2)];
    const towers = [...buildLegTowers(leg1), ...buildLegTowers(leg2)];

    // Gather bounding box covering route legs, flanking features, AND actual flown telemetry
    const samplePts: GeoPoint[] = [
      leg1.startPoint,
      leg1.gsPoint,
      leg1.endPoint,
      leg2.gsPoint,
      leg2.endPoint,
    ];
    for (const s of report.telemetry) {
      if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) {
        samplePts.push({ lat: s.lat, lng: s.lng });
      }
    }
    for (const tw of features.towns) samplePts.push(tw.center);
    for (const lk of features.lakes) samplePts.push(lk.center);

    let minLat = Math.min(...samplePts.map((g) => g.lat)) - 0.035;
    let maxLat = Math.max(...samplePts.map((g) => g.lat)) + 0.035;
    let minLng = Math.min(...samplePts.map((g) => g.lng)) - 0.055;
    let maxLng = Math.max(...samplePts.map((g) => g.lng)) + 0.055;

    const mMin = projectMercator({ lat: maxLat, lng: minLng });
    const mMax = projectMercator({ lat: minLat, lng: maxLng });
    const spanX = Math.max(1e-6, mMax.x - mMin.x);
    const spanY = Math.max(1e-6, mMax.y - mMin.y);

    const drawW = SVG_W - PAD * 2;
    const drawH = SVG_H - PAD * 2;
    const scale = Math.min(drawW / spanX, drawH / spanY);
    const offsetX = PAD + (drawW - spanX * scale) / 2;
    const offsetY = PAD + (drawH - spanY * scale) / 2;

    const p = (pt: GeoPoint) => {
      const m = projectMercator(pt);
      return {
        x: offsetX + (m.x - mMin.x) * scale,
        y: offsetY + (m.y - mMin.y) * scale,
      };
    };

    const polyStr = (pts: GeoPoint[]) =>
      pts
        .map((gp) => {
          const sp = p(gp);
          return `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
        })
        .join(' ');

    const linePath = (pts: GeoPoint[]) =>
      pts
        .map((gp, i) => {
          const sp = p(gp);
          return `${i === 0 ? 'M' : 'L'} ${sp.x.toFixed(1)} ${sp.y.toFixed(1)}`;
        })
        .join(' ');

    // Build 5' graticule ticks
    const stepDeg = 5 / 60;
    const gratLats: number[] = [];
    const gratLngs: number[] = [];
    const latStart = Math.floor((minLat - 0.05) / stepDeg) * stepDeg;
    const latEnd = Math.ceil((maxLat + 0.05) / stepDeg) * stepDeg;
    const lngStart = Math.floor((minLng - 0.08) / stepDeg) * stepDeg;
    const lngEnd = Math.ceil((maxLng + 0.08) / stepDeg) * stepDeg;
    for (let lat = latStart; lat <= latEnd + 1e-6; lat += stepDeg) {
      if (lat >= minLat - 0.02 && lat <= maxLat + 0.02) gratLats.push(lat);
    }
    for (let lng = lngStart; lng <= lngEnd + 1e-6; lng += stepDeg) {
      if (lng >= minLng - 0.02 && lng <= maxLng + 0.02) gratLngs.push(lng);
    }

    // Build ±0.5 NM ideal corridor width in SVG pixels
    const sampleNmA = p(leg1.startPoint);
    const sampleNmB = p(destinationPoint(leg1.startPoint, (leg1.plannedTrackDeg + 90) % 360, 0.5));
    const halfCorridorPx = Math.max(4, Math.hypot(sampleNmB.x - sampleNmA.x, sampleNmB.y - sampleNmA.y));

    // Pre-compute railroad cross-ties
    const railTies: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (const rr of features.railroads) {
      const sPts = rr.points.map((gp) => p(gp));
      let acc = 0;
      for (let i = 1; i < sPts.length; i++) {
        const a = sPts[i - 1];
        const b = sPts[i];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.5) continue;
        const nx = -(b.y - a.y) / len;
        const ny = (b.x - a.x) / len;
        let d = 14 - acc;
        while (d <= len) {
          const f = d / len;
          const tx = a.x + (b.x - a.x) * f;
          const ty = a.y + (b.y - a.y) * f;
          railTies.push({
            x1: tx - nx * 2.8,
            y1: ty - ny * 2.8,
            x2: tx + nx * 2.8,
            y2: ty + ny * 2.8,
          });
          d += 14;
        }
        acc = (acc + len) % 14;
      }
    }

    // CYMJ Class D control zone circle
    const czPts: GeoPoint[] = [];
    for (let a = 0; a < 360; a += 10) {
      czPts.push(destinationPoint(CYMJ_AIRSPACE.center, a, CYMJ_AIRSPACE.radiusNm));
    }

    // Actual flown track colored segments
    const flownSamples = report.telemetry.filter(
      (s) => Number.isFinite(s.lat) && Number.isFinite(s.lng),
    );
    const segments: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
    }> = [];
    const arrows: Array<{ x: number; y: number; angleDeg: number; color: string }> = [];

    for (let i = 1; i < flownSamples.length; i++) {
      const prev = flownSamples[i - 1];
      const cur = flownSamples[i];
      const a = p({ lat: prev.lat, lng: prev.lng });
      const b = p({ lat: cur.lat, lng: cur.lng });
      const absXtk = Math.abs(cur.crossTrackNm ?? 0);
      const color =
        absXtk > 0.75 || cur.inCriticalAltitude
          ? '#dc2626'
          : absXtk > 0.35 || cur.inAltitudeExcursion
            ? '#d97706'
            : '#0284c7';
      segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, color });

      if (i % 18 === 0) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.hypot(dx, dy) > 1.2) {
          arrows.push({
            x: b.x,
            y: b.y,
            angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
            color,
          });
        }
      }
    }

    const maxTerrFt = Math.max(leg1.terrainElevation.maxFt, leg2.terrainElevation.maxFt);
    const maxTowerFt = Math.max(...towers.map((t) => t.mslTopFt));
    const mefHundreds = Math.ceil((Math.max(maxTerrFt + 300, maxTowerFt) + 100) / 100);

    return {
      features,
      spotHeights,
      towers,
      p,
      polyStr,
      linePath,
      gratLats,
      gratLngs,
      minLat,
      maxLat,
      minLng,
      maxLng,
      halfCorridorPx,
      railTies,
      czPts,
      flownSamples,
      segments,
      arrows,
      mefMaj: String(Math.floor(mefHundreds / 10)),
      mefMin: String(mefHundreds % 10),
    };
  }, [report, route, leg1, leg2]);

  const ip = data.p(leg1.startPoint);
  const tp1 = data.p(leg1.endPoint);
  const tp2 = data.p(leg2.endPoint);
  const gs1 = data.p(leg1.gsPoint);
  const gs2 = data.p(leg2.gsPoint);
  const startFlown = data.flownSamples.length > 0 ? data.p(data.flownSamples[0]) : null;
  const endFlown =
    data.flownSamples.length > 0
      ? data.p(data.flownSamples[data.flownSamples.length - 1])
      : null;

  return (
    <section
      id="debrief-track-map"
      className="avionics-panel rounded-md overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-4 py-2.5 border-b border-[#26313E] bg-[#0E1318] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-xs font-bold tracking-[0.12em] text-[#EDF2F7]">
            AFTER-ACTION TRACK COMPARISON (CANADIAN VNC)
          </h2>
          <p className="font-mono text-[10px] text-[#94A3B8] mt-0.5">
            {route.name} · Ideal track vs. actual flown ground track
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] tabular-nums">
          <span className="px-2 py-0.5 rounded bg-[#141A21] border border-[#26313E] text-[#CBD5E1]">
            Max XTK <strong className="text-[#EDF2F7]">{report.trackStats.maxCrossTrackNm.toFixed(2)} NM</strong>
          </span>
          <span className="px-2 py-0.5 rounded bg-[#141A21] border border-[#26313E] text-[#CBD5E1]">
            Avg XTK <strong className="text-[#EDF2F7]">{report.trackStats.avgCrossTrackNm.toFixed(2)} NM</strong>
          </span>
          <span className="px-2 py-0.5 rounded bg-[#0C2B22] border border-[#10B981]/60 text-[#A7F3D0]">
            On-Corridor (≤0.5 NM) <strong>{report.trackStats.onCorridorPct}%</strong>
          </span>
        </div>
      </div>

      {/* Canadian VNC SVG Track Map */}
      <div className="p-3 bg-[#0B0E11]">
        <div className="rounded border-2 border-[#c9bba0]/80 overflow-hidden bg-[#eef1df] shadow-inner">
          <svg
            id="debrief-track-svg"
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="w-full h-auto block"
            role="img"
            aria-label="Canadian VNC track comparison map showing ideal route and actual flown aircraft track"
          >
            <defs>
              <clipPath id="vnc-debrief-clip">
                <rect x="0" y="0" width={SVG_W} height={SVG_H} />
              </clipPath>
            </defs>

            {/* Prairie Ivory Chart Background */}
            <rect x="0" y="0" width={SVG_W} height={SVG_H} fill="#eef1df" />

            <g clipPath="url(#vnc-debrief-clip)">
              {/* 5' Lat/Lng Graticule + Edge Labels */}
              {data.gratLats.map((lat) => {
                const a = data.p({ lat, lng: data.minLng - 0.5 });
                const b = data.p({ lat, lng: data.maxLng + 0.5 });
                return (
                  <g key={`lat-${lat.toFixed(4)}`}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="rgba(100,116,139,0.34)"
                      strokeWidth="0.8"
                    />
                    {a.y > 14 && a.y < SVG_H - 14 && (
                      <text
                        x="6"
                        y={a.y - 3}
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="8.5"
                        fontWeight="700"
                        fill="#475569"
                      >
                        {formatDegMin(lat, 'N', 'S')}
                      </text>
                    )}
                  </g>
                );
              })}
              {data.gratLngs.map((lng) => {
                const a = data.p({ lat: data.minLat - 0.5, lng });
                const b = data.p({ lat: data.maxLat + 0.5, lng });
                return (
                  <g key={`lng-${lng.toFixed(4)}`}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="rgba(100,116,139,0.34)"
                      strokeWidth="0.8"
                    />
                    {a.x > 40 && a.x < SVG_W - 40 && (
                      <text
                        x={a.x + 3}
                        y={SVG_H - 6}
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="8.5"
                        fontWeight="700"
                        fill="#475569"
                        stroke="rgba(238,241,223,0.92)"
                        strokeWidth="2.8"
                        paintOrder="stroke"
                      >
                        {formatDegMin(lng, 'E', 'W')}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Lakes */}
              {data.features.lakes.map((lk) => {
                const lc = data.p(lk.center);
                return (
                  <g key={lk.id}>
                    <polygon
                      points={data.polyStr(lk.polygon)}
                      fill="#bae6fd"
                      stroke="#0284c7"
                      strokeWidth="1.2"
                      strokeLinejoin="round"
                    />
                    <text
                      x={lc.x}
                      y={lk.id.endsWith('tp-lake') ? lc.y - 16 : lc.y}
                      textAnchor="middle"
                      fontFamily="sans-serif"
                      fontStyle="italic"
                      fontSize="8"
                      fontWeight="700"
                      fill="#0369a1"
                      stroke="rgba(238,241,223,0.92)"
                      strokeWidth="2.6"
                      paintOrder="stroke"
                    >
                      {lk.label}
                    </text>
                  </g>
                );
              })}

              {/* Rivers */}
              {data.features.rivers.map((rv) => (
                <g key={rv.id}>
                  <path
                    d={data.linePath(rv.points)}
                    fill="none"
                    stroke="#0284c7"
                    strokeWidth={rv.widthM > 70 ? 4.4 : 3.0}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={data.linePath(rv.points)}
                    fill="none"
                    stroke="#7dd3fc"
                    strokeWidth={rv.widthM > 70 ? 2.1 : 1.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              ))}

              {/* Yellow Canadian VNC Towns */}
              {data.features.towns.map((tw) => {
                const tc = data.p(tw.center);
                return (
                  <g key={tw.id}>
                    <polygon
                      points={data.polyStr(tw.polygon)}
                      fill="#fde047"
                      stroke="#a16207"
                      strokeWidth="1.1"
                      strokeLinejoin="round"
                    />
                    <text
                      x={tc.x}
                      y={tc.y + 2.5}
                      textAnchor="middle"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize={tw.size === 'town' ? '8' : '6.8'}
                      fontWeight="800"
                      fill="#422006"
                      stroke="rgba(253,224,71,0.92)"
                      strokeWidth="2.2"
                      paintOrder="stroke"
                    >
                      {tw.name}
                    </text>
                  </g>
                );
              })}

              {/* Highways & Roads */}
              {data.features.roads.map((rd) => {
                const d = data.linePath(rd.points);
                const lblPt =
                  rd.label && rd.points.length >= 2
                    ? data.p(rd.points[Math.floor(rd.points.length * 0.25)])
                    : null;
                return (
                  <g key={rd.id}>
                    {rd.kind === 'divided' ? (
                      <>
                        <path d={d} fill="none" stroke="#991b1b" strokeWidth="4.4" strokeLinecap="round" />
                        <path d={d} fill="none" stroke="#fef2f2" strokeWidth="1.1" strokeLinecap="round" />
                      </>
                    ) : rd.kind === 'highway' ? (
                      <path d={d} fill="none" stroke="#b91c1c" strokeWidth="2.1" strokeLinecap="round" />
                    ) : (
                      <path d={d} fill="none" stroke="#78716c" strokeWidth="1.0" strokeLinecap="round" />
                    )}
                    {lblPt && rd.label && (
                      <text
                        x={lblPt.x}
                        y={lblPt.y - 4}
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="7"
                        fontWeight="800"
                        fill="#991b1b"
                        stroke="rgba(238,241,223,0.9)"
                        strokeWidth="2.4"
                        paintOrder="stroke"
                      >
                        {rd.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Railroads with cross-ties */}
              {data.features.railroads.map((rr) => (
                <path
                  key={rr.id}
                  d={data.linePath(rr.points)}
                  fill="none"
                  stroke="#1f2937"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              ))}
              {data.railTies.map((t, idx) => (
                <line
                  key={`tie-${idx}`}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke="#1f2937"
                  strokeWidth="0.9"
                />
              ))}

              {/* CYMJ Class D Control Zone */}
              <polygon
                points={data.polyStr(data.czPts)}
                fill="rgba(29,78,216,0.06)"
                stroke="#1d4ed8"
                strokeWidth="1.6"
                strokeDasharray="7 4"
              />
              {(() => {
                const c = data.p(CYMJ_AIRSPACE.center);
                return (
                  <g>
                    <line x1={c.x - 4} y1={c.y - 4} x2={c.x + 4} y2={c.y + 4} stroke="#1d4ed8" strokeWidth="1.8" />
                    <line x1={c.x - 4} y1={c.y + 4} x2={c.x + 4} y2={c.y - 4} stroke="#1d4ed8" strokeWidth="1.8" />
                    <text
                      x={c.x}
                      y={c.y - 10}
                      textAnchor="middle"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="7"
                      fontWeight="800"
                      fill="#1e3a8a"
                      stroke="rgba(238,241,223,0.9)"
                      strokeWidth="2.4"
                      paintOrder="stroke"
                    >
                      {CYMJ_AIRSPACE.label}
                    </text>
                  </g>
                );
              })()}

              {/* Isogonic Magnetic Variation Line */}
              <line
                x1={SVG_W * 0.42}
                y1={0}
                x2={SVG_W * 0.56}
                y2={SVG_H}
                stroke="rgba(162,28,175,0.4)"
                strokeWidth="1.2"
                strokeDasharray="9 5"
              />
              <text
                x={SVG_W * 0.5 + 8}
                y={22}
                fontFamily="JetBrains Mono, monospace"
                fontSize="8"
                fontWeight="800"
                fill="#86198f"
              >
                {MAG_VAR_LABEL}
              </text>

              {/* Translucent Blue MEF Figure */}
              <text
                x={SVG_W - 64}
                y={46}
                fontFamily="sans-serif"
                fontWeight="800"
                fill="rgba(29,78,216,0.34)"
              >
                <tspan fontSize="30">{data.mefMaj}</tspan>
                <tspan fontSize="17" dy="-11">
                  {data.mefMin}
                </tspan>
              </text>

              {/* Spot Elevations */}
              {data.spotHeights.map((sh) => {
                const pt = data.p(sh.point);
                return (
                  <g key={sh.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={sh.isPeak ? 2.6 : 2.0}
                      fill={sh.isPeak ? '#7c2d12' : '#111827'}
                      stroke="#fff"
                      strokeWidth="1"
                    />
                    <text
                      x={pt.x + 4.5}
                      y={pt.y + 3}
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8"
                      fontWeight="700"
                      fill={sh.isPeak ? '#7c2d12' : '#0f172a'}
                      stroke="rgba(255,255,255,0.9)"
                      strokeWidth="2.4"
                      paintOrder="stroke"
                    >
                      {sh.elevationFt}
                    </text>
                  </g>
                );
              })}

              {/* Red ^ Charted Towers */}
              {data.towers.map((tw) => {
                const pt = data.p(tw.point);
                const d = `M ${pt.x - 5.5} ${pt.y + 4.5} L ${pt.x} ${pt.y - 6.5} L ${pt.x + 5.5} ${pt.y + 4.5}`;
                return (
                  <g key={tw.id}>
                    <path d={d} fill="none" stroke="rgba(255,255,255,0.92)" strokeWidth="4" />
                    <path d={d} fill="none" stroke="#dc2626" strokeWidth="2.0" />
                    <circle cx={pt.x} cy={pt.y + 2.8} r="1.3" fill="#dc2626" />
                  </g>
                );
              })}

              {/* ±0.5 NM Ideal Corridor Shading */}
              <path
                d={`M ${ip.x} ${ip.y} L ${tp1.x} ${tp1.y} L ${tp2.x} ${tp2.y}`}
                fill="none"
                stroke="rgba(16,185,129,0.16)"
                strokeWidth={data.halfCorridorPx * 2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Ideal Track Centerline */}
              <path
                d={`M ${ip.x} ${ip.y} L ${tp1.x} ${tp1.y} L ${tp2.x} ${tp2.y}`}
                fill="none"
                stroke="rgba(255,255,255,0.92)"
                strokeWidth="5.2"
                strokeDasharray="9 6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={`M ${ip.x} ${ip.y} L ${tp1.x} ${tp1.y} L ${tp2.x} ${tp2.y}`}
                fill="none"
                stroke="#0f766e"
                strokeWidth="2.6"
                strokeDasharray="9 6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Actual Flown Aircraft Track (Color-coded by XTK & Alt Discipline) */}
              {data.segments.map((seg, i) => (
                <line
                  key={`seg-${i}`}
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  stroke={seg.color}
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
              ))}
              {data.arrows.map((ar, i) => (
                <g
                  key={`arr-${i}`}
                  transform={`translate(${ar.x.toFixed(1)}, ${ar.y.toFixed(1)}) rotate(${ar.angleDeg.toFixed(1)})`}
                >
                  <polygon points="5,0 -4,-3.5 -2,0 -4,3.5" fill={ar.color} stroke="#ffffff" strokeWidth="0.7" />
                </g>
              ))}

              {/* Hollow Waypoints (IP, TP1, TP2) & GS Diamonds */}
              <rect x={ip.x - 7.5} y={ip.y - 7.5} width="15" height="15" fill="rgba(255,255,255,0.7)" stroke="#111827" strokeWidth="2.2" />
              <circle cx={tp1.x} cy={tp1.y} r="8.5" fill="rgba(255,255,255,0.7)" stroke="#111827" strokeWidth="2.2" />
              <polygon
                points={`${tp2.x},${tp2.y - 10} ${tp2.x + 8.6},${tp2.y + 5.5} ${tp2.x - 8.6},${tp2.y + 5.5}`}
                fill="rgba(255,255,255,0.7)"
                stroke="#111827"
                strokeWidth="2.2"
              />
              {[
                { pt: gs1, label: 'GS1' },
                { pt: gs2, label: 'GS2' },
              ].map(({ pt, label }) => (
                <g key={label}>
                  <polygon
                    points={`${pt.x},${pt.y - 5} ${pt.x + 5},${pt.y} ${pt.x},${pt.y + 5} ${pt.x - 5},${pt.y}`}
                    fill="#ffffff"
                    stroke="#0284c7"
                    strokeWidth="2"
                  />
                  <text
                    x={pt.x + 7}
                    y={pt.y + 3}
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="8"
                    fontWeight="800"
                    fill="#0369a1"
                    stroke="rgba(255,255,255,0.92)"
                    strokeWidth="2.6"
                    paintOrder="stroke"
                  >
                    {label}
                  </text>
                </g>
              ))}

              {/* Waypoint Labels */}
              <text
                x={ip.x + 11}
                y={ip.y + 4}
                fontFamily="JetBrains Mono, monospace"
                fontSize="9"
                fontWeight="800"
                fill="#111827"
                stroke="rgba(255,255,255,0.94)"
                strokeWidth="3"
                paintOrder="stroke"
              >
                IP 00+00
              </text>
              <text
                x={tp1.x + 12}
                y={tp1.y + 4}
                fontFamily="JetBrains Mono, monospace"
                fontSize="9"
                fontWeight="800"
                fill="#111827"
                stroke="rgba(255,255,255,0.94)"
                strokeWidth="3"
                paintOrder="stroke"
              >
                TP1 {formatSmmTime(leg1.durationSec)}
              </text>
              <text
                x={tp2.x}
                y={tp2.y + 19}
                textAnchor="middle"
                fontFamily="JetBrains Mono, monospace"
                fontSize="9"
                fontWeight="800"
                fill="#111827"
                stroke="rgba(255,255,255,0.94)"
                strokeWidth="3"
                paintOrder="stroke"
              >
                TP2 {formatSmmTime(leg1.durationSec + leg2.durationSec)}
              </text>

              {/* Flown Start & End Markers */}
              {startFlown && (
                <circle cx={startFlown.x} cy={startFlown.y} r="4.5" fill="#10b981" stroke="#064e3b" strokeWidth="1.5" />
              )}
              {endFlown && (
                <g>
                  <circle cx={endFlown.x} cy={endFlown.y} r="6.5" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.2" />
                  <circle cx={endFlown.x} cy={endFlown.y} r="2.2" fill="#f8fafc" />
                </g>
              )}

              {/* True North Compass Arrow */}
              <g transform={`translate(${SVG_W - 26}, ${SVG_H - 36})`}>
                <circle cx="0" cy="0" r="14" fill="rgba(11,14,17,0.85)" stroke="#94a3b8" strokeWidth="1.2" />
                <polygon points="0,-10 3.5,2 0,-1 -3.5,2" fill="#ef4444" />
                <text x="0" y="9" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="8" fontWeight="800" fill="#edf2f7">
                  N
                </text>
              </g>
            </g>
          </svg>
        </div>

        {/* Legend */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[10px] text-[#94A3B8]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-5 h-0.5 border-t-2 border-dashed border-[#0f766e]" />
            Ideal Track (±0.5 NM corridor)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-1 rounded bg-[#0284c7]" />
            Actual (≤0.35 NM)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-1 rounded bg-[#d97706]" />
            Drift (0.35–0.75 NM / Alt Exc)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-1 rounded bg-[#dc2626]" />
            Off-Track (&gt;0.75 NM / Low Alt)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 bg-[#fde047] border border-[#a16207]" />
            Town
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-3 h-0.5 bg-[#b91c1c]" />
            Hwy
          </span>
          <span>╪ Rail</span>
          <span className="text-[#ef4444] font-bold">^ Tower</span>
        </div>
      </div>
    </section>
  );
}
