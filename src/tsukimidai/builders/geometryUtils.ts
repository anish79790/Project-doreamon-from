import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MaterialLibrary } from '../materials';

/**
 * Normalizes a geometry to non-indexed with position, normal, and uv attributes
 * so mergeGeometries always succeeds without attribute mismatch.
 */
function normalizeGeo(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const pos = g.getAttribute('position');
  if (!g.getAttribute('uv')) {
    const uvs = new Float32Array(pos.count * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  // Keep only position, normal, uv
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  return g;
}

/**
 * Creates a thin inverted-hull outline geometry from a source geometry by scaling
 * slightly around its local bounding-box center (matching the 1.02 BackSide anime rule).
 */
function makeOutlineGeo(raw: THREE.BufferGeometry, scale = 1.015, minExpand = 0.018): THREE.BufferGeometry {
  const g = normalizeGeo(raw);
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const cx = (bb.min.x + bb.max.x) * 0.5;
  const cy = (bb.min.y + bb.max.y) * 0.5;
  const cz = (bb.min.z + bb.max.z) * 0.5;
  const sx = Math.max(0.01, bb.max.x - bb.min.x);
  const sy = Math.max(0.01, bb.max.y - bb.min.y);
  const sz = Math.max(0.01, bb.max.z - bb.min.z);

  const fx = Math.max(scale, (sx + minExpand * 2) / sx);
  const fy = Math.max(scale, (sy + minExpand * 2) / sy);
  const fz = Math.max(scale, (sz + minExpand * 2) / sz);
  // Clamp huge inflation on very thin planes
  const cfx = Math.min(fx, 1.08);
  const cfy = Math.min(fy, 1.08);
  const cfz = Math.min(fz, 1.08);

  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = cx + (pos.getX(i) - cx) * cfx;
    const y = cy + (pos.getY(i) - cy) * cfy;
    const z = cz + (pos.getZ(i) - cz) * cfz;
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  return g;
}

/**
 * Collects procedural sub-parts grouped by material and merges them into minimal
 * draw calls plus one merged anime dark BackSide outline mesh.
 */
export class GeometryBatcher {
  private readonly buckets: Map<THREE.Material, THREE.BufferGeometry[]> = new Map();
  private readonly outlineGeos: THREE.BufferGeometry[] = [];
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);

  public add(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    outline = false
  ): void {
    this.tmpPos.set(x, y, z);
    this.tmpEuler.set(rx, ry, rz);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpScale.set(1, 1, 1);
    this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

    const g = normalizeGeo(geometry);
    g.applyMatrix4(this.tmpMat4);

    let list = this.buckets.get(material);
    if (!list) {
      list = [];
      this.buckets.set(material, list);
    }
    list.push(g);

    if (outline) {
      const og = makeOutlineGeo(geometry);
      og.applyMatrix4(this.tmpMat4);
      this.outlineGeos.push(og);
    }
    geometry.dispose();
  }

  public addBox(
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    outline = false
  ): void {
    this.add(new THREE.BoxGeometry(w, h, d), material, x, y, z, rx, ry, rz, outline);
  }

  public addCylinder(
    rTop: number,
    rBot: number,
    h: number,
    radialSegments: number,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    outline = false
  ): void {
    this.add(
      new THREE.CylinderGeometry(rTop, rBot, h, radialSegments),
      material,
      x,
      y,
      z,
      rx,
      ry,
      rz,
      outline
    );
  }

  public addGeometry(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    outline = false
  ): void {
    this.add(geometry, material, x, y, z, rx, ry, rz, outline);
  }

  public addSphere(
    radius: number,
    widthSegs: number,
    heightSegs: number,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    outline = false
  ): void {
    this.add(
      new THREE.SphereGeometry(radius, widthSegs, heightSegs),
      material,
      x,
      y,
      z,
      rx,
      ry,
      rz,
      outline
    );
  }

  public build(
    mats: MaterialLibrary,
    castShadow = true,
    receiveShadow = true
  ): THREE.Group {
    const group = new THREE.Group();

    for (const [mat, geos] of this.buckets.entries()) {
      if (geos.length === 0) continue;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    }

    if (this.outlineGeos.length > 0) {
      const mergedOutline = mergeGeometries(this.outlineGeos, false);
      for (const g of this.outlineGeos) g.dispose();
      if (mergedOutline) {
        const outlineMesh = new THREE.Mesh(mergedOutline, mats.outlineMaterial);
        outlineMesh.castShadow = false;
        outlineMesh.receiveShadow = false;
        group.add(outlineMesh);
      }
    }

    this.buckets.clear();
    this.outlineGeos.length = 0;
    return group;
  }
}

/**
 * Helper to create a triangular prism roof volume along the X axis (gable ends at ±X, slopes facing ±Z).
 */
export function createGableRoofGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;

  const shape = new THREE.Shape();
  shape.moveTo(-hd, 0);
  shape.lineTo(hd, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
  });
  // Extrude runs along +Z; rotate so ridge runs along X and slopes face ±Z
  extrude.rotateY(Math.PI / 2);
  extrude.translate(-hw, 0, 0);
  extrude.computeVertexNormals();
  return extrude;
}

/**
 * Helper to create a 4-sided Japanese hip roof (yosemune) with a flat ridge line along X.
 */
export function createHipRoofGeometry(
  width: number,
  height: number,
  depth: number,
  ridgeRatio = 0.52
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const hr = Math.max(0.15, (width * ridgeRatio) * 0.5);

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    uScale = 0.25
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(
      ax * uScale, (ay + az) * uScale,
      bx * uScale, (by + bz) * uScale,
      cx * uScale, (cy + cz) * uScale
    );
  };

  // Bottom 4 corners: FL (-hw,0,hd), FR (hw,0,hd), BR (hw,0,-hd), BL (-hw,0,-hd)
  // Top ridge 2 points: RL (-hr,h,0), RR (hr,h,0)
  // Front slope (+Z): FL -> FR -> RR -> RL
  pushTri(-hw, 0, hd, hw, 0, hd, hr, height, 0);
  pushTri(-hw, 0, hd, hr, height, 0, -hr, height, 0);

  // Back slope (-Z): BR -> BL -> RL -> RR
  pushTri(hw, 0, -hd, -hw, 0, -hd, -hr, height, 0);
  pushTri(hw, 0, -hd, -hr, height, 0, hr, height, 0);

  // Right hip (+X): FR -> BR -> RR
  pushTri(hw, 0, hd, hw, 0, -hd, hr, height, 0);

  // Left hip (-X): BL -> FL -> RL
  pushTri(-hw, 0, -hd, -hw, 0, hd, -hr, height, 0);

  // Underside soffit (keeps BackSide outline clean)
  pushTri(-hw, 0, hd, -hw, 0, -hd, hw, 0, -hd);
  pushTri(-hw, 0, hd, hw, 0, -hd, hw, 0, hd);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}
