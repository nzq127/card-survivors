/* effects.js —— 批次三/四/五：命中特效 + Combo 段位递进 + 爆发态 + 后处理模拟
 * 约束：全部特效对象走预分配对象池，禁止运行时 new；只写 fx / particles / post / hud 层；
 * FLASH_SAFE 开启时光刃与泛白走局部方案，全屏亮度不突变；中央 60% 区域保证紫色音符可辨 */
window.SK = window.SK || {};
SK.Effects = (function () {

  const FX = SK.FX;
  const TAU = Math.PI * 2;

  // ---- 预分配池 ----
  const shatters  = FX.makePool(function () { return { active: false, cx: 0, yTop: 0, w: 0, h: 0, label: '', seed: 1, t: 0, shattered: false }; }, 24);
  const keycaps   = FX.makePool(function () { return { active: false, x: 0, y: 0, w: 0, h: 0, t: 0, spikes: true, purpleOnly: false }; }, 16);
  const flashes   = FX.makePool(function () { return { active: false, mode: 'local', x: 0, y: 0, t: 0, life: 1, alpha0: 0.45 }; }, 8);
  const texts     = FX.makePool(function () { return { active: false, text: '', color: '#fff', slot: 0, t: 0, life: 0.7, size: 44, lw: 7, rot: -15 }; }, 12);
  const floats    = FX.makePool(function () { return { active: false, x: 0, y: 0, t: 0, life: 0.5, text: '' }; }, 24);
  const holdSlots = FX.makePool(function () { return { active: false, cx: 0, w: 0, t: 0, note: '', scoreAcc: 0, shown: 0, acc: 0 }; }, 16);
  const blades    = FX.makePool(function () { return { active: false, x: 0, y: 0, half: 0, life: 0, max: 0.3, t: 0, trail: 2 }; }, 8);   // 爆发态光刃
  const afters    = FX.makePool(function () { return { active: false, x: 0, y: 0, w: 0, h: 0, label: '', seed: 1, hue: 0, t: 0, life: 0.5 }; }, 12); // 彩虹残影
  const edgeDots  = FX.makePool(function () { return { active: false, s: 0, phase: 0 }; }, 16);                                          // tier4 边缘光斑
  const judgeStack = [];

  const oc = document.createElement('canvas'); // Miss 灰片离屏源（预分配）
  oc.width = 220; oc.height = 64;
  const octx = oc.getContext('2d');

  let shakeFrames = 0, shakeDir = 1;
  let sinkT = -1;
  let tierFade = 1, tierFadeDir = 0;

  // ---- 段位状态 ----
  let comboVal = 0;
  let tierIdx = 0;          // 只升不降，断了褪完才归零
  let tierEnterT = 0;       // 升段 0.5s 淡入计时
  let broken = false;
  let burstOn = false, burstT = 0, burstFade = 0;
  let bloomSpike = 0;       // bloom 瞬时拉高（80ms 回落）
  let radialT = -1, radialX = 0, radialY = 0;
  let particleMul = 1;
  let postEnabled = true;
  let capOverride = null;
  let bloomCv = null, bloomCtx = null;   // bloom 四分之一分辨率离屏
  let beamGrad = null, beamKey = '';     // 星芒光束渐变缓存

  function tier() { return SK.Device.tier(); }
  function safe() { return SK.Device.flashSafe(); }
  function shakeOn() { return !!(window.SK.CONFIG && SK.CONFIG.SCREEN_SHAKE); }

  function capFor(t) { return t === 'low' ? 0 : t === 'mid' ? 3 : t === 'high' ? 4 : 5; }
  function effCap() { return capOverride == null ? capFor(tier()) : capOverride; }
  function effTier() { return Math.min(tierIdx, effCap()); }
  function tierFor(c) { return c < 10 ? 0 : c < 20 ? 1 : c < 30 ? 2 : c < 50 ? 3 : c < 100 ? 4 : 5; }
  function enter() { return Math.min(1, tierEnterT / 0.5) * tierFade; } // 升段淡入 × 褪去系数

  function setCombo(c) {
    comboVal = c;
    const nt = tierFor(c);
    if (nt > tierIdx) { tierIdx = nt; tierEnterT = 0; }
  }
  function comboBreak() { tierFadeDir = 1; broken = true; }
  function comboResume() { if (tierFade < 1) tierFadeDir = -1; }

  function enterBurst() {
    if (burstOn) return;
    burstOn = true; burstT = 0; burstFade = 0;
    if (SK.Audio.setPad) SK.Audio.setPad(true);
  }
  function exitBurst() {
    if (!burstOn) return;
    burstOn = false;
    if (SK.Audio.setPad) SK.Audio.setPad(false); // pad 1s 淡出
  }

  // ---- 档位裁剪表（最终四档） ----
  function cullFor(t) {
    if (t === 'low') return { pillar: 1, flash: 1, particles: 12, goodP: 6, shock: 0, shatter: 0, spikes: 0, shake: 0, expose: 0, after: 0, judgeFlash: 0, holdExtra: 0 };
    if (t === 'mid') return { pillar: 1, flash: 1, particles: 24, goodP: 14, shock: 2, shatter: 1, spikes: 1, shake: 1, expose: 1, after: 1, judgeFlash: 1, holdExtra: 1 };
    return { pillar: 1, flash: 1, particles: 32, goodP: 14, shock: 3, shatter: 1, spikes: 1, shake: 1, expose: 1, after: 2, judgeFlash: 1, holdExtra: 1 };
  }
  function cullList() {
    return ['low', 'mid', 'high', 'ultra'].map(function (t) {
      const c = cullFor(t);
      return t + ': 光柱' + c.pillar + ' 泛白' + c.flash + ' P粒子' + c.particles + ' G粒子' + c.goodP +
        ' 冲击波' + c.shock + ' 碎裂' + c.shatter + ' 光刺' + c.spikes + ' 震动' + c.shake +
        ' 曝光环' + c.expose + '(残影' + c.after + ') 判定线闪' + c.judgeFlash + ' Hold附加' + c.holdExtra +
        ' | 段位cap' + capFor(t) + ' bloom' + (t === 'low' || t === 'mid' ? 0 : 1) +
        ' 色差' + (t === 'ultra' ? 1 : 0) + ' 径向' + (t === 'ultra' ? 1 : 0) + ' 爆发态' + (t === 'ultra' ? 1 : 0);
    });
  }

  function flash(mode, x, y, alpha0, life) {
    const f = flashes.acquire();
    f.active = true; f.mode = mode; f.x = x; f.y = y; f.t = 0; f.life = life; f.alpha0 = alpha0;
  }
  function whiteFlash(x, y, alpha0) {
    if (safe()) flash('local', x, y, alpha0, 0.08);
    else flash('full', -1, -1, alpha0, 0.08);
  }
  function findKey(noteName) {
    const ws = SK.Renderer.layout.whites;
    for (let i = 0; i < ws.length; i++) if (ws[i].note === noteName) return ws[i];
    return null;
  }
  function pushText(text, color, isPerfect, size, lw, rot) {
    if (!text) return;
    if (isPerfect) { judgeStack.push(text); if (judgeStack.length > 4) judgeStack.shift(); }
    else judgeStack.length = 0;
    const slot = isPerfect ? judgeStack.length - 1 : 0;
    const t = texts.acquire();
    t.active = true; t.text = text; t.color = color; t.slot = slot; t.t = 0; t.life = 0.7;
    t.size = size || 44; t.lw = lw || 7; t.rot = rot == null ? -15 : rot;
  }
  function text(s, color) { pushText(s, color || '#79c47f', false, 36, 5, 0); }

  // ---- 命中 ----
  function hit(grade, x, y, geom, noteName, comboVal2) {
    const c = cullFor(tier());
    const isP = grade === 'perfect';
    const isGood = grade === 'good' || grade === 'ok';

    if (isP || isGood) whiteFlash(x, y, isP ? 0.45 : 0.2);
    if (isP && c.expose) {
      for (let k = 0; k <= c.after; k++) {
        const r = FX.rings.acquire();
        r.active = true; r.type = 'expose'; r.x = x; r.y = y;
        r.r = 0; r.vr = 400 / 0.12; r.life = 0.12; r.max = 0.12;
        r.lw = 3; r.color = '#ffffff'; r.trail = k; r.t = -k * 0.02;
      }
    }
    if (c.pillar) {
      const p = FX.pillars.acquire();
      p.active = true; p.x = x; p.y = y;
      p.w = isP ? 50 : 30; p.h = 300;
      p.life = 0.15; p.max = 0.15; p.t = 0; p.core = isP;
    }
    if (isP && c.shock) {
      for (let k = 0; k < c.shock; k++) {
        const r = FX.rings.acquire();
        r.active = true; r.type = 'shock'; r.x = x; r.y = y;
        r.r = 10; r.vr = 800; r.life = 0.2; r.max = 0.2;
        r.lw = 3; r.color = '#F5D76E'; r.trail = 1; r.t = -k * 0.04;
      }
    }
    const pc = Math.round((isP ? c.particles : c.goodP) * particleMul);
    if (pc) {
      SK.Particles.spawn(x, y, pc, isP ? null : '#C9B6F5',
        { speedMul: isP ? 2.5 : 1.6, life: isP ? 0.6 : 0.45, cyan: isP });
    }
    if (isP && c.shatter && geom) {
      const s = shatters.acquire();
      s.active = true; s.cx = geom.cx; s.yTop = geom.yTop; s.w = geom.w; s.h = geom.h;
      s.label = geom.label; s.seed = geom.seed; s.t = 0; s.shattered = false;
    }
    if ((isP || isGood) && noteName && c.pillar) {
      const wk = findKey(noteName);
      if (wk) {
        const kc = keycaps.acquire();
        kc.active = true; kc.x = wk.x; kc.y = wk.y; kc.w = wk.w; kc.h = wk.h;
        kc.t = 0; kc.spikes = isP && !!c.spikes; kc.purpleOnly = !isP;
      }
    }
    if (isP && shakeOn() && tier() !== 'low') shakeFrames = 2;
    // 后处理瞬时拉高：bloom 1.2→1.8 80ms 回落；径向模糊 60ms
    bloomSpike = 1.8;
    if (tier() === 'ultra') { radialT = 0; radialX = x; radialY = y; }
    // 爆发态：光刃 + 彩虹残影
    if (isP && effTier() >= 5) {
      const sz = SK.Renderer.size();
      const b = blades.acquire();
      b.active = true; b.x = x; b.y = y;
      b.half = safe() ? sz.W * 0.4 : sz.W * 0.62; // FLASH_SAFE → 局部长度
      b.life = 0.3; b.max = 0.3; b.t = 0; b.trail = 2;
      if (geom) {
        for (let k = 0; k < 4; k++) {
          const a = afters.acquire();
          a.active = true; a.x = geom.cx; a.y = geom.yTop;
          a.w = geom.w; a.h = geom.h; a.label = geom.label; a.seed = geom.seed;
          a.hue = k * 30; a.t = 0; a.life = 0.5;
        }
      }
    }
    if (isP) pushText('PERFECT!', '#F5D76E', true, 44, 7, -15);
    else pushText(grade === 'good' ? 'GOOD' : 'OK', '#C9B6F5', false, 36, 5, 0);
  }

  function miss(comboPos, comboVal2) {
    const c = cullFor(tier());
    flash('red', -1, -1, 0.12, 0.033);
    if (c.judgeFlash) flash('judge', -1, -1, 0.5, 0.15);
    sinkT = 0;
    comboBreak();
    if (comboPos && comboVal2 > 0) {
      octx.clearRect(0, 0, oc.width, oc.height);
      octx.font = 'bold 40px "Segoe Print","Comic Sans MS",sans-serif';
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillStyle = '#C9B6F5';
      octx.fillText(comboVal2 + ' COMBO', oc.width / 2, oc.height / 2);
      const cols = 3, rows = 2;
      const cw = oc.width / cols, ch = oc.height / rows;
      for (let i = 0; i < cols * rows; i++) {
        if (i === 5 && Math.random() < 0.5) continue;
        const s = FX.shards.acquire();
        s.active = true; s.kind = 'gray'; s.src = oc;
        s.cx0 = (i % cols) * cw; s.cy0 = ((i / cols) | 0) * ch;
        s.cw = cw; s.ch = ch;
        s.x = comboPos.x + (i % cols) * 12 - 12;
        s.y = comboPos.y + ((i / cols) | 0) * 14 - 7;
        s.vx = (Math.random() - 0.5) * 220;
        s.vy = -60 - Math.random() * 80;
        s.rot = 0; s.vr = (Math.random() - 0.5) * 10;
        s.life = 0.5; s.max = 0.5; s.size = 6; s.color = '#9aa4b2';
      }
    }
    pushText('MISS', '#e26d5a', false, 40, 6, 0);
  }

  // ---- Hold ----
  function syncHolds(arr) {
    const items = holdSlots.items;
    for (let i = 0; i < items.length; i++) {
      const slot = items[i];
      const src = arr[i];
      if (!src) { slot.active = false; continue; }
      slot.active = true;
      slot.cx = src.cx; slot.w = src.w; slot.t = src.t;
      slot.note = src.note || '';
      slot.scoreAcc = src.scoreAcc || 0;
    }
  }
  function holdCancel() { holdSlots.clear(); }
  function holdEnd(cx, early) {
    const jy = SK.Renderer.layout.judgeY;
    SK.Particles.spawn(cx, jy, Math.round((10 + ((Math.random() * 3) | 0)) * particleMul), '#F5D76E', { speedMul: 1.8, life: 0.5 });
    if (early) {
      flash('red', -1, -1, 0.1, 0.05);
      for (let i = 0; i < 4 + ((Math.random() * 2) | 0); i++) {
        const s = FX.shards.acquire();
        const ang = Math.random() * TAU;
        const sp = 100 + Math.random() * 140;
        s.active = true; s.kind = 'note'; s.src = null;
        s.x = cx; s.y = jy;
        s.vx = Math.cos(ang) * sp; s.vy = Math.sin(ang) * sp - 50;
        s.rot = Math.random() * TAU; s.vr = (Math.random() - 0.5) * 10;
        s.life = 0.45; s.max = 0.45; s.size = 5 + Math.random() * 4;
        s.color = Math.random() < 0.6 ? '#C9B6F5' : '#F7F5EF';
      }
    } else {
      const r = FX.rings.acquire();
      r.active = true; r.type = 'shock'; r.x = cx; r.y = jy;
      r.r = 6; r.vr = 500; r.life = 0.18; r.max = 0.18;
      r.lw = 2; r.color = '#C9B6F5'; r.trail = 0; r.t = 0;
    }
  }

  // ---- 段位对外接口 ----
  function bgBoost() { return effTier() >= 1 ? enter() : 0; }              // tier1 背景提亮
  function tailMul() { return effTier() >= 1 ? 1 + 0.5 * enter() : 1; }    // tier1 拖尾×1.5
  function noteEdge() { return effTier() >= 2 ? { glow: enter(), hue: (performance.now() / 3000 * 360) % 360 } : { glow: 0, hue: 0 }; }
  function judgeGlow() { return effTier() >= 2 ? 0.4 * (0.5 + 0.5 * Math.sin(performance.now() / 1500 * TAU)) * enter() : 0; }

  // ---- 自动降级钩子：先后处理 → 再粒子 → 最后 tier cap ----
  function onAutoDowngrade(n) {
    postEnabled = false;
    particleMul *= 0.6;
    capOverride = Math.max(0, (capOverride == null ? capFor(tier()) : capOverride) - 1);
  }

  // ---- 每帧推进（仅 PLAYING 调用） ----
  function update(dt) {
    const s = dt / 1000;
    if (shakeFrames > 0) shakeFrames--;
    if (sinkT >= 0) { sinkT += s; if (sinkT > 0.12) sinkT = -1; }
    // 段位褪去/恢复 + 褪完重置
    if (tierFadeDir === 1) {
      tierFade = Math.max(0, tierFade - dt / 500);
      if (tierFade === 0 && broken) { tierIdx = 0; broken = false; tierEnterT = 0; }
    } else if (tierFadeDir === -1) {
      tierFade = Math.min(1, tierFade + dt / 500);
      if (tierFade === 1) tierFadeDir = 0;
    }
    tierEnterT += s;
    // 爆发态进入/退出
    if (effTier() >= 5 && !burstOn && comboVal >= 100) enterBurst();
    if (effTier() < 5 && burstOn) exitBurst();
    if (burstOn) { burstT += s; burstFade = Math.min(1, burstT / 0.5); }
    else if (burstFade > 0) { burstFade = Math.max(0, burstFade - dt / 500); }
    // 音乐：tier4+ 低频 +1.5dB
    if (SK.Audio.setLowBoost) SK.Audio.setLowBoost(comboVal >= 50 ? 1.5 : 0);
    // bloom 回落 / 径向模糊计时
    if (bloomSpike > 1.2) bloomSpike = Math.max(1.2, bloomSpike - dt / 80 * 0.6);
    if (radialT >= 0) { radialT += s; if (radialT > 0.06) radialT = -1; }

    FX.rings.each(function (r) { r.t += s; if (r.t < 0) return; r.r += r.vr * s; r.life -= s; if (r.life <= 0) r.active = false; });
    FX.pillars.each(function (p) { p.t += s; if (p.t >= p.max) p.active = false; });
    FX.shards.each(function (sh) { sh.x += sh.vx * s; sh.y += sh.vy * s; sh.vy += 500 * s; sh.rot += sh.vr * s; sh.life -= s; if (sh.life <= 0) sh.active = false; });
    keycaps.each(function (k) { k.t += s; if (k.t > 0.08) k.active = false; });
    flashes.each(function (f) { f.t += s; if (f.t >= f.life) f.active = false; });
    floats.each(function (f) { f.t += s; if (f.t >= f.life) f.active = false; });
    blades.each(function (b) { b.t += s; if (b.t >= b.max) b.active = false; });
    afters.each(function (a) { a.t += s; if (a.t >= a.life) a.active = false; });
    shatters.each(function (sh) {
      sh.t += dt;
      if (!sh.shattered && sh.t >= 40) {
        sh.shattered = true;
        const n = 8 + ((Math.random() * 3) | 0);
        for (let i = 0; i < n; i++) {
          const p = FX.shards.acquire();
          const ang = (i / n) * TAU + Math.random() * 0.5;
          const sp = 120 + Math.random() * 160;
          p.active = true; p.kind = 'note'; p.src = null;
          p.x = sh.cx; p.y = sh.yTop + sh.h / 2;
          p.vx = Math.cos(ang) * sp; p.vy = Math.sin(ang) * sp - 60;
          p.rot = Math.random() * TAU; p.vr = (Math.random() - 0.5) * 10;
          p.life = 0.5; p.max = 0.5;
          p.size = 5 + Math.random() * 5;
          p.color = Math.random() < 0.6 ? '#C9B6F5' : '#F7F5EF';
        }
      }
      if (sh.t > 120) sh.active = false;
    });
    texts.each(function (t) { t.t += s; if (t.t >= t.life) t.active = false; });
    holdSlots.each(function (h) {
      h.acc += dt;
      while (h.acc >= 100) {
        h.acc -= 100;
        const n = h.scoreAcc - h.shown;
        if (n > 0) {
          const f = floats.acquire();
          f.active = true; f.x = h.cx; f.y = SK.Renderer.layout.judgeY - 34;
          f.t = 0; f.life = 0.5; f.text = '+' + n;
        }
        h.shown = h.scoreAcc;
      }
    });
    // tier4 边缘光斑：沿内边缘 20px 环形路径飘，20px/s
    if (effTier() >= 4) {
      if (edgeDots.count() === 0) {
        for (let i = 0; i < 16; i++) {
          const d = edgeDots.acquire();
          d.active = true; d.s = (i / 16); d.phase = Math.random() * TAU;
        }
      }
      const per = 2 * (SK.Renderer.size().W + SK.Renderer.size().H);
      edgeDots.each(function (d) { d.s = (d.s + 20 * s / per) % 1; });
    }
  }

  function sinkOffset() {
    if (sinkT < 0) return 0;
    const u = sinkT / 0.12;
    const e = 1 - (1 - u) * (1 - u);
    return 3 * Math.sin(Math.PI * e);
  }
  function shakeOffset() {
    let dx = 0;
    if (shakeFrames > 0) { dx = shakeDir * 2; shakeDir *= -1; }
    return { x: dx, y: sinkOffset() };
  }

  // ---------- 绘制 ----------
  function drawFlashes(c) {
    const sz = SK.Renderer.size();
    flashes.each(function (f) {
      const u = f.t / f.life;
      const a = f.alpha0 * (1 - u);
      if (f.mode === 'local') {
        const g = c.createRadialGradient(f.x, f.y, 10, f.x, f.y, 220);
        g.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(f.x - 220, f.y - 220, 440, 440);
      } else if (f.mode === 'full') {
        c.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
        c.fillRect(0, 0, sz.W, sz.H);
      } else if (f.mode === 'red') {
        c.fillStyle = 'rgba(226,109,90,' + a.toFixed(3) + ')';
        c.fillRect(0, 0, sz.W, sz.H);
      } else if (f.mode === 'judge') {
        const jy = SK.Renderer.layout.judgeY;
        c.strokeStyle = 'rgba(139,58,58,' + a.toFixed(3) + ')';
        c.lineWidth = 5;
        c.beginPath(); c.moveTo(0, jy); c.lineTo(sz.W, jy); c.stroke();
      }
    });
  }

  function drawRings(c) {
    FX.rings.each(function (r) {
      if (r.t < 0) return;
      const u = r.life / r.max;
      for (let k = 0; k <= (r.trail || 0); k++) {
        const rr = r.r - k * 26;
        if (rr <= 0) continue;
        c.strokeStyle = r.color;
        c.globalAlpha = u * (k === 0 ? 1 : 0.35 / k);
        c.lineWidth = r.lw;
        c.beginPath(); c.arc(r.x, r.y, rr, 0, TAU); c.stroke();
      }
      c.globalAlpha = 1;
    });
  }

  function drawPillars(c) {
    FX.pillars.each(function (p) {
      if (p.t < 0) return;
      const u = p.t / p.max;
      const a = 1 - u;
      const rise = u * 40;
      const y0 = p.y - rise, y1 = p.y - p.h - rise;
      for (let i = 0; i < 12; i++) {
        const t0 = i / 12, t1 = (i + 1) / 12;
        const yy0 = y0 + (y1 - y0) * t0, yy1 = y0 + (y1 - y0) * t1;
        const off = Math.sin(yy0 * 0.05 + p.t * TAU * 8) * 3;
        c.fillStyle = 'rgba(245,215,110,' + (a * (1 - t0) * 0.7).toFixed(3) + ')';
        c.fillRect(p.x - p.w / 2 + off, yy1, p.w, yy0 - yy1 + 1);
      }
      if (p.core) {
        c.strokeStyle = 'rgba(255,255,255,' + (a * 0.9).toFixed(3) + ')';
        c.lineWidth = 2;
        c.beginPath();
        let first = true;
        for (let yy = y0; yy >= y1; yy -= 6) {
          const off = Math.sin(yy * 0.05 + p.t * TAU * 8) * 3;
          if (first) { c.moveTo(p.x + off, yy); first = false; } else c.lineTo(p.x + off, yy);
        }
        c.stroke();
      }
    });
  }

  function drawKeycaps(c) {
    keycaps.each(function (k) {
      const u = k.t / 0.08;
      const lift = 4 * Math.sin(Math.min(1, u) * Math.PI);
      const a = 1 - u;
      const g = c.createLinearGradient(0, k.y - lift, 0, k.y + k.h - lift);
      if (k.purpleOnly) {
        g.addColorStop(0, 'rgba(201,182,245,' + (a * 0.85).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(201,182,245,' + (a * 0.5).toFixed(3) + ')');
      } else {
        g.addColorStop(0, 'rgba(255,255,255,' + (a * 0.9).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(201,182,245,' + (a * 0.8).toFixed(3) + ')');
      }
      c.fillStyle = g;
      c.fillRect(k.x + 2, k.y - lift, k.w - 4, k.h - 4);
      if (k.spikes) {
        c.strokeStyle = 'rgba(255,255,255,' + (a * 0.8).toFixed(3) + ')';
        c.lineWidth = 2;
        const cx = k.x + k.w / 2, cy = k.y - lift;
        for (let i = 0; i < 6; i++) {
          const ang = -Math.PI / 2 + (i - 2.5) * 0.35;
          c.beginPath();
          c.moveTo(cx + Math.cos(ang) * 6, cy + Math.sin(ang) * 6);
          c.lineTo(cx + Math.cos(ang) * 16, cy + Math.sin(ang) * 16);
          c.stroke();
        }
      }
    });
  }

  function drawShatters(c) {
    shatters.each(function (s) {
      if (s.t < 40) {
        const w = s.w * 1.4, h = s.h * 1.4;
        SK.NOTES.drawBlock(c, s.cx, s.yTop - (h - s.h) / 2, w, h, s.label, s.seed, false, 0, 0);
        c.save(); c.globalAlpha = 0.3; c.fillStyle = '#ffffff';
        c.fillRect(s.cx - w / 2, s.yTop - (h - s.h) / 2, w, h);
        c.restore();
      } else {
        const u = (s.t - 40) / 80;
        if (u < 1) {
          c.save(); c.globalAlpha = 1 - u;
          SK.NOTES.drawBlock(c, s.cx, s.yTop, s.w, s.h, s.label, s.seed, false, 0, 0);
          c.restore();
        }
      }
    });
  }

  function drawShards(c) {
    FX.shards.each(function (sh) {
      const a = sh.life / sh.max;
      c.save();
      c.translate(sh.x, sh.y);
      c.rotate(sh.rot);
      c.globalAlpha = a;
      if (sh.kind === 'gray' && sh.src) {
        c.drawImage(sh.src, sh.cx0, sh.cy0, sh.cw, sh.ch, -sh.cw / 2, -sh.ch / 2, sh.cw, sh.ch);
      } else {
        c.fillStyle = sh.color;
        const s = sh.size;
        c.beginPath();
        c.moveTo(0, -s); c.lineTo(s * 0.87, s * 0.5); c.lineTo(-s * 0.87, s * 0.5);
        c.closePath(); c.fill();
      }
      c.restore();
    });
  }

  function drawHold(c) {
    const cull = cullFor(tier());
    const jy = SK.Renderer.layout.judgeY;
    holdSlots.each(function (h) {
      const wk = findKey(h.note);
      if (wk) {
        const pulse = 0.85 + 0.15 * Math.sin(h.t / 0.6 * TAU);
        c.save();
        c.globalAlpha = pulse;
        c.shadowColor = '#C9B6F5';
        c.shadowBlur = 14;
        c.fillStyle = 'rgba(201,182,245,0.55)';
        c.fillRect(wk.x + 2, wk.y, wk.w - 4, wk.h - 4);
        c.restore();
      }
      const ph = Math.min(200, 40 + h.t * 400);
      for (let yy = 0; yy < ph; yy += 6) {
        const a = 0.5 * (0.6 + 0.4 * Math.sin(yy * 0.15 - h.t * 8));
        c.fillStyle = 'rgba(245,215,110,' + a.toFixed(3) + ')';
        c.fillRect(h.cx - 10, jy - yy - 6, 20, 6);
      }
      if (cull.holdExtra) {
        for (let i = 0; i < 4; i++) {
          const ang = h.t / 1.2 * TAU + i * TAU / 4;
          c.fillStyle = '#F7F5EF';
          c.beginPath();
          c.arc(h.cx + Math.cos(ang) * 12, jy - 20 + Math.sin(ang) * 12, 2, 0, TAU);
          c.fill();
        }
        for (let side = -1; side <= 1; side += 2) {
          const bx = h.cx + side * (h.w / 2 + 6);
          for (let k = 0; k < 7; k++) {
            const yy = jy - ((h.t * 80 + k * 24) % 160);
            c.fillStyle = 'rgba(201,182,245,0.3)';
            c.fillRect(bx - 2, yy - 8, 4, 8);
          }
        }
      }
    });
  }

  // tier3：四周旋转星芒光晕（4 道光束，周期 12s，alpha 0.15，不侵入中央 60%）
  function drawBeams(c) {
    if (effTier() < 3) return;
    const sz = SK.Renderer.size();
    const cx = sz.W / 2, cy = sz.H / 2;
    const rIn = 0.33 * Math.hypot(sz.W, sz.H); // 内半径避开中央矩形
    const rOut = Math.hypot(sz.W, sz.H) * 0.75;
    const rot = performance.now() / 12000 * TAU;
    const a = 0.15 * enter();
    if (beamKey !== rIn + '|' + rOut) {
      beamGrad = c.createLinearGradient(rIn, 0, rOut, 0);
      beamGrad.addColorStop(0, 'rgba(245,215,110,1)');
      beamGrad.addColorStop(1, 'rgba(245,215,110,0)');
      beamKey = rIn + '|' + rOut;
    }
    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    const wHalf = 0.10; // 光束张角
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate(i * TAU / 4 + Math.PI / 4);
      c.globalAlpha = a;
      c.fillStyle = beamGrad; // 局部坐标沿 +x，旋转复用
      c.beginPath();
      c.moveTo(Math.cos(-wHalf) * rIn, Math.sin(-wHalf) * rIn);
      c.lineTo(Math.cos(-wHalf * 2.2) * rOut, Math.sin(-wHalf * 2.2) * rOut);
      c.lineTo(Math.cos(wHalf * 2.2) * rOut, Math.sin(wHalf * 2.2) * rOut);
      c.lineTo(Math.cos(wHalf) * rIn, Math.sin(wHalf) * rIn);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.restore();
  }

  // tier4：边缘光斑环绕
  function drawEdgeDots(c) {
    if (effTier() < 4) return;
    const sz = SK.Renderer.size();
    const m = 20;
    const w = sz.W - m * 2, h = sz.H - m * 2;
    const per = 2 * (w + h);
    edgeDots.each(function (d) {
      let dist = d.s * per;
      let x, y;
      if (dist < w) { x = m + dist; y = m; }
      else if (dist < w + h) { x = m + w; y = m + (dist - w); }
      else if (dist < 2 * w + h) { x = m + w - (dist - w - h); y = m + h; }
      else { x = m; y = m + h - (dist - 2 * w - h); }
      const pulse = 0.45 + 0.15 * Math.sin(performance.now() / 600 * TAU + d.phase);
      c.globalAlpha = pulse * enter();
      c.fillStyle = '#F5D76E';
      c.beginPath();
      c.arc(x, y, 2.5, 0, TAU);
      c.fill();
    });
    c.globalAlpha = 1;
  }

  // 爆发态光刃 + 彩虹残影 + 边缘金环
  function drawBurst(c) {
    if (burstFade <= 0) return;
    const sz = SK.Renderer.size();
    // 全屏暖金渐变：0.5s 淡入后 0.08~0.14 呼吸（周期 2.4s）
    const wa = burstFade * (0.11 + 0.03 * Math.sin(performance.now() / 2400 * TAU));
    const wg = c.createLinearGradient(0, 0, 0, sz.H);
    wg.addColorStop(0, 'rgba(255,214,130,' + wa.toFixed(3) + ')');
    wg.addColorStop(1, 'rgba(255,180,80,' + (wa * 0.7).toFixed(3) + ')');
    c.fillStyle = wg;
    c.fillRect(0, 0, sz.W, sz.H);
    // 边缘金色内发光（宽 60px）
    const g = c.createRadialGradient(sz.W / 2, sz.H / 2, Math.min(sz.W, sz.H) * 0.5 - 60, sz.W / 2, sz.H / 2, Math.min(sz.W, sz.H) * 0.75);
    g.addColorStop(0, 'rgba(245,215,110,0)');
    g.addColorStop(1, 'rgba(245,215,110,' + (0.25 * burstFade).toFixed(3) + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, sz.W, sz.H);
    // 光刃
    blades.each(function (b) {
      const u = b.t / b.max;
      const ext = b.half * (b.t / b.max); // 扩张 1200px/s ≈ half/0.3
      const a = (1 - u);
      for (let k = 0; k <= b.trail; k++) {
        const yy = b.y - k * 8;
        c.globalAlpha = a * (k === 0 ? 0.9 : 0.3 / k);
        c.fillStyle = k === 0 ? '#ffffff' : '#F5D76E';
        c.fillRect(b.x - ext, yy - 3, ext * 2, 6);
      }
      c.globalAlpha = 1;
    });
    // 彩虹残影
    afters.each(function (a) {
      const u = a.t / a.life;
      c.save();
      c.globalAlpha = 0.45 * (1 - u);
      c.strokeStyle = 'hsl(' + ((a.hue + performance.now() / 3000 * 360) % 360) + ',85%,65%)';
      c.lineWidth = 2.5;
      SK.NOTES.blockPath(c, a.x, a.y - u * 30, a.w, a.h, a.seed); // 内部 translate+stroke 缓存路径
      c.restore();
    });
  }

  function drawTexts(c) {
    const sz = SK.Renderer.size();
    texts.each(function (t) {
      const holdT = 0.3;
      const pop = t.t < 0.15 ? 1.6 - 0.6 * (t.t / 0.15) : 1;
      const fadeT = Math.max(0, t.t - holdT);
      const a = 1 - fadeT / (t.life - holdT);
      if (a <= 0) return;
      const y = sz.H * 0.34 - t.slot * 46 - fadeT * 60;
      c.save();
      c.globalAlpha = Math.max(0, a);
      c.translate(sz.W / 2, y);
      c.rotate(t.rot * Math.PI / 180);
      c.scale(pop, pop);
      c.font = 'bold ' + t.size + 'px "Segoe Print","Comic Sans MS",sans-serif';
      c.textAlign = 'center';
      c.lineWidth = t.lw;
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(20,26,38,0.9)';
      c.strokeText(t.text, 0, 0);
      c.fillStyle = t.color;
      c.fillText(t.text, 0, 0);
      c.restore();
    });
    floats.each(function (f) {
      const u = f.t / f.life;
      c.save();
      c.globalAlpha = 1 - u;
      c.font = 'bold 14px "Segoe Print",sans-serif';
      c.textAlign = 'center';
      c.fillStyle = '#C9B6F5';
      c.fillText(f.text, f.x, f.y - u * 40);
      c.restore();
    });
  }

  // 后处理模拟（canvas 复合叠加；post 层半分辨率）
  function drawPost(c) {
    const t = tier();
    if (!postEnabled || (t !== 'high' && t !== 'ultra')) return;
    const sz = SK.Renderer.size();
    const fxc = FX.canvasOf('fx');
    const bloom = bloomSpike; // 1.2 基础 / 命中瞬时 1.8
    // bloom：四分之一分辨率模糊副本叠加（填充率 1/16，弱机友好）
    if (!bloomCv) { bloomCv = document.createElement('canvas'); bloomCtx = bloomCv.getContext('2d'); }
    const bw = Math.max(1, sz.W >> 2), bh = Math.max(1, sz.H >> 2);
    if (fxc) {
      if (bloomCv.width !== bw || bloomCv.height !== bh) { bloomCv.width = bw; bloomCv.height = bh; }
      bloomCtx.clearRect(0, 0, bw, bh);
      bloomCtx.filter = 'blur(2px)';
      bloomCtx.drawImage(fxc, 0, 0, bw, bh);
      bloomCtx.filter = 'none';
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = Math.min(0.5, (bloom - 1.2) * 0.25 + 0.12);
      c.drawImage(bloomCv, 0, 0, sz.W, sz.H);
      c.restore();
    }
    // RGB 色差（ultra）：命中瞬时 2~3px，爆发态常驻 1px
    const dx = bloomSpike > 1.3 ? 2.5 : (burstOn ? 1 : 0);
    if (t === 'ultra' && dx > 0) {
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 0.3;
      if (fxc) { c.drawImage(fxc, dx, 0, sz.W, sz.H); c.drawImage(fxc, -dx, 0, sz.W, sz.H); }
    }
    // 径向模糊（ultra）：命中瞬间以判定点为圆心轻微拉伸 60ms
    if (t === 'ultra' && radialT >= 0 && fxc) {
      const u = radialT / 0.06;
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 0.3 * (1 - u);
      c.save();
      c.translate(radialX, radialY);
      c.scale(1 + 0.03 * (1 - u), 1 + 0.03 * (1 - u));
      c.translate(-radialX, -radialY);
      c.drawImage(fxc, 0, 0, sz.W, sz.H);
      c.restore();
    }
    c.restore();
    // 暖色调映射：高光偏金黄
    c.save();
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = 'rgba(255,238,205,0.05)';
    c.fillRect(0, 0, sz.W, sz.H);
    c.restore();
  }

  function renderFx() {
    const c = FX.ctx('fx');
    if (!c) return;
    drawBeams(c);
    drawEdgeDots(c);
    drawRings(c); drawPillars(c); drawKeycaps(c); drawShatters(c); drawShards(c); drawHold(c); drawBurst(c);
  }
  function renderPost() {
    const c = FX.ctx('post');
    if (!c) return;
    drawFlashes(c);
    drawPost(c);
  }
  function renderHud() {
    const c = FX.ctx('hud');
    if (!c) return;
    drawTexts(c);
  }

  function counts() {
    return {
      particles: SK.Particles.count(), rings: FX.rings.count(), shards: FX.shards.count(),
      pillar: FX.pillars.count(), keycap: keycaps.count(), flash: flashes.count(),
      text: texts.count(), float: floats.count(), hold: holdSlots.count(),
      blade: blades.count(), after: afters.count(), edge: edgeDots.count()
    };
  }

  function reset() {
    shatters.clear(); keycaps.clear(); flashes.clear(); texts.clear();
    floats.clear(); holdSlots.clear(); blades.clear(); afters.clear(); edgeDots.clear();
    FX.rings.clear(); FX.pillars.clear(); FX.shards.clear();
    judgeStack.length = 0;
    shakeFrames = 0; sinkT = -1; tierFade = 1; tierFadeDir = 0;
    comboVal = 0; tierIdx = 0; tierEnterT = 0; broken = false;
    burstOn = false; burstT = 0; burstFade = 0;
    bloomSpike = 0; radialT = -1; particleMul = 1; postEnabled = true; capOverride = null;
    SK.Particles.clear();
  }

  return {
    hit: hit, miss: miss, text: text,
    syncHolds: syncHolds, holdEnd: holdEnd, holdCancel: holdCancel,
    setCombo: setCombo, comboBreak: comboBreak, comboResume: comboResume,
    tierIdx: function () { return tierIdx; }, combo: function () { return comboVal; },
    tierFade: function () { return tierFade; },
    bgBoost: bgBoost, tailMul: tailMul, noteEdge: noteEdge, judgeGlow: judgeGlow,
    onAutoDowngrade: onAutoDowngrade,
    update: update, shakeOffset: shakeOffset, reset: reset,
    renderFx: renderFx, renderPost: renderPost, renderHud: renderHud,
    cullList: cullList, counts: counts,
    _parts: {
      flash: drawFlashes, ring: drawRings, pillar: drawPillars, keycap: drawKeycaps,
      shatter: drawShatters, shard: drawShards, text: drawTexts, hold: drawHold,
      beams: drawBeams, edge: drawEdgeDots, burst: drawBurst, post: drawPost
    }
  };
})();