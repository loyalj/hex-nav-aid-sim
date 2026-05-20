import { create } from 'zustand';

export interface Station {
  id:   string;
  col:  number;
  row:  number;
  name: string;
  freq: string;
}

export interface NavRadio {
  id:        'nav1' | 'nav2';
  stationId: string;
  obs:       number;
}

export interface Ndb {
  id:   string;
  col:  number;
  row:  number;
  name: string;
  freq: string;
}

export interface SimState {
  aircraft:  { x: number; z: number; heading: number };
  hdgBug:    number;
  stations:  Station[];
  navRadios: NavRadio[];
  ndbs:      Ndb[];
  adfNdbId:  string;
  adfCard:   number;
  speed:     number;
  playing:   boolean;
  mapSeed:   number;
  theme:     'dark' | 'light';

  setAircraftPos(x: number, z: number): void;
  setAircraftHeading(h: number): void;
  setHdgBug(h: number): void;
  setObs(radioId: 'nav1' | 'nav2', obs: number): void;
  setNavStation(radioId: 'nav1' | 'nav2', stationId: string): void;
  setStationPos(id: string, col: number, row: number): void;
  setNdbPos(id: string, col: number, row: number): void;
  setAdfNdb(id: string): void;
  setAdfCard(card: number): void;
  setSpeed(s: number): void;
  togglePlaying(): void;
  pausePlaying(): void;
  setMapSeed(seed: number): void;
  toggleTheme(): void;
}

function norm360(a: number) { return ((a % 360) + 360) % 360; }
function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

export const useSimStore = create<SimState>((set) => ({
  aircraft:  { x: 50, z: 50, heading: 0 },
  hdgBug:    0,
  stations: [
    { id: 's1', col: 30, row: 35, name: 'VOR1', freq: '112.0' },
    { id: 's2', col: 70, row: 65, name: 'VOR2', freq: '114.5' },
  ],
  navRadios: [
    { id: 'nav1', stationId: 's1', obs: 0 },
    { id: 'nav2', stationId: 's2', obs: 0 },
  ],
  ndbs: [
    { id: 'n1', col: 25, row: 70, name: 'AB', freq: '385' },
    { id: 'n2', col: 75, row: 30, name: 'CD', freq: '412' },
  ],
  adfNdbId: 'n1',
  adfCard:  0,
  speed:    120,
  playing:  false,
  mapSeed:  42,
  theme:    'dark' as const,

  setAircraftPos:     (x, z)          => set(s => ({ aircraft: { ...s.aircraft, x, z } })),
  setAircraftHeading: (h)             => set(s => ({ aircraft: { ...s.aircraft, heading: norm360(h) } })),
  setHdgBug:          (h)             => set(() => ({ hdgBug: norm360(h) })),
  setObs:             (id, obs)       => set(s => ({ navRadios: s.navRadios.map(r => r.id === id ? { ...r, obs: norm360(obs) } : r) })),
  setNavStation:      (id, stationId) => set(s => ({ navRadios: s.navRadios.map(r => r.id === id ? { ...r, stationId } : r) })),
  setStationPos:      (id, col, row)  => set(s => ({ stations: s.stations.map(st => st.id === id ? { ...st, col, row } : st) })),
  setNdbPos:          (id, col, row)  => set(s => ({ ndbs: s.ndbs.map(n => n.id === id ? { ...n, col, row } : n) })),
  setAdfNdb:          (id)            => set(() => ({ adfNdbId: id })),
  setAdfCard:         (card)          => set(() => ({ adfCard: norm360(card) })),
  setSpeed:           (v)             => set(() => ({ speed: Math.round(clamp(v, 60, 500)) })),
  togglePlaying:      ()              => set(s => ({ playing: !s.playing })),
  pausePlaying:       ()              => set(() => ({ playing: false })),
  setMapSeed:         (seed)          => set(() => ({ mapSeed: seed })),
  toggleTheme:        ()              => set(s => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
}));
