import { createLayout, POINTY_TOP, hexToWorld, offsetToHex } from '@loyalj/hex-world';

const LAYOUT = createLayout(POINTY_TOP, 1);

export function hexCenter(col: number, row: number): { x: number; z: number } {
  return hexToWorld(LAYOUT, offsetToHex(col, row));
}
