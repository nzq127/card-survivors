import { VIEW_W, VIEW_H, FONT, GROUND_FILTER_OPTIONS } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";

const OPTION_LABEL_KEYS = {
  all: "settings.filterAll",
  rare: "settings.filterRare",
  epic: "settings.filterEpic",
};

export function settingsLayout() {
  const box = { x: VIEW_W / 2 - 270, y: VIEW_H / 2 - 190, w: 540, h: 380 };
  const optW = 160;
  const optH = 52;
  const gap = 14;
  const optsX = box.x + (box.w - (optW * GROUND_FILTER_OPTIONS.length + gap * (GROUND_FILTER_OPTIONS.length - 1))) / 2;
  const optY = box.y + 150;
  const options = GROUND_FILTER_OPTIONS.map((key, i) => ({
    key,
    labelKey: OPTION_LABEL_KEYS[key],
    rect: { x: optsX + i * (optW + gap), y: optY, w: optW, h: optH },
  }));
  const closeBtn = { x: box.x + box.w / 2 - 80, y: box.y + box.h - 72, w: 160, h: 50 };
  return { box, options, closeBtn };
}

function inRect(r, p) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function drawSettings(ctx, game) {
  const l = settingsLayout();
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(l.box.x, l.box.y, l.box.w, l.box.h);
  ctx.strokeStyle = "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(l.box.x, l.box.y, l.box.w, l.box.h);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd54f";
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText(t("settings.title"), VIEW_W / 2, l.box.y + 18);
  ctx.fillStyle = "#b0bec5";
  ctx.font = `17px ${FONT}`;
  ctx.fillText(t("settings.groundFilter"), VIEW_W / 2, l.box.y + 78);
  ctx.fillStyle = "#78909c";
  ctx.font = `13px ${FONT}`;
  ctx.fillText(t("settings.hint"), VIEW_W / 2, l.box.y + 106);
  const current = (game && game.groundFilter) || "all";
  for (const o of l.options) {
    const selected = current === o.key;
    const hovered = inRect(o.rect, Input.pointer);
    ctx.fillStyle = selected ? "#37474f" : hovered ? "#2c3944" : "#263238";
    ctx.fillRect(o.rect.x, o.rect.y, o.rect.w, o.rect.h);
    ctx.strokeStyle = selected ? "#ffd54f" : "#546e7a";
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.strokeRect(o.rect.x, o.rect.y, o.rect.w, o.rect.h);
    ctx.fillStyle = selected ? "#ffd54f" : "#ffffff";
    ctx.font = `16px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(t(o.labelKey), o.rect.x + o.rect.w / 2, o.rect.y + o.rect.h / 2);
  }
  const cb = l.closeBtn;
  const cbHover = inRect(cb, Input.pointer);
  ctx.fillStyle = cbHover ? "#37474f" : "#263238";
  ctx.fillRect(cb.x, cb.y, cb.w, cb.h);
  ctx.strokeStyle = "#546e7a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cb.x, cb.y, cb.w, cb.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `16px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t("settings.close"), cb.x + cb.w / 2, cb.y + cb.h / 2);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
}

export function routeSettingsClick(input, game) {
  if (input.consumeCancel()) return "close";
  if (!input.pointer.clicked) return null;
  input.pointer.clicked = false;
  const l = settingsLayout();
  if (inRect(l.closeBtn, input.pointer)) return "close";
  for (const o of l.options) {
    if (inRect(o.rect, input.pointer)) return `set:${o.key}`;
  }
  if (!inRect(l.box, input.pointer)) return "close";
  return null;
}