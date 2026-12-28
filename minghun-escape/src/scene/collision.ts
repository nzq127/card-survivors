export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function collideCircle(x: number, z: number, r: number, boxes: Box[]): boolean {
  for (const b of boxes) {
    const cx = Math.max(b.minX, Math.min(x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
    const ddx = x - cx;
    const ddz = z - cz;
    if (ddx * ddx + ddz * ddz < r * r) return true;
  }
  return false;
}