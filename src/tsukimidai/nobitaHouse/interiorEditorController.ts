import * as THREE from 'three';
import {
  CustomInteriorSpawnKind,
  InteriorCameraMode,
  InteriorEditorSnapshot,
  InteriorFloor,
  InteriorGridSnap,
  InteriorSavedLayout,
  InteriorTransform,
  StairParams,
  cloneInteriorLayout,
  saveInteriorLayout,
  clearSavedInteriorLayout,
} from './interiorEditorTypes';
import { NobitaInteriorScene } from './nobitaInteriorScene';
import { soundFx } from '../editor/sound';

const GRID_SNAP_STEPS: InteriorGridSnap[] = [0, 0.05, 0.1, 0.25, 0.5];
const MAX_UNDO = 40;
const Y_1F = 0.25;
const Y_2F = 3.35;

interface PointerTrack {
  x: number;
  y: number;
  startX: number;
  startY: number;
  button: number;
}

export interface InteriorEditorCallbacks {
  domElement: HTMLElement;
  onSnapshot: (snap: InteriorEditorSnapshot) => void;
}

export class InteriorEditorController {
  private readonly domElement: HTMLElement;
  private readonly onSnapshot: (snap: InteriorEditorSnapshot) => void;

  private interior: NobitaInteriorScene | null = null;
  private active = false;

  // Dedicated editor camera
  private readonly camera: THREE.PerspectiveCamera;
  private cameraMode: InteriorCameraMode = 'orbit';
  private floorView: InteriorFloor = '1F';
  private target = new THREE.Vector3(4.8, 1.35, 5.4);
  private yaw = -0.58;
  private pitch = 0.86;
  private dist = 13.8;

  // Editor state
  private selectedId: string | null = null;
  private gridSnap: InteriorGridSnap = 0.05;
  private lockProportions = false;
  private showColliders = false;
  private statusMessage: string | null = null;
  private statusTimer = 0;

  // Undo / redo stacks
  private undoStack: InteriorSavedLayout[] = [];
  private redoStack: InteriorSavedLayout[] = [];
  private pendingSliderUndo = false;

  // Visual helpers attached to interior.scene while editing
  private readonly editorHelperGroup = new THREE.Group();
  private selectionBox: THREE.BoxHelper | null = null;
  private floorGrid1F: THREE.GridHelper | null = null;
  private floorGrid2F: THREE.GridHelper | null = null;
  private colliderDebugGroup: THREE.Group | null = null;

  // Raycasting & pointer gesture tracking
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly dragHit = new THREE.Vector3();
  private readonly pointers = new Map<number, PointerTrack>();
  private readonly keys = new Set<string>();

  private gestureMode: 'none' | 'orbit' | 'pan' | 'moveItem' | 'pinch' = 'none';
  private gestureMoved = false;
  private tapHitItemId: string | null = null;
  private moveGrabOffset = new THREE.Vector3();
  private moveSavedUndo = false;
  private lastPinchDist = 0;
  private lastPinchMidX = 0;
  private lastPinchMidY = 0;

  constructor(opts: InteriorEditorCallbacks) {
    this.domElement = opts.domElement;
    this.onSnapshot = opts.onSnapshot;

    const w = Math.max(1, this.domElement.clientWidth || window.innerWidth);
    const h = Math.max(1, this.domElement.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.08, 180);
    this.editorHelperGroup.name = 'interior_editor_helpers';

    this.bindEvents();
  }

  public isActive(): boolean {
    return this.active;
  }

  public getActiveCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  public enter(interior: NobitaInteriorScene, initialFloor: InteriorFloor = '1F'): void {
    if (this.active && this.interior === interior) return;
    this.detachHelpers();

    this.interior = interior;
    this.active = true;
    this.selectedId = null;
    this.floorView = initialFloor;
    this.cameraMode = 'orbit';
    this.undoStack = [];
    this.redoStack = [];
    this.pointers.clear();
    this.keys.clear();
    this.gestureMode = 'none';

    this.interior.setEditorFloorView(this.floorView);
    this.setupHelpers();
    this.focusFloorCamera(this.floorView);
    this.updateCameraAspect();
    this.updateCameraTransform();
    this.setStatus('Tap any object, wall, or stairs to edit — drag selected item to move.');
    this.emitSnapshot();
  }

  public exit(): void {
    if (!this.active) return;
    if (this.interior) {
      saveInteriorLayout(this.interior.exportLayout());
      this.interior.setEditorFloorView(null);
    }
    this.detachHelpers();
    this.active = false;
    this.interior = null;
    this.selectedId = null;
    this.pointers.clear();
    this.keys.clear();
    this.gestureMode = 'none';
    this.emitSnapshot();
  }

  private setupHelpers(): void {
    if (!this.interior) return;
    this.clearHelperChildren();

    const rs = this.interior.getRootScale();
    this.floorGrid1F = new THREE.GridHelper(16 * rs.xz, 32, 0x4a6fa5, 0x8b9eb3);
    this.floorGrid1F.position.set(5.5 * rs.xz, (Y_1F + 0.012) * rs.y, 5.7 * rs.xz);
    const mat1 = this.floorGrid1F.material;
    if (Array.isArray(mat1)) {
      mat1.forEach((m) => {
        m.transparent = true;
        m.opacity = 0.28;
      });
    } else {
      mat1.transparent = true;
      mat1.opacity = 0.28;
    }
    this.editorHelperGroup.add(this.floorGrid1F);

    this.floorGrid2F = new THREE.GridHelper(12 * rs.xz, 24, 0xd8604b, 0xb8968a);
    this.floorGrid2F.position.set(4.0 * rs.xz, (Y_2F + 0.012) * rs.y, 5.5 * rs.xz);
    const mat2 = this.floorGrid2F.material;
    if (Array.isArray(mat2)) {
      mat2.forEach((m) => {
        m.transparent = true;
        m.opacity = 0.26;
      });
    } else {
      mat2.transparent = true;
      mat2.opacity = 0.26;
    }
    this.editorHelperGroup.add(this.floorGrid2F);

    this.syncGridVisibility();
    this.rebuildColliderDebug();
    this.interior.scene.add(this.editorHelperGroup);
  }

  private detachHelpers(): void {
    if (this.interior && this.editorHelperGroup.parent === this.interior.scene) {
      this.interior.scene.remove(this.editorHelperGroup);
    }
    this.clearHelperChildren();
  }

  private clearHelperChildren(): void {
    while (this.editorHelperGroup.children.length > 0) {
      const ch = this.editorHelperGroup.children[0];
      this.editorHelperGroup.remove(ch);
      ch.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Line) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }
    this.selectionBox = null;
    this.floorGrid1F = null;
    this.floorGrid2F = null;
    this.colliderDebugGroup = null;
  }

  private syncGridVisibility(): void {
    if (this.floorGrid1F) this.floorGrid1F.visible = this.floorView !== '2F';
    if (this.floorGrid2F) this.floorGrid2F.visible = this.floorView === '2F';
  }

  private syncSelectionHighlight(): void {
    if (this.selectionBox) {
      this.editorHelperGroup.remove(this.selectionBox);
      this.selectionBox.geometry.dispose();
      if (Array.isArray(this.selectionBox.material)) {
        this.selectionBox.material.forEach((m) => m.dispose());
      } else {
        this.selectionBox.material.dispose();
      }
      this.selectionBox = null;
    }
    if (!this.interior || !this.selectedId) return;
    const obj = this.interior.getEditableObject3D(this.selectedId);
    if (!obj) return;
    obj.updateMatrixWorld(true);
    this.selectionBox = new THREE.BoxHelper(obj, 0xf2c844);
    this.selectionBox.update();
    this.editorHelperGroup.add(this.selectionBox);
  }

  private rebuildColliderDebug(): void {
    if (this.colliderDebugGroup) {
      this.editorHelperGroup.remove(this.colliderDebugGroup);
      this.colliderDebugGroup.traverse((o) => {
        if (o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
      this.colliderDebugGroup = null;
    }
    if (!this.interior || !this.showColliders) return;

    const grp = new THREE.Group();
    const mat = new THREE.LineBasicMaterial({ color: 0xff5252, transparent: true, opacity: 0.72 });
    const cols = this.interior.getColliders();
    for (let i = 0; i < cols.length; i++) {
      const b = cols[i];
      const w = Math.max(0.02, b.maxX - b.minX);
      const h = Math.max(0.02, b.maxY - b.minY);
      const d = Math.max(0.02, b.maxZ - b.minZ);
      const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d));
      const line = new THREE.LineSegments(edges, mat);
      line.position.set((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5);
      grp.add(line);
    }
    this.colliderDebugGroup = grp;
    this.editorHelperGroup.add(grp);
  }

  private focusFloorCamera(floor: InteriorFloor): void {
    if (floor === '2F') {
      this.target.set(4.1, Y_2F + 0.85, 5.4);
      this.dist = this.cameraMode === 'top' ? 12.5 : 11.5;
    } else if (floor === '1F') {
      this.target.set(5.2, Y_1F + 1.0, 5.6);
      this.dist = this.cameraMode === 'top' ? 16.5 : 14.2;
    } else {
      this.target.set(5.0, 2.3, 5.6);
      this.dist = this.cameraMode === 'top' ? 17.5 : 15.8;
    }
  }

  public updateCameraAspect(): void {
    const w = Math.max(1, this.domElement.clientWidth || window.innerWidth);
    const h = Math.max(1, this.domElement.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private updateCameraTransform(): void {
    const effPitch = this.cameraMode === 'top' ? Math.PI * 0.492 : this.pitch;
    const effYaw = this.cameraMode === 'top' ? 0 : this.yaw;

    const horiz = Math.cos(effPitch) * this.dist;
    const cx = this.target.x + Math.sin(effYaw) * horiz;
    const cy = this.target.y + Math.sin(effPitch) * this.dist;
    const cz = this.target.z + Math.cos(effYaw) * horiz;

    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.target);
  }

  public update(dt: number): void {
    if (!this.active || !this.interior) return;

    if (this.statusTimer > 0) {
      this.statusTimer -= dt;
      if (this.statusTimer <= 0) {
        this.statusMessage = null;
        this.emitSnapshot();
      }
    }

    // Keyboard pan / lift in Interior Editor
    let panF = 0;
    let panR = 0;
    let panU = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) panF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) panF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) panR += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) panR -= 1;
    if (this.keys.has('KeyE')) panU += 1;
    if (this.keys.has('KeyQ')) panU -= 1;

    if (panF !== 0 || panR !== 0 || panU !== 0) {
      const speed = 7.5 * dt;
      const effYaw = this.cameraMode === 'top' ? 0 : this.yaw;
      const fx = -Math.sin(effYaw);
      const fz = -Math.cos(effYaw);
      const rx = Math.cos(effYaw);
      const rz = -Math.sin(effYaw);
      this.target.x = THREE.MathUtils.clamp(this.target.x + (fx * panF + rx * panR) * speed, -2, 14);
      this.target.z = THREE.MathUtils.clamp(this.target.z + (fz * panF + rz * panR) * speed, -2, 14);
      this.target.y = THREE.MathUtils.clamp(this.target.y + panU * speed * 0.7, 0.2, 6.2);
    }

    this.updateCameraTransform();
  }

  private snapVal(v: number): number {
    if (this.gridSnap <= 0) return Math.round(v * 1000) / 1000;
    return Math.round(v / this.gridSnap) * this.gridSnap;
  }

  private setStatus(msg: string): void {
    this.statusMessage = msg;
    this.statusTimer = 3.0;
  }

  private pushUndo(): void {
    if (!this.interior) return;
    this.undoStack.push(cloneInteriorLayout(this.interior.exportLayout()));
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
  }

  private persistLayout(): void {
    if (!this.interior) return;
    saveInteriorLayout(this.interior.exportLayout());
  }

  public getSnapshot(): InteriorEditorSnapshot {
    const items = this.interior ? this.interior.getEditableItems() : [];
    const selectedItem =
      this.interior && this.selectedId ? this.interior.getEditableItem(this.selectedId) : null;
    const stairs = this.interior
      ? this.interior.getStairParams()
      : {
          x: 6.05,
          z: 5.4,
          width: 1.5,
          length: 4.4,
          steps: 15,
          bottomY: 0.25,
          topY: 3.35,
          direction: '+z' as const,
          visible: true,
        };
    return {
      active: this.active,
      selectedId: selectedItem ? selectedItem.id : null,
      selectedItem,
      items,
      stairs,
      floorView: this.floorView,
      cameraMode: this.cameraMode,
      gridSnap: this.gridSnap,
      lockProportions: this.lockProportions,
      showColliders: this.showColliders,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      statusMessage: this.statusMessage,
    };
  }

  private emitSnapshot(): void {
    this.onSnapshot(this.getSnapshot());
  }

  // ==========================================================================
  // PUBLIC EDITOR ACTIONS (CALLED BY UI)
  // ==========================================================================
  public selectItem(id: string | null, focusCamera = false): void {
    if (!this.interior) return;
    if (!id) {
      this.selectedId = null;
      this.syncSelectionHighlight();
      this.emitSnapshot();
      return;
    }
    const info = this.interior.getEditableItem(id);
    if (!info) return;
    this.selectedId = id;
    if (info.floor === '2F' && this.floorView === '1F') {
      this.floorView = '2F';
      this.interior.setEditorFloorView('2F');
      this.syncGridVisibility();
    }
    if (focusCamera) {
      const rs = this.interior.getRootScale();
      this.target.set(
        info.transform.x * rs.xz,
        Math.max(0.6, (info.transform.y + info.baseSize.h * 0.4) * rs.y),
        info.transform.z * rs.xz
      );
      this.dist = Math.min(this.dist, 10.5);
    }
    soundFx.playClick();
    this.syncSelectionHighlight();
    this.emitSnapshot();
  }

  public clearSelection(): void {
    this.selectItem(null);
  }

  public setFloorView(floor: InteriorFloor): void {
    if (!this.interior) return;
    this.floorView = floor;
    this.interior.setEditorFloorView(floor);
    this.syncGridVisibility();
    this.focusFloorCamera(floor);
    soundFx.playClick();
    this.setStatus(
      floor === '1F'
        ? 'Viewing 1F Ground Floor (2F hidden for easy editing)'
        : floor === '2F'
          ? "Viewing 2F Nobita's Room & Landing"
          : 'Viewing Full House (1F + 2F)'
    );
    this.emitSnapshot();
  }

  public setCameraMode(mode: InteriorCameraMode): void {
    this.cameraMode = mode;
    if (mode === 'top') {
      this.dist = Math.max(this.dist, this.floorView === '2F' ? 12.0 : 15.8);
    } else {
      this.pitch = 0.84;
    }
    soundFx.playClick();
    this.emitSnapshot();
  }

  public cycleGridSnap(): void {
    const idx = GRID_SNAP_STEPS.indexOf(this.gridSnap);
    this.gridSnap = GRID_SNAP_STEPS[(idx + 1) % GRID_SNAP_STEPS.length];
    soundFx.playClick();
    this.setStatus(this.gridSnap === 0 ? 'Grid Snap: OFF (free move)' : `Grid Snap: ${Math.round(this.gridSnap * 100)} cm`);
    this.emitSnapshot();
  }

  public setLockProportions(lock: boolean): void {
    this.lockProportions = lock;
    soundFx.playClick();
    this.emitSnapshot();
  }

  public setShowColliders(show: boolean): void {
    this.showColliders = show;
    this.rebuildColliderDebug();
    soundFx.playClick();
    this.emitSnapshot();
  }

  public beginContinuousEdit(): void {
    if (!this.pendingSliderUndo) {
      this.pushUndo();
      this.pendingSliderUndo = true;
    }
  }

  public endContinuousEdit(): void {
    if (this.pendingSliderUndo) {
      this.pendingSliderUndo = false;
      this.persistLayout();
      this.emitSnapshot();
    }
  }

  public updateSelectedTransform(partial: Partial<InteriorTransform>, commit = true): void {
    if (!this.interior || !this.selectedId) return;
    if (commit) this.pushUndo();
    this.interior.setItemTransform(this.selectedId, partial);
    if (commit) this.persistLayout();
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    this.emitSnapshot();
  }

  public nudgeSelected(dx: number, dy: number, dz: number): void {
    if (!this.interior || !this.selectedId) return;
    const item = this.interior.getEditableItem(this.selectedId);
    if (!item) return;
    this.pushUndo();
    this.interior.setItemTransform(this.selectedId, {
      x: +(item.transform.x + dx).toFixed(3),
      y: +(item.transform.y + dy).toFixed(3),
      z: +(item.transform.z + dz).toFixed(3),
    });
    this.persistLayout();
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playClick();
    this.emitSnapshot();
  }

  public rotateSelected(deltaDeg: number): void {
    if (!this.interior || !this.selectedId) return;
    const item = this.interior.getEditableItem(this.selectedId);
    if (!item) return;
    this.pushUndo();
    const nextRad = item.transform.rotY + THREE.MathUtils.degToRad(deltaDeg);
    this.interior.setItemTransform(this.selectedId, { rotY: nextRad });
    this.persistLayout();
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playClick();
    this.emitSnapshot();
  }

  public scaleSelectedAxis(axis: 'x' | 'y' | 'z', scaleVal: number, commit = false): void {
    if (!this.interior || !this.selectedId) return;
    const item = this.interior.getEditableItem(this.selectedId);
    if (!item) return;
    const clamped = THREE.MathUtils.clamp(scaleVal, 0.2, 5.0);
    if (commit) this.pushUndo();

    if (this.lockProportions) {
      const prevAxis = axis === 'x' ? item.transform.scaleX : axis === 'y' ? item.transform.scaleY : item.transform.scaleZ;
      const ratio = prevAxis > 0.01 ? clamped / prevAxis : 1;
      this.interior.setItemTransform(this.selectedId, {
        scaleX: THREE.MathUtils.clamp(item.transform.scaleX * ratio, 0.2, 5.0),
        scaleY: THREE.MathUtils.clamp(item.transform.scaleY * ratio, 0.2, 5.0),
        scaleZ: THREE.MathUtils.clamp(item.transform.scaleZ * ratio, 0.2, 5.0),
      });
    } else {
      const patch: Partial<InteriorTransform> =
        axis === 'x' ? { scaleX: clamped } : axis === 'y' ? { scaleY: clamped } : { scaleZ: clamped };
      this.interior.setItemTransform(this.selectedId, patch);
    }

    if (commit) this.persistLayout();
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    this.emitSnapshot();
  }

  public updateStairs(partial: Partial<StairParams>, commit = true): void {
    if (!this.interior) return;
    if (commit) this.pushUndo();
    this.interior.setStairParams(partial);
    if (commit) this.persistLayout();
    if (this.selectedId === 'stairs_main') this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    this.emitSnapshot();
  }

  public spawnItem(kind: CustomInteriorSpawnKind): void {
    if (!this.interior) return;
    this.pushUndo();
    const spawnFloor: InteriorFloor = this.floorView === '2F' ? '2F' : '1F';
    const rs = this.interior.getRootScale();
    const sx = this.snapVal(THREE.MathUtils.clamp(this.target.x / rs.xz, 1.0, 10.2));
    const sz = this.snapVal(THREE.MathUtils.clamp(this.target.z / rs.xz, 1.0, 10.2));
    const created = this.interior.spawnCustomItem(kind, spawnFloor, sx, sz);
    this.selectedId = created.id;
    this.persistLayout();
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playPlace();
    this.setStatus(`Added ${created.name} on ${spawnFloor}`);
    this.emitSnapshot();
  }

  public duplicateSelected(): void {
    if (!this.interior || !this.selectedId) return;
    const orig = this.interior.getEditableItem(this.selectedId);
    if (!orig || orig.isStairs) {
      this.setStatus('Stairs are edited directly via Staircase Controls.');
      this.emitSnapshot();
      return;
    }
    this.pushUndo();
    const copy = this.interior.duplicateItem(this.selectedId);
    if (copy) {
      this.selectedId = copy.id;
      this.persistLayout();
      this.syncSelectionHighlight();
      if (this.showColliders) this.rebuildColliderDebug();
      soundFx.playPlace();
      this.setStatus(`Duplicated ${orig.name}`);
    }
    this.emitSnapshot();
  }

  public deleteOrHideSelected(): void {
    if (!this.interior || !this.selectedId) return;
    const item = this.interior.getEditableItem(this.selectedId);
    if (!item) return;
    this.pushUndo();
    this.interior.deleteOrHideItem(this.selectedId);
    this.selectedId = null;
    this.persistLayout();
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playDelete();
    this.setStatus(item.isCustom ? `Deleted ${item.name}` : `Hidden ${item.name} (restore anytime in Items list)`);
    this.emitSnapshot();
  }

  public toggleItemVisibility(id: string): void {
    if (!this.interior) return;
    const item = this.interior.getEditableItem(id);
    if (!item) return;
    this.pushUndo();
    this.interior.setItemTransform(id, { visible: !item.transform.visible });
    this.persistLayout();
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playClick();
    this.emitSnapshot();
  }

  public resetSelected(): void {
    if (!this.interior || !this.selectedId) return;
    const item = this.interior.getEditableItem(this.selectedId);
    if (!item) return;
    this.pushUndo();
    this.interior.resetItem(this.selectedId);
    this.persistLayout();
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playClick();
    this.setStatus(`Reset ${item.name} to default`);
    this.emitSnapshot();
  }

  public resetAll(): void {
    if (!this.interior) return;
    this.pushUndo();
    this.interior.resetAllToDefault();
    clearSavedInteriorLayout();
    this.selectedId = null;
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playDelete();
    this.setStatus('Reset entire house interior to default layout!');
    this.emitSnapshot();
  }

  public undo(): void {
    if (!this.interior || this.undoStack.length === 0) return;
    const current = cloneInteriorLayout(this.interior.exportLayout());
    this.redoStack.push(current);
    const prev = this.undoStack.pop()!;
    this.interior.applySavedLayout(prev);
    this.persistLayout();
    if (this.selectedId && !this.interior.getEditableItem(this.selectedId)) {
      this.selectedId = null;
    }
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playClick();
    this.setStatus('Undo');
    this.emitSnapshot();
  }

  public redo(): void {
    if (!this.interior || this.redoStack.length === 0) return;
    const current = cloneInteriorLayout(this.interior.exportLayout());
    this.undoStack.push(current);
    const next = this.redoStack.pop()!;
    this.interior.applySavedLayout(next);
    this.persistLayout();
    if (this.selectedId && !this.interior.getEditableItem(this.selectedId)) {
      this.selectedId = null;
    }
    this.syncSelectionHighlight();
    if (this.showColliders) this.rebuildColliderDebug();
    soundFx.playClick();
    this.setStatus('Redo');
    this.emitSnapshot();
  }

  public exportJson(): string {
    if (!this.interior) return '{}';
    return JSON.stringify(this.interior.exportLayout(), null, 2);
  }

  public importJson(raw: string): { ok: boolean; error?: string } {
    if (!this.interior) return { ok: false, error: 'Interior not active' };
    try {
      const parsed = JSON.parse(raw) as Partial<InteriorSavedLayout>;
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'Invalid JSON object' };
      }
      this.pushUndo();
      const normalized: InteriorSavedLayout = {
        version: 1,
        overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
        stairs: { ...this.interior.getStairParams(), ...(parsed.stairs || {}) },
        customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
      };
      this.interior.applySavedLayout(normalized);
      this.persistLayout();
      this.selectedId = null;
      this.syncSelectionHighlight();
      if (this.showColliders) this.rebuildColliderDebug();
      soundFx.playPlace();
      this.setStatus('Imported custom interior layout!');
      this.emitSnapshot();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to parse JSON' };
    }
  }

  // ==========================================================================
  // POINTER / TOUCH / WHEEL INTERACTION ON 3D CANVAS
  // ==========================================================================
  private updateNdc(clientX: number, clientY: number): void {
    const rect = this.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private raycastItemAt(clientX: number, clientY: number): string | null {
    if (!this.interior) return null;
    this.updateNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const roots = this.interior.getEditableRoots();
    const hits = this.raycaster.intersectObjects(roots, true);
    for (let i = 0; i < hits.length; i++) {
      let cur: THREE.Object3D | null = hits[i].object;
      while (cur) {
        if (typeof cur.userData?.interiorItemId === 'string') {
          return cur.userData.interiorItemId as string;
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  private raycastHorizontalPlane(clientX: number, clientY: number, planeY: number, out: THREE.Vector3): boolean {
    this.updateNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.dragPlane.set(new THREE.Vector3(0, 1, 0), -planeY);
    return this.raycaster.ray.intersectPlane(this.dragPlane, out) !== null;
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.active || !this.interior) return;
    if (e.target !== this.domElement) return;

    this.domElement.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      button: e.button,
    });

    if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      this.gestureMode = 'pinch';
      this.gestureMoved = true;
      this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      this.lastPinchMidX = (pts[0].x + pts[1].x) * 0.5;
      this.lastPinchMidY = (pts[0].y + pts[1].y) * 0.5;
      return;
    }

    if (this.pointers.size === 1) {
      this.gestureMoved = false;
      this.moveSavedUndo = false;
      const hitId = this.raycastItemAt(e.clientX, e.clientY);
      this.tapHitItemId = hitId;

      if (e.button === 1 || e.button === 2) {
        this.gestureMode = 'pan';
      } else if (hitId && hitId === this.selectedId) {
        const item = this.interior.getEditableItem(hitId);
        const rs = this.interior.getRootScale();
        if (item && this.raycastHorizontalPlane(e.clientX, e.clientY, item.transform.y * rs.y, this.dragHit)) {
          this.gestureMode = 'moveItem';
          this.moveGrabOffset.set(item.transform.x - this.dragHit.x / rs.xz, 0, item.transform.z - this.dragHit.z / rs.xz);
        } else {
          this.gestureMode = this.cameraMode === 'top' ? 'pan' : 'orbit';
        }
      } else {
        this.gestureMode = this.cameraMode === 'top' ? 'pan' : 'orbit';
      }
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.active || !this.interior) return;
    const tr = this.pointers.get(e.pointerId);
    if (!tr) return;

    const dx = e.clientX - tr.x;
    const dy = e.clientY - tr.y;
    tr.x = e.clientX;
    tr.y = e.clientY;

    if (Math.hypot(e.clientX - tr.startX, e.clientY - tr.startY) > 6) {
      this.gestureMoved = true;
    }

    if (this.gestureMode === 'pinch' && this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      const curDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      if (this.lastPinchDist > 8 && curDist > 8) {
        const ratio = this.lastPinchDist / curDist;
        this.dist = THREE.MathUtils.clamp(this.dist * ratio, 3.0, 24.0);
      }
      this.panByPixels(midX - this.lastPinchMidX, midY - this.lastPinchMidY);
      this.lastPinchDist = curDist;
      this.lastPinchMidX = midX;
      this.lastPinchMidY = midY;
      return;
    }

    if (this.gestureMode === 'moveItem' && this.selectedId && this.gestureMoved) {
      const item = this.interior.getEditableItem(this.selectedId);
      const rs = this.interior.getRootScale();
      if (item && this.raycastHorizontalPlane(e.clientX, e.clientY, item.transform.y * rs.y, this.dragHit)) {
        if (!this.moveSavedUndo) {
          this.pushUndo();
          this.moveSavedUndo = true;
        }
        const nx = this.snapVal(THREE.MathUtils.clamp(this.dragHit.x / rs.xz + this.moveGrabOffset.x, -1.5, 13.0));
        const nz = this.snapVal(THREE.MathUtils.clamp(this.dragHit.z / rs.xz + this.moveGrabOffset.z, -1.5, 13.0));
        this.interior.setItemTransform(this.selectedId, { x: nx, z: nz });
        this.syncSelectionHighlight();
        if (this.showColliders) this.rebuildColliderDebug();
        this.emitSnapshot();
      }
      return;
    }

    if (this.gestureMode === 'orbit') {
      this.yaw -= dx * 0.0075;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0068, 0.16, 1.48);
    } else if (this.gestureMode === 'pan') {
      this.panByPixels(dx, dy);
    }
  };

  private panByPixels(dx: number, dy: number): void {
    const scale = this.dist * 0.0018;
    const effYaw = this.cameraMode === 'top' ? 0 : this.yaw;
    const rx = Math.cos(effYaw);
    const rz = -Math.sin(effYaw);
    const fx = -Math.sin(effYaw);
    const fz = -Math.cos(effYaw);

    this.target.x = THREE.MathUtils.clamp(this.target.x + (-dx * rx + dy * fx) * scale, -2, 14);
    this.target.z = THREE.MathUtils.clamp(this.target.z + (-dx * rz + dy * fz) * scale, -2, 14);
  }

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.active) return;
    this.pointers.delete(e.pointerId);

    if (this.moveSavedUndo) {
      this.persistLayout();
      this.moveSavedUndo = false;
      this.emitSnapshot();
    }

    if (this.pointers.size === 0) {
      if (!this.gestureMoved && e.button === 0) {
        this.selectItem(this.tapHitItemId);
      }
      this.gestureMode = 'none';
      this.tapHitItemId = null;
    } else if (this.pointers.size === 1) {
      this.gestureMode = this.cameraMode === 'top' ? 'pan' : 'orbit';
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (!this.active) return;
    e.preventDefault();
    this.dist = THREE.MathUtils.clamp(this.dist * (1 + e.deltaY * 0.0012), 3.0, 24.0);
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    if (this.active) e.preventDefault();
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.active) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys.add(e.code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private bindEvents(): void {
    this.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  public dispose(): void {
    this.exit();
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.domElement.removeEventListener('wheel', this.handleWheel);
    this.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}
