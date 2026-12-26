/* particles.js —— 命中时的星点粒子系统（预分配对象池，避免 GC 卡顿） */
window.SK = window.SK || {};
SK.Particles = (function () {

  // 粒子上限：桌面 600 / 移动 400（deviceProfile 分级），超出复用最老
  const MAX = (window.SK.Device && window.SK.Device.particleCap()) || 600;
  const COLORS = ['#F5D76E', '#F7F5EF', '#C9B6F5', '#7FB2E5'];
  const pool = [];
  for (let i = 0; i < MAX; i++) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, color: '#fff', rot: 0, vr: 0, g: 420 });
  }
  let cursor = 0;

  // 在 (x,y) 炸开 count 颗星点；opts: {speedMul 速度倍率, life 寿命秒, cyan 允许青色}
  function spawn(x, y, count, baseColor, opts) {
    opts = opts || {};
    const sm = opts.speedMul || 1;
    for (let i = 0; i < count; i++) {
      const p = pool[cursor];
      cursor = (cursor + 1) % MAX;
      const ang = Math.random() * Math.PI * 2;
      const sp = (60 + Math.random() * 230) * sm;
      p.active = true;
      p.x = x; p.y = y;
      p.vx = Math.cos(ang) * sp;
      p.vy = Math.sin(ang) * sp - 70 * sm;
      p.max = opts.life ? opts.life * (0.8 + Math.random() * 0.4) : 0.45 + Math.random() * 0.5;
      p.life = p.max;
      p.size = 2 + Math.random() * 4;
      p.g = 380 + Math.random() * 80; // 重力微扰（逐粒不同）
      p.color = (opts.cyan && Math.random() < 0.35) ? '#7FD8E8'
        : (Math.random() < 0.6 ? (baseColor || '#F5D76E') : COLORS[(Math.random() * COLORS.length) | 0]);
      p.rot = Math.random() * Math.PI;
      p.vr = (Math.random() - 0.5) * 7;
    }
  }

  function update(dt) {
    const s = dt / 1000;
    for (const p of pool) {
      if (!p.active) continue;
      p.life -= s;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * s;
      p.y += p.vy * s;
      p.vy += p.g * s;   // 重力（逐粒微扰）
      p.vx *= (1 - 0.9 * s); // 空气阻力
      p.rot += p.vr * s;
    }
  }

  function render(ctx) {
    for (const p of pool) {
      if (!p.active) continue;
      const a = p.life / p.max;
      const s = p.size * (0.5 + a * 0.8);
      ctx.save();
      ctx.translate(p.x, p.y);
      // 拖尾：沿速度反方向的短渐隐线
      ctx.globalAlpha = a * 0.5;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = s * 0.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-p.vx * 0.03, -p.vy * 0.03);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.rotate(p.rot);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      // 四角星形路径
      ctx.beginPath();
      ctx.moveTo(0, -s * 2);
      ctx.lineTo(s * 0.45, -s * 0.45);
      ctx.lineTo(s * 2, 0);
      ctx.lineTo(s * 0.45, s * 0.45);
      ctx.lineTo(0, s * 2);
      ctx.lineTo(-s * 0.45, s * 0.45);
      ctx.lineTo(-s * 2, 0);
      ctx.lineTo(-s * 0.45, -s * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function count() {
    let n = 0;
    for (const p of pool) if (p.active) n++;
    return n;
  }

  function clear() {
    for (const p of pool) p.active = false;
  }

  return { spawn: spawn, update: update, render: render, count: count, clear: clear };
})();