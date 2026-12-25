import { xpNeed } from "../config.js";

export function addXp(player, amount) {
  player.xp += amount;
  let ups = 0;
  while (player.xp >= player.xpNeed) {
    player.xp -= player.xpNeed;
    player.level++;
    player.xpNeed = xpNeed(player.level);
    ups++;
  }
  return ups;
}