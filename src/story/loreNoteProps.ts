import * as THREE from 'three';
import { formatStoryText, NAMES } from '../config/names';
import type { Interactable } from '../systems/interactable';
import {
  HOUSE1_LORE_NOTES,
  HOUSE2_LORE_NOTES,
  HOUSE3_LORE_NOTES,
  HOUSE4_LORE_NOTES,
  LoreNoteDef,
} from './loreNotes';

interface NoteMeshEntry {
  def: LoreNoteDef;
  group: THREE.Group;
  glowMat: THREE.MeshStandardMaterial;
  worldPos: THREE.Vector3;
  collected: boolean;
}

function createLoreNoteTexture(note: LoreNoteDef): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // Distinct paper stock by note style
  if (note.paperStyle === 'cassette') {
    ctx.fillStyle = '#2d2a32';
    ctx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = '#f5ebd1';
    ctx.fillRect(18, 28, 220, 150);
    ctx.fillStyle = '#d95442';
    ctx.fillRect(18, 28, 220, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('SIDE A · 90 MIN', 32, 48);
    ctx.fillStyle = '#2b2622';
    ctx.font = 'italic bold 16px serif';
    ctx.fillText(`${NAMES.survivor}'s Tape`, 32, 92);
    ctx.fillStyle = '#a32828';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('DO NOT PLAY', 32, 132);
    // Cassette spools
    ctx.fillStyle = '#1b191f';
    ctx.beginPath();
    ctx.arc(82, 238, 28, 0, Math.PI * 2);
    ctx.arc(174, 238, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e5dcc5';
    ctx.beginPath();
    ctx.arc(82, 238, 12, 0, Math.PI * 2);
    ctx.arc(174, 238, 12, 0, Math.PI * 2);
    ctx.fill();
  } else if (note.paperStyle === 'drawing') {
    // Sketch paper + crayon drawing of mascot with smile scratched out
    ctx.fillStyle = '#faf3df';
    ctx.fillRect(0, 0, 256, 320);
    ctx.strokeStyle = '#d6c8a8';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 304);

    // Child's sky & sun
    ctx.fillStyle = '#a3d5f0';
    ctx.fillRect(22, 24, 212, 74);
    ctx.fillStyle = '#f5cb5c';
    ctx.beginPath();
    ctx.arc(196, 56, 20, 0, Math.PI * 2);
    ctx.fill();

    // Blue-teal mascot head
    ctx.fillStyle = '#6db6c7';
    ctx.beginPath();
    ctx.arc(128, 168, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(128, 182, 46, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#1e1c1a';
    ctx.beginPath();
    ctx.arc(110, 148, 8, 0, Math.PI * 2);
    ctx.arc(146, 148, 8, 0, Math.PI * 2);
    ctx.fill();

    // Red nose
    ctx.fillStyle = '#d64545';
    ctx.beginPath();
    ctx.arc(128, 168, 8, 0, Math.PI * 2);
    ctx.fill();

    // Furiously scratched-out smile in black & dark crimson crayon!
    ctx.strokeStyle = '#1c1717';
    ctx.lineWidth = 7;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(82 + (i % 3) * 8, 184 + i * 5);
      ctx.lineTo(174 - (i % 2) * 10, 218 - i * 4);
      ctx.stroke();
    }
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 5;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(88, 212 - i * 4);
      ctx.lineTo(168, 186 + i * 5);
      ctx.stroke();
    }
  } else if (note.paperStyle === 'printed') {
    ctx.fillStyle = '#f4efe2';
    ctx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = '#334155';
    ctx.fillRect(16, 20, 224, 24);
    ctx.fillStyle = '#faf6ec';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(formatStoryText(note.title).slice(0, 24).toUpperCase(), 24, 37);
    ctx.fillStyle = '#3f3b36';
    for (let y = 68; y < 270; y += 20) {
      ctx.fillRect(22, y, 180 + ((y * 17) % 36), 6);
    }
    ctx.strokeStyle = '#c23a30';
    ctx.lineWidth = 4;
    ctx.strokeRect(138, 232, 92, 40);
  } else {
    // Lined notebook / grocery list handwritten paper
    ctx.fillStyle = '#fcf6e3';
    ctx.fillRect(0, 0, 256, 320);
    ctx.strokeStyle = '#b9cde0';
    ctx.lineWidth = 2;
    for (let y = 44; y < 304; y += 22) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(240, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#e09a9a';
    ctx.beginPath();
    ctx.moveTo(38, 12);
    ctx.lineTo(38, 308);
    ctx.stroke();
    // Handwritten squiggle lines
    ctx.strokeStyle = '#2d3748';
    ctx.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      const y = 60 + i * 22;
      ctx.beginPath();
      ctx.moveTo(46, y);
      ctx.quadraticCurveTo(120, y - 4 + (i % 2) * 8, 195 + (i % 3) * 12, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Manages the 6 physical collectible Lore Note props inside House 1.
 * Cleanly disposes all geometries, materials, and CanvasTextures on scene exit.
 */
export class House1LoreNotesPropSet {
  public readonly root = new THREE.Group();
  private readonly entries: NoteMeshEntry[] = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTex: THREE.Texture[] = [];

  constructor(noteDefs: readonly LoreNoteDef[] = HOUSE1_LORE_NOTES, groupName = 'house1_lore_notes') {
    this.root.name = groupName;
    const sheetGeo = new THREE.BoxGeometry(0.22, 0.008, 0.28);
    const cassetteGeo = new THREE.BoxGeometry(0.14, 0.022, 0.21);
    const haloGeo = new THREE.RingGeometry(0.14, 0.19, 20);
    haloGeo.rotateX(-Math.PI / 2);
    this.ownedGeos.push(sheetGeo, cassetteGeo, haloGeo);

    for (const def of noteDefs) {
      const grp = new THREE.Group();
      grp.name = `lore_note_${def.id}`;
      grp.position.set(def.position.x, def.position.y, def.position.z);
      grp.rotation.y = def.rotationY;

      const tex = createLoreNoteTexture(def);
      if (tex) this.ownedTex.push(tex);

      const paperMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: tex ?? undefined,
        roughness: 0.72,
        emissive: '#ffd98a',
        emissiveIntensity: 0.22,
      });
      this.ownedMats.push(paperMat);

      const mesh = new THREE.Mesh(
        def.paperStyle === 'cassette' ? cassetteGeo : sheetGeo,
        paperMat
      );
      mesh.position.y = def.paperStyle === 'cassette' ? 0.011 : 0.004;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      grp.add(mesh);

      const haloMat = new THREE.MeshBasicMaterial({
        color: '#ffe599',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.ownedMats.push(haloMat);
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.y = 0.003;
      grp.add(halo);

      this.root.add(grp);
      this.entries.push({
        def,
        group: grp,
        glowMat: paperMat,
        worldPos: new THREE.Vector3(def.position.x, def.position.y + 0.04, def.position.z),
        collected: false,
      });
    }
  }

  public setCollectedIds(collectedIds: Set<string>): void {
    for (const e of this.entries) {
      e.collected = collectedIds.has(e.def.id);
      e.group.visible = !e.collected;
    }
  }

  public update(elapsed: number): void {
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (e.collected) continue;
      e.glowMat.emissiveIntensity = 0.24 + Math.sin(elapsed * 3.1 + i * 1.1) * 0.14;
    }
  }

  public appendInteractables(
    out: Interactable[],
    onCollectNote?: (noteId: string) => string | void
  ): void {
    for (const e of this.entries) {
      if (e.collected) continue;
      e.group.updateMatrixWorld(true);
      e.group.getWorldPosition(e.worldPos);
      e.worldPos.y += 0.04;
      const title = formatStoryText(e.def.title);
      out.push({
        id: e.def.id,
        label: `Read Note: ${title}`,
        range: 2.15,
        position: e.worldPos,
        targetObject: e.group,
        onInteract: () => {
          e.collected = true;
          e.group.visible = false;
          const res = onCollectNote?.(e.def.id);
          return typeof res === 'string' ? res : `New note: ${title}`;
        },
      });
    }
  }

  public dispose(): void {
    this.root.parent?.remove(this.root);
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTex) t.dispose();
  }
}

export class House2LoreNotesPropSet extends House1LoreNotesPropSet {
  constructor() {
    super(HOUSE2_LORE_NOTES, 'house2_lore_notes');
  }
}

export class House3LoreNotesPropSet extends House1LoreNotesPropSet {
  constructor() {
    super(HOUSE3_LORE_NOTES, 'house3_lore_notes');
  }
}

export class House4LoreNotesPropSet extends House1LoreNotesPropSet {
  constructor() {
    super(
      HOUSE4_LORE_NOTES.filter((n) => n.id !== 'note_h4_insurance'),
      'house4_lore_notes'
    );
  }
}
