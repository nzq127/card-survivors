/* renderer_ui.js —— 任务五+六：纸张撕裂边结算面板 / Ped. 延音标识 / HUD / 判定弹字
 * 全部 canvas 手绘绘制，无外部资源 */
window.SK = window.SK || {};
SK.UI = (function () {

  const HD = SK.HandDraw;
  let tornPath = null;   // 结算面板撕裂边路径点（首次使用时生成）
  let pedalAt = -1;      // 踏板按下时刻（用于扩散光环）

  function easeOutBack(u) {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
  }

  // 四边不规则撕裂边路径点
  function buildTorn(w, h) {
    const rand = HD.rng(424242);
    const pts = [];
    const N = 26;
    for (let i = 0; i < N; i++) {
      const t = i / N;
      let x, y;
      if (t < 0.25) { const u = t / 0.25; x = u * w; y = (rand() - 0.5) * 7; }
      else if (t < 0.5) { const u = (t - 0.25) / 0.25; x = w + (rand() - 0.5) * 7; y = u * h; }
      else if (t < 0.75) { const u = (t - 0.5) / 0.25; x = (1 - u) * w; y = h + (rand() - 0.5) * 7; }
      else { const u = (t - 0.75) / 0.25; x = (rand() - 0.5) * 7; y = (1 - u) * h; }
      pts.push([x, y]);
    }
    return pts;
  }

  // 手绘波浪分隔线
  function wavyLine(c, x0, x1, y, seed) {
    c.beginPath();
    for (let x = x0; x <= x1; x += 6) {
      const yy = y + Math.sin(x * 0.12 + seed) * 1.6;
      if (x === x0) c.moveTo(x, yy); else c.lineTo(x, yy);
    }
    c.stroke();
  }

  // Combo 段位颜色：0-9白 / 10-29黄 / 30-49紫 / 50+彩虹流动（HSL 色相随时间偏移）
  function comboColor(combo, now) {
    if (combo < 10) return '#F7F5EF';
    if (combo < 30) return '#F5D76E';
    if (combo < 50) return '#C9B6F5';
    return 'hsl(' + ((now * 120) % 360).toFixed(0) + ',90%,65%)';
  }

  // ---------- HUD：分数 + Combo（左上，安全区避让）+ 准确率（右上，缩字号） ----------
  function drawHUD(c, stats, combo, maxCombo, comboPopAt, now, ins, W) {
    ins = ins || { top: 0, right: 0, bottom: 0, left: 0 };
    const L = ins.left || 0, T = ins.top || 0, Rt = ins.right || 0;
    HD.handText(c, 'SCORE', 18 + L, 30 + T, 13, '#F7F5EF', 11);
    HD.handText(c, String(stats.score).padStart(7, '0'), 18 + L, 56 + T, 22, '#F5D76E', 12);
    if (combo > 0) {
      const u = Math.max(0, 1 - (now - comboPopAt) / 250);
      const scale = 1 + 1.0 * u * Math.cos(u * 5);          // 放大 2.0 倍回弹
      const rot = (8 * Math.PI / 180) * u * Math.sin(u * 7); // 旋转 ±8°
      const col = comboColor(combo, now);
      if (u > 0.01) { // 扩散光环
        c.save();
        c.globalAlpha = u * 0.5;
        c.strokeStyle = col;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(60 + L, 86 + T, 24 + (1 - u) * 50, 0, 7);
        c.stroke();
        c.restore();
      }
      c.save();
      c.translate(20 + L, 90 + T);
      c.rotate(rot);
      c.scale(scale, scale);
      HD.handText(c, combo + ' COMBO', 0, 0, 18, col, 13);
      c.restore();
      c.font = 'bold 11px "Segoe Print",sans-serif';
      c.textAlign = 'left';
      c.fillStyle = 'rgba(247,245,239,0.75)';
      c.fillText('MAX ' + maxCombo, 22 + L, 108 + T);
    }
    // 准确率：右上（暂停按钮/FX 齿轮下方），避开安全区
    const j = stats.judged || 0;
    const acc = j ? (stats.perfect + 0.72 * stats.good + 0.45 * stats.ok) / j : 1;
    HD.handText(c, 'ACC ' + (acc * 100).toFixed(1) + '%', (W || 1280) - Rt - 16, 112 + T, 14, 'rgba(247,245,239,0.9)', 17, 'right');
  }

  // ---------- 判定弹字 ----------
  function drawFeedback(c, feedbacks, now, W, H) {
    for (const f of feedbacks) {
      const age = (now - f.born) / f.life;
      if (age >= 1) continue;
      const scale = age < 0.15 ? 1 + 0.3 * (age / 0.15) : 1.3 - 0.3 * age;
      c.save();
      c.globalAlpha = 1 - age * age;
      c.font = 'bold ' + (44 * scale) + 'px "Segoe Print","Comic Sans MS",sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 7;
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(20,26,38,0.9)';
      const y = H * 0.35 - age * 26;
      c.strokeText(f.text, W / 2, y);
      c.fillStyle = f.color;
      c.fillText(f.text, W / 2, y);
      c.restore();
    }
  }

  // ---------- Ped. 标识 ----------
  function drawPedal(c, on, x, y, now) {
    if (on && pedalAt < 0) pedalAt = now;
    if (!on) pedalAt = -1;
    const scale = on ? 1.15 : 1;
    c.save();
    c.translate(x + 24, y - 8);
    c.scale(scale, scale);
    if (on) {
      // 外发光 + 扩散光环
      const g = c.createRadialGradient(0, 0, 4, 0, 0, 34);
      g.addColorStop(0, 'rgba(74,222,128,0.5)');
      g.addColorStop(1, 'rgba(74,222,128,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, 34, 0, 7);
      c.fill();
      const ring = ((now - pedalAt) % 900) / 900;
      c.strokeStyle = 'rgba(74,222,128,' + (0.6 * (1 - ring)).toFixed(3) + ')';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(0, 0, 16 + ring * 26, 0, 7);
      c.stroke();
    }
    HD.handText(c, 'Ped.', -22, 6, 22, on ? '#4ADE80' : 'rgba(74,222,128,0.75)', 31);
    c.strokeStyle = on ? '#4ADE80' : 'rgba(74,222,128,0.6)';
    c.lineWidth = 2;
    HD.jitterRect(c, -26, 10, 56, 11, 32, 1.2);
    c.restore();
  }

  // 踏板淡黄滤镜
  function pedalTint(c, W, H) {
    c.fillStyle = 'rgba(245,215,110,0.08)';
    c.fillRect(0, 0, W, H);
  }

  // ---------- 结算面板：纸张撕裂边 + 波浪分隔线 + 缩放回弹 ----------
  function drawResult(c, stats, acc, rating, openT, W, H) {
    const pw = Math.min(430, W * 0.86), ph = 356;
    if (!tornPath) tornPath = buildTorn(pw, ph);
    const u = Math.min(1, openT / 0.3);
    const s = easeOutBack(u);

    c.save();
    c.translate(W / 2, H / 2 - 20);
    c.scale(s, s);
    c.translate(-pw / 2, -ph / 2);

    // 纸张底 + 撕裂边
    c.fillStyle = '#F7F5EF';
    c.beginPath();
    c.moveTo(tornPath[0][0], tornPath[0][1]);
    for (let i = 1; i < tornPath.length; i++) c.lineTo(tornPath[i][0], tornPath[i][1]);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(27,58,107,0.6)';
    c.lineWidth = 2;
    c.stroke();

    // 细微横向纸纹线
    c.save();
    c.clip();
    c.strokeStyle = 'rgba(27,58,107,0.05)';
    c.lineWidth = 1;
    for (let y = 8; y < ph; y += 7) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(pw, y);
      c.stroke();
    }
    c.restore();

    // 标题 + 评级：黄填充 + 深蓝描边 + 轻微旋转
    c.save();
    c.translate(pw / 2, 40);
    c.rotate(-0.02);
    c.font = 'bold 26px "Segoe Print","Microsoft YaHei",sans-serif';
    c.textAlign = 'center';
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.strokeStyle = '#1B3A6B';
    c.strokeText('结算', 0, 0);
    c.fillStyle = '#F5D76E';
    c.fillText('结算', 0, 0);
    c.restore();

    c.save();
    c.translate(pw / 2, 118);
    c.rotate(0.03);
    c.font = 'bold 62px "Segoe Print","Comic Sans MS",sans-serif';
    c.textAlign = 'center';
    c.lineWidth = 7;
    c.lineJoin = 'round';
    c.strokeStyle = '#1B3A6B';
    c.strokeText(rating, 0, 0);
    c.fillStyle = '#F5D76E';
    c.fillText(rating, 0, 0);
    c.restore();

    // 数据行 + 波浪分隔线（行距压缩，给底部触摸按钮让位）
    const rows = [
      ['分数', String(stats.score)],
      ['最大连击', String(stats.maxCombo)],
      ['PERFECT', String(stats.perfect)],
      ['GOOD', String(stats.good)],
      ['OK', String(stats.ok)],
      ['MISS', String(stats.miss)],
      ['准确率', (acc * 100).toFixed(1) + '%']
    ];
    for (let i = 0; i < rows.length; i++) {
      const ry = 150 + i * 22;
      c.font = '14px "Segoe Print","Microsoft YaHei",sans-serif';
      c.textAlign = 'left';
      c.fillStyle = '#1B3A6B';
      c.fillText(rows[i][0], 46, ry);
      c.font = 'bold 14px "Segoe Print",sans-serif';
      c.textAlign = 'right';
      c.fillText(rows[i][1], pw - 46, ry);
      c.strokeStyle = 'rgba(27,58,107,0.25)';
      c.lineWidth = 1.2;
      wavyLine(c, 40, pw - 40, ry + 6, i * 2.3);
    }

    // 再来一次按钮：≥48px 触摸目标（手绘边框 + 暖金底）；空格 / 点击任意处同样重开（既有行为）
    const bw = 210, bh = 50, bx = pw / 2 - bw / 2, by = ph - 62;
    c.fillStyle = 'rgba(245,215,110,0.92)';
    c.fillRect(bx + 3, by + 3, bw - 6, bh - 6);
    HD.jitterRect(c, bx, by, bw, bh, 7, 1.6);
    c.font = 'bold 20px "Segoe Print","Microsoft YaHei",sans-serif';
    c.textAlign = 'center';
    c.fillStyle = '#5a3a1a';
    c.fillText('再来一次', pw / 2, by + 32);
    c.restore();
  }

  return {
    drawHUD: drawHUD, drawFeedback: drawFeedback,
    drawPedal: drawPedal, pedalTint: pedalTint,
    drawResult: drawResult
  };
})();