/* renderer_piano.js —— 固定 8 键双排键盘（左排 ASDF / 右排 HJKL，中间 60px 分区间隔）
 * 键盘固定死：高度恒为画布 22%、贴底，不随谱面 / Combo / 踏板产生位移缩放倾斜；
 * 判定线固定于键盘上沿，静态手绘不规则边（无逐帧随机扰动）；resize 仅等比重绘 */
window.SK = window.SK || {};
SK.PIANO = (function () {

  // 双排布局：左排 4 键 + 右排 4 键
  const KEYS = [
    { key: 'A', note: 'C4', label: 'C', group: 0 }, { key: 'S', note: 'D4', label: 'D', group: 0 },
    { key: 'D', note: 'E4', label: 'E', group: 0 }, { key: 'F', note: 'F4', label: 'F', group: 0 },
    { key: 'H', note: 'G4', label: 'G', group: 1 }, { key: 'J', note: 'A4', label: 'A', group: 1 },
    { key: 'K', note: 'B4', label: 'B', group: 1 }, { key: 'L', note: 'C5', label: 'C', group: 1 }
  ];
  const GAP = 60; // 左右手分区间隔（px）
  const BOX_H = 26; // 判定框高度 = 音符高度（单一来源，main.js 读取 SK.PIANO.boxH）

  let whites = [], judgeY = 0, kbY = 0, kbH = 0;

  function layout(W, H) {
    kbH = H * 0.22;   // 固定高度：画布 22%
    kbY = H - kbH;    // 贴底固定
    const pad = W * 0.05;
    const wW = (W - pad * 2 - GAP) / 8;
    whites = KEYS.map(function (k, i) {
      const gi = k.group === 0 ? i : i - 4;               // 组内序号
      const gx = pad + (k.group === 1 ? 4 * wW + GAP : 0); // 右排起点
      return { key: k.key, note: k.note, label: k.label, x: gx + gi * wW, y: kbY, w: wW, h: kbH, seed: 100 + i * 17 };
    });
    judgeY = kbY; // 判定线 = 键盘上沿，固定
    return { whites: whites, blacks: [], judgeY: judgeY, kbY: kbY, kbH: kbH };
  }

  // 白键路径：梯形透视（底比顶宽）+ 底部圆角 4px（静态手绘感，种子固定）
  function whitePath(c, k, dy) {
    const ins = k.w * 0.07, r = 4;
    const y0 = k.y + dy, y1 = k.y + k.h + dy;
    c.beginPath();
    c.moveTo(k.x + ins, y0);
    c.lineTo(k.x + k.w - ins, y0);
    c.lineTo(k.x + k.w, y1 - r);
    c.quadraticCurveTo(k.x + k.w, y1, k.x + k.w - r, y1);
    c.lineTo(k.x + r, y1);
    c.quadraticCurveTo(k.x, y1, k.x, y1 - r);
    c.closePath();
  }

  // 圆角矩形路径（判定框用）
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function draw(c, pressed, t, judgeGlow) {
    const x0 = whites[0].x, x1 = whites[7].x + whites[7].w;

    // ---- 8 个白键 ----
    for (const k of whites) {
      const down = pressed.has(k.key);
      const dy = down ? -2 : 0; // 按下上移（批次二再加强为弹起+闪光）
      const g = c.createLinearGradient(0, k.y, 0, k.y + k.h);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(1, '#DCE3EA');
      c.fillStyle = g;
      whitePath(c, k, dy);
      c.fill();
      if (down) { // 按下高亮
        c.fillStyle = 'rgba(127,178,230,0.35)';
        whitePath(c, k, dy);
        c.fill();
      }
      // 右侧 1px 阴影模拟立体厚度
      c.strokeStyle = 'rgba(20,26,40,0.35)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(k.x + k.w - 1, k.y + 3 + dy);
      c.lineTo(k.x + k.w - 1, k.y + k.h - 5 + dy);
      c.stroke();
      c.strokeStyle = '#141a26';
      c.lineWidth = 2;
      whitePath(c, k, dy);
      c.stroke();
      // 键位字母 + 音名标注
      c.textAlign = 'center';
      c.fillStyle = down ? '#2E6DA4' : '#5a6f8f';
      c.font = 'bold ' + Math.max(14, k.w * 0.3) + 'px "Segoe Print",sans-serif';
      c.fillText(k.key, k.x + k.w / 2, k.y + k.h - 30 + dy);
      c.fillStyle = down ? '#2E6DA4' : '#8a94a6';
      c.font = Math.max(10, k.w * 0.2) + 'px sans-serif';
      c.fillText(k.note, k.x + k.w / 2, k.y + k.h - 12 + dy);
    }

    // ---- 判定叠层（§1）：暗底带 + 暖金主线 + 外发光 + 两端内指箭头 + 每键判定框 ----
    const jy = judgeY;
    c.save();
    // 线下方半透明暗色底带（高 24px），便签墙背景上也能看清
    c.fillStyle = 'rgba(60,35,10,0.28)';
    c.fillRect(x0, jy, x1 - x0, 24);
    // 外发光 16px + 8px，再画 5px 暖金主线
    c.lineCap = 'round';
    c.shadowColor = '#F5D76E';
    c.shadowBlur = 16;
    c.strokeStyle = 'rgba(245,215,110,0.5)';
    c.lineWidth = 6;
    c.beginPath(); c.moveTo(x0, jy); c.lineTo(x1, jy); c.stroke();
    c.shadowBlur = 8;
    c.strokeStyle = '#F5D76E';
    c.lineWidth = 5;
    c.beginPath(); c.moveTo(x0, jy); c.lineTo(x1, jy); c.stroke();
    c.shadowBlur = 0;
    // tier2 段位呼吸发光叠加
    if (judgeGlow > 0) {
      c.strokeStyle = 'rgba(245,215,110,' + judgeGlow.toFixed(3) + ')';
      c.lineWidth = 8;
      c.beginPath(); c.moveTo(x0, jy); c.lineTo(x1, jy); c.stroke();
    }
    // 两端向内三角箭头 ▸ ◂
    c.fillStyle = '#F5D76E';
    c.beginPath(); // 左端指向右
    c.moveTo(x0 - 12, jy - 7);
    c.lineTo(x0 - 12, jy + 7);
    c.lineTo(x0 - 2, jy);
    c.closePath();
    c.fill();
    c.beginPath(); // 右端指向左
    c.moveTo(x1 + 12, jy - 7);
    c.lineTo(x1 + 12, jy + 7);
    c.lineTo(x1 + 2, jy);
    c.closePath();
    c.fill();
    // 每键判定框：与音符同宽高（w=键宽*0.72 下限18，h=BOX_H），中心对齐判定线
    c.strokeStyle = 'rgba(245,215,110,0.6)';
    c.lineWidth = 2;
    for (const k of whites) {
      const w = Math.max(18, k.w * 0.72);
      rr(c, k.x + k.w / 2 - w / 2, jy - BOX_H / 2, w, BOX_H, 6);
      c.stroke();
    }
    c.restore();
  }

  function keyAtPoint(x, y) {
    for (const k of whites) {
      if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return k.key;
    }
    return null;
  }

  function findKey(note) {
    for (const k of whites) if (k.note === note) return k;
    return null;
  }
  function noteX(note) {
    const k = findKey(note);
    return k ? k.x + k.w / 2 : 0;
  }
  function noteW(note) {
    const k = findKey(note);
    return k ? k.w * 0.72 : 30;
  }

  return { layout: layout, draw: draw, keyAtPoint: keyAtPoint, noteX: noteX, noteW: noteW, boxH: BOX_H, judgeY: function () { return judgeY; } };
})();