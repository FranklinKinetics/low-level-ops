import { useEffect, useRef, useState } from 'react';

/**
 * Full-surround CT-156 Harvard II Freelook canopy bow hoop, 3 top bracket blocks,
 * twin large angled rear-view mirrors, perimeter rivets, and lower cockpit side tub walls.
 * Driven by ResizeObserver so the circular bow never distorts across portrait, landscape, or desktop.
 */
export function CockpitCanopySurround() {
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
  const cy = isPortrait ? h * 0.45 : h * 0.50;
  const rx = isPortrait ? w * 0.46 : Math.min(w * 0.47, h * 0.88);
  const ry = isPortrait ? Math.min(h * 0.39, w * 0.80) : h * 0.42;
  const bowThickness = isPortrait ? Math.max(22, Math.min(34, w * 0.072)) : Math.max(22, Math.min(38, h * 0.056));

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

  // Rivets evenly spaced from lower-left (150°) up to 210°, and -30° down to 30°
  const cleanRivetAngles = [
    150, 160, 170, 180, 190, 200, 210,
    -30, -20, -10, 0, 10, 20, 30,
  ];

  // Lower left/right cockpit tub side walls sweeping from mid-sides to bottom corners
  const leftWallTopY = startPt.y - bowThickness * 0.15;
  const rightWallTopY = endPt.y - bowThickness * 0.15;
  const leftTubD = `M 0,${Math.max(0, leftWallTopY - h * 0.04).toFixed(1)} L ${startPt.x.toFixed(1)},${leftWallTopY.toFixed(1)} L ${(cx - rx * 0.72).toFixed(1)},${h} L 0,${h} Z`;
  const rightTubD = `M ${w},${Math.max(0, rightWallTopY - h * 0.04).toFixed(1)} L ${endPt.x.toFixed(1)},${rightWallTopY.toFixed(1)} L ${(cx + rx * 0.72).toFixed(1)},${h} L ${w},${h} Z`;

  // Angled grey sill rails running from canopy bow feet inward/downward
  const leftRailStart = ptOnBow(154, 0.96);
  const leftRailEnd = { x: cx - rx * 0.68, y: h };
  const rightRailStart = ptOnBow(26, 0.96);
  const rightRailEnd = { x: cx + rx * 0.68, y: h };

  // Twin large curved white/light-grey rear-view mirrors tangent to upper arch (-132° and -48°)
  const mirrorW = bowThickness * (isPortrait ? 3.5 : 3.9);
  const mirrorH = bowThickness * (isPortrait ? 1.48 : 1.56);
  const mirrorSpecs = [
    { deg: -132, tilt: -42 },
    { deg: -48, tilt: 42 },
  ];

  // Three dark rectangular mounting bracket blocks along top crown (-103°, -90°, -77°)
  const bracketAngles = [-103, -90, -77];
  const bracketW = Math.max(9, bowThickness * 0.38);
  const bracketH = Math.max(14, bowThickness * 0.56);

  return (
    <div
      ref={wrapRef}
      id="cockpit-canopy-surround"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[15] overflow-hidden select-none"
    >
      {ready && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="block w-full h-full">
          <defs>
            <linearGradient id="canopy-tub-grad-l" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#12161c" />
              <stop offset="70%" stopColor="#1a2027" />
              <stop offset="100%" stopColor="#262e38" />
            </linearGradient>
            <linearGradient id="canopy-tub-grad-r" x1="1" y1="0" x2="0" y2="0">
              <stop offset="0%" stopColor="#12161c" />
              <stop offset="70%" stopColor="#1a2027" />
              <stop offset="100%" stopColor="#262e38" />
            </linearGradient>
          </defs>

          {/* Outer Lower Cockpit Side Tub Walls */}
          <path d={leftTubD} fill="url(#canopy-tub-grad-l)" stroke="#0d1117" strokeWidth="2" />
          <path d={rightTubD} fill="url(#canopy-tub-grad-r)" stroke="#0d1117" strokeWidth="2" />

          {/* Side Console Sill Lines & subtle cockpit wall ribs */}
          <line
            x1={0}
            y1={leftWallTopY + h * 0.14}
            x2={cx - rx * 0.8}
            y2={h}
            stroke="#0b0e12"
            strokeWidth="3"
          />
          <line
            x1={w}
            y1={rightWallTopY + h * 0.14}
            x2={cx + rx * 0.8}
            y2={h}
            stroke="#0b0e12"
            strokeWidth="3"
          />

          {/* Angled Grey Side Canopy Sill Rails */}
          <line
            x1={leftRailStart.x}
            y1={leftRailStart.y}
            x2={leftRailEnd.x}
            y2={leftRailEnd.y}
            stroke="#14181e"
            strokeWidth={bowThickness * 0.62}
            strokeLinecap="round"
          />
          <line
            x1={leftRailStart.x}
            y1={leftRailStart.y}
            x2={leftRailEnd.x}
            y2={leftRailEnd.y}
            stroke="#6a727b"
            strokeWidth={bowThickness * 0.44}
            strokeLinecap="round"
          />
          <line
            x1={rightRailStart.x}
            y1={rightRailStart.y}
            x2={rightRailEnd.x}
            y2={rightRailEnd.y}
            stroke="#14181e"
            strokeWidth={bowThickness * 0.62}
            strokeLinecap="round"
          />
          <line
            x1={rightRailStart.x}
            y1={rightRailStart.y}
            x2={rightRailEnd.x}
            y2={rightRailEnd.y}
            stroke="#6a727b"
            strokeWidth={bowThickness * 0.44}
            strokeLinecap="round"
          />

          {/* Side rail rivets */}
          {[0.2, 0.42, 0.64, 0.84].map((t) => (
            <g key={t}>
              <circle
                cx={leftRailStart.x + (leftRailEnd.x - leftRailStart.x) * t}
                cy={leftRailStart.y + (leftRailEnd.y - leftRailStart.y) * t}
                r="2.1"
                fill="#2b333c"
                stroke="#9ca6b0"
                strokeWidth="0.7"
              />
              <circle
                cx={rightRailStart.x + (rightRailEnd.x - rightRailStart.x) * t}
                cy={rightRailStart.y + (rightRailEnd.y - rightRailStart.y) * t}
                r="2.1"
                fill="#2b333c"
                stroke="#9ca6b0"
                strokeWidth="0.7"
              />
            </g>
          ))}

          {/* Top structural vertical gusset plate at crown (matches Screenshot_20261229-181022.png) */}
          <rect
            x={cx - rx * 0.24}
            y={0}
            width={rx * 0.48}
            height={Math.max(8, cy - ry + bowThickness * 0.52)}
            fill="#666e77"
            stroke="#14181e"
            strokeWidth="2.5"
          />
          <line
            x1={cx}
            y1={0}
            x2={cx}
            y2={Math.max(8, cy - ry + bowThickness * 0.5)}
            stroke="#3a4149"
            strokeWidth="2"
          />

          {/* Iconic Circular/Oval Light-Grey Metal CT-156 Canopy Bow Hoop */}
          {/* Outer dark seam */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#14181e"
            strokeWidth={bowThickness + 6}
            strokeLinecap="butt"
          />
          {/* Main matte aircraft-grey frame */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#727a82"
            strokeWidth={bowThickness}
            strokeLinecap="butt"
          />
          {/* Brushed inner highlight */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#9199a1"
            strokeWidth={Math.max(2, bowThickness * 0.14)}
            strokeLinecap="butt"
            opacity="0.75"
          />
          {/* Inner dark rubber canopy seal */}
          <path
            d={bowArcD}
            fill="none"
            stroke="#1c2229"
            strokeWidth={Math.max(3, bowThickness * 0.16)}
            strokeDasharray="none"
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
                r={Math.max(1.8, bowThickness * 0.085).toFixed(1)}
                fill="#2b333c"
                stroke="#a7b0b8"
                strokeWidth="0.75"
              />
            );
          })}

          {/* 3 Dark Rectangular Mounting Bracket Blocks along top crown (-103°, -90°, -77°) */}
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
                  fill="#2b3036"
                  stroke="#0d1115"
                  strokeWidth="1.6"
                />
                <rect
                  x={-bracketW * 0.3}
                  y={-bracketH * 0.25}
                  width={bracketW * 0.6}
                  height={bracketH * 0.5}
                  rx="1"
                  fill="#15191d"
                />
              </g>
            );
          })}

          {/* Twin Large Angled White/Light-Grey Rear-View Mirrors (-132° and -48°) */}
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
                  fill="#1e242b"
                  stroke="#0a0d11"
                  strokeWidth="2.5"
                />
                <rect
                  x={-mirrorW / 2 + 4}
                  y={-mirrorH / 2 + 4}
                  width={mirrorW - 8}
                  height={mirrorH - 8}
                  rx={mirrorH * 0.28}
                  fill="#d8dde2"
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
