/* renderer.js —— 渲染总线：canvas/DPR/布局管理，按 z 序调度各美术模块
 * z 序：背景 → 键盘+判定线 → 音符 → 粒子 → HUD/弹字/Ped → 滤镜 → 结算面板 */
window.SK = window.SK || {};
SK.Renderer = (function () {

  let canvas = null, ctx = null, W = 0, H = 0;
  const layout = {
    W: 0, H: 0, kbY: 0, kbH: 0, judgeY: 0,
    whites: [], blacks: [], playL: 0, playR: 0, portrait: false
  };

  function init(cv) {
    canvas = cv;
    ctx = cv.getContext('2d');
    SK.BG.init(ctx);
    resize();
    window.addEventListener('resize', resize);
  }

  // 分辨率自适应：devicePixelRatio 缩放，逻辑坐标为 CSS 像素
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout.W = W;
    layout.H = H;
    layout.portrait = H > W;
    const r = SK.PIANO.layout(W, H);
    layout.whites = r.whites;
    layout.blacks = r.blacks;
    layout.kbY = r.kbY;
    layout.kbH = r.kbH;
    layout.judgeY = r.judgeY;
    layout.playL = W * 0.05;
    layout.playR = W * 0.95;
    SK.BG.resize(W, H, ctx);
  }

  function drawBackground(t) { SK.BG.draw(t); }
  function drawKeyboard(pressed, t) { SK.PIANO.draw(ctx, pressed, t); }

  // 音符块 + 长按拖尾（拖尾向上延伸）
  function drawNote(cx, yTop, w, h, label, seed, held, tailH) {
    if (tailH > 2) SK.NOTES.drawTail(ctx, cx, yTop - tailH, yTop, w, seed);
    SK.NOTES.drawBlock(ctx, cx, yTop, w, h, label, seed, held);
  }

  function drawHUD(stats, combo, maxCombo, comboPopAt, now) {
    SK.UI.drawHUD(ctx, stats, combo, maxCombo, comboPopAt, now);
  }
  function drawFeedback(feedbacks, now) {
    SK.UI.drawFeedback(ctx, feedbacks, now, W, H);
  }
  function drawPedal(on, now) {
    SK.UI.drawPedal(ctx, on, 22, layout.kbY - 34, now);
  }
  function pedalTint() { SK.UI.pedalTint(ctx, W, layout.kbY); } // 踏板滤镜只覆盖键盘上方（画面+音符拖尾）
  function drawResult(stats, acc, rating, openT) {
    SK.UI.drawResult(ctx, stats, acc, rating, openT, W, H);
  }

  function keyAtPoint(x, y) { return SK.PIANO.keyAtPoint(x, y); }
  function noteX(note) { return SK.PIANO.noteX(note); }
  function noteW(note) { return SK.PIANO.noteW(note); }

  function ctxRef() { return ctx; }
  function size() { return { W: W, H: H }; }

  return {
    init: init, layout: layout, ctx: ctxRef, size: size,
    drawBackground: drawBackground, drawKeyboard: drawKeyboard,
    drawNote: drawNote, drawHUD: drawHUD, drawFeedback: drawFeedback,
    drawPedal: drawPedal, pedalTint: pedalTint, drawResult: drawResult,
    keyAtPoint: keyAtPoint, noteX: noteX, noteW: noteW
  };
})();