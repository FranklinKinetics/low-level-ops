import * as THREE from 'three';
import { setCt156Level } from './ooda/ui-kit/ct156-blender.js';
import {
  aimCockpitCamera,
  createCockpitMount,
  CT156_FT_PER_UNIT,
} from './ooda/ui-kit/ct156-cockpit.js';
import {
  createCt156Model,
  disposeCt156Model,
  setControls,
  setPropStopped,
} from './ooda/ui-kit/ct156-model.js';
import {
  getCockpitDpr,
  getCockpitFovDeg,
  isMobileDevice,
  type CockpitDetail,
  type Ct156PickResult,
  type SharedCameraFrame,
} from './cockpitFov';
import type { SimSnapshot } from '../engine/types';

export type { CockpitDetail, Ct156PickResult, SharedCameraFrame };
export { getCockpitFovDeg };

export interface Ct156EngineHud {
  torquePct?: number;
  npPct?: number;
  n1Pct?: number;
  ittC?: number;
  fuelFlowPph?: number;
  oilPsi?: number;
  oilTempC?: number;
  hydPsi?: number;
  fuelLeftLb?: number;
  fuelRightLb?: number;
  volts?: number;
  amps?: number;
  ioatC?: number;
  lights?: string[];
  blurred?: boolean;
  gsKt?: number;
  groundTrackDeg?: number;
  targetTrackDeg?: number;
  distNm?: number;
  wpName?: string;
  legTag?: string;
  eteText?: string;
}

export interface Ct156CockpitHud {
  pitchDeg?: number;
  bankDeg?: number;
  altFt?: number;
  g?: number;
  kias?: number;
  headingDeg?: number;
  vsFpm?: number;
  aoaUnits?: number;
  turnRateDps?: number;
  slipNorm?: number;
  speedBrake?: boolean;
  gear?: number;
  flaps?: 'UP' | 'TO' | 'LDG' | number;
  torquePct?: number;
  engineRunning?: boolean;
  oatC?: number;
  controls?: { roll: number; pitch: number };
  engine?: Ct156EngineHud | null;
  blurred?: boolean;
  clockText?: string;
  clockPreIp?: boolean;
  targetTrackDeg?: number;
  gsKt?: number;
  distNm?: number;
}

type Ct156CockpitMount = ReturnType<typeof createCockpitMount>;

const DEG2RAD = Math.PI / 180;
const SUN_AZ_DEG = 215; // warm late-afternoon Saskatchewan sun
const SUN_EL_DEG = 34;

function formatChronometer(snap: SimSnapshot): { clockText: string; clockPreIp: boolean } {
  if (!snap.ipCrossed && snap.preIpRemainingSec > 0.05) {
    const secs = Math.max(1, Math.ceil(snap.preIpRemainingSec));
    return { clockText: `T-${String(secs).padStart(2, '0')}`, clockPreIp: true };
  }
  const sec = Math.max(0, Math.floor(snap.legSimTime));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return { clockText: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`, clockPreIp: false };
}

function formatMmSs(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software/i.test(renderer);
  } catch {
    return false;
  }
}

export function buildCockpitHud(snap: SimSnapshot): Ct156CockpitHud {
  const { clockText, clockPreIp } = formatChronometer(snap);
  const leg = snap.route.legs[snap.legNumber - 1];
  const distNm = Math.max(0, leg.distanceNm - snap.legDistanceNm);
  const isVisual = snap.altitudeMode === 'visual';
  const altFt = isVisual ? Math.round(snap.mslAltitudeFt) : Math.round(snap.altitudeFt);
  const blurred = snap.focusZone === 'outside';

  const torquePct = snap.torquePct;
  const tNorm = Math.max(0, Math.min(1, torquePct / 100));
  const fuelTotal = Math.max(0, snap.systems.fuel.value);
  const lights: string[] = [];
  if (fuelTotal <= 300 || snap.systems.fuel.status === 'caution') lights.push('FUEL');
  if (snap.systems.hydraulics.status === 'caution') lights.push('HYD');
  if (snap.systems.oilPressure.status === 'caution') lights.push('OIL');
  if (snap.systems.engineTemp.status === 'caution') lights.push('ITT');

  const wpName = !snap.ipCrossed ? 'IP' : snap.legNumber === 1 ? 'TP1' : 'TP2';
  const eteSec = (distNm / Math.max(60, snap.groundSpeedKts)) * 3600;
  const eteText = formatMmSs(eteSec);

  return {
    pitchDeg: snap.pitchDeg,
    bankDeg: snap.bankDeg,
    altFt,
    g: 1 + Math.abs(snap.bankDeg) * 0.018,
    kias: snap.iasKts,
    headingDeg: snap.headingDeg,
    vsFpm: snap.vsiFpm,
    aoaUnits: 5.5 + snap.pitchDeg * 0.35,
    turnRateDps: Math.max(-6, Math.min(6, snap.bankDeg * 0.14)),
    slipNorm: 0,
    speedBrake: false,
    gear: 0,
    flaps: 'UP',
    torquePct,
    engineRunning: true,
    oatC: 14,
    controls: {
      roll: Math.max(-1, Math.min(1, snap.bankDeg / 35)),
      pitch: Math.max(-1, Math.min(1, snap.pitchDeg / 12)),
    },
    blurred,
    clockText,
    clockPreIp,
    targetTrackDeg: snap.plannedTrackDeg,
    gsKt: snap.groundSpeedKts,
    distNm,
    engine: {
      torquePct,
      npPct: 100,
      n1Pct: 62 + 36 * tNorm,
      ittC: snap.systems.engineTemp.value,
      fuelFlowPph: 600, // CT-156 Harvard II 10 lb/min = 600 pph
      oilPsi: snap.systems.oilPressure.value,
      oilTempC: 78,
      hydPsi: snap.systems.hydraulics.value,
      fuelLeftLb: fuelTotal * 0.5,
      fuelRightLb: fuelTotal * 0.5,
      volts: 28.0,
      amps: 35,
      ioatC: 14,
      lights,
      blurred,
      gsKt: snap.groundSpeedKts,
      groundTrackDeg: snap.groundTrackDeg,
      targetTrackDeg: snap.plannedTrackDeg,
      distNm,
      wpName,
      legTag: `LEG ${snap.legNumber}`,
      eteText,
    },
  };
}

export class Ct156CockpitScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly shipRoot: THREE.Group;
  private readonly mount: Ct156CockpitMount;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly worldSun: THREE.Vector3;
  private readonly invQuat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private lastRoll = NaN;
  private lastPitch = NaN;
  private lastW = 0;
  private lastH = 0;
  private lastNowMs = 0;
  private propAngle = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, detail: CockpitDetail = 'detailed') {
    this.canvas = canvas;
    setCt156Level('performance');

    const isSoftware = detectSoftwareWebGL();
    const isMobile = isMobileDevice();
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !isSoftware && !isMobile,
      logarithmicDepthBuffer: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(getCockpitDpr());

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.15, 60);

    // Daylight sky fill + warm prairie sun (matches ooda-loop traffic lighting rig)
    this.hemi = new THREE.HemisphereLight('#a8ccf2', '#5c4d38', 0.48);
    this.sun = new THREE.DirectionalLight('#ffe3b8', 3.4);
    this.sun.castShadow = false;
    const az = SUN_AZ_DEG * DEG2RAD;
    const el = SUN_EL_DEG * DEG2RAD;
    // World frame matching aircraft local axes when heading=0 (North): +X = North, +Y = West, +Z = Up
    const worldE = Math.sin(az) * Math.cos(el);
    const worldN = Math.cos(az) * Math.cos(el);
    const worldU = Math.sin(el);
    this.worldSun = new THREE.Vector3(worldN, -worldE, worldU).normalize();
    this.sun.position.copy(this.worldSun).multiplyScalar(1000);
    this.scene.add(this.hemi, this.sun, this.sun.target);

    // CT-156 Harvard II airframe + front cockpit (procedural exterior, optional GLB cockpit)
    this.shipRoot = createCt156Model(THREE, {
      paint: 'harvard',
      number: 156101,
      level: 'performance',
    });
    this.shipRoot.scale.setScalar(CT156_FT_PER_UNIT);
    this.shipRoot.updateMatrixWorld(true);
    this.scene.add(this.shipRoot);
    setPropStopped(this.shipRoot, false);

    // Keep blurred prop disc faint from pilot eye for clear outward view
    const discMat = (this.shipRoot.userData?.ct156?.disc as THREE.Mesh | undefined)?.material as
      | THREE.MeshBasicMaterial
      | THREE.MeshStandardMaterial
      | undefined;
    if (discMat && 'opacity' in discMat) {
      discMat.opacity = 0.16;
    }

    this.mount = createCockpitMount(THREE, {
      doc: document,
      liveEngine: true,
      useGlb: detail === 'detailed',
      mobile: isMobile,
      onTextureReady: () => {},
    });
    this.mount.mount(this.shipRoot, 'front');
  }

  render(frame: SharedCameraFrame): void {
    if (this.disposed) return;
    const w = Math.max(300, Math.floor(frame.width));
    const h = Math.max(200, Math.floor(frame.height));

    if (w !== this.lastW || h !== this.lastH) {
      this.lastW = w;
      this.lastH = h;
      this.renderer.setPixelRatio(getCockpitDpr());
      this.renderer.setSize(w, h, false);
    }

    // Rotate sun into aircraft body frame (+X nose, +Y left, +Z up)
    // Heading turns around +Z (clockwise heading => -yawDeg), pitch around +Y (-pitchDeg for nose up), bank around +X (+bankDeg right wing down)
    this.euler.set(
      frame.bankDeg * DEG2RAD,
      -frame.pitchDeg * DEG2RAD,
      -frame.headingDeg * DEG2RAD,
      'ZYX',
    );
    this.invQuat.setFromEuler(this.euler).invert();
    this.sun.position.copy(this.worldSun).applyQuaternion(this.invQuat).multiplyScalar(1000);

    // Animate spinning prop blades subtly
    const dt =
      this.lastNowMs > 0 ? Math.min(0.05, Math.max(0.001, (frame.nowMs - this.lastNowMs) / 1000)) : 1 / 60;
    this.lastNowMs = frame.nowMs;
    const d = this.shipRoot.userData?.ct156 as { prop?: THREE.Object3D; disc?: THREE.Mesh } | undefined;
    if (d?.prop) {
      this.propAngle = (this.propAngle + dt * 28) % (Math.PI * 2);
      d.prop.rotation.x = this.propAngle;
    }
    if (d?.disc) {
      const m = d.disc.material as THREE.Material & { opacity?: number };
      if (m && typeof m.opacity === 'number' && m.opacity > 0.2) {
        m.opacity = 0.16;
      }
    }

    // Animate control surfaces only when attitude changed noticeably
    const rollNorm = Math.max(-1, Math.min(1, frame.bankDeg / 35));
    const pitchNorm = Math.max(-1, Math.min(1, frame.pitchDeg / 12));
    if (
      !Number.isFinite(this.lastRoll) ||
      Math.abs(rollNorm - this.lastRoll) > 0.004 ||
      Math.abs(pitchNorm - this.lastPitch) > 0.004
    ) {
      this.lastRoll = rollNorm;
      this.lastPitch = pitchNorm;
      setControls(this.shipRoot, {
        roll: rollNorm,
        pitch: pitchNorm,
        flaps: 'UP',
      });
    }

    // Align camera with PrairieRenderer3D:
    // PrairieRenderer3D uses +lookYawDeg = RIGHT, ct156-cockpit uses +yawDeg = LEFT.
    aimCockpitCamera(THREE, this.camera, this.shipRoot, {
      seat: 'front',
      yawDeg: -frame.lookYawDeg,
      pitchDeg: frame.lookPitchDeg,
      width: w,
      height: h,
      zoomed: frame.zoomed,
      near: 0.15,
    });
    if (Math.abs(this.camera.fov - frame.fovYDeg) > 0.01 || this.camera.far !== 60) {
      this.camera.fov = frame.fovYDeg;
      this.camera.far = 60;
      this.camera.updateProjectionMatrix();
    }

    const hud = buildCockpitHud(frame.snapshot);
    this.mount.update(hud, frame.nowMs, this.camera);

    this.renderer.render(this.scene, this.camera);
  }

  pickAtClientPoint(clientX: number, clientY: number): Ct156PickResult {
    if (this.disposed) return { hitPanel: false, screenKey: null };
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { hitPanel: false, screenKey: null };

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -(((clientY - rect.top) / rect.height) * 2 - 1);

    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hits = this.raycaster.intersectObject(this.shipRoot, true);
    for (const hit of hits) {
      const obj = hit.object as THREE.Mesh;
      if (!obj.isMesh || !obj.visible) continue;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const name = (obj.name || '').toLowerCase();
      // Skip transparent canopy glass, screen glare glass, prop disc, and pilot probe
      if (
        name.includes('glass') ||
        name.includes('canopy-glass') ||
        name.includes('disc') ||
        name.includes('probe') ||
        mats.some((m) => m?.transparent)
      ) {
        continue;
      }

      const quadKeys = obj.userData?.ct156QuadKeys as Array<{ key: string; name: string }> | undefined;
      if (quadKeys && typeof hit.faceIndex === 'number') {
        const qIdx = Math.floor(hit.faceIndex / 2);
        const info = quadKeys[qIdx];
        if (info?.key) {
          return { hitPanel: true, screenKey: info.key };
        }
      }

      // Check if hit lies on the forward instrument panel / glareshield / lower pedestal
      const localPt = hit.point.clone().divideScalar(CT156_FT_PER_UNIT);
      // In root frame, panel sits around x > 2.2 ft (scaled from unit coords)
      const localFtX = localPt.x * CT156_FT_PER_UNIT;
      const localFtZ = localPt.z * CT156_FT_PER_UNIT;
      if (localFtX > 3.6 && localFtZ < 2.25) {
        const nearestKey = this.pickNearestInstrumentKey(clientX, clientY, rect);
        return { hitPanel: true, screenKey: nearestKey };
      }
      // If hit canopy bow / mirror / nose cowling ahead, stop ray and treat as outside click
      return { hitPanel: false, screenKey: null };
    }

    return { hitPanel: false, screenKey: null };
  }

  private pickNearestInstrumentKey(
    clientX: number,
    clientY: number,
    rect: DOMRect,
  ): string | null {
    const interactive = new Set([
      'clock',
      'gps',
      'rmu',
      'audio',
      'trq',
      'itt',
      'np',
      'annun',
      'eadi',
      'ehsi',
      'asi',
      'alt',
      'vsi',
    ]);
    const maxDistPx = isMobileDevice() ? 44 : 36;
    let bestKey: string | null = null;
    let bestDist = maxDistPx;
    const worldPt = new THREE.Vector3();

    this.shipRoot.traverse((node) => {
      const m = node as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      const quadKeys = m.userData?.ct156QuadKeys as Array<{ key: string; name: string }> | undefined;
      const centers = m.userData?.ct156QuadCenters as Array<[number, number, number]> | undefined;
      if (!quadKeys || !centers) return;
      for (let i = 0; i < quadKeys.length; i++) {
        const rawKey = quadKeys[i]?.key?.toLowerCase();
        if (!rawKey || !interactive.has(rawKey)) continue;
        const c = centers[i];
        if (!c) continue;
        worldPt.set(c[0], c[1], c[2]).applyMatrix4(m.matrixWorld).project(this.camera);
        if (worldPt.z < -1 || worldPt.z > 1) continue;
        const px = rect.left + (worldPt.x * 0.5 + 0.5) * rect.width;
        const py = rect.top + (-worldPt.y * 0.5 + 0.5) * rect.height;
        const d = Math.hypot(clientX - px, clientY - py);
        if (d < bestDist) {
          bestDist = d;
          bestKey = quadKeys[i].key;
        }
      }
    });

    return bestKey;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mount.dispose();
    disposeCt156Model(this.shipRoot);
    this.scene.remove(this.shipRoot, this.hemi, this.sun, this.sun.target);
    this.hemi.dispose?.();
    this.sun.dispose?.();
    this.renderer.dispose();
  }
}
