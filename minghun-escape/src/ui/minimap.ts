import { ROOMS, INTERACT_POINTS } from '../scene/layout';
import type { WallSpan } from '../scene/wallgen';
import { config } from '../config';

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;
  private visible = false;
  private minX: number;
  private minZ: number;
  private scale: number;
  private offX: number;
  private offZ: number;

  constructor(root: HTMLElement, private walls: WallSpan[]) {
    const size = config.minimap.size;
    this.canvas = document.createElement('canvas');
    const dpr = Math.min(window.devicePixelRatio, 2);
    this.canvas.width = size * dpr;
    this.canvas.height = size * dpr;
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
    this.canvas.className = 'minimap hidden';
    root.appendChild(this.canvas);
    this.ctx2d = this.canvas.getContext('2d')!;
    this.ctx2d.scale(dpr, dpr);

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const r of ROOMS) {
      minX = Math.min(minX, r.x1);
      maxX = Math.max(maxX, r.x2);
      minZ = Math.min(minZ, r.z1);
      maxZ = Math.max(maxZ, r.z2);
    }
    const pad = 1.5;
    minX -= pad;
    maxX += pad;
    minZ -= pad;
    maxZ += pad;
    this.minX = minX;
    this.minZ = minZ;
    this.scale = Math.min(size / (maxX - minX), size / (maxZ - minZ));
    this.offX = (size - (maxX - minX) * this.scale) / 2;
    this.offZ = (size - (maxZ - minZ) * this.scale) / 2;
  }

  private mx(x: number): number {
    return this.offX + (x - this.minX) * this.scale;
  }

  private mz(z: number): number {
    return this.offZ + (z - this.minZ) * this.scale;
  }

  get isVisible(): boolean {
    return this.visible;
  }

  show(): void {
    this.visible = true;
    this.canvas.classList.remove('hidden');
  }

  hide(): void {
    this.visible = false;
    this.canvas.classList.add('hidden');
  }

  draw(
    px: number,
    pz: number,
    yaw: number,
    discoveredRooms: Set<string>,
    discoveredPoints: Set<string>,
  ): void {
    const size = config.minimap.size;
    const ctx = this.ctx2d;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    if (config.minimap.rotateWithPlayer) {
      ctx.translate(this.mx(px), this.mz(pz));
      ctx.rotate(yaw);
      ctx.translate(-this.mx(px), -this.mz(pz));
    }

    for (const room of ROOMS) {
      const discovered = discoveredRooms.has(room.id);
      const x = this.mx(room.x1);
      const y = this.mz(room.z1);
      const w = (room.x2 - room.x1) * this.scale;
      const h = (room.z2 - room.z1) * this.scale;
      if (discovered) {
        ctx.fillStyle = 'rgba(70,52,40,0.35)';
        ctx.fillRect(x, y, w, h);
      }
      ctx.strokeStyle = discovered ? 'rgba(216,196,150,0.75)' : 'rgba(120,100,80,0.30)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
    }

    ctx.strokeStyle = 'rgba(230,210,170,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const sp of this.walls) {
      if (sp.dir === 'x') {
        ctx.moveTo(this.mx(sp.s), this.mz(sp.fixed));
        ctx.lineTo(this.mx(sp.e), this.mz(sp.fixed));
      } else {
        ctx.moveTo(this.mx(sp.fixed), this.mz(sp.s));
        ctx.lineTo(this.mx(sp.fixed), this.mz(sp.e));
      }
    }
    ctx.stroke();

    for (const p of INTERACT_POINTS) {
      if (!discoveredPoints.has(p.id)) continue;
      const x = this.mx(p.x);
      const y = this.mz(p.z);
      ctx.fillStyle = '#e0b050';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const ax = this.mx(px);
    const ay = this.mz(pz);
    ctx.save();
    ctx.translate(ax, ay);
    if (!config.minimap.rotateWithPlayer) ctx.rotate(-yaw);
    ctx.fillStyle = '#e05a3a';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    if (!config.minimap.rotateWithPlayer) {
      ctx.fillStyle = 'rgba(216,196,150,0.7)';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('北', size / 2, 13);
    }

    ctx.strokeStyle = 'rgba(90,58,58,0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  }
}