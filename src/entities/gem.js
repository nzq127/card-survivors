export function makeGem(x, y, value) {
  return { x, y, value, alive: true, spin: Math.random() * Math.PI };
}

export function updateGem(g, dt, player) {
  const dx = player.x - g.x;
  const dy = player.y - g.y;
  const d = Math.hypot(dx, dy) || 1;
  if (d < player.stats.magnet) {
    g.x += (dx / d) * 420 * dt;
    g.y += (dy / d) * 420 * dt;
  }
  g.spin += dt * 3;
  if (d < 22) {
    g.alive = false;
    return true;
  }
  return false;
}

export function drawGems(ctx, list, cam) {
  ctx.fillStyle = "#66bb6a";
  for (const g of list) {
    const x = cam.sx(g.x);
    const y = cam.sy(g.y);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(g.spin);
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }
}