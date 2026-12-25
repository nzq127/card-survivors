import { VIEW_W, VIEW_H, FONT, SKILL_CONFIG } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";
import { SKILLS, skillById } from "../data/skills.js";
import { wrapText } from "./cardSelect.js";

export function skillSlots() {
  const w = 92;
  const h = 108;
  const gap = 10;
  const total = SKILL_CONFIG.slotCount * w + (SKILL_CONFIG.slotCount - 1) * gap;
  const x0 = (VIEW_W - total) / 2;
  const y0 = VIEW_H - h - 16;
  const rects = [];
  for (let i = 0; i < SKILL_CONFIG.slotCount; i++) {
    rects.push({ x: x0 + i * (w + gap), y: y0, w, h });
  }
  return rects;
}

export function hitSkillSlot(rects, p) {
  for (let i = 0; i < rects.length; i++) {
    if (p.x >= rects[i].x && p.x <= rects[i].x + rects[i].w && p.y >= rects[i].y && p.y <= rects[i].y + rects[i].h) {
      return i;
    }
  }
  return -1;
}

function inRect(r, p) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function skillConfirmDialogRect() {
  const w = 560;
  const h = 380;
  return { x: (VIEW_W - w) / 2, y: (VIEW_H - h) / 2 - 30, w, h };
}

export function skillConfirmRects() {
  const d = skillConfirmDialogRect();
  const bw = 170;
  const bh = 52;
  const y = d.y + d.h - bh - 26;
  return {
    yes: { x: d.x + d.w / 2 - bw - 18, y, w: bw, h: bh },
    no: { x: d.x + d.w / 2 + 18, y, w: bw, h: bh },
  };
}

function drawConfirmButton(ctx, r, label, accent) {
  const hovered = inRect(r, Input.pointer);
  ctx.fillStyle = hovered ? "#37474f" : "#263238";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `18px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2);
}

export function drawSkillUnequipConfirm(ctx, skills, skillId) {
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const sk = skillById(skillId);
  const d = skillConfirmDialogRect();
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(d.x, d.y, d.w, d.h);
  ctx.strokeStyle = sk ? sk.icon : "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(d.x, d.y, d.w, d.h);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(t("skill.confirmUnequip"), VIEW_W / 2, d.y + 20);
  const max = SKILL_CONFIG.maxLevel;
  if (sk) {
    const level = skills.levelOf(skillId);
    ctx.fillStyle = sk.icon;
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillText(`${t(`skill.${skillId}.name`)}  ${t("skill.levelLabel", { level, max })}`, VIEW_W / 2, d.y + 56);
    ctx.textAlign = "left";
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = "#ffffff";
    let ty = d.y + 92;
    for (const ln of wrapText(ctx, t(`skill.${skillId}.levels.${level}`), d.w - 48)) {
      ctx.fillText(ln, d.x + 24, ty);
      ty += 20;
    }
    ty += 12;
    if (level < max) {
      ctx.fillStyle = "#ffd54f";
      ctx.font = `13px ${FONT}`;
      ctx.fillText(t("skill.nextLevel"), d.x + 24, ty);
      ty += 20;
      ctx.fillStyle = "#cfd8dc";
      for (const ln of wrapText(ctx, t(`skill.${skillId}.levels.${level + 1}`), d.w - 48)) {
        ctx.fillText(ln, d.x + 24, ty);
        ty += 20;
      }
    } else {
      ctx.fillStyle = "#ffb300";
      ctx.font = `13px ${FONT}`;
      ctx.fillText(t("skill.maxLevelHint"), d.x + 24, ty);
    }
  }
  const btns = skillConfirmRects();
  drawConfirmButton(ctx, btns.yes, t("skill.removeYes"), "#66bb6a");
  drawConfirmButton(ctx, btns.no, t("skill.removeNo"), "#ef5350");
}

export function routeSkillUnequipConfirm(input, entered = false) {
  if (input.consumeCancel()) return "cancel";
  if (input.consumeConfirm && input.consumeConfirm()) return "confirm";
  const d = skillConfirmDialogRect();
  if (input.consumeClick()) {
    const btns = skillConfirmRects();
    if (inRect(btns.yes, input.pointer)) return "confirm";
    if (inRect(btns.no, input.pointer)) return "cancel";
    if (!inRect(d, input.pointer)) return "cancel";
  }
  if (entered && !inRect(d, input.pointer)) return "cancel";
  return null;
}

export function skillGainFloaterSpec(res) {
  if (!res || !res.skillId) return null;
  const name = t(`skill.${res.skillId}.name`);
  if (res.status === "acquired" || res.status === "equipped") {
    return { text: t("skill.got", { name, level: res.level }), color: "#c5e1a5" };
  }
  if (res.status === "stored") return { text: t("skill.storedFull"), color: "#ffb300" };
  if (res.status === "upgraded") {
    return { text: t("skill.upgraded", { name, level: res.level }), color: "#90caf9" };
  }
  if (res.status === "needSlot") return { text: t("skill.needSlot"), color: "#ffb300" };
  if (res.status === "maxed") return { text: t("skill.maxed"), color: "#ffb300" };
  return null;
}

export function drawSkillTooltip(ctx, skills, skillId, x, y) {
  const sk = skillById(skillId);
  if (!sk) return;
  const level = skills.levelOf(skillId);
  const max = SKILL_CONFIG.maxLevel;
  const w = 320;
  const curLines = wrapText(ctx, t(`skill.${skillId}.levels.${level}`), w - 28);
  const nextLines = level < max ? wrapText(ctx, t(`skill.${skillId}.levels.${level + 1}`), w - 28) : [];
  const h = 46 + curLines.length * 18 + (nextLines.length ? 24 + nextLines.length * 18 : 0);
  const px = Math.min(Math.max(x, 8), VIEW_W - w - 8);
  const py = Math.min(Math.max(y, 8), VIEW_H - h - 8);
  ctx.fillStyle = "rgba(12,16,22,0.94)";
  ctx.fillRect(px, py, w, h);
  ctx.strokeStyle = sk.icon;
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, w, h);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  let ty = py + 10;
  ctx.fillStyle = sk.icon;
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText(`${t(`skill.${skillId}.name`)}  ${t("skill.levelLabel", { level, max })}`, px + 12, ty);
  ty += 24;
  ctx.fillStyle = "#ffffff";
  ctx.font = `13px ${FONT}`;
  for (const ln of curLines) {
    ctx.fillText(ln, px + 12, ty);
    ty += 18;
  }
  if (nextLines.length) {
    ty += 6;
    ctx.fillStyle = "#ffd54f";
    ctx.font = `12px ${FONT}`;
    ctx.fillText(t("skill.nextLevel"), px + 12, ty);
    ty += 18;
    ctx.fillStyle = "#cfd8dc";
    for (const ln of nextLines) {
      ctx.fillText(ln, px + 12, ty);
      ty += 18;
    }
  }
}

export function drawSkillBar(ctx, skills, ui) {
  const rects = skillSlots();
  const max = SKILL_CONFIG.maxLevel;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = "#90a4ae";
  let hint = t("hud.skillLabel");
  if (skills.unlocked.length === 0) hint = t("skill.barHint");
  else if (skills.equippedCount() === 0) hint = t("skill.panelHint");
  ctx.fillText(hint, rects[0].x, rects[0].y - 20);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const skillId = skills.slots[i];
    ctx.fillStyle = "rgba(10,14,20,0.6)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const active = i === ui.hoverIndex || i === ui.selectedIndex;
    ctx.strokeStyle = active ? "#ffd54f" : "#37474f";
    ctx.lineWidth = active ? 2 : 1;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = "#78909c";
    ctx.font = `12px ${FONT}`;
    ctx.fillText(String(i + 1), r.x + 6, r.y + 4);
    if (skillId) {
      const sk = skillById(skillId);
      const level = skills.levelOf(skillId);
      ctx.fillStyle = sk.icon;
      ctx.beginPath();
      ctx.arc(r.x + r.w / 2, r.y + 34, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = `14px ${FONT}`;
      ctx.fillText(t(`skill.${skillId}.name`), r.x + r.w / 2, r.y + 56);
      ctx.font = `12px ${FONT}`;
      ctx.fillStyle = "#ffd54f";
      ctx.fillText(t("skill.levelLabel", { level, max }), r.x + r.w / 2, r.y + 78);
      ctx.textAlign = "left";
    }
  }
  if (ui.hoverIndex >= 0 && ui.hoverIndex < rects.length && skills.slots[ui.hoverIndex] && !ui.confirmSkill) {
    const r = rects[ui.hoverIndex];
    drawSkillTooltip(ctx, skills, skills.slots[ui.hoverIndex], r.x + r.w / 2 - 160, r.y - 160);
  }
  if (ui.confirmSkill) drawSkillUnequipConfirm(ctx, skills, ui.confirmSkill);
}

export function skillPanelLayout(skills) {
  const slotW = 150;
  const slotH = 90;
  const gap = 16;
  const total = SKILL_CONFIG.slotCount * slotW + (SKILL_CONFIG.slotCount - 1) * gap;
  const x0 = (VIEW_W - total) / 2;
  const slotsY = 150;
  const slots = [];
  for (let i = 0; i < SKILL_CONFIG.slotCount; i++) {
    slots.push({ x: x0 + i * (slotW + gap), y: slotsY, w: slotW, h: slotH });
  }
  const chipW = 470;
  const chipH = 46;
  const colGap = 20;
  const libX0 = (VIEW_W - (2 * chipW + colGap)) / 2;
  const libY0 = 300;
  const library = skills.unlocked.map((skillId, i) => ({
    skillId,
    rect: {
      x: libX0 + (i % 2) * (chipW + colGap),
      y: libY0 + Math.floor(i / 2) * (chipH + 10),
      w: chipW,
      h: chipH,
    },
  }));
  return { slots, library };
}

function chipLine(ctx, text, x, y, maxW) {
  const lines = wrapText(ctx, text, maxW);
  if (lines.length === 0) return;
  ctx.fillText(lines.length > 1 ? `${lines[0]}…` : lines[0], x, y);
}

export function drawSkillPanel(ctx, skills, ui) {
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textBaseline = "top";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd54f";
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText(t("skill.panelTitle"), VIEW_W / 2, 52);
  ctx.textAlign = "right";
  ctx.fillStyle = "#78909c";
  ctx.font = `13px ${FONT}`;
  ctx.fillText(t("skill.panelClose"), VIEW_W - 24, 60);

  const layout = skillPanelLayout(skills);
  const max = SKILL_CONFIG.maxLevel;
  ctx.textAlign = "left";
  ctx.fillStyle = "#b0bec5";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(t("skill.equippedTitle"), layout.slots[0].x, 112);
  for (let i = 0; i < layout.slots.length; i++) {
    const r = layout.slots[i];
    const skillId = skills.slots[i];
    ctx.fillStyle = "rgba(16,21,28,0.9)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const selected = i === ui.selectedSlot;
    ctx.strokeStyle = selected ? "#ffd54f" : "#37474f";
    ctx.lineWidth = selected ? 2 : 1;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = "#78909c";
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(String(i + 1), r.x + 6, r.y + 4);
    if (skillId) {
      const sk = skillById(skillId);
      const level = skills.levelOf(skillId);
      ctx.fillStyle = sk.icon;
      ctx.beginPath();
      ctx.arc(r.x + 26, r.y + 30, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = `15px ${FONT}`;
      ctx.fillText(t(`skill.${skillId}.name`), r.x + 48, r.y + 16);
      ctx.fillStyle = "#ffd54f";
      ctx.font = `13px ${FONT}`;
      ctx.fillText(t("skill.levelLabel", { level, max }), r.x + 48, r.y + 40);
      ctx.fillStyle = "#90a4ae";
      ctx.font = `12px ${FONT}`;
      chipLine(ctx, t(`skill.${skillId}.levels.${level}`), r.x + 10, r.y + 62, r.w - 20);
    }
  }

  ctx.textAlign = "left";
  ctx.fillStyle = "#b0bec5";
  ctx.font = `16px ${FONT}`;
  const libLabelX = layout.library.length > 0 ? layout.library[0].rect.x : layout.slots[0].x;
  ctx.fillText(t("skill.libraryTitle"), libLabelX, 262);
  if (layout.library.length === 0) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#78909c";
    ctx.font = `14px ${FONT}`;
    ctx.fillText(t("skill.libraryEmpty"), VIEW_W / 2, 320);
  }
  for (const chip of layout.library) {
    ctx.fillStyle = "rgba(16,21,28,0.9)";
    ctx.fillRect(chip.rect.x, chip.rect.y, chip.rect.w, chip.rect.h);
    ctx.strokeStyle = "#37474f";
    ctx.lineWidth = 1;
    ctx.strokeRect(chip.rect.x, chip.rect.y, chip.rect.w, chip.rect.h);
    const level = skills.levelOf(chip.skillId);
    const sk = skillById(chip.skillId);
    ctx.fillStyle = sk.icon;
    ctx.beginPath();
    ctx.arc(chip.rect.x + 18, chip.rect.y + 16, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `14px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(t(`skill.${chip.skillId}.name`), chip.rect.x + 34, chip.rect.y + 6);
    if (level > 0) {
      ctx.fillStyle = "#ffd54f";
      ctx.font = `12px ${FONT}`;
      ctx.textAlign = "right";
      ctx.fillText(t("skill.levelLabel", { level, max }), chip.rect.x + chip.rect.w - 10, chip.rect.y + 8);
      ctx.textAlign = "left";
    }
    ctx.fillStyle = "#90a4ae";
    ctx.font = `12px ${FONT}`;
    const descText = level > 0 ? t(`skill.${chip.skillId}.levels.${level}`) : t(`skill.${chip.skillId}.desc`);
    chipLine(ctx, descText, chip.rect.x + 34, chip.rect.y + 26, chip.rect.w - 44);
  }

  if (!ui.confirmSkill) {
    const p = Input.pointer;
    let hoverSkill = null;
    for (let i = 0; i < layout.slots.length; i++) {
      if (skills.slots[i] && inRect(layout.slots[i], p)) {
        hoverSkill = skills.slots[i];
        break;
      }
    }
    if (!hoverSkill) {
      for (const chip of layout.library) {
        if (inRect(chip.rect, p)) {
          hoverSkill = chip.skillId;
          break;
        }
      }
    }
    if (hoverSkill) drawSkillTooltip(ctx, skills, hoverSkill, p.x + 16, p.y + 16);
  }

  if (ui.confirmSkill) drawSkillUnequipConfirm(ctx, skills, ui.confirmSkill);
}

export function routeSkillPanelAction(input, skills) {
  const layout = skillPanelLayout(skills);
  if (input.pointer.rightClicked) {
    for (let i = 0; i < layout.slots.length; i++) {
      if (skills.slots[i] && inRect(layout.slots[i], input.pointer)) {
        input.pointer.rightClicked = false;
        return { type: "unequip", slotIndex: i };
      }
    }
  }
  if (input.consumeCancel()) return { type: "close" };
  if (input.consumeClick()) {
    for (let i = 0; i < layout.slots.length; i++) {
      if (inRect(layout.slots[i], input.pointer)) return { type: "slotClick", slotIndex: i };
    }
    for (const chip of layout.library) {
      if (inRect(chip.rect, input.pointer)) return { type: "equip", skillId: chip.skillId };
    }
  }
  return null;
}