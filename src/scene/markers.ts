import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Flat hexagonal ring geometry lying in the XZ plane. Pointy-top to match terrain. */
function hexRingGeometry(outerR: number, innerR: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 6; i++) {
    const a = (i * Math.PI * 2) / 6 - Math.PI / 2; // pointy-top: first vertex at -Y (north)
    i === 0 ? shape.moveTo(outerR * Math.cos(a), outerR * Math.sin(a))
            : shape.lineTo(outerR * Math.cos(a), outerR * Math.sin(a));
  }
  const hole = new THREE.Path();
  for (let i = 0; i <= 6; i++) {
    const a = (i * Math.PI * 2) / 6 - Math.PI / 2;
    i === 0 ? hole.moveTo(innerR * Math.cos(a), innerR * Math.sin(a))
            : hole.lineTo(innerR * Math.cos(a), innerR * Math.sin(a));
  }
  shape.holes.push(hole);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2); // lay flat in XZ plane
  return geo;
}

const NAV1_COLOR = 0x4a9eff;
const NAV2_COLOR = 0xff8833;
const NDB_COLOR  = 0xffaa22;

function makeNdbNameSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 192; canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffaa22';
  ctx.font = 'bold 40px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 96, 32);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 4;
  sprite.scale.set(3.0, 1.0, 1);
  return sprite;
}

function makeCompassLabelSprite(text: string, cardinal: boolean): THREE.Sprite {
  const w = cardinal ? 64 : 56;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = cardinal ? '#ffcc88' : '#ff8833';
  ctx.font = `bold ${cardinal ? 28 : 22}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, 32);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  const scale = cardinal ? 0.85 : 0.65;
  sprite.scale.set(scale, scale, 1);
  sprite.renderOrder = 3;
  return sprite;
}


export const STATION_LIFT    = 0.15;  // pole base clearance above terrain
export const VOR_POLE_HEIGHT = 3.5;   // VOR station pole height
export const NDB_POLE_HEIGHT = VOR_POLE_HEIGHT / 2;  // NDB pin is half the VOR pole
export const AIRCRAFT_LIFT   = 4.0;   // aircraft flies visibly above terrain; nav math is XZ-only

export interface MarkerState {
  aircraft: { x: number; z: number; heading: number };
  stations: Array<{ id: string; col: number; row: number }>;
  ndbs:     Array<{ id: string; col: number; row: number; name: string }>;
  hdgBug:   number;
}

export type PickResult =
  | { kind: 'aircraft' }
  | { kind: 'station'; id: string }
  | { kind: 'ndb';     id: string };

export class MarkerSystem {
  private readonly scene:         THREE.Scene;
  private readonly hexCenter:     (col: number, row: number) => { x: number; z: number };
  private readonly cellSurfaceY:  (col: number, row: number) => number;
  private readonly worldSurfaceY: (x: number,   z: number)   => number;

  // Aircraft is a group so all parts rotate together
  private aircraftGroup!:    THREE.Group;
  private aircraftMesh!:     THREE.Mesh;        // satisfies type; not used post-GLB load
  private aircraftMeshes:    THREE.Mesh[] = []; // all descendant meshes from GLB
  private altitudePole!:     THREE.Mesh;
  private aircraftBaseRing!: THREE.Mesh;        // always-on ring at aircraft base
  private hdgBugGroup!:      THREE.Group;       // compass ring, ticks, labels (world-fixed)
  private hdgBugNeedle!:     THREE.Group;       // just the needle — rotates to hdgBug
  private ring!:             THREE.Mesh;        // selection ring for stations / NDBs only

  private readonly stationMeshes = new Map<string, THREE.Mesh>();   // octahedra
  private readonly stationExtras = new Map<string, THREE.Mesh[]>(); // [pole, groundRing]
  private readonly ndbMeshes     = new Map<string, THREE.Mesh>();        // spheres
  private readonly ndbExtras     = new Map<string, THREE.Object3D[]>(); // [dotRing]

  private selectedId:    string | null = null;
  private dragId:        string | null = null;
  private smoothSurfaceY: number | null = null;  // lerped terrain Y under aircraft
  private prevSyncMs:     number = 0;
  private readonly raycaster = new THREE.Raycaster();

  constructor(
    scene:         THREE.Scene,
    hexCenter:     (col: number, row: number) => { x: number; z: number },
    cellSurfaceY:  (col: number, row: number) => number,
    worldSurfaceY: (x: number,   z: number)   => number,
  ) {
    this.scene         = scene;
    this.hexCenter     = hexCenter;
    this.cellSurfaceY  = cellSurfaceY;
    this.worldSurfaceY = worldSurfaceY;
    this.buildBase();
  }

  private buildBase() {
    // Aircraft group — all parts rotate with heading
    this.aircraftGroup = new THREE.Group();

    // Invisible dummy satisfies the typed field before the async GLB resolves
    this.aircraftMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.01, 0.01, 0.01),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.aircraftGroup.add(this.aircraftMesh);

    new GLTFLoader().load(`${import.meta.env.BASE_URL}low_poly_airplane.glb`, (gltf) => {
      const model = gltf.scene;
      model.scale.setScalar(0.042);
      model.rotation.y = Math.PI;   // flip to face −Z (north)

      model.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return;
        // Clone so we don't mutate the shared GLB asset material
        child.material = (child.material as THREE.MeshStandardMaterial).clone();
        const mat = child.material as THREE.MeshStandardMaterial;
        // Force into the transparent render pass — Three.js renders opaque pass
        // first (before transparent), so a default-opaque GLB always draws under
        // transparent overlays regardless of renderOrder. transparent:true + opacity:1
        // keeps full opacity while moving into the transparent pass where renderOrder
        // is honoured relative to the nav rings (order 2) and needle (order 4).
        mat.transparent = true;
        mat.opacity = 1.0;
        child.userData = {
          kind: 'aircraft', id: 'aircraft',
          origEmissive:          mat.emissive?.clone() ?? null,
          origEmissiveIntensity: mat.emissiveIntensity ?? 1,
        };
        child.renderOrder = 5;
        this.aircraftMeshes.push(child);
      });

      this.aircraftGroup.add(model);
    });

    this.scene.add(this.aircraftGroup);

    // Altitude pole — thin cylinder from aircraft down to terrain
    this.altitudePole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, AIRCRAFT_LIFT, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    this.altitudePole.renderOrder = 1;
    this.scene.add(this.altitudePole);

    // Always-on base ring under the aircraft
    const baseRingGeo = new THREE.TorusGeometry(1.8, 0.06, 6, 36);
    baseRingGeo.rotateX(Math.PI / 2);
    this.aircraftBaseRing = new THREE.Mesh(
      baseRingGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    this.aircraftBaseRing.renderOrder = 2;
    this.scene.add(this.aircraftBaseRing);

    // Heading bug compass ring + ticks + labels (world-fixed) + rotating needle
    this.hdgBugGroup = new THREE.Group();
    this.scene.add(this.hdgBugGroup);

    const HDG_R  = 4.2;
    const hdgMat = new THREE.MeshBasicMaterial({
      color: 0xff8833, transparent: true, opacity: 0.65,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });

    // Compass circle ring
    const hdgCircleGeo = new THREE.RingGeometry(HDG_R - 0.14, HDG_R, 64);
    hdgCircleGeo.rotateX(-Math.PI / 2);
    const hdgCircle = new THREE.Mesh(hdgCircleGeo, hdgMat);
    hdgCircle.renderOrder = 2;
    this.hdgBugGroup.add(hdgCircle);

    // Tick marks every 10°; major (longer) every 30°
    const tickMat = hdgMat.clone();
    tickMat.opacity = 0.85;
    for (let deg = 0; deg < 360; deg += 10) {
      const major   = deg % 30 === 0;
      const tickLen = major ? 0.55 : 0.28;
      const geo     = new THREE.BoxGeometry(major ? 0.09 : 0.055, 0.04, tickLen);
      const θ       = (deg * Math.PI) / 180;
      const tick    = new THREE.Mesh(geo, tickMat);
      tick.position.set(Math.sin(θ) * HDG_R, 0, -Math.cos(θ) * HDG_R);
      tick.rotation.y = -θ;
      tick.renderOrder = 2;
      this.hdgBugGroup.add(tick);
    }

    // Labels at 30° intervals (HSI-style abbreviated degrees + cardinals)
    const LABEL_R   = HDG_R + 0.8;
    const labelDefs: Array<[number, string]> = [
      [0, 'N'], [30, '3'], [60, '6'],   [90, 'E'],
      [120, '12'], [150, '15'], [180, 'S'], [210, '21'],
      [240, '24'], [270, 'W'], [300, '30'], [330, '33'],
    ];
    for (const [deg, text] of labelDefs) {
      const cardinal = ['N','E','S','W'].includes(text);
      const sprite   = makeCompassLabelSprite(text, cardinal);
      const θ        = (deg * Math.PI) / 180;
      sprite.position.set(Math.sin(θ) * LABEL_R, 0.2, -Math.cos(θ) * LABEL_R);
      this.hdgBugGroup.add(sprite);
    }

    // Needle sub-group — only this part rotates to hdgBug
    this.hdgBugNeedle = new THREE.Group();
    this.hdgBugGroup.add(this.hdgBugNeedle);

    const needleLen = HDG_R - 0.2;
    const needleGeo = new THREE.BoxGeometry(0.1, 0.05, needleLen);
    needleGeo.translate(0, 0, -needleLen / 2);
    const needle = new THREE.Mesh(needleGeo, hdgMat.clone());
    needle.renderOrder = 4;
    this.hdgBugNeedle.add(needle);

    // Heading bug — rectangular crossbar at the ring edge
    const bugGeo = new THREE.BoxGeometry(0.52, 0.1, 0.28);
    bugGeo.translate(0, 0, -HDG_R);
    const bug = new THREE.Mesh(bugGeo, hdgMat.clone());
    bug.renderOrder = 4;
    this.hdgBugNeedle.add(bug);

    // Selection ring — for stations / NDBs only (not used for aircraft)
    const ringGeo = new THREE.TorusGeometry(1.1, 0.08, 6, 36);
    ringGeo.rotateX(Math.PI / 2);
    this.ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.ring.renderOrder = 2;
    this.ring.visible = false;
    this.scene.add(this.ring);
  }

  private makeStation(id: string, index: number): THREE.Mesh {
    const color = index === 0 ? NAV1_COLOR : NAV2_COLOR;
    const threeColor = new THREE.Color(color);

    // Octahedron on top of pole (main pickable mesh)
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.9),
      new THREE.MeshStandardMaterial({
        color,
        emissive: threeColor.clone().multiplyScalar(0.3),
        metalness: 0.5, roughness: 0.45,
      }),
    );
    mesh.userData = { kind: 'station', id };
    this.scene.add(mesh);

    // Pole — non-pickable (no kind in userData)
    const poleMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.1, VOR_POLE_HEIGHT, 6),
      new THREE.MeshStandardMaterial({
        color: threeColor.clone().multiplyScalar(0.6),
        metalness: 0.7, roughness: 0.4,
      }),
    );
    this.scene.add(poleMesh);

    // Ground glow ring — hexagon shape, non-pickable
    const ringMesh = new THREE.Mesh(
      hexRingGeometry(2.1, 1.3),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.38, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    ringMesh.renderOrder = 2;
    this.scene.add(ringMesh);

    this.stationExtras.set(id, [poleMesh, ringMesh]);
    return mesh;
  }

  private makeNdb(id: string, name: string): THREE.Mesh {
    // Sphere — main pickable mesh, brighter emissive to read as a solid glowing dot
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 12, 10),
      new THREE.MeshStandardMaterial({
        color:    NDB_COLOR,
        emissive: new THREE.Color(NDB_COLOR).multiplyScalar(0.55),
        metalness: 0.0, roughness: 0.5,
      }),
    );
    mesh.userData = { kind: 'ndb', id };
    this.scene.add(mesh);

    // Thin circular ring (NDB chart symbol style — circle, not hex)
    const circleRingGeo = new THREE.RingGeometry(1.55, 1.95, 64);
    circleRingGeo.rotateX(-Math.PI / 2);
    const solidRing = new THREE.Mesh(
      circleRingGeo,
      new THREE.MeshBasicMaterial({
        color: NDB_COLOR, transparent: true, opacity: 0.55,
        depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    solidRing.renderOrder = 2;
    this.scene.add(solidRing);

    // Two dot rings fading outward: [radius, dotCount, pointSize, opacity]
    const ringDefs: [number, number, number, number][] = [
      [2.7, 14, 0.55, 0.85],
      [3.8, 20, 0.36, 0.45],
    ];

    const dotObjects: THREE.Points[] = ringDefs.map(([radius, count, size, opacity]) => {
      const positions: number[] = [];
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        positions.push(radius * Math.cos(a), 0, radius * Math.sin(a));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ffaa22';
      ctx.beginPath();
      ctx.arc(16, 16, 13, 0, Math.PI * 2);
      ctx.fill();

      const pts = new THREE.Points(geo, new THREE.PointsMaterial({
        color: NDB_COLOR, size, map: new THREE.CanvasTexture(c),
        transparent: true, opacity, alphaTest: 0.4,
        sizeAttenuation: true, depthTest: false,
      }));
      pts.renderOrder = 2;
      this.scene.add(pts);
      return pts;
    });

    // Pin — half the height of a VOR pole, same tapered style
    const poleMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.09, NDB_POLE_HEIGHT, 6),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(NDB_COLOR).multiplyScalar(0.6),
        metalness: 0.7, roughness: 0.4,
      }),
    );
    this.scene.add(poleMesh);

    const nameSprite = makeNdbNameSprite(name);
    this.scene.add(nameSprite);

    // extras layout: [pole, solidRing, ...dotRings, nameSprite]
    this.ndbExtras.set(id, [poleMesh, solidRing, ...dotObjects, nameSprite]);
    return mesh;
  }

  /** Call whenever aircraft / station / NDB state changes. */
  sync(state: MarkerState) {
    state.stations.forEach((st, i) => {
      if (!this.stationMeshes.has(st.id)) {
        this.stationMeshes.set(st.id, this.makeStation(st.id, i));
      }
      if (this.dragId === st.id) return;
      const { x, z } = this.hexCenter(st.col, st.row);
      const surfY    = this.cellSurfaceY(st.col, st.row);
      this.stationMeshes.get(st.id)!.position.set(x, surfY + STATION_LIFT + VOR_POLE_HEIGHT, z);
      const extras = this.stationExtras.get(st.id);
      if (extras) {
        const [pole, groundRing] = extras;
        pole.position.set(x, surfY + STATION_LIFT + VOR_POLE_HEIGHT / 2, z);
        groundRing.position.set(x, surfY + 0.06, z);
      }
    });

    state.ndbs.forEach(ndb => {
      if (!this.ndbMeshes.has(ndb.id)) {
        this.ndbMeshes.set(ndb.id, this.makeNdb(ndb.id, ndb.name));
      }
      if (this.dragId === ndb.id) return;
      const { x, z } = this.hexCenter(ndb.col, ndb.row);
      const surfY    = this.cellSurfaceY(ndb.col, ndb.row);
      this.ndbMeshes.get(ndb.id)!.position.set(x, surfY + STATION_LIFT + NDB_POLE_HEIGHT, z);
      const extras = this.ndbExtras.get(ndb.id);
      if (extras) {
        // extras[0] = pole, extras[1..n-2] = rings, extras[n-1] = name sprite
        extras[0].position.set(x, surfY + STATION_LIFT + NDB_POLE_HEIGHT / 2, z);
        for (let i = 1; i < extras.length - 1; i++) {
          extras[i].position.set(x, surfY + 0.06, z);
        }
        extras[extras.length - 1].position.set(x + 1.6, surfY + 1.8, z - 1.6);
      }
    });

    if (this.dragId !== 'aircraft') {
      const { x, z, heading } = state.aircraft;
      const targetSurfaceY = this.worldSurfaceY(x, z);

      // Lerp terrain Y at a fixed rate so elevation changes are smooth.
      // Constant speed means large cliffs take proportionally longer — the
      // plane won't snap through a cliff face; it descends steadily.
      const now = performance.now();
      const dt  = this.prevSyncMs > 0 ? Math.min((now - this.prevSyncMs) / 1000, 0.1) : 0;
      this.prevSyncMs = now;

      if (this.smoothSurfaceY === null) {
        this.smoothSurfaceY = targetSurfaceY;
      } else {
        const diff    = targetSurfaceY - this.smoothSurfaceY;
        const maxStep = 4 * dt;   // 4 world-units per second
        this.smoothSurfaceY += Math.abs(diff) <= maxStep
          ? diff
          : Math.sign(diff) * maxStep;
      }

      this.aircraftGroup.position.set(x, this.smoothSurfaceY + AIRCRAFT_LIFT, z);
      this.aircraftGroup.rotation.y = -(heading * Math.PI) / 180;
      this.altitudePole.position.set(x, this.smoothSurfaceY + AIRCRAFT_LIFT / 2, z);
    }

    // Decorators follow aircraftGroup (works during drag and normal sync alike)
    const ap   = this.aircraftGroup.position;
    const decY = ap.y - AIRCRAFT_LIFT + 0.08;
    this.aircraftBaseRing.position.set(ap.x, decY, ap.z);
    this.hdgBugGroup.position.set(ap.x, decY, ap.z);
    this.hdgBugNeedle.rotation.y = -(state.hdgBug * Math.PI) / 180;

    this.refreshRing();
  }

  /** Begin dragging a marker — prevents sync() from overriding its position. */
  beginDrag(id: string) {
    this.dragId = id;
    this.setSelected(id);
  }

  /** Move the dragged marker to an arbitrary world XZ (snaps Y to terrain). */
  moveTo(id: string, x: number, z: number) {
    const surfY = this.worldSurfaceY(x, z);
    if (id === 'aircraft') {
      this.aircraftGroup.position.set(x, surfY + AIRCRAFT_LIFT, z);
      this.altitudePole.position.set(x, surfY + AIRCRAFT_LIFT / 2, z);
      const decY = surfY + 0.08;
      this.aircraftBaseRing.position.set(x, decY, z);
      this.hdgBugGroup.position.set(x, decY, z);
    } else if (this.stationMeshes.has(id)) {
      this.stationMeshes.get(id)!.position.set(x, surfY + STATION_LIFT + VOR_POLE_HEIGHT, z);
      const extras = this.stationExtras.get(id);
      if (extras) {
        extras[0].position.set(x, surfY + STATION_LIFT + VOR_POLE_HEIGHT / 2, z);
        extras[1].position.set(x, surfY + 0.06, z);
      }
    } else if (this.ndbMeshes.has(id)) {
      this.ndbMeshes.get(id)!.position.set(x, surfY + STATION_LIFT + NDB_POLE_HEIGHT, z);
      const extras = this.ndbExtras.get(id);
      if (extras) {
        extras[0].position.set(x, surfY + STATION_LIFT + NDB_POLE_HEIGHT / 2, z);
        for (let i = 1; i < extras.length - 1; i++) {
          extras[i].position.set(x, surfY + 0.06, z);
        }
        extras[extras.length - 1].position.set(x + 1.6, surfY + 1.8, z - 1.6);
      }
    }
    this.refreshRing();
  }

  /** End drag — re-enables sync() for this marker. */
  endDrag() {
    this.dragId = null;
  }

  /** Raycast against all pickable marker meshes. Returns the closest hit, or null. */
  pick(mouseX: number, mouseY: number, domElement: HTMLElement, camera: THREE.Camera): PickResult | null {
    const rect = domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new THREE.Vector2(
        ((mouseX - rect.left) / rect.width)  *  2 - 1,
        ((mouseY - rect.top)  / rect.height) * -2 + 1,
      ),
      camera,
    );

    const targets: THREE.Mesh[] = [
      ...this.aircraftMeshes,
      ...this.stationMeshes.values(),
      ...this.ndbMeshes.values(),
    ];
    const hits = this.raycaster.intersectObjects(targets, false);
    if (!hits.length) return null;
    const { kind, id } = hits[0].object.userData as { kind: string; id: string };
    if (kind === 'aircraft') return { kind: 'aircraft' };
    if (kind === 'station')  return { kind: 'station', id };
    if (kind === 'ndb')      return { kind: 'ndb', id };
    return null;
  }

  setSelected(id: string | null) {
    // Reset emissive on all meshes
    const all: THREE.Mesh[] = [
      ...this.aircraftMeshes,
      ...this.stationMeshes.values(),
      ...this.ndbMeshes.values(),
    ];
    all.forEach(m => {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!mat.emissive) return;
      if (m.userData.origEmissive !== undefined) {
        mat.emissive.copy(m.userData.origEmissive);
        mat.emissiveIntensity = m.userData.origEmissiveIntensity;
      } else {
        mat.emissive.set(new THREE.Color(mat.color).multiplyScalar(0.25));
        mat.emissiveIntensity = 1;
      }
    });

    this.selectedId = id;

    if (id) {
      const meshes: THREE.Mesh[] =
        id === 'aircraft'
          ? this.aircraftMeshes
          : [this.getMeshById(id)].filter(Boolean) as THREE.Mesh[];

      meshes.forEach(m => {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (!mat.emissive) return;
        mat.emissive.set(0xffffff);
        mat.emissiveIntensity = 0.45;
      });
    }
    this.refreshRing();
  }

  getSelectedId() { return this.selectedId; }

  private refreshRing() {
    // Aircraft has its own always-on base ring; selection ring is for stations/NDBs only
    if (!this.selectedId || this.selectedId === 'aircraft') {
      this.ring.visible = false;
      return;
    }

    const mesh = this.getMeshById(this.selectedId);
    if (!mesh) { this.ring.visible = false; return; }
    // Ring at the marker's main mesh position (octahedron or sphere level)
    this.ring.position.copy(mesh.position);
    this.ring.visible = true;
  }

  private getMeshById(id: string): THREE.Mesh | null {
    if (id === 'aircraft') return this.aircraftMesh;
    return this.stationMeshes.get(id) ?? this.ndbMeshes.get(id) ?? null;
  }

  dispose() {
    // Aircraft group
    this.aircraftGroup.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) mat.forEach(m => m.dispose());
      else (mat as THREE.Material).dispose();
    });
    this.scene.remove(this.aircraftGroup);

    // Altitude pole + selection ring + base ring
    [this.altitudePole, this.ring, this.aircraftBaseRing].forEach(m => {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });

    // Heading bug group
    this.hdgBugGroup.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
    this.scene.remove(this.hdgBugGroup);

    // Stations
    this.stationMeshes.forEach(m => {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.stationExtras.forEach(extras => extras.forEach(m => {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }));

    // NDBs
    this.ndbMeshes.forEach(m => {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.ndbExtras.forEach(extras => extras.forEach(obj => {
      this.scene.remove(obj);
      if (obj instanceof THREE.Points) {
        obj.geometry.dispose();
        const mat = obj.material as THREE.PointsMaterial;
        mat.map?.dispose();
        mat.dispose();
      } else if (obj instanceof THREE.Sprite) {
        const mat = obj.material as THREE.SpriteMaterial;
        mat.map?.dispose();
        mat.dispose();
      } else if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    }));

    this.stationMeshes.clear();
    this.stationExtras.clear();
    this.ndbMeshes.clear();
    this.ndbExtras.clear();
    this.selectedId = null;
  }
}
