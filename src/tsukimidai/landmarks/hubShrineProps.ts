import * as THREE from 'three';
import { ColliderBox } from '../config';
import { GAME_CONFIG } from '../../config/gameConfig';
import { NAMES } from '../../config/names';
import { Interactable } from '../../systems/interactable';
import { getUrayamaHeight } from './schoolAndUrayama';
import { MaterialLibrary } from '../materials';

interface SlotVisual {
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  ledMat: THREE.MeshStandardMaterial;
  animLerp: number;
  filled: boolean;
  baseY: number;
}

/**
 * Grounded composite 3D Repair Machine + Survivor NPC stand-in at Urayama Hill Shrine.
 * Zero real PointLights — uses emissive indicators only so mobile GPU budget stays intact.
 */
export class HubShrineProps {
  public readonly group = new THREE.Group();
  public readonly colliders: ColliderBox[] = [];

  private readonly machineGroup = new THREE.Group();
  private readonly npcGroup = new THREE.Group();
  private readonly npcUpperBody = new THREE.Group();
  private readonly npcHeadGroup = new THREE.Group();
  private readonly npcLanternPivot = new THREE.Group();
  private readonly npcEyelids: THREE.Mesh[] = [];
  private readonly machinePos: THREE.Vector3;
  private readonly npcPos: THREE.Vector3;
  private readonly dishGroup = new THREE.Group();

  private readonly partSlots: SlotVisual[] = [];
  private readonly stageLedMats: THREE.MeshStandardMaterial[] = [];
  private coreBeaconMat!: THREE.MeshStandardMaterial;
  private midStageHaloMat!: THREE.MeshStandardMaterial;
  private currentRepairProgress = 0;
  private attachPulseTimer = 0;
  private blinkTimer = 2.8;
  private blinkDur = 0;

  constructor(mats: MaterialLibrary) {
    const mp = GAME_CONFIG.hub.machinePos;
    const my = getUrayamaHeight(mp.x, mp.z);
    this.machinePos = new THREE.Vector3(mp.x, my, mp.z);

    const np = GAME_CONFIG.hub.npcPos;
    const ny = getUrayamaHeight(np.x, np.z);
    this.npcPos = new THREE.Vector3(np.x, ny, np.z);

    this.buildRepairMachine(mats);
    this.buildSurvivorNpc(mats);

    this.group.add(this.machineGroup);
    this.group.add(this.npcGroup);

    // Compact ground colliders so player doesn't clip through machine or NPC
    this.colliders.push(
      {
        minX: mp.x - 0.72,
        maxX: mp.x + 0.72,
        minY: my - 0.4,
        maxY: my + 2.2,
        minZ: mp.z - 0.65,
        maxZ: mp.z + 0.65,
      },
      {
        minX: np.x - 0.42,
        maxX: np.x + 0.42,
        minY: ny - 0.4,
        maxY: ny + 1.8,
        minZ: np.z - 0.42,
        maxZ: np.z + 0.42,
      }
    );
  }

  private buildRepairMachine(mats: MaterialLibrary): void {
    const mg = this.machineGroup;
    mg.position.copy(this.machinePos);
    mg.rotation.y = 0.38;

    const stoneMat = mats.toon('#9fa3a8', 'hubMachineStone');
    const chassisMat = new THREE.MeshStandardMaterial({
      color: '#3c5764',
      roughness: 0.48,
      metalness: 0.35,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#c99748',
      roughness: 0.32,
      metalness: 0.65,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: '#2b343b',
      roughness: 0.44,
      metalness: 0.55,
    });
    const screenMat = new THREE.MeshStandardMaterial({
      color: '#1b3538',
      roughness: 0.25,
      emissive: new THREE.Color('#38c9a8'),
      emissiveIntensity: 0.45,
    });

    // Grounded stone mounting plinth (extends slightly into sloped hill so zero floating)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 1.35), stoneMat);
    plinth.position.set(0, -0.08, 0);
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    mg.add(plinth);

    // Main composite gadget housing
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.02, 0.88), chassisMat);
    body.position.set(0, 0.68, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    mg.add(body);

    // Top angled console deck & oscilloscope screen
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.24, 0.66), darkMetalMat);
    deck.position.set(0, 1.28, -0.06);
    deck.castShadow = true;
    mg.add(deck);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.04), screenMat);
    screen.position.set(-0.22, 1.3, 0.28);
    mg.add(screen);

    // Side copper resonance coils + Stage 3/6 midpoint harmonic ring
    this.midStageHaloMat = new THREE.MeshStandardMaterial({
      color: '#52606b',
      roughness: 0.25,
      metalness: 0.5,
      emissive: new THREE.Color('#ffbd4a'),
      emissiveIntensity: 0.0,
    });
    for (const side of [-1, 1]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.78, 12), darkMetalMat);
      tube.position.set(side * 0.66, 0.74, -0.04);
      mg.add(tube);
      for (const cy of [0.54, 0.74, 0.94]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 8, 16), cy === 0.74 ? this.midStageHaloMat : brassMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(side * 0.66, cy, -0.04);
        mg.add(ring);
      }
    }

    // Rotating signal dish & central emissive core beacon atop mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.78, 10), darkMetalMat);
    mast.position.set(0.28, 1.66, -0.14);
    mg.add(mast);

    this.dishGroup.position.set(0.28, 2.02, -0.14);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.08, 0.14, 14), brassMat);
    dish.rotation.x = Math.PI * 0.36;
    this.dishGroup.add(dish);
    this.coreBeaconMat = new THREE.MeshStandardMaterial({
      color: '#d8f6ff',
      roughness: 0.2,
      emissive: new THREE.Color('#48e5ff'),
      emissiveIntensity: 0.35,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), this.coreBeaconMat);
    beacon.position.set(0, 0.12, 0.12);
    this.dishGroup.add(beacon);
    mg.add(this.dishGroup);

    // 3 visible part slots on the front bay (for House 1's 3 gadget parts)
    const slotXs = [-0.34, 0.0, 0.34];
    for (let i = 0; i < 3; i++) {
      const sx = slotXs[i];
      // Recessed brass socket collar
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.14), darkMetalMat);
      frame.position.set(sx, 0.74, 0.43);
      mg.add(frame);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.018, 8, 14), brassMat);
      collar.position.set(sx, 0.74, 0.5);
      mg.add(collar);

      // Animated part piece that slides/locks into slot when attached
      const coreMat = new THREE.MeshStandardMaterial({
        color: '#62e0ff',
        roughness: 0.22,
        metalness: 0.2,
        emissive: new THREE.Color('#38d8ff'),
        emissiveIntensity: 0.0,
      });
      const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), coreMat);
      coreMesh.position.set(sx, 0.74, 0.52);
      coreMesh.visible = false;
      mg.add(coreMesh);

      // Subtle status LED directly above each slot
      const ledMat = new THREE.MeshStandardMaterial({
        color: '#344047',
        roughness: 0.3,
        emissive: new THREE.Color('#5ef29d'),
        emissiveIntensity: 0.0,
      });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), ledMat);
      led.position.set(sx, 0.96, 0.46);
      mg.add(led);

      this.partSlots.push({
        coreMesh,
        coreMat,
        ledMat,
        animLerp: 0,
        filled: false,
        baseY: 0.74,
      });
    }

    // 6-stage overall repair progress LED strip on top panel
    for (let s = 0; s < GAME_CONFIG.hub.totalRepairStages; s++) {
      const stMat = new THREE.MeshStandardMaterial({
        color: '#2d373d',
        roughness: 0.3,
        emissive: new THREE.Color('#ffcf5c'),
        emissiveIntensity: 0.0,
      });
      const stLed = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.04, 0.04), stMat);
      stLed.position.set(-0.32 + s * 0.128, 1.12, 0.45);
      mg.add(stLed);
      this.stageLedMats.push(stMat);
    }
  }

  private createAnimeFaceTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    // Warm anime skin base with subtle cheek glow & forehead shading
    ctx.fillStyle = '#f6d5bc';
    ctx.fillRect(0, 0, 512, 512);

    const topShade = ctx.createLinearGradient(0, 0, 0, 210);
    topShade.addColorStop(0, 'rgba(218, 165, 132, 0.32)');
    topShade.addColorStop(1, 'rgba(246, 213, 188, 0.0)');
    ctx.fillStyle = topShade;
    ctx.fillRect(0, 0, 512, 210);

    // Front face occupies u in [0.15..0.85] centered at x=256, y=268 (mapped via front face uv)
    const cx = 256;
    const eyeY = 264;
    const eyeDx = 62;

    // Soft anime cheek blush
    for (const side of [-1, 1]) {
      const bx = cx + side * (eyeDx + 10);
      const blush = ctx.createRadialGradient(bx, eyeY + 46, 4, bx, eyeY + 46, 36);
      blush.addColorStop(0, 'rgba(235, 125, 108, 0.34)');
      blush.addColorStop(1, 'rgba(235, 125, 108, 0.0)');
      ctx.fillStyle = blush;
      ctx.beginPath();
      ctx.arc(bx, eyeY + 46, 36, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expressive Japanese anime eyes
    for (const side of [-1, 1]) {
      const ex = cx + side * eyeDx;

      // Sclera (clean oval)
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 27, 25, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rich warm amber-brown anime iris gradient
      const irisGrad = ctx.createLinearGradient(ex, eyeY - 22, ex, eyeY + 22);
      irisGrad.addColorStop(0, '#2a1d18');
      irisGrad.addColorStop(0.45, '#593927');
      irisGrad.addColorStop(1, '#9d6b3e');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 1, 18.5, 21, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deep pupil
      ctx.fillStyle = '#1b1210';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 1, 9.5, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Warm lower iris crescent glow
      ctx.fillStyle = 'rgba(238, 190, 115, 0.55)';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 11, 10, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crisp upper-left & lower-right anime specular catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex - 7.5, eyeY - 8.5, 6.2, 5.2, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 8, eyeY + 9, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Bold upper eyelash arch + subtle lower lash line
      ctx.strokeStyle = '#231917';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, eyeY + 6, 30, Math.PI * 1.13, Math.PI * 1.87);
      ctx.stroke();

      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#6b473a';
      ctx.beginPath();
      ctx.arc(ex, eyeY - 5, 25, Math.PI * 0.22, Math.PI * 0.78);
      ctx.stroke();

      // Friendly expressive eyebrow
      ctx.strokeStyle = '#332621';
      ctx.lineWidth = 5.2;
      ctx.beginPath();
      ctx.moveTo(ex - 26 * side, eyeY - 40);
      ctx.quadraticCurveTo(ex, eyeY - 49, ex + 24 * side, eyeY - 37);
      ctx.stroke();
    }

    // Subtle anime nose line + highlight dot
    ctx.strokeStyle = '#c48f6e';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 2, eyeY + 30);
    ctx.lineTo(cx + 3, eyeY + 46);
    ctx.lineTo(cx - 4, eyeY + 49);
    ctx.stroke();

    // Warm friendly reassuring anime smile
    ctx.strokeStyle = '#8b4d3f';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(cx - 26, eyeY + 78);
    ctx.quadraticCurveTo(cx, eyeY + 94, cx + 26, eyeY + 78);
    ctx.stroke();
    // Subtle lower lip shadow
    ctx.strokeStyle = 'rgba(196, 128, 104, 0.45)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - 10, eyeY + 96);
    ctx.quadraticCurveTo(cx, eyeY + 99, cx + 10, eyeY + 96);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private createLanternPaperTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#f5c774');
    grad.addColorStop(0.5, '#fff0c4');
    grad.addColorStop(1, '#f0b65e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle horizontal bamboo ribs on traditional Japanese paper lantern (chochin)
    ctx.strokeStyle = 'rgba(155, 92, 34, 0.35)';
    ctx.lineWidth = 3;
    for (let y = 24; y < 256; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }

    // Warm vermilion shrine crest stripe
    ctx.fillStyle = 'rgba(198, 62, 42, 0.72)';
    ctx.fillRect(0, 8, 256, 12);
    ctx.fillRect(0, 236, 256, 12);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildSurvivorNpc(mats: MaterialLibrary): void {
    const ng = this.npcGroup;
    ng.position.copy(this.npcPos);
    ng.rotation.y = -0.35;

    const coatMat = mats.toon('#476e6a', 'npcCoat');
    const coatDarkMat = mats.toon('#355350', 'npcCoatDark');
    const shirtMat = mats.toon('#efe6d5', 'npcShirt');
    const pantsMat = mats.toon('#3b424d', 'npcPants');
    const bootMat = mats.toon('#4c3628', 'npcBoot');
    const soleMat = mats.toon('#282220', 'npcBootSole');
    const scarfMat = mats.toon('#d97149', 'npcScarf');
    const leatherMat = mats.toon('#6d482f', 'npcLeather');
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a651', roughness: 0.35, metalness: 0.62 });
    const skinMat = mats.toon('#f6d5bc', 'npcSkin');
    const hairMat = mats.toon('#332824', 'npcHair');
    const hairHighlightMat = mats.toon('#4d3c35', 'npcHairHi');

    // Grounded subtle contact shadow disc under feet
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.38, 18),
      new THREE.MeshBasicMaterial({ color: '#1b241d', transparent: true, opacity: 0.32, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(0, 0.02, 0);
    ng.add(shadowDisc);

    // 1. Sculpted Laced Boots & Tailored Trousers (grounded cleanly at y = -0.02 so zero floating)
    for (const side of [-1, 1]) {
      const lx = side * 0.115;
      // Boot sole + heel + leather vamp + rounded toe box
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.24), soleMat);
      sole.position.set(lx, 0.015, 0.035);
      ng.add(sole);

      const bootBody = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.16, 10), bootMat);
      bootBody.position.set(lx, 0.11, 0.0);
      bootBody.castShadow = true;
      ng.add(bootBody);

      const bootToe = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), bootMat);
      bootToe.scale.set(0.95, 0.68, 1.35);
      bootToe.position.set(lx, 0.065, 0.09);
      ng.add(bootToe);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.066, 0.05, 10), coatDarkMat);
      cuff.position.set(lx, 0.20, 0.0);
      ng.add(cuff);

      // Lower calf & upper thigh trousers with natural knee taper
      const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.056, 0.34, 10), pantsMat);
      calf.position.set(lx, 0.38, 0.0);
      calf.castShadow = true;
      ng.add(calf);

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.34, 10), pantsMat);
      thigh.position.set(lx, 0.69, 0.0);
      thigh.castShadow = true;
      ng.add(thigh);
    }

    // Pelvis / Hip block + leather belt & brass buckle
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.17, 0.15, 12), pantsMat);
    pelvis.scale.set(1.12, 1.0, 0.78);
    pelvis.position.set(0, 0.87, 0);
    ng.add(pelvis);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.045, 14), leatherMat);
    belt.scale.set(1.13, 1.0, 0.8);
    belt.position.set(0, 0.93, 0);
    ng.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.052, 0.025), brassMat);
    buckle.position.set(0, 0.93, 0.14);
    ng.add(buckle);

    // 2. Upper Body Group (breathes subtly independent of grounded boots!)
    this.npcUpperBody.position.set(0, 0.92, 0);
    ng.add(this.npcUpperBody);

    // Contoured inner Henley shirt torso (LatheGeometry silhouette!)
    const torsoPts = [
      new THREE.Vector2(0.155, 0.0),
      new THREE.Vector2(0.165, 0.14),
      new THREE.Vector2(0.19, 0.34),
      new THREE.Vector2(0.175, 0.44),
      new THREE.Vector2(0.085, 0.49),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 14);
    torsoGeo.scale(1.12, 1.0, 0.74);
    const innerShirt = new THREE.Mesh(torsoGeo, shirtMat);
    innerShirt.castShadow = true;
    this.npcUpperBody.add(innerShirt);

    // Open collared field parka / coat panels (back + left/right open front flaps + flared hem + lapels)
    const coatBackGeo = new THREE.CylinderGeometry(0.195, 0.215, 0.56, 14, 1, false, Math.PI * 0.2, Math.PI * 1.6);
    coatBackGeo.scale(1.15, 1.0, 0.78);
    const coatBack = new THREE.Mesh(coatBackGeo, coatMat);
    coatBack.position.set(0, 0.21, -0.008);
    coatBack.castShadow = true;
    this.npcUpperBody.add(coatBack);

    // Left & right folded lapels + jacket pockets + brass buttons
    for (const side of [-1, 1]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.54, 0.045), coatMat);
      flap.position.set(side * 0.11, 0.20, 0.125);
      flap.rotation.y = side * -0.22;
      flap.castShadow = true;
      this.npcUpperBody.add(flap);

      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.17, 0.032), coatDarkMat);
      lapel.position.set(side * 0.095, 0.39, 0.146);
      lapel.rotation.z = side * 0.28;
      lapel.rotation.y = side * -0.18;
      this.npcUpperBody.add(lapel);

      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.025), coatDarkMat);
      pocket.position.set(side * 0.14, 0.07, 0.135);
      pocket.rotation.y = side * -0.35;
      this.npcUpperBody.add(pocket);

      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 8), brassMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(side * 0.072, 0.22, 0.155);
      this.npcUpperBody.add(btn);
    }

    // Cross-body explorer satchel strap + side canvas bag
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.018, 6, 20), leatherMat);
    strap.scale.set(0.95, 1.25, 0.72);
    strap.rotation.z = 0.55;
    strap.position.set(0, 0.20, 0.01);
    this.npcUpperBody.add(strap);

    const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.21, 0.18), leatherMat);
    satchel.position.set(-0.23, 0.02, -0.02);
    satchel.rotation.z = 0.14;
    satchel.castShadow = true;
    this.npcUpperBody.add(satchel);
    const satchelClasp = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.04, 0.04), brassMat);
    satchelClasp.position.set(-0.285, 0.02, 0.0);
    this.npcUpperBody.add(satchelClasp);

    // Warm knitted scarf wrapped around neck + draped hanging scarf tail over left chest
    const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.044, 10, 18), scarfMat);
    scarfCollar.rotation.x = Math.PI / 2;
    scarfCollar.scale.set(1.08, 0.96, 1.0);
    scarfCollar.position.set(0, 0.48, 0.01);
    this.npcUpperBody.add(scarfCollar);

    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.28, 0.032), scarfMat);
    scarfTail.position.set(-0.075, 0.34, 0.152);
    scarfTail.rotation.z = 0.16;
    scarfTail.rotation.x = -0.14;
    this.npcUpperBody.add(scarfTail);

    // 3. Articulated Shoulders, Arms & Sculpted Hands
    // Left arm (natural relaxed pose near satchel)
    const shL = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), coatMat);
    shL.position.set(-0.23, 0.41, 0);
    this.npcUpperBody.add(shL);

    const upperArmL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.25, 9), coatMat);
    upperArmL.position.set(-0.26, 0.28, 0.01);
    upperArmL.rotation.z = 0.16;
    upperArmL.castShadow = true;
    this.npcUpperBody.add(upperArmL);

    const foreArmL = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.041, 0.23, 9), coatMat);
    foreArmL.position.set(-0.27, 0.07, 0.055);
    foreArmL.rotation.x = -0.26;
    foreArmL.rotation.z = -0.06;
    foreArmL.castShadow = true;
    this.npcUpperBody.add(foreArmL);

    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.042, 9, 8), skinMat);
    handL.scale.set(0.85, 1.1, 0.95);
    handL.position.set(-0.265, -0.05, 0.085);
    this.npcUpperBody.add(handL);

    // Right arm (raised forward holding detailed wooden/paper Japanese lantern!)
    const shR = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), coatMat);
    shR.position.set(0.23, 0.41, 0);
    this.npcUpperBody.add(shR);

    const upperArmR = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.25, 9), coatMat);
    upperArmR.position.set(0.26, 0.29, 0.05);
    upperArmR.rotation.x = -0.45;
    upperArmR.rotation.z = -0.14;
    upperArmR.castShadow = true;
    this.npcUpperBody.add(upperArmR);

    const foreArmR = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.041, 0.24, 9), coatMat);
    foreArmR.position.set(0.27, 0.20, 0.21);
    foreArmR.rotation.x = -1.25;
    foreArmR.castShadow = true;
    this.npcUpperBody.add(foreArmR);

    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.042, 9, 8), skinMat);
    handR.scale.set(0.9, 0.9, 1.05);
    handR.position.set(0.27, 0.16, 0.33);
    this.npcUpperBody.add(handR);

    // Detailed Japanese Chochin/Andon Paper Lantern suspended from right hand
    this.npcLanternPivot.position.set(0.27, 0.15, 0.34);
    const lanternPaperTex = this.createLanternPaperTexture();
    const lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#fff1c9',
      map: lanternPaperTex ?? undefined,
      roughness: 0.42,
      emissive: new THREE.Color('#ffbe55'),
      emissiveMap: lanternPaperTex ?? undefined,
      emissiveIntensity: 0.9,
    });
    const lanternWoodMat = mats.toon('#473022', 'npcLanternWood');

    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.007, 6, 12, Math.PI), brassMat);
    bail.position.set(0, -0.03, 0);
    this.npcLanternPivot.add(bail);

    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.028, 12), lanternWoodMat);
    capTop.position.set(0, -0.085, 0);
    this.npcLanternPivot.add(capTop);

    const lanternBodyPts = [
      new THREE.Vector2(0.068, 0.0),
      new THREE.Vector2(0.088, 0.05),
      new THREE.Vector2(0.094, 0.11),
      new THREE.Vector2(0.088, 0.17),
      new THREE.Vector2(0.068, 0.22),
    ];
    const lanternBody = new THREE.Mesh(new THREE.LatheGeometry(lanternBodyPts, 14), lanternGlowMat);
    lanternBody.position.set(0, -0.305, 0);
    this.npcLanternPivot.add(lanternBody);

    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.028, 12), lanternWoodMat);
    capBot.position.set(0, -0.315, 0);
    this.npcLanternPivot.add(capBot);

    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.065, 6), scarfMat);
    tassel.position.set(0, -0.36, 0);
    this.npcLanternPivot.add(tassel);
    this.npcUpperBody.add(this.npcLanternPivot);

    // 4. Sculpted Neck + Contoured Anime Head + Procedural Anime Face + Layered Hair
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.11, 10), skinMat);
    neck.position.set(0, 0.52, 0.0);
    this.npcUpperBody.add(neck);

    this.npcHeadGroup.position.set(0, 0.65, 0.01);
    this.npcUpperBody.add(this.npcHeadGroup);

    // Contoured head mesh (slightly sculpted anime jaw/chin oval)
    const headGeo = new THREE.SphereGeometry(0.148, 22, 18);
    const hPos = headGeo.getAttribute('position');
    for (let i = 0; i < hPos.count; i++) {
      let x = hPos.getX(i);
      let y = hPos.getY(i);
      let z = hPos.getZ(i);
      // Taper lower jaw slightly into an anime chin & keep front face softly flattened
      if (y < 0) {
        const t = Math.min(1, -y / 0.148);
        x *= 1 - t * 0.24;
        z *= 1 - t * 0.12;
        if (z > 0) z += t * 0.012;
      }
      hPos.setXYZ(i, x * 0.96, y * 1.04, z * 0.98);
    }
    headGeo.computeVertexNormals();
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.castShadow = true;
    this.npcHeadGroup.add(headMesh);

    // Curved front anime face overlay mapped with high-res procedural anime face CanvasTexture
    const faceTex = this.createAnimeFaceTexture();
    const facePatchGeo = new THREE.SphereGeometry(0.1505, 18, 16, -Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.22, Math.PI * 0.56);
    // Rotate sphere patch so phi=0 faces +Z cleanly
    facePatchGeo.rotateY(Math.PI / 2);
    const fpPos = facePatchGeo.getAttribute('position');
    for (let i = 0; i < fpPos.count; i++) {
      let x = fpPos.getX(i);
      let y = fpPos.getY(i);
      let z = fpPos.getZ(i);
      if (y < 0) {
        const t = Math.min(1, -y / 0.15);
        x *= 1 - t * 0.24;
        z *= 1 - t * 0.12;
        if (z > 0) z += t * 0.012;
      }
      fpPos.setXYZ(i, x * 0.96, y * 1.04, z * 0.98);
    }
    facePatchGeo.computeVertexNormals();
    const faceMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: faceTex ?? undefined,
      roughness: 0.72,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const facePatch = new THREE.Mesh(facePatchGeo, faceMat);
    this.npcHeadGroup.add(facePatch);

    // Subtle blinking eyelid covers (hidden except during 0.12s blink!)
    this.npcEyelids.length = 0;
    for (const side of [-1, 1]) {
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.032, 0.012), skinMat);
      lid.position.set(side * 0.052, 0.008, 0.145);
      lid.rotation.y = side * 0.26;
      lid.visible = false;
      this.npcHeadGroup.add(lid);
      this.npcEyelids.push(lid);
    }

    // Ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), skinMat);
      ear.scale.set(0.55, 1.15, 0.85);
      ear.position.set(side * 0.142, -0.005, -0.005);
      this.npcHeadGroup.add(ear);
    }

    // Layered sculpted anime hairstyle (crown + swept forehead bangs + sideburns + layered back tufts + ahoge)
    const hairCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.162, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.64),
      hairMat
    );
    hairCrown.position.set(0, 0.022, -0.014);
    hairCrown.scale.set(1.01, 1.02, 1.04);
    hairCrown.castShadow = true;
    this.npcHeadGroup.add(hairCrown);

    // Back hair volume covering nape
    const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.156, 14, 10), hairMat);
    backHair.scale.set(0.98, 0.92, 0.72);
    backHair.position.set(0, -0.015, -0.068);
    this.npcHeadGroup.add(backHair);

    // 5 Swept anime forehead bangs framing the brow cleanly above eyes
    const bangSpecs: Array<[number, number, number, number, number, number]> = [
      [-0.082, 0.088, 0.118, 0.22, 0.35, 0.095],
      [-0.038, 0.095, 0.138, 0.10, 0.15, 0.105],
      [0.010, 0.096, 0.142, -0.08, -0.05, 0.11],
      [0.056, 0.092, 0.132, -0.18, -0.22, 0.10],
      [0.094, 0.082, 0.110, -0.28, -0.38, 0.09],
    ];
    for (let bi = 0; bi < bangSpecs.length; bi++) {
      const [bx, by, bz, rz, ry, len] = bangSpecs[bi];
      const lock = new THREE.Mesh(
        new THREE.ConeGeometry(0.032, len, 5),
        bi === 2 ? hairHighlightMat : hairMat
      );
      lock.position.set(bx, by, bz);
      lock.rotation.set(Math.PI * 0.88, ry, rz);
      lock.scale.set(1.15, 1.0, 0.48);
      this.npcHeadGroup.add(lock);
    }

    // Sideburns framing cheeks
    for (const side of [-1, 1]) {
      const sb = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.14, 5), hairMat);
      sb.position.set(side * 0.132, 0.005, 0.042);
      sb.rotation.set(Math.PI * 0.96, side * 0.25, side * -0.14);
      sb.scale.set(0.85, 1.0, 0.55);
      this.npcHeadGroup.add(sb);
    }

    // Back layered spikes + subtle top ahoge strand
    for (let ti = -2; ti <= 2; ti++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.12, 5), hairMat);
      tuft.position.set(ti * 0.05, -0.075, -0.125 + Math.abs(ti) * 0.015);
      tuft.rotation.set(-Math.PI * 0.84, 0, ti * 0.2);
      this.npcHeadGroup.add(tuft);
    }
    const ahoge = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.078, 5), hairHighlightMat);
    ahoge.position.set(0.02, 0.188, -0.01);
    ahoge.rotation.set(0.18, 0, -0.45);
    this.npcHeadGroup.add(ahoge);
  }

  public setProgress(attachedInCurrentStage: number, repairProgress: number): void {
    const allComplete = repairProgress >= GAME_CONFIG.hub.totalRepairStages;
    const filledSlots = allComplete ? this.partSlots.length : Math.min(this.partSlots.length, attachedInCurrentStage);
    for (let i = 0; i < this.partSlots.length; i++) {
      const slot = this.partSlots[i];
      const shouldFill = i < filledSlots;
      slot.filled = shouldFill;
      if (shouldFill) {
        slot.coreMesh.visible = true;
        if (slot.animLerp < 0.01) slot.animLerp = 1;
        slot.coreMat.emissiveIntensity = 1.1;
        slot.ledMat.emissiveIntensity = 1.3;
      } else {
        slot.coreMesh.visible = false;
        slot.animLerp = 0;
        slot.coreMat.emissiveIntensity = 0;
        slot.ledMat.emissiveIntensity = 0;
      }
    }

    this.currentRepairProgress = repairProgress;
    for (let s = 0; s < this.stageLedMats.length; s++) {
      this.stageLedMats[s].emissiveIntensity = s < repairProgress ? 1.5 : 0.0;
    }
    if (this.midStageHaloMat) {
      this.midStageHaloMat.emissiveIntensity = repairProgress >= 3 ? 1.35 : 0.0;
    }
  }

  public triggerAttachAnimation(attachedNowTotal: number, repairProgress: number): void {
    this.attachPulseTimer = 1.8;
    this.currentRepairProgress = repairProgress;
    const allComplete = repairProgress >= GAME_CONFIG.hub.totalRepairStages;
    const filledSlots = allComplete ? this.partSlots.length : Math.min(this.partSlots.length, attachedNowTotal);
    for (let i = 0; i < this.partSlots.length; i++) {
      const slot = this.partSlots[i];
      const shouldFill = i < filledSlots;
      if (shouldFill && !slot.filled) {
        slot.filled = true;
        slot.coreMesh.visible = true;
        slot.animLerp = 0.01; // animate sliding into the socket!
      }
      if (shouldFill) {
        slot.coreMat.emissiveIntensity = 1.35;
        slot.ledMat.emissiveIntensity = 1.5;
      }
    }
    for (let s = 0; s < this.stageLedMats.length; s++) {
      this.stageLedMats[s].emissiveIntensity = s < repairProgress ? 1.5 : 0.0;
    }
    if (this.midStageHaloMat) {
      this.midStageHaloMat.emissiveIntensity = repairProgress >= 3 ? 1.8 : 0.0;
    }
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3): void {
    // Gentle dish sweep and beacon pulse
    this.dishGroup.rotation.y = Math.sin(elapsed * 0.55) * 0.42;
    const filledCount = this.partSlots.filter((s) => s.filled).length;
    const stageBonus = this.currentRepairProgress >= 3 ? 0.55 : 0;
    const baseBeacon = 0.3 + filledCount * 0.35 + stageBonus + (this.attachPulseTimer > 0 ? 1.1 : 0);
    this.coreBeaconMat.emissiveIntensity = baseBeacon + Math.sin(elapsed * 3.2) * 0.16;
    if (this.midStageHaloMat && this.currentRepairProgress >= 3) {
      this.midStageHaloMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 2.6) * 0.35 + (this.attachPulseTimer > 0 ? 0.8 : 0);
    }

    if (this.attachPulseTimer > 0) {
      this.attachPulseTimer = Math.max(0, this.attachPulseTimer - dt);
    }

    // Animate newly attached parts sliding & locking into their sockets
    for (let i = 0; i < this.partSlots.length; i++) {
      const slot = this.partSlots[i];
      if (!slot.filled) continue;
      if (slot.animLerp < 1) {
        slot.animLerp = Math.min(1, slot.animLerp + dt * 2.2);
      }
      const ease = 1 - Math.pow(1 - slot.animLerp, 3);
      slot.coreMesh.position.y = slot.baseY + (1 - ease) * 0.42;
      slot.coreMesh.position.z = 0.52 + (1 - ease) * 0.38;
      slot.coreMesh.rotation.y = elapsed * 1.4 + i * 1.1;
      slot.coreMesh.rotation.x = Math.sin(elapsed * 1.1 + i) * 0.25;
    }

    // Natural upper-body idle breathing, gentle lantern sway, natural eye blinking & smooth head tracking
    this.npcUpperBody.position.y = 0.92 + Math.sin(elapsed * 2.0) * 0.008;
    this.npcLanternPivot.rotation.z = Math.sin(elapsed * 1.8) * 0.085;
    this.npcLanternPivot.rotation.x = Math.cos(elapsed * 1.45) * 0.05;

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkDur = 0.13;
      this.blinkTimer = 3.4 + (Math.sin(elapsed * 7.3) * 0.5 + 0.5) * 2.4;
    }
    if (this.blinkDur > 0) {
      this.blinkDur = Math.max(0, this.blinkDur - dt);
    }
    const isBlinking = this.blinkDur > 0;
    for (let i = 0; i < this.npcEyelids.length; i++) {
      this.npcEyelids[i].visible = isBlinking;
    }

    if (playerPos) {
      const dist = this.npcPos.distanceTo(playerPos);
      if (dist < 12) {
        const angToPlayer = Math.atan2(playerPos.x - this.npcPos.x, playerPos.z - this.npcPos.z);
        const relYaw = THREE.MathUtils.clamp(
          Math.atan2(Math.sin(angToPlayer - this.npcGroup.rotation.y), Math.cos(angToPlayer - this.npcGroup.rotation.y)),
          -0.88,
          0.88
        );
        this.npcHeadGroup.rotation.y = THREE.MathUtils.lerp(this.npcHeadGroup.rotation.y, relYaw, Math.min(1, dt * 4.2));
        this.npcHeadGroup.rotation.x = THREE.MathUtils.lerp(
          this.npcHeadGroup.rotation.x,
          THREE.MathUtils.clamp((this.npcPos.y + 1.52 - playerPos.y) * 0.06, -0.18, 0.18),
          Math.min(1, dt * 3.5)
        );
      } else {
        this.npcHeadGroup.rotation.y = THREE.MathUtils.lerp(this.npcHeadGroup.rotation.y, 0, Math.min(1, dt * 2));
        this.npcHeadGroup.rotation.x = THREE.MathUtils.lerp(this.npcHeadGroup.rotation.x, 0, Math.min(1, dt * 2));
      }
    }
  }

  public getInteractables(opts: {
    carriedCount: number;
    onAttachParts: () => string;
    onTalkNpc: () => string;
  }): Interactable[] {
    const out: Interactable[] = [];
    const range = Math.max(GAME_CONFIG.interaction.maxRange, 2.5);

    if (opts.carriedCount > 0) {
      out.push({
        id: 'hub_repair_machine',
        label: `${NAMES.prompts.attachParts} (${opts.carriedCount})`,
        range,
        position: new THREE.Vector3(this.machinePos.x, this.machinePos.y + 1.05, this.machinePos.z),
        targetObject: this.machineGroup,
        onInteract: opts.onAttachParts,
      });
    }

    out.push({
      id: 'hub_survivor_npc',
      label: `${NAMES.prompts.talkNpc} to ${NAMES.survivorNpc}`,
      range,
      position: new THREE.Vector3(this.npcPos.x, this.npcPos.y + 1.35, this.npcPos.z),
      targetObject: this.npcGroup,
      onInteract: opts.onTalkNpc,
    });

    return out;
  }
}
