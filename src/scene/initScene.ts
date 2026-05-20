import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  HexMap, ChunkManager, createLayout, POINTY_TOP,
  buildTerrainTextureArray, createTerrainMaterial,
  DEFAULT_TERRAIN_DESCRIPTORS, DEFAULT_TERRAIN_DEFINITIONS,
  DEFAULT_LIQUID_DESCRIPTORS, resolveLiquidMaterials, buildWaterTerrainSet,
  RtsCameraController, HexHashGrid,
  hexToWorld, offsetToHex, worldToHex, hexToOffset,
  pickHexFromMeshes, pickHex,
} from '@loyalj/hex-world';
import type { ScatterDefinition } from '@loyalj/hex-world';
import { MarkerSystem } from './markers';
import type { MarkerState } from './markers';
import { NavOverlaySystem } from './navOverlay';
import type { NavOverlayState } from './navOverlay';

const MAP_WIDTH   = 100;
const MAP_HEIGHT  = 100;
const CHUNK_SIZE  = 32;
const LOAD_RADIUS = 5;

export const ELEV_SCALE = 0.7;

const WATER_TERRAIN_SET = buildWaterTerrainSet(DEFAULT_TERRAIN_DEFINITIONS);
const isWaterTerrain = (t: number) => WATER_TERRAIN_SET.has(t);

export interface SceneApi {
  renderer:  THREE.WebGLRenderer;
  camera:    THREE.PerspectiveCamera;
  scene:     THREE.Scene;
  controls:  RtsCameraController;
  markers:   MarkerSystem;
  overlay:   NavOverlaySystem;
  get chunks(): ChunkManager;
  get map():    HexMap;
  replaceMap(newMap: HexMap): void;
  syncMarkers(state: MarkerState): void;
  syncOverlay(state: NavOverlayState): void;
  hexCenter(col: number, row: number): { x: number; z: number };
  cellSurfaceY(col: number, row: number): number;
  worldSurfaceY(x: number, z: number): number;
  pickTerrain(mouseX: number, mouseY: number): { col: number; row: number } | null;
  raycastToGround(mouseX: number, mouseY: number): { x: number; z: number } | null;
  inWorldBounds(x: number, z: number): boolean;
  centerCamera(): void;
  dispose(): void;
}

export async function initScene(container: HTMLElement): Promise<SceneApi> {
  // --- Renderer ---
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  container.appendChild(renderer.domElement);

  // --- Scene ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a2e);

  // --- Camera ---
  const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 600);

  // --- Lighting ---
  scene.add(new THREE.AmbientLight(0xd0e0ff, 0.5));
  const sun = new THREE.DirectionalLight(0xfff4d0, 1.4);
  sun.position.set(100, 120, 80);
  scene.add(sun);

  // --- Materials ---
  const terrainTex = await buildTerrainTextureArray(DEFAULT_TERRAIN_DESCRIPTORS);
  const terrainMaterial = createTerrainMaterial(terrainTex, {
    lightDir:   new THREE.Vector3(100, 120, 80),
    lightColor: new THREE.Color(0xfff4d0).multiplyScalar(0.7),
    ambient:    new THREE.Color(0xd0e0ff).multiplyScalar(0.45),
  });
  const liquidMaterials = new Map(DEFAULT_LIQUID_DESCRIPTORS.map(d => [d.id, resolveLiquidMaterials(d)]));

  // --- Layout ---
  const layout   = createLayout(POINTY_TOP, 1);
  const hashGrid = new HexHashGrid(1234);

  // --- Pine scatter ---
  const treeMat: THREE.Material = new THREE.MeshLambertMaterial({ color: 0x5e8c2a });
  const pines: ScatterDefinition = {
    id: 'pine', name: 'Pine Trees', layerIndex: 0,
    tiers: [
      [{ geometry: new THREE.ConeGeometry(0.42, 2.0, 7), material: treeMat, yOffset: 1.0 }],
      [{ geometry: new THREE.ConeGeometry(0.33, 1.5, 7), material: treeMat, yOffset: 0.75 }],
      [{ geometry: new THREE.ConeGeometry(0.24, 1.0, 7), material: treeMat, yOffset: 0.5 }],
    ],
  };

  // --- House scatter (layer 1, grassland only, settlement clusters) ---
  // Total height 1.0 = half the tallest pine tier (2.0 units)
  // Body: 0.55 tall, base translated to y=0; Roof: 0.45 tall pyramid on top
  function makeHouseGeometry(bodyCol: THREE.Color, roofCol: THREE.Color): THREE.BufferGeometry {
    const body = new THREE.BoxGeometry(0.347, 0.273, 0.347);
    body.translate(0, 0.136, 0); // base at y=0, top at y=0.273

    const roof = new THREE.CylinderGeometry(0, 0.257, 0.223, 4, 1);
    roof.rotateY(Math.PI / 4); // align pyramid corners with box corners
    roof.translate(0, 0.385, 0); // sits on top of body, tip at y=0.496

    // Bake per-part colors as vertex colors
    for (const [geo, col] of [[body, bodyCol], [roof, roofCol]] as const) {
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    return mergeGeometries([body, roof])!;
  }

  const houseMat = new THREE.MeshLambertMaterial({ vertexColors: true });

  const HOUSE_VARIANTS: [number, number][] = [
    [0xf5f0e8, 0xb85530], // off-white / terracotta
    [0xede8dc, 0x8a6040], // warm cream / brown
    [0xf0ebe0, 0x6a7a60], // pale / mossy slate
    [0xe8e4d8, 0x909090], // grey-white / charcoal
    [0xf2eed6, 0xa07050], // straw / clay
    [0xdedad0, 0x7a8870], // stone / sage
  ];

  const houseVariants = HOUSE_VARIANTS.map(([b, r]) => ({
    geometry: makeHouseGeometry(new THREE.Color(b), new THREE.Color(r)),
    material: houseMat,
    yOffset: 0,
  }));

  const GRASSLAND_INDEX = 0;

  const houses: ScatterDefinition = {
    id: 'house',
    name: 'Houses',
    layerIndex: 1,
    tiers: [houseVariants, houseVariants, houseVariants], // all 3 density tiers
    allowedTerrains: [GRASSLAND_INDEX],
    tiltStrength: 0,
    canSpawnAt(hmap, col, row) {
      // Reject cells with steep neighbours
      const elev = hmap.getElevation(col, row);
      for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        if (hmap.inBounds(col + dc, row + dr) &&
            Math.abs(hmap.getElevation(col + dc, row + dr) - elev) > 0.4) {
          return false;
        }
      }
      return true;
    },
  };

  // --- Map (empty until first replaceMap call) ---
  let map = new HexMap({ width: MAP_WIDTH, height: MAP_HEIGHT, featureLayerCount: 2 });

  function makeChunks(m: HexMap): ChunkManager {
    return new ChunkManager({
      map: m, layout, scene,
      material:            terrainMaterial,
      liquidMaterials,
      liquidDescriptors:   DEFAULT_LIQUID_DESCRIPTORS,
      terrainDefinitions:  DEFAULT_TERRAIN_DEFINITIONS,
      chunkSize:           CHUNK_SIZE,
      loadRadius:          LOAD_RADIUS,
      geometryOptions:     { colorMode: 'splat' },
      waterGeometryOptions: {},
      hashGrid,
      scatterDefinitions:  [pines, houses],
    });
  }
  let chunks = makeChunks(map);

  // --- Camera controller ---
  const mapCenter = hexToWorld(layout, offsetToHex(MAP_WIDTH / 2, MAP_HEIGHT / 2));
  const controls = new RtsCameraController({
    camera, domElement: renderer.domElement,
    initialTarget:   { x: mapCenter.x, z: mapCenter.z },
    initialDistance: 50,
    initialPitch:    45,
    minPitch: 20, maxPitch: 75,
    minDistance: 8, maxDistance: 150,
  });
  controls.snapTo(mapCenter.x, mapCenter.z);

  // --- Resize ---
  new ResizeObserver(() => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  }).observe(container);

  // --- Coordinate helpers (capture map by closure — updated by replaceMap) ---
  function hexCenter(col: number, row: number) {
    return hexToWorld(layout, offsetToHex(col, row));
  }
  function cellSurfaceY(col: number, row: number): number {
    if (!map.inBounds(col, row)) return 0;
    return (isWaterTerrain(map.getTerrain(col, row))
      ? map.getWaterSurface(col, row)
      : map.getElevation(col, row)) * ELEV_SCALE;
  }
  function worldSurfaceY(x: number, z: number): number {
    const { col, row } = hexToOffset(worldToHex(layout, x, z));
    return cellSurfaceY(col, row);
  }

  // --- Ground raycaster (for smooth drag — no hex snapping) ---
  const groundRaycaster = new THREE.Raycaster();
  const groundPlane     = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // --- Markers ---
  const markers = new MarkerSystem(scene, hexCenter, cellSurfaceY, worldSurfaceY);

  // --- Nav overlay (compass rings + radial lines) ---
  const overlay = new NavOverlaySystem(scene, hexCenter, cellSurfaceY);

  // --- Render loop ---
  let rafId = 0;
  let lastTime = performance.now();
  function animate() {
    rafId = requestAnimationFrame(animate);
    const now = performance.now();
    const dt  = (now - lastTime) / 1000;
    lastTime  = now;
    controls.update();
    chunks.update(camera, dt);
    renderer.render(scene, camera);
  }
  animate();

  // --- API ---
  const api: SceneApi = {
    renderer, camera, scene, controls, markers, overlay,
    get chunks() { return chunks; },
    get map()    { return map; },

    replaceMap(newMap: HexMap) {
      chunks.dispose();
      map    = newMap;
      chunks = makeChunks(newMap);
    },

    syncMarkers(state: MarkerState) {
      markers.sync(state);
    },

    syncOverlay(state: NavOverlayState) {
      overlay.sync(state);
    },

    hexCenter,
    cellSurfaceY,
    worldSurfaceY,

    pickTerrain(mouseX: number, mouseY: number) {
      return (
        pickHexFromMeshes(mouseX, mouseY, renderer.domElement, camera, layout, map, chunks.terrainMeshes)
        ?? pickHex(mouseX, mouseY, renderer.domElement, camera, layout, map, 0)
      );
    },

    raycastToGround(mouseX: number, mouseY: number) {
      const rect = renderer.domElement.getBoundingClientRect();
      groundRaycaster.setFromCamera(
        new THREE.Vector2(
          ((mouseX - rect.left) / rect.width)  *  2 - 1,
          ((mouseY - rect.top)  / rect.height) * -2 + 1,
        ),
        camera,
      );
      const hits = groundRaycaster.intersectObjects(chunks.terrainMeshes, false);
      if (hits.length > 0) { const p = hits[0].point; return { x: p.x, z: p.z }; }
      const pt = new THREE.Vector3();
      return groundRaycaster.ray.intersectPlane(groundPlane, pt) ? { x: pt.x, z: pt.z } : null;
    },

    inWorldBounds(x: number, z: number): boolean {
      const { col, row } = hexToOffset(worldToHex(layout, x, z));
      return map.inBounds(col, row);
    },

    centerCamera() {
      controls.snapTo(mapCenter.x, mapCenter.z);
    },

    dispose() {
      cancelAnimationFrame(rafId);
      markers.dispose();
      overlay.dispose();
      chunks.dispose();
      controls.dispose();
      renderer.domElement.remove();
      renderer.dispose();
    },
  };

  return api;
}
