/* judge.js —— 判定模块：四档判定窗口、连击/分数/准确率统计、结算评级
 * 四档：PERFECT(±30ms) / GOOD(±90ms) / OK(±150ms) / MISS(超出窗口)
 * 踏板开启时所有窗口 ×1.1 */
window.SK = window.SK || {};
SK.Judge = (function () {

  const BASE = { perfect: 30, good: 90, ok: 150 }; // 判定窗口基准（毫秒）
  const SCORE = { perfect: 300, good: 200, ok: 100 };

  function pedalScale(pedal) {
    return pedal ? 1.1 : 1;
  }

  // 按与判定线的毫秒距离返回档位
  function grade(deltaMs, pedal) {
    const s = pedalScale(pedal);
    const d = Math.abs(deltaMs);
    if (d <= BASE.perfect * s) return 'perfect';
    if (d <= BASE.good * s) return 'good';
    if (d <= BASE.ok * s) return 'ok';
    return 'miss';
  }

  function newStats() {
    return { score: 0, combo: 0, maxCombo: 0, perfect: 0, good: 0, ok: 0, miss: 0, judged: 0, holdTicks: 0 };
  }

  // 应用一次命中/Miss，返回本次得分（含连击加成）
  function applyHit(stats, g) {
    stats.judged++;
    if (g === 'miss') {
      stats.miss++;
      stats.combo = 0;
      return 0;
    }
    stats[g]++;
    stats.combo++;
    if (stats.combo > stats.maxCombo) stats.maxCombo = stats.combo;
    return SCORE[g] + Math.min(stats.combo, 50) * 2; // 连击加成，上限 100
  }

  // 准确率：Perfect 满权重，Good 0.72，OK 0.45
  function accuracy(stats) {
    if (!stats.judged) return 1;
    return (stats.perfect * 1 + stats.good * 0.72 + stats.ok * 0.45) / stats.judged;
  }

  // 结算评级：S / A / B / C
  function rating(acc, stats) {
    if (acc >= 0.95 && stats.miss === 0) return 'S';
    if (acc >= 0.85) return 'A';
    if (acc >= 0.70) return 'B';
    return 'C';
  }

  return { grade: grade, newStats: newStats, applyHit: applyHit, accuracy: accuracy, rating: rating, SCORE: SCORE };
})();