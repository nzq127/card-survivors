/* main.js —— 主控模块：状态机、rAF 主循环、音符对象池、判定派发、踏板/结算联动
 * 判定逻辑、谱面数据、音频合成均为独立模块，本文件只做调度（换皮不换骨） */
(function () {

  const R = SK.Renderer, A = SK.Audio, J = SK.Judge, P = SK.Particles,
        I = SK.Input, C = SK.Charts, HD = SK.HandDraw, AE = SK.AudioEngine;

  const TRAVEL_MS = 1500;  // 基准下落时长（ms）；NOTE_SPEED 滑条（0.5~2.0）除之，纯表现层不影响判定
  let noteSpeed = 1;       // 音符下落速度倍率（localStorage 持久化）
  try {
    const v = localStorage.getItem('sk_note_speed');
    if (v) noteSpeed = Math.max(0.5, Math.min(2, Number(v) || 1));
  } catch (e) {}
  function travelMs() { return TRAVEL_MS / noteSpeed; }
  const LEAD_IN = 2000;    // 开曲倒数引导
  const POOL_MAX = 512;
  const NOTE_H = (SK.PIANO && SK.PIANO.boxH) || 26; // 单一来源：判定框/音符/判定基准同高

  const canvas = document.getElementById('game');
  const menuEl = document.getElementById('menu');
  const chartBtns = document.getElementById('chartBtns');
  const pauseEl = document.getElementById('pauseVeil');

  // 状态机（§5）：只有 PLAYING 推进 songTime 与判定；PAUSED / COUNTDOWN 冻结时间
  const STATE = { READY: 'READY', PLAYING: 'PLAYING', PAUSED: 'PAUSED', COUNTDOWN: 'COUNTDOWN', RESULT: 'RESULT' };
  let state = STATE.READY;
  function setState(next) {
    if (state === next) return;
    console.log('[state] ' + state + ' → ' + next);
    state = next;
  }

  let chart = null;
  let noteCount = 0, lastEndMs = 0, startIdx = 0;
  let stats = J.newStats();
  let startTime = 0;          // 音频锚点：恒等于 ctx.currentTime - gameTime/1000
  let gameTime = 0;           // 游戏时间累加器（ms）：仅 PLAYING 推进，音符/判定/粒子的唯一时间源
  let bgTime = 0;             // 背景光影时间：READY/PLAYING 推进，暂停等状态冻结
  let pauseStart = 0;         // 暂停瞬间的 ctx.currentTime 快照，恢复时对齐用
  let lastEsc = -1e9;         // ESC 防抖计时（0.3s）
  let portraitAuto = false;   // 竖屏触发的暂停：转横屏后自动走倒计时恢复
  let cdEnd = 0;              // COUNTDOWN 结束时刻（performance.now 基准）
  let pedal = false;
  let combo = 0, maxCombo = 0, comboPopAt = -1;
  let resultOpenAt = 0, resultAcc = 1, resultRating = 'C';
  let currentChartIdx = 0;
  let lastT = 0;

  // 音符对象池：预分配复用，避免 GC
  const pool = [];
  for (let i = 0; i < POOL_MAX; i++) {
    pool.push({ midi: 0, time: 0, dur: 0, type: 'tap', cx: 0, w: 26, label: '', seed: 1, state: 0, handle: null, note: '', heldAt: 0, scoreAcc: 0 });
  }
  // state: 0=未出现 1=下落中 2=长按保持 3=完成 4=丢失

  const pressCount = new Map();
  const pressedNames = new Set();

  R.init(canvas);

  function songTimeMs() { return gameTime; } // 时间冻结靠累加器：不读音频时钟、不读 performance.now()
  function okWindow() { return 150 * (pedal ? 1.1 : 1); }

  let lastFrameNow = 0;    // 上一帧 rAF 时间戳（performance.now 基准）
  // 判定总偏移 = 触屏校准滑条 + AudioEngine 路径 B 输出延迟补偿（均默认 0，叠加生效）
  function calibTotalMs() {
    let m = I.getCalib ? I.getCalib() : 0;
    if (AE.latencyMs) m += AE.latencyMs();
    return m;
  }
  // 事件级精确时刻映射：gameTime + (evNow - lastFrameNow)，钳制一帧内 —— 判定不用帧时间，消除触屏采样整帧量化误差
  function pressTime(evNow) {
    const d = Math.max(0, Math.min(50, (evNow || performance.now()) - lastFrameNow));
    return gameTime + d + calibTotalMs();
  }

  function startPlay(chartData) {
    A.ensure();
    chart = C.parse(chartData);
    noteCount = Math.min(chart.notes.length, POOL_MAX);
    lastEndMs = 0;
    for (let i = 0; i < noteCount; i++) {
      const src = chart.notes[i];
      const n = pool[i]; // 对象池复用槽位
      // 黑键 / 超域音按 config.js 固定规则折叠映射到 8 键音域
      const rk = SK.CONFIG.resolveKey(src.key);
      n.midi = C.noteToMidi(rk);
      n.time = src.time;
      n.dur = src.duration;
      n.type = src.type;
      n.cx = R.noteX(rk);
      n.w = Math.max(18, R.noteW(rk));
      n.label = rk.replace(/\d+/g, ''); // 块上显示折叠后的音名（C / D / G ...）
      n.note = rk;                      // 折叠后音名（键帽爆发定位用）
      n.seed = (i * 137 + 11) % 100000;
      n.state = 0;
      n.handle = null;
      n.heldAt = 0;
      n.scoreAcc = 0;
      if (n.time + n.dur > lastEndMs) lastEndMs = n.time + n.dur;
    }
    stats = J.newStats();
    combo = 0; maxCombo = 0; comboPopAt = -1;
    startIdx = 0;
    SK.Effects.reset(); // 换曲清空特效池，避免上一局残留
    pressCount.clear();
    pressedNames.clear();
    pedal = false;
    A.setPedal(false);
    gameTime = -LEAD_IN;               // 负值 = 开曲倒数段
    bgTime = 0;
    startTime = A.ensure().currentTime - gameTime / 1000; // 音频锚点对齐累加器
    setState(STATE.PLAYING);
    pauseEl.classList.add('hidden');
    menuEl.classList.add('hidden');
  }

  function finish() {
    setState(STATE.RESULT);
    AE.pause();
    resultOpenAt = performance.now();
    const acc = J.accuracy(stats);
    resultAcc = acc;
    resultRating = J.rating(acc, stats);
  }

  function missNote(i) {
    const c0 = combo;
    pool[i].state = 4;
    J.applyHit(stats, 'miss');
    combo = 0;
    SK.Effects.miss({ x: 60, y: 96 }, c0); // 红闪+屏沉+Combo灰片+判定线暗红闪
  }

  function tryHit(name, evNow) {
    const st = pressTime(evNow); // 事件级精确时刻 + 校准偏移；判定机制不变（最近音符 + 窗口 + 档位）
    const midi = C.noteToMidi(name);
    const win = okWindow();
    let best = -1, bestD = Infinity;
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.time - st > win) break;
      if (n.state !== 1 || n.midi !== midi) continue;
      const d = Math.abs(st - n.time);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0 || bestD > win) return;

    const n = pool[best];
    const scale = pedal ? 1.1 : 1;
    let g;
    if (bestD <= 30 * scale) g = 'perfect';
    else if (bestD <= 90 * scale) g = 'good';
    else g = 'ok';

    stats.score += J.applyHit(stats, g);
    combo = stats.combo;
    if (combo > maxCombo) maxCombo = combo;
    if (g === 'perfect') comboPopAt = gameTime; // Good/Ok 不触发 Combo 弹跳/变色动画
    SK.Effects.comboResume();                   // 段位递进特效恢复（Miss 后 0.5s 淡入）
    // 九层特效同帧触发（effects 模块内部按档位裁剪）
    const speed = (R.layout.judgeY + 60) / travelMs();
    const yTop = R.layout.judgeY - (n.time - st) * speed - NOTE_H / 2;
    SK.Effects.hit(g, n.cx, R.layout.judgeY,
      { cx: n.cx, yTop: yTop, w: n.w, h: NOTE_H, label: n.label, seed: n.seed },
      n.note, combo);
    if (n.type === 'hold') { n.heldAt = gameTime; n.scoreAcc = 0; }
    const handle = A.playNote(n.midi, n.type === 'hold' ? n.dur : 0);
    n.state = n.type === 'hold' ? 2 : 3;
    if (n.type === 'hold') n.handle = handle;
  }

  function tryRelease(name, evNow) {
    const st = pressTime(evNow);
    const midi = C.noteToMidi(name);
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.state !== 2 || n.midi !== midi) continue;
      const end = n.time + n.dur;
      if (st >= end - 120) {
        n.state = 3;
        stats.score += 150;
        SK.Effects.holdEnd(n.cx, false); // 正常结束：光柱炸粒子 + 小扩散环
        SK.Effects.text('HOLD!', '#79c47f');
      } else {
        const c0 = combo;
        if (n.handle) n.handle.stop();
        n.state = 4;
        J.applyHit(stats, 'miss');
        combo = 0;
        SK.Effects.miss({ x: 60, y: 96 }, c0);
        SK.Effects.holdEnd(n.cx, true); // 提前松手：加红闪 + 碎裂4~5片
      }
      return;
    }
  }

  function completeHold(n) {
    n.state = 3;
    stats.score += 150;
    SK.Effects.holdEnd(n.cx, false);
    SK.Effects.text('HOLD!', '#79c47f');
  }

  function update(st) {
    const win = okWindow();
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.state === 0) {
        if (st >= n.time - travelMs()) n.state = 1;
      } else if (n.state === 1) {
        if (st > n.time + win) missNote(i);
      } else if (n.state === 2) {
        stats.score += 3;
        stats.holdTicks++;
        n.scoreAcc += 3; // Hold +N 飘字累加源
        if (st >= n.time + n.dur) completeHold(n);
      }
    }
    while (startIdx < noteCount && (pool[startIdx].state === 3 || pool[startIdx].state === 4)) startIdx++;
  }

  function drawNotes(st) {
    const speed = (R.layout.judgeY + 60) / travelMs();
    const tm = SK.Effects.tailMul();          // tier1 拖尾 ×1.5
    const ne = SK.Effects.noteEdge();         // tier2 流动光边
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.state !== 1 && n.state !== 2) continue;
      let yTop, tailH = 0;
      if (n.state === 2) {
        yTop = R.layout.judgeY - NOTE_H / 2;
        tailH = Math.max(0, (n.time + n.dur - st) * speed) * (pedal ? 1.3 : 1) * tm;
      } else {
        yTop = R.layout.judgeY - (n.time - st) * speed - NOTE_H / 2;
        tailH = n.dur * speed * tm;
      }
      if (yTop + NOTE_H < -tailH - 60) continue;
      if (yTop > R.layout.judgeY + 80) continue;
      R.drawNote(n.cx, yTop, n.w, NOTE_H, n.label, n.seed, n.state === 2, tailH, ne.glow, ne.hue);
    }
    // 开曲倒数
    if (st < 0) {
      const rc = R.layer('hud');
      const sz = R.size();
      rc.save();
      rc.textAlign = 'center';
      rc.textBaseline = 'middle';
      rc.font = 'bold 92px "Segoe Print","Comic Sans MS",sans-serif';
      rc.lineWidth = 9;
      rc.lineJoin = 'round';
      rc.strokeStyle = 'rgba(20,26,38,0.9)';
      rc.strokeText(String(Math.ceil(-st / 1000)), sz.W / 2, sz.H * 0.4);
      rc.fillStyle = '#F5D76E';
      rc.fillText(String(Math.ceil(-st / 1000)), sz.W / 2, sz.H * 0.4);
      rc.restore();
    }
  }

  // ---------- 暂停 / 恢复（§1 §6 §7） ----------
  // 暂停瞬间正在按住的 hold 音符：视为中断，按正常松手判定结算（提前松手 = miss），
  // 恢复后不再要求玩家继续按住
  function interruptHolds() {
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.state !== 2) continue;
      if (n.handle) n.handle.stop();
      n.state = 4;
      J.applyHit(stats, 'miss');
      combo = 0;
      SK.Effects.text('MISS', '#e26d5a');
    }
    pressCount.clear();
    pressedNames.clear(); // 释放所有长按状态，避免残留按键卡住
    SK.Effects.holdCancel(); // 暂停：Hold 持续特效立即灭屏，不残留
  }

  function pauseGame() {
    if (state !== STATE.PLAYING) return;
    interruptHolds();
    setState(STATE.PAUSED);
    AE.pause(); // 音乐随暂停冻结（沿用 ctx.suspend 逻辑）
    const ctx = A.ensure();
    pauseStart = ctx.currentTime;       // 记录播放起点
    if (ctx.suspend) ctx.suspend();     // 音频播放位置随上下文时钟冻结
    pauseEl.classList.remove('hidden'); // 模糊遮罩盖住整个游戏区
    syncPauseBtn();
  }

  function resumeGame() {
    if (state !== STATE.PAUSED && state !== STATE.COUNTDOWN) return;
    const ctx = A.ensure();
    // 用记录的偏移量重新对齐：吸收 suspend 期间的时钟漂移，锚点恒等式不被破坏
    startTime += (ctx.currentTime - pauseStart);
    if (ctx.resume) ctx.resume();
    AE.resume(); // 音乐恢复并按偏移重新对齐
    setState(STATE.PLAYING);
    pauseEl.classList.add('hidden');
    syncPauseBtn();
  }

  // 竖屏 → 横屏：3 秒倒计时恢复（COUNTDOWN 复用暂停冻结：gameTime 不推进、音符静止）
  function startCountdown(ms) {
    cdEnd = performance.now() + ms;
    pauseEl.classList.add('hidden');
    setState(STATE.COUNTDOWN);
    syncPauseBtn();
  }

  function drawCountNumber(n) {
    const hc = R.layer('hud');
    const sz = R.size();
    hc.save();
    hc.textAlign = 'center';
    hc.textBaseline = 'middle';
    hc.font = 'bold 92px "Segoe Print","Comic Sans MS",sans-serif';
    hc.lineWidth = 9;
    hc.lineJoin = 'round';
    hc.strokeStyle = 'rgba(20,26,38,0.9)';
    hc.strokeText(String(n), sz.W / 2, sz.H * 0.4);
    hc.fillStyle = '#F5D76E';
    hc.fillText(String(n), sz.W / 2, sz.H * 0.4);
    hc.restore();
  }

  // orientationchange / resize：竖屏冻结游戏，转横屏走 3 秒倒计时（不强制锁屏，浏览器 orientation lock 不可靠）
  function onOrientChange() {
    const portrait = window.innerHeight > window.innerWidth;
    if (portrait) {
      if (state === STATE.PLAYING) { pauseGame(); portraitAuto = true; }
    } else if (portraitAuto && state === STATE.PAUSED) {
      portraitAuto = false;
      startCountdown(3000);
    }
  }
  window.addEventListener('resize', onOrientChange);
  window.addEventListener('orientationchange', onOrientChange);
  // 切后台 / 来电（页面隐藏）→ 暂停，不吞 Hold
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === STATE.PLAYING) pauseGame();
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(50, now - lastT || 16);
    lastT = now;
    lastFrameNow = now; // 事件级精确时刻映射的基准帧时间戳
    SK.Device.monitor(dt); // 批次一：帧时间监控 + 自动降级 + 画质平滑过渡
    SK.Effects.setCombo(combo); // 批次五：段位递进驱动

    // 时间冻结核心（§7）：累加器仅 PLAYING 推进；背景光影 READY/PLAYING 推进
    if (state === STATE.PLAYING) { gameTime += dt; bgTime += dt; }
    else if (state === STATE.READY) { bgTime += dt; }
    const st = gameTime;
    const playing = state === STATE.PLAYING;
    if (playing) {
      SK.Effects.update(dt); // 特效池仅 PLAYING 推进 → 暂停冻结在当帧
      AE.tick(gameTime / 1000); // 批次七：音画对齐（容差 ±30ms 内不动）
    }

    // 屏幕震动 / 屏沉偏移作用到全部层
    const sh = SK.Effects.shakeOffset();
    R.beginFrame(sh.x, sh.y);

    R.drawBackground(bgTime / 1000, SK.Effects.bgBoost()); // tier1 背景提亮
    R.drawKeyboard(pressedNames, bgTime / 1000, SK.Effects.judgeGlow()); // tier2 判定线发光

    if (state === STATE.RESULT) {
      R.drawResult(stats, resultAcc, resultRating, performance.now() - resultOpenAt);
    } else {
      if (playing) {
        update(st);
        P.update(dt);
        // 同步按住中的 hold 列表给特效模块（仅 PLAYING → 暂停冻结）
        const holdList = [];
        for (let i = startIdx; i < noteCount; i++) {
          const n = pool[i];
          if (n.state === 2) {
            holdList.push({ cx: n.cx, w: n.w, t: (gameTime - n.heldAt) / 1000, scoreAcc: n.scoreAcc, note: n.note });
          }
        }
        SK.Effects.syncHolds(holdList);
      }
      drawNotes(st);                             // 暂停/倒数期间继续绘制冻结帧
      SK.Effects.renderFx();                     // fx 层：环/光柱/键帽/碎裂/碎片
      P.render(R.layer('particles'));            // 粒子层独立 canvas（screen 混合）
      SK.Effects.renderPost();                   // post 层：泛白/红闪/判定线闪
      R.drawHUD(stats, combo, maxCombo, comboPopAt, st);
      SK.Effects.renderHud();                    // hud 层：判定文字堆叠
      if (state === STATE.COUNTDOWN) {           // 横屏恢复倒计时：画 3→1，归零即恢复
        const remain = cdEnd - performance.now();
        if (remain <= 0) resumeGame();
        else drawCountNumber(Math.ceil(remain / 1000));
      }
      R.drawPedal(pedal, st);
      if (pedal) R.pedalTint();
      if (SK.CONFIG.DEBUG_JUDGE_LINE) drawJudgeDebug(st);
      if (playing && st > lastEndMs + 2000) finish();
    }
  }

  // DEBUG_JUDGE_LINE 校准 overlay：判定线精确 Y / 音符中心 Y / 当前时间差 ms（§4）
  // 判定基准与渲染同源：cy 与 drawNotes 用同一 judgeY + 同一速度公式
  function drawJudgeDebug(st) {
    const hc = R.layer('hud');
    const sz = R.size();
    const jy = R.layout.judgeY;
    const speed = (jy + 60) / travelMs();
    hc.save();
    hc.strokeStyle = '#ff4d4d';
    hc.lineWidth = 1;
    hc.setLineDash([4, 4]);
    hc.beginPath(); hc.moveTo(0, jy); hc.lineTo(sz.W, jy); hc.stroke();
    hc.setLineDash([]);
    hc.fillStyle = '#ff4d4d';
    hc.font = '12px monospace';
    hc.textAlign = 'left';
    hc.fillText('judgeY=' + jy.toFixed(1), 8, jy - 6);
    hc.fillStyle = '#4dff88';
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.state !== 1 && n.state !== 2) continue;
      const cy = n.state === 2 ? jy : jy - (n.time - st) * speed; // 音符中心 Y
      hc.fillRect(n.cx - 3, cy - 1, 6, 2);
      hc.fillText('cy=' + cy.toFixed(1) + ' Δ=' + Math.round(n.time - st) + 'ms', n.cx + 8, cy + 4);
    }
    hc.restore();
  }

  // ---------- 输入接线 ----------
  I.setCallbacks({
    onPress: function (name, evNow) {
      if (state !== STATE.PLAYING) return; // 暂停/倒数/结算期间按键一律忽略
      const c = (pressCount.get(name) || 0) + 1;
      pressCount.set(name, c);
      if (c === 1) pressedNames.add(name);
      tryHit(name, evNow);
    },
    onRelease: function (name, evNow) {
      if (state !== STATE.PLAYING) return;
      const c = (pressCount.get(name) || 0) - 1;
      if (c <= 0) { pressCount.delete(name); pressedNames.delete(name); }
      else pressCount.set(name, c);
      tryRelease(name, evNow);
    },
    onPedal: function (on) {
      if (state !== STATE.PLAYING) return;
      pedal = on;
      A.setPedal(on);
    },
    onCancel: function () {
      // pointercancel（来电/切后台）：松手已由 input 层派发，这里补暂停（不吞 Hold：interruptHolds 走既有结算）
      if (state === STATE.PLAYING) {
        try { pauseGame(); } catch (err) { console.error('[pointercancel] 暂停异常：', err); }
      }
    }
  });
  I.attach();

  // ESC 暂停/恢复（§1 §5）：0.3s 防抖；只在 PLAYING ↔ PAUSED 切换，结算界面按 ESC 无效
  // 兼容 'Escape'/'Esc' 两种 key 值；异常不静默（console.error 暴露）；点击遮罩也可恢复（兜底）
  window.addEventListener('keydown', function (e) {
    if ((e.key !== 'Escape' && e.key !== 'Esc') || e.repeat) return;
    const t = performance.now();
    if (t - lastEsc < 300) return;
    lastEsc = t;
    console.log('[esc] press, state=' + state);
    try {
      if (state === STATE.PLAYING) pauseGame();
      else if (state === STATE.PAUSED) resumeGame();
      else console.info('[esc] 暂停/恢复仅在游玩中生效（当前 ' + state + '）');
    } catch (err) {
      console.error('[esc] 暂停/恢复异常：', err);
    }
  });
  // 兜底：暂停遮罩可见时，点击遮罩空白处恢复（按钮点击由各自 handler 处理，避免双触发）
  pauseEl.addEventListener('pointerdown', function (e) {
    if (e.target !== pauseEl) return;
    if (state === STATE.PAUSED) {
      try { resumeGame(); } catch (err) { console.error('[pauseVeil] 恢复异常：', err); }
    }
  });

  // 常驻暂停按钮（触屏无 ESC）：右上角 ≥48px 半透明，点击走已有 PAUSED 面板
  const btnPause = document.getElementById('btnPause');
  function syncPauseBtn() {
    const bp = document.getElementById('btnPause');
    if (bp) bp.textContent = state === STATE.PAUSED ? '继续' : '暂停';
  }
  if (btnPause) {
    btnPause.addEventListener('click', function () {
      if (state === STATE.PLAYING) pauseGame();
      else if (state === STATE.PAUSED) resumeGame();
    });
  }
  // 暂停面板双按钮（横排 ≥48px）：继续 / 重开
  const btnResume = document.getElementById('btnResume');
  if (btnResume) {
    btnResume.addEventListener('click', function (e) {
      e.stopPropagation();
      if (state === STATE.PAUSED || state === STATE.COUNTDOWN) resumeGame();
    });
  }
  const btnRestart = document.getElementById('btnRestart');
  if (btnRestart) {
    btnRestart.addEventListener('click', function (e) {
      e.stopPropagation();
      resumeGame(); // 先恢复音频上下文（暂停期间可能 suspended），再重开当前曲
      startTrack(tracks[currentChartIdx] || tracks[0]);
    });
  }

  // 结算界面：空格 / 点击重开
  window.addEventListener('keydown', function (e) {
    if (state === STATE.RESULT && e.key === ' ' && !e.repeat) startTrack(tracks[currentChartIdx] || tracks[0]);
  });
  canvas.addEventListener('pointerdown', function () {
    if (state === STATE.RESULT) startTrack(tracks[currentChartIdx] || tracks[0]);
  });

  // ---------- 批次七：曲库 / manifest / 选曲界面 ----------
  // 占位曲目 = 内置谱面 + 音乐槽（mp3 缺失时 AudioEngine 自动切合成兜底）
  const TRACKS_FALLBACK = [
    { name: '小星星', author: 'Traditional', license: 'CC0', diff: 1, bpm: 96, chartIndex: 0, music: 'assets/music/twinkle.mp3', seed: 0 },
    { name: '欢乐颂', author: 'Traditional', license: 'CC0', diff: 2, bpm: 120, chartIndex: 1, music: 'assets/music/ode.mp3', seed: 0 },
    { name: '致爱丽丝·片段', author: 'Beethoven', license: 'CC0', diff: 3, bpm: 132, chartIndex: 2, music: 'assets/music/elise.mp3', seed: 0 },
    { name: '生日快乐', author: 'Traditional', license: 'CC0', diff: 1, bpm: 110, chartIndex: 3, music: 'assets/music/birthday.mp3', seed: 0 },
    { name: '两只老虎', author: 'Traditional', license: 'CC0', diff: 1, bpm: 112, chartIndex: 4, music: 'assets/music/two-tigers.mp3', seed: 0 },
    { name: '玛丽有只小羊羔', author: 'Traditional', license: 'CC0', diff: 1, bpm: 110, chartIndex: 5, music: 'assets/music/mary.mp3', seed: 0 },
    { name: '铃儿响叮当·片段', author: 'Traditional', license: 'CC0', diff: 2, bpm: 140, chartIndex: 6, music: 'assets/music/jingle-bells.mp3', seed: 0 }
  ];
  let tracks = TRACKS_FALLBACK;

  function trackChart(t) {
    if (t.chartIndex != null && C.list[t.chartIndex]) return C.list[t.chartIndex];
    return C.list[0];
  }
  function startTrack(t) {
    currentChartIdx = t.chartIndex != null ? t.chartIndex : 0;
    AE.load(t.music || '');
    AE.play(0); // 用户手势内首次播放
    startPlay(trackChart(t));
  }
  // http/https 下读 manifest 覆盖占位曲库；file:// 不能列目录也不 fetch，用内置清单
  function loadManifest() {
    const proto = (typeof location !== 'undefined' && location.protocol) || 'file:';
    if (proto !== 'file:' && typeof fetch === 'function') {
      fetch('assets/charts/manifest.json')
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d && d.tracks && d.tracks.length) { tracks = d.tracks; buildMenu(); }
        })
        .catch(function () { /* 保持内置清单 */ });
    }
  }
  function buildMenu() {
    chartBtns.innerHTML = '';
    tracks.forEach(function (t, i) {
      const row = document.createElement('div');
      row.className = 'track-row';
      const ch = trackChart(t);
      let notes = 0, dur = 0;
      try {
        const p = C.parse(ch);
        notes = p.notes.length;
        const last = p.notes[p.notes.length - 1];
        dur = Math.round((last.time + (last.duration || 0)) / 1000);
      } catch (e) { /* 空谱面显示 0 */ }
      const info = document.createElement('div');
      info.className = 'track-info';
      const cc = t.license === 'CC BY'
        ? '（CC BY · 署名：' + t.author + '）'
        : '（' + (t.license || 'CC0') + '）';
      info.innerHTML = '<b>' + t.name + '</b> ' + new Array((t.diff || 1) + 1).join('*') +
        ' · BPM ' + (t.bpm || ch.bpm) + ' · ' + notes + ' 音符 · ' + dur + 's' +
        '<br>音乐：' + t.name + ' / ' + t.author + cc +
        '<br>seed：' + (t.seed != null ? t.seed : 0);
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = '开始';
      b.addEventListener('click', function () { startTrack(t); });
      const seedIn = document.createElement('input');
      seedIn.type = 'number';
      seedIn.className = 'seed-in';
      seedIn.value = t.seed != null ? t.seed : 0;
      seedIn.title = '手动换谱：生成谱面需离线 genchart --seed 重跑后生效';
      seedIn.addEventListener('change', function () {
        t.seed = Number(seedIn.value) || 0;
        if (t.variants && t.variants[t.seed]) t.chart = t.variants[t.seed];
        else console.info('[chart] seed ' + t.seed + '：占位谱面不变，生成谱面请离线 genchart --seed 重跑');
      });
      row.appendChild(info);
      row.appendChild(b);
      row.appendChild(seedIn);
      chartBtns.appendChild(row);
    });
  }
  loadManifest();

  // NOTE_SPEED 滑条（选曲界面，原生 input[type=range] 触屏可拖，localStorage 持久化）
  const rngSpeed = document.getElementById('rngSpeed');
  if (rngSpeed) {
    rngSpeed.value = String(noteSpeed);
    const sv = document.getElementById('rngSpeedVal');
    const showSpeed = function () { if (sv) sv.textContent = noteSpeed.toFixed(2) + '×'; };
    showSpeed();
    rngSpeed.addEventListener('input', function () {
      noteSpeed = Math.max(0.5, Math.min(2, Number(rngSpeed.value) || 1));
      try { localStorage.setItem('sk_note_speed', String(noteSpeed)); } catch (e) {}
      showSpeed();
    });
  }

  document.getElementById('btnEditor').addEventListener('click', function () {
    location.href = 'editor.html';
  });

  // 只读调试窗口：无头测试与排查用
  SK.__dbg = {
    get state() { return state; },
    get gameTime() { return gameTime; },
    get startTime() { return startTime; },
    get noteCount() { return noteCount; },
    get trackCount() { return tracks.length; },
    pool: pool
  };

  buildMenu();
  requestAnimationFrame(function (n) { lastT = n; requestAnimationFrame(frame); });
})();