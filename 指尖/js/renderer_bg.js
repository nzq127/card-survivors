/* renderer_bg.js —— 便签墙背景（批次二完整：静态纸面 + 独立光影层）
 * 静态部分（一次绘制缓存，永不重绘/移动）：
 *   corkCanvas  软木底 + 暖橙滤镜 + 颗粒噪点 + 木孔斑块
 *   noteCanvas  三层便签 + 图钉（不含投影）
 *   topCanvas   中央薄纱 + 底部键盘区压暗 + HUD 底板 + 四角暗角
 * 投影部分：每张便签的硬边斜投影预渲染为 sprite，纸面不动、仅投影按太阳角度重摆
 * 光影部分（唯一动画源，全部正弦驱动、零每帧随机）：
 *   光晕呼吸(9s) + 椭圆漂移(21s) / 窗格漏光带(7/11/13/17s 错相位 + 25s 斜向平移) /
 *   浮尘 / 纸面受光乘法层(14s)；半分辨率渲染后 lighter 放大合成
 */
window.SK = window.SK || {};
SK.BG = (function () {

  const HD = SK.HandDraw;
  const PAPERS = ['#F2E2BE', '#E8D3A5', '#D9BE8A', '#F5EBD0'];
  const PIN_COLORS = ['#C0392B', '#27AE60', '#F1C40F'];
  const CORK_DOTS = ['#6B4423', '#A9784A', '#8A5A2B'];
  const TAU = Math.PI * 2;

  let ctx = null, W = 0, H = 0, dpr = 1;
  let corkCanvas = null, noteCanvas = null, topCanvas = null;
  let lightCanvas = null, lctx = null;
  let shadowSprites = [];
  let dust = [];
  let lastT = 0;
  let bandGrads = [];   // 窗格漏光带渐变缓存（resize 失效）
  let haloGrad = null;  // 主光晕渐变缓存（原点坐标系）

  function init(c) { ctx = c; }

  function resize(w, h, c, dprOverride) {
    W = w; H = h; ctx = c;
    dpr = dprOverride || Math.min(window.devicePixelRatio || 1, 2);
    bandGrads = [];
    haloGrad = null;
    buildStatic();
    // 光影层：半分辨率渲染再放大（省一半填充率）
    lightCanvas = document.createElement('canvas');
    lightCanvas.width = Math.max(1, Math.round(W / 2));
    lightCanvas.height = Math.max(1, Math.round(H / 2));
    lctx = lightCanvas.getContext('2d');
    // 浮尘粒子（独立种子，不影响便签墙随机序列）
    const dr = HD.rng(555);
    dust = [];
    for (let i = 0; i < 8; i++) {
      dust.push({
        bx: W * 0.4 + dr() * W * 0.55,
        y: dr() * H * 0.75,
        sp: 6 + dr() * 6,          // 6~12px/s 向上
        ph: dr() * TAU,
        band: i % 4
      });
    }
  }

  // ---- 手撕边圆角矩形路径：每条边 5 段 ±1.5px 随机凹凸 ----
  function tornPath(c, w, h, rand) {
    const hw = w / 2, hh = h / 2;
    const r = Math.min(w, h) * 0.12;
    const pts = [];
    function seg(x0, y0, x1, y1, nx, ny, n) {
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const b = (rand() - 0.5) * 3;
        pts.push([x0 + (x1 - x0) * t + nx * b, y0 + (y1 - y0) * t + ny * b]);
      }
    }
    function arc(cx, cy, a0, a1) {
      for (let i = 0; i < 3; i++) {
        const a = a0 + (a1 - a0) * i / 3;
        const b = (rand() - 0.5) * 2;
        pts.push([cx + Math.cos(a) * (r + b), cy + Math.sin(a) * (r + b)]);
      }
    }
    seg(-hw + r, -hh, hw - r, -hh, 0, -1, 5);
    arc(hw - r, -hh + r, -Math.PI / 2, 0);
    seg(hw, -hh + r, hw, hh - r, 1, 0, 5);
    arc(hw - r, hh - r, 0, Math.PI / 2);
    seg(hw - r, hh, -hw + r, hh, 0, 1, 5);
    arc(-hw + r, hh - r, Math.PI / 2, Math.PI);
    seg(-hw, hh - r, -hw, -hh + r, -1, 0, 5);
    arc(-hw + r, -hh + r, Math.PI, Math.PI * 1.5);
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  }

  // ---- 投影 sprite：硬边斜投影预渲染（不模糊），之后仅重摆位置/角度 ----
  function makeShadowSprite(w, h, rand) {
    const M = 16;
    const sw = w + M * 2, sh = h + M * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(sw * dpr));
    cv.height = Math.max(1, Math.round(sh * dpr));
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.translate(sw / 2, sh / 2);
    c.fillStyle = 'rgba(90,55,20,0.35)';
    tornPath(c, w, h, rand);
    c.fill();
    return { canvas: cv, w: sw, h: sh };
  }

  // ---- 单张便签（纸面，不含投影）----
  function drawNote(c, x, y, w, h, rot, paper, rand, alpha) {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.globalAlpha = alpha;

    c.fillStyle = paper;
    tornPath(c, w, h, rand);
    c.fill();
    c.strokeStyle = 'rgba(120,90,50,0.35)';
    c.lineWidth = 1;
    c.stroke();

    c.save();
    c.clip();
    // 细密横向纤维线
    c.strokeStyle = 'rgba(122,90,48,0.06)';
    c.lineWidth = 1;
    for (let fy = -h / 2; fy < h / 2; fy += 3) {
      c.beginPath();
      c.moveTo(-w / 2, fy);
      c.lineTo(w / 2, fy);
      c.stroke();
    }
    // 1~2 块淡黄水渍
    const stains = 1 + ((rand() * 2) | 0);
    for (let i = 0; i < stains; i++) {
      c.fillStyle = 'rgba(250,238,170,0.1)';
      c.beginPath();
      c.ellipse((rand() - 0.5) * w * 0.6, (rand() - 0.5) * h * 0.6,
        w * (0.12 + rand() * 0.12), h * (0.1 + rand() * 0.1), rand() * 3, 0, 7);
      c.fill();
    }
    // 4~6 行短横线模拟手写笔迹
    const lines = 4 + ((rand() * 3) | 0);
    c.strokeStyle = 'rgba(80,55,25,0.4)';
    c.lineWidth = 1.2;
    c.lineCap = 'round';
    for (let i = 0; i < lines; i++) {
      const ly = -h / 2 + 10 + (i + rand() * 0.6) * (h - 20) / lines;
      const lx0 = -w / 2 + 8 + rand() * 6;
      const lx1 = lx0 + w * (0.35 + rand() * 0.45);
      c.beginPath();
      c.moveTo(lx0, ly);
      c.lineTo(lx0 + (lx1 - lx0) * 0.4, ly + (rand() - 0.5) * 2);
      c.lineTo(lx1, ly + (rand() - 0.5) * 2);
      c.stroke();
    }
    c.restore();

    // 图钉：金属外环 + 彩色圆头 + 高光点 + 右下小投影
    const px = (rand() - 0.5) * w * 0.4, py = -h / 2 + 10;
    c.fillStyle = 'rgba(60,35,10,0.3)';
    c.beginPath();
    c.ellipse(px + 2, py + 2, 4.5, 3.5, 0, 0, 7);
    c.fill();
    c.strokeStyle = '#B9B9C2';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(px, py, 5, 0, 7);
    c.stroke();
    c.fillStyle = PIN_COLORS[(rand() * 3) | 0];
    c.beginPath();
    c.arc(px, py, 4, 0, 7);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.beginPath();
    c.arc(px - 1.5, py - 1.5, 1.4, 0, 7);
    c.fill();

    c.restore();
  }

  function mkCanvas() {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(W * dpr));
    cv.height = Math.max(1, Math.round(H * dpr));
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { cv, c };
  }

  // ---- 一次性绘制三层静态缓存 + 投影 sprite ----
  function buildStatic() {
    const cork = mkCanvas(), note = mkCanvas(), top = mkCanvas();
    corkCanvas = cork.cv; noteCanvas = note.cv; topCanvas = top.cv;
    const rand = HD.rng(97531); // 固定种子：每次加载同一面墙
    const canFilter = typeof cork.c.filter === 'string';

    // 1) 软木底：暖棕渐变 + 暖橙滤镜 + 颗粒噪点 + 木孔斑块
    const c0 = cork.c;
    const g = c0.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#C8925A');
    g.addColorStop(1, '#8A5A2B');
    c0.fillStyle = g;
    c0.fillRect(0, 0, W, H);
    c0.fillStyle = 'rgba(240,190,120,0.35)';
    c0.fillRect(0, 0, W, H);
    const nd = Math.min(26000, Math.round(W * H / 45));
    for (let i = 0; i < nd; i++) {
      c0.fillStyle = CORK_DOTS[(rand() * 3) | 0];
      c0.globalAlpha = 0.10 + rand() * 0.15;
      c0.fillRect(rand() * W, rand() * H, 1 + rand(), 1 + rand());
    }
    c0.globalAlpha = 1;
    for (let i = 0; i < 46; i++) {
      const bx = rand() * W, by = rand() * H, br = 6 + rand() * 22;
      c0.fillStyle = 'rgba(90,55,25,0.06)';
      c0.beginPath();
      c0.ellipse(bx, by, br, br * (0.5 + rand() * 0.6), rand() * 3, 0, 7);
      c0.fill();
    }

    // 2) 三层便签：边缘密集成画框，中央稀疏低对比；投影做 sprite
    shadowSprites = [];
    const notes = [];
    function addNote(x, y, lowC) {
      const depth = rand();
      const layer = depth < 0.3 ? 0 : depth < 0.7 ? 1 : 2;
      const w = layer === 0 ? 60 + rand() * 30 : layer === 1 ? 110 + rand() * 50 : 180 + rand() * 60;
      const h = w * (0.75 + rand() * 0.3);
      const yClamped = Math.min(y, H * 0.78 - h / 2 - 2); // 底部 22% 不放便签
      notes.push({
        x, y: yClamped, w, h, layer, lowC: !!lowC,
        rot: (rand() - 0.5) * (24 * Math.PI / 180),
        paper: PAPERS[(rand() * PAPERS.length) | 0],
        shadow: layer === 2 ? 6 + rand() * 4 : 4 + rand() * 4
      });
    }
    for (let i = 0; i < 8; i++) addNote(rand() * W, rand() * H * 0.12, false);
    for (let i = 0; i < 8; i++) addNote(rand() * W * 0.14, rand() * H * 0.76, false);
    for (let i = 0; i < 8; i++) addNote(W - rand() * W * 0.14, rand() * H * 0.76, false);
    for (let i = 0; i < 30; i++) {
      const x = rand() * W, y = rand() * H * 0.76;
      const inC = x > W * 0.2 && x < W * 0.8 && y > H * 0.14 && y < H * 0.72;
      if (inC && rand() > 0.12) continue;
      addNote(x, y, inC);
    }
    notes.sort(function (a, b) { return a.layer - b.layer; });

    for (const n of notes) {
      // sprite 先消耗 torn 随机序列，保持与批次一相同的墙面形态
      const sprite = makeShadowSprite(n.w, n.h, rand);
      shadowSprites.push({ x: n.x, y: n.y, rot: n.rot, sprite });
      const alpha = (n.layer === 0 ? 0.5 : n.layer === 1 ? 0.9 : 0.95) * (n.lowC ? 0.55 : 1);
      if (canFilter) note.c.filter = n.layer === 0 ? 'blur(2px)' : (n.layer === 2 ? 'blur(1px)' : 'none');
      drawNote(note.c, n.x, n.y, n.w, n.h, n.rot, n.paper, rand, alpha);
      if (canFilter) note.c.filter = 'none';
    }

    // 3) 顶层：中央薄纱 + 底部压暗 + HUD 底板 + 四角暗角
    const c2 = top.c;
    c2.fillStyle = 'rgba(90,55,20,0.10)';
    c2.fillRect(W * 0.2, H * 0.14, W * 0.6, H * 0.58);
    c2.fillStyle = 'rgba(30,18,8,0.3)';
    c2.fillRect(0, H * 0.78, W, H * 0.22);
    c2.fillStyle = 'rgba(60,35,10,0.4)';
    const hx = 10, hy = 10, hw = 215, hh = 125, hr = 10;
    c2.beginPath();
    c2.moveTo(hx + hr, hy);
    c2.arcTo(hx + hw, hy, hx + hw, hy + hh, hr);
    c2.arcTo(hx + hw, hy + hh, hx, hy + hh, hr);
    c2.arcTo(hx, hy + hh, hx, hy, hr);
    c2.arcTo(hx, hy, hx + hw, hy, hr);
    c2.closePath();
    c2.fill();
    const vg = c2.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(60,35,10,0)');
    vg.addColorStop(1, 'rgba(60,35,10,0.45)');
    c2.fillStyle = vg;
    c2.fillRect(0, 0, W, H);
  }

  // ---- 每帧合成：静态三层 + 动态投影 + 光影层 ----
  function draw(t, boost) {
    const dt = Math.min(0.05, Math.max(0.001, t - lastT || 0.016));
    lastT = t;
    const C = (window.SK && SK.CONFIG) || {};
    const anim = C.BG_LIGHT_ANIM !== false;
    const low = !!C.BG_LIGHT_LOW;
    const speed = C.BG_LIGHT_SCALE == null ? 1 : C.BG_LIGHT_SCALE;
    const tl = anim ? t * speed : 0; // scale=0 → 光影静止

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(corkCanvas, 0, 0, W, H);

    // 投影：太阳 40°~50° 来回(40s) → 长度 4~9px、方向偏转 ±3°；纸面不动
    let len = 6.5, deflect = 0;
    if (anim && !low && speed > 0) {
      const s40 = Math.sin(TAU * tl / 40);
      len = 6.5 + 2.5 * s40;
      deflect = 5 * s40 * 0.6 * Math.PI / 180;
    }
    const dir = Math.PI / 4 + deflect;
    const ox = Math.cos(dir) * len, oy = Math.sin(dir) * len;
    for (const s of shadowSprites) {
      ctx.save();
      ctx.translate(s.x + ox, s.y + oy);
      ctx.rotate(s.rot + deflect);
      ctx.drawImage(s.sprite.canvas, -s.sprite.w / 2, -s.sprite.h / 2, s.sprite.w, s.sprite.h);
      ctx.restore();
    }

    ctx.drawImage(noteCanvas, 0, 0, W, H);
    ctx.drawImage(topCanvas, 0, 0, W, H);

    if (!anim) return;

    // ---- 光影层（半分辨率，lighter 合成）----
    lctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    lctx.clearRect(0, 0, W, H);
    const bandA = [0, 0, 0, 0];

    if (!low) {
      // 窗格漏光带：4 条互质周期 7/11/13/17s 错相位 + 25s 斜向平移 ±15px
      const periods = [7, 11, 13, 17];
      const gshift = 15 / Math.SQRT2 * Math.sin(TAU * tl / 25);
      lctx.save();
      lctx.translate(gshift, gshift);
      for (let i = 0; i < 4; i++) {
        const a = 0.06 + 0.06 * (1 + Math.sin(TAU * tl / periods[i] + i * 1.7));
        bandA[i] = a;
        const ang = (135 + i * 8) * Math.PI / 180;
        const dx = Math.cos(ang), dy = Math.sin(ang);
        const px = -dy, py = dx;
        const OX = W * 0.95 + i * 26, OY = -H * 0.06;
        const wb = 60 + i * 25, L = H * 1.5;
        if (!bandGrads[i]) {
          const bg = lctx.createLinearGradient(OX + px * wb / 2, OY + py * wb / 2, OX - px * wb / 2, OY - py * wb / 2);
          bg.addColorStop(0, 'rgba(255,240,200,0)');
          bg.addColorStop(0.5, 'rgba(255,240,200,1)');
          bg.addColorStop(1, 'rgba(255,240,200,0)');
          bandGrads[i] = bg;
        }
        lctx.fillStyle = bandGrads[i];
        lctx.globalAlpha = a; // 透明度走 globalAlpha，渐变只建一次
        lctx.beginPath();
        lctx.moveTo(OX + px * wb / 2, OY + py * wb / 2);
        lctx.lineTo(OX - px * wb / 2, OY - py * wb / 2);
        lctx.lineTo(OX - px * wb / 2 + dx * L, OY - py * wb / 2 + dy * L);
        lctx.lineTo(OX + px * wb / 2 + dx * L, OY + py * wb / 2 + dy * L);
        lctx.closePath();
        lctx.fill();
        lctx.globalAlpha = 1;
      }
      lctx.restore();
    }

    // 主光晕呼吸：9s 脉动 0.45~0.75 + 21s 椭圆漂移（半径 ≤12px）
    // tier1 段位：背景光影提亮 15%（上限 0.75→0.86）
    const ha = 0.6 + 0.15 * Math.sin(TAU * tl / 9) + 0.11 * boost;
    const hx = W * 0.82 + 12 * Math.sin(TAU * tl / 21);
    const hy = H * 0.18 + 7 * Math.cos(TAU * tl / 21);
    const hg = haloGrad || (haloGrad = (function () {
      const g = lctx.createRadialGradient(0, 0, 10, 0, 0, 200);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.4, 'rgba(255,225,150,0.45)');
      g.addColorStop(1, 'rgba(255,225,150,0)');
      return g;
    })());
    lctx.save();
    lctx.translate(hx, hy);
    lctx.globalAlpha = ha;
    lctx.fillStyle = hg;
    lctx.beginPath();
    lctx.arc(0, 0, 200, 0, 7);
    lctx.fill();
    lctx.restore();

    // 空气浮尘：光带范围内向上飘 + 正弦横摆 + 亮度随光带强度
    if (!low) {
      for (const p of dust) {
        p.y -= p.sp * dt;
        if (p.y < -10) { p.y = H * 0.75; p.bx = (p.bx + 137) % W; } // 出界底部重生（确定性）
        const x = p.bx + Math.sin(tl * 1.3 + p.ph) * 6;
        const inten = bandA[p.band] / 0.18;
        const fall = Math.max(0, 1 - p.y / (H * 0.8));
        lctx.globalAlpha = 0.15 + 0.5 * inten * fall;
        lctx.fillStyle = 'rgba(255,245,220,1)';
        lctx.beginPath();
        lctx.arc(x, p.y, 1 + (p.ph % 1), 0, 7);
        lctx.fill();
        lctx.globalAlpha = 1;
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(lightCanvas, 0, 0, W, H);

    // 纸面受光：暖色乘法层 0.02~0.06，14s 周期（阳光忽明忽暗错觉，不移动像素）
    const ra = 0.04 + 0.02 * Math.sin(TAU * tl / 14);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgba(255,236,205,' + ra.toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }

  return { init: init, resize: resize, draw: draw };
})();