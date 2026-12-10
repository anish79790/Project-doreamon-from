import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Normalizes a geometry to non-indexed with position, normal, and uv attributes
 * so mergeGeometries succeeds cleanly with zero visual differences.
 */
function normalizeForStaticBatch(raw: THREE.BufferGeometry): THREE.BufferGeometry | null {
  if (!raw.getAttribute('position')) return null;
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const pos = g.getAttribute('position');
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  return g;
}

export interface StaticBatchOptions {
  /**
   * Objects (and their entire subtrees) that must remain dynamic/unmerged
   * (doors, animated pivots, interactable targets, lore notes, security cameras, etc.).
   */
  excludeRoots?: Iterable<THREE.Object3D | null | undefined>;
  /**
   * Optional array where newly created merged BufferGeometries are appended for disposal.
   */
  trackGeo?: (g: THREE.BufferGeometry) => void;
  /**
   * Minimum bucket size required to merge (default 2).
   */
  minBucketSize?: number;
}

/**
 * Merges static, non-animated meshes inside `root` by `(material, castShadow, receiveShadow, skipOutline)`
 * into minimal draw calls while preserving 100% identical geometry, materials, shadows, and anime outlines.
 *
 * Call BEFORE `applyAnimeCelShadingToSubtree(root)` so each merged static bucket receives
 * a single merged BackSide anime outline mesh instead of hundreds of individual outline draw calls.
 */
export function batchStaticSubtree(root: THREE.Object3D, options: StaticBatchOptions = {}): number {
  const excluded = new Set<THREE.Object3D>();
  if (options.excludeRoots) {
    for (const obj of options.excludeRoots) {
      if (obj) excluded.add(obj);
    }
  }

  root.updateMatrixWorld(true);
  const invRootMatrix = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();
  const minBucket = options.minBucketSize ?? 2;

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    skipOutline: boolean;
    meshes: THREE.Mesh[];
  }

  const matIds = new WeakMap<THREE.Material, number>();
  let nextMatId = 1;
  const getMatId = (m: THREE.Material): number => {
    let id = matIds.get(m);
    if (!id) {
      id = nextMatId++;
      matIds.set(m, id);
    }
    return id;
  };

  const buckets = new Map<string, Bucket>();

  const visit = (obj: THREE.Object3D) => {
    if (excluded.has(obj)) return;
    if (obj.userData.__noStaticBatch || obj.userData.__animeOutline) return;

    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.InstancedMesh) &&
      !(obj instanceof THREE.SkinnedMesh) &&
      !Array.isArray(obj.material) &&
      obj.material &&
      obj.geometry &&
      obj.visible &&
      obj.children.length === 0
    ) {
      const mat = obj.material;
      const skipOutline = Boolean(obj.userData.__skipAnimeOutline);
      const key = `${getMatId(mat)}_${obj.castShadow ? 1 : 0}_${obj.receiveShadow ? 1 : 0}_${skipOutline ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: mat,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          skipOutline,
          meshes: [],
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(obj);
      return;
    }

    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      visit(children[i]);
    }
  };

  visit(root);

  let mergedCount = 0;
  const batchGroup = new THREE.Group();
  batchGroup.name = '__static_batched_geometry';

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < minBucket) continue;

    const geos: THREE.BufferGeometry[] = [];
    const mergedMeshes: THREE.Mesh[] = [];

    for (let i = 0; i < bucket.meshes.length; i++) {
      const m = bucket.meshes[i];
      const norm = normalizeForStaticBatch(m.geometry);
      if (!norm) continue;
      relMatrix.multiplyMatrices(invRootMatrix, m.matrixWorld);
      norm.applyMatrix4(relMatrix);
      geos.push(norm);
      mergedMeshes.push(m);
    }

    if (geos.length < minBucket) {
      for (const g of geos) g.dispose();
      continue;
    }

    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;

    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    options.trackGeo?.(merged);

    const batchedMesh = new THREE.Mesh(merged, bucket.material);
    batchedMesh.castShadow = bucket.castShadow;
    batchedMesh.receiveShadow = bucket.receiveShadow;
    if (bucket.skipOutline) {
      batchedMesh.userData.__skipAnimeOutline = true;
    }
    batchedMesh.matrixAutoUpdate = false;
    batchedMesh.updateMatrix();
    batchGroup.add(batchedMesh);

    // Detach original individual static meshes so they no longer incur draw calls
    for (let i = 0; i < mergedMeshes.length; i++) {
      const oldMesh = mergedMeshes[i];
      oldMesh.parent?.remove(oldMesh);
    }
    mergedCount += mergedMeshes.length;
  }

  if (batchGroup.children.length > 0) {
    batchGroup.matrixAutoUpdate = false;
    batchGroup.updateMatrix();
    root.add(batchGroup);
  }

  return mergedCount;
}

/**
 * Disables redundant per-frame matrix recomputation on static meshes/groups
 * that never move after build.
 */
export function freezeStaticMatrices(
  root: THREE.Object3D,
  excludeRoots?: Iterable<THREE.Object3D | null | undefined>
): void {
  const excluded = new Set<THREE.Object3D>();
  if (excludeRoots) {
    for (const obj of excludeRoots) {
      if (obj) excluded.add(obj);
    }
  }
  root.updateMatrixWorld(true);
  const visit = (obj: THREE.Object3D) => {
    if (excluded.has(obj)) return;
    if (obj instanceof THREE.Mesh && !(obj instanceof THREE.SkinnedMesh)) {
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    }
    for (let i = 0; i < obj.children.length; i++) {
      visit(obj.children[i]);
    }
  };
  visit(root);
}
