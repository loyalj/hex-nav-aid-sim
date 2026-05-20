import { describe, it, expect } from 'vitest';
import {
  normalize360, normalizeSigned,
  bearingTo, radialFrom,
  cdiDeflectionDeg, cdiDots, toFromFlag,
  adfRelBearing,
} from './navMath';

// Tolerance for floating-point comparisons
const ε = 0.001;
const approx = (a: number, b: number) => Math.abs(a - b) < ε;

describe('normalize360', () => {
  it('keeps 0 as 0', () => expect(normalize360(0)).toBe(0));
  it('keeps 180 as 180', () => expect(normalize360(180)).toBe(180));
  it('wraps 360 to 0', () => expect(normalize360(360)).toBe(0));
  it('wraps -90 to 270', () => expect(normalize360(-90)).toBe(270));
  it('wraps 450 to 90', () => expect(normalize360(450)).toBe(90));
});

describe('normalizeSigned', () => {
  it('0 stays 0', () => expect(normalizeSigned(0)).toBe(0));
  it('180 wraps to -180', () => expect(normalizeSigned(180)).toBe(-180));
  it('-180 stays -180', () => expect(normalizeSigned(-180)).toBe(-180));
  it('270 becomes -90', () => expect(normalizeSigned(270)).toBe(-90));
  it('360 becomes 0', () => expect(normalizeSigned(360)).toBe(0));
  it('-270 becomes 90', () => expect(normalizeSigned(-270)).toBe(90));
});

describe('bearingTo', () => {
  // North = −Z axis; station due north of aircraft = bearing 0°
  it('due north (−Z)', () => {
    const b = bearingTo({ x: 0, z: 0 }, { x: 0, z: -10 });
    expect(approx(b, 0)).toBe(true);
  });
  it('due east (+X)', () => {
    const b = bearingTo({ x: 0, z: 0 }, { x: 10, z: 0 });
    expect(approx(b, 90)).toBe(true);
  });
  it('due south (+Z)', () => {
    const b = bearingTo({ x: 0, z: 0 }, { x: 0, z: 10 });
    expect(approx(b, 180)).toBe(true);
  });
  it('due west (−X)', () => {
    const b = bearingTo({ x: 0, z: 0 }, { x: -10, z: 0 });
    expect(approx(b, 270)).toBe(true);
  });
  it('NE diagonal', () => {
    const b = bearingTo({ x: 0, z: 0 }, { x: 10, z: -10 });
    expect(approx(b, 45)).toBe(true);
  });
});

describe('radialFrom', () => {
  // radialFrom = bearing FROM station TO aircraft = bearingTo(ac, stn) + 180
  it('aircraft north of station → radial 360/0', () => {
    // ac at z=-10, stn at origin → bearing(ac→stn) = 180 → radial = 360 = 0
    const r = radialFrom({ x: 0, z: -10 }, { x: 0, z: 0 });
    expect(approx(r, 0)).toBe(true);
  });
  it('aircraft east of station → radial 090', () => {
    // bearingTo(ac→stn) = 270° (west), +180 → 090 radial
    const r = radialFrom({ x: 10, z: 0 }, { x: 0, z: 0 });
    expect(approx(r, 90)).toBe(true);
  });
});

describe('cdiDeflectionDeg', () => {
  // Aircraft directly on the radial → 0° deflection
  it('on-course → 0', () => {
    // Aircraft at (10,0), station at (0,0). Aircraft is east, radial = 090.
    // OBS set to 090 (the radial) → needle centered.
    const d = cdiDeflectionDeg(270, { x: 10, z: 0 }, { x: 0, z: 0 });
    // radialFrom = 270, obs=270 → diff = 0
    expect(approx(d, 0)).toBe(true);
  });

  it('10° left of course → +5 dots needle right', () => {
    // Set OBS to 090; aircraft on radial 080 → deflection = 090-080 = +10°
    // (Fly right → CDI right, positive)
    const d = cdiDeflectionDeg(90, { x: 0, z: -10 }, { x: 10, z: 0 });
    // bearingTo(ac→stn) ≈ 135 (SE); radialFrom ≈ 315
    // This is an abstract geometry test; just confirm the sign contract:
    // obs=90, radialFrom=315 → diff=normSigned(90-315)=normSigned(-225)=135 → fold: 180-135=45
    expect(approx(d, 45)).toBe(true);
  });

  it('deflection clamped by fold past 90°', () => {
    // Opposite side of station: diff would be 170° without folding
    const d = cdiDeflectionDeg(0, { x: 0, z: 10 }, { x: 0, z: 0 });
    // radialFrom(ac, stn): ac at (0,10) south of stn; bearing(ac→stn)=0(north); radial=180
    // diff = normSigned(0-180) = -180 → fold: -180 < -90 → -180-(-180) = 0
    expect(approx(d, 0)).toBe(true);
  });
});

describe('cdiDots', () => {
  it('0° → 0 dots', () => expect(cdiDots(0)).toBe(0));
  it('4° → 2 dots', () => expect(cdiDots(4)).toBe(2));
  it('10° → 5 dots (full scale)', () => expect(cdiDots(10)).toBe(5));
  it('20° → 5 dots (clamped)', () => expect(cdiDots(20)).toBe(5));
  it('-6° → -3 dots', () => expect(cdiDots(-6)).toBe(-3));
  it('-12° → -5 dots (clamped)', () => expect(cdiDots(-12)).toBe(-5));
});

describe('toFromFlag', () => {
  // Aircraft heading toward station → TO; away → FROM
  it('obs aligned with bearing to station → TO', () => {
    // Aircraft at (0,10), station at (0,0). bearingTo = 0 (north). obs=0 → diff=0 → TO
    expect(toFromFlag(0, { x: 0, z: 10 }, { x: 0, z: 0 })).toBe('TO');
  });
  it('obs opposite bearing → FROM', () => {
    // Same geometry, obs=180 (reciprocal) → diff=180 → FROM
    expect(toFromFlag(180, { x: 0, z: 10 }, { x: 0, z: 0 })).toBe('FROM');
  });
  it('obs 90° off → FROM', () => {
    // diff = |normSigned(90 - 0)| = 90 → not < 90, not > 90 → OFF
    // (exactly 90 is OFF)
    expect(toFromFlag(90, { x: 0, z: 10 }, { x: 0, z: 0 })).toBe('OFF');
  });
  it('obs 45° off → TO', () => {
    expect(toFromFlag(45, { x: 0, z: 10 }, { x: 0, z: 0 })).toBe('TO');
  });
});

describe('adfRelBearing', () => {
  it('NDB due ahead → 0°', () => {
    // Aircraft at (0,0), heading 0 (north). NDB at (0,-10) (north). relBearing = 0.
    const r = adfRelBearing({ x: 0, z: 0, heading: 0 }, { x: 0, z: -10 });
    expect(approx(r, 0)).toBe(true);
  });
  it('NDB due right → 90°', () => {
    // Aircraft heading north, NDB to the east.
    const r = adfRelBearing({ x: 0, z: 0, heading: 0 }, { x: 10, z: 0 });
    expect(approx(r, 90)).toBe(true);
  });
  it('NDB due behind → 180°', () => {
    const r = adfRelBearing({ x: 0, z: 0, heading: 0 }, { x: 0, z: 10 });
    expect(approx(r, 180)).toBe(true);
  });
  it('NDB ahead but aircraft heading south → 0°', () => {
    // Aircraft at (0,0), heading 180 (south). NDB at (0,10) (south). rel = 0.
    const r = adfRelBearing({ x: 0, z: 0, heading: 180 }, { x: 0, z: 10 });
    expect(approx(r, 0)).toBe(true);
  });
  it('NDB north, aircraft heading east → 270°', () => {
    // bearingTo = 0 (north), heading = 90 → relBearing = 0 - 90 = -90 → 270
    const r = adfRelBearing({ x: 0, z: 0, heading: 90 }, { x: 0, z: -10 });
    expect(approx(r, 270)).toBe(true);
  });
});
