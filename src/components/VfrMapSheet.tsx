import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Compass, Eye, Layers, Lock } from 'lucide-react';
import { buildLegTickPoints, destinationPoint, formatSmmTime } from '../engine/geo';
import {
  buildRouteMapFeatures,
  CYMJ_AIRSPACE,
  MAG_VAR_LABEL,
} from '../engine/mapFeatures';
import { buildLegDogBox, buildLegSpotHeights, buildLegTowers, computeRouteMsaFt } from '../engine/routes';
import type { FiveTSubItems, NextLegSubItems, SimSnapshot } from '../engine/types';

interface VfrMapSheetProps {
  snapshot: SimSnapshot;
  onClose: () => void;
  onSkipMapStudy?: () => void;
  onAdvanceFiveT: (item?: keyof FiveTSubItems) => void;
  onAdvanceTp: (item?: 'big' | 'medium' | 'small' | 'fallbackBigMed') => void;
  onAdvanceNextLeg: (item?: keyof NextLegSubItems) => void;
}

function getLegBounds(
  start: { lat: number; lng: number },
  end: { lat: number; lng: number },
  pad = 0.062,
): [[number, number], [number, number]] {
  return [
    [Math.min(start.lng, end.lng) - pad, Math.min(start.lat, end.lat) - pad * 0.8],
    [Math.max(start.lng, end.lng) + pad, Math.max(start.lat, end.lat) + pad * 0.8],
  ];
}

export function VfrMapSheet({
  snapshot,
  onClose,
  onSkipMapStudy,
  onAdvanceFiveT,
  onAdvanceTp,
  onAdvanceNextLeg,
}: VfrMapSheetProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const northArrowRef = useRef<HTMLDivElement | null>(null);
  const liveStateRef = useRef<{ legNumber: 1 | 2; revisedEtaSec: number | null }>({
    legNumber: snapshot.legNumber,
    revisedEtaSec: snapshot.revisedEtaSec,
  });
  const syncOverlayRef = useRef<(() => void) | null>(null);
  const [layerMode, setLayerMode] = useState<'vnc' | 'sat'>('vnc');
  const layerModeRef = useRef<'vnc' | 'sat'>('vnc');
  const [orientation, setOrientation] = useState<'track-up' | 'north-up'>('track-up');
  const [mobileTab, setMobileTab] = useState<'map' | 'card'>('map');
  const [cardSection, setCardSection] = useState<'fiveT' | 'tp' | 'next'>('fiveT');
  const [mapError, setMapError] = useState(false);

  const visible = snapshot.focusZone === 'map';
  const locked = snapshot.kneeboardLockedRemainingSec > 0;
  const isMapStudy = snapshot.mapStudyRemainingSec > 0;
  const currentLeg = snapshot.route.legs[snapshot.legNumber - 1];
  const leg1 = snapshot.route.legs[0];
  const leg2 = snapshot.route.legs[1];
  const msaFt = computeRouteMsaFt(snapshot.route);
  const dogBoxL1 = buildLegDogBox(leg1, 0, 0, snapshot.route.initialFuelLb);
  const dogBoxL2 = buildLegDogBox(leg2, 1, leg1.durationSec, snapshot.route.initialFuelLb);
  const tpDenial = snapshot.visualDenial?.active && snapshot.visualDenial.target === 'tpSmall';
  const targetBearing = orientation === 'track-up' ? currentLeg.plannedTrackDeg : 0;

  // Keep live timing/leg state synced into SVG overlay without rebuilding MapLibre
  useEffect(() => {
    liveStateRef.current = {
      legNumber: snapshot.legNumber,
      revisedEtaSec: snapshot.revisedEtaSec,
    };
    layerModeRef.current = layerMode;
    syncOverlayRef.current?.();
  }, [snapshot.legNumber, snapshot.revisedEtaSec, layerMode]);

  useEffect(() => {
    if (!visible || locked || !mapElRef.current) return;

    let map: maplibregl.Map | null = null;
    try {
      const centerLat = (currentLeg.startPoint.lat + currentLeg.endPoint.lat) / 2;
      const centerLng = (currentLeg.startPoint.lng + currentLeg.endPoint.lng) / 2;

      const ticksL1 = buildLegTickPoints(leg1.startPoint, leg1.plannedTrackDeg, leg1.durationSec, leg1.distanceNm);
      const ticksL2 = buildLegTickPoints(leg2.startPoint, leg2.plannedTrackDeg, leg2.durationSec, leg2.distanceNm);
      const spotHeights = [...buildLegSpotHeights(leg1), ...buildLegSpotHeights(leg2)];
      const towers = [...buildLegTowers(leg1), ...buildLegTowers(leg2)];
      const features = buildRouteMapFeatures(snapshot.route);
      const maxTerrFt = Math.max(leg1.terrainElevation.maxFt, leg2.terrainElevation.maxFt);
      const maxTowerFt = Math.max(...towers.map((tw) => tw.mslTopFt));
      const mefHundreds = Math.ceil((Math.max(maxTerrFt + 300, maxTowerFt) + 100) / 100);
      const dogBoxes = [
        { leg: leg1, box: dogBoxL1 },
        { leg: leg2, box: dogBoxL2 },
      ];

      const initBearing = orientation === 'track-up' ? currentLeg.plannedTrackDeg : 0;
      const activeBounds = getLegBounds(currentLeg.startPoint, currentLeg.endPoint);

      map = new maplibregl.Map({
        container: mapElRef.current,
        interactive: true,
        attributionControl: false,
        bearing: initBearing,
        bounds: activeBounds,
        fitBoundsOptions: { padding: 42, bearing: initBearing },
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
            { id: 'bg', type: 'background', paint: { 'background-color': '#eef1df' } },
            {
              id: 'topo-layer',
              type: 'raster',
              source: 'topo',
              paint: { 'raster-opacity': 0.24 },
              layout: { visibility: layerMode === 'vnc' ? 'visible' : 'none' },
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

      // Sync projected SVG vector overlay directly to MapLibre camera (automatically rotates with bearing!)
      const syncOverlay = () => {
        const svg = svgRef.current;
        if (!svg || !map) return;

        const { legNumber: activeLegNum, revisedEtaSec } = liveStateRef.current;

        if (northArrowRef.current) {
          northArrowRef.current.style.transform = `rotate(${(-map.getBearing()).toFixed(1)}deg)`;
        }

        const p = (pt: { lat: number; lng: number }) => map!.project([pt.lng, pt.lat]);

        const l1s = p(leg1.startPoint);
        const l1e = p(leg1.endPoint);
        const l2s = p(leg2.startPoint);
        const l2e = p(leg2.endPoint);
        const gs1 = p(leg1.gsPoint);
        const gs2 = p(leg2.gsPoint);

        const ns = 'http://www.w3.org/2000/svg';
        while (svg.firstChild) svg.removeChild(svg.firstChild);

        const makeEl = <K extends keyof SVGElementTagNameMap>(
          tag: K,
          attrs: Record<string, string | number>,
          parent: SVGElement = svg,
        ) => {
          const el = document.createElementNS(ns, tag);
          for (const [k, v] of Object.entries(attrs)) {
            el.setAttribute(k, String(v));
          }
          parent.appendChild(el);
          return el;
        };

        const addLine = (x1: number, y1: number, x2: number, y2: number, stroke: string, width: number, dash?: string) => {
          const attrs: Record<string, string | number> = {
            x1: x1.toFixed(1),
            y1: y1.toFixed(1),
            x2: x2.toFixed(1),
            y2: y2.toFixed(1),
            stroke,
            'stroke-width': width,
            'stroke-linecap': 'round',
          };
          if (dash) attrs['stroke-dasharray'] = dash;
          makeEl('line', attrs);
        };

        // ── Canadian VNC Basemap Layers (drawn underneath SMM route track & dog boxes) ──
        const isVnc = layerModeRef.current === 'vnc';
        const svgW = svg.clientWidth || 340;
        const svgH = svg.clientHeight || 380;

        const ptsToStr = (geoPts: Array<{ lat: number; lng: number }>) =>
          geoPts
            .map((gp) => {
              const sp = p(gp);
              return `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
            })
            .join(' ');

        // 5' Lat/Lng Graticule
        const stepDeg = 5 / 60;
        const allPts = [leg1.startPoint, leg1.endPoint, leg2.endPoint];
        const minLat = Math.floor((Math.min(...allPts.map((g) => g.lat)) - 0.25) / stepDeg) * stepDeg;
        const maxLat = Math.ceil((Math.max(...allPts.map((g) => g.lat)) + 0.25) / stepDeg) * stepDeg;
        const minLng = Math.floor((Math.min(...allPts.map((g) => g.lng)) - 0.35) / stepDeg) * stepDeg;
        const maxLng = Math.ceil((Math.max(...allPts.map((g) => g.lng)) + 0.35) / stepDeg) * stepDeg;
        const gratStroke = isVnc ? 'rgba(100,116,139,0.34)' : 'rgba(255,255,255,0.22)';
        for (let lat = minLat; lat <= maxLat + 1e-6; lat += stepDeg) {
          const a = p({ lat, lng: minLng });
          const b = p({ lat, lng: maxLng });
          addLine(a.x, a.y, b.x, b.y, gratStroke, 0.7);
        }
        for (let lng = minLng; lng <= maxLng + 1e-6; lng += stepDeg) {
          const a = p({ lat: minLat, lng });
          const b = p({ lat: maxLat, lng });
          addLine(a.x, a.y, b.x, b.y, gratStroke, 0.7);
        }

        // VNC Lakes (cyan fill, blue shoreline, italic blue label)
        for (const lk of features.lakes) {
          makeEl('polygon', {
            points: ptsToStr(lk.polygon),
            fill: isVnc ? '#bae6fd' : 'rgba(56,189,248,0.25)',
            stroke: '#0284c7',
            'stroke-width': 1.2,
            'stroke-linejoin': 'round',
          });
          const lc = p(lk.center);
          const lt = makeEl('text', {
            x: lc.x.toFixed(1),
            y: lc.y.toFixed(1),
            'text-anchor': 'middle',
            'font-family': 'sans-serif',
            'font-style': 'italic',
            'font-size': '7.6',
            'font-weight': '700',
            fill: '#0369a1',
            stroke: isVnc ? 'rgba(238,241,223,0.9)' : 'rgba(11,14,17,0.8)',
            'stroke-width': '2.4',
            'paint-order': 'stroke',
          });
          lt.textContent = lk.label;
        }

        // VNC Rivers (hydrographic blue)
        for (const rv of features.rivers) {
          const d = rv.points
            .map((gp, i) => {
              const sp = p(gp);
              return `${i === 0 ? 'M' : 'L'} ${sp.x.toFixed(1)} ${sp.y.toFixed(1)}`;
            })
            .join(' ');
          makeEl('path', {
            d,
            fill: 'none',
            stroke: '#0284c7',
            'stroke-width': rv.widthM > 70 ? 4.2 : 2.9,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            opacity: isVnc ? 0.92 : 0.72,
          });
          makeEl('path', {
            d,
            fill: 'none',
            stroke: '#7dd3fc',
            'stroke-width': rv.widthM > 70 ? 2.1 : 1.4,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            opacity: isVnc ? 0.92 : 0.65,
          });
        }

        // Iconic Canadian VNC Yellow Built-Up Towns & Villages
        for (const tw of features.towns) {
          makeEl('polygon', {
            points: ptsToStr(tw.polygon),
            fill: isVnc ? '#fde047' : 'rgba(253,224,71,0.34)',
            stroke: '#a16207',
            'stroke-width': 1.1,
            'stroke-linejoin': 'round',
          });
          const tc = p(tw.center);
          const tt = makeEl('text', {
            x: tc.x.toFixed(1),
            y: (tc.y + 2.5).toFixed(1),
            'text-anchor': 'middle',
            'font-family': '"JetBrains Mono", monospace',
            'font-size': tw.size === 'town' ? '7.8' : '6.8',
            'font-weight': '800',
            fill: '#422006',
            stroke: isVnc ? 'rgba(253,224,71,0.92)' : 'rgba(11,14,17,0.75)',
            'stroke-width': '2.2',
            'paint-order': 'stroke',
          });
          tt.textContent = tw.name;
        }

        // VNC Highways & Secondary Roads
        for (const rd of features.roads) {
          const d = rd.points
            .map((gp, i) => {
              const sp = p(gp);
              return `${i === 0 ? 'M' : 'L'} ${sp.x.toFixed(1)} ${sp.y.toFixed(1)}`;
            })
            .join(' ');
          if (rd.kind === 'divided') {
            makeEl('path', {
              d,
              fill: 'none',
              stroke: '#991b1b',
              'stroke-width': 4.4,
              'stroke-linecap': 'round',
            });
            makeEl('path', {
              d,
              fill: 'none',
              stroke: '#fef2f2',
              'stroke-width': 1.1,
              'stroke-linecap': 'round',
            });
          } else if (rd.kind === 'highway') {
            makeEl('path', {
              d,
              fill: 'none',
              stroke: '#b91c1c',
              'stroke-width': 2.2,
              'stroke-linecap': 'round',
              opacity: isVnc ? 0.95 : 0.8,
            });
          } else {
            makeEl('path', {
              d,
              fill: 'none',
              stroke: isVnc ? '#78716c' : 'rgba(226,232,240,0.55)',
              'stroke-width': 1.0,
              'stroke-linecap': 'round',
            });
          }
          if (rd.label && rd.points.length >= 2) {
            const mp = p(rd.points[Math.floor(rd.points.length * 0.25)]);
            if (mp.x > 8 && mp.x < svgW - 24 && mp.y > 16 && mp.y < svgH - 16) {
              const rt = makeEl('text', {
                x: mp.x.toFixed(1),
                y: (mp.y - 4).toFixed(1),
                'font-family': '"JetBrains Mono", monospace',
                'font-size': '6.8',
                'font-weight': '800',
                fill: '#991b1b',
                stroke: isVnc ? 'rgba(238,241,223,0.92)' : 'rgba(11,14,17,0.85)',
                'stroke-width': '2.4',
                'paint-order': 'stroke',
              });
              rt.textContent = rd.label;
            }
          }
        }

        // VNC Railroads (black line with perpendicular cross-tie hash marks)
        for (const rr of features.railroads) {
          const sPts = rr.points.map((gp) => p(gp));
          const d = sPts
            .map((sp, i) => `${i === 0 ? 'M' : 'L'} ${sp.x.toFixed(1)} ${sp.y.toFixed(1)}`)
            .join(' ');
          makeEl('path', {
            d,
            fill: 'none',
            stroke: isVnc ? '#1f2937' : '#e2e8f0',
            'stroke-width': 1.15,
            'stroke-linecap': 'round',
          });
          // Cross-ties every ~12px along projected segments
          let acc = 0;
          for (let i = 1; i < sPts.length; i++) {
            const a = sPts[i - 1];
            const b = sPts[i];
            const segLen = Math.hypot(b.x - a.x, b.y - a.y);
            if (segLen < 0.5) continue;
            const nx = -(b.y - a.y) / segLen;
            const ny = (b.x - a.x) / segLen;
            let dist = 12 - acc;
            while (dist <= segLen) {
              const frac = dist / segLen;
              const tx = a.x + (b.x - a.x) * frac;
              const ty = a.y + (b.y - a.y) * frac;
              addLine(tx - nx * 2.6, ty - ny * 2.6, tx + nx * 2.6, ty + ny * 2.6, isVnc ? '#1f2937' : '#e2e8f0', 0.9);
              dist += 12;
            }
            acc = (acc + segLen) % 12;
          }
        }

        // CYMJ Class D Control Zone (5 NM dashed blue ring)
        const czRing: Array<{ lat: number; lng: number }> = [];
        for (let a = 0; a < 360; a += 10) {
          czRing.push(destinationPoint(CYMJ_AIRSPACE.center, a, CYMJ_AIRSPACE.radiusNm));
        }
        makeEl('polygon', {
          points: ptsToStr(czRing),
          fill: 'rgba(29,78,216,0.06)',
          stroke: '#1d4ed8',
          'stroke-width': 1.6,
          'stroke-dasharray': '7 4',
        });
        const czC = p(CYMJ_AIRSPACE.center);
        addLine(czC.x - 4, czC.y - 4, czC.x + 4, czC.y + 4, '#1d4ed8', 1.8);
        addLine(czC.x - 4, czC.y + 4, czC.x + 4, czC.y - 4, '#1d4ed8', 1.8);
        const czLbl = makeEl('text', {
          x: czC.x.toFixed(1),
          y: (czC.y - 10).toFixed(1),
          'text-anchor': 'middle',
          'font-family': '"JetBrains Mono", monospace',
          'font-size': '6.8',
          'font-weight': '800',
          fill: '#1e3a8a',
          stroke: isVnc ? 'rgba(238,241,223,0.9)' : 'rgba(11,14,17,0.8)',
          'stroke-width': '2.4',
          'paint-order': 'stroke',
        });
        czLbl.textContent = CYMJ_AIRSPACE.label;

        // Isogonic Magnetic Variation Line (dashed magenta)
        const isoA = p({ lat: minLat, lng: (minLng + maxLng) * 0.5 - 0.04 });
        const isoB = p({ lat: maxLat, lng: (minLng + maxLng) * 0.5 + 0.08 });
        addLine(isoA.x, isoA.y, isoB.x, isoB.y, 'rgba(162,28,175,0.45)', 1.2, '9 5');
        const isoLbl = makeEl('text', {
          x: ((isoA.x + isoB.x) * 0.5 + 10).toFixed(1),
          y: ((isoA.y + isoB.y) * 0.5).toFixed(1),
          'font-family': '"JetBrains Mono", monospace',
          'font-size': '6.8',
          'font-weight': '800',
          fill: '#86198f',
          stroke: isVnc ? 'rgba(238,241,223,0.9)' : 'rgba(11,14,17,0.8)',
          'stroke-width': '2.2',
          'paint-order': 'stroke',
        });
        isoLbl.textContent = MAG_VAR_LABEL;

        // Translucent Blue Canadian VNC Maximum Elevation Figure (e.g., 2⁸)
        const mefMaj = String(Math.floor(mefHundreds / 10));
        const mefMin = String(mefHundreds % 10);
        const mefGroup = makeEl('text', {
          x: (svgW - 44).toFixed(1),
          y: '58',
          'font-family': 'sans-serif',
          'font-weight': '800',
          fill: isVnc ? 'rgba(29,78,216,0.34)' : 'rgba(147,197,253,0.45)',
        });
        const tsMaj = makeEl('tspan', { 'font-size': '26' }, mefGroup);
        tsMaj.textContent = mefMaj;
        const tsMin = makeEl('tspan', { 'font-size': '15', dy: '-9' }, mefGroup);
        tsMin.textContent = mefMin;

        // White halo casing + crisp CT-156 SMM dark-ink route tracks
        const l1Active = activeLegNum === 1;
        const l2Active = activeLegNum === 2;
        addLine(l1s.x, l1s.y, l1e.x, l1e.y, 'rgba(255,255,255,0.88)', l1Active ? 5.8 : 4.8, l1Active ? undefined : '8 6');
        addLine(l2s.x, l2s.y, l2e.x, l2e.y, 'rgba(255,255,255,0.88)', l2Active ? 5.8 : 4.8, l2Active ? undefined : '8 6');

        addLine(l1s.x, l1s.y, l1e.x, l1e.y, l1Active ? '#111827' : '#334155', l1Active ? 3.2 : 2.6, l1Active ? undefined : '8 6');
        addLine(l2s.x, l2s.y, l2e.x, l2e.y, l2Active ? '#111827' : '#334155', l2Active ? 3.2 : 2.6, l2Active ? undefined : '8 6');

        // 30-second perpendicular dark-ink timing tick marks + RIGHT-side labels (clear of left-side dog box)
        const drawLegTicks = (
          ticks: ReturnType<typeof buildLegTickPoints>,
          legOffsetSec: number,
        ) => {
          for (const tk of ticks) {
            const a = p(tk.perpStart);
            const b = p(tk.perpEnd);
            const major = tk.sec % 60 === 0;
            addLine(a.x, a.y, b.x, b.y, 'rgba(255,255,255,0.9)', major ? 4.4 : 3.2);
            addLine(a.x, a.y, b.x, b.y, '#111827', major ? 2.4 : 1.7);

            if (major || tk.sec === 90) {
              const cumSec = legOffsetSec + tk.sec;
              // Offset slightly outward from perpEnd along tick direction so label sits cleanly off the track
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const len = Math.max(1, Math.hypot(dx, dy));
              const lx = b.x + (dx / len) * 6;
              const ly = b.y + (dy / len) * 6;
              const anchor = dx >= -2 ? 'start' : 'end';
              const text = major ? String(Math.round(cumSec / 60)) : formatSmmTime(cumSec);

              const t = makeEl('text', {
                x: lx.toFixed(1),
                y: (ly + 3).toFixed(1),
                'text-anchor': anchor,
                'font-family': '"JetBrains Mono", monospace',
                'font-size': major ? '10' : '8.5',
                'font-weight': major ? '800' : '700',
                fill: major ? '#111827' : '#0369a1',
                stroke: 'rgba(255,255,255,0.94)',
                'stroke-width': '3.2',
                'stroke-linejoin': 'round',
                'paint-order': 'stroke',
              });
              t.textContent = text;
            }
          }
        };

        drawLegTicks(ticksL1, 0);
        drawLegTicks(ticksL2, leg1.durationSec);

        // VNC Spot Heights (rotate accurately while keeping elevation text upright)
        for (const sh of spotHeights) {
          const pt = p(sh.point);
          makeEl('circle', {
            cx: pt.x.toFixed(1),
            cy: pt.y.toFixed(1),
            r: sh.isPeak ? 2.8 : 2.2,
            fill: sh.isPeak ? '#7c2d12' : '#111827',
            stroke: '#ffffff',
            'stroke-width': 1.4,
          });
          const txt = makeEl('text', {
            x: (pt.x + 5).toFixed(1),
            y: (pt.y + 3).toFixed(1),
            'font-family': '"JetBrains Mono", monospace',
            'font-size': sh.isPeak ? '9.5' : '8.5',
            'font-weight': sh.isPeak ? '800' : '700',
            fill: sh.isPeak ? '#7c2d12' : '#0f172a',
            stroke: 'rgba(255,255,255,0.94)',
            'stroke-width': '3',
            'stroke-linejoin': 'round',
            'paint-order': 'stroke',
          });
          txt.textContent = String(sh.elevationFt);
        }

        // Authentic VNC Red ^ Obstacle Tower Symbols (linked to exact 3D windscreen coordinates)
        for (const tw of towers) {
          const pt = p(tw.point);
          const gTw = makeEl('g', {
            'data-tower-symbol': tw.id,
          });
          const d = `M ${(pt.x - 6).toFixed(1)} ${(pt.y + 5).toFixed(1)} L ${pt.x.toFixed(1)} ${(pt.y - 7).toFixed(1)} L ${(pt.x + 6).toFixed(1)} ${(pt.y + 5).toFixed(1)}`;
          // White halo inverted-V
          makeEl('path', {
            d,
            fill: 'none',
            stroke: 'rgba(255,255,255,0.95)',
            'stroke-width': 4.4,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'miter',
          }, gTw);
          // Crisp red ^ symbol
          makeEl('path', {
            d,
            fill: 'none',
            stroke: '#dc2626',
            'stroke-width': 2.2,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'miter',
          }, gTw);
          // Small red base dot
          makeEl('circle', {
            cx: pt.x.toFixed(1),
            cy: (pt.y + 3.2).toFixed(1),
            r: 1.4,
            fill: '#dc2626',
          }, gTw);
          const lbl = makeEl('text', {
            x: (pt.x + 7.5).toFixed(1),
            y: (pt.y + 3.5).toFixed(1),
            'font-family': '"JetBrains Mono", monospace',
            'font-size': '8',
            'font-weight': '800',
            fill: '#dc2626',
            stroke: 'rgba(255,255,255,0.95)',
            'stroke-width': '3',
            'stroke-linejoin': 'round',
            'paint-order': 'stroke',
          }, gTw);
          lbl.textContent = `${tw.mslTopFt} (${tw.heightFt})`;
        }

        // Authentic CT-156 SMM Hollow Waypoint Symbols (underlying features stay visible!)
        // IP: Hollow Square (18×18)
        makeEl('rect', {
          x: (l1s.x - 9).toFixed(1),
          y: (l1s.y - 9).toFixed(1),
          width: 18,
          height: 18,
          fill: 'none',
          stroke: 'rgba(255,255,255,0.92)',
          'stroke-width': 5,
        });
        makeEl('rect', {
          x: (l1s.x - 9).toFixed(1),
          y: (l1s.y - 9).toFixed(1),
          width: 18,
          height: 18,
          fill: 'none',
          stroke: '#111827',
          'stroke-width': 2.4,
        });

        // TP1: Hollow Circle (r=10)
        makeEl('circle', {
          cx: l1e.x.toFixed(1),
          cy: l1e.y.toFixed(1),
          r: 10,
          fill: 'none',
          stroke: 'rgba(255,255,255,0.92)',
          'stroke-width': 5,
        });
        makeEl('circle', {
          cx: l1e.x.toFixed(1),
          cy: l1e.y.toFixed(1),
          r: 10,
          fill: 'none',
          stroke: '#111827',
          'stroke-width': 2.4,
        });

        // TP2 / Finish: Hollow Equilateral Triangle (r=12)
        const triPts = [
          `${l2e.x.toFixed(1)},${(l2e.y - 12).toFixed(1)}`,
          `${(l2e.x + 10.4).toFixed(1)},${(l2e.y + 6).toFixed(1)}`,
          `${(l2e.x - 10.4).toFixed(1)},${(l2e.y + 6).toFixed(1)}`,
        ].join(' ');
        makeEl('polygon', {
          points: triPts,
          fill: 'none',
          stroke: 'rgba(255,255,255,0.92)',
          'stroke-width': 5,
          'stroke-linejoin': 'round',
        });
        makeEl('polygon', {
          points: triPts,
          fill: 'none',
          stroke: '#111827',
          'stroke-width': 2.4,
          'stroke-linejoin': 'round',
        });

        // GS1 & GS2 Checkpoints: crisp cyan-ringed diamonds on track
        for (const [gsPt, gsLabel] of [
          [gs1, 'GS1'],
          [gs2, 'GS2'],
        ] as const) {
          const pts = [
            `${gsPt.x.toFixed(1)},${(gsPt.y - 5.5).toFixed(1)}`,
            `${(gsPt.x + 5.5).toFixed(1)},${gsPt.y.toFixed(1)}`,
            `${gsPt.x.toFixed(1)},${(gsPt.y + 5.5).toFixed(1)}`,
            `${(gsPt.x - 5.5).toFixed(1)},${gsPt.y.toFixed(1)}`,
          ].join(' ');
          makeEl('polygon', {
            points: pts,
            fill: '#ffffff',
            stroke: '#0284c7',
            'stroke-width': 2.2,
          });
          const lbl = makeEl('text', {
            x: (gsPt.x - 9).toFixed(1),
            y: (gsPt.y + 3).toFixed(1),
            'text-anchor': 'end',
            'font-family': '"JetBrains Mono", monospace',
            'font-size': '8',
            'font-weight': '800',
            fill: '#0369a1',
            stroke: 'rgba(255,255,255,0.94)',
            'stroke-width': '3',
            'paint-order': 'stroke',
          });
          lbl.textContent = gsLabel;
        }

        // Authentic 4-Cell CT-156 SMM Dog Boxes (gable roof always points along direction of travel)
        const dogBoxCenters: Array<{ x: number; y: number }> = [];
        for (const { leg, box } of dogBoxes) {
          const sp = p(leg.startPoint);
          const ep = p(leg.endPoint);
          const anchor = p(box.anchorPoint);
          dogBoxCenters.push({ x: anchor.x, y: anchor.y });
          const screenAngleDeg = (Math.atan2(ep.x - sp.x, -(ep.y - sp.y)) * 180) / Math.PI;

          const g = makeEl('g', {
            'data-dogbox': `leg-${box.legNumber}`,
            transform: `translate(${anchor.x.toFixed(1)}, ${anchor.y.toFixed(1)}) rotate(${screenAngleDeg.toFixed(1)})`,
          });

          // Cell geometry centered at x = -25 .. +25 (width 50px)
          // Row 1: Pointed gable roof pentagon (y: -40 to -12)
          makeEl('polygon', {
            points: '0,-40 25,-25 25,-12 -25,-12 -25,-25',
            fill: 'rgba(255,255,255,0.92)',
            stroke: '#111827',
            'stroke-width': 1.5,
            'stroke-linejoin': 'round',
          }, g);
          // Row 2: Heading (y: -12 to +4)
          makeEl('rect', {
            x: -25,
            y: -12,
            width: 50,
            height: 16,
            fill: 'rgba(255,255,255,0.92)',
            stroke: '#111827',
            'stroke-width': 1.5,
          }, g);
          // Row 3: Ground Speed (y: +4 to +20)
          makeEl('rect', {
            x: -25,
            y: 4,
            width: 50,
            height: 16,
            fill: 'rgba(255,255,255,0.92)',
            stroke: '#111827',
            'stroke-width': 1.5,
          }, g);
          // Row 4: Red-bordered Fuel Remaining (y: +20 to +38)
          makeEl('rect', {
            x: -25,
            y: 20,
            width: 50,
            height: 18,
            fill: 'rgba(255,255,255,0.95)',
            stroke: '#dc2626',
            'stroke-width': 2.2,
          }, g);

          const addBoxText = (y: number, text: string, fill: string, size = 9.5) => {
            const tx = makeEl('text', {
              x: 0,
              y,
              'text-anchor': 'middle',
              'font-family': '"JetBrains Mono", monospace',
              'font-size': size,
              'font-weight': '800',
              fill,
            }, g);
            tx.textContent = text;
          };

          addBoxText(-17, `${String(box.trackDeg).padStart(3, '0')}°`, '#111827', 9.2);
          addBoxText(-1, `${String(box.headingDeg).padStart(3, '0')}°`, '#111827', 9.2);
          addBoxText(15.5, String(box.speedKts), '#111827', 9.5);
          addBoxText(32.5, `${box.fuelRemainingLb} lb`, '#dc2626', 8.8);
        }

        // Upright Precise MM+SS Turn-Point Time Pills (positioned clear of track & left-side dog boxes)
        const addCalloutPill = (
          x: number,
          y: number,
          primary: string,
          sub?: string,
          subColor = '#475569',
          borderColor = '#111827',
          align: 'left' | 'right' | 'center' = 'left',
          clampInView = false,
        ) => {
          const charW = 5.9;
          const w1 = primary.length * charW + 10;
          const w2 = sub ? sub.length * 5.0 + 10 : 0;
          const width = Math.max(w1, w2);
          const height = sub ? 25 : 15;
          let rx = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
          let ry = y - height / 2;

          if (clampInView) {
            rx = Math.max(4, Math.min(Math.max(4, svgW - width - 4), rx));
            ry = Math.max(26, Math.min(Math.max(26, svgH - height - 22), ry));
          }

          // Avoid overlapping any 4-cell dog box (~64×82 rotated footprint)
          for (const dbc of dogBoxCenters) {
            const halfW = 38;
            const halfH = 44;
            const overlapX = rx < dbc.x + halfW && rx + width > dbc.x - halfW;
            const overlapY = ry < dbc.y + halfH && ry + height > dbc.y - halfH;
            if (overlapX && overlapY) {
              const pushRight = dbc.x + halfW + 6;
              const pushLeft = dbc.x - halfW - width - 6;
              rx = pushRight + width <= svgW - 4 ? pushRight : Math.max(4, pushLeft);
              if (clampInView) {
                rx = Math.max(4, Math.min(Math.max(4, svgW - width - 4), rx));
              }
            }
          }

          makeEl('rect', {
            x: rx.toFixed(1),
            y: ry.toFixed(1),
            width: width.toFixed(1),
            height,
            rx: 3,
            fill: 'rgba(255,255,255,0.95)',
            stroke: borderColor,
            'stroke-width': 1.5,
          });
          const t1 = makeEl('text', {
            x: (rx + 5).toFixed(1),
            y: (ry + 10.5).toFixed(1),
            'font-family': '"JetBrains Mono", monospace',
            'font-size': '9',
            'font-weight': '800',
            fill: '#111827',
          });
          t1.textContent = primary;
          if (sub) {
            const t2 = makeEl('text', {
              x: (rx + 5).toFixed(1),
              y: (ry + 20.5).toFixed(1),
              'font-family': '"JetBrains Mono", monospace',
              'font-size': '7.6',
              'font-weight': '700',
              fill: subColor,
            });
            t2.textContent = sub;
          }
        };

        // Helper: unit screen vector pointing perpendicularly RIGHT of a leg's direction of travel
        const rightNormal = (a: { x: number; y: number }, b: { x: number; y: number }) => {
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          return { nx: -dy / len, ny: dx / len };
        };

        const placePillPerpRight = (
          pt: { x: number; y: number },
          n: { nx: number; ny: number },
          offset: number,
          primary: string,
          sub?: string,
          subColor = '#475569',
          borderColor = '#111827',
        ) => {
          const px = pt.x + n.nx * offset;
          const py = pt.y + n.ny * offset;
          const align: 'left' | 'right' | 'center' =
            n.nx > 0.35 ? 'left' : n.nx < -0.35 ? 'right' : 'center';
          const inView =
            pt.x >= -12 && pt.x <= svgW + 12 && pt.y >= -12 && pt.y <= svgH + 12;
          addCalloutPill(px, py, primary, sub, subColor, borderColor, align, inView);
        };

        const n1 = rightNormal(l1s, l1e);
        const n2 = rightNormal(l2s, l2e);

        // IP 00+00 (always opposite the left-side Leg 1 dog box)
        placePillPerpRight(l1s, n1, 18, 'IP 00+00', leg1.tadFeature.name, '#475569', '#111827');

        // TP1 03+00 (+ REV MM+SS if revised on Leg 1)
        const tp1Rev = activeLegNum === 1 && revisedEtaSec !== null;
        placePillPerpRight(
          l1e,
          n1,
          18,
          `TP1 ${formatSmmTime(leg1.durationSec)}`,
          tp1Rev ? `REV ${formatSmmTime(revisedEtaSec)}` : leg1.turnPoint.name,
          tp1Rev ? '#b45309' : '#475569',
          tp1Rev ? '#d97706' : '#111827',
        );

        // TP2 06+00 (+ REV MM+SS if revised on Leg 2, otherwise L2 03+00)
        const tp2Rev = activeLegNum === 2 && revisedEtaSec !== null;
        placePillPerpRight(
          l2e,
          n2,
          18,
          `TP2 ${formatSmmTime(leg1.durationSec + leg2.durationSec)}`,
          tp2Rev
            ? `REV ${formatSmmTime(leg1.durationSec + revisedEtaSec)}`
            : `L2 ${formatSmmTime(leg2.durationSec)} · ${leg2.turnPoint.name}`,
          tp2Rev ? '#b45309' : '#475569',
          tp2Rev ? '#d97706' : '#111827',
        );
      };

      syncOverlayRef.current = syncOverlay;
      map.on('render', syncOverlay);
      map.on('resize', syncOverlay);
      syncOverlay();
      mapRef.current = map;
    } catch {
      setMapError(true);
    }

    return () => {
      syncOverlayRef.current = null;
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
        padding: 42,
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
      map.setLayoutProperty('topo-layer', 'visibility', layerMode === 'vnc' ? 'visible' : 'none');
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
        className={
          isMapStudy
            ? 'pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-4 w-[95vw] h-[72dvh] max-h-[560px] md:top-4 md:bottom-auto md:w-[min(86vw,840px)] md:h-[min(74dvh,560px)] rounded-lg border-2 border-[#38BDF8]/85 bg-[#10151B]/97 shadow-[0_22px_58px_rgba(0,0,0,0.82)] flex flex-col overflow-hidden'
            : 'pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-[60px] w-[94vw] h-[54dvh] max-h-[430px] md:left-auto md:translate-x-0 md:top-3 md:bottom-auto md:right-4 lg:right-6 md:w-[min(56vw,620px)] md:h-[min(56dvh,420px)] rounded-lg border-2 border-[#c9bba0]/80 bg-[#10151B]/95 shadow-[0_18px_48px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden'
        }
      >
        {/* Top Held-Up Chart Header */}
        <div className="shrink-0 h-9 px-2 sm:px-2.5 flex items-center justify-between gap-1 bg-[#141A21] border-b border-[#26313E]">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold min-w-0 shrink-0">
            <span className="text-[#F59E0B] hidden sm:inline">VFR MAP</span>
            <span className="text-[#F59E0B] sm:hidden">VFR</span>
            {isMapStudy ? (
              <span className="tabular-nums text-[#38BDF8] whitespace-nowrap hidden sm:inline">
                STUDY {Math.ceil(snapshot.mapStudyRemainingSec)}s
              </span>
            ) : (
              <span
                className={`tabular-nums hidden sm:inline ${
                  snapshot.headsDownDurationSec >= 6 ? 'text-[#EF4444]' : 'text-[#FDE68A]'
                }`}
              >
                {snapshot.headsDownDurationSec.toFixed(1)}s
              </span>
            )}
            {/* Mobile MAP / FLOW CARD switch */}
            {!locked && (
              <div className="flex md:hidden items-center rounded border border-[#334155] overflow-hidden shrink-0">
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
                  className={`avionics-btn px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    orientation === 'track-up'
                      ? 'text-[#FDE68A] border-[#F59E0B]/70'
                      : 'text-[#CBD5E1] border-[#334155]'
                  }`}
                >
                  <Compass className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">
                    {orientation === 'track-up'
                      ? `TRK UP ${String(currentLeg.plannedTrackDeg).padStart(3, '0')}°`
                      : 'NORTH UP 000°'}
                  </span>
                  <span className="sm:hidden">
                    {orientation === 'track-up'
                      ? `TRK ${String(currentLeg.plannedTrackDeg).padStart(3, '0')}°`
                      : 'N 000°'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayerMode((m) => (m === 'vnc' ? 'sat' : 'vnc'))}
                  className="avionics-btn px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold text-[#38BDF8] flex items-center gap-1 cursor-pointer"
                >
                  <Layers className="w-3 h-3 shrink-0" />
                  {layerMode === 'vnc' ? 'SAT' : 'VNC'}
                </button>
              </>
            )}
            <button
              id="btn-eyes-up"
              type="button"
              onClick={isMapStudy ? (onSkipMapStudy ?? onClose) : onClose}
              className="px-2 py-0.5 rounded bg-[#10B981]/20 border border-[#10B981] text-[#6EE7B7] font-mono text-[9.5px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline">[ESC]</span> OUT
            </button>
          </div>
        </div>

        {/* 10s Pre-Route Quick Map Study Countdown Banner */}
        {isMapStudy && (
          <div
            id="map-study-banner"
            className="shrink-0 px-3 py-2 bg-[#0C2233] border-b border-[#38BDF8]/60 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[11px] font-extrabold text-[#BAE6FD] tracking-[0.05em] tabular-nums">
                QUICK MAP STUDY · {Math.ceil(snapshot.mapStudyRemainingSec)}s
              </div>
              <div className="font-sans text-[10.5px] text-[#CBD5E1] leading-tight">
                Study red <span className="font-mono font-bold text-[#F87171]">^</span> towers, dog boxes &amp; TP1/TP2 before launch
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#1E293B] overflow-hidden">
                <div
                  className="h-full bg-[#38BDF8] transition-[width] duration-100 ease-linear"
                  style={{ width: `${Math.max(0, Math.min(100, (snapshot.mapStudyRemainingSec / 10) * 100))}%` }}
                />
              </div>
            </div>
            <button
              id="btn-skip-map-study"
              type="button"
              onClick={() => onSkipMapStudy?.()}
              className="shrink-0 px-3 py-1.5 rounded bg-[#10B981] hover:bg-[#34D399] text-[#052E1E] font-mono text-[11px] font-extrabold tracking-[0.05em] cursor-pointer shadow"
            >
              SKIP &amp; FLY
            </button>
          </div>
        )}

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

              {/* Red CT-156 SMM MSA Badge */}
              <div
                id="map-msa-badge"
                className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-white/90 border border-[#dc2626] text-[#dc2626] font-mono text-[9.5px] font-extrabold tracking-[0.04em] shadow-sm pointer-events-none z-[3]"
              >
                MSA {msaFt}
              </div>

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

              <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0E11]/86 text-[#CBD5E1] font-mono text-[7.5px] sm:text-[8.5px] pointer-events-none z-[3]">
                CANADIAN VNC · NO GPS DOT · <span className="text-[#FDE047]">■</span> TOWN ·{' '}
                <span className="text-[#EF4444]">—</span> HWY · ╪ RAIL ·{' '}
                <span className="text-[#F87171] font-bold">^</span> TOWER
              </div>
            </div>

            {/* Clipped Paper Kneeboard Flow Card (zero-overflow tabbed layout) */}
            <div
              className={`overflow-hidden p-2.5 bg-[#10151B] flex flex-col gap-2 font-mono text-[10.5px] ${
                mobileTab === 'card' ? 'flex' : 'hidden md:flex'
              }`}
            >
              {/* Active Leg Header (Always visible) */}
              <div className="shrink-0 bg-[#161D26] border border-[#26313E] rounded p-2 space-y-0.5">
                <div className="flex items-center justify-between text-[#38BDF8] font-bold">
                  <span>LEG {currentLeg.legNumber}</span>
                  <span>
                    {String(currentLeg.plannedTrackDeg).padStart(3, '0')}° · 12 NM ·{' '}
                    {formatSmmTime(currentLeg.durationSec)}
                  </span>
                </div>
                <div className="text-[#EDF2F7] text-[11px] leading-tight truncate">{currentLeg.name}</div>
                <div className="text-[10px] text-[#E2E8F0] tabular-nums">
                  IP <strong>00+00</strong> → TP1 <strong>{formatSmmTime(leg1.durationSec)}</strong> → TP2{' '}
                  <strong>{formatSmmTime(leg1.durationSec + leg2.durationSec)}</strong>
                  {snapshot.revisedEtaSec !== null && (
                    <span className="text-[#FBBF24] font-bold">
                      {' '}· REV{' '}
                      {formatSmmTime(
                        snapshot.legNumber === 1
                          ? snapshot.revisedEtaSec
                          : leg1.durationSec + snapshot.revisedEtaSec,
                      )}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-[#FCA5A5] tabular-nums">
                  TP FUEL: <strong>{dogBoxL1.fuelRemainingLb}</strong> /{' '}
                  <strong>{dogBoxL2.fuelRemainingLb} lb</strong> ·{' '}
                  <span className="text-[#F87171] font-bold">MSA {msaFt}</span>
                </div>
                <div className="text-[10px] text-[#FDE68A] leading-tight">
                  TERR: {currentLeg.terrainElevation.minFt.toLocaleString()}&apos;–
                  {currentLeg.terrainElevation.maxFt.toLocaleString()}&apos; (500&apos; ≈{' '}
                  {(currentLeg.terrainElevation.minFt + 500).toLocaleString()}&apos;–
                  {(currentLeg.terrainElevation.maxFt + 500).toLocaleString()}&apos;)
                </div>
                <div className="text-[9.5px] text-[#94A3B8] truncate">
                  GS CHK: <strong className="text-[#CBD5E1]">{currentLeg.gsCheckpoint.name}</strong> @{' '}
                  {formatSmmTime(
                    (snapshot.legNumber === 1 ? 0 : leg1.durationSec) + currentLeg.gsCheckpoint.splitSec,
                  )}
                </div>
              </div>

              {/* 3-Section Zero-Overflow Flow Card Tabs */}
              <div className="shrink-0 grid grid-cols-3 gap-1">
                {(
                  [
                    ['fiveT', '5T', snapshot.gates.fiveT.status === 'done'],
                    [
                      'tp',
                      'TP BRIEF',
                      snapshot.gates.tpBrief.status === 'done' ||
                        snapshot.gates.tpBrief.status === 'fallback',
                    ],
                    ['next', 'NEXT LEG', snapshot.gates.nextLegPrep.status === 'done'],
                  ] as const
                ).map(([key, label, done]) => {
                  const active = cardSection === key;
                  return (
                    <button
                      key={key}
                      id={`btn-card-tab-${key}`}
                      type="button"
                      onClick={() => setCardSection(key)}
                      className={`px-1.5 py-1 rounded border text-[9.5px] font-bold cursor-pointer flex items-center justify-center gap-1 transition-colors ${
                        active
                          ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#E0F2FE]'
                          : 'bg-[#0B0E11] border-[#26313E] text-[#94A3B8] hover:border-[#475569]'
                      }`}
                    >
                      {done && <Check className="w-2.5 h-2.5 text-[#10B981] shrink-0" />}
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Tab Panel */}
              {cardSection === 'fiveT' && (
                <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
                  <div className="bg-[#161D26] border border-[#26313E] rounded p-2.5">
                    <div className="text-[10px] font-bold tracking-[0.08em] text-[#38BDF8] mb-2">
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
                  <div className="bg-[#0B0E11] border border-[#26313E] rounded p-2 text-[9.5px] font-sans text-[#94A3B8] leading-snug">
                    <strong className="font-mono text-[#CBD5E1]">500&apos; VISUAL:</strong>{' '}
                    High = tiny cars/no windows · Target = cows (no legs), windows · Low = cow legs, fast rush.
                  </div>
                </div>
              )}

              {cardSection === 'tp' && (
                <div className="bg-[#161D26] border border-[#26313E] rounded p-2.5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold tracking-[0.08em] text-[#10B981] truncate pr-1">
                      TP{snapshot.legNumber}: {currentLeg.turnPoint.name}
                    </span>
                    <button
                      id="btn-tp-fallback"
                      type="button"
                      disabled={
                        snapshot.gates.tpBrief.status === 'done' ||
                        snapshot.gates.tpBrief.status === 'fallback'
                      }
                      onClick={() => onAdvanceTp('fallbackBigMed')}
                      className={`px-2 py-0.5 rounded border text-[9px] font-bold cursor-pointer disabled:opacity-40 shrink-0 ${
                        tpDenial
                          ? 'bg-[#F59E0B] border-[#FDE68A] text-[#0B0E11] hazard-pulse'
                          : 'border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#7DD3FC]'
                      }`}
                    >
                      FB: Big+Med
                    </button>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <button
                      id="btn-tp-big"
                      type="button"
                      onClick={() => onAdvanceTp('big')}
                      className={`text-left px-2 py-1.5 rounded border text-[10.5px] cursor-pointer flex items-center gap-1.5 ${
                        snapshot.tpBrief.big
                          ? 'border-[#10B981] bg-[#10B981]/15 text-[#6EE7B7]'
                          : 'border-[#334155] bg-[#0B0E11] text-[#CBD5E1]'
                      }`}
                    >
                      {snapshot.tpBrief.big && <Check className="w-3 h-3 shrink-0" />}
                      <span className="truncate"><strong>BIG:</strong> {currentLeg.turnPoint.big}</span>
                    </button>
                    <button
                      id="btn-tp-medium"
                      type="button"
                      onClick={() => onAdvanceTp('medium')}
                      className={`text-left px-2 py-1.5 rounded border text-[10.5px] cursor-pointer flex items-center gap-1.5 ${
                        snapshot.tpBrief.medium
                          ? 'border-[#10B981] bg-[#10B981]/15 text-[#6EE7B7]'
                          : 'border-[#334155] bg-[#0B0E11] text-[#CBD5E1]'
                      }`}
                    >
                      {snapshot.tpBrief.medium && <Check className="w-3 h-3 shrink-0" />}
                      <span className="truncate"><strong>MED:</strong> {currentLeg.turnPoint.medium}</span>
                    </button>
                    <button
                      id="btn-tp-small"
                      type="button"
                      onClick={() => onAdvanceTp('small')}
                      className={`text-left px-2 py-1.5 rounded border text-[10.5px] cursor-pointer flex items-center gap-1.5 ${
                        snapshot.tpBrief.small
                          ? 'border-[#10B981] bg-[#10B981]/15 text-[#6EE7B7]'
                          : tpDenial
                            ? 'border-[#EF4444]/60 bg-[#3B1215]/60 text-[#FCA5A5] line-through'
                            : 'border-[#334155] bg-[#0B0E11] text-[#CBD5E1]'
                      }`}
                    >
                      {snapshot.tpBrief.small && <Check className="w-3 h-3 shrink-0" />}
                      <span className="truncate"><strong>SMALL:</strong> {currentLeg.turnPoint.small}</span>
                    </button>
                  </div>
                </div>
              )}

              {cardSection === 'next' && (
                <div className="bg-[#161D26] border border-[#26313E] rounded p-2">
                  <div className="text-[9.5px] font-bold tracking-[0.06em] text-[#F59E0B] mb-1.5 truncate">
                    NEXT LEG PREP (NO 15s LOCK)
                  </div>
                  <div className="flex flex-wrap gap-1 mb-1.5">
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
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold cursor-pointer ${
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
                  <ul className="space-y-1 text-[9.5px] font-sans text-[#CBD5E1] leading-tight">
                    {currentLeg.nextLegThreats.map((thr, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3 h-3 text-[#F59E0B] shrink-0 mt-0.5" />
                        <span>{thr}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default VfrMapSheet;
