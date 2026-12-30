// True 6-DOF WebGL 3D flight camera & Esri World Imagery satellite tile renderer.
// Replaces MapLibre in the forward windscreen so altitude, pitch, bank, and lateral
// movement all feed one exact 3D view-projection matrix with zero horizon glitching.

import { getEffectiveDpr, isMobileDevice } from '../cockpit3d/cockpitFov';

const DEG2RAD = Math.PI / 180;
const EARTH_CIRCUMFERENCE_M = 40075016.68557849;
const MAX_CACHE_TILES = 140;
const TILE_FADE_MS = 250;

export interface CameraBasis {
  forward: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
  heightM: number;
  fovYRad: number;
  aspect: number;
}

export function latLngToNormMercator(lat: number, lng: number): { nx: number; ny: number } {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin(clampedLat * DEG2RAD);
  const nx = (lng + 180) / 360;
  const ny = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
  return { nx, ny };
}

/**
 * Right-handed world space: +X = East, +Y = Up, -Z = North, +Z = South.
 * Positive pitchDeg pitches nose UP (horizon moves down).
 * Positive bankDeg banks RIGHT (right horizon moves up, left moves down).
 */
export function buildCameraBasis(opts: {
  headingDeg: number;
  pitchDeg: number;
  bankDeg: number;
  altitudeFt: number;
  lookDownDeg: number;
  fovYDeg: number;
  aspect: number;
  lookYawDeg?: number;
  lookPitchDeg?: number;
}): CameraBasis {
  const yaw = opts.headingDeg * DEG2RAD;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);

  const forward0: [number, number, number] = [sinY, 0, -cosY];
  const right0: [number, number, number] = [cosY, 0, sinY];
  const up0: [number, number, number] = [0, 1, 0];

  const lookYaw = opts.lookYawDeg ?? 0;
  const lookPitch = opts.lookPitchDeg ?? 0;

  if (Math.abs(lookYaw) < 1e-4 && Math.abs(lookPitch) < 1e-4) {
    const pitchRad = (opts.pitchDeg - opts.lookDownDeg) * DEG2RAD;
    const cosP = Math.cos(pitchRad);
    const sinP = Math.sin(pitchRad);

    const forward: [number, number, number] = [
      cosP * forward0[0] + sinP * up0[0],
      cosP * forward0[1] + sinP * up0[1],
      cosP * forward0[2] + sinP * up0[2],
    ];
    const up1: [number, number, number] = [
      -sinP * forward0[0] + cosP * up0[0],
      -sinP * forward0[1] + cosP * up0[1],
      -sinP * forward0[2] + cosP * up0[2],
    ];

    const rollRad = opts.bankDeg * DEG2RAD;
    const cosR = Math.cos(rollRad);
    const sinR = Math.sin(rollRad);

    const right: [number, number, number] = [
      cosR * right0[0] - sinR * up1[0],
      cosR * right0[1] - sinR * up1[1],
      cosR * right0[2] - sinR * up1[2],
    ];
    const up: [number, number, number] = [
      sinR * right0[0] + cosR * up1[0],
      sinR * right0[1] + cosR * up1[1],
      sinR * right0[2] + cosR * up1[2],
    ];

    return {
      forward,
      right,
      up,
      heightM: Math.max(12, opts.altitudeFt * 0.3048),
      fovYRad: opts.fovYDeg * DEG2RAD,
      aspect: Math.max(0.25, opts.aspect),
    };
  }

  // Full aircraft attitude basis (pitch -> roll), then pilot free-look head rotation (yaw around acUp, pitch around headRight)
  const acPitchRad = opts.pitchDeg * DEG2RAD;
  const cosAP = Math.cos(acPitchRad);
  const sinAP = Math.sin(acPitchRad);
  const acFwd: [number, number, number] = [
    cosAP * forward0[0] + sinAP * up0[0],
    cosAP * forward0[1] + sinAP * up0[1],
    cosAP * forward0[2] + sinAP * up0[2],
  ];
  const acUp1: [number, number, number] = [
    -sinAP * forward0[0] + cosAP * up0[0],
    -sinAP * forward0[1] + cosAP * up0[1],
    -sinAP * forward0[2] + cosAP * up0[2],
  ];

  const rollRad = opts.bankDeg * DEG2RAD;
  const cosR = Math.cos(rollRad);
  const sinR = Math.sin(rollRad);
  const acRight: [number, number, number] = [
    cosR * right0[0] - sinR * acUp1[0],
    cosR * right0[1] - sinR * acUp1[1],
    cosR * right0[2] - sinR * acUp1[2],
  ];
  const acUp: [number, number, number] = [
    sinR * right0[0] + cosR * acUp1[0],
    sinR * right0[1] + cosR * acUp1[1],
    sinR * right0[2] + cosR * acUp1[2],
  ];

  // Positive lookYawDeg looks RIGHT (+acRight); negative looks LEFT (-acRight)
  const hyRad = lookYaw * DEG2RAD;
  const cosHY = Math.cos(hyRad);
  const sinHY = Math.sin(hyRad);
  const hFwd: [number, number, number] = [
    cosHY * acFwd[0] + sinHY * acRight[0],
    cosHY * acFwd[1] + sinHY * acRight[1],
    cosHY * acFwd[2] + sinHY * acRight[2],
  ];
  const hRight: [number, number, number] = [
    -sinHY * acFwd[0] + cosHY * acRight[0],
    -sinHY * acFwd[1] + cosHY * acRight[1],
    -sinHY * acFwd[2] + cosHY * acRight[2],
  ];

  // Pitch around head right vector (lookPitch - lookDownDeg)
  const hpRad = (lookPitch - opts.lookDownDeg) * DEG2RAD;
  const cosHP = Math.cos(hpRad);
  const sinHP = Math.sin(hpRad);
  const forward: [number, number, number] = [
    cosHP * hFwd[0] + sinHP * acUp[0],
    cosHP * hFwd[1] + sinHP * acUp[1],
    cosHP * hFwd[2] + sinHP * acUp[2],
  ];
  const up: [number, number, number] = [
    -sinHP * hFwd[0] + cosHP * acUp[0],
    -sinHP * hFwd[1] + cosHP * acUp[1],
    -sinHP * hFwd[2] + cosHP * acUp[2],
  ];

  return {
    forward,
    right: hRight,
    up,
    heightM: Math.max(12, opts.altitudeFt * 0.3048),
    fovYRad: opts.fovYDeg * DEG2RAD,
    aspect: Math.max(0.25, opts.aspect),
  };
}

/** Projects a local world point (relative to aircraft XZ on the ground plane y=0) into NDC [-1..1]. */
export function projectWorldPoint(
  basis: CameraBasis,
  worldX: number,
  worldY: number,
  worldZ: number,
): { ndcX: number; ndcY: number; depthM: number } | null {
  const dx = worldX;
  const dy = worldY - basis.heightM;
  const dz = worldZ;

  const vz = dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2];
  if (vz <= 1.0) return null;

  const vx = dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2];
  const vy = dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2];
  const tanHalf = Math.tan(basis.fovYRad / 2);

  return {
    ndcX: vx / (vz * tanHalf * basis.aspect),
    ndcY: vy / (vz * tanHalf),
    depthM: vz,
  };
}

const SKY_VERT = `
attribute vec2 aPos;
varying vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const SKY_FRAG = `
precision highp float;
varying vec2 vNdc;

uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uTanHalf;
uniform float uAspect;
uniform float uCamHeight;
uniform vec2 uOriginMeters;

const vec3 FOG_COLOR = vec3(0.812, 0.878, 0.910); // #cfe0e8
const vec3 SKY_MID   = vec3(0.427, 0.651, 0.847); // #6da6d8
const vec3 SKY_TOP   = vec3(0.169, 0.424, 0.710); // #2b6cb5

void main() {
  vec3 ray = normalize(
    uForward +
    (vNdc.x * uTanHalf * uAspect) * uRight +
    (vNdc.y * uTanHalf) * uUp
  );

  if (ray.y >= 0.0) {
    float h = clamp(ray.y, 0.0, 1.0);
    float band1 = smoothstep(0.0, 0.14, h);
    float band2 = smoothstep(0.10, 0.52, h);
    vec3 sky = mix(FOG_COLOR, SKY_MID, band1);
    sky = mix(sky, SKY_TOP, band2);
    gl_FragColor = vec4(sky, 1.0);
    return;
  }

  // Exact flat-plane prairie fallback (always fills below horizon so zero blank frames ever appear)
  float t = min(-uCamHeight / ray.y, 26000.0);
  vec2 wxz = uOriginMeters + ray.xz * t;

  // Subtle Saskatchewan mile-section grid + field variation
  vec2 cell = floor(wxz / 804.67);
  float hash = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
  vec3 baseGreen = vec3(0.39, 0.45, 0.30);
  vec3 baseTan   = vec3(0.56, 0.52, 0.37);
  vec3 baseDark  = vec3(0.31, 0.38, 0.25);
  vec3 ground = mix(baseGreen, baseTan, smoothstep(0.25, 0.75, hash));
  ground = mix(ground, baseDark, step(0.78, hash) * 0.45);

  // Subtle section road lines
  vec2 gUv = abs(fract(wxz / 1609.34) - 0.5);
  float roadMask = smoothstep(0.492, 0.498, max(gUv.x, gUv.y));
  ground = mix(ground, vec3(0.62, 0.58, 0.50), roadMask * (1.0 - smoothstep(1500.0, 9000.0, t)) * 0.65);

  float fog = 1.0 - exp(-pow(t / 10500.0, 1.5));
  gl_FragColor = vec4(mix(ground, FOG_COLOR, clamp(fog, 0.0, 1.0)), 1.0);
}
`;

const TILE_VERT = `
attribute vec3 aPos;
attribute vec2 aUv;
uniform mat4 uViewProj;
uniform float uCamHeight;
varying vec2 vUv;
varying vec3 vRelPos;
void main() {
  vUv = aUv;
  vRelPos = vec3(aPos.x, aPos.y - uCamHeight, aPos.z);
  gl_Position = uViewProj * vec4(vRelPos, 1.0);
}
`;

const TILE_FRAG = `
precision highp float;
varying vec2 vUv;
varying vec3 vRelPos;
uniform sampler2D uTex;
uniform float uAlpha;

const vec3 FOG_COLOR = vec3(0.812, 0.878, 0.910); // #cfe0e8

void main() {
  vec3 tex = texture2D(uTex, vUv).rgb;
  // Gentle daytime lift & contrast
  tex = clamp((tex - 0.5) * 1.06 + 0.52, 0.0, 1.0);
  float luma = dot(tex, vec3(0.299, 0.587, 0.114));
  tex = mix(vec3(luma), tex, 1.06);

  float dist = length(vRelPos.xz);
  float fog = 1.0 - exp(-pow(dist / 10500.0, 1.5));
  vec3 color = mix(tex, FOG_COLOR, clamp(fog, 0.0, 1.0));
  gl_FragColor = vec4(color, uAlpha);
}
`;

interface TileEntry {
  key: string;
  z: number;
  x: number;
  y: number;
  texture: WebGLTexture | null;
  loaded: boolean;
  failed: boolean;
  loadedAtMs: number;
  lastUsedFrame: number;
  img: HTMLImageElement;
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('Unable to create WebGL shader');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || 'Shader compile error';
    gl.deleteShader(sh);
    throw new Error(info);
  }
  return sh;
}

function createProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Unable to create WebGL program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

/** Build column-major OpenGL view-projection matrix matching CameraBasis (origin at camera). */
function buildViewProjMatrix(basis: CameraBasis, near = 4.0, far = 30000.0): Float32Array {
  const [rx, ry, rz] = basis.right;
  const [ux, uy, uz] = basis.up;
  const [fx, fy, fz] = basis.forward;

  const f = 1.0 / Math.tan(basis.fovYRad / 2);
  const nf = 1.0 / (near - far);

  // Projection (column-major):
  // [ f/aspect, 0, 0, 0 ]
  // [ 0, f, 0, 0 ]
  // [ 0, 0, (far+near)*nf, -1 ]
  // [ 0, 0, 2*far*near*nf, 0 ]
  const p00 = f / basis.aspect;
  const p11 = f;
  const p22 = (far + near) * nf;
  const p32 = 2 * far * near * nf;

  // View rows (camera looks down -Z in view space, so row2 = -forward):
  // row0 = right, row1 = up, row2 = -forward
  const m = new Float32Array(16);
  // Column 0 (multiplied by x)
  m[0] = p00 * rx;
  m[1] = p11 * ux;
  m[2] = p22 * -fx;
  m[3] = fx;
  // Column 1 (multiplied by y)
  m[4] = p00 * ry;
  m[5] = p11 * uy;
  m[6] = p22 * -fy;
  m[7] = fy;
  // Column 2 (multiplied by z)
  m[8] = p00 * rz;
  m[9] = p11 * uz;
  m[10] = p22 * -fz;
  m[11] = fz;
  // Column 3 (translation = 0 since vRelPos is already camera-relative)
  m[12] = 0;
  m[13] = 0;
  m[14] = p32;
  m[15] = 0;
  return m;
}

export class PrairieRenderer3D {
  private gl: WebGLRenderingContext;
  private anisoExt: EXT_texture_filter_anisotropic | null = null;
  private maxAniso = 1;
  private skyProg: WebGLProgram;
  private tileProg: WebGLProgram;
  private skyQuadBuf: WebGLBuffer;
  private tileVertBuf: WebGLBuffer;
  private tiles = new Map<string, TileEntry>();
  private readonly isMobile = isMobileDevice();
  private readonly maxConcurrentLoads = this.isMobile ? 4 : 6;
  private activeLoads = 0;
  private frameCounter = 0;
  private disposed = false;

  // Cached uniform/attrib locations
  private skyLoc: {
    aPos: number;
    uForward: WebGLUniformLocation | null;
    uRight: WebGLUniformLocation | null;
    uUp: WebGLUniformLocation | null;
    uTanHalf: WebGLUniformLocation | null;
    uAspect: WebGLUniformLocation | null;
    uCamHeight: WebGLUniformLocation | null;
    uOriginMeters: WebGLUniformLocation | null;
  };
  private tileLoc: {
    aPos: number;
    aUv: number;
    uViewProj: WebGLUniformLocation | null;
    uCamHeight: WebGLUniformLocation | null;
    uTex: WebGLUniformLocation | null;
    uAlpha: WebGLUniformLocation | null;
  };
  private quadVerts = new Float32Array(20); // 4 vertices * (x, y, z, u, v)

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', {
      antialias: !this.isMobile,
      alpha: false,
      depth: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL not available');
    }
    this.gl = gl;

    this.anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
    if (this.anisoExt) {
      this.maxAniso = Math.min(8, gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1);
    }

    this.skyProg = createProgram(gl, SKY_VERT, SKY_FRAG);
    this.tileProg = createProgram(gl, TILE_VERT, TILE_FRAG);

    const skyQuadBuf = gl.createBuffer();
    if (!skyQuadBuf) throw new Error('Unable to create sky buffer');
    this.skyQuadBuf = skyQuadBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const tileVertBuf = gl.createBuffer();
    if (!tileVertBuf) throw new Error('Unable to create tile buffer');
    this.tileVertBuf = tileVertBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tileVertBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.quadVerts.byteLength, gl.DYNAMIC_DRAW);

    this.skyLoc = {
      aPos: gl.getAttribLocation(this.skyProg, 'aPos'),
      uForward: gl.getUniformLocation(this.skyProg, 'uForward'),
      uRight: gl.getUniformLocation(this.skyProg, 'uRight'),
      uUp: gl.getUniformLocation(this.skyProg, 'uUp'),
      uTanHalf: gl.getUniformLocation(this.skyProg, 'uTanHalf'),
      uAspect: gl.getUniformLocation(this.skyProg, 'uAspect'),
      uCamHeight: gl.getUniformLocation(this.skyProg, 'uCamHeight'),
      uOriginMeters: gl.getUniformLocation(this.skyProg, 'uOriginMeters'),
    };
    this.tileLoc = {
      aPos: gl.getAttribLocation(this.tileProg, 'aPos'),
      aUv: gl.getAttribLocation(this.tileProg, 'aUv'),
      uViewProj: gl.getUniformLocation(this.tileProg, 'uViewProj'),
      uCamHeight: gl.getUniformLocation(this.tileProg, 'uCamHeight'),
      uTex: gl.getUniformLocation(this.tileProg, 'uTex'),
      uAlpha: gl.getUniformLocation(this.tileProg, 'uAlpha'),
    };

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  private getOrLoadTile(z: number, tx: number, ty: number): TileEntry | null {
    const key = `${z}/${ty}/${tx}`;
    const existing = this.tiles.get(key);
    if (existing) {
      existing.lastUsedFrame = this.frameCounter;
      return existing;
    }

    if (this.activeLoads >= this.maxConcurrentLoads) {
      return null;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    const entry: TileEntry = {
      key,
      z,
      x: tx,
      y: ty,
      texture: null,
      loaded: false,
      failed: false,
      loadedAtMs: 0,
      lastUsedFrame: this.frameCounter,
      img,
    };

    let settled = false;
    const settle = () => {
      if (!settled) {
        settled = true;
        this.activeLoads = Math.max(0, this.activeLoads - 1);
      }
    };
    this.activeLoads++;

    img.onload = () => {
      settle();
      if (this.disposed) return;
      const gl = this.gl;
      try {
        const tex = gl.createTexture();
        if (!tex) {
          entry.failed = true;
          return;
        }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        if (this.anisoExt && this.maxAniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.maxAniso);
        }
        entry.texture = tex;
        entry.loaded = true;
        entry.loadedAtMs = performance.now();
      } catch {
        entry.failed = true;
      }
    };
    img.onerror = () => {
      settle();
      entry.failed = true;
    };
    img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;

    this.tiles.set(key, entry);
    this.evictIfNeeded();
    return entry;
  }

  private evictIfNeeded(): void {
    if (this.tiles.size <= MAX_CACHE_TILES) return;
    const entries = Array.from(this.tiles.values()).sort(
      (a, b) => a.lastUsedFrame - b.lastUsedFrame,
    );
    while (this.tiles.size > MAX_CACHE_TILES && entries.length > 0) {
      const oldest = entries.shift()!;
      if (oldest.texture) {
        this.gl.deleteTexture(oldest.texture);
      }
      if (!oldest.loaded && !oldest.failed) {
        this.activeLoads = Math.max(0, this.activeLoads - 1);
        oldest.failed = true;
      }
      oldest.img.onload = null;
      oldest.img.onerror = null;
      this.tiles.delete(oldest.key);
    }
  }

  public render(
    basis: CameraBasis,
    lat: number,
    lng: number,
    nowMs: number,
  ): { loadedTileCount: number } {
    if (this.disposed) return { loadedTileCount: 0 };
    const gl = this.gl;
    this.frameCounter++;

    const canvas = gl.canvas as HTMLCanvasElement;
    const dpr = getEffectiveDpr();
    const cssW = Math.max(1, Math.floor(canvas.clientWidth || 300));
    const cssH = Math.max(1, Math.floor(canvas.clientHeight || 200));
    const targetW = Math.floor(cssW * dpr);
    const targetH = Math.floor(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    gl.viewport(0, 0, targetW, targetH);

    const { nx: acNx, ny: acNy } = latLngToNormMercator(lat, lng);
    const metersPerNorm = EARTH_CIRCUMFERENCE_M * Math.cos(lat * DEG2RAD);
    const tanHalf = Math.tan(basis.fovYRad / 2);

    // ── Pass 1: Fullscreen Analytic Daytime Sky + Infinite Procedural Prairie Dome ──
    gl.useProgram(this.skyProg);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadBuf);
    gl.enableVertexAttribArray(this.skyLoc.aPos);
    gl.vertexAttribPointer(this.skyLoc.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3f(this.skyLoc.uForward, basis.forward[0], basis.forward[1], basis.forward[2]);
    gl.uniform3f(this.skyLoc.uRight, basis.right[0], basis.right[1], basis.right[2]);
    gl.uniform3f(this.skyLoc.uUp, basis.up[0], basis.up[1], basis.up[2]);
    gl.uniform1f(this.skyLoc.uTanHalf, tanHalf);
    gl.uniform1f(this.skyLoc.uAspect, basis.aspect);
    gl.uniform1f(this.skyLoc.uCamHeight, basis.heightM);
    gl.uniform2f(
      this.skyLoc.uOriginMeters,
      (acNx * metersPerNorm) % 160934.0,
      (acNy * metersPerNorm) % 160934.0,
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // ── Pass 2: True 3D Geodetic Esri Satellite Tiles (lean rings for 5G/mobile) ──
    const viewProj = buildViewProjMatrix(basis);
    gl.useProgram(this.tileProg);
    gl.enable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tileVertBuf);
    gl.enableVertexAttribArray(this.tileLoc.aPos);
    gl.vertexAttribPointer(this.tileLoc.aPos, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(this.tileLoc.aUv);
    gl.vertexAttribPointer(this.tileLoc.aUv, 2, gl.FLOAT, false, 20, 12);
    gl.uniformMatrix4fv(this.tileLoc.uViewProj, false, viewProj);
    gl.uniform1f(this.tileLoc.uCamHeight, basis.heightM);
    gl.uniform1i(this.tileLoc.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);

    let loadedTileCount = 0;
    const drawRing = (z: number, radius: number) => {
      const n = 1 << z;
      const cx = Math.floor(acNx * n);
      const cy = Math.floor(acNy * n);
      const v = this.quadVerts;

      for (let dy = -radius; dy <= radius; dy++) {
        const ty = cy + dy;
        if (ty < 0 || ty >= n) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const tx = ((cx + dx) % n + n) % n;
          const entry = this.getOrLoadTile(z, tx, ty);
          if (!entry || !entry.loaded || !entry.texture) continue;
          loadedTileCount++;

          const alpha = Math.max(0, Math.min(1, (nowMs - entry.loadedAtMs) / TILE_FADE_MS));
          if (alpha <= 0.001) continue;

          // Float64-relative local meters from aircraft (keeps precision crisp!)
          const x0 = (tx / n - acNx) * metersPerNorm;
          const x1 = ((tx + 1) / n - acNx) * metersPerNorm;
          const z0 = (ty / n - acNy) * metersPerNorm;
          const z1 = ((ty + 1) / n - acNy) * metersPerNorm;

          // Triangle strip order: NW, NE, SW, SE (matching WebGL UNPACK_FLIP_Y_WEBGL = 0)
          v[0] = x0; v[1] = 0; v[2] = z0; v[3] = 0; v[4] = 0;
          v[5] = x1; v[6] = 0; v[7] = z0; v[8] = 1; v[9] = 0;
          v[10] = x0; v[11] = 0; v[12] = z1; v[13] = 0; v[14] = 1;
          v[15] = x1; v[16] = 0; v[17] = z1; v[18] = 1; v[19] = 1;

          gl.bufferSubData(gl.ARRAY_BUFFER, 0, v);
          gl.bindTexture(gl.TEXTURE_2D, entry.texture);
          gl.uniform1f(this.tileLoc.uAlpha, alpha);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
    };

    if (this.isMobile) {
      // Mobile 5G budget: 3×3 z=12 base + 3×3 z=13 detail (18 tiles max instead of 50)
      drawRing(12, 1);
      drawRing(13, 1);
    } else {
      // Desktop: 5×5 z=12 base + 3×3 z=14 crisp foreground (34 tiles instead of 50)
      drawRing(12, 2);
      drawRing(14, 1);
    }

    return { loadedTileCount };
  }

  public dispose(): void {
    this.disposed = true;
    const gl = this.gl;
    for (const entry of this.tiles.values()) {
      if (entry.texture) gl.deleteTexture(entry.texture);
      entry.img.onload = null;
      entry.img.onerror = null;
    }
    this.tiles.clear();
    gl.deleteBuffer(this.skyQuadBuf);
    gl.deleteBuffer(this.tileVertBuf);
    gl.deleteProgram(this.skyProg);
    gl.deleteProgram(this.tileProg);
  }
}
