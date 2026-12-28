import * as THREE from 'three';
import type { Box } from './collision';
import type { MatLib } from './materials';

export interface PropCtx {
  scene: THREE.Scene;
  boxes: Box[];
  m: MatLib;
}

export function solidBox(
  ctx: PropCtx,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  ctx.scene.add(mesh);
  ctx.boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return mesh;
}

export function decoBox(
  ctx: PropCtx,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  ctx.scene.add(mesh);
  return mesh;
}

export function lantern(ctx: PropCtx, x: number, y: number, z: number, s = 1): void {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.27 * s, 14, 10), ctx.m.lanternRed);
  body.scale.y = 0.8;
  g.add(body);
  const cap = new THREE.CylinderGeometry(0.09 * s, 0.13 * s, 0.07 * s, 10);
  const top = new THREE.Mesh(cap, ctx.m.woodDark);
  top.position.y = 0.23 * s;
  g.add(top);
  const bot = new THREE.Mesh(cap, ctx.m.woodDark);
  bot.position.y = -0.23 * s;
  g.add(bot);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6), ctx.m.rope);
  cord.position.y = 0.58;
  g.add(cord);
  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 0.24, 6), ctx.m.redCloth);
  tassel.position.y = -0.38;
  g.add(tassel);
  g.position.set(x, y, z);
  ctx.scene.add(g);
}

export function candle(ctx: PropCtx, x: number, y: number, z: number): void {
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.34, 8), ctx.m.redWax);
  stick.position.set(x, y + 0.17, z);
  ctx.scene.add(stick);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.1, 8), ctx.m.flame);
  flame.position.set(x, y + 0.4, z);
  ctx.scene.add(flame);
}

export function offeringTable(ctx: PropCtx, x: number, z: number, w: number, d: number): THREE.Mesh {
  const h = 0.88;
  const top = solidBox(ctx, ctx.m.woodDark, w, 0.1, d, x, h, z);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      decoBox(ctx, ctx.m.woodDark, 0.09, h, 0.09, x + sx * (w / 2 - 0.12), h / 2, z + sz * (d / 2 - 0.12));
    }
  }
  decoBox(ctx, ctx.m.redCloth, w * 0.55, 0.02, d * 0.92, x, h + 0.06, z);
  return top;
}

export function bed(ctx: PropCtx, x: number, z: number): THREE.Mesh {
  const w = 2.0;
  const d = 1.5;
  const platform = decoBox(ctx, ctx.m.woodDark, w, 0.14, d, x, 0.82, z);
  decoBox(ctx, ctx.m.redCloth, w - 0.14, 0.1, d - 0.14, x, 0.94, z);
  decoBox(ctx, ctx.m.paperWhite, 0.5, 0.08, 0.34, x - w / 2 + 0.4, 1.03, z);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      solidBox(ctx, ctx.m.woodDark, 0.14, 0.75, 0.14, x + sx * (w / 2 - 0.07), 0.375, z + sz * (d / 2 - 0.07));
      decoBox(ctx, ctx.m.woodDark, 0.09, 2.3, 0.09, x + sx * (w / 2 - 0.045), 1.15, z + sz * (d / 2 - 0.045));
    }
  }
  decoBox(ctx, ctx.m.woodDark, w, 0.1, 0.1, x, 2.32, z - d / 2 + 0.05);
  decoBox(ctx, ctx.m.woodDark, w, 0.1, 0.1, x, 2.32, z + d / 2 - 0.05);
  decoBox(ctx, ctx.m.woodDark, 0.1, 0.1, d, x - w / 2 + 0.05, 2.32, z);
  decoBox(ctx, ctx.m.woodDark, 0.1, 0.1, d, x + w / 2 - 0.05, 2.32, z);
  return platform;
}

export function wardrobe(ctx: PropCtx, x: number, z: number): THREE.Mesh {
  const body = solidBox(ctx, ctx.m.woodDark, 1.5, 2.3, 0.75, x, 1.15, z);
  decoBox(ctx, ctx.m.gateWood, 1.3, 2.0, 0.04, x, 1.15, z + 0.39);
  decoBox(ctx, ctx.m.rope, 0.06, 0.3, 0.05, x - 0.55, 1.15, z + 0.42);
  decoBox(ctx, ctx.m.rope, 0.06, 0.3, 0.05, x + 0.55, 1.15, z + 0.42);
  return body;
}

function rotatedBox(ctx: PropCtx, cx: number, cz: number, w: number, d: number, ang: number): void {
  const c = Math.abs(Math.cos(ang));
  const s = Math.abs(Math.sin(ang));
  const hw = (w * c + d * s) / 2;
  const hd = (w * s + d * c) / 2;
  ctx.boxes.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd });
}

export function screen(ctx: PropCtx, cx: number, cz: number): THREE.Mesh[] {
  const pw = 0.95;
  const ph = 2.05;
  const t = 0.07;
  const angs = [0.55, -0.55, 0.55];
  const frames: THREE.Mesh[] = [];
  let px = cx - pw * 0.7;
  let pz = cz;
  for (const a of angs) {
    const dirX = Math.cos(a);
    const dirZ = -Math.sin(a);
    px += (dirX * pw) / 2;
    pz += (dirZ * pw) / 2;
    frames.push(decoBox(ctx, ctx.m.woodDark, pw, ph, t, px, ph / 2, pz, a));
    const nx = Math.sin(a);
    const nz = Math.cos(a);
    const off = t / 2 + 0.01;
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.12, ph - 0.2), ctx.m.redCloth);
    f1.position.set(px + nx * off, ph / 2, pz + nz * off);
    f1.rotation.y = a;
    ctx.scene.add(f1);
    const f2 = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.12, ph - 0.2), ctx.m.redCloth);
    f2.position.set(px - nx * off, ph / 2, pz - nz * off);
    f2.rotation.y = a + Math.PI;
    ctx.scene.add(f2);
    rotatedBox(ctx, px, pz, pw, t + 0.02, a);
    px += (dirX * pw) / 2;
    pz += (dirZ * pw) / 2;
  }
  return frames;
}

export function fireBasin(ctx: PropCtx, x: number, z: number): THREE.Mesh {
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.42, 0.44, 14), ctx.m.stone);
  bowl.position.set(x, 0.22, z);
  ctx.scene.add(bowl);
  const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 14), ctx.m.coal);
  coals.position.set(x, 0.42, z);
  ctx.scene.add(coals);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    decoBox(ctx, ctx.m.woodDark, 0.1, 0.2, 0.1, x + Math.cos(a) * 0.3, 0.1, z + Math.sin(a) * 0.3);
  }
  ctx.boxes.push({ minX: x - 0.55, maxX: x + 0.55, minZ: z - 0.55, maxZ: z + 0.55 });
  return bowl;
}

export function tabletShelf(ctx: PropCtx, x: number, z: number, alongZ: boolean): void {
  const w = alongZ ? 0.35 : 2.2;
  const d = alongZ ? 2.2 : 0.35;
  solidBox(ctx, ctx.m.woodDark, w, 1.9, d, x, 0.95, z);
  const cols = 7;
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < cols; i++) {
      const t = -0.85 + (i / (cols - 1)) * 1.7;
      if (alongZ) {
        decoBox(ctx, ctx.m.tablet, 0.06, 0.34, 0.14, x + 0.2, 0.72 + row * 0.55, z + t);
      } else {
        decoBox(ctx, ctx.m.tablet, 0.14, 0.34, 0.06, x + t, 0.72 + row * 0.55, z + 0.2);
      }
    }
  }
}

export function paperFigure(ctx: PropCtx, x: number, z: number, rotY: number): void {
  decoBox(ctx, ctx.m.paperWhite, 0.3, 0.5, 0.2, x, 0.3, z, rotY);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), ctx.m.paperWhite);
  head.position.set(x, 0.66, z);
  ctx.scene.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.18, 10), ctx.m.woodDark);
  hat.position.set(x, 0.82, z);
  ctx.scene.add(hat);
}

export function crate(ctx: PropCtx, x: number, z: number, s: number): void {
  solidBox(ctx, ctx.m.woodFloor, s, s, s, x, s / 2, z);
}

export function curtain(ctx: PropCtx, x: number, y: number, z: number, w: number, h: number): void {
  const geo = new THREE.PlaneGeometry(w, h, 14, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, Math.sin(pos.getX(i) * 2.4) * 0.09);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, ctx.m.redCloth);
  mesh.position.set(x, y, z);
  ctx.scene.add(mesh);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, w + 0.2, 8), ctx.m.woodDark);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(x, y + h / 2 + 0.04, z);
  ctx.scene.add(rod);
}

export function plaque(ctx: PropCtx, mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, facingSouth: boolean): void {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  if (facingSouth) mesh.rotation.y = Math.PI;
  ctx.scene.add(mesh);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.06), ctx.m.woodDark);
  frame.position.set(x, y, z + (facingSouth ? -0.04 : 0.04));
  ctx.scene.add(frame);
}

export function paperMoneyScatter(ctx: PropCtx, spots: [number, number][]): void {
  for (const [x, z] of spots) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.09), ctx.m.paperWhite);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = x * 1.7 + z * 2.3;
    p.position.set(x, 0.012, z);
    ctx.scene.add(p);
  }
}

export interface GateRef {
  collider: Box;
  rope: THREE.Object3D;
  talismans: THREE.Object3D[];
  panelL: THREE.Object3D;
  panelR: THREE.Object3D;
}

export function mainGate(ctx: PropCtx, x: number, z: number): GateRef {
  const pivotL = new THREE.Group();
  pivotL.position.set(x - 0.9, 0, z);
  const panelL = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.3, 0.1), ctx.m.gateWood);
  panelL.position.set(0.44, 1.15, 0);
  pivotL.add(panelL);
  ctx.scene.add(pivotL);

  const pivotR = new THREE.Group();
  pivotR.position.set(x + 0.9, 0, z);
  const panelR = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.3, 0.1), ctx.m.gateWood);
  panelR.position.set(-0.44, 1.15, 0);
  pivotR.add(panelR);
  ctx.scene.add(pivotR);

  decoBox(ctx, ctx.m.woodDark, 0.18, 2.5, 0.2, x - 1.0, 1.25, z);
  decoBox(ctx, ctx.m.woodDark, 0.18, 2.5, 0.2, x + 1.0, 1.25, z);

  const talismans: THREE.Object3D[] = [];
  const sides: [THREE.Group, number][] = [
    [pivotL, 0.44],
    [pivotR, -0.44],
  ];
  for (const [pivot, cx] of sides) {
    for (const rot of [0.65, -0.65]) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1.0), ctx.m.talisman);
      t.position.set(cx, 1.25, 0.07);
      t.rotation.z = rot;
      pivot.add(t);
      talismans.push(t);
    }
  }

  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 8), ctx.m.rope);
  rope.rotation.z = Math.PI / 2;
  rope.position.set(x, 1.6, z + 0.1);
  ctx.scene.add(rope);

  const collider: Box = { minX: x - 1.0, maxX: x + 1.0, minZ: z - 0.12, maxZ: z + 0.12 };
  ctx.boxes.push(collider);
  return { collider, rope, talismans, panelL: pivotL, panelR: pivotR };
}

export function latticePanel(ctx: PropCtx, x: number, y: number, z: number, rotY: number): void {
  const mesh = decoBox(ctx, ctx.m.latticePanel, 0.85, 2.1, 0.05, x, y, z, rotY);
  mesh.rotation.x = -0.1;
}