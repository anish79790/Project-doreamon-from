import * as THREE from 'three';

/**
 * Shared HD Semi-Realistic 3D Anime PBR-Cel Shading, Crisp 3D Ink Outlines,
 * & Architectural Trim Kit.
 *
 * Delivers high-craft anime cinema visuals across every house, prop, building,
 * train, bicycle, and tree:
 * - Preserves full PBR surface fidelity (HD albedo textures, bump/normal relief,
 *   roughness, metalness, soft shadows, and balanced studio IBL).
 * - Injects a crisp `onBeforeCompile` 3-band semi-realistic anime cel lighting curve
 *   with cool-sky shadow bounce tinting and subtle sunlit Fresnel rim highlights.
 * - Attaches distance-adaptive BackSide 3D anime ink outlines to every 3D prop,
 *   furniture piece, fixture, and trim (with zero raycast interference).
 * - Provides instanced 3D anime outline meshes for multi-species instanced trees.
 */

let cachedAnimeGradient: THREE.DataTexture | null = null;
let cachedMicroGrainBump: THREE.CanvasTexture | null = null;
let cachedOutlineMat: THREE.ShaderMaterial | null = null;
let cachedInstancedOutlineMat: THREE.ShaderMaterial | null = null;

/**
 * Legacy 4-band ramp retained for any MeshToonMaterial callers (e.g. mascot skins).
 */
export function getAnimeCelGradientMap(): THREE.DataTexture {
  if (cachedAnimeGradient) return cachedAnimeGradient;
  const bands = new Uint8Array([102, 162, 214, 255]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedAnimeGradient = tex;
  return tex;
}

/**
 * Subtle tileable procedural plaster/paper/fabric micro-grain bump texture so matte
 * surfaces catch semi-realistic grazing light instead of looking flat/plastic.
 */
export function getSharedMicroGrainBump(): THREE.CanvasTexture | null {
  if (cachedMicroGrainBump) return cachedMicroGrainBump;
  if (typeof document === 'undefined') return null;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4600; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = 1 + Math.floor(rand() * 3);
    const h = 1 + Math.floor(rand() * 2);
    const v = 108 + Math.floor(rand() * 40);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedMicroGrainBump = tex;
  return tex;
}

/**
 * Shared distance-adaptive 3D Anime Ink Outline ShaderMaterial (BackSide normal extrusion).
 * Automatically normalizes for object scale and keeps crisp ink thickness across near & far props.
 */
export function getSharedAnimeOutlineMaterial(): THREE.ShaderMaterial {
  if (cachedOutlineMat) return cachedOutlineMat;
  cachedOutlineMat = new THREE.ShaderMaterial({
    uniforms: {
      uInkColor: { value: new THREE.Color(0x1b1513) },
      uThickness: { value: 0.0036 },
      uMinWidth: { value: 0.0048 },
      uMaxWidth: { value: 0.022 },
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      uniform float uMinWidth;
      uniform float uMaxWidth;
      varying float vCamDist;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float camDist = distance(cameraPosition, worldPos.xyz);
        vCamDist = camDist;
        if (camDist > 74.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
        float width = clamp(camDist * uThickness, uMinWidth, uMaxWidth);
        worldPos.xyz += worldNormal * width;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      varying float vCamDist;

      void main() {
        if (vCamDist > 72.0) discard;
        gl_FragColor = vec4(uInkColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 1.5,
  });
  return cachedOutlineMat;
}

/**
 * Shared InstancedMesh-compatible 3D Anime Ink Outline ShaderMaterial (for world trees & foliage).
 */
export function getSharedInstancedAnimeOutlineMaterial(): THREE.ShaderMaterial {
  if (cachedInstancedOutlineMat) return cachedInstancedOutlineMat;
  cachedInstancedOutlineMat = new THREE.ShaderMaterial({
    uniforms: {
      uInkColor: { value: new THREE.Color(0x1b1513) },
      uThickness: { value: 0.0034 },
      uMinWidth: { value: 0.018 },
      uMaxWidth: { value: 0.068 },
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      uniform float uMinWidth;
      uniform float uMaxWidth;
      varying float vCamDist;

      void main() {
        mat4 instMat = modelMatrix;
        #ifdef USE_INSTANCING
          instMat = modelMatrix * instanceMatrix;
        #endif
        vec4 worldPos = instMat * vec4(position, 1.0);
        float camDist = distance(cameraPosition, worldPos.xyz);
        vCamDist = camDist;
        if (camDist > 128.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 worldNormal = normalize(mat3(instMat) * normal);
        float width = clamp(camDist * uThickness, uMinWidth, uMaxWidth);
        worldPos.xyz += worldNormal * width;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      varying float vCamDist;

      void main() {
        if (vCamDist > 125.0) discard;
        gl_FragColor = vec4(uInkColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 1.5,
  });
  return cachedInstancedOutlineMat;
}

/**
 * Creates a paired BackSide 3D anime ink outline InstancedMesh matching a source InstancedMesh.
 */
export function createInstancedAnimeOutlineMesh(
  source: THREE.InstancedMesh
): THREE.InstancedMesh {
  const outline = new THREE.InstancedMesh(
    source.geometry,
    getSharedInstancedAnimeOutlineMaterial(),
    source.count
  );
  outline.instanceMatrix.copy(source.instanceMatrix);
  outline.instanceMatrix.needsUpdate = true;
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.frustumCulled = false;
  outline.userData.__animeOutline = true;
  outline.raycast = () => {};
  return outline;
}

/**
 * Enhances a MeshStandardMaterial or MeshPhysicalMaterial in place with our shared
 * HD Semi-Realistic Anime PBR-Cel shader extension (compiled once and cached across materials).
 */
export function enhanceMaterialToAnimePBRCel<T extends THREE.MeshStandardMaterial>(mat: T): T {
  if (mat.userData.__animePbrCelApplied) return mat;
  mat.userData.__animePbrCelApplied = true;

  // Sharpen attached color & bump textures at grazing angles
  if (mat.map) {
    mat.map.anisotropy = Math.max(mat.map.anisotropy || 1, 8);
  }
  if (mat.bumpMap) {
    mat.bumpMap.anisotropy = Math.max(mat.bumpMap.anisotropy || 1, 4);
  } else if (mat.roughness >= 0.42 && mat.metalness < 0.25 && !mat.transparent) {
    const micro = getSharedMicroGrainBump();
    if (micro) {
      mat.bumpMap = micro;
      mat.bumpScale = 0.0055;
    }
  }

  // Keep studio IBL subtle & balanced on matte surfaces so daylight never washes out
  if (mat.metalness < 0.3 && mat.roughness > 0.45) {
    mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1.0, 0.22);
  } else if (mat.metalness >= 0.45) {
    mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 0.72);
  } else {
    mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1.0, 0.38);
  }

  const prevCompile = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => 'anime_pbr_cel_hybrid_v2';
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `
      #include <lights_fragment_end>
      {
        // Crisp 3-band semi-realistic anime cel lighting curve blended with PBR shading
        float _diffLum = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
        float _celBand = 0.16 + 0.36 * smoothstep(0.08, 0.20, _diffLum) + 0.48 * smoothstep(0.40, 0.58, _diffLum);
        float _shapedLum = mix(_diffLum, _celBand * max(_diffLum, 0.10) * 1.04, 0.56);
        float _celScale = _diffLum > 0.001 ? clamp(_shapedLum / _diffLum, 0.52, 1.18) : 1.0;

        // Anime film shadow/sun color-temperature split (cool sky shadow vs warm lit surface)
        vec3 _tempTint = mix(vec3(0.84, 0.90, 1.05), vec3(1.03, 1.00, 0.94), smoothstep(0.10, 0.48, _diffLum));
        reflectedLight.directDiffuse *= _celScale * _tempTint;

        // Subtle cool tint in indirect shadows so rooms retain rich mid-tone depth
        reflectedLight.indirectDiffuse *= vec3(0.95, 0.96, 1.00);

        // Clean Fresnel anime rim highlight modulated by incident light (never glows in dark)
        float _ndotv = max(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0);
        float _rim = pow(1.0 - _ndotv, 3.8);
        float _litVis = smoothstep(0.10, 0.55, _diffLum + dot(reflectedLight.indirectDiffuse, vec3(0.333)) * 0.55);
        reflectedLight.indirectSpecular += diffuseColor.rgb * _rim * _litVis * 0.085;
      }
      `
    );
  };
  mat.needsUpdate = true;
  return mat;
}

export interface AnimeToonOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  bumpMap?: THREE.Texture | null;
  bumpScale?: number;
  roughness?: number;
  metalness?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
}

/**
 * Creates an HD Semi-Realistic Anime PBR-Cel MeshStandardMaterial with full texture,
 * bump/roughness fidelity, and our crisp 3-band cel-shading shader extension.
 */
export function makeAnimeToonMaterial(opts: AnimeToonOptions): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0xffffff,
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.04,
    ...(opts.map ? { map: opts.map } : {}),
    ...(opts.bumpMap ? { bumpMap: opts.bumpMap, bumpScale: opts.bumpScale ?? 0.016 } : {}),
    ...(opts.emissive !== undefined ? { emissive: opts.emissive } : {}),
    ...(opts.emissiveIntensity !== undefined ? { emissiveIntensity: opts.emissiveIntensity } : {}),
    side: opts.side ?? THREE.FrontSide,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite ?? true,
    polygonOffset: opts.polygonOffset ?? false,
    polygonOffsetFactor: opts.polygonOffsetFactor ?? 0,
    polygonOffsetUnits: opts.polygonOffsetUnits ?? 0,
  });
  if (!opts.transparent && (opts.emissiveIntensity ?? 0) <= 0.35) {
    enhanceMaterialToAnimePBRCel(mat);
  }
  return mat;
}

export interface AnimeSubtreeOptions {
  /** Attach crisp BackSide 3D anime ink outlines to eligible 3D props/furniture (default true). */
  addOutlines?: boolean;
}

const _outlineBoxSize = new THREE.Vector3();

function isActuallyGlowingMaterial(mat: THREE.MeshStandardMaterial): boolean {
  const lum = mat.emissive.r * 0.299 + mat.emissive.g * 0.587 + mat.emissive.b * 0.114;
  return lum * mat.emissiveIntensity > 0.08;
}

function isEligibleFor3DAnimeOutline(mesh: THREE.Mesh): boolean {
  if (mesh instanceof THREE.InstancedMesh) return false;
  if (mesh.userData.__animeOutline || mesh.userData.__skipAnimeOutline) return false;
  if (mesh.name && /sky|sunbeam|shaft|pool|dust|fog|cone|laser|outline|vista|debug|grid/i.test(mesh.name)) {
    return false;
  }

  // Skip if already outlined
  for (let i = 0; i < mesh.children.length; i++) {
    if (mesh.children[i].userData.__animeOutline) return false;
  }

  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (!m) return false;
    if (m.transparent || m.opacity < 0.96) return false;
    if (m instanceof THREE.MeshBasicMaterial || m instanceof THREE.ShaderMaterial) return false;
    if (m.side === THREE.BackSide) return false;
    if (m instanceof THREE.MeshStandardMaterial && isActuallyGlowingMaterial(m)) return false;
  }

  const geo = mesh.geometry;
  if (!geo || !geo.getAttribute('position') || !geo.getAttribute('normal')) return false;
  if (!geo.boundingBox) geo.computeBoundingBox();
  if (!geo.boundingBox) return false;

  geo.boundingBox.getSize(_outlineBoxSize);
  const sx = _outlineBoxSize.x;
  const sy = _outlineBoxSize.y;
  const sz = _outlineBoxSize.z;
  const maxDim = Math.max(sx, sy, sz);
  const minDim = Math.min(sx, sy, sz);

  // Skip pure 2D planes (decals, posters, floor rugs, flat glass) and massive room floors/ceilings/terrain
  if (minDim < 0.012) return false;
  if (maxDim > 20.0) return false;
  // Skip wide flat room floor & ceiling slabs (thin Y, wide on BOTH X and Z) so room floors stay clean
  if (sy < 0.28 && sx > 2.2 && sz > 2.2) return false;

  return true;
}

/**
 * Upgrades architectural, prop, and furniture materials inside a subtree into our
 * HD Semi-Realistic Anime PBR-Cel Hybrid AND adds crisp 3D anime ink outlines to
 * every eligible 3D prop, furniture piece, door, appliance, and architectural trim.
 */
export function applyAnimeCelShadingToSubtree(
  root: THREE.Object3D,
  trackMat?: (m: THREE.Material) => void,
  opts?: AnimeSubtreeOptions
): void {
  const converted = new Map<THREE.Material, THREE.Material>();
  const addOutlines = opts?.addOutlines !== false;

  const convertSingle = (mat: THREE.Material): THREE.Material => {
    const existing = converted.get(mat);
    if (existing) return existing;

    if (
      mat instanceof THREE.MeshBasicMaterial ||
      mat instanceof THREE.ShaderMaterial
    ) {
      return mat;
    }

    if (mat instanceof THREE.MeshPhysicalMaterial) {
      if (mat.map) mat.map.anisotropy = Math.max(mat.map.anisotropy || 1, 8);
      if (mat.metalness < 0.3 && !mat.transparent) {
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1.0, 0.26);
      }
      return mat;
    }

    if (mat instanceof THREE.MeshStandardMaterial) {
      if (mat.map) mat.map.anisotropy = Math.max(mat.map.anisotropy || 1, 8);
      if (mat.bumpMap) mat.bumpMap.anisotropy = Math.max(mat.bumpMap.anisotropy || 1, 4);
      // Preserve pure transparent glass, glowing emissive bulbs, and mirror/chrome speculars untouched
      if (mat.transparent || isActuallyGlowingMaterial(mat) || mat.roughness < 0.16) {
        return mat;
      }
      enhanceMaterialToAnimePBRCel(mat);
      converted.set(mat, mat);
      return mat;
    }

    if (mat instanceof THREE.MeshToonMaterial || mat instanceof THREE.MeshLambertMaterial) {
      if (mat.transparent) return mat;
      const pbrCel = makeAnimeToonMaterial({
        color: mat.color.clone(),
        map: mat.map ?? null,
        bumpMap: mat instanceof THREE.MeshToonMaterial ? mat.bumpMap : null,
        bumpScale: mat instanceof THREE.MeshToonMaterial ? mat.bumpScale : 0.012,
        roughness: 0.74,
        metalness: 0.04,
        emissive: mat.emissive.clone(),
        emissiveIntensity: mat.emissiveIntensity,
        side: mat.side,
        polygonOffset: mat.polygonOffset,
        polygonOffsetFactor: mat.polygonOffsetFactor,
        polygonOffsetUnits: mat.polygonOffsetUnits,
      });
      converted.set(mat, pbrCel);
      trackMat?.(pbrCel);
      return pbrCel;
    }

    return mat;
  };

  // Snapshot meshes before adding outline children so traversal never loops
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !obj.userData.__animeOutline) {
      meshes.push(obj);
    }
  });

  const outlineMat = addOutlines ? getSharedAnimeOutlineMaterial() : null;

  for (const obj of meshes) {
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(convertSingle);
    } else if (obj.material) {
      obj.material = convertSingle(obj.material);
    }

    if (outlineMat && isEligibleFor3DAnimeOutline(obj)) {
      const outlineChild = new THREE.Mesh(obj.geometry, outlineMat);
      outlineChild.castShadow = false;
      outlineChild.receiveShadow = false;
      outlineChild.userData.__animeOutline = true;
      // Never intercept gameplay interaction or editor selection raycasts
      outlineChild.raycast = () => {};
      obj.add(outlineChild);
    }
  }
}

/**
 * Adds crisp Japanese architectural wooden baseboards (habaki) and ceiling crown molding
 * (mawaribuchi) along a wall span, skipping any doorway openings cleanly.
 */
export function addWallTrimRuns(
  parent: THREE.Object3D,
  opts: {
    axis: 'x' | 'z';
    fixedCoord: number;
    wallThickness: number;
    spanStart: number;
    spanEnd: number;
    yFloor: number;
    yCeil: number;
    baseboardMat: THREE.Material;
    crownMat?: THREE.Material;
    openings?: Array<{ s: number; e: number; sillH?: number; doorH?: number }>;
    trackGeo?: (g: THREE.BufferGeometry) => void;
  }
): void {
  const baseH = 0.095;
  const crownH = 0.06;
  const trimDepth = opts.wallThickness + 0.024;
  const crownMat = opts.crownMat ?? opts.baseboardMat;

  // Full uninterrupted ceiling crown molding
  const totalSpan = opts.spanEnd - opts.spanStart;
  if (totalSpan > 0.04) {
    const mid = (opts.spanStart + opts.spanEnd) * 0.5;
    const cg =
      opts.axis === 'x'
        ? new THREE.BoxGeometry(totalSpan, crownH, trimDepth)
        : new THREE.BoxGeometry(trimDepth, crownH, totalSpan);
    opts.trackGeo?.(cg);
    const cm = new THREE.Mesh(cg, crownMat);
    cm.position.set(
      opts.axis === 'x' ? mid : opts.fixedCoord,
      opts.yCeil - crownH * 0.5,
      opts.axis === 'x' ? opts.fixedCoord : mid
    );
    parent.add(cm);
  }

  // Baseboards skip floor-level doorway openings (sillH === undefined or <= 0.05)
  const doorGaps = (opts.openings ?? [])
    .filter((op) => !op.sillH || op.sillH <= 0.05)
    .sort((a, b) => a.s - b.s);

  let cursor = opts.spanStart;
  const emitBaseSegment = (a: number, b: number) => {
    const len = b - a;
    if (len <= 0.04) return;
    const mid = (a + b) * 0.5;
    const bg =
      opts.axis === 'x'
        ? new THREE.BoxGeometry(len, baseH, trimDepth)
        : new THREE.BoxGeometry(trimDepth, baseH, len);
    opts.trackGeo?.(bg);
    const bm = new THREE.Mesh(bg, opts.baseboardMat);
    bm.position.set(
      opts.axis === 'x' ? mid : opts.fixedCoord,
      opts.yFloor + baseH * 0.5,
      opts.axis === 'x' ? opts.fixedCoord : mid
    );
    parent.add(bm);
  };

  for (const gap of doorGaps) {
    emitBaseSegment(cursor, gap.s);
    cursor = Math.max(cursor, gap.e);
  }
  emitBaseSegment(cursor, opts.spanEnd);
}

/**
 * Adds a complete engineered wooden doorway casing (left/right jambs, top header lintel,
 * and flush floor threshold strip) so every door meets the wall cleanly with zero gaps.
 */
export function addDoorFrameTrim(
  parent: THREE.Object3D,
  opts: {
    axis: 'x' | 'z';
    fixedCoord: number;
    wallThickness: number;
    spanStart: number;
    spanEnd: number;
    yFloor: number;
    doorHeight: number;
    trimMat: THREE.Material;
    thresholdMat?: THREE.Material;
    trackGeo?: (g: THREE.BufferGeometry) => void;
  }
): void {
  const jambT = 0.055;
  const frameDepth = opts.wallThickness + 0.036;
  const span = opts.spanEnd - opts.spanStart;
  const mid = (opts.spanStart + opts.spanEnd) * 0.5;

  const makePart = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    opts.trackGeo?.(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
  };

  if (opts.axis === 'x') {
    makePart(jambT, opts.doorHeight + 0.04, frameDepth, opts.spanStart, opts.yFloor + opts.doorHeight * 0.5, opts.fixedCoord, opts.trimMat);
    makePart(jambT, opts.doorHeight + 0.04, frameDepth, opts.spanEnd, opts.yFloor + opts.doorHeight * 0.5, opts.fixedCoord, opts.trimMat);
    makePart(span + jambT * 2, 0.07, frameDepth + 0.015, mid, opts.yFloor + opts.doorHeight + 0.02, opts.fixedCoord, opts.trimMat);
    makePart(span, 0.014, frameDepth, mid, opts.yFloor + 0.007, opts.fixedCoord, opts.thresholdMat ?? opts.trimMat);
  } else {
    makePart(frameDepth, opts.doorHeight + 0.04, jambT, opts.fixedCoord, opts.yFloor + opts.doorHeight * 0.5, opts.spanStart, opts.trimMat);
    makePart(frameDepth, opts.doorHeight + 0.04, jambT, opts.fixedCoord, opts.yFloor + opts.doorHeight * 0.5, opts.spanEnd, opts.trimMat);
    makePart(frameDepth + 0.015, 0.07, span + jambT * 2, opts.fixedCoord, opts.yFloor + opts.doorHeight + 0.02, mid, opts.trimMat);
    makePart(frameDepth, 0.014, span, opts.fixedCoord, opts.yFloor + 0.007, mid, opts.thresholdMat ?? opts.trimMat);
  }
}

/**
 * Adds a subtle, translucent golden Japanese anime sunbeam shaft angling inward from a window
 * during daytime (toggleable via visible = phase === 'day' for night/dusk realism!).
 */
export function buildWindowSunbeam(
  width: number,
  height: number,
  length = 2.6
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width * 0.86, length);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfff3cc,
    transparent: true,
    opacity: 0.036,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(geo, mat);
  beam.rotation.x = -Math.PI * 0.34;
  beam.position.set(0, -height * 0.16, length * 0.44);
  beam.name = 'anime_window_sunbeam';
  return beam;
}
