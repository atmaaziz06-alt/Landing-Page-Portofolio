import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { isVideoUrl } from '../utils/media';
import { GALLERY_STATIONS } from '../data/galleryStations';

// =============================================================================
// CAMERA CONTRACT: EXACT TIMED SPLINE KEYFRAMES (progress 0.0 -> 1.0)
// Scroll position drives the camera strictly along a fixed smooth Catmull-Rom
// spline through the architectural gallery. No free orbit, no erratic mouse-look.
// Desktop framing offsets lookAt cleanly so artworks sit opposite their captions;
// mobile framing centers every artwork cleanly above the compact bottom caption.
// =============================================================================
const CAMERA_KEYFRAMES_DESKTOP = [
  // 0.00 — Sunlit Entrance Atrium overlooking the full gallery corridor
  { t: 0.0, pos: [0.0, 2.08, 13.8], look: [0.0, 2.12, -2.5] },
  // 0.11 — Entering gallery past the coral sculptural plinth
  { t: 0.11, pos: [0.55, 2.1, 10.6], look: [-2.4, 2.18, 7.2] },
  // 0.22 — Station 1: Left Wall Artwork 01 (Artwork on Left, Caption on Right)
  { t: 0.22, pos: [-0.15, 2.16, 7.75], look: [-5.12, 2.2, 6.82] },
  // 0.32 — Smooth S-curve transition across the sunlit gallery floor
  { t: 0.32, pos: [-0.35, 2.1, 3.8], look: [2.1, 2.16, -0.1] },
  // 0.42 — Station 2: Right Wall Artwork 02 (Artwork on Right, Caption on Left)
  { t: 0.42, pos: [0.15, 2.16, 0.25], look: [5.12, 2.2, -0.68] },
  // 0.52 — Sweeping past mid-corridor travertine pedestal toward Bay 3
  { t: 0.52, pos: [0.45, 2.1, -3.7], look: [-2.2, 2.16, -7.6] },
  // 0.61 — Station 3: Left Wall Artwork 03 (Artwork on Left, Caption on Right)
  { t: 0.61, pos: [-0.15, 2.16, -7.25], look: [-5.12, 2.2, -8.18] },
  // 0.71 — Sweeping cleanly toward Bay 4
  { t: 0.71, pos: [-0.35, 2.1, -11.2], look: [2.2, 2.16, -15.1] },
  // 0.79 — Station 4: Right Wall Artwork 04 (Artwork on Right, Caption on Left)
  { t: 0.79, pos: [0.15, 2.16, -14.75], look: [5.12, 2.2, -15.68] },
  // 0.87 — Aligning smoothly to the grand end wall focal axis
  { t: 0.87, pos: [-0.1, 2.16, -17.3], look: [-0.65, 2.3, -23.86] },
  // 0.94 — Station 5: Grand Focal End Wall Artwork 05 (Artwork on Right, Caption on Left)
  { t: 0.94, pos: [-0.2, 2.22, -18.25], look: [-1.1, 2.32, -23.86] },
  // 1.00 — Poised finale forward glide before releasing into the page
  { t: 1.0, pos: [-0.15, 2.26, -19.05], look: [-0.95, 2.34, -23.86] },
];

const CAMERA_KEYFRAMES_MOBILE = [
  { t: 0.0, pos: [0.0, 2.08, 13.8], look: [0.0, 2.05, -2.5] },
  { t: 0.11, pos: [0.45, 2.08, 10.6], look: [-2.2, 2.05, 7.75] },
  { t: 0.22, pos: [0.55, 2.02, 7.75], look: [-5.12, 1.98, 7.75] },
  { t: 0.32, pos: [-0.25, 2.04, 3.8], look: [2.0, 2.0, 0.25] },
  { t: 0.42, pos: [-0.55, 2.02, 0.25], look: [5.12, 1.98, 0.25] },
  { t: 0.52, pos: [0.25, 2.04, -3.7], look: [-2.0, 2.0, -7.25] },
  { t: 0.61, pos: [0.55, 2.02, -7.25], look: [-5.12, 1.98, -7.25] },
  { t: 0.71, pos: [-0.25, 2.04, -11.2], look: [2.0, 2.0, -14.75] },
  { t: 0.79, pos: [-0.55, 2.02, -14.75], look: [5.12, 1.98, -14.75] },
  { t: 0.87, pos: [0.0, 2.08, -17.3], look: [0.0, 2.06, -23.86] },
  { t: 0.94, pos: [0.0, 2.08, -18.0], look: [0.0, 2.05, -23.86] },
  { t: 1.0, pos: [0.0, 2.1, -18.8], look: [0.0, 2.08, -23.86] },
];

// Catmull-Rom scalar interpolation helper for exact timed spline evaluation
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
// PROCEDURAL HIGH-RES ARCHITECTURAL STUDIO TEXTURES (1024x1024, Anti-Burik)
// =============================================================================

function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#F5E8DF');
  const disposables = [];

  const domeGeo = new THREE.SphereGeometry(24, 40, 28);
  const posAttr = domeGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const topCol = new THREE.Color('#FFFDFB');
  const midCol = new THREE.Color('#F5E6DC');
  const botCol = new THREE.Color('#E3C8B8');
  const tmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i += 1) {
    const yNorm = THREE.MathUtils.clamp(posAttr.getY(i) / 24, -1, 1);
    if (yNorm >= 0) {
      tmp.copy(midCol).lerp(topCol, Math.pow(yNorm, 0.7));
    } else {
      tmp.copy(midCol).lerp(botCol, Math.pow(-yNorm, 0.8));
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

  addPanel(14, 6, [0, 9, 2], [3.3, 3.15, 2.98]);
  addPanel(6, 10, [-9, 4, 4], [2.4, 2.45, 2.6]);
  addPanel(6, 10, [9, 3, 2], [2.3, 1.5, 1.25]);
  addPanel(5, 7, [-6, -2, -6], [0.18, 0.14, 0.12]);
  addPanel(5, 7, [6, -2, -6], [0.18, 0.14, 0.12]);

  const envRT = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  disposables.forEach((d) => d.dispose());
  return envRT;
}

function createVenetianPlasterTextures(maxAniso) {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  // Warm sunlit gallery plaster base
  ctx.fillStyle = '#F3E7DE';
  ctx.fillRect(0, 0, size, size);

  // Organic layered plaster trowel strokes
  const palette = [
    'rgba(255, 250, 246, 0.24)',
    'rgba(232, 212, 198, 0.18)',
    'rgba(246, 233, 223, 0.22)',
    'rgba(224, 198, 182, 0.12)',
  ];
  for (let i = 0; i < 420; i += 1) {
    const x = (Math.sin(i * 12.9898) * 0.5 + 0.5) * size;
    const y = (Math.cos(i * 78.233) * 0.5 + 0.5) * size;
    const r = 45 + ((i * 37) % 130);
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, palette[i % palette.length]);
    grad.addColorStop(1, 'rgba(243, 231, 222, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle architectural vertical gallery seam lines
  ctx.strokeStyle = 'rgba(170, 146, 132, 0.14)';
  ctx.lineWidth = 2;
  for (let x = 256; x < size; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  // Subtle top/bottom ambient architectural gradient on walls
  const vGrad = ctx.createLinearGradient(0, 0, 0, size);
  vGrad.addColorStop(0, 'rgba(255, 252, 248, 0.22)');
  vGrad.addColorStop(0.5, 'rgba(243, 231, 222, 0)');
  vGrad.addColorStop(1, 'rgba(186, 158, 140, 0.18)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAniso;
  return map;
}

function createTravertineFloorTexture(maxAniso) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#EAE0D7';
  ctx.fillRect(0, 0, size, size);

  // Soft natural travertine mineral waves
  for (let i = 0; i < 280; i += 1) {
    const x = ((i * 197) % size);
    const y = ((i * 353) % size);
    const w = 120 + ((i * 53) % 240);
    const h = 14 + ((i * 17) % 34);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 250, 245, 0.16)' : 'rgba(196, 174, 158, 0.11)';
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
  }

  // Architectural large-format stone slab grid (4x4 slabs per tile)
  const step = size / 4;
  ctx.strokeStyle = 'rgba(155, 134, 120, 0.24)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= size; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Subtle polished specular variation per slab
  for (let gx = 0; gx < 4; gx += 1) {
    for (let gy = 0; gy < 4; gy += 1) {
      const shade = ((gx * 3 + gy * 7) % 4) * 0.018;
      ctx.fillStyle = `rgba(255, 248, 242, ${shade})`;
      ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 11);
  tex.anisotropy = maxAniso;
  return tex;
}

function createSoftShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(35, 22, 16, 0.36)');
  grad.addColorStop(0.62, 'rgba(35, 22, 16, 0.18)');
  grad.addColorStop(1, 'rgba(35, 22, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createSpotlightWashTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.28, size * 0.04, size * 0.5, size * 0.5, size * 0.5);
  grad.addColorStop(0, 'rgba(255, 248, 236, 0.72)');
  grad.addColorStop(0.45, 'rgba(255, 232, 214, 0.28)');
  grad.addColorStop(1, 'rgba(255, 232, 214, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFallbackPosterTexture(project, index) {
  const w = 768;
  const h = 960;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#FBEFE9');
  grad.addColorStop(1, '#F2D5C8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#E66F52';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.42, 145, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#171717';
  ctx.font = '600 44px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(project?.title || `Exhibition 0${index + 1}`, w / 2, h * 0.74);

  ctx.fillStyle = '#5F5A57';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project?.category || 'Vezta Studio', w / 2, h * 0.8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function resolveProjectImageUrl(project) {
  if (!project) return null;
  if (project.image && !isVideoUrl(project.image)) return project.image;
  if (Array.isArray(project.images)) {
    const nonVideo = project.images.find((url) => url && !isVideoUrl(url));
    if (nonVideo) return nonVideo;
  }
  return null;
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
    renderer.toneMappingExposure = 1.08;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F2E5DC');
    scene.fog = new THREE.FogExp2('#F0E2D8', 0.019);

    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 70);

    const disposables = [];
    const track = (obj) => {
      disposables.push(obj);
      return obj;
    };

    // Custom studio HDRI reflections
    const envRT = createStudioEnvironment(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.05;

    // Warm sunlit gallery illumination
    const hemiLight = new THREE.HemisphereLight('#FFFBF7', '#DEC5B4', 1.15);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight('#FFF7EE', 0.95);
    dirLight.position.set(2.5, 9.5, 8.0);
    scene.add(dirLight);

    const rearFill = new THREE.DirectionalLight('#F9E4D8', 0.55);
    rearFill.position.set(-3.0, 5.5, -18.0);
    scene.add(rearFill);

    // Subtle localized warm gallery lights along the corridor
    const corridorLightZs = [8.0, 0.25, -7.25, -14.75, -21.0];
    corridorLightZs.forEach((zPos, i) => {
      const pt = new THREE.PointLight(i === 4 ? '#FFF2E3' : '#FFF7EE', 14, 17, 1.7);
      pt.position.set(0, 4.9, zPos);
      scene.add(pt);
    });

    // =========================================================================
    // ARCHITECTURAL MATERIALS
    // =========================================================================
    const plasterTex = track(createVenetianPlasterTextures(maxAniso));
    const floorTex = track(createTravertineFloorTexture(maxAniso));
    const shadowTex = track(createSoftShadowTexture());
    const washTex = track(createSpotlightWashTexture());

    const sideWallTex = track(plasterTex.clone());
    sideWallTex.repeat.set(5, 1);
    sideWallTex.needsUpdate = true;

    const wallMat = track(
      new THREE.MeshStandardMaterial({
        map: sideWallTex,
        color: new THREE.Color('#FAF1EA'),
        roughness: 0.86,
        metalness: 0.02,
      })
    );

    const endWallMat = track(
      new THREE.MeshStandardMaterial({
        map: plasterTex,
        color: new THREE.Color('#FAF1EA'),
        roughness: 0.85,
        metalness: 0.02,
      })
    );

    const floorMat = track(
      new THREE.MeshPhysicalMaterial({
        map: floorTex,
        color: new THREE.Color('#F7ECE4'),
        roughness: 0.26,
        metalness: 0.06,
        clearcoat: 0.42,
        clearcoatRoughness: 0.22,
        envMapIntensity: 0.95,
      })
    );

    const ceilingMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#F7ECE4'),
        roughness: 0.92,
        metalness: 0.0,
      })
    );

    const trimStoneMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#E3D0C3'),
        roughness: 0.65,
        metalness: 0.04,
      })
    );

    const skylightMat = track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFFDF9'),
        toneMapped: false,
      })
    );

    const trackRailMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#23201F'),
        roughness: 0.42,
        metalness: 0.55,
      })
    );

    const frameOuterMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#1E1B1A'),
        roughness: 0.36,
        metalness: 0.18,
      })
    );

    const matboardMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#FCF8F4'),
        roughness: 0.9,
        metalness: 0.0,
      })
    );

    const brassPlaqueMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#E6B299'),
        metalness: 0.88,
        roughness: 0.22,
        clearcoat: 0.4,
      })
    );

    const coralCeramicMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#E66F52'),
        roughness: 0.15,
        metalness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        sheen: 0.45,
        sheenColor: new THREE.Color('#FFD9C8'),
        envMapIntensity: 1.45,
      })
    );

    const roseGoldMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#EBB9A1'),
        metalness: 0.94,
        roughness: 0.14,
        clearcoat: 0.5,
        envMapIntensity: 1.6,
      })
    );

    const crystalMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#FFF8F4'),
        transparent: true,
        opacity: 0.32,
        roughness: 0.04,
        metalness: 0.05,
        clearcoat: 1.0,
        iridescence: 1.0,
        iridescenceIOR: 1.38,
        iridescenceThicknessRange: [180, 520],
        envMapIntensity: 2.3,
        depthWrite: false,
      })
    );

    // =========================================================================
    // 1. ARCHITECTURAL GALLERY SHELL (Floor, Ceiling, Walls, Pilasters, Skylights)
    // =========================================================================
    const corridorLen = 42;
    const corridorCenterZ = -4.0;
    const wallX = 5.2;
    const ceilingY = 5.8;

    // Travertine Floor
    const floor = new THREE.Mesh(
      track(new THREE.PlaneGeometry(11.2, corridorLen)),
      floorMat
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, corridorCenterZ);
    scene.add(floor);

    // Gallery Ceiling
    const ceiling = new THREE.Mesh(
      track(new THREE.PlaneGeometry(11.2, corridorLen)),
      ceilingMat
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, ceilingY, corridorCenterZ);
    scene.add(ceiling);

    // Left & Right Plaster Walls
    const sideWallGeo = track(new THREE.PlaneGeometry(corridorLen, ceilingY));
    const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-wallX, ceilingY / 2, corridorCenterZ);
    scene.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(wallX, ceilingY / 2, corridorCenterZ);
    scene.add(rightWall);

    // Grand Focal End Wall & Entrance Back Wall
    const endWallGeo = track(new THREE.PlaneGeometry(11.2, ceilingY));
    const endWall = new THREE.Mesh(endWallGeo, endWallMat);
    endWall.position.set(0, ceilingY / 2, -24.0);
    scene.add(endWall);

    const behindEntranceWall = new THREE.Mesh(endWallGeo, endWallMat);
    behindEntranceWall.rotation.y = Math.PI;
    behindEntranceWall.position.set(0, ceilingY / 2, 16.5);
    scene.add(behindEntranceWall);

    // Architectural Baseboards & Upper Shadow Reveals
    const baseboardGeo = track(new THREE.BoxGeometry(0.08, 0.2, corridorLen));
    [-wallX + 0.04, wallX - 0.04].forEach((x) => {
      const base = new THREE.Mesh(baseboardGeo, trimStoneMat);
      base.position.set(x, 0.1, corridorCenterZ);
      scene.add(base);
    });
    const endBaseboard = new THREE.Mesh(
      track(new THREE.BoxGeometry(10.4, 0.2, 0.08)),
      trimStoneMat
    );
    endBaseboard.position.set(0, 0.1, -23.96);
    scene.add(endBaseboard);

    // Architectural Pilasters (Columns dividing bays) & Ceiling Transverse Beams
    const pilasterZs = [11.5, 4.0, -3.5, -11.0, -18.5];
    const pilasterGeo = track(new THREE.BoxGeometry(0.42, ceilingY, 0.56));
    const beamGeo = track(new THREE.BoxGeometry(10.5, 0.36, 0.52));

    pilasterZs.forEach((z) => {
      const leftPil = new THREE.Mesh(pilasterGeo, trimStoneMat);
      leftPil.position.set(-wallX + 0.18, ceilingY / 2, z);
      scene.add(leftPil);

      const rightPil = new THREE.Mesh(pilasterGeo, trimStoneMat);
      rightPil.position.set(wallX - 0.18, ceilingY / 2, z);
      scene.add(rightPil);

      const beam = new THREE.Mesh(beamGeo, trimStoneMat);
      beam.position.set(0, ceilingY - 0.18, z);
      scene.add(beam);
    });

    // Recessed Skylight Diffuser Strips in each Ceiling Bay
    const skylightGeo = track(new THREE.PlaneGeometry(2.8, 5.2));
    const bayCenterZs = [7.75, 0.25, -7.25, -14.75, -21.2];
    bayCenterZs.forEach((z) => {
      const skylight = new THREE.Mesh(skylightGeo, skylightMat);
      skylight.rotation.x = Math.PI / 2;
      skylight.position.set(0, ceilingY - 0.02, z);
      scene.add(skylight);
    });

    // Minimalist Ceiling Spotlight Tracks + Angled Lamp Fixtures
    const trackGeo = track(new THREE.BoxGeometry(0.06, 0.05, 36));
    [-2.5, 2.5].forEach((x) => {
      const rail = new THREE.Mesh(trackGeo, trackRailMat);
      rail.position.set(x, ceilingY - 0.24, -4.5);
      scene.add(rail);
    });

    const lampBodyGeo = track(new THREE.CylinderGeometry(0.075, 0.095, 0.26, 20));
    const lampLensGeo = track(new THREE.CircleGeometry(0.07, 16));

    // Subtle Coral Architectural Feature Portal Frame around the Grand End Wall
    const portalSideGeo = track(new THREE.BoxGeometry(0.14, 4.35, 0.24));
    const portalTopGeo = track(new THREE.BoxGeometry(5.1, 0.14, 0.24));
    const portalLeft = new THREE.Mesh(portalSideGeo, trimStoneMat);
    portalLeft.position.set(-2.48, 2.27, -23.88);
    scene.add(portalLeft);
    const portalRight = new THREE.Mesh(portalSideGeo, trimStoneMat);
    portalRight.position.set(2.48, 2.27, -23.88);
    scene.add(portalRight);
    const portalTop = new THREE.Mesh(portalTopGeo, trimStoneMat);
    portalTop.position.set(0, 4.48, -23.88);
    scene.add(portalTop);

    // =========================================================================
    // 2. SCULPTURAL MUSEUM PLINTHS (Physical 3D Depth Anchors Along the Walk)
    // =========================================================================
    const animatedSculptures = [];

    // Entrance Atrium Plinth (Right-of-center ahead of start camera)
    const plinth1Group = new THREE.Group();
    plinth1Group.position.set(2.15, 0, 9.6);
    scene.add(plinth1Group);

    const plinth1Base = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.46, 0.5, 1.18, 48)),
      trimStoneMat
    );
    plinth1Base.position.y = 0.59;
    plinth1Group.add(plinth1Base);

    const plinth1Shadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.75, 1.75)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
      )
    );
    plinth1Shadow.rotation.x = -Math.PI / 2;
    plinth1Shadow.position.y = 0.01;
    plinth1Group.add(plinth1Shadow);

    const entranceKnot = new THREE.Mesh(
      track(new THREE.TorusKnotGeometry(0.32, 0.105, 180, 40, 2, 3)),
      coralCeramicMat
    );
    entranceKnot.position.y = 1.78;
    plinth1Group.add(entranceKnot);

    const entranceHalo = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.64, 0.012, 24, 128)),
      roseGoldMat
    );
    entranceHalo.position.y = 1.78;
    entranceHalo.rotation.set(1.15, 0.35, 0);
    plinth1Group.add(entranceHalo);

    animatedSculptures.push({ mesh: entranceKnot, ring: entranceHalo, baseY: 1.78, speed: 0.42 });

    // Mid-Corridor Sculptural Plinth (Left-of-center between Bay 2 & Bay 3)
    const plinth2Group = new THREE.Group();
    plinth2Group.position.set(-2.35, 0, -3.5);
    scene.add(plinth2Group);

    const plinth2Base = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.76, 1.08, 0.76)),
      trimStoneMat
    );
    plinth2Base.position.y = 0.54;
    plinth2Group.add(plinth2Base);

    const plinth2Shadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.55, 1.55)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        })
      )
    );
    plinth2Shadow.rotation.x = -Math.PI / 2;
    plinth2Shadow.position.y = 0.01;
    plinth2Group.add(plinth2Shadow);

    const midCoreGem = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.18, 0)),
      roseGoldMat
    );
    midCoreGem.position.y = 1.62;
    plinth2Group.add(midCoreGem);

    const midCrystalShell = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.38, 60, 60)),
      crystalMat
    );
    midCrystalShell.position.y = 1.62;
    plinth2Group.add(midCrystalShell);

    const midRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.5, 0.014, 24, 120)),
      coralCeramicMat
    );
    midRing.position.y = 1.62;
    midRing.rotation.set(1.05, -0.4, 0);
    plinth2Group.add(midRing);

    animatedSculptures.push({ mesh: midCoreGem, ring: midRing, shell: midCrystalShell, baseY: 1.62, speed: 0.6 });

    // =========================================================================
    // 3. MUSEUM-FRAMED PORTFOLIO ARTWORKS (Crisp High-Anisotropy Real Works)
    // =========================================================================
    const textureLoader = new THREE.TextureLoader();
    textureLoader.setCrossOrigin('anonymous');

    const mountedProjects = GALLERY_STATIONS.map((station, idx) => {
      const proj = projects[idx % Math.max(1, projects.length)] || null;
      return { station, project: proj };
    });

    mountedProjects.forEach(({ station, project }, idx) => {
      const frameRoot = new THREE.Group();
      frameRoot.position.set(station.position[0], station.position[1], station.position[2]);
      frameRoot.rotation.y = station.rotationY;
      scene.add(frameRoot);

      // Soft architectural spotlight wash on wall behind artwork
      const washMat = track(
        new THREE.MeshBasicMaterial({
          map: washTex,
          transparent: true,
          opacity: station.wall === 'end' ? 0.58 : 0.44,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const washPlane = new THREE.Mesh(
        track(new THREE.PlaneGeometry(station.frameMaxW * 2.05, station.frameMaxH * 1.95)),
        washMat
      );
      washPlane.position.set(0, 0.35, 0.008);
      frameRoot.add(washPlane);

      // Soft contact shadow directly behind the shadow-box frame
      const dropShadowMat = track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        })
      );
      const dropShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), dropShadowMat);
      dropShadow.position.set(0.06, -0.08, 0.015);
      frameRoot.add(dropShadow);

      // Floor light reflection pool directly beneath the artwork
      const floorPool = new THREE.Mesh(
        track(new THREE.PlaneGeometry(3.2, 2.4)),
        track(
          new THREE.MeshBasicMaterial({
            map: washTex,
            transparent: true,
            opacity: 0.22,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        )
      );
      floorPool.rotation.x = -Math.PI / 2;
      floorPool.position.set(0, -station.position[1] + 0.015, 1.35);
      frameRoot.add(floorPool);

      // Track spotlight fixture mounted on ceiling rail pointing at this artwork
      const lamp = new THREE.Group();
      const lampZ = station.wall === 'end' ? -21.2 : station.position[2];
      const lampX = station.wall === 'end' ? 0 : station.wall === 'left' ? -2.5 : 2.5;
      lamp.position.set(lampX, ceilingY - 0.36, lampZ);
      lamp.lookAt(station.position[0], station.position[1], station.position[2]);
      const lampCyl = new THREE.Mesh(lampBodyGeo, trackRailMat);
      lampCyl.rotation.x = Math.PI / 2;
      lamp.add(lampCyl);
      const lampGlow = new THREE.Mesh(lampLensGeo, skylightMat);
      lampGlow.position.z = 0.135;
      lamp.add(lampGlow);
      scene.add(lamp);

      // Museum Frame Assembly (dynamically sized to natural aspect ratio!)
      const frameBox = new THREE.Mesh(track(new THREE.BoxGeometry(1, 1, 0.12)), frameOuterMat);
      frameBox.position.z = 0.06;
      frameRoot.add(frameBox);

      const matboard = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), matboardMat);
      matboard.position.z = 0.124;
      frameRoot.add(matboard);

      const fallbackTex = track(createFallbackPosterTexture(project, idx));
      const artMat = track(
        new THREE.MeshStandardMaterial({
          map: fallbackTex,
          emissiveMap: fallbackTex,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveIntensity: 0.2,
          roughness: 0.28,
          metalness: 0.02,
        })
      );
      const artPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), artMat);
      artPlane.position.z = 0.13;
      frameRoot.add(artPlane);

      // Brushed brass museum wall plaque beside frame
      const plaque = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.16, 0.018)), brassPlaqueMat);
      frameRoot.add(plaque);

      const applyArtworkAspect = (aspect) => {
        const safeAspect = THREE.MathUtils.clamp(aspect || 0.85, 0.66, 1.65);
        let artW = station.frameMaxW;
        let artH = artW / safeAspect;
        if (artH > station.frameMaxH) {
          artH = station.frameMaxH;
          artW = artH * safeAspect;
        }
        const matPad = 0.16;
        const frameBorder = 0.085;
        const matW = artW + matPad * 2;
        const matH = artH + matPad * 2;
        const outerW = matW + frameBorder * 2;
        const outerH = matH + frameBorder * 2;

        artPlane.scale.set(artW, artH, 1);
        matboard.scale.set(matW, matH, 1);
        frameBox.scale.set(outerW, outerH, 1);
        dropShadow.scale.set(outerW * 1.24, outerH * 1.22, 1);
        plaque.position.set(outerW / 2 + 0.34, -outerH / 2 + 0.3, 0.015);
      };

      // Default balanced poster aspect while real image loads
      applyArtworkAspect(0.84);

      const imgUrl = resolveProjectImageUrl(project);
      if (imgUrl) {
        textureLoader.load(
          imgUrl,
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
            // Keep crisp branded fallback texture on error
          }
        );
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

    // Pause GPU loop completely when user scrolls past the sticky 3D Gallery section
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
    let elapsed = 0;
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
      if (!prefersReducedMotion) {
        elapsed += dt;
      }

      const target = targetProgressRef ? targetProgressRef.current : 0;

      // Exact Astra Camera Contract smoothing: lerp 0.08 normalized to frame rate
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

      // Strictly sample fixed camera spline — camera NEVER leaves the spline
      sampleTimedCamera(smoothedProgress, camPos, lookTarget, isCompactViewport);
      camera.position.copy(camPos);
      camera.lookAt(lookTarget);

      // Gentle alive ambient rotation on the museum pedestal sculptures
      for (let i = 0; i < animatedSculptures.length; i += 1) {
        const s = animatedSculptures[i];
        s.mesh.rotation.y = elapsed * s.speed;
        s.mesh.rotation.x = elapsed * s.speed * 0.6;
        const bob = Math.sin(elapsed * 1.15 + i * 2.0) * 0.06;
        s.mesh.position.y = s.baseY + bob;
        if (s.ring) {
          s.ring.position.y = s.baseY + bob;
          s.ring.rotation.z = -elapsed * (s.speed * 0.9);
        }
        if (s.shell) {
          s.shell.position.y = s.baseY + bob;
        }
      }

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
