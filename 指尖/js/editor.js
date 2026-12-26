/* editor.js —— NoteTool 简易谱面编辑器：
 * 点击琴键在预览光标处添加音符，实时下落预览，可试听、导出 / 导入 JSON、本地保存 */
(function () {

  const R = SK.Renderer, A = SK.Audio, C = SK.Charts;
  const TRAVEL_MS = 1600; // 与游戏一致的下落速度

  const canvas = document.getElementById('edcanvas');
  const jsonBox = document.getElementById('jsonBox');
  const noteListEl = document.getElementById('noteList');
  const inpBpm = document.getElementById('inpBpm');
  const inpOffset = document.getElementById('inpOffset');

  let notes = [];          // {time, key, type, duration}
  let mode = 'tap';        // tap | hold
  let previewTime = -1500; // 预览光标（毫秒），即判定线所在位置对应的谱面时间
  let playing = false;
  let lastT = 0;

  R.init(canvas);

  // ---------- 音符列表 UI ----------
  function refreshList() {
    noteListEl.innerHTML = '';
    const head = document.createElement('div');
    head.innerHTML = '<b>音符列表（' + notes.length + '）</b>';
    noteListEl.appendChild(head);
    notes.forEach(function (n, i) {
      const row = document.createElement('div');
      row.className = 'row';
      const label = document.createElement('span');
      label.textContent = n.time + 'ms ' + n.key + (n.type === 'hold' ? ' hold ' + n.duration + 'ms' : '');
      const del = document.createElement('button');
      del.className = 'del';
      del.textContent = '删';
      del.addEventListener('click', function () {
        notes.splice(i, 1);
        refreshList();
      });
      row.appendChild(label);
      row.appendChild(del);
      noteListEl.appendChild(row);
    });
  }

  // ---------- 点击琴键添加音符 ----------
  canvas.addEventListener('pointerdown', function (e) {
    const r = canvas.getBoundingClientRect();
    const name = R.keyAtPoint(e.clientX - r.left, e.clientY - r.top);
    if (!name) return;
    A.ensure();
    A.playNote(C.noteToMidi(name), 0); // 试听
    const t = Math.max(0, Math.round(previewTime));
    notes.push({
      time: t,
      key: name,
      type: mode === 'hold' ? 'hold' : 'tap',
      duration: mode === 'hold' ? 800 : 0
    });
    notes.sort(function (a, b) { return a.time - b.time; });
    refreshList();
  });

  // ---------- 预览渲染 ----------
  function drawPreview() {
    const rc = R.ctx();
    const speed = (R.layout.judgeY + 80) / TRAVEL_MS;
    for (const n of notes) {
      const y = R.layout.judgeY - (n.time - previewTime) * speed - 13;
      if (y < -260 || y > R.layout.judgeY + 40) continue;
      const tailH = n.type === 'hold' ? n.duration * speed : 0;
      const rk = SK.CONFIG.resolveKey(n.key);
      R.drawNote(R.noteX(rk), y, R.noteW(rk), 26, rk.replace(/\d+/g, ''), (n.time % 9973) + 3, false, tailH);
    }
    // 光标时间指示
    const sz = R.size();
    rc.save();
    rc.textAlign = 'center';
    rc.font = 'bold 18px "Segoe Print",sans-serif';
    rc.lineWidth = 4;
    rc.lineJoin = 'round';
    rc.strokeStyle = 'rgba(20,26,38,0.8)';
    rc.strokeText(Math.round(previewTime) + ' ms', sz.W / 2, 60);
    rc.fillStyle = '#F7F5EF';
    rc.fillText(Math.round(previewTime) + ' ms', sz.W / 2, 60);
    rc.restore();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(50, now - lastT || 16);
    lastT = now;
    const t = now / 1000;

    if (playing) {
      previewTime += dt;
      for (const n of notes) {
        if (!n._played && previewTime >= n.time) {
          n._played = true;
          A.playNote(C.noteToMidi(SK.CONFIG.resolveKey(n.key)), n.duration);
        }
      }
    }

    R.drawBackground(t);
    drawPreview();
    R.drawKeyboard(new Set(), t);
  }

  // ---------- 工具栏 ----------
  document.getElementById('btnMode').addEventListener('click', function (e) {
    mode = mode === 'tap' ? 'hold' : 'tap';
    e.target.textContent = '模式：' + (mode === 'tap' ? '单击' : '长按');
  });

  document.getElementById('btnPlay').addEventListener('click', function (e) {
    playing = !playing;
    if (playing) {
      previewTime = -1500;
      notes.forEach(function (n) { n._played = false; });
      A.ensure();
    }
    e.target.textContent = playing ? '暂停' : '预览';
  });

  document.getElementById('btnClear').addEventListener('click', function () {
    notes = [];
    refreshList();
  });

  function buildJson() {
    return {
      bpm: Number(inpBpm.value) || 120,
      offset: Number(inpOffset.value) || 0,
      notes: notes.map(function (n) {
        return { time: n.time, key: n.key, type: n.type, duration: n.duration };
      })
    };
  }

  document.getElementById('btnExport').addEventListener('click', function () {
    const str = JSON.stringify(buildJson(), null, 1);
    jsonBox.value = str;
    // 同时提供下载
    const blob = new Blob([str], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'starrykeys-chart.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.getElementById('btnImport').addEventListener('click', function () {
    try {
      const d = JSON.parse(jsonBox.value);
      if (!Array.isArray(d.notes)) throw new Error('bad');
      notes = d.notes.map(function (n) {
        return {
          time: Math.round(Number(n.time) || 0),
          key: String(n.key),
          type: n.type === 'hold' ? 'hold' : 'tap',
          duration: Number(n.duration) || 0
        };
      }).sort(function (a, b) { return a.time - b.time; });
      inpBpm.value = d.bpm || 120;
      inpOffset.value = d.offset || 0;
      refreshList();
    } catch (err) {
      alert('JSON 格式错误，请检查内容');
    }
  });

  document.getElementById('btnSave').addEventListener('click', function () {
    localStorage.setItem('sk_editor_chart', JSON.stringify(buildJson()));
  });

  document.getElementById('btnLoad').addEventListener('click', function () {
    const s = localStorage.getItem('sk_editor_chart');
    if (!s) { alert('没有已保存的谱面'); return; }
    try {
      const d = JSON.parse(s);
      notes = (d.notes || []).map(function (n) {
        return {
          time: Math.round(Number(n.time) || 0),
          key: String(n.key),
          type: n.type === 'hold' ? 'hold' : 'tap',
          duration: Number(n.duration) || 0
        };
      }).sort(function (a, b) { return a.time - b.time; });
      inpBpm.value = d.bpm || 120;
      inpOffset.value = d.offset || 0;
      refreshList();
    } catch (err) {
      alert('保存数据损坏');
    }
  });

  refreshList();
  requestAnimationFrame(function (n) { lastT = n; requestAnimationFrame(frame); });
})();