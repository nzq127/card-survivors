/* handdraw.js —— 手绘风格工具库：抖动描边、种子随机、纸张噪点、手写文字
 * 所有"铅笔手绘感"的绘制都集中在这里，供 renderer / editor 复用 */
window.SK = window.SK || {};
SK.HandDraw = (function () {

  // mulberry32 种子随机数：保证同一元素的抖动轨迹稳定，不会每帧乱闪
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 抖动直线：把线段分段并沿法线方向随机偏移 1~2px，模拟手抖铅笔线
  function jitterLine(ctx, x1, y1, x2, y2, seed, amp) {
    amp = amp == null ? 1.5 : amp;
    const rand = rng(seed);
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len; // 法线方向
    const segs = Math.max(4, Math.floor(len / 26));
    ctx.beginPath();
    ctx.moveTo(x1 + (rand() - 0.5) * amp, y1 + (rand() - 0.5) * amp);
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const off = (rand() - 0.5) * 2 * amp * (i === segs ? 0.4 : 1);
      ctx.lineTo(x1 + dx * t + nx * off, y1 + dy * t + ny * off);
    }
    ctx.stroke();
  }

  // 抖动矩形（UI 边框用）
  function jitterRect(ctx, x, y, w, h, seed, amp) {
    jitterLine(ctx, x, y, x + w, y, seed + 1, amp);
    jitterLine(ctx, x + w, y, x + w, y + h, seed + 2, amp);
    jitterLine(ctx, x + w, y + h, x, y + h, seed + 3, amp);
    jitterLine(ctx, x, y + h, x, y, seed + 4, amp);
  }

  // 抖动圆角矩形（音符块用）：只构建路径，由调用者 fill / stroke
  function jitterRoundRect(ctx, x, y, w, h, r, seed, amp) {
    const rand = rng(seed);
    const j = () => (rand() - 0.5) * 2 * amp;
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r + j(), y + j());
    ctx.lineTo(x + w - r + j(), y + j());
    ctx.quadraticCurveTo(x + w + j(), y + j(), x + w + j(), y + r + j());
    ctx.lineTo(x + w + j(), y + h - r + j());
    ctx.quadraticCurveTo(x + w + j(), y + h + j(), x + w - r + j(), y + h + j());
    ctx.lineTo(x + r + j(), y + h + j());
    ctx.quadraticCurveTo(x + j(), y + h + j(), x + j(), y + h - r + j());
    ctx.lineTo(x + j(), y + r + j());
    ctx.quadraticCurveTo(x + j(), y + j(), x + r + j(), y + j());
    ctx.closePath();
  }

  // 抖动圆（月亮轮廓等）
  function jitterCircle(ctx, cx, cy, r, seed, amp) {
    const rand = rng(seed);
    const N = 18;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const rr = r + (rand() - 0.5) * 2 * amp;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  // 手写感文字：先粗描边再填充，带轻微旋转抖动；align 可选 left/center/right
  function handText(ctx, text, x, y, size, fill, seed, align) {
    const rand = rng(seed || 1);
    ctx.save();
    ctx.font = 'bold ' + size + 'px "Segoe Print","Comic Sans MS","Microsoft YaHei",sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.translate(x, y);
    ctx.rotate((rand() - 0.5) * 0.05);
    ctx.lineWidth = Math.max(2, size * 0.16);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(20,26,38,0.85)';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  // 纸张颗粒噪点画布：叠加在整体画面之上营造纸质感
  function grainCanvas(size) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 190 + Math.random() * 65;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.random() * 26; // 低透明度噪点
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  return { rng, jitterLine, jitterRect, jitterRoundRect, jitterCircle, handText, grainCanvas };
})();