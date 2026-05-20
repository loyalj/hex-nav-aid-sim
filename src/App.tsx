import { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { deserializeMapJSON, DEFAULT_WATER_TERRAIN_INDEX } from '@loyalj/hex-world';
import type { HexMap } from '@loyalj/hex-world';
import { initScene } from './scene/initScene';
import type { SceneApi } from './scene/initScene';
import type { WorkerRequest, WorkerResponse } from './scene/mapWorker';
import { useSimStore } from './store';
import InstrumentPanel, { PANEL_WIDTH, PANEL_HEIGHT_NARROW } from './components/InstrumentPanel';
import { useNarrow } from './hooks/useNarrow';

const DEFAULT_SEED = 42;

/** Pick `count` distinct random land hexes from the map. */
function pickLandHexes(map: HexMap, count: number) {
  const land: Array<{ col: number; row: number }> = [];
  map.forEach((col, row) => {
    if (map.getTerrain(col, row) !== DEFAULT_WATER_TERRAIN_INDEX) {
      land.push({ col, row });
    }
  });
  const result: Array<{ col: number; row: number }> = [];
  const used = new Set<number>();
  const attempts = land.length * 3;
  for (let i = 0; result.length < count && i < attempts; i++) {
    const idx = Math.floor(Math.random() * land.length);
    if (!used.has(idx)) { used.add(idx); result.push(land[idx]); }
  }
  return result;
}

/** After generating a new map, scatter all markers onto random land hexes. */
function placeMarkersOnLand(map: HexMap, api: SceneApi) {
  const hexes = pickLandHexes(map, 5); // aircraft, s1, s2, n1, n2
  if (hexes.length < 5) return;
  const [acHex, s1, s2, n1, n2] = hexes;
  const { x, z } = api.hexCenter(acHex.col, acHex.row);
  const store = useSimStore.getState();
  store.setAircraftPos(x, z);
  store.setAircraftHeading(Math.floor(Math.random() * 360));
  store.setStationPos('s1', s1.col, s1.row);
  store.setStationPos('s2', s2.col, s2.row);
  store.setNdbPos('n1', n1.col, n1.row);
  store.setNdbPos('n2', n2.col, n2.row);
}

export default function App() {
  const canvasRef  = useRef<HTMLDivElement>(null);
  const sceneRef   = useRef<SceneApi | null>(null);
  const workerRef  = useRef<Worker | null>(null);
  const heldKeys   = useRef<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [ready,   setReady]   = useState(false);
  const playing = useSimStore(s => s.playing);
  const theme   = useSimStore(s => s.theme);
  const narrow  = useNarrow();

  // --- Theme: sync CSS class + scene background ---
  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    const api = sceneRef.current;
    if (api) api.scene.background = new THREE.Color(theme === 'light' ? 0x607888 : 0x1a1a2e);
  }, [theme]);

  // --- Flight animation loop (M5) ---
  useEffect(() => {
    if (!playing || !ready) return;
    const api = sceneRef.current;
    if (!api) return;

    let rafId: number;
    let lastTime = performance.now();

    const step = () => {
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      const { aircraft, speed } = useSimStore.getState();
      const keys = heldKeys.current;
      if (keys.has('a')) useSimStore.getState().setAircraftHeading(aircraft.heading - 45 * dt);
      if (keys.has('d')) useSimStore.getState().setAircraftHeading(aircraft.heading + 45 * dt);
      if (keys.has('w')) useSimStore.getState().setSpeed(speed + 20 * dt);
      if (keys.has('s')) useSimStore.getState().setSpeed(speed - 20 * dt);

      const headingRad = (aircraft.heading * Math.PI) / 180;
      const dist = (speed / 60) * dt;
      const newX = aircraft.x + Math.sin(headingRad) * dist;
      const newZ = aircraft.z - Math.cos(headingRad) * dist;

      if (api.inWorldBounds(newX, newZ)) {
        useSimStore.getState().setAircraftPos(newX, newZ);
      } else {
        useSimStore.getState().pausePlaying();
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing, ready]);

  // --- Worker ---
  useEffect(() => {
    const worker = new Worker(new URL('./scene/mapWorker.ts', import.meta.url), { type: 'module' });
    worker.onerror = (e) => {
      console.error('[mapWorker] error:', e.message);
      setError(`Worker error: ${e.message}`);
      setLoading(false);
    };
    workerRef.current = worker;
    return () => { worker.terminate(); workerRef.current = null; };
  }, []);

  // --- Scene init ---
  useEffect(() => {
    if (!canvasRef.current) return;
    let disposed = false;
    initScene(canvasRef.current).then(api => {
      if (disposed) { api.dispose(); return; }
      sceneRef.current = api;
      const t = useSimStore.getState().theme;
      api.scene.background = new THREE.Color(t === 'light' ? 0x607888 : 0x1a1a2e);
      setReady(true);
    });
    return () => {
      disposed = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  // --- First map load once scene is ready ---
  useEffect(() => {
    if (!ready) return;
    requestMap(DEFAULT_SEED);
  }, [ready]);

  // --- Sync markers + overlay whenever relevant store state changes ---
  useEffect(() => {
    if (!ready) return;
    return useSimStore.subscribe((state) => {
      const api = sceneRef.current;
      if (!api) return;
      api.syncMarkers({ aircraft: state.aircraft, stations: state.stations, ndbs: state.ndbs, hdgBug: state.hdgBug });
      api.syncOverlay({ stations: state.stations, navRadios: state.navRadios });
    });
  }, [ready]);

  // --- Keyboard state tracking ---
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'Escape') sceneRef.current?.markers.setSelected(null);
      heldKeys.current.add(e.key.toLowerCase());
    };
    const onUp = (e: KeyboardEvent) => { heldKeys.current.delete(e.key.toLowerCase()); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup',   onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup',   onUp);
    };
  }, []);

  // --- Drag-to-move markers ---
  const dragTarget = useRef<{ id: string; startX: number; startY: number } | null>(null);
  const isDragging = useRef(false);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const api = sceneRef.current;
      if (!api) return;
      const hit = api.markers.pick(e.clientX, e.clientY, api.renderer.domElement, api.camera);
      if (hit) {
        const id = hit.kind === 'aircraft' ? 'aircraft' : hit.id;
        dragTarget.current = { id, startX: e.clientX, startY: e.clientY };
      } else {
        dragTarget.current = null;
      }
      isDragging.current = false;
    };

    const onMove = (e: MouseEvent) => {
      const dt = dragTarget.current;
      if (!dt) return;
      const api = sceneRef.current;
      if (!api) return;
      if (!isDragging.current) {
        const dx = e.clientX - dt.startX, dy = e.clientY - dt.startY;
        if (dx * dx + dy * dy < 16) return;   // 4px threshold before drag activates
        isDragging.current = true;
        api.markers.beginDrag(dt.id);
      }
      const pos = api.raycastToGround(e.clientX, e.clientY);
      if (pos) {
        api.markers.moveTo(dt.id, pos.x, pos.z);
        const state = useSimStore.getState();
        if (state.stations.some(s => s.id === dt.id)) {
          const hex = api.pickTerrain(e.clientX, e.clientY);
          if (hex) {
            const patchedStations = state.stations.map(s =>
              s.id === dt.id ? { ...s, col: hex.col, row: hex.row } : s
            );
            api.syncOverlay({ stations: patchedStations, navRadios: state.navRadios });
          }
        }
      }
    };

    const onUp = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const dt = dragTarget.current;
      const wasDragging = isDragging.current;
      dragTarget.current = null;
      isDragging.current = false;

      const api = sceneRef.current;
      if (!api) return;

      if (wasDragging && dt) {
        // End drag — snap to hex and commit to store
        api.markers.endDrag();
        const hex = api.pickTerrain(e.clientX, e.clientY);
        if (hex) {
          const store = useSimStore.getState();
          if (dt.id === 'aircraft') {
            const { x, z } = api.hexCenter(hex.col, hex.row);
            store.setAircraftPos(x, z);
          } else if (store.stations.some(s => s.id === dt.id)) {
            store.setStationPos(dt.id, hex.col, hex.row);
          } else {
            store.setNdbPos(dt.id, hex.col, hex.row);
          }
        } else {
          // Dropped off-map — revert visual to stored position
          api.syncMarkers(useSimStore.getState());
        }
      } else {
        // It was a click (no drag threshold crossed)
        const hit = dt
          ? api.markers.pick(e.clientX, e.clientY, api.renderer.domElement, api.camera)
          : null;
        if (hit) {
          api.markers.setSelected(hit.kind === 'aircraft' ? 'aircraft' : hit.id);
        } else if (dt) {
          // Clicked on a marker but released elsewhere — deselect
          api.markers.setSelected(null);
        } else {
          // Clicked empty space — deselect
          api.markers.setSelected(null);
        }
      }
    };

    el.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
    return () => {
      el.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
    };
  }, []);

  // --- Map request via worker ---
  function requestMap(seed: number) {
    const worker = workerRef.current;
    if (!worker) return;
    setLoading(true);

    const handler = (e: MessageEvent<WorkerResponse & { error?: string }>) => {
      worker.removeEventListener('message', handler);
      if (e.data.error) {
        setError(`Generation failed: ${e.data.error}`);
        setLoading(false);
        return;
      }
      const { map } = deserializeMapJSON(e.data.json);
      const api = sceneRef.current;
      if (api) {
        api.replaceMap(map);
        placeMarkersOnLand(map, api);
        const st = useSimStore.getState();
        api.syncMarkers(st);
        api.syncOverlay({ stations: st.stations, navRadios: st.navRadios });
        api.controls.snapTo(st.aircraft.x, st.aircraft.z);
      }
      setLoading(false);
    };
    worker.addEventListener('message', handler);
    worker.postMessage({ seed } satisfies WorkerRequest);
  }

  const handleNewMap = useCallback(() => {
    const seed = Math.floor(Math.random() * 0xffffffff);
    useSimStore.getState().setMapSeed(seed);
    requestMap(seed);
  }, []);

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative', overflow: 'hidden' }}>
      <div ref={canvasRef} style={{
        width:  narrow ? '100%'                           : `calc(100% - ${PANEL_WIDTH}px)`,
        height: narrow ? `calc(100% - ${PANEL_HEIGHT_NARROW}px)` : '100%',
      }} />

      {(loading || error) && (
        <div style={{
          position: 'absolute',
          top: 0, left: 0,
          right:  narrow ? 0          : PANEL_WIDTH,
          bottom: narrow ? PANEL_HEIGHT_NARROW : 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'var(--bg-loading)',
          color: error ? '#ff6060' : 'var(--text-loading)',
          fontFamily: 'Rajdhani, sans-serif',
          fontSize: error ? 16 : 22,
          letterSpacing: error ? 1 : 4,
          fontWeight: 600,
          padding: 32, textAlign: 'center',
        }}>
          {error ?? 'GENERATING MAP…'}
        </div>
      )}

      <InstrumentPanel onNewMap={handleNewMap} narrow={narrow} />
    </div>
  );
}
