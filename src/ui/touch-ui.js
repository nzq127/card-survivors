import { VIEW_W, VIEW_H, FONT } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";
import { inRect } from "./overlays.js";
import { buildTooltipData, drawTooltip, tooltipSize } from "./equipment-ui.js";
import { drawSkillTooltip } from "./skill-ui.js";

export function touchCardLayout(card) {
  const w = 560;
  const h = 470;
  const box = { x: VIEW_W / 2 - w / 2, y: VIEW_H / 2 - h / 2 - 16, w, h };
  const btnW = 168;
  const btnH = 52;
  const gap = 24;
  const btnY = box.y + box.h - btnH - 22;
  const btnX0 = box.x + (box.w - (btnW * 2 + gap)) / 2;
  const buttons = [];
  if (card.kind === "skill") {
    buttons.push({ id: "equip", rect: { x: btnX0, y: btnY, w: btnW, h: btnH }, label: t("touch.cardEquip") });
  }
  if (card.kind === "shop") {
    buttons.push({ id: "buy", rect: { x: btnX0, y: btnY, w: btnW, h: btnH }, label: t("touch.cardBuy") });
  }
  if (card.kind === "equipment") {
    buttons.push({ id: "discard", rect: { x: btnX0, y: btnY, w: btnW, h: btnH }, label: t("touch.cardDiscard") });
  }
  buttons.push({ id: "cancel", rect: { x: btnX0 + btnW + gap, y: btnY, w: btnW, h: btnH }, label: t("touch.cardCancel") });
  return { box, buttons };
}

export function drawTouchCard(ctx, game, card) {
  const layout = touchCardLayout(card);
  ctx.fillStyle = "#0c1016";
  ctx.fillRect(layout.box.x, layout.box.y, layout.box.w, layout.box.h);
  ctx.strokeStyle = "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(layout.box.x, layout.box.y, layout.box.w, layout.box.h);
  const manager = game.scene ? game.scene.manager : null;
  if (card.kind === "skill") {
    drawSkillTooltip(ctx, game.skills, card.skillId, layout.box.x + (layout.box.w - 320) / 2, layout.box.y + 26);
  } else if (manager) {
    const data = buildTooltipData(manager, card.equipmentId);
    if (data) {
      const size = tooltipSize(data);
      drawTooltip(ctx, data, layout.box.x + (layout.box.w - size.w) / 2, layout.box.y + 26);
      if (card.kind === "shop" && card.price !== undefined) {
        ctx.fillStyle = "#ffe082";
        ctx.font = `bold 16px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(t("event.shopPrice", { v: card.price }), VIEW_W / 2, layout.box.y + 30 + size.h);
      }
    }
  }
  for (const b of layout.buttons) {
    const hovered = inRect(b.rect, Input.pointer);
    const isCancel = b.id === "cancel";
    ctx.fillStyle = hovered ? "#455a64" : isCancel ? "#263238" : "#37474f";
    ctx.fillRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h);
    ctx.strokeStyle = isCancel ? "#546e7a" : "#ffd54f";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b.rect.x, b.rect.y, b.rect.w, b.rect.h);
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold 17px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.label, b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2);
  }
}