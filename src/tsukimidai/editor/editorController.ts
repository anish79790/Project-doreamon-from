import * as THREE from 'three';
import { ColliderBox, REFERENCE_CAMERA } from '../config';
import { WorldBuildResult } from '../world';
import {
  DrawWallSettings,
  EditorSnapshot,
  EditorTool,
  EditorViewMode,
  GridSnapMode,
  LayerCategory,
  LayerVisibility,
  MapObject,
  SelectedObjectInfo,
  WallStyle,
  WorldLayoutConfig,
} from './types';
import {
  cloneLayout,
  createDefaultWorldLayout,
  createObjectFromPalette,
  saveLayoutToStorage,
  validateAndParseLayoutJson,
} from './defaultLayout';
import { disposeChunkGeometries } from './chunkBuilders';
import { soundFx } from './sound';

export interface MarqueeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MAX_UNDO = 80;

export class MapEditorController {
  private readonly scene: THREE.Scene;
  private readonly perspCam: THREE.PerspectiveCamera;
  private readonly orthoCam: THREE.OrthographicCamera;
  private readonly domElement: HTMLElement;
  private readonly world: WorldBuildResult;
  private readonly onCollidersChanged: () => void;
  private readonly onSnapshot: (snap: EditorSnapshot) => void;
  private readonly onMarquee: (rect: MarqueeRect | null) => void;

  private active = false;
  private tool: EditorTool = 'select';
  private viewMode: EditorViewMode = 'free';
  private gridSnap: GridSnapMode = 0;
  private snapToRoad = false;
  private multiSelect = false;
  private lockProportions = true;
  private showColliders = false;
  private activePaletteId: string | null = null;
  private statusMessage: string | null = null;
  private statusTimer = 0;

  private layerVisibility: LayerVisibility = {
    buildings: true,
    walls: true,
    trees: true,
    props: true,
    roads: true,
  };

  private drawWallSettings: DrawWallSettings = {
    wallStyle: 'block',
    height: 1.4,
    thickness: 0.22,
    hasCap: true,
  };
  private drawWallLastPoint: { x: number; z: number } | null = null;
  private drawWallCount = 0;

  // Selection & Undo/Redo
  private selectedIds: string[] = [];
  private undoStack: WorldLayoutConfig[] = [];
  private redoStack: WorldLayoutConfig[] = [];
  private idCounter = 1;

  // Editor Camera state
  private target = new THREE.Vector3(16, 0, 2);
  private camYaw = -Math.PI * 0.25;
  private camPitch = 0.72;
  private camDist = 48;
  private isoFrustum = 76;

  // Visual helpers group (only visible when editor is active or collider debug is on)
  private readonly helperRoot = new THREE.Group();
  private readonly selectionOutlineGroup = new THREE.Group();
  private readonly gizmoGroup = new THREE.Group();
  private readonly drawPreviewGroup = new THREE.Group();
  private readonly colliderDebugGroup = new THREE.Group();

  // Interactive handle meshes (wall A/B endpoints & rotate handle knob)
  private handleWallA: THREE.Mesh;
  private handleWallB: THREE.Mesh;
  private handleRotateRing: THREE.LineLoop;
  private handleRotateKnob: THREE.Mesh;
  private rotateRingRadius = 4.0;
  private drawStartMarker: THREE.Mesh;

  // Pointer & Multi-touch interaction state
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private dragMode:
    | 'none'
    | 'pan'
    | 'orbit'
    | 'moveObject'
    | 'wallA'
    | 'wallB'
    | 'rotateKnob'
    | 'marquee'
    | 'pinch' = 'none';
  private primaryPointerId: number | null = null;
  private pointerDownScreen = { x: 0, y: 0 };
  private pointerLastScreen = { x: 0, y: 0 };
  private pointerMoved = false;
  private dragStartGround = new THREE.Vector3();
  private dragInitialSnapshots = new Map<string, { x: number; z: number; x1?: number; z1?: number; x2?: number; z2?: number }>();
  private rotateStartAngle = 0;
  private rotateInitialRotY = 0;
  private rotateInitialWall: { x1: number; z1: number; x2: number; z2: number } | null = null;
  private dragDirty = false;
  private pinchStartDist = 0;
  private pinchStartAngle = 0;
  private pinchStartMid = { x: 0, y: 0 };

  // Scratch objects
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly tmpNdc = new THREE.Vector2();
  private readonly tmpHit = new THREE.Vector3();
  private readonly tmpProj = new THREE.Vector3();

  constructor(opts: {
    scene: THREE.Scene;
    perspCam: THREE.PerspectiveCamera;
    orthoCam: THREE.OrthographicCamera;
    domElement: HTMLElement;
    world: WorldBuildResult;
    onCollidersChanged: () => void;
    onSnapshot: (snap: EditorSnapshot) => void;
    onMarquee: (rect: MarqueeRect | null) => void;
  }) {
    this.scene = opts.scene;
    this.perspCam = opts.perspCam;
    this.orthoCam = opts.orthoCam;
    this.domElement = opts.domElement;
    this.world = opts.world;
    this.onCollidersChanged = opts.onCollidersChanged;
    this.onSnapshot = opts.onSnapshot;
    this.onMarquee = opts.onMarquee;

    this.helperRoot.visible = false;
    this.helperRoot.add(this.selectionOutlineGroup);
    this.helperRoot.add(this.gizmoGroup);
    this.helperRoot.add(this.drawPreviewGroup);
    this.scene.add(this.helperRoot);

    this.colliderDebugGroup.visible = false;
    this.scene.add(this.colliderDebugGroup);

    // Draggable Wall A / B end handles
    const handleGeo = new THREE.SphereGeometry(0.42, 14, 12);
    this.handleWallA = new THREE.Mesh(
      handleGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, depthTest: false })
    );
    this.handleWallA.renderOrder = 999;
    this.handleWallA.visible = false;

    this.handleWallB = new THREE.Mesh(
      handleGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false })
    );
    this.handleWallB.renderOrder = 999;
    this.handleWallB.visible = false;

    // Interactive Rotate Ring + Knob gizmo
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    this.handleRotateRing = new THREE.LineLoop(
      ringGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false })
    );
    this.handleRotateRing.renderOrder = 998;
    this.handleRotateRing.visible = false;

    this.handleRotateKnob = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false })
    );
    this.handleRotateKnob.renderOrder = 999;
    this.handleRotateKnob.visible = false;

    this.gizmoGroup.add(this.handleWallA, this.handleWallB, this.handleRotateRing, this.handleRotateKnob);

    // Draw wall start marker
    this.drawStartMarker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 1.8, 12),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 })
    );
    this.drawStartMarker.visible = false;
    this.drawPreviewGroup.add(this.drawStartMarker);
  }

  public isActive(): boolean {
    return this.active;
  }

  public getActiveCamera(): THREE.Camera {
    return this.viewMode === 'iso' ? this.orthoCam : this.perspCam;
  }

  public getPlayHerePosition(): { x: number; z: number; yaw: number } {
    return {
      x: this.target.x,
      z: this.target.z,
      yaw: this.camYaw,
    };
  }

  public enter(focusX?: number, focusZ?: number): void {
    this.active = true;
    this.helperRoot.visible = true;
    if (typeof focusX === 'number' && typeof focusZ === 'number') {
      this.target.set(focusX, 0, focusZ);
    }
    this.updateCamera();
    this.rebuildSelectionVisuals();
    if (this.showColliders) this.rebuildColliderDebug();
    this.bindPointerEvents();
    this.emitSnapshot();
  }

  public exit(): void {
    this.active = false;
    this.helperRoot.visible = false;
    this.colliderDebugGroup.visible = false;
    this.drawWallLastPoint = null;
    this.drawWallCount = 0;
    this.drawStartMarker.visible = false;
    this.pointers.clear();
    this.dragMode = 'none';
    this.onMarquee(null);
    this.unbindPointerEvents();
    this.emitSnapshot();
  }

  public update(dt: number): void {
    if (!this.active) return;
    if (this.statusTimer > 0) {
      this.statusTimer -= dt;
      if (this.statusTimer <= 0) {
        this.statusMessage = null;
        this.emitSnapshot();
      }
    }
    this.updateCamera();
  }

  public updateCamera(): void {
    const w = Math.max(1, this.domElement.clientWidth);
    const h = Math.max(1, this.domElement.clientHeight);
    const aspect = w / h;

    if (this.viewMode === 'iso') {
      this.orthoCam.left = (-this.isoFrustum * aspect) / 2;
      this.orthoCam.right = (this.isoFrustum * aspect) / 2;
      this.orthoCam.top = this.isoFrustum / 2;
      this.orthoCam.bottom = -this.isoFrustum / 2;
      this.orthoCam.updateProjectionMatrix();
      this.orthoCam.position.set(
        this.target.x + (REFERENCE_CAMERA.position[0] - REFERENCE_CAMERA.lookAt[0]),
        this.target.y + (REFERENCE_CAMERA.position[1] - REFERENCE_CAMERA.lookAt[1]),
        this.target.z + (REFERENCE_CAMERA.position[2] - REFERENCE_CAMERA.lookAt[2])
      );
      this.orthoCam.lookAt(this.target);
    } else {
      const horiz = Math.cos(this.camPitch) * this.camDist;
      const vert = Math.sin(this.camPitch) * this.camDist;
      this.perspCam.position.set(
        this.target.x + Math.sin(this.camYaw) * horiz,
        Math.max(1.8, this.target.y + vert),
        this.target.z + Math.cos(this.camYaw) * horiz
      );
      this.perspCam.lookAt(this.target);
    }
  }

  private flashStatus(msg: string): void {
    this.statusMessage = msg;
    this.statusTimer = 2.6;
    this.emitSnapshot();
  }

  private generateUniqueId(prefix: string): string {
    const existing = new Set(this.world.getLayout().objects.map((o) => o.id));
    let id = `${prefix}_${Date.now().toString(36)}_${this.idCounter++}`;
    while (existing.has(id)) {
      id = `${prefix}_${Date.now().toString(36)}_${this.idCounter++}`;
    }
    return id;
  }

  private pushUndoState(): void {
    this.undoStack.push(cloneLayout(this.world.getLayout()));
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
  }

  private commitChange(affectedChunks: Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>): void {
    for (const c of affectedChunks) {
      this.world.rebuildChunk(c);
    }
    this.onCollidersChanged();
    if (this.showColliders) this.rebuildColliderDebug();
    saveLayoutToStorage(this.world.getLayout());
    this.rebuildSelectionVisuals();
    this.emitSnapshot();
  }

  private chunkForKind(kind: MapObject['kind']): 'walls' | 'trees' | 'poles' | 'props' | 'roads' | null {
    if (kind === 'wall') return 'walls';
    if (kind === 'tree') return 'trees';
    if (kind === 'pole') return 'poles';
    if (kind === 'prop') return 'props';
    if (kind === 'road') return 'roads';
    return null;
  }

  // ============================================================================
  // PUBLIC EDITOR COMMANDS (Called by MapEditorUI)
  // ============================================================================
  public setViewMode(mode: EditorViewMode): void {
    this.viewMode = mode;
    this.updateCamera();
    soundFx.playClick();
    this.emitSnapshot();
  }

  public setTool(tool: EditorTool): void {
    this.tool = tool;
    if (tool !== 'drawWall') {
      this.drawWallLastPoint = null;
      this.drawWallCount = 0;
      this.drawStartMarker.visible = false;
    }
    if (tool !== 'place') {
      this.activePaletteId = null;
    }
    soundFx.playClick();
    this.emitSnapshot();
  }

  public selectPaletteItem(paletteId: string): void {
    // Wall presets launch Draw Wall tool directly with that style
    if (paletteId.startsWith('wall_')) {
      const style = paletteId.replace('wall_', '') as WallStyle;
      this.drawWallSettings = {
        ...this.drawWallSettings,
        wallStyle: style,
        hasCap: style === 'block' || style === 'stone',
      };
      this.tool = 'drawWall';
      this.activePaletteId = paletteId;
      this.drawWallLastPoint = null;
      this.drawWallCount = 0;
      this.drawStartMarker.visible = false;
      this.flashStatus(`Draw ${style} wall: tap point A, then point B`);
      soundFx.playClick();
      return;
    }
    this.activePaletteId = paletteId;
    this.tool = 'place';
    this.drawWallLastPoint = null;
    this.drawWallCount = 0;
    this.drawStartMarker.visible = false;
    this.flashStatus('Tap ground to place object');
    soundFx.playClick();
  }

  public finishWallChain(): void {
    this.drawWallLastPoint = null;
    this.drawWallCount = 0;
    this.drawStartMarker.visible = false;
    this.tool = 'select';
    this.emitSnapshot();
  }

  public setGridSnap(snap: GridSnapMode): void {
    this.gridSnap = snap;
    soundFx.playClick();
    this.emitSnapshot();
  }

  public toggleSnapToRoad(): void {
    this.snapToRoad = !this.snapToRoad;
    soundFx.playClick();
    this.emitSnapshot();
  }

  public toggleMultiSelect(): void {
    this.multiSelect = !this.multiSelect;
    soundFx.playClick();
    this.emitSnapshot();
  }

  public toggleLockProportions(): void {
    this.lockProportions = !this.lockProportions;
    soundFx.playClick();
    this.emitSnapshot();
  }

  public toggleShowColliders(): void {
    this.showColliders = !this.showColliders;
    this.colliderDebugGroup.visible = this.showColliders;
    if (this.showColliders) {
      this.rebuildColliderDebug();
    }
    soundFx.playClick();
    this.emitSnapshot();
  }

  public setLayerVisible(cat: LayerCategory, visible: boolean): void {
    this.layerVisibility = { ...this.layerVisibility, [cat]: visible };
    this.world.setLayerVisibility(this.layerVisibility);
    soundFx.playClick();
    this.emitSnapshot();
  }

  public setDrawWallSettings(partial: Partial<DrawWallSettings>): void {
    this.drawWallSettings = { ...this.drawWallSettings, ...partial };
    this.emitSnapshot();
  }

  public clearSelection(): void {
    this.selectedIds = [];
    this.rebuildSelectionVisuals();
    this.emitSnapshot();
  }

  public focusSelected(): void {
    if (this.selectedIds.length === 0) return;
    const obj = this.world.getObjectById(this.selectedIds[0]);
    if (!obj) return;
    this.target.set(obj.x, 0, obj.z);
    this.updateCamera();
  }

  public nudgeSelected(dx: number, dz: number): void {
    const targets = this.getMutableSelectedObjects();
    if (targets.length === 0) return;
    this.pushUndoState();
    const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();
    for (const obj of targets) {
      this.translateObject(obj, dx, dz);
      const c = this.chunkForKind(obj.kind);
      if (c) chunks.add(c);
      else this.world.syncObjectTransform(obj);
    }
    this.commitChange(chunks);
  }

  public rotateSelected(deltaDeg: number): void {
    const targets = this.getMutableSelectedObjects();
    if (targets.length === 0) return;
    this.pushUndoState();
    const rad = THREE.MathUtils.degToRad(deltaDeg);
    const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();
    for (const obj of targets) {
      if (obj.kind === 'wall' && obj.wall) {
        this.rotateWallAroundMidpoint(obj, rad);
        chunks.add('walls');
      } else {
        obj.rotY = this.normalizeAngle(obj.rotY + rad);
        const c = this.chunkForKind(obj.kind);
        if (c) chunks.add(c);
        else this.world.syncObjectTransform(obj);
      }
    }
    soundFx.playClick();
    this.commitChange(chunks);
  }

  public scaleSelected(axis: 'x' | 'y' | 'z' | 'all', deltaPct: number): void {
    const targets = this.getMutableSelectedObjects();
    if (targets.length === 0) return;
    this.pushUndoState();
    const mult = 1 + deltaPct;
    const clampS = (v: number) => Math.max(0.2, Math.min(5.0, Math.round(v * 1000) / 1000));
    const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();

    for (const obj of targets) {
      const uniform = this.lockProportions || axis === 'all';
      if (uniform) {
        obj.scaleX = clampS(obj.scaleX * mult);
        obj.scaleY = clampS(obj.scaleY * mult);
        obj.scaleZ = clampS(obj.scaleZ * mult);
      } else if (axis === 'x') {
        obj.scaleX = clampS(obj.scaleX * mult);
      } else if (axis === 'y') {
        obj.scaleY = clampS(obj.scaleY * mult);
      } else if (axis === 'z') {
        obj.scaleZ = clampS(obj.scaleZ * mult);
      }
      const c = this.chunkForKind(obj.kind);
      if (c) chunks.add(c);
      else this.world.syncObjectTransform(obj);
    }
    soundFx.playClick();
    this.commitChange(chunks);
  }

  public updateSelectedWallParams(partial: {
    height?: number;
    thickness?: number;
    wallStyle?: WallStyle;
    hasCap?: boolean;
  }): void {
    const targets = this.getMutableSelectedObjects();
    if (targets.length === 0) return;
    this.pushUndoState();
    const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();
    for (const obj of targets) {
      if (obj.kind === 'wall' && obj.wall) {
        if (partial.height !== undefined) obj.wall.height = Math.max(0.35, Math.min(5.0, partial.height));
        if (partial.thickness !== undefined) obj.wall.thickness = Math.max(0.1, Math.min(1.0, partial.thickness));
        if (partial.wallStyle !== undefined) obj.wall.wallStyle = partial.wallStyle;
        if (partial.hasCap !== undefined) obj.wall.hasCap = partial.hasCap;
        chunks.add('walls');
      } else if (obj.kind === 'house' && obj.house?.compound && partial.height !== undefined) {
        obj.house.compound.wallHeight = Math.max(0.4, Math.min(3.5, partial.height));
        this.world.rebuildEntity(obj);
      }
    }
    this.commitChange(chunks);
  }

  public addOpeningToSelectedWall(type: 'gate' | 'door'): void {
    const targets = this.getMutableSelectedObjects().filter((o) => o.kind === 'wall' && o.wall);
    if (targets.length === 0) return;
    const obj = targets[0];
    const w = obj.wall!;
    const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    const width = type === 'gate' ? 2.2 : 1.15;
    if (len < width + 0.6) {
      this.flashStatus(`Wall is too short (${len.toFixed(1)}m) for a ${type}`);
      return;
    }
    this.pushUndoState();
    // Place opening at midpoint or shifted slightly if an opening already exists there
    let offset = len * 0.5;
    if (w.openings.some((op) => Math.abs(op.offset - offset) < width)) {
      offset = Math.min(len - width * 0.6, Math.max(width * 0.6, len * 0.28));
      if (w.openings.some((op) => Math.abs(op.offset - offset) < width)) {
        offset = Math.min(len - width * 0.6, len * 0.72);
      }
    }
    w.openings.push({
      id: this.generateUniqueId(type),
      type,
      offset,
      width,
    });
    soundFx.playPlace();
    this.flashStatus(`Added ${type} (${width}m opening) — walkable!`);
    this.commitChange(new Set(['walls']));
  }

  public clearSelectedWallOpenings(): void {
    const targets = this.getMutableSelectedObjects().filter((o) => o.kind === 'wall' && o.wall);
    if (targets.length === 0) return;
    this.pushUndoState();
    for (const obj of targets) {
      obj.wall!.openings = [];
    }
    soundFx.playClick();
    this.commitChange(new Set(['walls']));
  }

  public splitSelectedWall(): void {
    const targets = this.getMutableSelectedObjects().filter((o) => o.kind === 'wall' && o.wall);
    if (targets.length === 0) return;
    const obj = targets[0];
    const w = obj.wall!;
    const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    if (len < 1.0) {
      this.flashStatus('Wall segment too short to split');
      return;
    }
    this.pushUndoState();
    const mx = (w.x1 + w.x2) * 0.5;
    const mz = (w.z1 + w.z2) * 0.5;
    const halfLen = len * 0.5;

    const openingsA = w.openings.filter((op) => op.offset < halfLen);
    const openingsB = w.openings
      .filter((op) => op.offset >= halfLen)
      .map((op) => ({ ...op, offset: op.offset - halfLen }));

    const oldX2 = w.x2;
    const oldZ2 = w.z2;

    // First half updates existing object
    w.x2 = mx;
    w.z2 = mz;
    w.openings = openingsA;
    obj.x = (w.x1 + w.x2) * 0.5;
    obj.z = (w.z1 + w.z2) * 0.5;

    // Second half is a new wall object
    const seg2: MapObject = {
      ...JSON.parse(JSON.stringify(obj)),
      id: this.generateUniqueId('wall'),
      name: `${obj.name} (B)`,
      x: (mx + oldX2) * 0.5,
      z: (mz + oldZ2) * 0.5,
      wall: {
        ...w,
        x1: mx,
        z1: mz,
        x2: oldX2,
        z2: oldZ2,
        openings: openingsB,
      },
    };
    this.world.getLayout().objects.push(seg2);
    this.selectedIds = [obj.id, seg2.id];
    soundFx.playPlace();
    this.flashStatus('Split wall into 2 segments');
    this.commitChange(new Set(['walls']));
  }

  public duplicateSelected(): void {
    const selected = this.selectedIds
      .map((id) => this.world.getObjectById(id))
      .filter((o): o is MapObject => Boolean(o));
    if (selected.length === 0) return;

    this.pushUndoState();
    const layout = this.world.getLayout();
    const newIds: string[] = [];
    const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();

    for (const src of selected) {
      const copy: MapObject = JSON.parse(JSON.stringify(src));
      copy.id = this.generateUniqueId(src.kind);
      copy.name = `${src.name} (Copy)`;
      copy.locked = false;
      this.translateObject(copy, 1.8, 1.8);
      if (copy.pole) {
        copy.pole.chainId = 'custom';
      }
      layout.objects.push(copy);
      newIds.push(copy.id);

      const c = this.chunkForKind(copy.kind);
      if (c) chunks.add(c);
      else this.world.rebuildEntity(copy);
    }

    this.selectedIds = newIds;
    soundFx.playPlace();
    this.flashStatus(`Duplicated ${newIds.length} object${newIds.length > 1 ? 's' : ''}`);
    this.commitChange(chunks);
  }

  public deleteSelected(): void {
    const targets = this.getMutableSelectedObjects();
    if (targets.length === 0) {
      this.flashStatus('Selected object is locked — unlock first');
      return;
    }
    this.pushUndoState();
    const layout = this.world.getLayout();
    const deleteSet = new Set(targets.map((t) => t.id));
    const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();

    for (const t of targets) {
      const c = this.chunkForKind(t.kind);
      if (c) chunks.add(c);
      else this.world.removeEntity(t.id);
    }
    layout.objects = layout.objects.filter((o) => !deleteSet.has(o.id));
    this.selectedIds = this.selectedIds.filter((id) => !deleteSet.has(id));
    soundFx.playDelete();
    this.flashStatus(`Deleted ${targets.length} object${targets.length > 1 ? 's' : ''}`);
    this.commitChange(chunks);
  }

  public mirrorSelected(): void {
    const targets = this.getMutableSelectedObjects();
    if (targets.length === 0) return;
    this.pushUndoState();
    const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();
    for (const obj of targets) {
      obj.mirrored = !obj.mirrored;
      if (obj.kind === 'wall' && obj.wall) {
        const { x1, z1, x2, z2 } = obj.wall;
        obj.wall.x1 = x2;
        obj.wall.z1 = z2;
        obj.wall.x2 = x1;
        obj.wall.z2 = z1;
        chunks.add('walls');
      } else {
        const c = this.chunkForKind(obj.kind);
        if (c) chunks.add(c);
        else this.world.syncObjectTransform(obj);
      }
    }
    soundFx.playClick();
    this.commitChange(chunks);
  }

  public toggleLockSelected(): void {
    const selected = this.selectedIds
      .map((id) => this.world.getObjectById(id))
      .filter((o): o is MapObject => Boolean(o));
    if (selected.length === 0) return;
    this.pushUndoState();
    const nextLock = !selected.every((o) => o.locked);
    for (const o of selected) {
      o.locked = nextLock;
    }
    soundFx.playClick();
    saveLayoutToStorage(this.world.getLayout());
    this.flashStatus(nextLock ? 'Locked selection' : 'Unlocked selection');
    this.emitSnapshot();
  }

  public undo(): void {
    if (this.undoStack.length === 0) return;
    this.redoStack.push(cloneLayout(this.world.getLayout()));
    const prev = this.undoStack.pop()!;
    this.world.setLayout(prev);
    this.world.setLayerVisibility(this.layerVisibility);
    this.selectedIds = this.selectedIds.filter((id) => Boolean(this.world.getObjectById(id)));
    this.onCollidersChanged();
    if (this.showColliders) this.rebuildColliderDebug();
    saveLayoutToStorage(this.world.getLayout());
    this.rebuildSelectionVisuals();
    soundFx.playClick();
    this.flashStatus('Undo');
  }

  public redo(): void {
    if (this.redoStack.length === 0) return;
    this.undoStack.push(cloneLayout(this.world.getLayout()));
    const next = this.redoStack.pop()!;
    this.world.setLayout(next);
    this.world.setLayerVisibility(this.layerVisibility);
    this.selectedIds = this.selectedIds.filter((id) => Boolean(this.world.getObjectById(id)));
    this.onCollidersChanged();
    if (this.showColliders) this.rebuildColliderDebug();
    saveLayoutToStorage(this.world.getLayout());
    this.rebuildSelectionVisuals();
    soundFx.playClick();
    this.flashStatus('Redo');
  }

  public resetToDefaultLayout(): void {
    this.pushUndoState();
    const def = createDefaultWorldLayout();
    this.world.setLayout(def);
    this.world.setLayerVisibility(this.layerVisibility);
    this.selectedIds = [];
    this.onCollidersChanged();
    if (this.showColliders) this.rebuildColliderDebug();
    saveLayoutToStorage(def);
    this.rebuildSelectionVisuals();
    soundFx.playClick();
    this.flashStatus('Reset to default Tsukimidai layout');
  }

  public exportLayoutJson(): string {
    return JSON.stringify(this.world.getLayout(), null, 2);
  }

  public importLayoutJson(raw: string): { ok: boolean; error?: string } {
    const parsed = validateAndParseLayoutJson(raw);
    if (!parsed) {
      return { ok: false, error: 'Invalid layout JSON format. Must contain an "objects" array.' };
    }
    this.pushUndoState();
    this.world.setLayout(parsed);
    this.world.setLayerVisibility(this.layerVisibility);
    this.selectedIds = [];
    this.onCollidersChanged();
    if (this.showColliders) this.rebuildColliderDebug();
    saveLayoutToStorage(parsed);
    this.rebuildSelectionVisuals();
    soundFx.playPlace();
    this.flashStatus(`Loaded ${parsed.objects.length} objects from JSON`);
    return { ok: true };
  }

  // ============================================================================
  // GEOMETRY / SNAPPING / SELECTION HELPERS
  // ============================================================================
  private getMutableSelectedObjects(): MapObject[] {
    return this.selectedIds
      .map((id) => this.world.getObjectById(id))
      .filter((o): o is MapObject => Boolean(o && !o.locked));
  }

  private normalizeAngle(a: number): number {
    let r = a % (Math.PI * 2);
    if (r > Math.PI) r -= Math.PI * 2;
    if (r < -Math.PI) r += Math.PI * 2;
    return r;
  }

  private translateObject(obj: MapObject, dx: number, dz: number): void {
    obj.x = Math.round((obj.x + dx) * 1000) / 1000;
    obj.z = Math.round((obj.z + dz) * 1000) / 1000;
    if (obj.kind === 'wall' && obj.wall) {
      obj.wall.x1 = Math.round((obj.wall.x1 + dx) * 1000) / 1000;
      obj.wall.z1 = Math.round((obj.wall.z1 + dz) * 1000) / 1000;
      obj.wall.x2 = Math.round((obj.wall.x2 + dx) * 1000) / 1000;
      obj.wall.z2 = Math.round((obj.wall.z2 + dz) * 1000) / 1000;
    }
    // Keep ground height synced for objects on Urayama hill
    if (obj.kind === 'tree' || obj.kind === 'prop' || obj.kind === 'pole') {
      const gh = this.world.getGroundHeight(obj.x, obj.z);
      if (gh > 0.05) obj.y = Math.max(0, gh - (obj.kind === 'tree' ? 0.35 : 0));
      else obj.y = 0;
    }
  }

  private rotateWallAroundMidpoint(obj: MapObject, deltaRad: number): void {
    if (!obj.wall) return;
    const w = obj.wall;
    const cx = (w.x1 + w.x2) * 0.5;
    const cz = (w.z1 + w.z2) * 0.5;
    const cos = Math.cos(deltaRad);
    const sin = Math.sin(deltaRad);
    const rx1 = w.x1 - cx;
    const rz1 = w.z1 - cz;
    const rx2 = w.x2 - cx;
    const rz2 = w.z2 - cz;
    w.x1 = cx + rx1 * cos + rz1 * sin;
    w.z1 = cz - rx1 * sin + rz1 * cos;
    w.x2 = cx + rx2 * cos + rz2 * sin;
    w.z2 = cz - rx2 * sin + rz2 * cos;
    obj.x = cx;
    obj.z = cz;
  }

  private snapPoint(x: number, z: number): { x: number; z: number } {
    let sx = x;
    let sz = z;
    if (this.gridSnap > 0) {
      sx = Math.round(sx / this.gridSnap) * this.gridSnap;
      sz = Math.round(sz / this.gridSnap) * this.gridSnap;
    }
    if (this.snapToRoad) {
      const threshold = 1.65;
      let bestDist = threshold;
      let bestX = sx;
      let bestZ = sz;
      for (const obj of this.world.getLayout().objects) {
        if (obj.kind !== 'road' || !obj.road) continue;
        const r = obj.road;
        const halfW = r.width * 0.5 + 0.35;
        if (r.axis === 'x') {
          if (sx >= obj.x - r.length * 0.5 - 1 && sx <= obj.x + r.length * 0.5 + 1) {
            for (const edgeZ of [obj.z - halfW, obj.z + halfW]) {
              const d = Math.abs(sz - edgeZ);
              if (d < bestDist) {
                bestDist = d;
                bestX = sx;
                bestZ = edgeZ;
              }
            }
          }
        } else {
          if (sz >= obj.z - r.length * 0.5 - 1 && sz <= obj.z + r.length * 0.5 + 1) {
            for (const edgeX of [obj.x - halfW, obj.x + halfW]) {
              const d = Math.abs(sx - edgeX);
              if (d < bestDist) {
                bestDist = d;
                bestX = edgeX;
                bestZ = sz;
              }
            }
          }
        }
      }
      sx = bestX;
      sz = bestZ;
    }
    return { x: Math.round(sx * 100) / 100, z: Math.round(sz * 100) / 100 };
  }

  private screenToRay(clientX: number, clientY: number): THREE.Ray {
    const rect = this.domElement.getBoundingClientRect();
    this.tmpNdc.set(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    this.raycaster.setFromCamera(this.tmpNdc, this.getActiveCamera());
    return this.raycaster.ray;
  }

  private screenToGround(clientX: number, clientY: number, out = new THREE.Vector3()): THREE.Vector3 | null {
    const ray = this.screenToRay(clientX, clientY);
    const hit = ray.intersectPlane(this.groundPlane, out);
    return hit;
  }

  private pickObjectAtScreen(clientX: number, clientY: number): MapObject | null {
    const ray = this.screenToRay(clientX, clientY);
    const objects = this.world.getLayout().objects;

    let bestObj: MapObject | null = null;
    let bestDist = Infinity;
    let bestRoad: MapObject | null = null;
    let bestRoadDist = Infinity;

    for (let i = 0; i < objects.length; i++) {
      const obj = objects[i];
      if (!this.layerVisibility[obj.category]) continue;
      const box = this.world.getObjectWorldBox(obj.id);
      if (!box) continue;
      const hit = ray.intersectBox(box, this.tmpHit);
      if (!hit) continue;
      const d = ray.origin.distanceTo(hit);
      if (obj.kind === 'road') {
        if (d < bestRoadDist) {
          bestRoadDist = d;
          bestRoad = obj;
        }
      } else {
        if (d < bestDist) {
          bestDist = d;
          bestObj = obj;
        }
      }
    }

    return bestObj ?? bestRoad;
  }

  private rebuildSelectionVisuals(): void {
    while (this.selectionOutlineGroup.children.length > 0) {
      const ch = this.selectionOutlineGroup.children[0];
      this.selectionOutlineGroup.remove(ch);
      disposeChunkGeometries(ch);
    }

    this.handleWallA.visible = false;
    this.handleWallB.visible = false;
    this.handleRotateRing.visible = false;
    this.handleRotateKnob.visible = false;

    if (!this.active || this.selectedIds.length === 0) return;

    for (const id of this.selectedIds) {
      const box = this.world.getObjectWorldBox(id);
      if (!box) continue;
      const helper = new THREE.Box3Helper(box.clone().expandByScalar(0.12), new THREE.Color(0xfacc15));
      this.selectionOutlineGroup.add(helper);
    }

    // Show interactive gizmo handles for single selected unlocked object
    if (this.selectedIds.length === 1) {
      const obj = this.world.getObjectById(this.selectedIds[0]);
      if (!obj || obj.locked) return;
      const box = this.world.getObjectWorldBox(obj.id);
      if (!box) return;

      if (obj.kind === 'wall' && obj.wall) {
        const hY = obj.y + Math.max(0.8, obj.wall.height * obj.scaleY + 0.35);
        this.handleWallA.position.set(obj.wall.x1, hY, obj.wall.z1);
        this.handleWallB.position.set(obj.wall.x2, hY, obj.wall.z2);
        this.handleWallA.visible = true;
        this.handleWallB.visible = true;
      }

      // Rotate ring + knob around object
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      this.rotateRingRadius = Math.max(2.2, Math.hypot(size.x, size.z) * 0.55 + 0.8);
      const ringY = Math.max(0.35, obj.y + 0.45);
      this.handleRotateRing.position.set(obj.x, ringY, obj.z);
      this.handleRotateRing.scale.set(this.rotateRingRadius, 1, this.rotateRingRadius);
      this.handleRotateRing.visible = true;

      const knobAngle = obj.kind === 'wall' && obj.wall
        ? Math.atan2(obj.wall.z2 - obj.wall.z1, obj.wall.x2 - obj.wall.x1)
        : -obj.rotY;
      this.handleRotateKnob.position.set(
        obj.x + Math.cos(knobAngle) * this.rotateRingRadius,
        ringY,
        obj.z + Math.sin(knobAngle) * this.rotateRingRadius
      );
      this.handleRotateKnob.visible = true;
    }
  }

  private rebuildColliderDebug(): void {
    while (this.colliderDebugGroup.children.length > 0) {
      const ch = this.colliderDebugGroup.children[0];
      this.colliderDebugGroup.remove(ch);
      disposeChunkGeometries(ch);
    }

    const colliders: ColliderBox[] = this.world.getAllColliders();
    if (colliders.length === 0) return;

    const positions: number[] = [];
    const pushEdge = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      positions.push(ax, ay, az, bx, by, bz);
    };

    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      const x0 = b.minX, x1 = b.maxX, y0 = b.minY + 0.04, y1 = b.maxY, z0 = b.minZ, z1 = b.maxZ;
      // Bottom 4
      pushEdge(x0, y0, z0, x1, y0, z0);
      pushEdge(x1, y0, z0, x1, y0, z1);
      pushEdge(x1, y0, z1, x0, y0, z1);
      pushEdge(x0, y0, z1, x0, y0, z0);
      // Top 4
      pushEdge(x0, y1, z0, x1, y1, z0);
      pushEdge(x1, y1, z0, x1, y1, z1);
      pushEdge(x1, y1, z1, x0, y1, z1);
      pushEdge(x0, y1, z1, x0, y1, z0);
      // Vertical 4
      pushEdge(x0, y0, z0, x0, y1, z0);
      pushEdge(x1, y0, z0, x1, y1, z0);
      pushEdge(x1, y0, z1, x1, y1, z1);
      pushEdge(x0, y0, z1, x0, y1, z1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.75 });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    this.colliderDebugGroup.add(lines);
  }

  // ============================================================================
  // POINTER / TOUCH HANDLERS (1-finger drag, 2-finger pinch+rotate, handles, marquee)
  // ============================================================================
  private readonly handleContextMenu = (e: MouseEvent): void => {
    if (this.active) e.preventDefault();
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (!this.active) return;
    e.preventDefault();
    if (this.viewMode === 'iso') {
      this.isoFrustum = THREE.MathUtils.clamp(this.isoFrustum + e.deltaY * 0.06, 20, 175);
    } else {
      this.camDist = THREE.MathUtils.clamp(this.camDist * (1 + e.deltaY * 0.0012), 8, 165);
    }
    this.updateCamera();
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.active) return;
    e.preventDefault();
    try {
      this.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger touch gesture: pinch zoom + 2-finger rotate + 2-finger pitch
    if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      this.dragMode = 'pinch';
      this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.pinchStartAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      this.pinchStartMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
      this.onMarquee(null);
      return;
    }

    if (this.pointers.size > 2) return;

    this.primaryPointerId = e.pointerId;
    this.pointerDownScreen = { x: e.clientX, y: e.clientY };
    this.pointerLastScreen = { x: e.clientX, y: e.clientY };
    this.pointerMoved = false;
    this.dragDirty = false;

    // Right or middle mouse button always orbits
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.altKey)) {
      this.dragMode = 'orbit';
      return;
    }

    // Check gizmo handles first when in select tool
    if (this.tool === 'select') {
      this.screenToRay(e.clientX, e.clientY);
      const handles: THREE.Object3D[] = [];
      if (this.handleWallA.visible) handles.push(this.handleWallA);
      if (this.handleWallB.visible) handles.push(this.handleWallB);
      if (this.handleRotateKnob.visible) handles.push(this.handleRotateKnob);
      if (handles.length > 0) {
        const hits = this.raycaster.intersectObjects(handles, false);
        if (hits.length > 0) {
          const hitObj = hits[0].object;
          const sel = this.world.getObjectById(this.selectedIds[0]);
          if (sel && !sel.locked) {
            this.pushUndoState();
            if (hitObj === this.handleWallA) {
              this.dragMode = 'wallA';
              return;
            }
            if (hitObj === this.handleWallB) {
              this.dragMode = 'wallB';
              return;
            }
            if (hitObj === this.handleRotateKnob) {
              const g = this.screenToGround(e.clientX, e.clientY);
              if (g) {
                this.rotateStartAngle = Math.atan2(g.z - sel.z, g.x - sel.x);
                this.rotateInitialRotY = sel.rotY;
                this.rotateInitialWall = sel.wall ? { x1: sel.wall.x1, z1: sel.wall.z1, x2: sel.wall.x2, z2: sel.wall.z2 } : null;
                this.dragMode = 'rotateKnob';
                return;
              }
            }
          }
        }
      }

      // Check if pressing on an already-selected unlocked object -> drag to move!
      const hitItem = this.pickObjectAtScreen(e.clientX, e.clientY);
      if (hitItem && this.selectedIds.includes(hitItem.id) && !hitItem.locked) {
        const g = this.screenToGround(e.clientX, e.clientY);
        if (g) {
          this.dragStartGround.copy(g);
          this.dragInitialSnapshots.clear();
          for (const id of this.selectedIds) {
            const o = this.world.getObjectById(id);
            if (o && !o.locked) {
              this.dragInitialSnapshots.set(id, {
                x: o.x,
                z: o.z,
                x1: o.wall?.x1,
                z1: o.wall?.z1,
                x2: o.wall?.x2,
                z2: o.wall?.z2,
              });
            }
          }
          this.dragMode = 'moveObject';
          return;
        }
      }

      // Multi-select drag-box marquee on empty ground
      if (this.multiSelect && !hitItem) {
        this.dragMode = 'marquee';
        return;
      }
    }

    // Default 1-finger drag on empty ground: pan camera
    this.dragMode = 'pan';
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.active || !this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2-finger pinch zoom + rotate
    if (this.dragMode === 'pinch' && this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };

      if (this.pinchStartDist > 10 && dist > 10) {
        const scaleRatio = this.pinchStartDist / dist;
        if (this.viewMode === 'iso') {
          this.isoFrustum = THREE.MathUtils.clamp(this.isoFrustum * scaleRatio, 20, 175);
        } else {
          this.camDist = THREE.MathUtils.clamp(this.camDist * scaleRatio, 8, 165);
        }
        this.pinchStartDist = dist;
      }

      if (this.viewMode === 'free') {
        let dAng = ang - this.pinchStartAngle;
        if (dAng > Math.PI) dAng -= Math.PI * 2;
        if (dAng < -Math.PI) dAng += Math.PI * 2;
        this.camYaw -= dAng;
        const dMidY = mid.y - this.pinchStartMid.y;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dMidY * 0.004, 0.2, 1.42);
      }
      this.pinchStartAngle = ang;
      this.pinchStartMid = mid;
      this.updateCamera();
      return;
    }

    if (e.pointerId !== this.primaryPointerId) return;

    const dx = e.clientX - this.pointerLastScreen.x;
    const dy = e.clientY - this.pointerLastScreen.y;
    this.pointerLastScreen = { x: e.clientX, y: e.clientY };

    if (
      !this.pointerMoved &&
      Math.hypot(e.clientX - this.pointerDownScreen.x, e.clientY - this.pointerDownScreen.y) > 7
    ) {
      this.pointerMoved = true;
      if (this.dragMode === 'moveObject') {
        this.pushUndoState();
      }
    }

    if (this.dragMode === 'orbit' && this.viewMode === 'free') {
      this.camYaw -= dx * 0.0065;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0055, 0.2, 1.42);
      this.updateCamera();
    } else if (this.dragMode === 'pan' && this.pointerMoved) {
      if (this.viewMode === 'iso') {
        const scale = this.isoFrustum / Math.max(400, this.domElement.clientHeight);
        this.target.x -= (dx * 0.68 - dy * 0.68) * scale;
        this.target.z -= (dx * 0.68 + dy * 0.68) * scale;
      } else {
        const panScale = this.camDist * 0.0017;
        const rightX = Math.cos(this.camYaw);
        const rightZ = -Math.sin(this.camYaw);
        const fwdX = -Math.sin(this.camYaw);
        const fwdZ = -Math.cos(this.camYaw);
        this.target.x -= (rightX * dx - fwdX * dy) * panScale;
        this.target.z -= (rightZ * dx - fwdZ * dy) * panScale;
      }
      this.target.x = THREE.MathUtils.clamp(this.target.x, -120, 140);
      this.target.z = THREE.MathUtils.clamp(this.target.z, -120, 140);
      this.updateCamera();
    } else if (this.dragMode === 'marquee' && this.pointerMoved) {
      const x = Math.min(this.pointerDownScreen.x, e.clientX);
      const y = Math.min(this.pointerDownScreen.y, e.clientY);
      const w = Math.abs(e.clientX - this.pointerDownScreen.x);
      const h = Math.abs(e.clientY - this.pointerDownScreen.y);
      this.onMarquee({ x, y, w, h });
    } else if (this.dragMode === 'moveObject' && this.pointerMoved) {
      const g = this.screenToGround(e.clientX, e.clientY);
      if (!g) return;
      const rawDx = g.x - this.dragStartGround.x;
      const rawDz = g.z - this.dragStartGround.z;
      const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();
      for (const [id, init] of this.dragInitialSnapshots.entries()) {
        const obj = this.world.getObjectById(id);
        if (!obj) continue;
        const snapped = this.snapPoint(init.x + rawDx, init.z + rawDz);
        const effDx = snapped.x - init.x;
        const effDz = snapped.z - init.z;
        obj.x = snapped.x;
        obj.z = snapped.z;
        if (obj.kind === 'wall' && obj.wall && init.x1 !== undefined && init.z1 !== undefined && init.x2 !== undefined && init.z2 !== undefined) {
          obj.wall.x1 = Math.round((init.x1 + effDx) * 100) / 100;
          obj.wall.z1 = Math.round((init.z1 + effDz) * 100) / 100;
          obj.wall.x2 = Math.round((init.x2 + effDx) * 100) / 100;
          obj.wall.z2 = Math.round((init.z2 + effDz) * 100) / 100;
        }
        if (obj.kind === 'tree' || obj.kind === 'prop' || obj.kind === 'pole') {
          const gh = this.world.getGroundHeight(obj.x, obj.z);
          obj.y = gh > 0.05 ? Math.max(0, gh - (obj.kind === 'tree' ? 0.35 : 0)) : 0;
        }
        const c = this.chunkForKind(obj.kind);
        if (c) chunks.add(c);
        else this.world.syncObjectTransform(obj);
      }
      for (const c of chunks) this.world.rebuildChunk(c);
      this.dragDirty = true;
      this.rebuildSelectionVisuals();
      this.emitSnapshot();
    } else if (this.dragMode === 'wallA' || this.dragMode === 'wallB') {
      const sel = this.world.getObjectById(this.selectedIds[0]);
      const g = this.screenToGround(e.clientX, e.clientY);
      if (sel && sel.wall && g) {
        const snapped = this.snapPoint(g.x, g.z);
        if (this.dragMode === 'wallA') {
          sel.wall.x1 = snapped.x;
          sel.wall.z1 = snapped.z;
        } else {
          sel.wall.x2 = snapped.x;
          sel.wall.z2 = snapped.z;
        }
        sel.x = (sel.wall.x1 + sel.wall.x2) * 0.5;
        sel.z = (sel.wall.z1 + sel.wall.z2) * 0.5;
        this.world.rebuildChunk('walls');
        this.dragDirty = true;
        this.rebuildSelectionVisuals();
        this.emitSnapshot();
      }
    } else if (this.dragMode === 'rotateKnob') {
      const sel = this.world.getObjectById(this.selectedIds[0]);
      const g = this.screenToGround(e.clientX, e.clientY);
      if (sel && g) {
        const curAng = Math.atan2(g.z - sel.z, g.x - sel.x);
        const delta = -(curAng - this.rotateStartAngle);
        if (sel.kind === 'wall' && sel.wall && this.rotateInitialWall) {
          const w0 = this.rotateInitialWall;
          const cx = (w0.x1 + w0.x2) * 0.5;
          const cz = (w0.z1 + w0.z2) * 0.5;
          const cos = Math.cos(delta);
          const sin = Math.sin(delta);
          sel.wall.x1 = cx + (w0.x1 - cx) * cos + (w0.z1 - cz) * sin;
          sel.wall.z1 = cz - (w0.x1 - cx) * sin + (w0.z1 - cz) * cos;
          sel.wall.x2 = cx + (w0.x2 - cx) * cos + (w0.z2 - cz) * sin;
          sel.wall.z2 = cz - (w0.x2 - cx) * sin + (w0.z2 - cz) * cos;
          this.world.rebuildChunk('walls');
        } else {
          sel.rotY = this.normalizeAngle(this.rotateInitialRotY + delta);
          const c = this.chunkForKind(sel.kind);
          if (c) this.world.rebuildChunk(c);
          else this.world.syncObjectTransform(sel);
        }
        this.dragDirty = true;
        this.rebuildSelectionVisuals();
        this.emitSnapshot();
      }
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.active) return;
    this.pointers.delete(e.pointerId);
    try {
      this.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (this.dragMode === 'pinch') {
      if (this.pointers.size < 2) {
        this.dragMode = 'none';
      }
      return;
    }

    if (e.pointerId !== this.primaryPointerId) return;

    if (this.dragMode === 'marquee' && this.pointerMoved) {
      this.finishMarqueeSelection(
        Math.min(this.pointerDownScreen.x, e.clientX),
        Math.min(this.pointerDownScreen.y, e.clientY),
        Math.max(this.pointerDownScreen.x, e.clientX),
        Math.max(this.pointerDownScreen.y, e.clientY)
      );
      this.onMarquee(null);
    } else if (this.dragDirty) {
      // Finalize drag move / wall handle / rotate
      this.onCollidersChanged();
      if (this.showColliders) this.rebuildColliderDebug();
      saveLayoutToStorage(this.world.getLayout());
      this.emitSnapshot();
    } else if (!this.pointerMoved && e.button === 0) {
      // Clean TAP / CLICK!
      this.handleTap(e.clientX, e.clientY);
    }

    this.dragMode = 'none';
    this.primaryPointerId = null;
    this.dragDirty = false;
  };

  private handleTap(clientX: number, clientY: number): void {
    // 1. DRAW WALL polyline tool
    if (this.tool === 'drawWall') {
      const g = this.screenToGround(clientX, clientY);
      if (!g) return;
      const pt = this.snapPoint(g.x, g.z);
      if (!this.drawWallLastPoint) {
        this.drawWallLastPoint = pt;
        this.drawWallCount = 1;
        this.drawStartMarker.position.set(pt.x, 0.9, pt.z);
        this.drawStartMarker.visible = true;
        soundFx.playClick();
        this.flashStatus(`Point A set (${pt.x}, ${pt.z}) — tap point B`);
        return;
      }
      const dist = Math.hypot(pt.x - this.drawWallLastPoint.x, pt.z - this.drawWallLastPoint.z);
      if (dist < 0.4) {
        this.flashStatus('Tap further away (>= 0.4m) to place next wall point');
        return;
      }

      this.pushUndoState();
      const id = this.generateUniqueId('wall');
      const wallObj: MapObject = {
        id,
        name: `Wall (${this.drawWallSettings.wallStyle})`,
        category: 'walls',
        kind: 'wall',
        x: (this.drawWallLastPoint.x + pt.x) * 0.5,
        y: 0,
        z: (this.drawWallLastPoint.z + pt.z) * 0.5,
        rotY: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        mirrored: false,
        locked: false,
        wall: {
          x1: this.drawWallLastPoint.x,
          z1: this.drawWallLastPoint.z,
          x2: pt.x,
          z2: pt.z,
          height: this.drawWallSettings.height,
          thickness: this.drawWallSettings.thickness,
          wallStyle: this.drawWallSettings.wallStyle,
          hasCap: this.drawWallSettings.hasCap,
          openings: [],
        },
      };
      this.world.getLayout().objects.push(wallObj);
      this.drawWallLastPoint = pt;
      this.drawWallCount++;
      this.drawStartMarker.position.set(pt.x, 0.9, pt.z);
      this.selectedIds = [id];
      soundFx.playPlace();
      this.flashStatus(`Placed ${dist.toFixed(1)}m wall — tap next point or press Done`);
      this.commitChange(new Set(['walls']));
      return;
    }

    // 2. PLACE FROM PALETTE tool
    if (this.tool === 'place' && this.activePaletteId) {
      const g = this.screenToGround(clientX, clientY);
      if (!g) return;
      const pt = this.snapPoint(g.x, g.z);
      const gh = Math.max(0, this.world.getGroundHeight(pt.x, pt.z));
      const id = this.generateUniqueId('item');
      const newObj = createObjectFromPalette(this.activePaletteId, pt.x, gh, pt.z, id);
      if (!newObj) return;

      this.pushUndoState();
      this.world.getLayout().objects.push(newObj);
      const c = this.chunkForKind(newObj.kind);
      const chunks = new Set<'walls' | 'trees' | 'poles' | 'props' | 'roads'>();
      if (c) chunks.add(c);
      else this.world.rebuildEntity(newObj);

      this.selectedIds = [newObj.id];
      this.tool = 'select';
      this.activePaletteId = null;
      soundFx.playPlace();
      this.flashStatus(`Placed ${newObj.name} — drag to adjust`);
      this.commitChange(chunks);
      return;
    }

    // 3. SELECT tool
    const hit = this.pickObjectAtScreen(clientX, clientY);
    if (!hit) {
      if (!this.multiSelect && this.selectedIds.length > 0) {
        this.selectedIds = [];
        this.rebuildSelectionVisuals();
        this.emitSnapshot();
      }
      return;
    }

    if (this.multiSelect) {
      if (this.selectedIds.includes(hit.id)) {
        this.selectedIds = this.selectedIds.filter((i) => i !== hit.id);
      } else {
        this.selectedIds = [...this.selectedIds, hit.id];
      }
    } else {
      this.selectedIds = [hit.id];
    }
    soundFx.playClick();
    this.rebuildSelectionVisuals();
    this.emitSnapshot();
  }

  private finishMarqueeSelection(x0: number, y0: number, x1: number, y1: number): void {
    const rect = this.domElement.getBoundingClientRect();
    const cam = this.getActiveCamera();
    const matched: string[] = [];

    for (const obj of this.world.getLayout().objects) {
      if (!this.layerVisibility[obj.category]) continue;
      this.tmpProj.set(obj.x, obj.y + 1.0, obj.z).project(cam);
      if (this.tmpProj.z < -1 || this.tmpProj.z > 1) continue;
      const sx = rect.left + (this.tmpProj.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-this.tmpProj.y * 0.5 + 0.5) * rect.height;
      if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) {
        matched.push(obj.id);
      }
    }
    this.selectedIds = matched;
    soundFx.playClick();
    this.rebuildSelectionVisuals();
    this.emitSnapshot();
  }

  private bindPointerEvents(): void {
    this.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this.handleContextMenu);
  }

  private unbindPointerEvents(): void {
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.domElement.removeEventListener('wheel', this.handleWheel);
    this.domElement.removeEventListener('contextmenu', this.handleContextMenu);
  }

  // ============================================================================
  // SNAPSHOT EMITTER FOR REACT UI
  // ============================================================================
  private buildPrimarySelectedInfo(): SelectedObjectInfo | null {
    if (this.selectedIds.length === 0) return null;
    const obj = this.world.getObjectById(this.selectedIds[0]);
    if (!obj) return null;

    let wallInfo: SelectedObjectInfo['wall'];
    if (obj.kind === 'wall' && obj.wall) {
      const w = obj.wall;
      wallInfo = {
        x1: Math.round(w.x1 * 100) / 100,
        z1: Math.round(w.z1 * 100) / 100,
        x2: Math.round(w.x2 * 100) / 100,
        z2: Math.round(w.z2 * 100) / 100,
        length: Math.round(Math.hypot(w.x2 - w.x1, w.z2 - w.z1) * 100) / 100,
        height: Math.round(w.height * 100) / 100,
        thickness: Math.round(w.thickness * 100) / 100,
        wallStyle: w.wallStyle,
        hasCap: w.hasCap,
        openingsCount: w.openings.length,
      };
    }

    return {
      id: obj.id,
      name: obj.name,
      category: obj.category,
      kind: obj.kind,
      x: Math.round(obj.x * 100) / 100,
      y: Math.round(obj.y * 100) / 100,
      z: Math.round(obj.z * 100) / 100,
      rotYDeg: Math.round(THREE.MathUtils.radToDeg(obj.rotY)),
      scaleX: Math.round(obj.scaleX * 100) / 100,
      scaleY: Math.round(obj.scaleY * 100) / 100,
      scaleZ: Math.round(obj.scaleZ * 100) / 100,
      mirrored: obj.mirrored,
      locked: obj.locked,
      wall: wallInfo,
      compoundWallHeight: obj.house?.compound?.wallHeight,
    };
  }

  public getSnapshot(): EditorSnapshot {
    let pairDistance: number | null = null;
    if (this.selectedIds.length === 2) {
      const a = this.world.getObjectById(this.selectedIds[0]);
      const b = this.world.getObjectById(this.selectedIds[1]);
      if (a && b) {
        pairDistance = Math.round(Math.hypot(b.x - a.x, b.z - a.z) * 100) / 100;
      }
    }

    return {
      active: this.active,
      tool: this.tool,
      viewMode: this.viewMode,
      selectedIds: [...this.selectedIds],
      primarySelected: this.buildPrimarySelectedInfo(),
      pairDistance,
      gridSnap: this.gridSnap,
      snapToRoad: this.snapToRoad,
      multiSelect: this.multiSelect,
      lockProportions: this.lockProportions,
      showColliders: this.showColliders,
      layerVisibility: { ...this.layerVisibility },
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      drawWallSettings: { ...this.drawWallSettings },
      drawWallPointsCount: this.drawWallCount,
      activePaletteId: this.activePaletteId,
      totalObjects: this.world.getLayout().objects.length,
      statusMessage: this.statusMessage,
    };
  }

  private emitSnapshot(): void {
    this.onSnapshot(this.getSnapshot());
  }

  public dispose(): void {
    this.unbindPointerEvents();
    disposeChunkGeometries(this.helperRoot);
    disposeChunkGeometries(this.colliderDebugGroup);
    this.scene.remove(this.helperRoot);
    this.scene.remove(this.colliderDebugGroup);
  }
}
