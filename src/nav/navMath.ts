export interface XZPos {
  x: number;
  z: number;
}

export interface Aircraft extends XZPos {
  heading: number;
}

export function normalize360(a: number): number {
  return ((a % 360) + 360) % 360;
}

export function normalizeSigned(a: number): number {
  return ((((a % 360) + 360) % 360) + 180) % 360 - 180;
}

/** Bearing in degrees (0=north, clockwise) from `from` to `to`. North = −Z axis. */
export function bearingTo(from: XZPos, to: XZPos): number {
  return normalize360(Math.atan2(to.x - from.x, -(to.z - from.z)) * (180 / Math.PI));
}

/** The VOR radial the aircraft is currently ON — bearing from the station to the aircraft. */
export function radialFrom(ac: XZPos, stn: XZPos): number {
  return normalize360(bearingTo(ac, stn) + 180);
}

/**
 * CDI needle deflection in degrees.
 * Positive = fly right, negative = fly left.
 * Folded when |deflection| > 90° (ambiguous side of the station).
 */
export function cdiDeflectionDeg(obs: number, ac: XZPos, stn: XZPos): number {
  let diff = normalizeSigned(obs - radialFrom(ac, stn));
  // Fold: if you're more than 90° off the selected radial, flip sign + mirror
  if (diff > 90)  diff = 180 - diff;
  if (diff < -90) diff = -180 - diff;
  return diff;
}

/** CDI deflection in dots (each dot = 2°, full-scale = ±5 dots = ±10°). */
export function cdiDots(deg: number): number {
  return Math.max(-5, Math.min(5, deg / 2));
}

/** TO/FROM flag based on whether selected course is toward or away from the station. */
export function toFromFlag(obs: number, ac: XZPos, stn: XZPos): 'TO' | 'FROM' | 'OFF' {
  const diff = Math.abs(normalizeSigned(obs - bearingTo(ac, stn)));
  if (diff < 90)  return 'TO';
  if (diff > 90)  return 'FROM';
  return 'OFF';
}

/** ADF needle bearing relative to aircraft heading (0 = ahead, 90 = right, etc.). */
export function adfRelBearing(ac: Aircraft, ndb: XZPos): number {
  return normalize360(bearingTo(ac, ndb) - ac.heading);
}
