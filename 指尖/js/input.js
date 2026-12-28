/* input.js —— 触屏主输入（Pointer Events）：8 轨道竖向触控带 + 多点和弦 + 滑奏 + Hold + pointercancel
 * 键盘 ASDF/HJKL/空格 保留为调试输入（不作为正式玩法）；键位映射来自 config.js KEY_MAP
 * 按下时刻用 performance.now() 事件级记录（不用帧时间，消除触屏采样整帧量化误差）
 * 判定偏移校准（-100~+100ms）存 localStorage，与 AudioEngine 路径 B 输出延迟补偿叠加生效 */
window.SK = window.SK || {};
SK.Input = (function () {

  const KEYMAP = SK.CONFIG.KEY_MAP;
  const KEY_NAMES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']; // 轨道序 = 左排 ASDF + 右排 HJKL
  const MAX_POINTS = 8;          // 多点上限（和弦同时按）
  const CALIB_KEY = 'sk_judge_offset';

  let onPress = null;      // (noteName, evNow) => void
  let onRelease = null;    // (noteName, evNow) => void
  let onPedal = null;      // (bool) => void
  let onCancel = null;     // () => void —— pointercancel（来电/切后台）：等同松手并触发暂停

  const keyboardDown = new Set();       // 按住的键盘按键（调试输入）
  const pointers = new Map();           // pointerId → { lane }，每个指针独立跟踪

  // ---- 判定偏移校准：触屏硬件 + 音频输出延迟，玩家自己对齐手感 ----
  let calibMs = 0;
  try {
    const v = localStorage.getItem(CALIB_KEY);
    if (v !== null) calibMs = Math.max(-100, Math.min(100, Number(v) || 0));
  } catch (e) { /* localStorage 不可用 → 不持久化，功能照常 */ }
  function setCalib(v) {
    calibMs = Math.max(-100, Math.min(100, Number(v) || 0));
    try { localStorage.setItem(CALIB_KEY, String(calibMs)); } catch (e) {}
  }
  function getCalib() { return calibMs; }

  // ---- 轨道带：8 条竖向触控带（键区间外延至相邻中点，平铺全宽；判定窗沿用键盘同一判定路径） ----
  function laneAt(vx) {
    const L = SK.Renderer.layout;
    const ws = L.whites;
    if (!ws || !ws.length) return -1;
    for (let i = 0; i < ws.length; i++) {
      const k = ws[i];
      const left = i === 0 ? 0 : (ws[i - 1].x + ws[i - 1].w + k.x) / 2;
      const right = i === ws.length - 1 ? L.W : (k.x + k.w + ws[i + 1].x) / 2;
      if (vx >= left && vx < right) return i;
    }
    return vx < 0 ? 0 : ws.length - 1;
  }

  // 防误触：左上/右上 HUD 区忽略（暂停按钮/FX 面板是 DOM，事件本就不落到 canvas）
  function hudBlocked(vx, vy) {
    const L = SK.Renderer.layout;
    return vy < 150 && (vx < 240 || vx > L.W - 240);
  }

  // 屏幕坐标 → 视口坐标（16:9 contain 视口偏移换算）
  function toView(e) {
    const L = SK.Renderer.layout;
    return { x: e.clientX - L.ox, y: e.clientY - L.oy };
  }
  function inView(p) {
    const L = SK.Renderer.layout;
    return p.x >= 0 && p.y >= 0 && p.x <= L.W && p.y <= L.H;
  }

  function pressDown(e) {
    const p = toView(e);
    if (!inView(p) || hudBlocked(p.x, p.y)) return;   // letterbox / HUD 区 → 一律忽略
    if (pointers.size >= MAX_POINTS) return;          // 多点上限：超出的点忽略
    const lane = laneAt(p.x);
    pointers.set(e.pointerId, { lane: lane });
    if (onPress) onPress(KEY_NAMES[lane], performance.now());
  }

  function movePointer(e) {
    const rec = pointers.get(e.pointerId);
    if (!rec) return;
    const p = toView(e);
    if (!inView(p)) { releasePointer(e.pointerId); return; } // 滑出视口 → 抬键
    if (hudBlocked(p.x, p.y)) return;                        // 滑入 HUD → 维持原轨道
    const lane = laneAt(p.x);
    if (lane !== rec.lane) {                                 // 滑奏：原轨道抬键、新轨道按下
      if (onRelease) onRelease(KEY_NAMES[rec.lane], performance.now());
      rec.lane = lane;
      if (onPress) onPress(KEY_NAMES[lane], performance.now());
    }
  }

  function releasePointer(pointerId) {
    const rec = pointers.get(pointerId);
    if (!rec) return;
    pointers.delete(pointerId);
    if (onRelease) onRelease(KEY_NAMES[rec.lane], performance.now());
  }

  function attach() {
    const cv = document.getElementById('game');
    if (cv) {
      cv.addEventListener('pointerdown', pressDown);
      cv.style.touchAction = 'none';
    }
    window.addEventListener('pointermove', movePointer);
    window.addEventListener('pointerup', function (e) { releasePointer(e.pointerId); });
    window.addEventListener('pointercancel', function (e) {  // 来电/切后台：等同松手并触发暂停
      releasePointer(e.pointerId);
      if (onCancel) onCancel();
    });

    // ---- 键盘调试输入（保留；e.repeat 防长按重复触发） ----
    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === ' ') {
        e.preventDefault(); // 防止页面滚动
        if (onPedal) onPedal(true);
        return;
      }
      const note = KEYMAP[k];
      if (note) {
        e.preventDefault();
        if (!keyboardDown.has(k)) {
          keyboardDown.add(k);
          if (onPress) onPress(note, performance.now());
        }
      }
    });

    window.addEventListener('keyup', function (e) {
      const k = e.key.toLowerCase();
      if (k === ' ') {
        if (onPedal) onPedal(false);
        return;
      }
      if (keyboardDown.has(k)) {
        keyboardDown.delete(k);
        if (onRelease) onRelease(KEYMAP[k], performance.now());
      }
    });

    // ---- 判定偏移滑条（FX 设置面板；原生 input[type=range]，触屏可拖） ----
    const rc = document.getElementById('rngCalib');
    if (rc) {
      rc.value = String(calibMs);
      const rv = document.getElementById('rngCalibVal');
      const show = function () { if (rv) rv.textContent = (calibMs > 0 ? '+' : '') + calibMs + 'ms'; };
      show();
      rc.addEventListener('input', function () { setCalib(Number(rc.value) || 0); show(); });
    }
  }

  function setCallbacks(c) {
    onPress = c.onPress;
    onRelease = c.onRelease;
    onPedal = c.onPedal;
    onCancel = c.onCancel || null;
  }

  return {
    attach: attach, setCallbacks: setCallbacks,
    getCalib: getCalib, setCalib: setCalib
  };
})();