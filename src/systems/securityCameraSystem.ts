import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { ColliderBox } from '../tsukimidai/config';
import { audioEngine } from './audioEngine';
import { Vec3Like } from './eventBus';

export interface SecurityCameraDef {
  id: string;
  label?: string;
  position: Vec3Like;
  baseYaw: number;
  sweepHalfRad?: number;
  sweepSpeed?: number;
  panPeriodSec?: number;
  fovDeg?: number;
  rangeM?: number;
  pitchDownRad?: number;
}

export type LaserBeamMode = 'crouch_under' | 'jump_over' | 'timed';

export interface LaserBeamDef {
  id: string;
  start: Vec3Like;
  end: Vec3Like;
  mode?: LaserBeamMode;
  periodSec?: number;
  phaseOffsetSec?: number;
}

export interface SecurityUpdateOptions {
  playerTorchOn?: boolean;
  playerCrouching?: boolean;
}

export interface SecurityCameraStateInfo {
  id: string;
  label: string;
  enabled: boolean;
  disabledRemainingSec: number;
  seeingPlayer: boolean;
  currentYaw: number;
  position: Vec3Like;
}

export interface SecurityAlertSnapshot {
  alertActive: boolean;
  alert01: number;
  detection01: number;
  detectingCameraId: string | null;
  triggeredCameraId: string | null;
  triggeredCameraPos: Vec3Like | null;
  alertTimerRemaining: number;
  galleryLockRemaining: number;
  camerasDisabledRemaining: number;
  lasersDisabledRemaining: number;
  camerasCount: number;
  activeCamerasCount: number;
  lasersCount: number;
  activeLasersCount: number;
  alarmTriggeredThisFrame: boolean;
  alarmSourceKind: 'camera' | 'laser' | 'manual' | null;
}

interface ActiveCamera {
  def: Required<SecurityCameraDef>;
  phase: number;
  currentYaw: number;
  disabledTimer: number;
  seeingPlayer: boolean;
  group: THREE.Group;
  headPivot: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
  coneMat: THREE.MeshBasicMaterial;
  coneMesh: THREE.Mesh;
}

interface ActiveLaser {
  def: LaserBeamDef;
  currentlyOn: boolean;
  group: THREE.Group;
  beamMesh: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
}

function segmentIntersectsBox(
  p0x: number,
  p0y: number,
  p0z: number,
  p1x: number,
  p1y: number,
  p1z: number,
  b: ColliderBox
): boolean {
  const dx = p1x - p0x;
  const dy = p1y - p0y;
  const dz = p1z - p0z;
  let tmin = 0.02;
  let tmax = 0.98;

  const slabs: Array<[number, number, number, number]> = [
    [p0x, dx, b.minX, b.maxX],
    [p0y, dy, b.minY, b.maxY],
    [p0z, dz, b.minZ, b.maxZ],
  ];
  for (let i = 0; i < 3; i++) {
    const [p0, d, minV, maxV] = slabs[i];
    if (Math.abs(d) < 1e-6) {
      if (p0 < minV || p0 > maxV) return false;
    } else {
      const inv = 1 / d;
      let t1 = (minV - p0) * inv;
      let t2 = (maxV - p0) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }
  }
  return tmax >= tmin;
}

/**
 * Security cameras & laser beams used by House 4 (The Hilltop Mansion) and Collector Dev rigs.
 * - Up to 8 panning CCTV cameras with 1.2 s detection buildup (2x faster if torch ON, 0.7x if crouching).
 * - Laser grids supporting crouch-under, jump-over, and timed ON/OFF modes.
 * - Cones are hidden in-game by default and toggleable via setConesVisible(true) in Dev tools.
 * - Alarm triggers a 20 s pulsing Red Alert + siren + Gallery lock and summons The Collector.
 */
export class SecurityCameraSystem {
  public readonly root = new THREE.Group();
  private readonly cameras: ActiveCamera[] = [];
  private readonly lasers: ActiveLaser[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly alertLight: THREE.PointLight;
  private alertTimer = 0;
  private galleryLockTimer = 0;
  private alertPulsePhase = 0;
  private detection01 = 0;
  private detectingCameraId: string | null = null;
  private triggeredCameraId: string | null = null;
  private triggeredCameraPos: Vec3Like | null = null;
  private alarmSourceKind: 'camera' | 'laser' | 'manual' | null = null;
  private lastAlertActive = false;

  private conesVisible = false;
  private devCamerasDisabled = false;
  private devLasersDisabled = false;
  private camerasDisableTimer = 0;
  private lasersDisableTimer = 0;
  private alarmCooldownTimer = 0;
  private elapsed = 0;
  private humTimer = 1.6;
  private chirpCooldown = 0;

  public onAlarmTriggered?: (info: {
    sourceId: string;
    sourceKind: 'camera' | 'laser' | 'manual';
    position: Vec3Like;
  }) => void;

  constructor(opts?: { conesVisible?: boolean }) {
    this.root.name = 'collector_security_system';
    this.conesVisible = opts?.conesVisible ?? false;
    this.alertLight = new THREE.PointLight('#ff2233', 0, 22, 1.4);
    this.alertLight.position.set(0, 2.3, 0);
    this.root.add(this.alertLight);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  public setConesVisible(visible: boolean): void {
    this.conesVisible = visible;
    for (let i = 0; i < this.cameras.length; i++) {
      this.cameras[i].coneMesh.visible = visible && this.isCameraActive(this.cameras[i]);
    }
  }

  public areConesVisible(): boolean {
    return this.conesVisible;
  }

  public setDevCamerasDisabled(disabled: boolean): void {
    this.devCamerasDisabled = disabled;
    if (disabled) this.detection01 = 0;
  }

  public setDevLasersDisabled(disabled: boolean): void {
    this.devLasersDisabled = disabled;
  }

  public isDevCamerasDisabled(): boolean {
    return this.devCamerasDisabled;
  }

  public isDevLasersDisabled(): boolean {
    return this.devLasersDisabled;
  }

  public disableAllCameras(durationSec: number): void {
    this.camerasDisableTimer = Math.max(this.camerasDisableTimer, durationSec);
    this.detection01 = 0;
    this.detectingCameraId = null;
  }

  public disableAllLasers(durationSec: number): void {
    this.lasersDisableTimer = Math.max(this.lasersDisableTimer, durationSec);
  }

  public disableCamera(cameraId: string, durationSec: number): boolean {
    const cam = this.cameras.find((c) => c.def.id === cameraId);
    if (!cam) return false;
    cam.disabledTimer = Math.max(cam.disabledTimer, durationSec);
    if (this.detectingCameraId === cameraId) {
      this.detection01 = 0;
      this.detectingCameraId = null;
    }
    return true;
  }

  public disableNearestCamera(pos: Vec3Like, durationSec: number, maxRange = 18): string | null {
    let best: ActiveCamera | null = null;
    let bestDist = maxRange;
    for (let i = 0; i < this.cameras.length; i++) {
      const c = this.cameras[i];
      const d = Math.hypot(
        c.def.position.x - pos.x,
        c.def.position.y - pos.y,
        c.def.position.z - pos.z
      );
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (!best) return null;
    best.disabledTimer = Math.max(best.disabledTimer, durationSec);
    return best.def.id;
  }

  public unlockGalleryLockdown(): void {
    this.galleryLockTimer = 0;
  }

  public addCamera(cfg: SecurityCameraDef): void {
    const period = cfg.panPeriodSec ?? GAME_CONFIG.security.cameraPanPeriodSec;
    const sweepSpeed = cfg.sweepSpeed ?? (Math.PI * 2) / Math.max(1.0, period);
    const full: Required<SecurityCameraDef> = {
      id: cfg.id,
      label: cfg.label ?? cfg.id,
      position: { ...cfg.position },
      baseYaw: cfg.baseYaw,
      sweepHalfRad: cfg.sweepHalfRad ?? 0.65,
      sweepSpeed,
      panPeriodSec: period,
      fovDeg: cfg.fovDeg ?? 62,
      rangeM: cfg.rangeM ?? 8.5,
      pitchDownRad: cfg.pitchDownRad ?? 0.36,
    };

    const group = new THREE.Group();
    group.name = `sec_cam_${full.id}`;
    group.position.set(full.position.x, full.position.y, full.position.z);

    const mountMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#2b2d38', roughness: 0.42, metalness: 0.55 })
    );
    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#e6e1d4', roughness: 0.38, metalness: 0.2 })
    );
    const lensMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#141720', roughness: 0.12, metalness: 0.85 })
    );
    const ledMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#38e878' }));
    const coneMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#2de686',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );

    const mountGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.068, 0.16, 10));
    const mountMesh = new THREE.Mesh(mountGeo, mountMat);
    mountMesh.position.y = 0.08;
    group.add(mountMesh);

    const headPivot = new THREE.Group();
    headPivot.rotation.y = full.baseYaw;
    group.add(headPivot);

    const housingGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.12, 0.28));
    const housing = new THREE.Mesh(housingGeo, bodyMat);
    housing.rotation.x = full.pitchDownRad;
    headPivot.add(housing);

    const lensGeo = this.trackGeo(new THREE.CylinderGeometry(0.045, 0.052, 0.08, 12));
    lensGeo.rotateX(Math.PI / 2);
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(0, 0, 0.16);
    housing.add(lens);

    const ledGeo = this.trackGeo(new THREE.SphereGeometry(0.022, 8, 6));
    const led = new THREE.Mesh(ledGeo, ledMat);
    led.position.set(0.055, 0.035, 0.145);
    housing.add(led);

    const halfFov = THREE.MathUtils.degToRad(full.fovDeg * 0.5);
    const coneRadius = Math.tan(halfFov) * full.rangeM;
    const coneGeo = this.trackGeo(new THREE.ConeGeometry(coneRadius, full.rangeM, 14, 1, true));
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, full.rangeM * 0.5);
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.position.set(0, 0, 0.18);
    coneMesh.visible = this.conesVisible;
    housing.add(coneMesh);

    this.root.add(group);
    this.cameras.push({
      def: full,
      phase: this.cameras.length * 1.15,
      currentYaw: full.baseYaw,
      disabledTimer: 0,
      seeingPlayer: false,
      group,
      headPivot,
      ledMat,
      coneMat,
      coneMesh,
    });
  }

  public addLaserBeam(cfg: LaserBeamDef): void {
    const group = new THREE.Group();
    group.name = `sec_laser_${cfg.id}`;

    const p0 = new THREE.Vector3(cfg.start.x, cfg.start.y, cfg.start.z);
    const p1 = new THREE.Vector3(cfg.end.x, cfg.end.y, cfg.end.z);
    const length = Math.max(0.2, p0.distanceTo(p1));
    const mid = p0.clone().add(p1).multiplyScalar(0.5);

    const emitterMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#242731', roughness: 0.35, metalness: 0.65 })
    );
    const beamColor =
      cfg.mode === 'timed' ? '#ff6b2b' : cfg.mode === 'jump_over' ? '#ff2855' : '#ff2838';
    const beamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: beamColor,
        transparent: true,
        opacity: 0.72,
      })
    );

    const nodeGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.08, 0.08));
    const n0 = new THREE.Mesh(nodeGeo, emitterMat);
    n0.position.copy(p0);
    const n1 = new THREE.Mesh(nodeGeo, emitterMat);
    n1.position.copy(p1);
    group.add(n0, n1);

    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(0.011, 0.011, length, 8));
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.copy(mid);
    const dir = p1.clone().sub(p0).normalize();
    beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    group.add(beamMesh);

    this.root.add(group);
    this.lasers.push({ def: cfg, currentlyOn: true, group, beamMesh, beamMat });
  }

  /**
   * Spawns a ready-to-test 2-camera + 1-laser security rig around an anchor room/spot
   * (used automatically when spawning The Collector via Dev Menu).
   */
  public populateTestRig(anchor: Vec3Like, indoor: boolean): void {
    this.clear();
    this.setConesVisible(true);
    const mountY = anchor.y + (indoor ? 2.25 : 2.8);
    const span = indoor ? 1.85 : 3.4;

    this.addCamera({
      id: 'cam_north',
      label: 'Test Cam N',
      position: { x: anchor.x - span * 0.7, y: mountY, z: anchor.z - span * 0.7 },
      baseYaw: Math.PI * 0.25,
      sweepHalfRad: 0.68,
      fovDeg: 58,
      rangeM: indoor ? 7.5 : 11.0,
      pitchDownRad: 0.34,
    });

    this.addCamera({
      id: 'cam_south',
      label: 'Test Cam S',
      position: { x: anchor.x + span * 0.7, y: mountY, z: anchor.z + span * 0.7 },
      baseYaw: -Math.PI * 0.75,
      sweepHalfRad: 0.68,
      fovDeg: 58,
      rangeM: indoor ? 7.5 : 11.0,
      pitchDownRad: 0.34,
    });

    const laserY = anchor.y + 1.08;
    this.addLaserBeam({
      id: 'laser_trip_1',
      start: { x: anchor.x - span * 0.85, y: laserY, z: anchor.z + 0.15 },
      end: { x: anchor.x + span * 0.85, y: laserY, z: anchor.z + 0.15 },
      mode: 'crouch_under',
    });

    this.alertLight.position.set(anchor.x, anchor.y + 2.1, anchor.z);
  }

  public clear(): void {
    for (const c of this.cameras) this.root.remove(c.group);
    for (const l of this.lasers) this.root.remove(l.group);
    this.cameras.length = 0;
    this.lasers.length = 0;
    this.alertTimer = 0;
    this.galleryLockTimer = 0;
    this.detection01 = 0;
    this.detectingCameraId = null;
    this.triggeredCameraId = null;
    this.triggeredCameraPos = null;
    this.alarmSourceKind = null;
    this.lastAlertActive = false;
    this.camerasDisableTimer = 0;
    this.lasersDisableTimer = 0;
    this.alarmCooldownTimer = 0;
    this.alertLight.intensity = 0;
  }

  private isCameraActive(cam: ActiveCamera): boolean {
    return !this.devCamerasDisabled && this.camerasDisableTimer <= 0 && cam.disabledTimer <= 0;
  }

  private areLasersActiveGlobal(): boolean {
    return !this.devLasersDisabled && this.lasersDisableTimer <= 0;
  }

  public triggerManualAlert(pos: Vec3Like, camId = 'manual_alert', playAudio = true): void {
    this.alertTimer = GAME_CONFIG.security.alarmDurationSec;
    this.galleryLockTimer = GAME_CONFIG.security.galleryLockSec;
    this.triggeredCameraId = camId;
    this.triggeredCameraPos = { x: pos.x, y: pos.y, z: pos.z };
    this.alarmSourceKind = 'manual';
    this.alertLight.position.set(pos.x, pos.y + 2.0, pos.z);
    if (playAudio) {
      audioEngine.playSfx('alarm_siren', pos, 0.95, 0);
    }
    this.onAlarmTriggered?.({
      sourceId: camId,
      sourceKind: 'manual',
      position: this.triggeredCameraPos,
    });
  }

  private fireAlarm(
    sourceId: string,
    pos: Vec3Like,
    kind: 'camera' | 'laser'
  ): void {
    this.alertTimer = GAME_CONFIG.security.alarmDurationSec;
    this.galleryLockTimer = GAME_CONFIG.security.galleryLockSec;
    this.triggeredCameraId = sourceId;
    this.triggeredCameraPos = { x: pos.x, y: pos.y, z: pos.z };
    this.alarmSourceKind = kind;
    this.alarmCooldownTimer = 1.8;
    this.alertLight.position.set(pos.x, pos.y + 2.0, pos.z);

    if (kind === 'camera') {
      audioEngine.playSfx('camera_chirp', pos, 0.95, 0);
    }
    audioEngine.playSfx('alarm_siren', pos, 0.95, 0);
    this.onAlarmTriggered?.({
      sourceId,
      sourceKind: kind,
      position: this.triggeredCameraPos,
    });
  }

  public update(
    playerPos: THREE.Vector3,
    playerEyePos: THREE.Vector3,
    playerHidden: boolean,
    sightBlockers: ColliderBox[],
    dt: number,
    opts?: SecurityUpdateOptions
  ): SecurityAlertSnapshot {
    this.elapsed += dt;
    if (this.camerasDisableTimer > 0) {
      this.camerasDisableTimer = Math.max(0, this.camerasDisableTimer - dt);
    }
    if (this.lasersDisableTimer > 0) {
      this.lasersDisableTimer = Math.max(0, this.lasersDisableTimer - dt);
    }
    if (this.galleryLockTimer > 0) {
      this.galleryLockTimer = Math.max(0, this.galleryLockTimer - dt);
    }
    if (this.alarmCooldownTimer > 0) {
      this.alarmCooldownTimer = Math.max(0, this.alarmCooldownTimer - dt);
    }
    if (this.chirpCooldown > 0) {
      this.chirpCooldown = Math.max(0, this.chirpCooldown - dt);
    }

    const torchMult = opts?.playerTorchOn ? GAME_CONFIG.security.cameraTorchMult : 1.0;
    const crouchMult = opts?.playerCrouching ? GAME_CONFIG.security.cameraCrouchMult : 1.0;

    let seeingCam: ActiveCamera | null = null;
    let alarmTriggeredThisFrame = false;
    let alarmKindThisFrame: 'camera' | 'laser' | 'manual' | null = null;

    // 1. Update panning CCTV cameras & sight cone detection
    for (let i = 0; i < this.cameras.length; i++) {
      const cam = this.cameras[i];
      if (cam.disabledTimer > 0) {
        cam.disabledTimer = Math.max(0, cam.disabledTimer - dt);
      }

      const active = this.isCameraActive(cam);
      cam.seeingPlayer = false;

      if (active) {
        cam.phase += dt * cam.def.sweepSpeed;
        cam.currentYaw = cam.def.baseYaw + Math.sin(cam.phase) * cam.def.sweepHalfRad;
        cam.headPivot.rotation.y = cam.currentYaw;

        if (!playerHidden && Math.abs(playerPos.y - (cam.def.position.y - 2.35)) < 2.4) {
          const dx = playerEyePos.x - cam.def.position.x;
          const dy = playerEyePos.y - cam.def.position.y;
          const dz = playerEyePos.z - cam.def.position.z;
          const dist = Math.hypot(dx, dy, dz);
          const effRange = cam.def.rangeM * (opts?.playerTorchOn ? 1.45 : 1.0);
          if (dist <= effRange) {
            const horizDist = Math.hypot(dx, dz);
            const fwdX = Math.sin(cam.currentYaw);
            const fwdZ = Math.cos(cam.currentYaw);
            const cosAng = horizDist > 0.15 ? (dx * fwdX + dz * fwdZ) / horizDist : 1;
            const minCos = Math.cos(THREE.MathUtils.degToRad(cam.def.fovDeg * 0.5));
            if (cosAng >= minCos) {
              let blocked = false;
              for (let b = 0; b < sightBlockers.length; b++) {
                if (
                  segmentIntersectsBox(
                    cam.def.position.x,
                    cam.def.position.y,
                    cam.def.position.z,
                    playerEyePos.x,
                    playerEyePos.y,
                    playerEyePos.z,
                    sightBlockers[b]
                  )
                ) {
                  blocked = true;
                  break;
                }
              }
              if (!blocked) {
                cam.seeingPlayer = true;
                seeingCam = cam;
              }
            }
          }
        }
      }
      cam.coneMesh.visible = this.conesVisible && active;
    }

    if (seeingCam) {
      this.detectingCameraId = seeingCam.def.id;
      const prevDetect = this.detection01;
      const fillRate = (1.0 / GAME_CONFIG.security.cameraDetectionSec) * torchMult * crouchMult;
      this.detection01 = Math.min(1.0, this.detection01 + dt * fillRate);
      if (prevDetect < 0.25 && this.detection01 >= 0.25 && this.chirpCooldown <= 0) {
        this.chirpCooldown = 1.4;
        audioEngine.playSfx('camera_chirp', seeingCam.def.position, 0.55, 0);
      }
      if (this.detection01 >= 1.0 && this.alarmCooldownTimer <= 0) {
        const camSpotPos: Vec3Like = {
          x: seeingCam.def.position.x,
          y: playerPos.y,
          z: seeingCam.def.position.z,
        };
        this.fireAlarm(seeingCam.def.id, camSpotPos, 'camera');
        alarmTriggeredThisFrame = true;
        alarmKindThisFrame = 'camera';
      }
    } else {
      this.detection01 = Math.max(0, this.detection01 - dt * 0.85);
      if (this.detection01 <= 0.01) {
        this.detectingCameraId = null;
      }
    }

    // 2. Update & check laser grids (crouch-under, jump-over, timed)
    const lasersActiveGlobal = this.areLasersActiveGlobal();
    for (let i = 0; i < this.lasers.length; i++) {
      const laser = this.lasers[i];
      let onNow = lasersActiveGlobal;
      let warningFlicker = false;

      if (onNow && laser.def.mode === 'timed') {
        const period = laser.def.periodSec ?? 4.2;
        const phase = ((this.elapsed + (laser.def.phaseOffsetSec ?? 0)) % period + period) % period;
        const onWindow = period * 0.56;
        onNow = phase < onWindow;
        warningFlicker = !onNow && phase > period - 0.45;
      }

      laser.currentlyOn = onNow;
      laser.beamMesh.visible = lasersActiveGlobal;
      if (lasersActiveGlobal) {
        if (onNow) {
          laser.beamMat.opacity = this.alertTimer > 0 ? 0.95 : 0.72;
        } else {
          laser.beamMat.opacity = warningFlicker && Math.sin(this.elapsed * 28) > 0 ? 0.34 : 0.08;
        }
      }

      if (onNow && !playerHidden && this.alarmCooldownTimer <= 0) {
        const a = laser.def.start;
        const b = laser.def.end;
        // Player vertical body span: feet + 0.08 m up to head top (~eye + 0.08 m)
        const playerMinY = playerPos.y + 0.08;
        const playerMaxY = playerEyePos.y + 0.08;
        if (a.y < playerMinY || a.y > playerMaxY) continue;

        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const abLen2 = abx * abx + abz * abz;
        if (abLen2 < 1e-5) continue;
        const t = THREE.MathUtils.clamp(
          ((playerPos.x - a.x) * abx + (playerPos.z - a.z) * abz) / abLen2,
          0,
          1
        );
        const cx = a.x + abx * t;
        const cz = a.z + abz * t;
        const distXZ = Math.hypot(playerPos.x - cx, playerPos.z - cz);
        if (distXZ <= 0.3) {
          this.fireAlarm(laser.def.id, { x: cx, y: playerPos.y, z: cz }, 'laser');
          alarmTriggeredThisFrame = true;
          alarmKindThisFrame = 'laser';
        }
      }
    }

    if (this.alertTimer > 0 && !alarmTriggeredThisFrame) {
      this.alertTimer = Math.max(0, this.alertTimer - dt);
      if (this.alertTimer <= 0) {
        this.triggeredCameraId = null;
        this.triggeredCameraPos = null;
        this.alarmSourceKind = null;
      }
    }

    // Subtle periodic electrical hum near active cameras
    this.humTimer -= dt;
    if (this.humTimer <= 0 && this.cameras.length > 0 && this.camerasDisableTimer <= 0) {
      this.humTimer = 3.2;
      for (let i = 0; i < this.cameras.length; i++) {
        const c = this.cameras[i];
        if (!this.isCameraActive(c)) continue;
        const d = Math.hypot(
          c.def.position.x - playerPos.x,
          c.def.position.y - playerPos.y,
          c.def.position.z - playerPos.z
        );
        if (d < 8.5) {
          audioEngine.playSfx('security_hum', c.def.position, 0.35, 0);
          break;
        }
      }
    }

    const alertActive = this.alertTimer > 0;
    if (alertActive && !this.lastAlertActive && !alarmTriggeredThisFrame) {
      audioEngine.playSfx('alarm_siren', this.triggeredCameraPos ?? undefined, 0.9, 0);
    }
    this.lastAlertActive = alertActive;

    // Pulse visual red alert colors & room alert light
    this.alertPulsePhase += dt * 7.5;
    const pulse = alertActive ? 0.55 + 0.45 * Math.sin(this.alertPulsePhase) : 0;
    const alert01 = alertActive
      ? THREE.MathUtils.clamp(pulse * Math.min(1, this.alertTimer / 1.2), 0, 1)
      : 0;

    this.alertLight.intensity = alertActive ? 3.2 * (0.5 + 0.5 * pulse) : 0;
    for (let i = 0; i < this.cameras.length; i++) {
      const cam = this.cameras[i];
      const active = this.isCameraActive(cam);
      if (!active) {
        cam.ledMat.color.set('#555b66');
        cam.coneMat.opacity = 0;
      } else if (alertActive) {
        cam.ledMat.color.set('#ff2436');
        cam.coneMat.color.set('#ff2838');
        cam.coneMat.opacity = 0.24 + 0.14 * pulse;
      } else if (cam.seeingPlayer) {
        cam.ledMat.color.set('#f59e0b');
        cam.coneMat.color.set('#f59e0b');
        cam.coneMat.opacity = 0.26;
      } else {
        const blink = Math.sin(this.elapsed * 3.0 + i) > -0.35;
        cam.ledMat.color.set(blink ? '#38e878' : '#184e2c');
        cam.coneMat.color.set('#2de686');
        cam.coneMat.opacity = 0.14;
      }
    }

    return this.getAlertSnapshot(alarmTriggeredThisFrame, alarmKindThisFrame);
  }

  public getAlertSnapshot(
    alarmTriggeredThisFrame = false,
    alarmKindThisFrame: 'camera' | 'laser' | 'manual' | null = this.alarmSourceKind
  ): SecurityAlertSnapshot {
    const alertActive = this.alertTimer > 0;
    const pulse = alertActive ? 0.55 + 0.45 * Math.sin(this.alertPulsePhase) : 0;
    const alert01 = alertActive
      ? THREE.MathUtils.clamp(pulse * Math.min(1, this.alertTimer / 1.2), 0, 1)
      : 0;

    let activeCamerasCount = 0;
    for (let i = 0; i < this.cameras.length; i++) {
      if (this.isCameraActive(this.cameras[i])) activeCamerasCount++;
    }
    let activeLasersCount = 0;
    if (this.areLasersActiveGlobal()) {
      for (let i = 0; i < this.lasers.length; i++) {
        if (this.lasers[i].currentlyOn) activeLasersCount++;
      }
    }

    return {
      alertActive,
      alert01,
      detection01: this.detection01,
      detectingCameraId: this.detectingCameraId,
      triggeredCameraId: this.triggeredCameraId,
      triggeredCameraPos: this.triggeredCameraPos,
      alertTimerRemaining: this.alertTimer,
      galleryLockRemaining: this.galleryLockTimer,
      camerasDisabledRemaining: this.camerasDisableTimer,
      lasersDisabledRemaining: this.lasersDisableTimer,
      camerasCount: this.cameras.length,
      activeCamerasCount,
      lasersCount: this.lasers.length,
      activeLasersCount,
      alarmTriggeredThisFrame,
      alarmSourceKind: alarmKindThisFrame,
    };
  }

  public getCamerasSnapshot(): SecurityCameraStateInfo[] {
    return this.cameras.map((c) => ({
      id: c.def.id,
      label: c.def.label,
      enabled: this.isCameraActive(c),
      disabledRemainingSec: Math.max(this.camerasDisableTimer, c.disabledTimer),
      seeingPlayer: c.seeingPlayer,
      currentYaw: c.currentYaw,
      position: { ...c.def.position },
    }));
  }

  public dispose(): void {
    this.clear();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.root.parent?.remove(this.root);
  }
}
