import * as THREE from 'three';

const NAV1_COLOR = 0x4a9eff;
const NAV2_COLOR = 0xff8833;

const RING_R    = 8.5;         // compass ring radius in world units
const LINE_LEN  = 70;          // radial line half-length each side of VOR
const SPRITE_R  = RING_R - 2.5; // cardinal label distance from centre

export interface NavOverlayState {
  stations:  Array<{ id: string; col: number; row: number; name: string }>;
  navRadios: Array<{ id: 'nav1' | 'nav2'; stationId: string; obs: number }>;
}

// --- sprite helpers ---------------------------------------------------------

function makeSprite(text: string, color: number, canvasW: number, canvasH: number, fontSize: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = canvasW; canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
  ctx.font = `bold ${fontSize}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvasW / 2, canvasH / 2);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 4;
  return sprite;
}

// --- tick geometry ----------------------------------------------------------

function makeTickGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 0; i < 36; i++) {
    const deg = i * 10;
    const rad = (deg * Math.PI) / 180;
    const isCardinal = deg % 90 === 0;
    const isMajor    = deg % 30 === 0;
    const inner = isCardinal ? RING_R - 1.5 : isMajor ? RING_R - 0.9 : RING_R - 0.45;
    const outer = RING_R + 0.15;
    const sin = Math.sin(rad), cos = Math.cos(rad);
    positions.push(inner * sin, 0, -inner * cos);
    positions.push(outer * sin, 0, -outer * cos);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

// Cardinal directions (north = −Z)
const CARDINALS = [
  { label: 'N', dx:  0, dz: -1 },
  { label: 'E', dx:  1, dz:  0 },
  { label: 'S', dx:  0, dz:  1 },
  { label: 'W', dx: -1, dz:  0 },
];

// --- main class -------------------------------------------------------------

export class NavOverlaySystem {
  private readonly scene:        THREE.Scene;
  private readonly hexCenter:    (col: number, row: number) => { x: number; z: number };
  private readonly cellSurfaceY: (col: number, row: number) => number;

  private readonly ringMeshes  = new Map<string, THREE.Mesh>();
  private readonly ringTicks   = new Map<string, THREE.LineSegments>();
  private readonly ringLabels  = new Map<string, THREE.Sprite[]>(); // N/E/S/W
  private readonly ringNames   = new Map<string, THREE.Sprite>();   // station name
  private readonly radialLines = new Map<string, THREE.Mesh>();

  constructor(
    scene:        THREE.Scene,
    hexCenter:    (col: number, row: number) => { x: number; z: number },
    cellSurfaceY: (col: number, row: number) => number,
  ) {
    this.scene        = scene;
    this.hexCenter    = hexCenter;
    this.cellSurfaceY = cellSurfaceY;
  }

  private buildCompassRing(id: string, index: number, name: string) {
    const color = index === 0 ? NAV1_COLOR : NAV2_COLOR;

    // Ring outline
    const ringGeo = new THREE.RingGeometry(RING_R - 0.14, RING_R + 0.14, 80);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthTest: false, depthWrite: false }),
    );
    ring.renderOrder = 3;
    this.scene.add(ring);
    this.ringMeshes.set(id, ring);

    // Tick marks — fully opaque, always on top
    const ticks = new THREE.LineSegments(
      makeTickGeometry(),
      new THREE.LineBasicMaterial({ color, depthTest: false }),
    );
    ticks.renderOrder = 3;
    this.scene.add(ticks);
    this.ringTicks.set(id, ticks);

    // N/E/S/W cardinal sprites
    const sprites = CARDINALS.map(c => {
      const col = c.label === 'N' ? 0xff6060 : color;
      const sprite = makeSprite(c.label, col, 128, 128, 72);
      sprite.scale.set(2.2, 2.2, 1);
      sprite.userData = { dx: c.dx * SPRITE_R, dz: c.dz * SPRITE_R };
      this.scene.add(sprite);
      return sprite;
    });
    this.ringLabels.set(id, sprites);

    // Station name sprite — centred inside the ring, slightly north of centre
    const nameSprite = makeSprite(name, color, 256, 80, 52);
    nameSprite.scale.set(4.5, 1.4, 1);
    this.scene.add(nameSprite);
    this.ringNames.set(id, nameSprite);
  }

  private buildRadialLine(radioId: string): THREE.Mesh {
    const color = radioId === 'nav1' ? NAV1_COLOR : NAV2_COLOR;
    const geo = new THREE.PlaneGeometry(0.24, LINE_LEN * 2);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthTest: false, depthWrite: false }),
    );
    mesh.renderOrder = 3;
    this.scene.add(mesh);
    return mesh;
  }

  sync(state: NavOverlayState) {
    // Compass rings
    state.stations.forEach((st, i) => {
      if (!this.ringMeshes.has(st.id)) this.buildCompassRing(st.id, i, st.name);

      const { x, z } = this.hexCenter(st.col, st.row);
      const y = this.cellSurfaceY(st.col, st.row) + 0.12;

      this.ringMeshes.get(st.id)!.position.set(x, y, z);
      this.ringTicks.get(st.id)!.position.set(x, y, z);

      this.ringLabels.get(st.id)!.forEach(sprite => {
        const { dx, dz } = sprite.userData;
        sprite.position.set(x + dx, y + 1.2, z + dz);
      });

      // Name in the NE quadrant — clear of the N/E cardinal labels and the VOR marker
      this.ringNames.get(st.id)!.position.set(x + RING_R * 0.52, y + 1.6, z - RING_R * 0.52);
    });

    // OBS radial lines
    state.navRadios.forEach(radio => {
      if (!this.radialLines.has(radio.id)) {
        this.radialLines.set(radio.id, this.buildRadialLine(radio.id));
      }
      const mesh = this.radialLines.get(radio.id)!;
      const station = state.stations.find(s => s.id === radio.stationId);
      if (station) {
        const { x, z } = this.hexCenter(station.col, station.row);
        const surfY = this.cellSurfaceY(station.col, station.row);
        mesh.position.set(x, surfY + 1.3, z);
        mesh.rotation.y = -(radio.obs * Math.PI) / 180;
        mesh.visible = true;
      } else {
        mesh.visible = false;
      }
    });
  }

  dispose() {
    const disposeMesh = (m: THREE.Mesh | THREE.LineSegments) => {
      this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose();
    };
    const disposeSprite = (s: THREE.Sprite) => {
      this.scene.remove(s); (s.material as THREE.SpriteMaterial).map?.dispose(); s.material.dispose();
    };
    this.ringMeshes.forEach(disposeMesh);
    this.ringTicks.forEach(disposeMesh);
    this.ringLabels.forEach(sprites => sprites.forEach(disposeSprite));
    this.ringNames.forEach(disposeSprite);
    this.radialLines.forEach(disposeMesh);
    this.ringMeshes.clear(); this.ringTicks.clear();
    this.ringLabels.clear(); this.ringNames.clear();
    this.radialLines.clear();
  }
}
