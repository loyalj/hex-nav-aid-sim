import { HexMap, generateMap, serializeMapJSON } from '@loyalj/hex-world';

export interface WorkerRequest {
  seed: number;
}

export interface WorkerResponse {
  json: string;
}

// splitmix32 — deterministic, seed-independent stream from map seed
function makePrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let x = (s ^ (s >>> 16)) >>> 0;
    x = (Math.imul(x, 0x45d9f3b)) >>> 0;
    x = (x ^ (x >>> 16)) >>> 0;
    x = (Math.imul(x, 0x45d9f3b)) >>> 0;
    return ((x ^ (x >>> 16)) >>> 0) / 0x100000000;
  };
}

const GRASSLAND = 0;
const SETTLEMENT_COUNT = 10;
const SETTLEMENT_RADIUS = 5;

function placeSettlements(map: HexMap, seed: number) {
  const rng = makePrng(seed ^ 0xdeadbeef);

  // Pick settlement centres on grassland tiles
  const centers: Array<{ col: number; row: number }> = [];
  for (let attempts = 0; centers.length < SETTLEMENT_COUNT && attempts < 2000; attempts++) {
    const col = Math.floor(rng() * map.width);
    const row = Math.floor(rng() * map.height);
    if (map.inBounds(col, row) && map.getTerrain(col, row) === GRASSLAND) {
      centers.push({ col, row });
    }
  }

  // Write settlement density into feature layer 1
  for (let row = 0; row < map.height; row++) {
    for (let col = 0; col < map.width; col++) {
      let minDist = Infinity;
      for (const c of centers) {
        const d = Math.sqrt((col - c.col) ** 2 + (row - c.row) ** 2);
        if (d < minDist) minDist = d;
      }
      let level = 0;
      if      (minDist < SETTLEMENT_RADIUS * 0.3) level = 3; // dense core
      else if (minDist < SETTLEMENT_RADIUS * 0.6) level = 2; // mid ring
      else if (minDist < SETTLEMENT_RADIUS)        level = 1; // sparse fringe
      if (level > 0) map.setFeatureLevel(col, row, 1, level);
    }
  }
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  try {
    const { seed } = e.data;
    const map = new HexMap({ width: 100, height: 100, featureLayerCount: 2 });
    generateMap(map, {
      landPercentage: 55,
      rivers:         { riverPercentage: 12 },
    }, seed);
    placeSettlements(map, seed);
    const json = serializeMapJSON(map);
    self.postMessage({ json } satisfies WorkerResponse);
  } catch (err) {
    self.postMessage({ error: String(err) });
  }
};

self.onerror = (e) => {
  console.error('[mapWorker] uncaught error:', e);
};
