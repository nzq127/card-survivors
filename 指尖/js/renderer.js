/* renderer.js —— 渲染总线：canvas/DPR/布局管理，按 z 序调度各美术模块
 * z 序：背景 → 键盘+判定线 → 音符 → 粒子 → HUD/弹字/Ped → 滤镜 → 结算面板 */
window.SK = window.SK || {};
SK.Renderer = (function () {

  let canvas = null, ctx = null, W = 0, H = 0;      // 窗口尺寸（CSS px）
  let viewW = 0, viewH = 0, viewX = 0, viewY = 0;   // 16:9 contain 视口（居中，四周背景铺满）
  let curDpr = 1;   // resize 实际使用的 DPR（档位上限后），beginFrame 必须同源，否则内容被放大裁切
  let safe = { top: 0, right: 0, bottom: 0, left: 0 }; // 刘海/挖孔安全区（CSS env 探测）
  const layout = {
    W: 0, H: 0, kbY: 0, kbH: 0, judgeY: 0,
    whites: [], blacks: [], playL: 0, playR: 0, portrait: false,
    ox: 0, oy: 0, winW: 0, winH: 0   // 视口偏移 + 窗口尺寸（触屏层坐标换算用）
  };

  function init(cv) {
    canvas = cv;
    ctx = cv.getContext('2d');
    SK.BG.init(ctx);
    SK.FX.init();          // 批次二：特效分层 canvas（fx/particles/post/hud）
    resize();
    window.addEventListener('resize', resize);
    // 档位变化即时重设分辨率（降档不抖：5s 冷却由 deviceProfile 保证）
    if (SK.Device && SK.Device.onTierChange) SK.Device.onTierChange(function () { resize(); });
  }

  // 分辨率自适应：devicePixelRatio 缩放，逻辑坐标为 CSS 像素
  // 档位限制 DPR：low=1 / mid=1.5 / high·ultra=2（弱机减像素即减填充率）
  function dprCap() {
    const t = SK.Device ? SK.Device.tier() : 'high';
    const cap = t === 'low' ? 1 : t === 'mid' ? 1.5 : 2;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  function resize() {
    const dpr = dprCap();
    curDpr = dpr;
    W = window.innerWidth;
    H = window.innerHeight;
    // 16:9 等比 contain：视口居中，四周由背景铺满（不留黑边）
    const ar = 16 / 9;
    if (W / H > ar) { viewH = H; viewW = H * ar; } else { viewW = W; viewH = W / ar; }
    viewX = (W - viewW) / 2;
    viewY = (H - viewH) / 2;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout.W = viewW;
    layout.H = viewH;
    layout.ox = viewX;
    layout.oy = viewY;
    layout.winW = W;
    layout.winH = H;
    layout.portrait = H > W;
    const r = SK.PIANO.layout(viewW, viewH);
    layout.whites = r.whites;
    layout.blacks = r.blacks;
    layout.kbY = r.kbY;
    layout.kbH = r.kbH;
    layout.judgeY = r.judgeY;
    layout.playL = viewW * 0.05;
    layout.playR = viewW * 0.95;
    safe = measureSafe();
    SK.BG.resize(W, H, ctx, dpr); // 背景按窗口尺寸重生成（固定种子 → 光影相位保留）
    SK.FX.resize(dpr);
  }

  // 刘海/挖孔安全区：CSS env() 探测；无 body / getComputedStyle 的环境（如测试桩）返回全 0
  function measureSafe() {
    const zero = { top: 0, right: 0, bottom: 0, left: 0 };
    try {
      if (!document.body) return zero;
      const p = document.createElement('div');
      p.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
        'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
      document.body.appendChild(p);
      const cs = window.getComputedStyle ? window.getComputedStyle(p) : null;
      const r = {
        top: cs ? (parseFloat(cs.paddingTop) || 0) : 0,
        right: cs ? (parseFloat(cs.paddingRight) || 0) : 0,
        bottom: cs ? (parseFloat(cs.paddingBottom) || 0) : 0,
        left: cs ? (parseFloat(cs.paddingLeft) || 0) : 0
      };
      document.body.removeChild(p);
      return r;
    } catch (e) { return zero; }
  }

  // 背景层用窗口坐标画满全窗口（不套视口偏移）→ 便签墙铺满四周，无黑边
  function drawBackground(t, boost) {
    const d = curDpr;
    ctx.save();
    ctx.setTransform(d, 0, 0, d, 0, 0);
    SK.BG.draw(t, boost || 0);
    ctx.restore();
  }
  function drawKeyboard(pressed, t, judgeGlow) { SK.PIANO.draw(ctx, pressed, t, judgeGlow || 0); }

  // 音符块 + 长按拖尾（拖尾向上延伸）；edge/hue 为 tier2 流动光边
  function drawNote(cx, yTop, w, h, label, seed, held, tailH, edge, hue) {
    if (tailH > 2) SK.NOTES.drawTail(ctx, cx, yTop - tailH, yTop, w, seed);
    SK.NOTES.drawBlock(ctx, cx, yTop, w, h, label, seed, held, edge || 0, hue || 0);
  }

  // HUD/弹字/Ped/结算 → hud 层；踏板滤镜 → post 层；光效/粒子由上层模块各自取层
  function hudCtx() { return SK.FX.ctx('hud') || ctx; }
  function drawHUD(stats, combo, maxCombo, comboPopAt, now) {
    SK.UI.drawHUD(hudCtx(), stats, combo, maxCombo, comboPopAt, now, safe, W);
  }
  function drawFeedback(feedbacks, now) {
    SK.UI.drawFeedback(hudCtx(), feedbacks, now, W, H);
  }
  function drawPedal(on, now) {
    SK.UI.drawPedal(hudCtx(), on, 22, layout.kbY - 34, now);
  }
  function pedalTint() {
    const pc = SK.FX.ctx('post') || ctx;
    SK.UI.pedalTint(pc, W, layout.kbY); // 踏板滤镜只覆盖键盘上方（画面+音符拖尾）
  }
  function drawResult(stats, acc, rating, openT) {
    SK.UI.drawResult(hudCtx(), stats, acc, rating, openT, W, H);
  }

  function keyAtPoint(x, y) { return SK.PIANO.keyAtPoint(x, y); }
  function noteX(note) { return SK.PIANO.noteX(note); }
  function noteW(note) { return SK.PIANO.noteW(note); }

  function ctxRef() { return ctx; }
  function layer(id) { return SK.FX.ctx(id) || ctx; }
  function size() { return { W: W, H: H }; }

  // 每帧统一设置各层变换：视口偏移 + 屏幕震动/屏沉偏移作用到全部层（post 层半分辨率）
  function beginFrame(dx, dy) {
    const d = curDpr; // 与 resize 同源，禁止再读原始 devicePixelRatio
    ctx.setTransform(d, 0, 0, d, (viewX + dx) * d, (viewY + dy) * d);
    for (const L of SK.FX.LAYERS) {
      const c = SK.FX.ctx(L.id);
      if (!c) continue;
      const sc = SK.FX.scaleOf(L.id);
      c.setTransform(d * sc, 0, 0, d * sc, (viewX + dx) * d * sc, (viewY + dy) * d * sc);
      c.clearRect(-viewX, -viewY, W, H); // 清全窗口（含 letterbox 区，震动溢出无残留）
    }
  }

  return {
    init: init, layout: layout, ctx: ctxRef, layer: layer, size: size, beginFrame: beginFrame,
    safeInsets: function () { return safe; },
    drawBackground: drawBackground, drawKeyboard: drawKeyboard,
    drawNote: drawNote, drawHUD: drawHUD, drawFeedback: drawFeedback,
    drawPedal: drawPedal, pedalTint: pedalTint, drawResult: drawResult,
    keyAtPoint: keyAtPoint, noteX: noteX, noteW: noteW
  };
})();