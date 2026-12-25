export function spawnBurst(list, x, y, color, n, opts = {}) {
  const speedMin = opts.speedMin ?? 40;
  const speedMax = opts.speedMax ?? 180;
  const life = opts.life ?? 0.5;
  const rMin = opts.rMin ?? 1.5;
  const rMax = opts.rMax ?? 4;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speedMin + Math.random() * (speedMax - speedMin);
    const l = life * (0.65 + Math.random() * 0.35);
    list.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: l,
      maxLife: life,
      color,
      r: rMin + Math.random() * (rMax - rMin),
      alive: true,
    });
  }
}

export function spawnParticles(list, x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 60 + Math.random() * 140;
    list.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.4 + Math.random() * 0.3,
      maxLife: 0.7,
      color,
      r: 2 + Math.random() * 3,
      alive: true,
    });
  }
}

export function updateParticles(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy *= 0.92;
    if (p.life <= 0) {
      list[i] = list[list.length - 1];
      list.pop();
    }
  }
}

export function drawParticles(ctx, list, cam) {
  for (const p of list) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(cam.sx(p.x), cam.sy(p.y), p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}