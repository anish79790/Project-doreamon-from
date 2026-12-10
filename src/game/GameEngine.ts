import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ColliderBox,
  FloorZone,
  getZoneName,
  HudSnapshot,
  InteractiveItem,
  NOBITA_HOUSE_ORIGIN,
  PLAYER_SPAWN,
  StairZone,
  WORLD_HALF_SIZE,
  WORLD_LANDMARKS,
} from './worldData';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { buildNobitaHouse, NobitaHouseBuildResult } from './nobitaHouse';
import { buildNeighborhood, NeighborhoodBuildResult } from './neighborhood';
import { gameAudio } from './audio';

export interface GameEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onToast: (message: string, tone?: 'info' | 'heal' | 'gadget' | 'warn') => void;
  onWebglLost?: () => void;
}

const EYE_HEIGHT = 1.56;
const PLAYER_RADIUS = 0.36;
const GRAVITY = -19.5;
const JUMP_SPEED = 6.9;
const WALK_SPEED = 5.4;
const SPRINT_SPEED = 9.4;

// Pre-allocated math helpers outside render loop (zero GC)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _playerFeet = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class DoraemonGameEngine {
  private container: HTMLElement;
  private callbacks: GameEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private nobitaHouse: NobitaHouseBuildResult;
  private neighborhood: NeighborhoodBuildResult;
  private colliders: ColliderBox[] = [];
  private floorZones: FloorZone[] = [];
  private stairZones: StairZone[] = [];
  private interactives: InteractiveItem[] = [];

  // Waypoint 3D Beacon
  private waypointMesh: THREE.Group;
  private activeWaypoint: { id: string; name: string; x: number; z: number } | null = null;

  // Player state
  private started = false;
  private paused = false;
  private playerX = PLAYER_SPAWN.x;
  private playerY = PLAYER_SPAWN.y;
  private playerZ = PLAYER_SPAWN.z;
  private velocityY = 0;
  private grounded = true;
  private fallPeakY = 0;
  private yaw = PLAYER_SPAWN.yaw;
  private pitch = -0.06;
  private targetYaw = PLAYER_SPAWN.yaw;
  private targetPitch = -0.06;
  private health = 100;
  private maxHealth = 100;
  private stamina = 100;
  private maxStamina = 100;
  private dorayakiCount = 0;
  private currentSurface: FloorZone['surface'] = 'road';
  private walkBobPhase = 0;
  private stepTimer = 0;

  // Input state
  private joyX = 0;
  private joyY = 0;
  private sprinting = false;
  private keys: Record<string, boolean> = {};
  private nearestInteractive: InteractiveItem | null = null;

  // Loop & lifecycle
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private hudEmitAccum = 0;
  private doraemonLineIdx = 0;

  private readonly doraemonLines = [
    'Doraemon: "Nobita! Finish your homework before going to the Vacant Lot!"',
    'Doraemon: "Try opening your Study Desk drawer to check the Time Machine!"',
    'Doraemon: "The pink Anywhere Door behind me takes you straight to the Baseball Field!"',
    'Doraemon: "Slide open my Oshiire closet if you want to see my comfy futon!"',
  ];

  constructor(container: HTMLElement, callbacks: GameEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    // Scene & bright Japanese summer sky matched to atmospheric sky dome horizon
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcdeaff);
    this.scene.fog = new THREE.FogExp2(0xcdeaff, 0.003);

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);
    this.camera = new THREE.PerspectiveCamera(68, w / h, 0.12, 340);
    this.camera.rotation.order = 'YXZ';

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Studio Environment Reflection (PMREM RoomEnvironment on all devices)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Warm Sunlight Key + Cool Sky/Ground Hemisphere Fill
    const hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x739c58, 0.78);
    hemiLight.position.set(0, 60, 0);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4d9, 1.85);
    sunLight.position.set(-28, 52, -32);
    sunLight.castShadow = !this.isSoftwareGl;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 160;
    const d = 62;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
    // Focus shadow frustum centered near Nobita's House & Central Street
    sunLight.target.position.set(-34, 0, 22);
    this.scene.add(sunLight);
    this.scene.add(sunLight.target);

    // Procedural Textures
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    // Build Nobita's Exact Enterable 2-Story House
    this.nobitaHouse = buildNobitaHouse(this.textures, this.isSoftwareGl);
    this.scene.add(this.nobitaHouse.group);
    this.colliders.push(...this.nobitaHouse.colliders);
    this.floorZones.push(...this.nobitaHouse.floorZones);
    this.stairZones.push(...this.nobitaHouse.stairZones);
    this.interactives.push(...this.nobitaHouse.interactives);

    // Build Open-World Doraemon Neighborhood
    this.neighborhood = buildNeighborhood(this.textures, this.isSoftwareGl);
    this.scene.add(this.neighborhood.group);
    this.colliders.push(...this.neighborhood.colliders);

    // Build GTA-Style Glowing 3D Waypoint Pillar
    this.waypointMesh = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 42, 16, 1, true), beamMat);
    beam.position.y = 21;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    this.waypointMesh.add(beam, ring);
    this.waypointMesh.visible = false;
    this.scene.add(this.waypointMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind desktop keyboard events
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    // Start animation loop
    this.clock.start();
    this.emitHudSnapshot();
    this.tick();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onWebglLost?.();
  };

  private handleContextRestored = () => {
    this.clock.start();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    this.keys[e.code] = true;
    if (!this.started || this.paused) return;
    if (e.code === 'Space') {
      this.jump();
    } else if (e.code === 'KeyE') {
      this.triggerInteract();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  // =========================================================================
  // PUBLIC CONTROLS API (Called by React Joystick / HUD / World Map)
  // =========================================================================

  public startGame() {
    gameAudio.unlock();
    this.started = true;
    this.paused = false;
    this.playerX = PLAYER_SPAWN.x;
    this.playerY = PLAYER_SPAWN.y;
    this.playerZ = PLAYER_SPAWN.z;
    this.yaw = PLAYER_SPAWN.yaw;
    this.pitch = -0.05;
    this.targetYaw = PLAYER_SPAWN.yaw;
    this.targetPitch = -0.05;
    this.velocityY = 0;
    this.grounded = true;
    this.emitHudSnapshot();
  }

  public setPaused(p: boolean) {
    this.paused = p;
    if (p) {
      this.joyX = 0;
      this.joyY = 0;
      this.sprinting = false;
    }
  }

  public setJoystick(x: number, y: number) {
    this.joyX = THREE.MathUtils.clamp(x, -1, 1);
    this.joyY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public setSprinting(s: boolean) {
    this.sprinting = s;
  }

  public addLookDelta(deltaX: number, deltaY: number) {
    if (!this.started || this.paused) return;
    const sensX = 0.0056;
    const sensY = 0.0046;
    this.targetYaw -= deltaX * sensX;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - deltaY * sensY, -1.32, 1.32);
  }

  public jump() {
    if (!this.started || this.paused || !this.grounded) return;
    this.velocityY = JUMP_SPEED;
    this.grounded = false;
    this.fallPeakY = this.playerY;
    gameAudio.playJump();
  }

  public setWaypoint(landmarkId: string | null) {
    if (!landmarkId) {
      this.activeWaypoint = null;
      this.waypointMesh.visible = false;
      this.emitHudSnapshot();
      return;
    }
    const lm = WORLD_LANDMARKS.find((l) => l.id === landmarkId);
    if (!lm) return;
    this.activeWaypoint = { id: lm.id, name: lm.name, x: lm.spawnX, z: lm.spawnZ };
    this.waypointMesh.position.set(lm.spawnX, 0, lm.spawnZ);
    this.waypointMesh.visible = true;
    this.callbacks.onToast(`Waypoint set: ${lm.name}`, 'info');
    this.emitHudSnapshot();
  }

  public fastTravelTo(landmarkId: string) {
    const lm = WORLD_LANDMARKS.find((l) => l.id === landmarkId);
    if (!lm) return;
    this.playerX = lm.spawnX;
    this.playerY = 0.1;
    this.playerZ = lm.spawnZ;
    this.yaw = lm.spawnYaw;
    this.pitch = -0.05;
    this.targetYaw = lm.spawnYaw;
    this.targetPitch = -0.05;
    this.velocityY = 0;
    this.grounded = true;
    gameAudio.playGadgetShimmer();
    this.callbacks.onToast(`Fast traveled to ${lm.name}`, 'gadget');
    this.emitHudSnapshot();
  }

  public teleportInsideNobitaRoom() {
    this.playerX = NOBITA_HOUSE_ORIGIN.x - 1.6;
    this.playerY = 3.78;
    this.playerZ = NOBITA_HOUSE_ORIGIN.z + 1.8;
    this.yaw = 0.45;
    this.pitch = -0.05;
    this.targetYaw = 0.45;
    this.targetPitch = -0.05;
    this.velocityY = 0;
    this.grounded = true;
    gameAudio.playGadgetShimmer();
    this.callbacks.onToast("Entered Nobita's Bedroom (2F)!", 'gadget');
    this.emitHudSnapshot();
  }

  public triggerInteract() {
    if (!this.started || this.paused || !this.nearestInteractive) return;
    const item = this.nearestInteractive;

    if (item.type === 'door') {
      const door = this.nobitaHouse.doors.find((d) => d.id === item.id);
      if (door) {
        door.isOpen = !door.isOpen;
        gameAudio.playDoorSlide();
        this.callbacks.onToast(
          door.isOpen ? `Opened ${item.label}` : `Closed ${item.label}`,
          'info',
        );
      }
    } else if (item.type === 'drawer') {
      const opened = this.nobitaHouse.toggleDrawer();
      gameAudio.playGadgetShimmer();
      this.callbacks.onToast(
        opened
          ? 'Time Machine portal activated inside Nobita’s desk drawer!'
          : 'Closed Nobita’s desk drawer.',
        'gadget',
      );
    } else if (item.type === 'dorayaki' && !item.consumed) {
      item.consumed = true;
      const mesh = this.nobitaHouse.dorayakiMeshes.get(item.id);
      if (mesh) mesh.visible = false;
      this.health = Math.min(this.maxHealth, this.health + 35);
      this.stamina = this.maxStamina;
      this.dorayakiCount += 1;
      gameAudio.playHeal();
      this.callbacks.onToast(`Ate ${item.label}! Health restored (+35 HP)`, 'heal');
    } else if (item.type === 'doraemon') {
      const line = this.doraemonLines[this.doraemonLineIdx % this.doraemonLines.length];
      this.doraemonLineIdx += 1;
      // Doraemon also heals you gently if hurt!
      if (this.health < this.maxHealth) {
        this.health = Math.min(this.maxHealth, this.health + 20);
        gameAudio.playHeal();
        this.callbacks.onToast(`${line} (+20 HP)`, 'heal');
      } else {
        gameAudio.playGadgetShimmer();
        this.callbacks.onToast(line, 'gadget');
      }
    } else if (item.type === 'anywhereDoor') {
      // Teleport cleanly to the Baseball Field (Vacant Lot) & 3 Concrete Pipes!
      this.fastTravelTo('baseball-field');
      this.callbacks.onToast('Anywhere Door → Teleported to the Vacant Lot (Baseball Field)!', 'gadget');
    }

    this.emitHudSnapshot();
  }

  public resize(width: number, height: number) {
    if (this.disposed) return;
    const safeW = Math.max(width, 200);
    const safeH = Math.max(height, 200);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeW, safeH, false);
  }

  // =========================================================================
  // PHYSICS, COLLISION & FLOOR ELEVATION
  // =========================================================================

  private getGroundHeight(x: number, z: number, currentY: number): {
    y: number;
    surface: FloorZone['surface'];
  } {
    // 1. Check Walkable Staircase first!
    for (const st of this.stairZones) {
      if (x >= st.minX && x <= st.maxX && z >= st.minZ && z <= st.maxZ) {
        const t = THREE.MathUtils.clamp((z - st.startZ) / (st.endZ - st.startZ), 0, 1);
        const stairY = THREE.MathUtils.lerp(st.startY, st.endY, t);
        if (currentY >= stairY - 1.1 && currentY <= stairY + 1.4) {
          return { y: stairY, surface: 'wood' };
        }
      }
    }

    // 2. Check Floor Zones (pick highest valid surface below player's knee height)
    let bestY = 0;
    let bestSurface: FloorZone['surface'] = 'grass';
    for (const fz of this.floorZones) {
      if (x >= fz.minX && x <= fz.maxX && z >= fz.minZ && z <= fz.maxZ) {
        if (fz.minPlayerY !== undefined && currentY < fz.minPlayerY) continue;
        if (fz.maxPlayerY !== undefined && currentY > fz.maxPlayerY) continue;
        if (fz.y <= currentY + 0.65 && fz.y >= bestY) {
          bestY = fz.y;
          bestSurface = fz.surface;
        }
      }
    }

    // Check if on an outdoor street road
    if (bestY === 0) {
      if (
        Math.abs(z - 16) < 5.6 ||
        Math.abs(z + 40) < 5.6 ||
        Math.abs(z - 58) < 5.6 ||
        Math.abs(x + 30) < 5.6 ||
        Math.abs(x - 26) < 5.6
      ) {
        bestSurface = 'road';
      }
    }
    return { y: bestY, surface: bestSurface };
  }

  private collidesAt(nx: number, footY: number, nz: number): boolean {
    if (Math.abs(nx) > WORLD_HALF_SIZE || Math.abs(nz) > WORLD_HALF_SIZE) {
      return true;
    }
    const pMinY = footY + 0.35;
    const pMaxY = footY + 1.55;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.active === false) continue;
      if (pMaxY <= c.minY || pMinY >= c.maxY) continue;
      if (
        nx + PLAYER_RADIUS > c.minX &&
        nx - PLAYER_RADIUS < c.maxX &&
        nz + PLAYER_RADIUS > c.minZ &&
        nz - PLAYER_RADIUS < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private updatePlayer(delta: number) {
    // Combine Virtual Joystick + Keyboard inputs
    let inputRight = this.joyX;
    let inputForward = this.joyY;

    if (this.keys['KeyW'] || this.keys['ArrowUp']) inputForward += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) inputForward -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) inputRight += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) inputRight -= 1;

    // Keyboard camera turn fallback (Q / arrow assist)
    if (this.keys['KeyQ']) this.targetYaw += delta * 2.1;

    // Silky PUBG-style damped camera look interpolation
    this.yaw = THREE.MathUtils.damp(this.yaw, this.targetYaw, 28, delta);
    this.pitch = THREE.MathUtils.damp(this.pitch, this.targetPitch, 28, delta);

    const len = Math.hypot(inputRight, inputForward);
    if (len > 1) {
      inputRight /= len;
      inputForward /= len;
    }

    const wantsSprint = (this.sprinting || this.keys['ShiftLeft'] || this.keys['ShiftRight']) && len > 0.15;
    const isSprintingNow = wantsSprint && this.stamina > 2;

    if (isSprintingNow) {
      this.stamina = Math.max(0, this.stamina - delta * 20);
    } else {
      this.stamina = Math.min(this.maxStamina, this.stamina + delta * 15);
    }

    const speed = isSprintingNow ? SPRINT_SPEED : WALK_SPEED;

    // Forward & Right vectors in XZ plane from player yaw
    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _moveDir
      .set(0, 0, 0)
      .addScaledVector(_forward, inputForward)
      .addScaledVector(_right, inputRight);

    const stepX = _moveDir.x * speed * delta;
    const stepZ = _moveDir.z * speed * delta;

    // Wall-sliding AABB resolution (X and Z independently)
    if (stepX !== 0 && !this.collidesAt(this.playerX + stepX, this.playerY, this.playerZ)) {
      this.playerX += stepX;
    }
    if (stepZ !== 0 && !this.collidesAt(this.playerX, this.playerY, this.playerZ + stepZ)) {
      this.playerZ += stepZ;
    }

    // Vertical floor elevation & gravity
    const ground = this.getGroundHeight(this.playerX, this.playerZ, this.playerY);
    this.currentSurface = ground.surface;

    if (this.grounded) {
      // Smoothly follow ramps/stairs or drop off ledges
      if (this.playerY - ground.y > 0.55) {
        this.grounded = false;
        this.fallPeakY = this.playerY;
      } else {
        this.playerY = THREE.MathUtils.damp(this.playerY, ground.y, 18, delta);
        this.velocityY = 0;
      }
    } else {
      this.velocityY += GRAVITY * delta;
      this.playerY += this.velocityY * delta;
      if (this.playerY > this.fallPeakY) {
        this.fallPeakY = this.playerY;
      }
      if (this.playerY <= ground.y) {
        const fallDistance = this.fallPeakY - ground.y;
        this.playerY = ground.y;
        this.velocityY = 0;
        this.grounded = true;
        if (fallDistance > 2.8) {
          const dmg = Math.min(40, Math.round((fallDistance - 2.4) * 11));
          this.health = Math.max(10, this.health - dmg);
          gameAudio.playLand(true);
          this.callbacks.onToast(`Ouch! Fell from height (-${dmg} HP). Eat Dorayaki to heal!`, 'warn');
        } else {
          gameAudio.playLand(false);
        }
      }
    }

    // Smooth walking head-bob & footsteps
    const moveMag = Math.min(len, 1);
    if (moveMag > 0.12 && this.grounded) {
      const bobFreq = isSprintingNow ? 13.5 : 9.2;
      this.walkBobPhase += delta * bobFreq;
      this.stepTimer -= delta * (isSprintingNow ? 1.55 : 1.0);
      if (this.stepTimer <= 0) {
        gameAudio.playFootstep(this.currentSurface);
        this.stepTimer = 0.44;
      }
    } else {
      this.walkBobPhase = 0;
      this.stepTimer = 0.12;
    }

    const bobOffset = moveMag > 0.12 && this.grounded ? Math.sin(this.walkBobPhase) * 0.048 : 0;

    // Update First-Person Camera
    this.camera.position.set(this.playerX, this.playerY + EYE_HEIGHT + bobOffset, this.playerZ);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // Subtle GTA sprint FOV widening
    const targetFov = isSprintingNow ? 75 : 68;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, delta);
      this.camera.updateProjectionMatrix();
    }

    // Check Waypoint arrival
    if (this.activeWaypoint) {
      const dist = Math.hypot(this.playerX - this.activeWaypoint.x, this.playerZ - this.activeWaypoint.z);
      if (dist < 6.0) {
        this.callbacks.onToast(`Arrived at ${this.activeWaypoint.name}!`, 'info');
        this.activeWaypoint = null;
        this.waypointMesh.visible = false;
      }
    }

    // Detect closest Interactive object
    let bestItem: InteractiveItem | null = null;
    let bestDist = Infinity;
    for (const item of this.interactives) {
      if (item.consumed) continue;
      const dy = Math.abs(this.playerY + 1.0 - item.y);
      if (dy > 2.2) continue;
      const d = Math.hypot(this.playerX - item.x, this.playerZ - item.z);
      if (d <= item.radius && d < bestDist) {
        bestDist = d;
        bestItem = item;
      }
    }
    this.nearestInteractive = bestItem;
  }

  private emitHudSnapshot() {
    const zone = getZoneName(this.playerX, this.playerY, this.playerZ);
    this.callbacks.onHudUpdate({
      x: this.playerX,
      y: this.playerY,
      z: this.playerZ,
      yaw: this.yaw,
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      insideHouse: zone.insideHouse,
      floor: zone.floor,
      zoneName: zone.zoneName,
      nearbyPrompt: this.nearestInteractive
        ? {
            id: this.nearestInteractive.id,
            label: this.nearestInteractive.label,
            actionText: this.nearestInteractive.actionText,
          }
        : null,
      waypoint: this.activeWaypoint,
      dorayakiCount: this.dorayakiCount,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const delta = Math.min(this.clock.getDelta(), 0.08);
    const elapsed = this.clock.getElapsedTime();

    if (!this.started) {
      // Scenic cinematic orbit over Nobita's House on Start Screen
      const angle = elapsed * 0.22 + 2.4;
      const radius = 21.5;
      const camX = NOBITA_HOUSE_ORIGIN.x + Math.cos(angle) * radius;
      const camZ = NOBITA_HOUSE_ORIGIN.z + Math.sin(angle) * radius;
      this.camera.position.set(camX, 10.5, camZ);
      this.camera.lookAt(NOBITA_HOUSE_ORIGIN.x, 3.6, NOBITA_HOUSE_ORIGIN.z);
    } else if (!this.paused) {
      this.updatePlayer(delta);
    }

    _playerFeet.set(this.playerX, this.playerY, this.playerZ);
    this.nobitaHouse.update(delta, elapsed, _playerFeet);
    this.neighborhood.update(delta, elapsed);

    if (this.waypointMesh.visible) {
      this.waypointMesh.rotation.y += delta * 1.4;
    }

    this.renderer.render(this.scene, this.camera);

    // Emit HUD state at ~15 Hz so Minimap & Health bar stay buttery smooth without React overhead
    this.hudEmitAccum += delta;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.textures.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
