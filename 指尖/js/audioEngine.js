/* audioEngine.js —— 批次七：外部音乐双路径播放 + 合成兜底
 * 路径 A（file://）：<audio> 元素 + createMediaElementSource（不设 crossorigin，避免 CORS 校验）
 * 路径 B（http/https）：fetch + decodeAudioData + AudioBufferSourceNode（同源本地资源）
 * 统一接口：load / play / pause / resume / seek / getCurrentTime / setVolume / tick
 * 兜底：音频加载失败 → 合成模式（console 提示，不白屏不崩）；现有合成逻辑保留为 fallback
 * 时序对齐：每帧 tick(gameTimeSec) 与音频时钟做差值补偿，容差 ±30ms 内不动 */
window.SK = window.SK || {};
SK.AudioEngine = (function () {

  const TOL = 0.030; // ±30ms 容差
  let mode = null;        // 'file' | 'http' | 'synth'
  let url = null;
  let el = null;          // 路径 A 的 <audio>
  let srcNode = null;     // 路径 B 的 BufferSource
  let buf = null;
  let gainNode = null;
  let ctx = null;
  let playing = false;
  let offsetSec = 0;      // 曲目起点偏移
  let startCtx = 0;       // 路径 B 播放时的 ctx.currentTime

  function ensureCtx() {
    if (!ctx) ctx = SK.Audio.ensure(); // 复用现有 AudioContext 与 master 图
    return ctx;
  }
  function bus() { return SK.Audio.out(); } // master：lowBoost / pad 等效果仍作用于音乐

  function detect() {
    const p = (typeof location !== 'undefined' && location.protocol) || 'file:';
    return p === 'http:' || p === 'https:' ? 'http' : 'file';
  }

  function load(u) {
    url = u;
    const c = ensureCtx();
    if (!gainNode) {
      gainNode = c.createGain();
      gainNode.gain.value = 0.9;
      gainNode.connect(bus());
    }
    if (detect() === 'http') loadHttp(c);
    else loadMedia(c);
  }

  // ---- 路径 A：file:// 专用 ----
  function loadMedia(c) {
    mode = 'file';
    el = new Audio();
    el.src = url;          // 相对路径；不设 crossorigin
    el.preload = 'auto';
    el.addEventListener('error', function () {
      console.warn('[audioEngine] 未找到音频文件，已切换合成模式');
      mode = 'synth';
      playing = false;
    });
    try {
      const src = c.createMediaElementSource(el);
      src.connect(gainNode);
    } catch (e) {
      console.warn('[audioEngine] mediaElementSource 失败，切换合成模式：' + e.message);
      mode = 'synth';
    }
  }

  // ---- 路径 B：http/https 精确解码 ----
  function loadHttp(c) {
    mode = 'http';
    fetch(url)
      .then(function (r) { return r.arrayBuffer(); })
      .then(function (ab) { return c.decodeAudioData(ab); })
      .then(function (b) { buf = b; })
      .catch(function () {
        console.warn('[audioEngine] 未找到音频文件，已切换合成模式');
        mode = 'synth';
      });
  }

  function play(atSec) {
    offsetSec = atSec || 0;
    const c = ensureCtx();
    if (mode === 'synth' || !url) return;
    if (mode === 'file') {
      el.currentTime = offsetSec;
      const p = el.play();
      if (p && p.catch) p.catch(function () {});
      playing = true;
    } else if (buf) {
      srcNode = c.createBufferSource();
      srcNode.buffer = buf;
      srcNode.connect(gainNode);
      srcNode.start(0, offsetSec);
      startCtx = c.currentTime;
      playing = true;
    }
  }

  function pause() {
    playing = false;
    if (mode === 'file' && el) el.pause();
    // 路径 B 由 main 的 ctx.suspend() 冻结（沿用已有暂停逻辑）
  }
  function resume() {
    if (mode === 'synth' || !url) return;
    playing = true;
    if (mode === 'file' && el) {
      const p = el.play();
      if (p && p.catch) p.catch(function () {});
    } else if (buf && !srcNode) {
      play(getCurrentTime());
    }
  }

  function seek(t) {
    offsetSec = t;
    if (mode === 'file' && el) el.currentTime = t;
    else if (buf) {
      const c = ensureCtx();
      if (srcNode) { try { srcNode.stop(); } catch (e) { /* 已停止 */ } }
      srcNode = c.createBufferSource();
      srcNode.buffer = buf;
      srcNode.connect(gainNode);
      srcNode.start(0, t);
      startCtx = c.currentTime;
    }
  }

  function getCurrentTime() {
    if (mode === 'file' && el) return el.currentTime;
    if (mode === 'http' && srcNode) return offsetSec + (ctx.currentTime - startCtx);
    return offsetSec;
  }

  function setVolume(v) {
    if (gainNode) gainNode.gain.value = v;
  }

  // 每帧对齐：与 gameTime 差值补偿，容差 ±30ms 内不动
  function tick(gameTimeSec) {
    if (!playing || mode === 'synth') return 0;
    const cur = getCurrentTime();
    const drift = gameTimeSec - cur;
    if (Math.abs(drift) > TOL) {
      if (mode === 'file' && el) el.currentTime = gameTimeSec;
      else if (buf) seek(gameTimeSec);
    }
    return drift;
  }

  function modeName() { return mode; }

  return {
    load: load, play: play, pause: pause, resume: resume,
    seek: seek, getCurrentTime: getCurrentTime, setVolume: setVolume,
    tick: tick, mode: modeName, element: function () { return el; }
  };
})();