import { VIEW_W, VIEW_H, FONT } from "../config.js";
import { t } from "../data/zh-CN.js";
import { skillById } from "../data/skills.js";

export function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const ch of text) {
    if (line && ctx.measureText(line + ch).width > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function cardSelectRects() {
  const w = 230;
  const h = 310;
  const gap = 40;
  const total = 3 * w + 2 * gap;
  const x0 = (VIEW_W - total) / 2;
  const y0 = 190;
  const rects = [];
  for (let i = 0; i < 3; i++) rects.push({ x: x0 + i * (w + gap), y: y0, w, h });
  return rects;
}

export function drawCardSelect(ctx, game) {
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd54f";
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(t("cardSelect.title"), VIEW_W / 2, 90);
  ctx.fillStyle = "#b0bec5";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(t("cardSelect.pick"), VIEW_W / 2, 140);

  const rects = cardSelectRects();
  game.skills.options.forEach((skillId, i) => {
    const sk = skillById(skillId);
    if (!sk) return;
    const r = rects[i];
    ctx.fillStyle = "#1c2330";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = sk.icon;
    ctx.lineWidth = 3;
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    ctx.fillStyle = sk.icon;
    ctx.beginPath();
    ctx.arc(r.x + 26, r.y + 26, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#101418";
    ctx.font = `bold 16px ${FONT}`;
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), r.x + 26, r.y + 27);
    ctx.textBaseline = "top";

    ctx.fillStyle = "#90a4ae";
    ctx.font = `14px ${FONT}`;
    ctx.fillText(t(`cardSelect.type.${sk.type}`), r.x + r.w / 2, r.y + 52);
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText(t(`skill.${sk.id}.name`), r.x + r.w / 2, r.y + 84);
    ctx.fillStyle = "#cfd8dc";
    ctx.font = `15px ${FONT}`;
    const lines = wrapText(ctx, t(`skill.${sk.id}.desc`), r.w - 36);
    lines.forEach((ln, li) => ctx.fillText(ln, r.x + r.w / 2, r.y + 134 + li * 24));

    const unlocked = game.skills.isUnlocked(skillId);
    const state = unlocked ? t("skill.optionUnlocked") : t("skill.optionNew");
    ctx.fillStyle = sk.icon;
    ctx.font = `14px ${FONT}`;
    ctx.fillText(state, r.x + r.w / 2, r.y + r.h - 32);
  });
}