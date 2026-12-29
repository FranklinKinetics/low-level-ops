import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Compass, Eye, Layers, Lock } from 'lucide-react';
import { buildLegTickPoints } from '../engine/geo';
import { buildLegSpotHeights } from '../engine/routes';
import { formatSimTime } from '../engine/ScoringEngine';
import type { FiveTSubItems, NextLegSubItems, SimSnapshot } from '../engine/types';

interface VfrMapSheetProps {
  snapshot: SimSnapshot;
  onClose: () => void;
  onAdvanceFiveT: (item?: keyof FiveTSubItems) => void;
  onAdvanceTp: (item?: 'big' | 'medium' | 'small' | 'fallbackBigMed') => void;
  onAdvanceNextLeg: (item?: keyof NextLegSubItems) => void;
}

function getLegBounds(
  start: { lat: number; lng: number },
  end: { lat: number; lng: number },
  pad = 0.045,
): [[number, number], [number, number]] {
  return [
    [Math.min(start.lng, end.lng) - pad, Math.min(start.lat, end.lat) - pad * 0.8],
    [Math.max(start.lng, end.lng) + pad, Math.max(start.lat, end.lat) + pad * 0.8],
  ];
}

export function VfrMapSheet({
  snapshot,
  onClose,
  onAdvanceFiveT,
  onAdvanceTp,
  onAdvanceNextLeg,
}: VfrMapSheetProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const northArrowRef = useRef<HTMLDivElement | null>(null);
  const [layerMode, setLayerMode] = useState<'topo' | 'sat'>('topo');
  const [orientation, setOrientation] = useState<'track-up' | 'north-up'>('track-up');
  const [mobileTab, setMobileTab] = useState<'map' | 'card'>('map');
  const [mapError, setMapError] = useState(false);

  const visible = snapshot.focusZone === 'map';
  const locked = snapshot.kneeboardLockedRemainingSec > 0;
  const currentLeg = snapshot.route.legs[snapshot.legNumber - 1];
  const leg1 = snapshot.route.legs[0];
  const leg2 = snapshot.route.legs[1];
  const tpDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'tpSmall';
  const targetBearing = orientation === 'track-up' ? currentLeg.plannedTrackDeg : 0;

  useEffect(() => {
    if (!visible || locked || !mapElRef.current) return;

    let map: maplibregl.Map | null = null;
    try {
      const centerLat = (currentLeg.startPoint.lat + currentLeg.endPoint.lat) / 2;
      const centerLng = (currentLeg.startPoint.lng + currentLeg.endPoint.lng) / 2;

      const ticksL1 = buildLegTickPoints(leg1.startPoint, leg1.plannedTrackDeg, leg1.durationSec, leg1.distanceNm);
      const ticksL2 = buildLegTickPoints(leg2.startPoint, leg2.plannedTrackDeg, leg2.durationSec, leg2.distanceNm);
      const spotHeights = [...buildLegSpotHeights(leg1), ...buildLegSpotHeights(leg2)];

      const waypointsList = [
        { label: 'IP', color: '#e11d48', point: leg1.startPoint },
        { label: `GS1: ${leg1.gsCheckpoint.name}`, color: '#0284c7', point: leg1.gsPoint },
        { label: `TP1: ${leg1.turnPoint.name}`, color: '#c026d3', point: leg1.endPoint },
        { label: `GS2: ${leg2.gsCheckpoint.name}`, color: '#0284c7', point: leg2.gsPoint },
        { label: `TP2: ${leg2.turnPoint.name}`, color: '#16a34a', point: leg2.endPoint },
      ];

      const initBearing = orientation === 'track-up' ? currentLeg.plannedTrackDeg : 0;
      const activeBounds = getLegBounds(currentLeg.startPoint, currentLeg.endPoint);

      map = new maplibregl.Map({
        container: mapElRef.current,
        interactive: true,
        attributionControl: false,
        bearing: initBearing,
        bounds: activeBounds,
        fitBoundsOptions: { padding: 36, bearing: initBearing },
        style: {
          version: 8,
          sources: {
            topo: {
              type: 'raster',
              tiles: [
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
              ],
              tileSize: 256,
              maxzoom: 17,
            },
            sat: {
              type: 'raster',
              tiles: [
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              ],
              tileSize: 256,
              maxzoom: 17,
            },
          },
          layers: [
            { id: 'bg', type: 'background', paint: { 'background-color': '#dfd8c8' } },
            {
              id: 'topo-layer',
              type: 'raster',
              source: 'topo',
              layout: { visibility: layerMode === 'topo' ? 'visible' : 'none' },
            },
            {
              id: 'sat-layer',
              type: 'raster',
              source: 'sat',
              layout: { visibility: layerMode === 'sat' ? 'visible' : 'none' },
            },
          ],
        },
        center: [centerLng, centerLat],
        zoom: 10.2,
      });

      // Add crisp HTML label markers
      for (const wp of waypointsList) {
        const el = document.createElement('div');
        el.textContent = wp.label;
        el.style.cssText = `
          font-family: 'JetBrains Mono', monospace;
          font-size: 9px;
          font-weight: 700;
          color: #0f172a;
          background: rgba(255,255,255,0.94);
          border: 1.5px solid ${wp.color};
          border-radius: 3px;
          padding: 1px 4px;
          white-space: nowrap;
          box-shadow: 0 1px 3px rgba(0,0,0,0.3);
          pointer-events: none;
          transform: translateY(-10px);
        `;
        new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([wp.point.lng, wp.point.lat])
          .addTo(map);
      }

      // Add 1:00 / 1:30 / 2:00 timing tick labels
      for (const tk of [...ticksL1, ...ticksL2]) {
        if (tk.sec % 60 !== 0 && tk.sec !== 90) continue;
        const el = document.createElement('div');
        el.textContent = tk.label;
        el.style.cssText = `
          font-family: 'JetBrains Mono', monospace;
          font-size: 8px;
          font-weight: 700;
          color: #9d174d;
          background: rgba(255,255,255,0.9);
          border: 1px solid rgba(190,24,93,0.4);
          border-radius: 2px;
          padding: 0 3px;
          pointer-events: none;
        `;
        new maplibregl.Marker({ element: el, anchor: 'left', offset: [8, 0] })
          .setLngLat([tk.perpEnd.lng, tk.perpEnd.lat])
          .addTo(map);
      }

      // Sync projected SVG vector overlay directly to MapLibre camera (automatically rotates with bearing!)
      const syncOverlay = () => {
        const svg = svgRef.current;
        if (!svg || !map) return;

        if (northArrowRef.current) {
          northArrowRef.current.style.transform = `rotate(${(-map.getBearing()).toFixed(1)}deg)`;
        }

        const p = (pt: { lat: number; lng: number }) => map!.project([pt.lng, pt.lat]);

        const l1s = p(leg1.startPoint);
        const l1e = p(leg1.endPoint);
        const l2s = p(leg2.startPoint);
        const l2e = p(leg2.endPoint);

        const ns = 'http://www.w3.org/2000/svg';
        while (svg.firstChild) svg.removeChild(svg.firstChild);

        const addLine = (x1: number, y1: number, x2: number, y2: number, stroke: string, width: number, dash?: string) => {
          const el = document.createElementNS(ns, 'line');
          el.setAttribute('x1', x1.toFixed(1));
          el.setAttribute('y1', y1.toFixed(1));
          el.setAttribute('x2', x2.toFixed(1));
          el.setAttribute('y2', y2.toFixed(1));
          el.setAttribute('stroke', stroke);
          el.setAttribute('stroke-width', String(width));
          el.setAttribute('stroke-linecap', 'round');
          if (dash) el.setAttribute('stroke-dasharray', dash);
          svg.appendChild(el);
        };

        // White halo casing for contrast on both Topo and Satellite tiles
        addLine(l1s.x, l1s.y, l1e.x, l1e.y, 'rgba(255,255,255,0.85)', 6.5);
        addLine(l2s.x, l2s.y, l2e.x, l2e.y, 'rgba(255,255,255,0.8)', 5.5, '9 7');

        // Magenta VNC-style track lines
        addLine(l1s.x, l1s.y, l1e.x, l1e.y, '#d946ef', 3.5);
        addLine(l2s.x, l2s.y, l2e.x, l2e.y, '#9333ea', 3, '9 7');

        // 30-second perpendicular timing tick marks
        for (const tk of [...ticksL1, ...ticksL2]) {
          const a = p(tk.perpStart);
          const b = p(tk.perpEnd);
          const major = tk.sec % 60 === 0;
          addLine(a.x, a.y, b.x, b.y, 'rgba(255,255,255,0.85)', major ? 4.5 : 3.2);
          addLine(a.x, a.y, b.x, b.y, '#be185d', major ? 2.6 : 1.9);
        }

        // Waypoint circles
        for (const wp of waypointsList) {
          const pt = p(wp.point);
          const c = document.createElementNS(ns, 'circle');
          c.setAttribute('cx', pt.x.toFixed(1));
          c.setAttribute('cy', pt.y.toFixed(1));
          c.setAttribute('r', '6');
          c.setAttribute('fill', wp.color);
          c.setAttribute('stroke', '#ffffff');
          c.setAttribute('stroke-width', '2');
          svg.appendChild(c);
        }

        // VNC Spot Heights (rotate accurately in Track-Up / North-Up while keeping elevation text upright)
        for (const sh of spotHeights) {
          const pt = p(sh.point);
          const dot = document.createElementNS(ns, 'circle');
          dot.setAttribute('cx', pt.x.toFixed(1));
          dot.setAttribute('cy', pt.y.toFixed(1));
          dot.setAttribute('r', sh.isPeak ? '2.8' : '2.2');
          dot.setAttribute('fill', sh.isPeak ? '#7c2d12' : '#111827');
          dot.setAttribute('stroke', '#ffffff');
          dot.setAttribute('stroke-width', '1.4');
          svg.appendChild(dot);

          const txt = document.createElementNS(ns, 'text');
          txt.setAttribute('x', (pt.x + 5).toFixed(1));
          txt.setAttribute('y', (pt.y + 3).toFixed(1));
          txt.setAttribute('font-family', '"JetBrains Mono", monospace');
          txt.setAttribute('font-size', sh.isPeak ? '10' : '9');
          txt.setAttribute('font-weight', sh.isPeak ? '800' : '700');
          txt.setAttribute('fill', sh.isPeak ? '#7c2d12' : '#0f172a');
          txt.setAttribute('stroke', 'rgba(255,255,255,0.94)');
          txt.setAttribute('stroke-width', '3');
          txt.setAttribute('stroke-linejoin', 'round');
          txt.setAttribute('paint-order', 'stroke');
          txt.textContent = String(sh.elevationFt);
          svg.appendChild(txt);
        }
      };

      map.on('render', syncOverlay);
      map.on('resize', syncOverlay);
      syncOverlay();
      mapRef.current = map;
    } catch {
      setMapError(true);
    }

    return () => {
      mapRef.current = null;
      if (map) {
        try {
          map.remove();
        } catch {
          // Ignore
        }
      }
    };
  }, [visible, locked, snapshot.route.id]);

  // Smoothly re-orient map between TRACK-UP (active leg) and NORTH-UP without rebuilding
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    try {
      const activeBounds = getLegBounds(currentLeg.startPoint, currentLeg.endPoint);
      map.fitBounds(activeBounds, {
        padding: 36,
        bearing: targetBearing,
        duration: 320,
      });
    } catch {
      // Ignore transient animation errors
    }
  }, [orientation, currentLeg.legNumber, currentLeg.plannedTrackDeg, targetBearing]);

  // Resize MapLibre when switching mobile tabs back to map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mobileTab !== 'map') return;
    const id = requestAnimationFrame(() => {
      try {
        map.resize();
      } catch {
        // Ignore
      }
    });
    return () => cancelAnimationFrame(id);
  }, [mobileTab]);

  // Toggle topo / sat visibility without rebuilding map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    try {
      map.setLayoutProperty('topo-layer', 'visibility', layerMode === 'topo' ? 'visible' : 'none');
      map.setLayoutProperty('sat-layer', 'visibility', layerMode === 'sat' ? 'visible' : 'none');
    } catch {
      // Ignore
    }
  }, [layerMode]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 top-11 z-30 pointer-events-none">
      <div
        id="vfr-map-sheet"
        className="pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-[60px] w-[94vw] h-[54dvh] max-h-[430px] md:left-auto md:translate-x-0 md:top-3 md:bottom-auto md:right-4 lg:right-6 md:w-[min(56vw,620px)] md:h-[min(56dvh,420px)] rounded-lg border-2 border-[#c9bba0]/80 bg-[#10151B]/95 shadow-[0_18px_48px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden"
      >
        {/* Top Held-Up Chart Header */}
        <div className="shrink-0 h-9 px-2.5 flex items-center justify-between gap-1.5 bg-[#141A21] border-b border-[#26313E]">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold min-w-0">
            <span className="text-[#F59E0B] truncate">VFR MAP</span>
            <span
              className={`tabular-nums hidden sm:inline ${
                snapshot.headsDownDurationSec >= 6 ? 'text-[#EF4444]' : 'text-[#FDE68A]'
              }`}
            >
              {snapshot.headsDownDurationSec.toFixed(1)}s
            </span>
            {/* Mobile MAP / FLOW CARD switch */}
            {!locked && (
              <div className="flex md:hidden items-center rounded border border-[#334155] overflow-hidden ml-1">
                <button
                  type="button"
                  onClick={() => setMobileTab('map')}
                  className={`px-1.5 py-0.5 text-[9px] font-bold cursor-pointer ${
                    mobileTab === 'map' ? 'bg-[#38BDF8] text-[#071119]' : 'bg-[#0B0E11] text-[#94A3B8]'
                  }`}
                >
                  MAP
                </button>
                <button
                  type="button"
                  onClick={() => setMobileTab('card')}
                  className={`px-1.5 py-0.5 text-[9px] font-bold cursor-pointer ${
                    mobileTab === 'card' ? 'bg-[#38BDF8] text-[#071119]' : 'bg-[#0B0E11] text-[#94A3B8]'
                  }`}
                >
                  CARD
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!locked && (
              <>
                <button
                  id="btn-map-orient"
                  type="button"
                  onClick={() =>
                    setOrientation((o) => (o === 'track-up' ? 'north-up' : 'track-up'))
                  }
                  title="Toggle map orientation between direction of travel (Track-Up) and North-Up"
                  className={`avionics-btn px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold flex items-center gap-1 cursor-pointer ${
                    orientation === 'track-up'
                      ? 'text-[#FDE68A] border-[#F59E0B]/70'
                      : 'text-[#CBD5E1] border-[#334155]'
                  }`}
                >
                  <Compass className="w-3 h-3 shrink-0" />
                  {orientation === 'track-up'
                    ? `TRK UP ${String(currentLeg.plannedTrackDeg).padStart(3, '0')}°`
                    : 'NORTH UP 000°'}
                </button>
                <button
                  type="button"
                  onClick={() => setLayerMode((m) => (m === 'topo' ? 'sat' : 'topo'))}
                  className="avionics-btn px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold text-[#38BDF8] flex items-center gap-1 cursor-pointer"
                >
                  <Layers className="w-3 h-3 shrink-0" />
                  {layerMode === 'topo' ? 'SAT' : 'TOPO'}
                </button>
              </>
            )}
            <button
              id="btn-eyes-up"
              type="button"
              onClick={onClose}
              className="px-2 py-0.5 rounded bg-[#10B981]/20 border border-[#10B981] text-[#6EE7B7] font-mono text-[9.5px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline">[ESC]</span> OUT
            </button>
          </div>
        </div>

        {locked ? (
          <div className="flex-1 flex items-center justify-center p-4">
            <div className="max-w-md bg-[#2B1416] border-2 border-[#EF4444] rounded-md p-4 text-center font-mono">
              <Lock className="w-6 h-6 text-[#EF4444] mx-auto mb-1.5" />
              <div className="text-sm font-bold text-[#FCA5A5]">
                VFR MAP LOCKED ({Math.ceil(snapshot.kneeboardLockedRemainingSec)}s)
              </div>
              <p className="text-[11px] text-[#CBD5E1] font-sans mt-1.5 leading-relaxed">
                Leg 1 Next Leg Prep was skipped — recovering chart &amp; flight log. Eyes outside and
                turn toward {String(currentLeg.plannedTrackDeg).padStart(3, '0')}°.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1.25fr_1fr] overflow-hidden">
            {/* Interactive Top-Down Map (NO GPS aircraft dot!) */}
            <div
              className={`relative min-h-[180px] bg-[#dfd8c8] md:border-r border-[#26313E] overflow-hidden ${
                mobileTab === 'map' ? 'block' : 'hidden md:block'
              }`}
            >
              <div ref={mapElRef} id="vfr-map-canvas" className="w-full h-full" />
              {/* Projected SVG Route Overlay (solid Leg 1, dashed Leg 2, 30s timing ticks, waypoint circles) */}
              <svg
                ref={svgRef}
                id="vfr-map-route-svg"
                className="absolute inset-0 w-full h-full pointer-events-none z-[1]"
              />
              {mapError && (
                <div className="absolute inset-0 flex items-center justify-center p-4 bg-[#dfd8c8] text-[#111827] font-mono text-xs text-center z-[2]">
                  Map tiles unavailable offline — use flight card bearings &amp; timing splits on right.
                </div>
              )}

              {/* Direction-of-Travel Top Indicator */}
              <div className="absolute top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-[#0B0E11]/85 border border-[#334155] text-[#FDE68A] font-mono text-[9px] font-bold tracking-[0.06em] whitespace-nowrap pointer-events-none z-[3]">
                {orientation === 'track-up'
                  ? `▲ TRAVEL ${String(currentLeg.plannedTrackDeg).padStart(3, '0')}°`
                  : '▲ NORTH 000°'}
              </div>

              {/* Rotating North Arrow Compass Badge */}
              <div
                id="map-north-arrow"
                className="absolute top-2 right-2 w-8 h-8 rounded-full bg-[#0B0E11]/86 border border-[#94A3B8]/80 flex items-center justify-center shadow pointer-events-none z-[3]"
                title="True North Indicator"
              >
                <div
                  ref={northArrowRef}
                  className="flex flex-col items-center leading-none"
                  style={{ transform: `rotate(${-targetBearing}deg)` }}
                >
                  <span className="text-[7px] text-[#EF4444] -mb-0.5">▲</span>
                  <span className="font-mono text-[8.5px] font-bold text-[#EDF2F7]">N</span>
                </div>
              </div>

              <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0E11]/82 text-[#CBD5E1] font-mono text-[8.5px] pointer-events-none z-[3]">
                NO GPS DOT · • 1865 = SPOT ELEV (MSL)
              </div>
            </div>

            {/* Clipped Paper Kneeboard Flow Card */}
            <div
              className={`overflow-y-auto p-2.5 bg-[#10151B] space-y-2.5 font-mono text-[10.5px] ${
                mobileTab === 'card' ? 'block' : 'hidden md:block'
              }`}
            >
            {/* Active Leg Header */}
            <div className="bg-[#161D26] border border-[#26313E] rounded p-2.5 space-y-1">
              <div className="flex items-center justify-between text-[#38BDF8] font-bold">
                <span>LEG {currentLeg.legNumber}</span>
                <span>
                  {String(currentLeg.plannedTrackDeg).padStart(3, '0')}° · 12 NM ·{' '}
                  {formatSimTime(currentLeg.durationSec)}
                </span>
              </div>
              <div className="text-[#EDF2F7] text-xs">{currentLeg.name}</div>
              <div className="text-[10.5px] text-[#FDE68A]">
                TERR: {currentLeg.terrainElevation.minFt.toLocaleString()}&apos;–
                {currentLeg.terrainElevation.maxFt.toLocaleString()}&apos; MSL (500&apos; ≈{' '}
                {(currentLeg.terrainElevation.minFt + 500).toLocaleString()}&apos;–
                {(currentLeg.terrainElevation.maxFt + 500).toLocaleString()}&apos;)
              </div>
              <div className="text-[10px] text-[#94A3B8]">
                GS CHK: <strong className="text-[#CBD5E1]">{currentLeg.gsCheckpoint.name}</strong> @{' '}
                {formatSimTime(currentLeg.gsCheckpoint.splitSec)}
              </div>
            </div>

            {/* 5T Checklist */}
            <div className="bg-[#161D26] border border-[#26313E] rounded p-2.5">
              <div className="text-[10px] font-bold tracking-[0.1em] text-[#38BDF8] mb-1.5">
                5T CHECK (TAD: {currentLeg.tadFeature.name})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['time', 'Time'],
                    ['turn', 'Turn'],
                    ['track', 'Track/TAD'],
                    ['throttle', 'Throttle'],
                    ['talk', 'Talk 126.7'],
                  ] as Array<[keyof FiveTSubItems, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    id={`btn-5t-${k}`}
                    type="button"
                    onClick={() => onAdvanceFiveT(k)}
                    className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${
                      snapshot.fiveT[k]
                        ? 'border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7]'
                        : 'border-[#334155] bg-[#0B0E11] text-[#CBD5E1]'
                    }`}
                  >
                    {snapshot.fiveT[k] ? '✓ ' : ''}
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* TP Brief (Big → Med → Small) */}
            <div className="bg-[#161D26] border border-[#26313E] rounded p-2.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold tracking-[0.1em] text-[#10B981]">
                  TP{snapshot.legNumber} BRIEF: {currentLeg.turnPoint.name}
                </span>
                <button
                  id="btn-tp-fallback"
                  type="button"
                  disabled={
                    snapshot.gates.tpBrief.status === 'done' ||
                    snapshot.gates.tpBrief.status === 'fallback'
                  }
                  onClick={() => onAdvanceTp('fallbackBigMed')}
                  className={`px-2 py-0.5 rounded border text-[9.5px] font-bold cursor-pointer disabled:opacity-40 ${
                    tpDenial
                      ? 'bg-[#F59E0B] border-[#FDE68A] text-[#0B0E11] hazard-pulse'
                      : 'border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#7DD3FC]'
                  }`}
                >
                  FB: Big+Med
                </button>
              </div>
              <div className="flex flex-col gap-1">
                <button
                  id="btn-tp-big"
                  type="button"
                  onClick={() => onAdvanceTp('big')}
                  className={`text-left px-2 py-1 rounded border text-[10.5px] cursor-pointer flex items-center gap-1.5 ${
                    snapshot.tpBrief.big
                      ? 'border-[#10B981] bg-[#10B981]/15 text-[#6EE7B7]'
                      : 'border-[#334155] bg-[#0B0E11] text-[#CBD5E1]'
                  }`}
                >
                  {snapshot.tpBrief.big && <Check className="w-3 h-3" />}
                  <span><strong>BIG:</strong> {currentLeg.turnPoint.big}</span>
                </button>
                <button
                  id="btn-tp-medium"
                  type="button"
                  onClick={() => onAdvanceTp('medium')}
                  className={`text-left px-2 py-1 rounded border text-[10.5px] cursor-pointer flex items-center gap-1.5 ${
                    snapshot.tpBrief.medium
                      ? 'border-[#10B981] bg-[#10B981]/15 text-[#6EE7B7]'
                      : 'border-[#334155] bg-[#0B0E11] text-[#CBD5E1]'
                  }`}
                >
                  {snapshot.tpBrief.medium && <Check className="w-3 h-3" />}
                  <span><strong>MED:</strong> {currentLeg.turnPoint.medium}</span>
                </button>
                <button
                  id="btn-tp-small"
                  type="button"
                  onClick={() => onAdvanceTp('small')}
                  className={`text-left px-2 py-1 rounded border text-[10.5px] cursor-pointer flex items-center gap-1.5 ${
                    snapshot.tpBrief.small
                      ? 'border-[#10B981] bg-[#10B981]/15 text-[#6EE7B7]'
                      : tpDenial
                        ? 'border-[#EF4444]/60 bg-[#3B1215]/60 text-[#FCA5A5] line-through'
                        : 'border-[#334155] bg-[#0B0E11] text-[#CBD5E1]'
                  }`}
                >
                  {snapshot.tpBrief.small && <Check className="w-3 h-3" />}
                  <span><strong>SMALL:</strong> {currentLeg.turnPoint.small}</span>
                </button>
              </div>
            </div>

            {/* Next Leg Prep */}
            <div className="bg-[#161D26] border border-[#26313E] rounded p-2.5">
              <div className="text-[10px] font-bold tracking-[0.1em] text-[#F59E0B] mb-1.5">
                NEXT LEG PREP (AVOID LEG 2 15s LOCK)
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {(
                  [
                    ['nextTrack', snapshot.legNumber === 1 ? `Track ${String(leg2.plannedTrackDeg).padStart(3, '0')}°` : 'Egress'],
                    ['nextSpeed', 'Speed 240 kt'],
                    ['nextThreats', 'Threats'],
                  ] as Array<[keyof NextLegSubItems, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    id={`btn-next-${k}`}
                    type="button"
                    onClick={() => onAdvanceNextLeg(k)}
                    className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${
                      snapshot.nextLegPrep[k]
                        ? 'border-[#10B981] bg-[#10B981]/20 text-[#6EE7B7]'
                        : 'border-[#334155] bg-[#0B0E11] text-[#CBD5E1]'
                    }`}
                  >
                    {snapshot.nextLegPrep[k] ? '✓ ' : ''}
                    {lbl}
                  </button>
                ))}
              </div>
              <ul className="space-y-1 text-[10.5px] font-sans text-[#CBD5E1]">
                {currentLeg.nextLegThreats.map((thr, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3 h-3 text-[#F59E0B] shrink-0 mt-0.5" />
                    <span>{thr}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 500' AGL Visual Sight Picture Reminder */}
            <div className="bg-[#0B0E11] border border-[#26313E] rounded p-2 text-[10px] font-sans text-[#94A3B8] leading-snug">
              <strong className="font-mono text-[#CBD5E1]">500&apos; VISUAL:</strong>{' '}
              High = tiny cars/dots, no windows · Target = cows (no legs), windows resolve · Low = cow legs, framed panes, fast ground rush.
            </div>
          </div>
          </div>
        )}
      </div>
    </div>
  );
}
