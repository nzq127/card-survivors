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

export function portraitGuideLayout() {
  const box = { x: VIEW_W / 2 - 300, y: VIEW_H / 2 - 180, w: 600, h: 360 };
  const btnW = 260;
  const btnH = 60;
  const button = { x: VIEW_W / 2 - btnW / 2, y: box.y + box.h - btnH - 44, w: btnW, h: btnH };
  return { box, button };
}

export function drawPortraitGuide(ctx, game) {
  const layout = portraitGuideLayout();
  ctx.fillStyle = "#0a0e14";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd54f";
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(t("guide.title"), VIEW_W / 2, layout.box.y + 36);
  ctx.fillStyle = "#cfd8dc";
  ctx.font = `16px ${FONT}`;
  const desc = game.portraitGuideFallback ? t("guide.fallback") : t("guide.desc");
  ctx.fillText(desc, VIEW_W / 2, layout.box.y + 120);
  const b = layout.button;
  const hovered = inRect(b, Input.pointer);
  ctx.fillStyle = hovered ? "#455a64" : "#37474f";
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = "#ffd54f";
  ctx.lineWidth = 2;
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 20px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(game.portraitGuideFallback ? t("guide.continue") : t("guide.switch"), b.x + b.w / 2, b.y + b.h / 2);
}

export function touchKeyHintLayout() {
  const box = { x: VIEW_W / 2 - 320, y: VIEW_H / 2 - 220, w: 640, h: 440 };
  const btnW = 240;
  const btnH = 52;
  const button = { x: VIEW_W / 2 - btnW / 2, y: box.y + box.h - btnH - 28, w: btnW, h: btnH };
  return { box, button };
}

export const TOUCH_HINT_ITEMS = ["hint.joystick", "hint.confirm", "hint.operate", "hint.active", "hint.equip", "hint.pause"];

export function drawTouchKeyHint(ctx) {
  const layout = touchKeyHintLayout();
  ctx.fillStyle = "rgba(8,10,16,0.82)";
  ctx.fillRect(layout.box.x, layout.box.y, layout.box.w, layout.box.h);
  ctx.strokeStyle = "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(layout.box.x, layout.box.y, layout.box.w, layout.box.h);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd54f";
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillText(t("hint.title"), VIEW_W / 2, layout.box.y + 22);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = `15px ${FONT}`;
  let y = layout.box.y + 76;
  for (const key of TOUCH_HINT_ITEMS) {
    ctx.fillText(t(key), layout.box.x + 44, y);
    y += 36;
  }
  const b = layout.button;
  const hovered = inRect(b, Input.pointer);
  ctx.fillStyle = hovered ? "#455a64" : "#37474f";
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = "#ffd54f";
  ctx.lineWidth = 2;
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 17px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t("hint.gotIt"), b.x + b.w / 2, b.y + b.h / 2);
}