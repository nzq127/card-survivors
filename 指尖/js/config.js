/* config.js —— 全局常量配置
 * 键位映射表写死、永不变；黑键折叠与超八度折叠规则同样写死在此，不支持自定义、不加载配置 */
window.SK = window.SK || {};
SK.CONFIG = (function () {

  // 左排 ASDF → C4~F4（左手），右排 HJKL → G4~C5（右手）
  const KEY_MAP = {
    'a': 'C4', 's': 'D4', 'd': 'E4', 'f': 'F4',
    'h': 'G4', 'j': 'A4', 'k': 'B4', 'l': 'C5'
  };

  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const LETTERS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];

  // 黑键固定折叠表（写死）：C#/Db→C、D#/Eb→D、F#/Gb→G、G#/Ab→A、A#/Bb→B
  const BLACK_FOLD = {
    'C#': 'C', 'Db': 'C',
    'D#': 'D', 'Eb': 'D',
    'F#': 'G', 'Gb': 'G',
    'G#': 'A', 'Ab': 'A',
    'A#': 'B', 'Bb': 'B'
  };

  // 任意音名 → 折叠进 C4~C5(MIDI 60~72) 的 8 键白键音名
  // 步骤：① 超八度抬/压进音域 ② 黑键按固定表折叠到白键
  function resolveKey(name) {
    const m = /^([A-G])(#|b)?(-?\d)$/.exec(String(name).trim());
    if (!m) return null;
    let midi = (parseInt(m[3], 10) + 1) * 12 + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    while (midi > 72) midi -= 12; // 高于 C5 → 减八度压回
    while (midi < 60) midi += 12; // 低于 C4 → 加八度抬回
    if (m[2]) {
      const target = BLACK_FOLD[m[1] + m[2]];
      if (target) midi = Math.floor(midi / 12) * 12 + SEMI[target]; // 同八度内换白键
    }
    return LETTERS[midi % 12] + (Math.floor(midi / 12) - 1);
  }

  return {
    KEY_MAP: KEY_MAP,
    resolveKey: resolveKey,
    BLACK_FOLD: BLACK_FOLD,
    // ---- 批次二：光影层开关 ----
    BG_LIGHT_ANIM: true,   // false = 完全不叠光影层
    BG_LIGHT_SCALE: 1.0,   // 光影动画速度倍率：0 = 静止，2 = 加倍
    BG_LIGHT_LOW: false,   // 低配：关浮尘与光线角度变化，只保留光晕呼吸
    DEBUG_JUDGE_LINE: false, // 调试：画出判定线精确 Y / 音符中心 Y / 时间差 ms
    // ---- 批次三：屏幕震动开关 ----
    SCREEN_SHAKE: true
  };
})();