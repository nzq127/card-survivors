import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTexture(
  size: number,
  seed: number,
  draw: (ctx: CanvasRenderingContext2D, rnd: () => number) => void,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, mulberry32(seed));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function grain(ctx: CanvasRenderingContext2D, size: number, rnd: () => number, amount: number): void {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

export function woodTexture(base: string, dark: string, seed = 7): THREE.CanvasTexture {
  return makeTexture(256, seed, (ctx, rnd) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    const planks = 6;
    const ph = 256 / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      ctx.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.09})`;
      ctx.fillRect(0, y, 256, ph);
      ctx.strokeStyle = dark;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 1;
      for (let g = 0; g < 5; g++) {
        ctx.beginPath();
        const gy = y + rnd() * ph;
        ctx.moveTo(0, gy);
        for (let x = 0; x <= 256; x += 32) {
          ctx.lineTo(x, gy + Math.sin(x * 0.05 + rnd() * 6) * 2.2);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(0, y, 256, 2);
    }
    grain(ctx, 256, rnd, 24);
  });
}

export function plasterTexture(seed = 3): THREE.CanvasTexture {
  return makeTexture(256, seed, (ctx, rnd) => {
    ctx.fillStyle = '#cfc4ae';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 30; i++) {
      const x = rnd() * 256;
      const y = rnd() * 256;
      const r = 8 + rnd() * 38;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.04 + rnd() * 0.1;
      grad.addColorStop(0, `rgba(96,74,52,${a})`);
      grad.addColorStop(1, 'rgba(96,74,52,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(60,48,36,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      let x = rnd() * 256;
      let y = rnd() * 256;
      ctx.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (rnd() - 0.5) * 40;
        y += rnd() * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    grain(ctx, 256, rnd, 16);
  });
}

export function stoneTexture(seed = 11): THREE.CanvasTexture {
  return makeTexture(256, seed, (ctx, rnd) => {
    ctx.fillStyle = '#6d6a62';
    ctx.fillRect(0, 0, 256, 256);
    const rows = 4;
    const rh = 256 / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 32;
      for (let cx = -32; cx < 256; cx += 64) {
        const x = cx + off;
        const y = r * rh;
        ctx.fillStyle = `rgba(${40 + rnd() * 50},${40 + rnd() * 45},${38 + rnd() * 40},0.35)`;
        ctx.fillRect(x + 2, y + 2, 60, rh - 4);
      }
      ctx.fillStyle = 'rgba(20,18,16,0.5)';
      ctx.fillRect(0, r * rh, 256, 2);
    }
    grain(ctx, 256, rnd, 30);
  });
}

export function redClothTexture(seed = 5): THREE.CanvasTexture {
  return makeTexture(256, seed, (ctx, rnd) => {
    ctx.fillStyle = '#8e1a20';
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = '#3a080c';
    for (let y = 0; y < 256; y += 3) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let x = 0; x < 256; x += 3) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = '#5c0e14';
    for (let i = 0; i < 14; i++) {
      const x = rnd() * 256;
      const y = rnd() * 256;
      ctx.beginPath();
      ctx.arc(x, y, 6 + rnd() * 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    grain(ctx, 256, rnd, 14);
  });
}

export function paperTexture(seed = 13): THREE.CanvasTexture {
  return makeTexture(256, seed, (ctx, rnd) => {
    ctx.fillStyle = '#e6dbc0';
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 70; i++) {
      const y = rnd() * 256;
      ctx.strokeStyle = rnd() > 0.5 ? '#fff8e6' : '#b8a880';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y + (rnd() - 0.5) * 6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    grain(ctx, 256, rnd, 10);
  });
}

export function latticeTexture(seed = 17): THREE.CanvasTexture {
  return makeTexture(256, seed, (ctx, rnd) => {
    ctx.fillStyle = '#dfe4ea';
    ctx.fillRect(0, 0, 256, 256);
    grain(ctx, 256, rnd, 8);
    ctx.fillStyle = '#33261a';
    ctx.fillRect(0, 0, 256, 16);
    ctx.fillRect(0, 240, 256, 16);
    ctx.fillRect(0, 0, 16, 256);
    ctx.fillRect(240, 0, 16, 256);
    for (let i = 1; i < 4; i++) {
      ctx.fillRect(i * 64 - 5, 0, 10, 256);
      ctx.fillRect(0, i * 64 - 5, 256, 10);
    }
  });
}

export function genealogyTexture(seed = 19): THREE.CanvasTexture {
  return makeTexture(256, seed, (ctx, rnd) => {
    ctx.fillStyle = '#d9c9a4';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) {
      const x = rnd() * 256;
      const y = rnd() * 256;
      const r = 10 + rnd() * 30;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(120,90,50,0.12)');
      grad.addColorStop(1, 'rgba(120,90,50,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,30,20,0.8)';
    ctx.lineWidth = 2;
    for (let col = 0; col < 8; col++) {
      const x = 24 + col * 28;
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x, 240);
      ctx.stroke();
      ctx.fillStyle = 'rgba(35,25,18,0.85)';
      for (let row = 0; row < 12; row++) {
        const y = 24 + row * 18 + rnd() * 4;
        const w = 6 + rnd() * 10;
        const h = 3 + rnd() * 5;
        ctx.fillRect(x - w / 2 + (rnd() - 0.5) * 3, y, w, h);
      }
    }
    ctx.fillStyle = '#a02020';
    ctx.fillRect(200, 208, 30, 30);
    ctx.strokeStyle = '#e8d8b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(205, 213, 20, 20);
    grain(ctx, 256, rnd, 10);
  });
}

export function xiTexture(seed = 23): THREE.CanvasTexture {
  return makeTexture(256, seed, (ctx, rnd) => {
    ctx.fillStyle = '#9c161e';
    ctx.fillRect(0, 0, 256, 256);
    grain(ctx, 256, rnd, 12);
    ctx.fillStyle = '#e8c05a';
    ctx.font = 'bold 170px "Microsoft YaHei", "SimHei", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('囍', 128, 134);
    ctx.strokeStyle = '#e8c05a';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);
  });
}

export function talismanTexture(seed = 29): THREE.CanvasTexture {
  return makeTexture(128, seed, (ctx, rnd) => {
    ctx.fillStyle = '#d8b45e';
    ctx.fillRect(0, 0, 128, 128);
    grain(ctx, 128, rnd, 12);
    ctx.strokeStyle = '#a01818';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 8);
    for (let y = 8; y < 120; y += 12) {
      ctx.lineTo(64 + Math.sin(y * 0.3) * 14, y);
    }
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const y = 24 + i * 24;
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(88, y + 10);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(64, 64, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#7a1010';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 120, 120);
  });
}

export function coalTexture(seed = 31): THREE.CanvasTexture {
  return makeTexture(128, seed, (ctx, rnd) => {
    ctx.fillStyle = '#241108';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * 128;
      const y = rnd() * 128;
      const r = 1 + rnd() * 4;
      const heat = rnd();
      ctx.fillStyle = heat > 0.75 ? '#ff8830' : heat > 0.45 ? '#c43c10' : '#3a1608';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    grain(ctx, 128, rnd, 18);
  });
}

export interface MatLib {
  woodFloor: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  gateWood: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  redCloth: THREE.MeshStandardMaterial;
  paperWhite: THREE.MeshStandardMaterial;
  latticeWindow: THREE.MeshStandardMaterial;
  latticePanel: THREE.MeshStandardMaterial;
  genealogy: THREE.MeshStandardMaterial;
  xi: THREE.MeshStandardMaterial;
  talisman: THREE.MeshStandardMaterial;
  coal: THREE.MeshStandardMaterial;
  lanternRed: THREE.MeshStandardMaterial;
  redWax: THREE.MeshStandardMaterial;
  tablet: THREE.MeshStandardMaterial;
  rope: THREE.MeshStandardMaterial;
  flame: THREE.MeshBasicMaterial;
  bronze: THREE.MeshStandardMaterial;
  cake: THREE.MeshStandardMaterial;
  paperYellow: THREE.MeshStandardMaterial;
  blackLine: THREE.MeshStandardMaterial;
  sealGlow: THREE.MeshStandardMaterial;
  paleFace: THREE.MeshStandardMaterial;
  invisible: THREE.MeshBasicMaterial;
}

export function createMaterials(): MatLib {
  const woodFloorTex = woodTexture('#4a3a28', '#2a1f14', 7);
  woodFloorTex.repeat.set(3, 3);
  const woodDarkTex = woodTexture('#33261a', '#1c130c', 9);
  const gateWoodTex = woodTexture('#3c2a18', '#201409', 15);
  const plasterTex = plasterTexture(3);
  plasterTex.repeat.set(2, 1);
  const stoneTex = stoneTexture(11);
  stoneTex.repeat.set(3, 3);
  const redClothTex = redClothTexture(5);
  redClothTex.repeat.set(2, 2);
  const paperTex = paperTexture(13);
  const latticeTex = latticeTexture(17);
  const genealogyTex = genealogyTexture(19);
  const xiTex = xiTexture(23);
  const talismanTex = talismanTexture(29);
  const coalTex = coalTexture(31);

  return {
    woodFloor: new THREE.MeshStandardMaterial({ map: woodFloorTex, roughness: 0.9 }),
    woodDark: new THREE.MeshStandardMaterial({ map: woodDarkTex, roughness: 0.85 }),
    gateWood: new THREE.MeshStandardMaterial({ map: gateWoodTex, roughness: 0.85 }),
    plaster: new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.95 }),
    stone: new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.95 }),
    redCloth: new THREE.MeshStandardMaterial({ map: redClothTex, roughness: 0.8, side: THREE.DoubleSide }),
    paperWhite: new THREE.MeshStandardMaterial({ map: paperTex, roughness: 0.9 }),
    latticeWindow: new THREE.MeshStandardMaterial({
      map: latticeTex,
      emissive: 0x8fa8cc,
      emissiveMap: latticeTex,
      emissiveIntensity: 0.55,
      roughness: 0.7,
      side: THREE.DoubleSide,
    }),
    latticePanel: new THREE.MeshStandardMaterial({ map: latticeTex, roughness: 0.8, side: THREE.DoubleSide }),
    genealogy: new THREE.MeshStandardMaterial({ map: genealogyTex, roughness: 0.9 }),
    xi: new THREE.MeshStandardMaterial({ map: xiTex, roughness: 0.75 }),
    talisman: new THREE.MeshStandardMaterial({ map: talismanTex, roughness: 0.85, side: THREE.DoubleSide }),
    coal: new THREE.MeshStandardMaterial({
      map: coalTex,
      emissive: 0xff5a18,
      emissiveMap: coalTex,
      emissiveIntensity: 1.4,
      roughness: 1,
    }),
    lanternRed: new THREE.MeshStandardMaterial({
      color: 0xd42a18,
      emissive: 0xff3a1c,
      emissiveIntensity: 1.5,
      roughness: 0.6,
    }),
    redWax: new THREE.MeshStandardMaterial({ color: 0xb0202a, roughness: 0.5 }),
    tablet: new THREE.MeshStandardMaterial({ color: 0x4a1014, roughness: 0.7 }),
    rope: new THREE.MeshStandardMaterial({ color: 0x6a5232, roughness: 1 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffb347 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x9a7a45, metalness: 0.75, roughness: 0.4 }),
    cake: new THREE.MeshStandardMaterial({ color: 0xd8b070, roughness: 0.8 }),
    paperYellow: new THREE.MeshStandardMaterial({ color: 0xd8c878, roughness: 0.9 }),
    blackLine: new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.6 }),
    sealGlow: new THREE.MeshStandardMaterial({
      map: talismanTex,
      emissive: 0xff2a1a,
      emissiveMap: talismanTex,
      emissiveIntensity: 0.9,
      roughness: 0.8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    }),
    paleFace: new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.55 }),
    invisible: new THREE.MeshBasicMaterial({ visible: false }),
  };
}