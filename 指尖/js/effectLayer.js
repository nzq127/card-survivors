/* effectLayer.js —— 批次二：特效分层架构 + 对象池
 * z 序：base(背景便签墙+光影/键盘/判定线/音符, 即 #game) → fx(光效) → particles(粒子)
 *       → post(后处理) → hud(HUD)
 * 每层独立 canvas，跨层混合用 CSS mix-blend-mode（screen/overlay/normal）；
 * 所有特效对象预分配对象池，禁止运行时 new；池满循环复用最老 */
window.SK = window.SK || {};
SK.FX = (function () {

  // ---- 通用对象池：预分配 + 环形游标（复用最老） ----
  function makePool(factory, size) {
    const items = [];
    for (let i = 0; i < size; i++) items.push(factory());
    let cursor = 0;
    return {
      items: items,
      acquire: function () { const it = items[cursor]; cursor = (cursor + 1) % size; return it; },
      each: function (fn) { for (let i = 0; i < items.length; i++) if (items[i].active) fn(items[i]); },
      count: function () { let n = 0; for (let i = 0; i < items.length; i++) if (items[i].active) n++; return n; },
      clear: function () { for (const it of items) it.active = false; }
    };
  }

  // base 层 = 现有 #game canvas（z1，source-over）
  const LAYERS = [
    { id: 'fx',        z: 2, blend: 'screen'  },  // 光柱/冲击波/光刃/键帽爆发/Combo 光环
    { id: 'particles', z: 3, blend: 'screen'  },  // 星形粒子/碎片/浮尘
    { id: 'post',      z: 4, blend: 'overlay' },  // 后处理模拟层（泛光/色差/径向模糊/色调）
    { id: 'hud',       z: 5, blend: 'normal'  }   // HUD/弹字/Ped/结算/倒计时
  ];

  const ctxs = {};
  const canvases = {};
  const SCALE = { post: 0.5 }; // 后处理层半分辨率渲染再放大，省一半填充率
  let inited = false;

  function init() {
    if (inited) return;
    inited = true;
    const host = document.body || document.documentElement || null;
    for (const L of LAYERS) {
      const cv = document.createElement('canvas');
      cv.id = 'fx-' + L.id;
      cv.style.position = 'fixed';
      cv.style.left = '0';
      cv.style.top = '0';
      cv.style.zIndex = String(L.z);
      cv.style.pointerEvents = 'none';   // 不拦截 base canvas 的点击
      cv.style.mixBlendMode = L.blend;   // 跨层混合
      if (host && host.appendChild) host.appendChild(cv);
      ctxs[L.id] = cv.getContext('2d');
      canvases[L.id] = cv;
    }
    resize();
  }

  function resize(dprOverride) {
    const dpr = dprOverride || Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    for (const L of LAYERS) {
      const cv = document.getElementById('fx-' + L.id);
      const c = ctxs[L.id];
      if (!c) continue;
      const sc = SCALE[L.id] || 1;
      if (cv) {
        cv.width = Math.max(1, Math.round(W * dpr * sc));
        cv.height = Math.max(1, Math.round(H * dpr * sc));
        cv.style.width = W + 'px';
        cv.style.height = H + 'px';
      }
      c.setTransform(dpr * sc, 0, 0, dpr * sc, 0, 0);
    }
  }

  function ctx(id) { return ctxs[id] || null; }
  function canvasOf(id) { return canvases[id] || null; }
  function scaleOf(id) { return SCALE[id] || 1; }

  // ---- 特效对象池（预分配，批次三起填充具体表现） ----
  const rings    = makePool(function () { return { active: false, x: 0, y: 0, r: 0, vr: 0, life: 0, max: 1, lw: 3, color: '#fff', trail: 0 }; }, 48);
  const pillars  = makePool(function () { return { active: false, x: 0, y: 0, w: 50, h: 300, life: 0, max: 1, color: '#F5D76E', core: true, phase: 0 }; }, 24);
  const shards   = makePool(function () { return { active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, life: 0, max: 1, size: 6, color: '#C9B6F5' }; }, 120);
  const bursts   = makePool(function () { return { active: false, x: 0, y: 0, life: 0, max: 1, spikes: 6 }; }, 24);
  const blades   = makePool(function () { return { active: false, y: 0, life: 0, max: 1, color: '#F5D76E' }; }, 8);
  const glowdots = makePool(function () { return { active: false, x: 0, y: 0, life: 0, max: 1, size: 3, color: '#fff' }; }, 64);

  return {
    makePool: makePool, LAYERS: LAYERS,
    init: init, resize: resize, ctx: ctx, canvasOf: canvasOf, scaleOf: scaleOf,
    rings: rings, pillars: pillars, shards: shards,
    bursts: bursts, blades: blades, glowdots: glowdots
  };
})();