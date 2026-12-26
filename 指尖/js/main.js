/* main.js —— 主控模块：状态机、rAF 主循环、音符对象池、判定派发、踏板/结算联动
 * 判定逻辑、谱面数据、音频合成均为独立模块，本文件只做调度（换皮不换骨） */
(function () {

  const R = SK.Renderer, A = SK.Audio, J = SK.Judge, P = SK.Particles,
        I = SK.Input, C = SK.Charts, HD = SK.HandDraw;

  const TRAVEL_MS = 1500;  // 音符从顶部落到判定线的时长（与旧版一致）
  const LEAD_IN = 2000;    // 开曲倒数引导
  const POOL_MAX = 512;
  const NOTE_H = 26;

  const canvas = document.getElementById('game');
  const menuEl = document.getElementById('menu');
  const chartBtns = document.getElementById('chartBtns');

  let state = 'menu';      // menu | play | result
  let chart = null;
  let noteCount = 0, lastEndMs = 0, startIdx = 0;
  let stats = J.newStats();
  let startTime = 0;
  let pedal = false;
  let feedbacks = [];
  let combo = 0, maxCombo = 0, comboPopAt = -1;
  let resultOpenAt = 0, resultAcc = 1, resultRating = 'C';
  let currentChartIdx = 0;
  let lastT = 0;

  // 音符对象池：预分配复用，避免 GC
  const pool = [];
  for (let i = 0; i < POOL_MAX; i++) {
    pool.push({ midi: 0, time: 0, dur: 0, type: 'tap', cx: 0, w: 26, label: '', seed: 1, state: 0, handle: null });
  }
  // state: 0=未出现 1=下落中 2=长按保持 3=完成 4=丢失

  const pressCount = new Map();
  const pressedNames = new Set();

  R.init(canvas);

  function songTimeMs() { return (A.ensure().currentTime - startTime) * 1000; }
  function okWindow() { return 150 * (pedal ? 1.1 : 1); }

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
      n.seed = (i * 137 + 11) % 100000;
      n.state = 0;
      n.handle = null;
      if (n.time + n.dur > lastEndMs) lastEndMs = n.time + n.dur;
    }
    stats = J.newStats();
    combo = 0; maxCombo = 0; comboPopAt = -1;
    startIdx = 0;
    feedbacks = [];
    pressCount.clear();
    pressedNames.clear();
    pedal = false;
    A.setPedal(false);
    startTime = A.ensure().currentTime + LEAD_IN / 1000;
    state = 'play';
    menuEl.classList.add('hidden');
  }

  function finish() {
    state = 'result';
    resultOpenAt = performance.now();
    const acc = J.accuracy(stats);
    resultAcc = acc;
    resultRating = J.rating(acc, stats);
  }

  function pushFeedback(text, color) {
    feedbacks.push({ text: text, color: color, born: performance.now(), life: 750 });
    if (feedbacks.length > 8) feedbacks.shift();
  }

  function missNote(i) {
    pool[i].state = 4;
    J.applyHit(stats, 'miss');
    combo = 0;
    pushFeedback('MISS', '#e26d5a');
  }

  function tryHit(name) {
    const st = songTimeMs();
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
    comboPopAt = performance.now();
    const labels = { perfect: 'PERFECT!', good: 'GOOD', ok: 'OK' };
    const colors = { perfect: '#F5D76E', good: '#C9B6F5', ok: '#9db6d8' };
    pushFeedback(labels[g], colors[g]);
    P.spawn(n.cx, R.layout.judgeY, g === 'perfect' ? 22 : 12, colors[g]);
    const handle = A.playNote(n.midi, n.type === 'hold' ? n.dur : 0);
    n.state = n.type === 'hold' ? 2 : 3;
    if (n.type === 'hold') n.handle = handle;
  }

  function tryRelease(name) {
    const st = songTimeMs();
    const midi = C.noteToMidi(name);
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.state !== 2 || n.midi !== midi) continue;
      const end = n.time + n.dur;
      if (st >= end - 120) {
        n.state = 3;
        stats.score += 150;
        pushFeedback('HOLD!', '#79c47f');
        P.spawn(n.cx, R.layout.judgeY, 16, '#79c47f');
      } else {
        if (n.handle) n.handle.stop();
        n.state = 4;
        J.applyHit(stats, 'miss');
        combo = 0;
        pushFeedback('MISS', '#e26d5a');
      }
      return;
    }
  }

  function completeHold(n) {
    n.state = 3;
    stats.score += 150;
    pushFeedback('HOLD!', '#79c47f');
    P.spawn(n.cx, R.layout.judgeY, 16, '#79c47f');
  }

  function update(st) {
    const win = okWindow();
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.state === 0) {
        if (st >= n.time - TRAVEL_MS) n.state = 1;
      } else if (n.state === 1) {
        if (st > n.time + win) missNote(i);
      } else if (n.state === 2) {
        stats.score += 3;
        stats.holdTicks++;
        if (st >= n.time + n.dur) completeHold(n);
      }
    }
    while (startIdx < noteCount && (pool[startIdx].state === 3 || pool[startIdx].state === 4)) startIdx++;
    const now = performance.now();
    feedbacks = feedbacks.filter(function (f) { return now - f.born < f.life; });
  }

  function drawNotes(st) {
    const speed = (R.layout.judgeY + 60) / TRAVEL_MS;
    for (let i = startIdx; i < noteCount; i++) {
      const n = pool[i];
      if (n.state !== 1 && n.state !== 2) continue;
      let yTop, tailH = 0;
      if (n.state === 2) {
        yTop = R.layout.judgeY - NOTE_H / 2;
        tailH = Math.max(0, (n.time + n.dur - st) * speed) * (pedal ? 1.3 : 1); // 踏板拖尾拉长
      } else {
        yTop = R.layout.judgeY - (n.time - st) * speed - NOTE_H / 2;
        tailH = n.dur * speed;
      }
      if (yTop + NOTE_H < -tailH - 60) continue;
      if (yTop > R.layout.judgeY + 80) continue;
      R.drawNote(n.cx, yTop, n.w, NOTE_H, n.label, n.seed, n.state === 2, tailH);
    }
    // 开曲倒数
    if (st < 0) {
      const rc = R.ctx();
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

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(50, now - lastT || 16);
    lastT = now;
    const t = now / 1000;

    R.drawBackground(t);

    if (state === 'play') {
      const st = songTimeMs();
      update(st);
      R.drawKeyboard(pressedNames, t);
      drawNotes(st);
      P.update(dt);
      P.render(R.ctx());
      R.drawHUD(stats, combo, maxCombo, comboPopAt, now);
      R.drawFeedback(feedbacks, now);
      R.drawPedal(pedal, now);
      if (pedal) R.pedalTint();
      if (st > lastEndMs + 2000) finish();
    } else {
      R.drawKeyboard(pressedNames, t);
      if (state === 'result') {
        R.drawResult(stats, resultAcc, resultRating, now - resultOpenAt);
      }
    }
  }

  // ---------- 输入接线 ----------
  I.setCallbacks({
    onPress: function (name) {
      if (state !== 'play') return;
      const c = (pressCount.get(name) || 0) + 1;
      pressCount.set(name, c);
      if (c === 1) pressedNames.add(name);
      tryHit(name);
    },
    onRelease: function (name) {
      if (state !== 'play') return;
      const c = (pressCount.get(name) || 0) - 1;
      if (c <= 0) { pressCount.delete(name); pressedNames.delete(name); }
      else pressCount.set(name, c);
      tryRelease(name);
    },
    onPedal: function (on) {
      if (state !== 'play') return;
      pedal = on;
      A.setPedal(on);
    }
  });
  I.attach();

  // 结算界面：空格 / 点击重开
  window.addEventListener('keydown', function (e) {
    if (state === 'result' && e.key === ' ' && !e.repeat) startPlay(C.list[currentChartIdx]);
  });
  canvas.addEventListener('pointerdown', function () {
    if (state === 'result') startPlay(C.list[currentChartIdx]);
  });

  // ---------- 菜单 ----------
  function buildMenu() {
    chartBtns.innerHTML = '';
    C.list.forEach(function (c, i) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = c.name + '  ' + new Array(c.diff + 1).join('*') + '  (BPM ' + c.bpm + ')';
      b.addEventListener('click', function () {
        currentChartIdx = i;
        startPlay(c);
      });
      chartBtns.appendChild(b);
    });
  }

  document.getElementById('btnEditor').addEventListener('click', function () {
    location.href = 'editor.html';
  });

  buildMenu();
  requestAnimationFrame(function (n) { lastT = n; requestAnimationFrame(frame); });
})();