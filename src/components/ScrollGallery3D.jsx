import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { isVideoUrl } from '../utils/media';
import { GALLERY_STATIONS } from '../data/galleryStations';

// =============================================================================
// CAMERA CONTRACT: EXACT TIMED SPLINE KEYFRAMES (progress 0.0 -> 1.0)
// Entrance Atrium sits cleanly at z = +7..+16 so ZERO artwork is awkwardly
// half-sliced on the edges at progress = 0.00. Camera glides strictly along
// the spline with lerp = 0.08 — no free orbit, no erratic mouse-look.
// =============================================================================
const CAMERA_KEYFRAMES_DESKTOP = [
  // 0.00 — Grand Entrance Atrium: clean symmetrical gallery sightline
  { t: 0.0, pos: [0.0, 2.02, 13.8], look: [0.0, 2.05, -6.0] },
  // 0.11 — Gliding into the first exhibition bay
  { t: 0.11, pos: [0.55, 2.08, 7.6], look: [-2.4, 2.18, 2.9] },
  // 0.22 — Station 1: Left Wall Artwork 01 (Artwork on Left, Caption on Right)
  { t: 0.22, pos: [-0.12, 2.16, 3.25], look: [-5.12, 2.22, 2.32] },
  // 0.32 — Smooth S-curve glide across the reflective walnut floor
  { t: 0.32, pos: [-0.35, 2.08, -0.7], look: [2.1, 2.18, -4.6] },
  // 0.42 — Station 2: Right Wall Artwork 02 (Artwork on Right, Caption on Left)
  { t: 0.42, pos: [0.12, 2.16, -4.25], look: [5.12, 2.22, -5.18] },
  // 0.52 — Gliding past the central museum bench toward Bay 3
  { t: 0.52, pos: [0.45, 2.08, -8.2], look: [-2.2, 2.18, -12.1] },
  // 0.61 — Station 3: Left Wall Artwork 03 (Artwork on Left, Caption on Right)
  { t: 0.61, pos: [-0.12, 2.16, -11.75], look: [-5.12, 2.22, -12.68] },
  // 0.71 — Sweeping cleanly into Bay 4
  { t: 0.71, pos: [-0.35, 2.08, -15.7], look: [2.2, 2.18, -19.6] },
  // 0.79 — Station 4: Right Wall Artwork 04 (Artwork on Right, Caption on Left)
  { t: 0.79, pos: [0.12, 2.16, -19.25], look: [5.12, 2.22, -20.18] },
  // 0.87 — Turning gracefully toward the Grand Focal End Wall
  { t: 0.87, pos: [-0.1, 2.16, -21.4], look: [-0.65, 2.3, -27.82] },
  // 0.94 — Station 5: Grand Focal End Wall Artwork 05 (Artwork on Right, Caption on Left)
  { t: 0.94, pos: [-0.2, 2.22, -22.25], look: [-1.1, 2.34, -27.82] },
  // 1.00 — Poised finale forward glide before releasing into the rest of the page
  { t: 1.0, pos: [-0.15, 2.24, -23.0], look: [-0.95, 2.35, -27.82] },
];

const CAMERA_KEYFRAMES_MOBILE = [
  { t: 0.0, pos: [0.0, 2.02, 13.8], look: [0.0, 2.0, -6.0] },
  { t: 0.11, pos: [0.45, 2.04, 7.6], look: [-2.2, 2.05, 3.25] },
  { t: 0.22, pos: [0.58, 2.02, 3.25], look: [-5.12, 1.98, 3.25] },
  { t: 0.32, pos: [-0.25, 2.04, -0.7], look: [2.0, 2.02, -4.25] },
  { t: 0.42, pos: [-0.58, 2.02, -4.25], look: [5.12, 1.98, -4.25] },
  { t: 0.52, pos: [0.25, 2.04, -8.2], look: [-2.0, 2.02, -11.75] },
  { t: 0.61, pos: [0.58, 2.02, -11.75], look: [-5.12, 1.98, -11.75] },
  { t: 0.71, pos: [-0.25, 2.04, -15.7], look: [2.0, 2.02, -19.25] },
  { t: 0.79, pos: [-0.58, 2.02, -19.25], look: [5.12, 1.98, -19.25] },
  { t: 0.87, pos: [0.0, 2.08, -21.4], look: [0.0, 2.06, -27.82] },
  { t: 0.94, pos: [0.0, 2.08, -22.0], look: [0.0, 2.06, -27.82] },
  { t: 1.0, pos: [0.0, 2.1, -22.8], look: [0.0, 2.08, -27.82] },
];

function catmullRomValue(p0, p1, p2, p3, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
  );
}

function sampleTimedCamera(t, outPos, outLook, isCompact) {
  const keyframes = isCompact ? CAMERA_KEYFRAMES_MOBILE : CAMERA_KEYFRAMES_DESKTOP;
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  let idx = 0;
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    if (clamped >= keyframes[i].t && clamped <= keyframes[i + 1].t) {
      idx = i;
      break;
    }
  }
  const k0 = keyframes[Math.max(0, idx - 1)];
  const k1 = keyframes[idx];
  const k2 = keyframes[Math.min(keyframes.length - 1, idx + 1)];
  const k3 = keyframes[Math.min(keyframes.length - 1, idx + 2)];

  const span = Math.max(0.0001, k2.t - k1.t);
  const localU = THREE.MathUtils.clamp((clamped - k1.t) / span, 0, 1);

  outPos.set(
    catmullRomValue(k0.pos[0], k1.pos[0], k2.pos[0], k3.pos[0], localU),
    catmullRomValue(k0.pos[1], k1.pos[1], k2.pos[1], k3.pos[1], localU),
    catmullRomValue(k0.pos[2], k1.pos[2], k2.pos[2], k3.pos[2], localU)
  );

  outLook.set(
    catmullRomValue(k0.look[0], k1.look[0], k2.look[0], k3.look[0], localU),
    catmullRomValue(k0.look[1], k1.look[1], k2.look[1], k3.look[1], localU),
    catmullRomValue(k0.look[2], k1.look[2], k2.look[2], k3.look[2], localU)
  );
}

// =============================================================================
// PROCEDURAL PHOTOREALISTIC PBR TEXTURE SYNTHESIS (Diffuse + Normal + Roughness)
// =============================================================================

// Generates a real tangent-space Normal Map from a grayscale height canvas
function buildNormalMapFromHeight(heightCanvas, strength = 1.4, maxAniso = 8) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x, y) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#2E2622');
  const disposables = [];

  const domeGeo = new THREE.SphereGeometry(22, 36, 24);
  const posAttr = domeGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const topCol = new THREE.Color('#E8DDD4');
  const midCol = new THREE.Color('#5A4D45');
  const botCol = new THREE.Color('#1B1613');
  const tmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i += 1) {
    const yNorm = THREE.MathUtils.clamp(posAttr.getY(i) / 22, -1, 1);
    if (yNorm >= 0) {
      tmp.copy(midCol).lerp(topCol, Math.pow(yNorm, 0.75));
    } else {
      tmp.copy(midCol).lerp(botCol, Math.pow(-yNorm, 0.75));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    toneMapped: false,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  disposables.push(domeGeo, domeMat);

  const addPanel = (w, h, pos, rgb) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2]),
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  addPanel(14, 5, [0, 9, 0], [2.6, 2.35, 2.05]);
  addPanel(5, 8, [-9, 4, 4], [1.4, 1.35, 1.3]);
  addPanel(5, 8, [9, 3, -2], [1.6, 1.15, 0.95]);

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  disposables.forEach((d) => d.dispose());
  return envRT;
}

// High-res Architectural Travertine Limestone Plaster with Baked Corner AO + Normal Map
function createArchitecturalPlasterSet(maxAniso) {
  const size = 1024;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d');

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d');

  // Rich mid-warm architectural limestone base (NOT washed-out white!)
  dCtx.fillStyle = '#D9CCC0';
  dCtx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  // Layered lime-plaster mineral trowel variation
  for (let i = 0; i < 650; i += 1) {
    const x = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * size;
    const y = ((Math.sin(i * 78.233) * 19341.123) % 1 + 1) % 1 * size;
    const rx = 28 + ((i * 41) % 110);
    const ry = 18 + ((i * 23) % 68);
    const isLight = i % 3 !== 0;

    const grad = dCtx.createRadialGradient(x, y, 2, x, y, rx);
    grad.addColorStop(
      0,
      isLight ? 'rgba(240, 230, 220, 0.22)' : 'rgba(176, 157, 142, 0.16)'
    );
    grad.addColorStop(1, 'rgba(217, 204, 192, 0)');
    dCtx.fillStyle = grad;
    dCtx.beginPath();
    dCtx.ellipse(x, y, rx, ry, (i % 7) * 0.4, 0, Math.PI * 2);
    dCtx.fill();

    const hGrad = hCtx.createRadialGradient(x, y, 1, x, y, rx * 0.7);
    hGrad.addColorStop(0, isLight ? 'rgba(175, 175, 175, 0.2)' : 'rgba(85, 85, 85, 0.2)');
    hGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
    hCtx.fillStyle = hGrad;
    hCtx.beginPath();
    hCtx.ellipse(x, y, rx * 0.7, ry * 0.7, 0, 0, Math.PI * 2);
    hCtx.fill();
  }

  // Fine mineral grain pores for crisp close-up HD feel
  for (let i = 0; i < 2400; i += 1) {
    const x = ((i * 397) % size);
    const y = ((i * 613) % size);
    const a = 0.04 + (i % 5) * 0.015;
    dCtx.fillStyle = i % 2 === 0 ? `rgba(120, 102, 88, ${a})` : `rgba(250, 244, 238, ${a})`;
    dCtx.fillRect(x, y, 2, 2);
    hCtx.fillStyle = i % 2 === 0 ? 'rgba(95,95,95,0.22)' : 'rgba(160,160,160,0.22)';
    hCtx.fillRect(x, y, 2, 2);
  }

  // Subtle architectural stone panel reveal joints
  dCtx.strokeStyle = 'rgba(112, 95, 82, 0.18)';
  dCtx.lineWidth = 2;
  hCtx.strokeStyle = 'rgba(40, 40, 40, 0.55)';
  hCtx.lineWidth = 3;
  for (let x = 256; x < size; x += 256) {
    dCtx.beginPath();
    dCtx.moveTo(x, 0);
    dCtx.lineTo(x, size);
    dCtx.stroke();

    hCtx.beginPath();
    hCtx.moveTo(x, 0);
    hCtx.lineTo(x, size);
    hCtx.stroke();
  }

  // Baked Architectural Ambient Occlusion at Ceiling Cove (top) & Floor Skirting (bottom)
  const aoGrad = dCtx.createLinearGradient(0, 0, 0, size);
  aoGrad.addColorStop(0, 'rgba(38, 28, 22, 0.34)');
  aoGrad.addColorStop(0.12, 'rgba(38, 28, 22, 0.07)');
  aoGrad.addColorStop(0.45, 'rgba(255, 246, 236, 0.05)');
  aoGrad.addColorStop(0.84, 'rgba(38, 28, 22, 0.08)');
  aoGrad.addColorStop(1, 'rgba(32, 23, 18, 0.38)');
  dCtx.fillStyle = aoGrad;
  dCtx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAniso;

  const normalMap = buildNormalMapFromHeight(hCanvas, 0.9, maxAniso);
  normalMap.wrapT = THREE.ClampToEdgeWrapping;

  return { map, normalMap };
}

// High-res Honed Smoked Walnut Wood-Plank Floor (Diffuse + Normal + Roughness)
function createSmokedWalnutFloorSet(maxAniso) {
  const size = 1024;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d');

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d');

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');

  // Rich smoked walnut dark architectural floor
  dCtx.fillStyle = '#3A2E27';
  dCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#888888';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#585858';
  rCtx.fillRect(0, 0, size, size);

  const plankCols = 8;
  const plankW = size / plankCols;
  const plankH = size / 2;

  for (let col = 0; col < plankCols; col += 1) {
    const offset = (col % 2) * (plankH * 0.5);
    for (let row = -1; row < 3; row += 1) {
      const px = col * plankW;
      const py = row * plankH + offset;
      const seed = col * 19 + row * 37 + 11;

      // Subtle rich walnut plank tone variation
      const toneShift = ((seed * 13) % 18) - 9;
      const r = 64 + toneShift;
      const g = 50 + Math.round(toneShift * 0.8);
      const b = 42 + Math.round(toneShift * 0.7);
      dCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      dCtx.fillRect(px + 2, py + 2, plankW - 4, plankH - 4);

      // Roughness subtle variation per plank
      const roughVal = 76 + ((seed * 17) % 36);
      rCtx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
      rCtx.fillRect(px + 2, py + 2, plankW - 4, plankH - 4);

      // Fine longitudinal wood grain fibers
      for (let gLine = 0; gLine < 28; gLine += 1) {
        const gx = px + 4 + ((gLine * 4.5 + (seed % 7)) % (plankW - 8));
        dCtx.strokeStyle =
          gLine % 2 === 0 ? 'rgba(30, 22, 17, 0.24)' : 'rgba(110, 88, 74, 0.14)';
        dCtx.lineWidth = 1 + (gLine % 2);
        dCtx.beginPath();
        dCtx.moveTo(gx, py + 2);
        dCtx.bezierCurveTo(
          gx + Math.sin(seed + gLine) * 4,
          py + plankH * 0.33,
          gx - Math.cos(seed + gLine) * 4,
          py + plankH * 0.66,
          gx,
          py + plankH - 2
        );
        dCtx.stroke();

        hCtx.strokeStyle = gLine % 2 === 0 ? 'rgba(110,110,110,0.22)' : 'rgba(155,155,155,0.2)';
        hCtx.lineWidth = 1;
        hCtx.beginPath();
        hCtx.moveTo(gx, py + 2);
        hCtx.lineTo(gx, py + plankH - 2);
        hCtx.stroke();
      }

      // Crisp plank bevel joints
      dCtx.strokeStyle = '#1C1511';
      dCtx.lineWidth = 3;
      dCtx.strokeRect(px + 1, py + 1, plankW - 2, plankH - 2);

      hCtx.strokeStyle = '#202020';
      hCtx.lineWidth = 4;
      hCtx.strokeRect(px + 1, py + 1, plankW - 2, plankH - 2);

      rCtx.strokeStyle = '#E0E0E0';
      rCtx.lineWidth = 3;
      rCtx.strokeRect(px + 1, py + 1, plankW - 2, plankH - 2);
    }
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3.5, 14);
  map.anisotropy = maxAniso;

  const normalMap = buildNormalMapFromHeight(hCanvas, 1.35, maxAniso);
  normalMap.repeat.set(3.5, 14);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3.5, 14);
  roughnessMap.anisotropy = maxAniso;

  return { map, normalMap, roughnessMap };
}

function createSoftShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(18, 12, 9, 0.62)');
  grad.addColorStop(0.55, 'rgba(18, 12, 9, 0.28)');
  grad.addColorStop(1, 'rgba(18, 12, 9, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

function createSpotlightConeTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.2, size * 0.03, size * 0.5, size * 0.48, size * 0.5);
  grad.addColorStop(0, 'rgba(255, 240, 218, 0.52)');
  grad.addColorStop(0.45, 'rgba(255, 224, 194, 0.2)');
  grad.addColorStop(1, 'rgba(255, 224, 194, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrandedEditorialFallback(project, idx) {
  const w = 800;
  const h = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1E1A18';
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.45, 340);
  grad.addColorStop(0, 'rgba(230, 111, 82, 0.45)');
  grad.addColorStop(1, 'rgba(30, 26, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(244, 176, 157, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 56, w - 112, h - 112);

  ctx.fillStyle = '#F4B09D';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`VEZTA STUDIO • 0${idx + 1}`, w / 2, 130);

  ctx.fillStyle = '#FAF3ED';
  ctx.font = '600 46px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project?.title || `Work 0${idx + 1}`, w / 2, h * 0.52);

  ctx.fillStyle = '#B8AAA0';
  ctx.font = '400 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project?.category || 'Creative Direction', w / 2, h * 0.58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function resolveProjectMedia(project) {
  if (!project) return { url: null, isVideo: false };
  if (project.image && !isVideoUrl(project.image)) {
    return { url: project.image, isVideo: false };
  }
  if (Array.isArray(project.images)) {
    const imgUrl = project.images.find((u) => u && !isVideoUrl(u));
    if (imgUrl) return { url: imgUrl, isVideo: false };
  }
  if (project.image && isVideoUrl(project.image)) {
    return { url: project.image, isVideo: true };
  }
  return { url: null, isVideo: false };
}

export default function ScrollGallery3D({
  projects = [],
  targetProgressRef,
  smoothProgressRef,
  onProgressTick,
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const onProgressTickRef = useRef(onProgressTick);

  useEffect(() => {
    onProgressTickRef.current = onProgressTick;
  }, [onProgressTick]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: false,
        antialias: true,
        powerPreference: 'high-performance',
        stencil: false,
        depth: true,
      });
    } catch {
      return undefined;
    }

    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy() || 4, 16);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#27201C');
    // Subtle deep architectural distance depth — ZERO milky white washout!
    scene.fog = new THREE.FogExp2('#2D2520', 0.0115);

    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 80);

    const disposables = [];
    const videoElements = [];
    const track = (obj) => {
      disposables.push(obj);
      return obj;
    };

    // Balanced Museum Studio HDRI
    const envRT = createStudioEnvironment(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.9;

    // Controlled Architectural Lighting Hierarchy (Rich tonal shadows + bright gallery focal spots)
    const hemiLight = new THREE.HemisphereLight('#FFF4E6', '#2B211C', 0.62);
    scene.add(hemiLight);

    const skylightKey = new THREE.DirectionalLight('#FFF3E3', 0.58);
    skylightKey.position.set(1.5, 9.0, 6.0);
    scene.add(skylightKey);

    // Subtle warm ceiling bounce along the central walkway
    const atriumGlow = new THREE.PointLight('#FFEAD4', 11, 16, 1.8);
    atriumGlow.position.set(0, 4.9, 10.5);
    scene.add(atriumGlow);

    // =========================================================================
    // PHOTOREALISTIC PBR ARCHITECTURAL MATERIALS
    // =========================================================================
    const plasterSet = createArchitecturalPlasterSet(maxAniso);
    track(plasterSet.map);
    track(plasterSet.normalMap);

    const floorSet = createSmokedWalnutFloorSet(maxAniso);
    track(floorSet.map);
    track(floorSet.normalMap);
    track(floorSet.roughnessMap);

    const shadowTex = track(createSoftShadowTexture());
    const coneTex = track(createSpotlightConeTexture());

    const sidePlasterMap = track(plasterSet.map.clone());
    sidePlasterMap.repeat.set(5.5, 1);
    sidePlasterMap.needsUpdate = true;

    const sidePlasterNorm = track(plasterSet.normalMap.clone());
    sidePlasterNorm.repeat.set(5.5, 1);
    sidePlasterNorm.needsUpdate = true;

    const sideWallMat = track(
      new THREE.MeshStandardMaterial({
        map: sidePlasterMap,
        normalMap: sidePlasterNorm,
        normalScale: new THREE.Vector2(0.35, 0.35),
        color: new THREE.Color('#E8DDD3'),
        roughness: 0.84,
        metalness: 0.02,
      })
    );

    const endWallMat = track(
      new THREE.MeshStandardMaterial({
        map: plasterSet.map,
        normalMap: plasterSet.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        color: new THREE.Color('#E6DAD0'),
        roughness: 0.82,
        metalness: 0.02,
      })
    );

    const pierStoneMat = track(
      new THREE.MeshStandardMaterial({
        map: plasterSet.map,
        normalMap: plasterSet.normalMap,
        normalScale: new THREE.Vector2(0.3, 0.3),
        color: new THREE.Color('#CFC1B4'),
        roughness: 0.78,
        metalness: 0.04,
      })
    );

    const darkWalnutCeilingMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#342923'),
        roughness: 0.62,
        metalness: 0.08,
      })
    );

    const cofferPlasterMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#DDD0C5'),
        roughness: 0.88,
        metalness: 0.0,
      })
    );

    const skylightDiffuserMat = track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF7EB'),
        toneMapped: false,
      })
    );

    const shadowGapTrimMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#1A1614'),
        roughness: 0.45,
        metalness: 0.35,
      })
    );

    const frameBronzeMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#1B1715'),
        roughness: 0.28,
        metalness: 0.42,
        clearcoat: 0.45,
        clearcoatRoughness: 0.25,
      })
    );

    const matboardMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#F5EFE8'),
        roughness: 0.92,
        metalness: 0.0,
      })
    );

    const brushedBrassMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#D6A583'),
        metalness: 0.9,
        roughness: 0.22,
        clearcoat: 0.35,
        envMapIntensity: 1.4,
      })
    );

    const cognacLeatherMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#964A36'),
        roughness: 0.44,
        metalness: 0.04,
        sheen: 0.5,
        sheenRoughness: 0.45,
        sheenColor: new THREE.Color('#D99B84'),
        clearcoat: 0.18,
      })
    );

    // =========================================================================
    // 1. PHOTOREALISTIC DUAL-LAYER REFLECTIVE WALNUT GALLERY FLOOR
    //    Real-time planar Reflector underneath a semi-transparent smoked walnut
    //    wood floor -> crisp architectural reflections + tactile wood grain!
    // =========================================================================
    const corridorLen = 48;
    const corridorCenterZ = -6.0;
    const wallX = 5.2;
    const ceilingY = 5.6;

    const floorGeo = track(new THREE.PlaneGeometry(10.8, corridorLen));
    const floorReflector = new Reflector(floorGeo, {
      clipBias: 0.004,
      textureWidth: 1024,
      textureHeight: 1024,
      color: 0x9b8c82,
    });
    floorReflector.rotation.x = -Math.PI / 2;
    floorReflector.position.set(0, 0, corridorCenterZ);
    floorReflector.renderOrder = 0;
    scene.add(floorReflector);
    disposables.push(floorReflector);

    const walnutFinishMat = track(
      new THREE.MeshPhysicalMaterial({
        map: floorSet.map,
        normalMap: floorSet.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: floorSet.roughnessMap,
        roughness: 0.36,
        metalness: 0.08,
        clearcoat: 0.55,
        clearcoatRoughness: 0.22,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    const floorOverlay = new THREE.Mesh(floorGeo, walnutFinishMat);
    floorOverlay.rotation.x = -Math.PI / 2;
    floorOverlay.position.set(0, 0.006, corridorCenterZ);
    floorOverlay.renderOrder = 1;
    scene.add(floorOverlay);

    // =========================================================================
    // 2. ARCHITECTURAL WALLS, MONOLITHIC PIERS & DEEP WALNUT COFFER CEILING
    // =========================================================================
    const sideWallGeo = track(new THREE.PlaneGeometry(corridorLen, ceilingY));
    const leftWall = new THREE.Mesh(sideWallGeo, sideWallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-wallX, ceilingY / 2, corridorCenterZ);
    scene.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, sideWallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(wallX, ceilingY / 2, corridorCenterZ);
    scene.add(rightWall);

    const endWallGeo = track(new THREE.PlaneGeometry(10.8, ceilingY));
    const endWall = new THREE.Mesh(endWallGeo, endWallMat);
    endWall.position.set(0, ceilingY / 2, -28.0);
    scene.add(endWall);

    const entranceBackWall = new THREE.Mesh(endWallGeo, endWallMat);
    entranceBackWall.rotation.y = Math.PI;
    entranceBackWall.position.set(0, ceilingY / 2, 17.5);
    scene.add(entranceBackWall);

    // Crisp Dark Shadow-Gap Architectural Baseboards
    const baseboardGeo = track(new THREE.BoxGeometry(0.06, 0.16, corridorLen));
    [-wallX + 0.03, wallX - 0.03].forEach((x) => {
      const base = new THREE.Mesh(baseboardGeo, shadowGapTrimMat);
      base.position.set(x, 0.08, corridorCenterZ);
      scene.add(base);
    });
    const endBase = new THREE.Mesh(
      track(new THREE.BoxGeometry(10.4, 0.16, 0.06)),
      shadowGapTrimMat
    );
    endBase.position.set(0, 0.08, -27.97);
    scene.add(endBase);

    // Sculpted Walnut Ceiling Frame + Recessed Skylight Coffer Wells (Zero thin wire clutter!)
    const ceilingMain = new THREE.Mesh(
      track(new THREE.PlaneGeometry(10.8, corridorLen)),
      darkWalnutCeilingMat
    );
    ceilingMain.rotation.x = Math.PI / 2;
    ceilingMain.position.set(0, ceilingY, corridorCenterZ);
    scene.add(ceilingMain);

    // Monolithic Architectural Piers & Overhead Walnut Beams dividing the gallery bays
    const pierZs = [7.0, -0.5, -8.0, -15.5, -23.0];
    const pierGeo = track(new THREE.BoxGeometry(0.5, ceilingY, 0.68));
    const pierTrimGeo = track(new THREE.BoxGeometry(0.035, ceilingY, 0.7));
    const beamGeo = track(new THREE.BoxGeometry(10.4, 0.44, 0.66));

    pierZs.forEach((z) => {
      const lPier = new THREE.Mesh(pierGeo, pierStoneMat);
      lPier.position.set(-wallX + 0.24, ceilingY / 2, z);
      scene.add(lPier);

      const lBrassInlay = new THREE.Mesh(pierTrimGeo, brushedBrassMat);
      lBrassInlay.position.set(-wallX + 0.495, ceilingY / 2, z);
      scene.add(lBrassInlay);

      const rPier = new THREE.Mesh(pierGeo, pierStoneMat);
      rPier.position.set(wallX - 0.24, ceilingY / 2, z);
      scene.add(rPier);

      const rBrassInlay = new THREE.Mesh(pierTrimGeo, brushedBrassMat);
      rBrassInlay.position.set(wallX - 0.495, ceilingY / 2, z);
      scene.add(rBrassInlay);

      const beam = new THREE.Mesh(beamGeo, darkWalnutCeilingMat);
      beam.position.set(0, ceilingY - 0.22, z);
      scene.add(beam);
    });

    // Recessed Skylight Coffers centered cleanly in each bay
    const baySkylightZs = [10.8, 3.25, -4.25, -11.75, -19.25, -25.4];
    const cofferRimGeo = track(new THREE.BoxGeometry(3.4, 0.14, 4.6));
    const diffuserGeo = track(new THREE.PlaneGeometry(3.0, 4.2));

    baySkylightZs.forEach((z) => {
      const rim = new THREE.Mesh(cofferRimGeo, cofferPlasterMat);
      rim.position.set(0, ceilingY - 0.06, z);
      scene.add(rim);

      const diffuser = new THREE.Mesh(diffuserGeo, skylightDiffuserMat);
      diffuser.rotation.x = Math.PI / 2;
      diffuser.position.set(0, ceilingY - 0.135, z);
      scene.add(diffuser);
    });

    // Grand Focal End Wall Architectural Niche Framing
    const nichePillarGeo = track(new THREE.BoxGeometry(0.28, 4.5, 0.34));
    const nicheLintelGeo = track(new THREE.BoxGeometry(5.56, 0.28, 0.34));
    const nicheL = new THREE.Mesh(nichePillarGeo, pierStoneMat);
    nicheL.position.set(-2.64, 2.25, -27.84);
    scene.add(nicheL);
    const nicheR = new THREE.Mesh(nichePillarGeo, pierStoneMat);
    nicheR.position.set(2.64, 2.25, -27.84);
    scene.add(nicheR);
    const nicheTop = new THREE.Mesh(nicheLintelGeo, pierStoneMat);
    nicheTop.position.set(0, 4.58, -27.84);
    scene.add(nicheTop);

    // =========================================================================
    // 3. MINIMALIST MUSEUM LEATHER & WALNUT BENCH (Human Scale & Depth Anchor)
    // =========================================================================
    const benchGroup = new THREE.Group();
    benchGroup.position.set(0, 0, -8.0);
    scene.add(benchGroup);

    const benchShadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(2.2, 3.8)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        })
      )
    );
    benchShadow.rotation.x = -Math.PI / 2;
    benchShadow.position.y = 0.014;
    benchShadow.renderOrder = 2;
    benchGroup.add(benchShadow);

    // Sculpted Walnut Bench Plinth Legs
    const benchLegGeo = track(new THREE.BoxGeometry(0.95, 0.32, 0.14));
    [-1.12, 1.12].forEach((zOff) => {
      const leg = new THREE.Mesh(benchLegGeo, darkWalnutCeilingMat);
      leg.position.set(0, 0.16, zOff);
      benchGroup.add(leg);
    });
    const benchBeam = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.84, 0.1, 2.65)),
      darkWalnutCeilingMat
    );
    benchBeam.position.set(0, 0.31, 0);
    benchGroup.add(benchBeam);

    // Cognac Leather Cushion Seat
    const benchSeat = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.08, 0.14, 2.9)),
      cognacLeatherMat
    );
    benchSeat.position.set(0, 0.43, 0);
    benchGroup.add(benchSeat);

    // Subtle Brass Cushion Accent Rail
    const benchBrass = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.09, 0.018, 2.91)),
      brushedBrassMat
    );
    benchBrass.position.set(0, 0.355, 0);
    benchGroup.add(benchBrass);

    // =========================================================================
    // 4. REAL 3D MITERED SHADOW-BOX MUSEUM FRAMES + FOCUSED GALLERY SPOTLIGHTS
    // =========================================================================
    const textureLoader = new THREE.TextureLoader();
    textureLoader.setCrossOrigin('anonymous');

    // Use exact ordered project list passed from Hero so every artwork & caption matches 1-to-1
    const displayList = projects.length > 0 ? projects : [];

    GALLERY_STATIONS.forEach((station, idx) => {
      const project = displayList[idx % Math.max(1, displayList.length)] || null;

      const frameRoot = new THREE.Group();
      frameRoot.position.set(station.position[0], station.position[1], station.position[2]);
      frameRoot.rotation.y = station.rotationY;
      scene.add(frameRoot);

      // Dramatic Focused Real SpotLight illuminating this exact artwork bay
      const spot = new THREE.SpotLight('#FFEBD2', station.wall === 'end' ? 28 : 22, 12, 0.56, 0.78, 1.65);
      const localSpotPos = new THREE.Vector3(0, 2.35, 2.25);
      localSpotPos.applyAxisAngle(new THREE.Vector3(0, 1, 0), station.rotationY);
      spot.position.set(
        station.position[0] + localSpotPos.x,
        station.position[1] + localSpotPos.y,
        station.position[2] + localSpotPos.z
      );
      spot.target.position.set(station.position[0], station.position[1], station.position[2]);
      scene.add(spot);
      scene.add(spot.target);

      // Subtle warm spotlight wall halo directly above & behind frame
      const washPlane = new THREE.Mesh(
        track(new THREE.PlaneGeometry(station.frameMaxW * 1.85, station.frameMaxH * 1.75)),
        track(
          new THREE.MeshBasicMaterial({
            map: coneTex,
            transparent: true,
            opacity: 0.34,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        )
      );
      washPlane.position.set(0, 0.28, 0.008);
      frameRoot.add(washPlane);

      // Crisp Soft Drop Shadow directly behind the 3D shadow-box frame
      const dropShadow = new THREE.Mesh(
        track(new THREE.PlaneGeometry(1, 1)),
        track(
          new THREE.MeshBasicMaterial({
            map: shadowTex,
            transparent: true,
            opacity: 0.58,
            depthWrite: false,
          })
        )
      );
      dropShadow.position.set(0.05, -0.09, 0.014);
      frameRoot.add(dropShadow);

      // Recessed Backboard + Warm Ivory Cotton Matboard
      const backPlate = new THREE.Mesh(track(new THREE.BoxGeometry(1, 1, 0.04)), frameBronzeMat);
      backPlate.position.z = 0.02;
      frameRoot.add(backPlate);

      const matboard = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), matboardMat);
      matboard.position.z = 0.044;
      frameRoot.add(matboard);

      // Hairline recessed mat-cut shadow border around artwork
      const artBevelShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), shadowGapTrimMat);
      artBevelShadow.position.z = 0.047;
      frameRoot.add(artBevelShadow);

      // Crisp High-Anisotropy Artwork Canvas
      const fallbackTex = track(createBrandedEditorialFallback(project, idx));
      const artMat = track(
        new THREE.MeshStandardMaterial({
          map: fallbackTex,
          emissiveMap: fallbackTex,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveIntensity: 0.14,
          roughness: 0.26,
          metalness: 0.02,
        })
      );
      const artPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), artMat);
      artPlane.position.z = 0.052;
      frameRoot.add(artPlane);

      // 4 REAL 3D Shadow-Box Frame Rails (creates authentic physical recessed rabbet depth!)
      const railTop = new THREE.Mesh(track(new THREE.BoxGeometry(1, 1, 1)), frameBronzeMat);
      const railBot = new THREE.Mesh(track(new THREE.BoxGeometry(1, 1, 1)), frameBronzeMat);
      const railLeft = new THREE.Mesh(track(new THREE.BoxGeometry(1, 1, 1)), frameBronzeMat);
      const railRight = new THREE.Mesh(track(new THREE.BoxGeometry(1, 1, 1)), frameBronzeMat);
      frameRoot.add(railTop, railBot, railLeft, railRight);

      // Sleek Brushed-Brass Museum Picture Light Bar mounted above the frame
      const picLightGroup = new THREE.Group();
      const lightWallMount = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.46, 0.07, 0.04)),
        shadowGapTrimMat
      );
      picLightGroup.add(lightWallMount);

      [-0.16, 0.16].forEach((xArm) => {
        const arm = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.022, 0.022, 0.42)),
          brushedBrassMat
        );
        arm.position.set(xArm, 0, 0.21);
        picLightGroup.add(arm);
      });

      const shadeCyl = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.036, 0.036, 0.92, 24)),
        brushedBrassMat
      );
      shadeCyl.rotation.z = Math.PI / 2;
      shadeCyl.position.set(0, -0.01, 0.42);
      picLightGroup.add(shadeCyl);

      const bulbStrip = new THREE.Mesh(
        track(new THREE.PlaneGeometry(0.84, 0.035)),
        skylightDiffuserMat
      );
      bulbStrip.rotation.x = Math.PI / 2;
      bulbStrip.position.set(0, -0.046, 0.42);
      picLightGroup.add(bulbStrip);
      frameRoot.add(picLightGroup);

      // Brushed Brass Gallery Plaque beside bottom-right corner
      const plaque = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.14, 0.016)), brushedBrassMat);
      frameRoot.add(plaque);

      const applyArtworkAspect = (aspect) => {
        const safeAspect = THREE.MathUtils.clamp(aspect || 0.84, 0.66, 1.68);
        let artW = station.frameMaxW;
        let artH = artW / safeAspect;
        if (artH > station.frameMaxH) {
          artH = station.frameMaxH;
          artW = artH * safeAspect;
        }
        const matPad = 0.17;
        const railThick = 0.078;
        const railDepth = 0.14;
        const matW = artW + matPad * 2;
        const matH = artH + matPad * 2;
        const outerW = matW + railThick * 2;
        const outerH = matH + railThick * 2;

        artPlane.scale.set(artW, artH, 1);
        artBevelShadow.scale.set(artW + 0.022, artH + 0.022, 1);
        matboard.scale.set(matW, matH, 1);
        backPlate.scale.set(outerW - 0.02, outerH - 0.02, 1);
        dropShadow.scale.set(outerW * 1.24, outerH * 1.22, 1);

        // Position 4 physical 3D shadow-box rails around recessed matboard
        railTop.scale.set(outerW, railThick, railDepth);
        railTop.position.set(0, matH / 2 + railThick / 2, railDepth / 2);

        railBot.scale.set(outerW, railThick, railDepth);
        railBot.position.set(0, -(matH / 2 + railThick / 2), railDepth / 2);

        railLeft.scale.set(railThick, matH, railDepth);
        railLeft.position.set(-(matW / 2 + railThick / 2), 0, railDepth / 2);

        railRight.scale.set(railThick, matH, railDepth);
        railRight.position.set(matW / 2 + railThick / 2, 0, railDepth / 2);

        // Position museum picture light cleanly centered above top rail
        picLightGroup.position.set(0, outerH / 2 + 0.24, 0.02);

        // Position brass gallery caption plaque beside lower-right frame
        plaque.position.set(outerW / 2 + 0.32, -outerH / 2 + 0.28, 0.012);
      };

      applyArtworkAspect(0.84);

      const media = resolveProjectMedia(project);
      if (media.url && !media.isVideo) {
        const safeUrl = encodeURI(media.url);
        textureLoader.load(
          safeUrl,
          (loadedTex) => {
            loadedTex.colorSpace = THREE.SRGBColorSpace;
            loadedTex.anisotropy = maxAniso;
            loadedTex.minFilter = THREE.LinearMipmapLinearFilter;
            loadedTex.magFilter = THREE.LinearFilter;
            loadedTex.generateMipmaps = true;
            track(loadedTex);

            artMat.map = loadedTex;
            artMat.emissiveMap = loadedTex;
            artMat.needsUpdate = true;

            const img = loadedTex.image;
            if (img && img.naturalWidth && img.naturalHeight) {
              applyArtworkAspect(img.naturalWidth / img.naturalHeight);
            }
          },
          undefined,
          () => {
            // Retain dark editorial branded fallback on load error
          }
        );
      } else if (media.url && media.isVideo) {
        const video = document.createElement('video');
        video.src = encodeURI(media.url);
        video.crossOrigin = 'anonymous';
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'metadata';
        video.onloadedmetadata = () => {
          if (video.videoWidth && video.videoHeight) {
            applyArtworkAspect(video.videoWidth / video.videoHeight);
          }
          const vTex = new THREE.VideoTexture(video);
          vTex.colorSpace = THREE.SRGBColorSpace;
          vTex.minFilter = THREE.LinearFilter;
          vTex.magFilter = THREE.LinearFilter;
          track(vTex);
          artMat.map = vTex;
          artMat.emissiveMap = vTex;
          artMat.needsUpdate = true;
          video.play().catch(() => {});
        };
        videoElements.push(video);
      }
    });

    // =========================================================================
    // RESPONSIVE VIEWPORT SIZING
    // =========================================================================
    let isCompactViewport = false;
    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const aspect = width / height;

      isCompactViewport = aspect < 0.85;
      camera.fov = isCompactViewport ? 52 : 42;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
    };

    handleResize();
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Pause GPU loop completely when user scrolls past the Hero gallery section
    let isInView = true;
    const io = new IntersectionObserver(
      ([entry]) => {
        isInView = entry.isIntersecting;
      },
      { threshold: 0.01 }
    );
    io.observe(container);

    const handleContextLost = (e) => {
      e.preventDefault();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    // =========================================================================
    // SILKY SCROLL-DRIVEN RENDER LOOP (Camera Contract: Lerp 0.08 @ 60Hz)
    // =========================================================================
    let rafId = 0;
    const clock = new THREE.Clock();
    let smoothedProgress = targetProgressRef?.current || 0;
    const camPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!isInView) {
        clock.getDelta();
        return;
      }

      const dt = Math.min(clock.getDelta(), 0.05);
      const target = targetProgressRef ? targetProgressRef.current : 0;

      const lerpAlpha = prefersReducedMotion
        ? 0.25
        : 1 - Math.pow(1 - 0.08, dt * 60);
      smoothedProgress += (target - smoothedProgress) * lerpAlpha;

      if (Math.abs(target - smoothedProgress) < 0.0001) {
        smoothedProgress = target;
      }

      if (smoothProgressRef) {
        smoothProgressRef.current = smoothedProgress;
      }
      if (onProgressTickRef.current) {
        onProgressTickRef.current(smoothedProgress);
      }

      sampleTimedCamera(smoothedProgress, camPos, lookTarget, isCompactViewport);
      camera.position.copy(camPos);
      camera.lookAt(lookTarget);

      renderer.render(scene, camera);
    };

    animate();
    const fadeRaf = requestAnimationFrame(() => {
      container.style.opacity = '1';
    });

    return () => {
      cancelAnimationFrame(fadeRaf);
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      io.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);

      videoElements.forEach((v) => {
        v.pause();
        v.src = '';
      });
      disposables.forEach((d) => {
        if (d && typeof d.dispose === 'function') d.dispose();
      });
      envRT.dispose();
      renderer.dispose();
    };
  }, [projects, targetProgressRef, smoothProgressRef]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      style={{ opacity: 0 }}
      className="absolute inset-0 w-full h-full z-0 transition-opacity duration-700 ease-out"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
