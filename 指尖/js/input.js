/* input.js —— 输入模块：固定 8 键（左排 ASDF / 右排 HJKL）+ 空格延音踏板
 * 键位映射来自 config.js 的 KEY_MAP；不支持自定义键位、不加载配置；
 * 已移除鼠标/触屏点击琴键输入与 H 键手部开关 */
window.SK = window.SK || {};
SK.Input = (function () {

  const KEYMAP = SK.CONFIG.KEY_MAP;

  let onPress = null;      // (noteName) => void
  let onRelease = null;    // (noteName) => void
  let onPedal = null;      // (bool) => void

  const keyboardDown = new Set();       // 按住的键盘按键

  function attach() {
    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === ' ') {
        e.preventDefault(); // 防止页面滚动
        if (onPedal) onPedal(true);
        return;
      }
      const note = KEYMAP[k];
      if (note) {
        e.preventDefault();
        if (!keyboardDown.has(k)) {
          keyboardDown.add(k);
          if (onPress) onPress(note);
        }
      }
    });

    window.addEventListener('keyup', function (e) {
      const k = e.key.toLowerCase();
      if (k === ' ') {
        if (onPedal) onPedal(false);
        return;
      }
      if (keyboardDown.has(k)) {
        keyboardDown.delete(k);
        if (onRelease) onRelease(KEYMAP[k]);
      }
    });
  }

  function setCallbacks(c) {
    onPress = c.onPress;
    onRelease = c.onRelease;
    onPedal = c.onPedal;
  }

  return { attach: attach, setCallbacks: setCallbacks };
})();