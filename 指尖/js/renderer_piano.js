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

  function draw(c, pressed, t, judgeGlow) {
    const x0 = whites[0].x, x1 = whites[7].x + whites[7].w;

    // ---- 判定线：键盘上沿，静态紫虚线 + 固定不规则边（无逐帧扰动）----
    c.save();
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(201,182,245,0.28)'; // 光晕底
    c.lineWidth = 7;
    c.beginPath();
    let first = true;
    for (let x = x0 - 10; x <= x1 + 10; x += 14) {
      const py = judgeY + Math.sin(x * 0.09) * 1.2 + Math.sin(x * 0.23 + 1.7) * 0.8; // 静态扰动
      if (first) { c.moveTo(x, py); first = false; } else c.lineTo(x, py);
    }
    c.stroke();
    c.strokeStyle = '#C9B6F5';
    c.lineWidth = 3;
    c.setLineDash([12, 8]);
    c.stroke();
    c.setLineDash([]);
    // tier2 段位：判定线常驻发光（alpha 0.4 呼吸，周期 1.5s，由调用方传入）
    if (judgeGlow > 0) {
      c.strokeStyle = 'rgba(245,215,110,' + judgeGlow.toFixed(3) + ')';
      c.lineWidth = 6;
      c.stroke(); // 复用当前路径
    }
    c.restore();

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

  return { layout: layout, draw: draw, keyAtPoint: keyAtPoint, noteX: noteX, noteW: noteW, judgeY: function () { return judgeY; } };
})();