/* renderer_bg.js —— 任务一：厚涂油画质感《星月夜》背景
 * 径向渐变底 + 多层堆叠厚涂笔触漩涡（阿基米德螺线取点）+ 同心波纹星 + 毛边月亮 + 布纹噪点 */
window.SK = window.SK || {};
SK.BG = (function () {

  const HD = SK.HandDraw;
  const STROKE_COLORS = ['#7FB2E6', '#F5D76E', '#FFFFFF'];
  let ctx = null, W = 0, H = 0;
  let swirls = [], stars = [], moon = null, noisePat = null;

  function init(c) { ctx = c; }

  function resize(w, h, c) {
    W = w; H = h; ctx = c;
    build();
  }

  // 预计算笔触参数（种子随机，保证厚涂形态稳定不闪）
  function build() {
    const rand = HD.rng(987654321);
    const defs = [
      { fx: 0.28, fy: 0.34, fr: 0.30, layers: 10, spd: 0.09 },
      { fx: 0.62, fy: 0.26, fr: 0.22, layers: 9,  spd: -0.07 },
      { fx: 0.78, fy: 0.55, fr: 0.26, layers: 10, spd: 0.12 },
      { fx: 0.45, fy: 0.62, fr: 0.18, layers: 8,  spd: -0.10 },
      { fx: 0.12, fy: 0.66, fr: 0.14, layers: 8,  spd: 0.06 }
    ];
    swirls = defs.map(function (d) {
      const cx = d.fx * W, cy = d.fy * H;
      const R = d.fr * Math.min(W, H);
      const strokes = [];
      for (let L = 0; L < d.layers; L++) {
        const n = 10 + ((rand() * 6) | 0); // 每层螺线上的笔触数
        for (let i = 0; i < n; i++) {
          const f = (i + L * 0.35) / n;                 // 阿基米德螺线参数
          const theta = f * Math.PI * 3.2 + L * 0.7;
          strokes.push({
            theta: theta,
            r: R * (0.12 + 0.88 * f),
            ang: rand() * Math.PI * 2,          // 随机角度偏移
            len: 8 + rand() * 16,               // 粗短笔触
            lw: 6 + rand() * 8,                 // lineWidth 6~14
            alpha: 0.15 + rand() * 0.25,        // alpha 0.15~0.4
            color: STROKE_COLORS[(rand() * 3) | 0]
          });
        }
      }
      return { cx: cx, cy: cy, strokes: strokes, spd: d.spd, phase: rand() * 6.28 };
    });

    stars = [];
    for (let i = 0; i < 26; i++) {
      stars.push({
        x: rand() * W, y: rand() * H * 0.7,
        r: 1.5 + rand() * 2.5,
        rings: 4 + ((rand() * 5) | 0),   // 4~8 圈同心波纹
        phase: rand() * 6.28
      });
    }

    moon = { x: W * 0.85, y: H * 0.16, r: Math.min(W, H) * 0.055, edge: [] };
    for (let i = 0; i < 14; i++) {
      moon.edge.push({ a: rand() * 6.28, off: rand() * 3 - 1.5, r: rand() * 3 }); // 毛糙边缘扰动
    }

    // 离屏噪点（油画布纹）
    const nc = document.createElement('canvas');
    nc.width = nc.height = 180;
    const g = nc.getContext('2d');
    const img = g.createImageData(180, 180);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    noisePat = ctx.createPattern(nc, 'repeat');
  }

  function draw(t) {
    // 径向渐变底：中心 #2E6DA4 → 外 #0E2444
    const g = ctx.createRadialGradient(W / 2, H * 0.42, Math.min(W, H) * 0.12, W / 2, H * 0.42, Math.max(W, H) * 0.75);
    g.addColorStop(0, '#2E6DA4');
    g.addColorStop(1, '#0E2444');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 漩涡：整体缓慢自转 + 厚涂短笔触堆叠
    ctx.lineCap = 'round';
    for (const s of swirls) {
      ctx.save();
      ctx.translate(s.cx, s.cy);
      ctx.rotate(t * s.spd + s.phase);
      for (const st of s.strokes) {
        const x = Math.cos(st.theta) * st.r;
        const y = Math.sin(st.theta) * st.r * 0.8;
        ctx.strokeStyle = st.color;
        ctx.globalAlpha = st.alpha;
        ctx.lineWidth = st.lw;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(st.ang) * st.len / 2, y - Math.sin(st.ang) * st.len / 2);
        ctx.lineTo(x + Math.cos(st.ang) * st.len / 2, y + Math.sin(st.ang) * st.len / 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // 星星：中心亮点 + 同心圆波纹光晕 + 呼吸脉动
    for (const st of stars) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 + st.phase);
      ctx.fillStyle = 'rgba(245,215,110,' + (0.7 + 0.3 * pulse).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245,215,110,' + (0.10 + 0.12 * pulse).toFixed(3) + ')';
      ctx.lineWidth = 1.2;
      for (let k = 1; k <= st.rings; k++) {
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r + k * 3.2, 0, 7);
        ctx.stroke();
      }
    }

    // 月亮：柠檬黄实心 + 径向光晕 + 毛糙边缘
    const m = moon;
    const mg = ctx.createRadialGradient(m.x, m.y, m.r * 0.5, m.x, m.y, m.r * 3.2);
    mg.addColorStop(0, 'rgba(245,215,110,0.5)');
    mg.addColorStop(1, 'rgba(245,215,110,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r * 3.2, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#F5D76E';
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,215,110,0.55)';
    ctx.lineWidth = 2;
    for (const e of m.edge) {
      ctx.beginPath();
      ctx.arc(m.x + Math.cos(e.a) * (m.r + e.off), m.y + Math.sin(e.a) * (m.r + e.off), m.r * 0.25 + e.r, 0, 7);
      ctx.stroke();
    }

    // 布纹噪点叠加
    if (noisePat) {
      ctx.save();
      ctx.globalAlpha = 0.06;
      ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = noisePat;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 整体压暗，保证紫色音符对比度
    ctx.fillStyle = 'rgba(8,12,30,0.22)';
    ctx.fillRect(0, 0, W, H);
  }

  return { init: init, resize: resize, draw: draw };
})();