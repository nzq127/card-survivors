/* renderer_notes.js —— 任务四：手绘风音符块
 * 淡紫填充 + 黑描边每边 1~2px 正弦扰动 + 右上白高光三角 + 底边纸片厚度 + 音名字(描边+填充+旋转)
 * hold：块体拉长、中间虚线纹理、首尾圆角封头 */
window.SK = window.SK || {};
SK.NOTES = (function () {

  const HD = SK.HandDraw;

  // 沿圆角矩形周长采样，法线方向加正弦扰动（原点坐标系，供 Path2D 缓存复用）
  function handPath(t, w, h, r, seed) {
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
    edgePt(r, 0, w - r, 0, 0, -1, 1, EDGE);
    cornerPt(w - r, r, -Math.PI / 2, 0);
    edgePt(w, r, w, h - r, 1, 0, 2, EDGE);
    cornerPt(w - r, h - r, 0, Math.PI / 2);
    edgePt(w - r, h, r, h, 0, 1, 3, EDGE);
    cornerPt(r, h - r, Math.PI / 2, Math.PI);
    edgePt(0, h - r, 0, r, -1, 0, 4, EDGE);
    cornerPt(r, r, Math.PI, Math.PI * 1.5);

    t.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) t.lineTo(pts[i][0], pts[i][1]);
    t.closePath();
  }

  // Path2D 缓存：同尺寸同 seed 的块体路径只构建一次，之后每帧仅 fill/stroke，零分配
  const pathCache = new Map();
  function pathFor(w, h, seed) {
    const key = seed + '|' + Math.round(w * 2) + '|' + Math.round(h * 2);
    let p = pathCache.get(key);
    if (!p) {
      p = new Path2D();
      handPath(p, w, h, Math.min(8, w * 0.3), seed);
      pathCache.set(key, p);
    }
    return p;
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
    const p = pathFor(w, h, seed);
    c.save();
    c.translate(cx - w / 2, yTop); // 路径为原点坐标，平移复用缓存
    if (held) {
      c.shadowColor = '#F5D76E';
      c.shadowBlur = 16;
    }
    c.fillStyle = '#C9B6F5';
    c.fill(p);
    c.shadowBlur = 0;
    c.strokeStyle = '#141a26';
    c.lineWidth = 2.5;
    c.stroke(p);
    // tier2：描边流动光边
    if (edge > 0) {
      c.strokeStyle = 'hsl(' + ((hue || 0) | 0) + ',85%,65%)';
      c.globalAlpha = edge * 0.9;
      c.lineWidth = 2.5;
      c.stroke(p);
      c.globalAlpha = 1;
    }

    // 右上白色高光三角
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.beginPath();
    c.moveTo(w - w * 0.34, 3);
    c.lineTo(w - 3, 3);
    c.lineTo(w - 3, h * 0.42);
    c.closePath();
    c.fill();

    // 底边深色"纸片厚度"边
    c.strokeStyle = 'rgba(20,26,40,0.45)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(3, h + 1.5);
    c.lineTo(w - 3, h + 1.5);
    c.stroke();

    // 音名字母：描边→填充，轻微旋转 -3°~3°
    const rand = HD.rng(seed + 7);
    c.save();
    c.translate(w / 2, h / 2);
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

  // 仅构建/取缓存路径（彩虹残影描边用）
  function blockPath(c, cx, yTop, w, h, seed) {
    c.save();
    c.translate(cx - w / 2, yTop);
    c.stroke(pathFor(w, h, seed));
    c.restore();
  }

  return { drawBlock: drawBlock, drawTail: drawTail, blockPath: blockPath, pathFor: pathFor };
})();