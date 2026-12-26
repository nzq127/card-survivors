/* audio.js —— Web Audio 程序化钢琴音色合成（无任何外部音频文件）
 * 音色模型：三角波基频 + 正弦八度泛音（轻微失谐）→ 低通滤波 → ADSR 包络
 * 另加一条反馈延迟模拟小音乐厅的空间感 */
window.SK = window.SK || {};
SK.Audio = (function () {

  let ctx = null;      // AudioContext（首次用户手势时创建）
  let master = null;   // 总音量节点
  let pedal = false;   // 延音踏板状态：影响释放时长

  // 惰性初始化，必须在用户手势中调用（浏览器自动播放策略）
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.45;
      master.connect(ctx.destination);
      // 简单混响：反馈延迟
      const delay = ctx.createDelay(0.8);
      delay.delayTime.value = 0.17;
      const fb = ctx.createGain();
      fb.gain.value = 0.22;
      const wet = ctx.createGain();
      wet.gain.value = 0.16;
      master.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /* 播放一个钢琴音。
   * sustainMs > 0 表示长按音符的预期延音时长（毫秒），包络会撑到这个时长再释放；
   * 返回句柄，长按中途松手（判 Miss）时可调用 handle.stop() 快速淡出。 */
  function playNote(midi, sustainMs) {
    const c = ensure();
    const t = c.currentTime;
    const f = midiToFreq(midi);

    const g = c.createGain();
    g.gain.value = 0;

    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(Math.min(9000, f * 7), t);
    filt.frequency.exponentialRampToValueAtTime(Math.max(350, f * 2), t + 0.6);

    const o1 = c.createOscillator(); // 基频：三角波，钢琴主体
    o1.type = 'triangle';
    o1.frequency.value = f;

    const o2 = c.createOscillator(); // 八度泛音：正弦波，增加亮度
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    o2.detune.value = 5;
    const g2 = c.createGain();
    g2.gain.value = 0.35;

    o1.connect(filt);
    o2.connect(g2);
    g2.connect(filt);
    filt.connect(g);
    g.connect(master);

    // ADSR 包络：A 极快 / D 到半音量 / S 维持 / R 视踏板与长按而定
    const peak = 0.55;
    const rel = sustainMs > 0
      ? sustainMs / 1000 + (pedal ? 1.2 : 0.35)
      : (pedal ? 1.6 : 0.7);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);                    // Attack
    g.gain.exponentialRampToValueAtTime(peak * 0.5, t + 0.18);          // Decay→Sustain
    g.gain.setTargetAtTime(0.0001, t + rel, 0.12);                      // Release

    o1.start(t);
    o2.start(t);
    const endT = t + rel + 1.6;
    o1.stop(endT);
    o2.stop(endT);

    return {
      stop: function () { // 提前松手：80ms 快速淡出
        const now = c.currentTime;
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
        try { o1.stop(now + 0.1); o2.stop(now + 0.1); } catch (e) { /* 已停止 */ }
      }
    };
  }

  // 踏板开关：开启后所有新音的释放变长（延音效果）
  function setPedal(on) {
    pedal = !!on;
  }

  // ---- 批次五附加：段位低频加强 + 爆发态 pad 铺底（合成链路追加节点，不改音色模型） ----
  let lowNode = null;
  let padNodes = null, padGain = null;
  function graph() {
    if (!lowNode) {
      lowNode = ctx.createBiquadFilter();
      lowNode.type = 'lowshelf';
      lowNode.frequency.value = 200;
      lowNode.gain.value = 0;
      master.connect(lowNode);
      lowNode.connect(ctx.destination);
    }
  }
  // tier4+：低频微加强（dB）
  function setLowBoost(db) {
    if (!ctx) return;
    graph();
    lowNode.gain.setTargetAtTime(db || 0, ctx.currentTime, 0.15);
  }
  // 爆发态：正弦叠加 pad 铺底，淡入 1s / 淡出 1s
  function setPad(on) {
    if (!ctx) return;
    graph();
    if (on && !padNodes) {
      padGain = ctx.createGain();
      padGain.gain.value = 0;
      padGain.connect(master);
      padNodes = [220, 277.18, 329.63].map(function (f) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = 0.33;
        o.connect(g);
        g.connect(padGain);
        o.start();
        return o;
      });
      padGain.gain.setTargetAtTime(0.05, ctx.currentTime, 0.4);
    } else if (!on && padNodes) {
      padGain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      const nodes = padNodes;
      padNodes = null;
      padGain = null;
      setTimeout(function () {
        nodes.forEach(function (o) { try { o.stop(); } catch (e) { /* 已停止 */ } });
      }, 1200);
    }
  }

  return { ensure: ensure, playNote: playNote, setPedal: setPedal, midiToFreq: midiToFreq,
           setLowBoost: setLowBoost, setPad: setPad,
           out: function () { return master; } }; // 批次七：音乐总线（lowBoost/pad 仍生效）
})();