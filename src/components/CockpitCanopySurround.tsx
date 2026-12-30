import { useEffect, useRef, useState } from 'react';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Heavy full-surround circular grey CT-156 Harvard II canopy bow hoop matching
 * Screenshot_20261229-181022.png: 3 recessed top mounting blocks, twin large angled
 * bevelled silver-white rear-view mirrors, metallic rivets, angled grey sill rails,
 * and dark cockpit interior side walls.
 */
export function CockpitCanopySurround({
  lookYawDeg = 0,
  lookPitchDeg = 0,
}: {
  lookYawDeg?: number;
  lookPitchDeg?: number;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({
        w: Math.max(0, Math.round(rect.width)),
        h: Math.max(0, Math.round(rect.height)),
      });
    };

    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const ready = w > 40 && h > 40;
  const isPortrait = w < h;

  const cx = w / 2;
  const cy = isPortrait ? h * 0.44 : h * 0.5;
  const rx = isPortrait ? w * 0.46 : Math.min(w * 0.47, h * 0.86);
  const ry = isPortrait ? Math.min(h * 0.42, w * 0.84) : h * 0.46;
  const bowThickness = isPortrait
    ? clamp(w * 0.088, 28, 38)
    : clamp(h * 0.068, 28, 46);

  const ptOnBow = (deg: number, radiusScale = 1) => {
    const rad = (deg * Math.PI) / 180;
    return {
      x: cx + Math.cos(rad) * rx * radiusScale,
      y: cy + Math.sin(rad) * ry * radiusScale,
    };
  };

  // Sweep clockwise from lower-left (152°) over top crown (-90°) to lower-right (28°)
  const startPt = ptOnBow(152);
  const endPt = ptOnBow(28);
  const bowArcD = `M ${startPt.x.toFixed(1)},${startPt.y.toFixed(1)} A ${rx.toFixed(1)},${ry.toFixed(1)} 0 1 1 ${endPt.x.toFixed(1)},${endPt.y.toFixed(1)}`;

  // Rivets evenly spaced along both sides of the heavy grey canopy bow
  const cleanRivetAngles = [
    152, 162, 172, 182, 192, 202, 212,
    -32, -22, -12, -2, 8, 18, 28,
  ];

  // Lower left/right cockpit tub side walls sweeping from mid-sides to bottom corners
  const leftWallTopY = startPt.y - bowThickness * 0.12;
  const rightWallTopY = endPt.y - bowThickness * 0.12;
  const leftTubD = `M 0,${Math.max(0, leftWallTopY - h * 0.03).toFixed(1)} L ${startPt.x.toFixed(1)},${leftWallTopY.toFixed(1)} L ${(cx - rx * 0.72).toFixed(1)},${h} L 0,${h} Z`;
  const rightTubD = `M ${w},${Math.max(0, rightWallTopY - h * 0.03).toFixed(1)} L ${endPt.x.toFixed(1)},${rightWallTopY.toFixed(1)} L ${(cx + rx * 0.72).toFixed(1)},${h} L ${w},${h} Z`;

  // Angled grey sill rails running seamlessly down from canopy bow feet
  const leftRailStart = ptOnBow(152, 0.98);
  const leftRailEnd = { x: cx - rx * 0.68, y: h };
  const rightRailStart = ptOnBow(28, 0.98);
  const rightRailEnd = { x: cx + rx * 0.68, y: h };

  // Twin large angled bevelled white/silver rear-view mirrors tangent to upper arch (-132° and -48°)
  const mirrorW = bowThickness * (isPortrait ? 3.5 : 3.9);
  const mirrorH = bowThickness * (isPortrait ? 1.48 : 1.56);
  const mirrorSpecs = [
    { deg: -132, tilt: -42 },
    { deg: -48, tilt: 42 },
  ];

  // Three dark recessed bolt mounting blocks embedded cleanly inside top crown (-102°, -90°, -78°)
  const bracketAngles = [-102, -90, -78];
  const bracketW = Math.max(9, bowThickness * 0.36);
  const bracketH = Math.max(13, bowThickness * 0.52);

  // Subtle synchronized canopy bow parallax during free-look so panning left/right clears the bow
  const txPct = -lookYawDeg * 0.52;
  const tyPct = lookPitchDeg * 0.42;

  return (
    <div
      ref={wrapRef}
      id="cockpit-canopy-surround"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[15] overflow-hidden select-none"
    >
      {ready && (
        <svg
          width={w}
          height={h}
          viewBox={`0 0 ${w} ${h}`}
          className="block w-full h-full will-change-transform"
          style={{
            transform: `translate3d(${txPct.toFixed(2)}%, ${tyPct.toFixed(2)}%, 0)`,
            transition: 'transform 70ms linear',
          }}
        >
          <defs>
            <linearGradient id="canopy-tub-grad-l" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#101419" />
              <stop offset="68%" stopColor="#181e25" />
              <stop offset="100%" stopColor="#252d36" />
            </linearGradient>
            <linearGradient id="canopy-tub-grad-r" x1="1" y1="0" x2="0" y2="0">
              <stop offset="0%" stopColor="#101419" />
              <stop offset="68%" stopColor="#181e25" />
              <stop offset="100%" stopColor="#252d36" />
            </linearGradient>
            <linearGradient id="mirror-face-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e2e6ea" />
              <stop offset="55%" stopColor="#d4dae0" />
              <stop offset="100%" stopColor="#c4cbd2" />
            </linearGradient>
          </defs>

          {/* Outer Lower Cockpit Side Tub Walls */}
          <path d={leftTubD} fill="url(#canopy-tub-grad-l)" stroke="#0d1117" strokeWidth="2" />
          <path d={rightTubD} fill="url(#canopy-tub-grad-r)" stroke="#0d1117" strokeWidth="2" />

          {/* Subtle angled side-console seam lines & interior rivets */}
          <line
            x1={0}
            y1={leftWallTopY + h * 0.14}
            x2={cx - rx * 0.78}
            y2={h}
            stroke="#0b0e12"
            strokeWidth="3"
          />
          <line
            x1={0}
            y1={leftWallTopY + h * 0.14 + 2}
            x2={cx - rx * 0.78 + 2}
            y2={h}
            stroke="#2f3844"
            strokeWidth="1"
            opacity="0.65"
          />
          <line
            x1={w}
            y1={rightWallTopY + h * 0.14}
            x2={cx + rx * 0.78}
            y2={h}
            stroke="#0b0e12"
            strokeWidth="3"
          />
          <line
            x1={w}
            y1={rightWallTopY + h * 0.14 + 2}
            x2={cx + rx * 0.78 - 2}
            y2={h}
            stroke="#2f3844"
            strokeWidth="1"
            opacity="0.65"
          />

          {/* Angled Grey Side Canopy Sill Rails joined seamlessly to bow feet */}
          <line
            x1={leftRailStart.x}
            y1={leftRailStart.y}
            x2={leftRailEnd.x}
            y2={leftRailEnd.y}
            stroke="#14181e"
            strokeWidth={bowThickness * 0.66}
            strokeLinecap="round"
          />
          <line
            x1={leftRailStart.x}
            y1={leftRailStart.y}
            x2={leftRailEnd.x}
            y2={leftRailEnd.y}
            stroke="#747c85"
            strokeWidth={bowThickness * 0.48}
            strokeLinecap="round"
          />
          <line
            x1={leftRailStart.x}
            y1={leftRailStart.y}
            x2={leftRailEnd.x}
            y2={leftRailEnd.y}
            stroke="#9ca4ad"
            strokeWidth={Math.max(1.5, bowThickness * 0.08)}
            strokeLinecap="round"
            opacity="0.65"
          />
          <line
            x1={rightRailStart.x}
            y1={rightRailStart.y}
            x2={rightRailEnd.x}
            y2={rightRailEnd.y}
            stroke="#14181e"
            strokeWidth={bowThickness * 0.66}
            strokeLinecap="round"
          />
          <line
            x1={rightRailStart.x}
            y1={rightRailStart.y}
            x2={rightRailEnd.x}
            y2={rightRailEnd.y}
            stroke="#747c85"
            strokeWidth={bowThickness * 0.48}
            strokeLinecap="round"
          />
          <line
            x1={rightRailStart.x}
            y1={rightRailStart.y}
            x2={rightRailEnd.x}
            y2={rightRailEnd.y}
            stroke="#9ca4ad"
            strokeWidth={Math.max(1.5, bowThickness * 0.08)}
            strokeLinecap="round"
            opacity="0.65"
          />

          {/* Side rail & lower tub rivets */}
          {[0.18, 0.4, 0.62, 0.84].map((t) => (
            <g key={t}>
              <circle
                cx={leftRailStart.x + (leftRailEnd.x - leftRailStart.x) * t}
                cy={leftRailStart.y + (leftRailEnd.y - leftRailStart.y) * t}
                r="2.2"
                fill="#2b333c"
                stroke="#a7b0b8"
                strokeWidth="0.7"
              />
              <circle
                cx={rightRailStart.x + (rightRailEnd.x - rightRailStart.x) * t}
                cy={rightRailStart.y + (rightRailEnd.y - rightRailStart.y) * t}
                r="2.2"
                fill="#2b333c"
                stroke="#a7b0b8"
                strokeWidth="0.7"
              />
            </g>
          ))}

          {/* Heavy Circular Metallic-Grey CT-156 Canopy Bow Hoop (layered 3D shading) */}
          {/* 1. Outer dark shadow */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#14181e"
            strokeWidth={bowThickness + 7}
            strokeLinecap="butt"
          />
          {/* 2. Outer shaded rim */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#464e56"
            strokeWidth={bowThickness + 2}
            strokeLinecap="butt"
          />
          {/* 3. Main matte aircraft-grey frame */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#7c848d"
            strokeWidth={bowThickness * 0.88}
            strokeLinecap="butt"
          />
          {/* 4. Sunlit inner bevel */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#a0a8b0"
            strokeWidth={Math.max(2, bowThickness * 0.14)}
            strokeLinecap="butt"
            opacity="0.75"
            transform={`translate(${cx}, ${cy}) scale(${((rx - bowThickness * 0.28) / rx).toFixed(4)}, ${((ry - bowThickness * 0.28) / ry).toFixed(4)}) translate(${-cx}, ${-cy})`}
          />
          {/* 5. Inner black rubber gasket */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#151a20"
            strokeWidth={Math.max(3, bowThickness * 0.16)}
            transform={`translate(${cx}, ${cy}) scale(${((rx - bowThickness * 0.42) / rx).toFixed(4)}, ${((ry - bowThickness * 0.42) / ry).toFixed(4)}) translate(${-cx}, ${-cy})`}
          />

          {/* Metallic perimeter rivets down both sides of canopy bow */}
          {cleanRivetAngles.map((deg) => {
            const p = ptOnBow(deg, 1);
            return (
              <circle
                key={deg}
                cx={p.x.toFixed(1)}
                cy={p.y.toFixed(1)}
                r={Math.max(1.8, bowThickness * 0.08).toFixed(1)}
                fill="#2b333c"
                stroke="#b0b8c0"
                strokeWidth="0.75"
              />
            );
          })}

          {/* 3 Dark Recessed Bolt Mounting Blocks embedded inside top crown (-102°, -90°, -78°) */}
          {bracketAngles.map((deg) => {
            const p = ptOnBow(deg, 0.99);
            const rot = deg + 90;
            return (
              <g key={deg} transform={`translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) rotate(${rot})`}>
                <rect
                  x={-bracketW / 2}
                  y={-bracketH / 2}
                  width={bracketW}
                  height={bracketH}
                  rx="2"
                  fill="#2a2f35"
                  stroke="#0d1115"
                  strokeWidth="1.6"
                />
                <rect
                  x={-bracketW * 0.28}
                  y={-bracketH * 0.26}
                  width={bracketW * 0.56}
                  height={bracketH * 0.52}
                  rx="1"
                  fill="#14181c"
                />
              </g>
            );
          })}

          {/* Twin Large Angled Bevelled Silver-White Rear-View Mirrors (-132° and -48°) */}
          {mirrorSpecs.map(({ deg, tilt }) => {
            const p = ptOnBow(deg, 0.96);
            return (
              <g
                key={deg}
                transform={`translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) rotate(${tilt})`}
              >
                <rect
                  x={-mirrorW / 2}
                  y={-mirrorH / 2}
                  width={mirrorW}
                  height={mirrorH}
                  rx={mirrorH * 0.36}
                  fill="#1d232a"
                  stroke="#0a0d11"
                  strokeWidth="2.6"
                />
                <rect
                  x={-mirrorW / 2 + 4}
                  y={-mirrorH / 2 + 4}
                  width={mirrorW - 8}
                  height={mirrorH - 8}
                  rx={mirrorH * 0.28}
                  fill="url(#mirror-face-grad)"
                  stroke="#9ba4ae"
                  strokeWidth="1.2"
                />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
