import { VIEW_W, VIEW_H, FONT, SKILL_CONFIG, HP_FEEDBACK, HIT_FEEDBACK, COMBO_CONFIG } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";
import { drawSkillBar } from "./skill-ui.js";

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function shakeOffset(shake, mag) {
  if (!(shake > 0)) return { x: 0, y: 0 };
  const m = (mag || HIT_FEEDBACK.shakeMag) * (shake / HIT_FEEDBACK.shakeTime);
  return { x: (Math.random() * 2 - 1) * m, y: (Math.random() * 2 - 1) * m };
}

export function drawHud(ctx, game) {
  const p = game.player;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  if (p.bloodBattle && p.bloodBattle.time > 0) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#ef9a9a";
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText(t("hud.bloodBattle", { s: p.bloodBattle.time.toFixed(1) }), VIEW_W / 2, 92);
    ctx.textAlign = "left";
  }

  const glow = game.hitGlow || 0;
  if (glow > 0) {
    const k = Math.min(1, glow / HIT_FEEDBACK.glowTime);
    ctx.fillStyle = `rgba(229,57,53,${0.14 * k})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.strokeStyle = `rgba(255,82,82,${0.5 * k})`;
    ctx.lineWidth = 28;
    ctx.strokeRect(14, 14, VIEW_W - 28, VIEW_H - 28);
  }

  ctx.fillStyle = "rgba(10,14,20,0.55)";
  ctx.fillRect(16, 12, 324, 96);

  const maxHp = p.stats.maxHp;
  const hp = Math.max(0, p.hp);
  const ratio = maxHp > 0 ? Math.min(1, hp / maxHp) : 0;
  const trailRatio = Math.max(ratio, Math.min(1, Math.max(0, p.hpTrail ?? hp) / maxHp));
  const low = ratio <= HP_FEEDBACK.warnRatio;
  const flashK = Math.max(0, (p.hpFlash || 0) / HP_FEEDBACK.flashTime);

  ctx.fillStyle = "#3a3f4a";
  ctx.fillRect(28, 24, 300, 16);
  ctx.fillStyle = "#ffab91";
  ctx.fillRect(28, 24, 300 * trailRatio, 16);
  let barColor = "#e53935";
  if (low) {
    barColor = Math.floor((game.elapsed || 0) * 6) % 2 === 0 ? "#ff1744" : "#ff8a80";
  }
  ctx.fillStyle = barColor;
  ctx.fillRect(28, 24, 300 * ratio, 16);
  if (flashK > 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.85 * flashK})`;
    ctx.fillRect(28, 24, 300 * ratio, 16);
  }
  ctx.fillStyle = low ? "#ff8a80" : "#ffffff";
  ctx.font = `13px ${FONT}`;
  ctx.fillText(`${t("hud.hp")} ${Math.ceil(hp)} / ${maxHp}`, 28, 46);

  ctx.fillStyle = "#263238";
  ctx.fillRect(28, 66, 300, 10);
  ctx.fillStyle = "#4f8ef7";
  ctx.fillRect(28, 66, 300 * Math.min(1, p.xp / p.xpNeed), 10);
  ctx.fillStyle = "#cfd8dc";
  ctx.fillText(`${t("hud.level")} ${p.level}`, 28, 82);

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = `22px ${FONT}`;
  ctx.fillText(`${t("hud.time")} ${formatTime(game.elapsed)}`, VIEW_W / 2, 16);

  ctx.textAlign = "right";
  ctx.font = `18px ${FONT}`;
  ctx.fillText(`${t("hud.kills")} ${game.kills}`, VIEW_W - 24, 16);

  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = "#b0bec5";
  ctx.fillText(
    t("hud.skillSummary", { n: game.skills.equippedCount(), total: SKILL_CONFIG.slotCount }),
    VIEW_W - 24,
    42
  );

  if (game.dungeonMode && game.scene) {
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = "#ffd54f";
    ctx.fillText(t("hud.gold", { v: game.scene.gold }), VIEW_W - 24, 64);
    const ci = game.scene.comboInfo();
    if (ci.count > 0) {
      ctx.fillStyle = "#ff7043";
      ctx.font = `bold 15px ${FONT}`;
      ctx.fillText(t("hud.combo", { n: ci.count }), VIEW_W - 24, 88);
      const barW = 110;
      ctx.fillStyle = "rgba(38,50,56,0.8)";
      ctx.fillRect(VIEW_W - 24 - barW, 108, barW, 5);
      ctx.fillStyle = "#ff7043";
      ctx.fillRect(VIEW_W - 24 - barW, 108, barW * Math.min(1, ci.remaining / COMBO_CONFIG.window), 5);
    }
  }

  drawSkillBar(ctx, game.skills, {
    hoverIndex: game.skillHoverIndex,
    suppressTooltip: game.state === "skillPanel",
    selectedIndex: game.skillSelectedIndex,
    confirmSkill:
      game.skillUnequip !== null && game.skills.slots[game.skillUnequip]
        ? game.skills.slots[game.skillUnequip]
        : null,
  });

  const js = Input.joystickLogical();
  if (js) {
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(js.ox, js.oy, 70, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.arc(js.cx, js.cy, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  if (Input.touchActive) drawTouchButtons(ctx);
}

export function drawFloorLabel(ctx, run) {
  ctx.font = `16px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd54f";
  ctx.fillText(run.floorLabel(), 24, 116);
}

export function drawTouchButtons(ctx) {
  const rects = Input.touchButtonRects;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold 20px ${FONT}`;
  for (const name of Object.keys(rects)) {
    const r = rects[name];
    ctx.fillStyle = "rgba(38,50,56,0.78)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = name === "confirm" ? "#66bb6a" : "#ef5350";
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(t(name === "confirm" ? "ui.confirm" : "ui.cancel"), r.x + r.w / 2, r.y + r.h / 2);
  }
}

export function drawOrientationHint(ctx) {
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(0, 0, VIEW_W, 64);
  ctx.fillStyle = "#ffd54f";
  ctx.font = `18px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t("ui.rotateHint"), VIEW_W / 2, 32);
}