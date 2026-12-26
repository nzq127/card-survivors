/* renderer_notes.js —— 任务四：手绘风音符块
 * 淡紫填充 + 黑描边每边 1~2px 正弦扰动 + 右上白高光三角 + 底边纸片厚度 + 音名字(描边+填充+旋转)
 * hold：块体拉长、中间虚线纹理、首尾圆角封头 */
window.SK = window.SK || {};
SK.NOTES = (function () {

  const HD = SK.HandDraw;

  // 沿圆角矩形周长采样，法线方向加正弦扰动，生成手绘描边路径
  function handPath(c, x, y, w, h, r, seed) {
    const pts = [];
    const EDGE = 6, CORNER = 3;
    function edgePt(x0, y0, x1, y1, nx, ny, k, n) {
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const off = Math.sin(k * 2.1 + seed + t * 5) * 1.5; // 1~2px 正弦扰动
        pts.push([x0 + (x1 - x0) * t + nx * off, y0 + (y1 - y0) * t + ny * off]);
      }
    }
    function cornerPt(cx, cy, a0, a1) {
      for (let i = 0; i < CORNER; i++) {
        const a = a0 + (a1 - a0) * (i / CORNER);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
    edgePt(x + r, y, x + w - r, y, 0, -1, 1, EDGE);
    cornerPt(x + w - r, y + r, -Math.PI / 2, 0);
    edgePt(x + w, y + r, x + w, y + h - r, 1, 0, 2, EDGE);
    cornerPt(x + w - r, y + h - r, 0, Math.PI / 2);
    edgePt(x + w - r, y + h, x + r, y + h, 0, 1, 3, EDGE);
    cornerPt(x + r, y + h - r, Math.PI / 2, Math.PI);
    edgePt(x, y + h - r, x, y + r, -1, 0, 4, EDGE);
    cornerPt(x + r, y + r, Math.PI, Math.PI * 1.5);

    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  }

  // 长按拖尾：虚线纹理 + 首尾圆角封头
  function drawTail(c, cx, yTop, yBottom, w, seed) {
    if (yBottom - yTop < 4) return;
    const tw = w * 0.6;
    c.save();
    c.fillStyle = 'rgba(201,182,245,0.5)';
    c.beginPath();
    c.moveTo(cx - tw / 2, yTop);
    c.lineTo(cx + tw / 2, yTop);
    c.lineTo(cx + tw / 2, yBottom);
    c.lineTo(cx - tw / 2, yBottom);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(20,26,40,0.55)';
    c.lineWidth = 1.6;
    c.stroke();
    // 中间虚线纹理
    c.strokeStyle = 'rgba(20,26,40,0.4)';
    c.lineWidth = 1.5;
    c.setLineDash([7, 7]);
    c.beginPath();
    c.moveTo(cx, yTop + 6);
    c.lineTo(cx, yBottom - 6);
    c.stroke();
    c.setLineDash([]);
    // 首尾圆角封头
    c.fillStyle = '#C9B6F5';
    c.strokeStyle = '#141a26';
    c.lineWidth = 2;
    for (const yy of [yTop, yBottom]) {
      c.beginPath();
      c.arc(cx, yy, tw / 2, 0, 7);
      c.fill();
      c.stroke();
    }
    c.restore();
  }

  // 音符头块；edge/hue：tier2 流动光边（HSL 色相缓慢偏移）
  function drawBlock(c, cx, yTop, w, h, label, seed, held, edge, hue) {
    const x = cx - w / 2;
    c.save();
    if (held) {
      c.shadowColor = '#F5D76E';
      c.shadowBlur = 16;
    }
    c.fillStyle = '#C9B6F5';
    handPath(c, x, yTop, w, h, Math.min(8, w * 0.3), seed);
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = '#141a26';
    c.lineWidth = 2.5;
    handPath(c, x, yTop, w, h, Math.min(8, w * 0.3), seed);
    c.stroke();
    // tier2：描边流动光边（复用当前路径，色相由调用方按 3s 周期偏移）
    if (edge > 0) {
      c.strokeStyle = 'hsl(' + ((hue || 0) | 0) + ',85%,65%)';
      c.globalAlpha = edge * 0.9;
      c.lineWidth = 2.5;
      c.stroke();
      c.globalAlpha = 1;
    }

    // 右上白色高光三角
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.beginPath();
    c.moveTo(x + w - w * 0.34, yTop + 3);
    c.lineTo(x + w - 3, yTop + 3);
    c.lineTo(x + w - 3, yTop + h * 0.42);
    c.closePath();
    c.fill();

    // 底边深色"纸片厚度"边
    c.strokeStyle = 'rgba(20,26,40,0.45)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(x + 3, yTop + h + 1.5);
    c.lineTo(x + w - 3, yTop + h + 1.5);
    c.stroke();

    // 音名字母：描边→填充，轻微旋转 -3°~3°
    const rand = HD.rng(seed + 7);
    c.save();
    c.translate(cx, yTop + h / 2);
    c.rotate((rand() - 0.5) * 0.105);
    c.font = 'bold ' + Math.max(12, h * 0.62) + 'px "Segoe Print","Comic Sans MS",sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(20,26,38,0.9)';
    c.strokeText(label, 0, 1);
    c.fillStyle = '#F7F5EF';
    c.fillText(label, 0, 1);
    c.restore();
    c.restore();
  }

  // 仅构建块体路径（彩虹残影描边用）
  function blockPath(c, cx, yTop, w, h, seed) {
    handPath(c, cx - w / 2, yTop, w, h, Math.min(8, w * 0.3), seed);
  }

  return { drawBlock: drawBlock, drawTail: drawTail, blockPath: blockPath };
})();