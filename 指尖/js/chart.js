/* chart.js —— 谱面系统：JSON 解析、音名转 MIDI、7 首内置示例谱面
 * 谱面格式：{ "bpm": 120, "offset": 0, "notes": [ { "time": 1000, "key": "C4", "type": "tap" },
 *            { "time": 2000, "key": "E4", "type": "hold", "duration": 800 } ] } */
window.SK = window.SK || {};
SK.Charts = (function () {

  const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  // 音名 → MIDI 号，支持 # 与 b，如 "C4" "D#5" "Bb3"
  function noteToMidi(name) {
    const m = /^([A-G])(#|b)?(-?\d)$/.exec(String(name).trim());
    if (!m) return -1;
    let midi = (parseInt(m[3], 10) + 1) * 12 + NOTE_INDEX[m[1]];
    if (m[2] === '#') midi++;
    else if (m[2] === 'b') midi--;
    return midi;
  }

  // 内置谱面构建器：seq 为 [音名, 占拍数, 长按拍数(可选)]，按 bpm 换算成毫秒
  function build(bpm, offset, diff, name, seq) {
    const beat = 60000 / bpm;
    let t = 0;
    const notes = [];
    for (const item of seq) {
      const key = item[0], beats = item[1], holdBeats = item[2];
      notes.push({
        time: Math.round(t),
        key: key,
        type: holdBeats ? 'hold' : 'tap',
        duration: holdBeats ? Math.round(holdBeats * beat) : 0
      });
      t += beats * beat;
    }
    return { bpm: bpm, offset: offset, diff: diff, name: name, notes: notes };
  }

  // ---- 内置谱面 1：《小星星》（难度 ★，节奏舒缓，含 2 处长按）----
  const twinkle = build(96, 0, 1, '小星星', [
    ['C4', 1], ['C4', 1], ['G4', 1], ['G4', 1], ['A4', 1], ['A4', 1], ['G4', 1.5, 1.5],
    ['F4', 1], ['F4', 1], ['E4', 1], ['E4', 1], ['D4', 1], ['D4', 1], ['C4', 2, 2],
    ['C4', 1], ['C4', 1], ['G4', 1], ['G4', 1], ['A4', 1], ['A4', 1], ['G4', 1.5, 1.5],
    ['F4', 1], ['F4', 1], ['E4', 1], ['E4', 1], ['D4', 1], ['D4', 1], ['C4', 2, 2]
  ]);

  // ---- 内置谱面 2：《欢乐颂》（难度 ★★，附点节奏 + 长按）----
  const ode = build(120, 0, 2, '欢乐颂', [
    ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1],
    ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
    ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
    ['E4', 1.5], ['D4', 0.5], ['D4', 2, 2],
    ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1],
    ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
    ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
    ['D4', 1.5], ['C4', 0.5], ['C4', 2, 2]
  ]);

  // ---- 内置谱面 3：《致爱丽丝》片段（难度 ★★★，八分音符密集 + 多处长按）----
  const elise = build(132, 0, 3, '致爱丽丝', [
    ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['D#5', 0.5],
    ['B4', 0.5], ['D5', 0.5], ['C5', 0.5], ['A4', 1, 1],
    ['C4', 0.5], ['E4', 0.5], ['A4', 0.5], ['B4', 1, 1],
    ['E4', 0.5], ['G#4', 0.5], ['B4', 0.5], ['C5', 0.5],
    ['E4', 0.5], ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5],
    ['B4', 1.5, 1.5],
    ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['D#5', 0.5],
    ['B4', 0.5], ['D5', 0.5], ['C5', 0.5], ['A4', 1, 1],
    ['C4', 0.5], ['E4', 0.5], ['A4', 0.5], ['B4', 2, 2]
  ]);

  // ---- 内置谱面 4：《生日快乐》（难度 ★，3/4 拍附点节奏）----
  const birthday = build(110, 0, 1, '生日快乐', [
    ['C4', 0.5], ['C4', 0.5], ['D4', 1], ['C4', 1], ['F4', 1], ['E4', 1.5],
    ['C4', 0.5], ['C4', 0.5], ['D4', 1], ['C4', 1], ['G4', 1], ['F4', 1.5],
    ['C4', 0.5], ['C4', 0.5], ['C5', 1], ['A4', 1], ['C5', 1], ['B4', 1], ['A4', 1.5],
    ['F4', 0.5], ['F4', 0.5], ['E4', 1], ['C4', 1], ['D4', 1], ['C4', 2]
  ]);

  // ---- 内置谱面 5：《两只老虎》（难度 ★，法语民谣 Frère Jacques 旋律）----
  const tigers = build(112, 0, 1, '两只老虎', [
    ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
    ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
    ['E4', 1], ['F4', 1], ['G4', 1], ['G4', 1],
    ['E4', 1], ['F4', 1], ['G4', 1], ['G4', 1],
    ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4', 0.5], ['E4', 1], ['C4', 1],
    ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4', 0.5], ['E4', 1], ['C4', 1],
    ['C4', 1], ['G4', 1], ['C4', 2]
  ]);

  // ---- 内置谱面 6：《玛丽有只小羊羔》（难度 ★，级进旋律入门）----
  const mary = build(110, 0, 1, '玛丽有只小羊羔', [
    ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['E4', 1], ['E4', 2],
    ['D4', 1], ['D4', 1], ['D4', 2],
    ['E4', 1], ['G4', 1], ['G4', 2],
    ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['E4', 1], ['E4', 1], ['E4', 1],
    ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 1], ['C4', 2]
  ]);

  // ---- 内置谱面 7：《铃儿响叮当》片段（难度 ★★，副歌前三乐句 ×2）----
  const jingle = build(140, 0, 2, '铃儿响叮当·片段', [
    ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['G4', 1], ['C4', 1], ['D4', 1], ['E4', 2],
    ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['G4', 1], ['C4', 1], ['D4', 1], ['E4', 2]
  ]);

  const list = [twinkle, ode, elise, birthday, tigers, mary, jingle];

  // 解析外部 JSON 谱面（编辑器导出格式），统一排序、校验字段
  function parse(data) {
    const bpm = Number(data.bpm) || 120;
    const offset = Number(data.offset) || 0;
    const notes = (Array.isArray(data.notes) ? data.notes : []).map(function (n) {
      const hold = n.type === 'hold';
      return {
        time: Math.round(Number(n.time) || 0) + offset,
        key: String(n.key),
        type: hold ? 'hold' : 'tap',
        duration: hold ? Math.max(100, Number(n.duration) || 0) : 0
      };
    }).filter(function (n) { return noteToMidi(n.key) >= 0; });
    notes.sort(function (a, b) { return a.time - b.time; });
    return { bpm: bpm, offset: offset, diff: Number(data.diff) || 1, name: data.name || '自定义谱面', notes: notes };
  }

  return { list: list, parse: parse, noteToMidi: noteToMidi };
})();