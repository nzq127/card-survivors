import { VIEW_W, VIEW_H, FONT, CHARACTERS, CHARACTER_ORDER } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";

export function charSelectRects() {
  const w = 300;
  const h = 400;
  const gap = 40;
  const total = CHARACTER_ORDER.length * w + (CHARACTER_ORDER.length - 1) * gap;
  const x0 = (VIEW_W - total) / 2;
  const y0 = 180;
  return CHARACTER_ORDER.map((id, i) => ({ id, x: x0 + i * (w + gap), y: y0, w, h }));
}

export function charSwitchConfirmRects() {
  const w = 520;
  const h = 220;
  const d = { x: (VIEW_W - w) / 2, y: (VIEW_H - h) / 2 - 20, w, h };
  const bw = 170;
  const bh = 52;
  const y = d.y + d.h - bh - 26;
  return {
    dialog: d,
    yes: { x: d.x + d.w / 2 - bw - 18, y, w: bw, h: bh },
    no: { x: d.x + d.w / 2 + 18, y, w: bw, h: bh },
  };
}

function inRect(r, p) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function drawCharSelect(ctx) {
  ctx.fillStyle = "#0d1117";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd54f";
  ctx.font = `bold 40px ${FONT}`;
  ctx.fillText(t("charSelect.title"), VIEW_W / 2, 70);
  ctx.fillStyle = "#90a4ae";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(t("charSelect.hint"), VIEW_W / 2, 126);
  for (const r of charSelectRects()) {
    const ch = CHARACTERS[r.id];
    const hovered = inRect(r, Input.pointer);
    ctx.fillStyle = hovered ? "rgba(38,50,56,0.95)" : "rgba(16,21,28,0.9)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = hovered ? ch.color : "#37474f";
    ctx.lineWidth = hovered ? 3 : 1.5;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = ch.color;
    ctx.beginPath();
    ctx.arc(r.x + r.w / 2, r.y + 52, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(t(`char.${r.id}.name`), r.x + r.w / 2, r.y + 92);
    ctx.fillStyle = ch.color;
    ctx.font = `14px ${FONT}`;
    ctx.fillText(t(`char.${r.id}.role`), r.x + r.w / 2, r.y + 122);
    ctx.fillStyle = "#cfd8dc";
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`${t("char.weaponLabel")}: ${t(`char.${r.id}.weapon`)}`, r.x + r.w / 2, r.y + 150);
    ctx.fillText(`${t("char.skillLabel")}: ${t(`char.${r.id}.skill`)}`, r.x + r.w / 2, r.y + 172);
    ctx.fillStyle = "#90a4ae";
    ctx.font = `12px ${FONT}`;
    ctx.fillText(
      t("char.statLine", {
        hp: ch.stats.maxHp,
        crit: Math.round(ch.stats.crit * 100),
        speed: ch.stats.speed,
      }),
      r.x + r.w / 2,
      r.y + 202
    );
    ctx.fillStyle = "#78909c";
    ctx.font = `12px ${FONT}`;
    const bio = t(`char.${r.id}.bio`);
    const half = Math.ceil(bio.length / 2);
    ctx.fillText(bio.slice(0, half), r.x + r.w / 2, r.y + 236);
    ctx.fillText(bio.slice(half), r.x + r.w / 2, r.y + 254);
    ctx.fillStyle = "#546e7a";
    ctx.font = `12px ${FONT}`;
    ctx.fillText(`[ ${CHARACTER_ORDER.indexOf(r.id) + 1} ]`, r.x + r.w / 2, r.y + r.h - 26);
  }
}

export function routeCharSelect() {
  const rects = charSelectRects();
  if (Input.pointer.clicked) {
    for (const r of rects) {
      if (inRect(r, Input.pointer)) {
        Input.pointer.clicked = false;
        return r.id;
      }
    }
  }
  const digit = Input.consumeDigit();
  if (digit >= 1 && digit <= rects.length) return rects[digit - 1].id;
  return null;
}

export function drawCharSwitchConfirm(ctx) {
  const { dialog, yes, no } = charSwitchConfirmRects();
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(dialog.x, dialog.y, dialog.w, dialog.h);
  ctx.strokeStyle = "#ffd54f";
  ctx.lineWidth = 2;
  ctx.strokeRect(dialog.x, dialog.y, dialog.w, dialog.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 20px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t("char.switchConfirm"), VIEW_W / 2, dialog.y + 70);
  const hoveredYes = inRect(yes, Input.pointer);
  const hoveredNo = inRect(no, Input.pointer);
  ctx.fillStyle = hoveredYes ? "#37474f" : "#263238";
  ctx.fillRect(yes.x, yes.y, yes.w, yes.h);
  ctx.strokeStyle = "#66bb6a";
  ctx.lineWidth = 2;
  ctx.strokeRect(yes.x, yes.y, yes.w, yes.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `18px ${FONT}`;
  ctx.fillText(t("skill.removeYes"), yes.x + yes.w / 2, yes.y + yes.h / 2);
  ctx.fillStyle = hoveredNo ? "#37474f" : "#263238";
  ctx.fillRect(no.x, no.y, no.w, no.h);
  ctx.strokeStyle = "#ef5350";
  ctx.strokeRect(no.x, no.y, no.w, no.h);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(t("skill.removeNo"), no.x + no.w / 2, no.y + no.h / 2);
}

export function routeCharSwitchConfirm(input) {
  if (input.consumeCancel()) return "cancel";
  const { dialog, yes, no } = charSwitchConfirmRects();
  if (input.consumeClick()) {
    if (inRect(yes, input.pointer)) return "confirm";
    if (inRect(no, input.pointer)) return "cancel";
    if (!inRect(dialog, input.pointer)) return "cancel";
  }
  return null;
}