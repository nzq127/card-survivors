import { writeFileSync } from "node:fs";

const S = 64;

function inRoundedRect(x, y, x0, y0, w, h, r) {
  if (x < x0 || x >= x0 + w || y < y0 || y >= y0 + h) return false;
  const cx = x < x0 + r ? x0 + r : x >= x0 + w - r ? x0 + w - r : x;
  const cy = y < y0 + r ? y0 + r : y >= y0 + h - r ? y0 + r : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r || (x >= x0 + r && x < x0 + w - r) || (y >= y0 + r && y < y0 + h - r);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const pixels = Buffer.alloc(S * S * 4);
for (let row = 0; row < S; row++) {
  for (let col = 0; col < S; col++) {
    const x = col + 0.5;
    const y = row + 0.5;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    if (inRoundedRect(x, y, 2, 2, 60, 60, 14)) {
      const t = row / S;
      b = Math.round(lerp(122, 26, t));
      g = Math.round(lerp(79, 27, t));
      r = Math.round(lerp(35, 12, t));
      a = 255;
      const ang = (-14 * Math.PI) / 180;
      const cx = 30;
      const cy = 34;
      const dx = x - cx;
      const dy = y - cy;
      const rx = dx * Math.cos(ang) + dy * Math.sin(ang);
      const ry = -dx * Math.sin(ang) + dy * Math.cos(ang);
      if (Math.abs(rx) <= 13 && Math.abs(ry) <= 18) {
        r = 245;
        g = 246;
        b = 250;
        const gx = rx;
        const gy = ry;
        if (Math.abs(gx) + Math.abs(gy) <= 7) {
          r = 239;
          g = 83;
          b = 80;
        }
      }
      const sx = x - 49;
      const sy = y - 15;
      if (sx * sx + sy * sy <= 16) {
        r = 255;
        g = 213;
        b = 79;
      }
      const s2x = x - 53;
      const s2y = y - 24;
      if (s2x * s2x + s2y * s2y <= 5) {
        r = 255;
        g = 236;
        b = 179;
      }
    }
    const off = (row * S + col) * 4;
    pixels[off] = b;
    pixels[off + 1] = g;
    pixels[off + 2] = r;
    pixels[off + 3] = a;
  }
}

const xor = Buffer.alloc(S * S * 4);
for (let row = 0; row < S; row++) {
  pixels.copy(xor, (S - 1 - row) * S * 4, row * S * 4, (row + 1) * S * 4);
}
const and = Buffer.alloc(S * 8);
const header = Buffer.alloc(40);
header.writeUInt32LE(40, 0);
header.writeInt32LE(S, 4);
header.writeInt32LE(S * 2, 8);
header.writeUInt16LE(1, 12);
header.writeUInt16LE(32, 14);
header.writeUInt32LE(0, 16);
header.writeUInt32LE(xor.length, 20);

const dir = Buffer.alloc(6);
dir.writeUInt16LE(0, 0);
dir.writeUInt16LE(1, 2);
dir.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry.writeUInt8(S, 0);
entry.writeUInt8(S, 1);
entry.writeUInt8(0, 2);
entry.writeUInt8(0, 3);
entry.writeUInt16LE(1, 4);
entry.writeUInt16LE(32, 6);
entry.writeUInt32LE(header.length + xor.length + and.length, 8);
entry.writeUInt32LE(22, 12);

writeFileSync(process.argv[2] ?? "icon.ico", Buffer.concat([dir, entry, header, xor, and]));
console.log("icon written:", process.argv[2] ?? "icon.ico");