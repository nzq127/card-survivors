import { VIEW_W, VIEW_H, FONT, SKILL_CONFIG, CHARACTER_SKILL_CONFIG, POOL_SYNERGY, CHARACTERS } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";
import { SKILLS, skillById } from "../data/skills.js";
import { wrapText } from "./cardSelect.js";

export function skillBarLayout() {
  const w = 92;
  const h = 108;
  const gap = 10;
  const chipW = 128;
  const slotsW = SKILL_CONFIG.slotCount * w + (SKILL_CONFIG.slotCount - 1) * gap;
  const total = chipW + 12 + slotsW + 12 + chipW;
  const x0 = (VIEW_W - total) / 2;
  const y0 = VIEW_H - h - 16;
  const talent = { x: x0, y: y0, w: chipW, h };
  const slots = [];
  const slotButtons = [];
  for (let i = 0; i < SKILL_CONFIG.slotCount; i++) {
    const r = { x: x0 + chipW + 12 + i * (w + gap), y: y0, w, h };
    slots.push(r);
    slotButtons.push({ x: r.x + r.w - 44, y: r.y, w: 44, h: 44 });
  }
  const active = { x: x0 + chipW + 12 + slotsW + 12, y: y0, w: chipW, h };
  return { talent, slots, slotButtons, active };
}

export function hitSkillSlotButton(rects, p) {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return i;
  }
  return -1;
}

export function skillSlots() {
  return skillBarLayout().slots;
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

export function skillEquipPromptRect() {
  const w = 480;
  const h = 190;
  return { x: (VIEW_W - w) / 2, y: (VIEW_H - h) / 2 - 40, w, h };
}

export function skillEquipPromptBtns() {
  const d = skillEquipPromptRect();
  const bw = 160;
  const bh = 50;
  const y = d.y + d.h - bh - 24;
  return {
    yes: { x: d.x + d.w / 2 - bw - 18, y, w: bw, h: bh },
    no: { x: d.x + d.w / 2 + 18, y, w: bw, h: bh },
  };
}

export function drawSkillEquipPrompt(ctx, skillId, level) {
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const d = skillEquipPromptRect();
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(d.x, d.y, d.w, d.h);
  const sk = skillById(skillId);
  ctx.strokeStyle = sk ? sk.icon : "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(d.x, d.y, d.w, d.h);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(t("skill.equipPromptTitle", { name: t(`skill.${skillId}.name`) }), VIEW_W / 2, d.y + 26);
  ctx.fillStyle = sk ? sk.icon : "#ffd54f";
  ctx.font = `bold 17px ${FONT}`;
  ctx.fillText(
    `${t(`skill.${skillId}.name`)}  ${t("skill.levelLabel", { level, max: SKILL_CONFIG.maxLevel })}`,
    VIEW_W / 2,
    d.y + 64
  );
  ctx.fillStyle = "#90a4ae";
  ctx.font = `14px ${FONT}`;
  ctx.fillText(t("skill.equipPromptHint"), VIEW_W / 2, d.y + 98);
  const btns = skillEquipPromptBtns();
  drawConfirmButton(ctx, btns.yes, t("ui.yes"), "#66bb6a");
  drawConfirmButton(ctx, btns.no, t("ui.no"), "#ef5350");
}

export function routeSkillEquipPrompt(input) {
  if (input.consumeCancel()) return "cancel";
  if (input.consumeConfirm && input.consumeConfirm()) return "confirm";
  const d = skillEquipPromptRect();
  if (input.consumeClick()) {
    const btns = skillEquipPromptBtns();
    if (inRect(btns.yes, input.pointer)) return "confirm";
    if (inRect(btns.no, input.pointer)) return "cancel";
    if (!inRect(d, input.pointer)) return "cancel";
  }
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
  if (res.status === "upgradedUnequipped") {
    return { text: t("skill.upgradedUnequipped", { name, level: res.level }), color: "#90caf9" };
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
  ctx.fillStyle = "#0c1016";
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
  const pool = sk.rolePool;
  if (pool && pool !== "boss" && pool !== "general" && skills.poolCounts) {
    const syn = POOL_SYNERGY[pool];
    const n = skills.poolCounts[pool] || 0;
    const nextTier = syn.tiers.find((tier) => tier.count > n);
    ctx.fillStyle = "#80deea";
    ctx.font = `12px ${FONT}`;
    ctx.fillText(
      nextTier
        ? t("skill.synergyHint", { name: t(syn.nameKey), n, next: nextTier.count })
        : t("skill.synergyMax", { name: t(syn.nameKey) }),
      px + 12,
      ty + 4
    );
  }
}

function drawTalentChip(ctx, skills, r, hovered) {
  ctx.fillStyle = hovered ? "rgba(30,38,48,0.9)" : "rgba(10,14,20,0.6)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = hovered ? "#ffd54f" : "#37474f";
  ctx.lineWidth = hovered ? 2 : 1;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "#b0bec5";
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(t("skill.talentTitle"), r.x + 6, r.y + 4);
  const id = skills.talentId;
  if (!id) return;
  const sk = skillById(id);
  const level = skills.exclusiveLevel();
  ctx.fillStyle = sk ? sk.icon : "#90a4ae";
  ctx.beginPath();
  ctx.arc(r.x + r.w / 2, r.y + 40, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = `13px ${FONT}`;
  ctx.fillText(
    t("skill.talentLine", { name: t(`skill.${id}.name`), level, max: SKILL_CONFIG.maxLevel }),
    r.x + r.w / 2,
    r.y + 62
  );
  ctx.textAlign = "left";
}

function drawActiveChip(ctx, skills, r, hovered) {
  ctx.fillStyle = hovered ? "rgba(30,38,48,0.9)" : "rgba(10,14,20,0.6)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = hovered ? "#ffd54f" : "#37474f";
  ctx.lineWidth = hovered ? 2 : 1;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "#b0bec5";
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(t("skill.activeTitle"), r.x + 6, r.y + 4);
  const id = skills.activeId;
  if (!id) return;
  const cd = Math.max(0, skills.player.charSkillCd || 0);
  const total = (CHARACTER_SKILL_CONFIG[id] || {}).cooldown || 1;
  ctx.textAlign = "center";
  ctx.fillStyle = cd > 0 ? "#90a4ae" : "#81d4fa";
  ctx.font = `14px ${FONT}`;
  ctx.fillText(t(`skill.${id}.name`), r.x + r.w / 2, r.y + 28);
  const bw = r.w - 24;
  ctx.fillStyle = "#263238";
  ctx.fillRect(r.x + 12, r.y + 54, bw, 10);
  const k = cd > 0 ? 1 - cd / total : 1;
  ctx.fillStyle = cd > 0 ? "#ffb300" : "#66bb6a";
  ctx.fillRect(r.x + 12, r.y + 54, bw * Math.max(0, Math.min(1, k)), 10);
  ctx.fillStyle = cd > 0 ? "#ffb300" : "#90a4ae";
  ctx.font = `12px ${FONT}`;
  ctx.fillText(cd > 0 ? t("hud.activeCd", { s: cd.toFixed(1) }) : t("skill.activeReady"), r.x + r.w / 2, r.y + 72);
  if (skills.charId && CHARACTERS[skills.charId] && CHARACTERS[skills.charId].activeSkill === "twinSummon") {
    ctx.fillStyle = "#a5d6a7";
    ctx.fillText(t("skill.summonUses", { n: skills.player.summonUsesLeft ?? 2 }), r.x + r.w / 2, r.y + 88);
  }
  ctx.textAlign = "left";
}

export function drawSkillBar(ctx, skills, ui) {
  const layout = skillBarLayout();
  const rects = layout.slots;
  const max = SKILL_CONFIG.maxLevel;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = "#90a4ae";
  let hint = t("hud.skillLabel");
  if (skills.unlocked.length === 0 && !skills.talentId) hint = t("skill.barHint");
  else if (skills.equippedCount() === 0) hint = t("skill.panelHint");
  ctx.fillText(hint, layout.talent.x, layout.talent.y - 20);
  drawTalentChip(ctx, skills, layout.talent, ui.hoverIndex === -2);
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
    if (Input.touchActive && skillId) {
      const btn = layout.slotButtons[i];
      ctx.fillStyle = "rgba(10,14,20,0.85)";
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
      ctx.strokeStyle = "#78909c";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
      ctx.fillStyle = "#cfd8dc";
      ctx.font = `bold 20px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("⋯", btn.x + btn.w / 2, btn.y + btn.h / 2 + 2);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }
  }
  drawActiveChip(ctx, skills, layout.active, ui.hoverIndex === -3);
  if (!ui.suppressTooltip) {
    if (ui.hoverIndex >= 0 && ui.hoverIndex < rects.length && skills.slots[ui.hoverIndex] && !ui.confirmSkill) {
      const r = rects[ui.hoverIndex];
      drawSkillTooltip(ctx, skills, skills.slots[ui.hoverIndex], r.x + r.w / 2 - 160, r.y - 160);
    }
    if (ui.hoverIndex === -2 && skills.talentId && !ui.confirmSkill) {
      drawSkillTooltip(ctx, skills, skills.talentId, layout.talent.x + layout.talent.w / 2 - 160, layout.talent.y - 170);
    }
  }
  if (ui.confirmSkill) drawSkillUnequipConfirm(ctx, skills, ui.confirmSkill);
}

export function skillPanelLayout(skills, scroll = 0) {
  const slotW = 150;
  const slotH = 90;
  const gap = 16;
  const total = SKILL_CONFIG.slotCount * slotW + (SKILL_CONFIG.slotCount - 1) * gap;
  const x0 = (VIEW_W - total) / 2;
  const talentRect = { x: x0, y: 92, w: total, h: 62 };
  const slotsY = talentRect.y + talentRect.h + 34;
  const slots = [];
  const slotButtons = [];
  for (let i = 0; i < SKILL_CONFIG.slotCount; i++) {
    const r = { x: x0 + i * (slotW + gap), y: slotsY, w: slotW, h: slotH };
    slots.push(r);
    slotButtons.push({ x: r.x + r.w - 44, y: r.y + r.h - 44, w: 44, h: 44 });
  }
  const activeRect = { x: x0, y: slotsY + slotH + 14, w: total, h: 56 };
  const chipW = 470;
  const chipH = 46;
  const colGap = 20;
  const libX0 = (VIEW_W - (2 * chipW + colGap)) / 2;
  const headerY = activeRect.y + activeRect.h + 18;
  const vpX = libX0 - 12;
  const vpY = headerY + 28;
  const vpW = 2 * chipW + colGap + 40;
  const vpH = VIEW_H - 18 - vpY;
  const rows = Math.ceil(skills.unlocked.length / 2);
  const contentH = rows * (chipH + 10);
  const maxScroll = Math.max(0, contentH - vpH);
  const s = Math.max(0, Math.min(scroll, maxScroll));
  const library = skills.unlocked.map((skillId, i) => ({
    skillId,
    rect: {
      x: libX0 + (i % 2) * (chipW + colGap),
      y: vpY + Math.floor(i / 2) * (chipH + 10) - s,
      w: chipW,
      h: chipH,
    },
  }));
  const libViewport = { x: vpX, y: vpY, w: vpW, h: vpH };
  let scrollTrack = null;
  let scrollThumb = null;
  if (maxScroll > 0 && contentH > 0) {
    const trackX = vpX + vpW - 18;
    const trackY = vpY + 4;
    const trackH = vpH - 8;
    scrollTrack = { x: trackX, y: trackY, w: 10, h: trackH };
    const thumbH = Math.max(28, (vpH / contentH) * trackH);
    const thumbY = trackY + (s / maxScroll) * (trackH - thumbH);
    scrollThumb = { x: trackX, y: thumbY, w: 10, h: thumbH };
  }
  return { talentRect, slots, slotButtons, activeRect, library, libViewport, libHeader: { x: libX0, y: headerY }, maxScroll, scroll: s, scrollTrack, scrollThumb };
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
  ctx.fillText(t("skill.panelTitle"), VIEW_W / 2, 40);
  ctx.textAlign = "right";
  ctx.fillStyle = "#78909c";
  ctx.font = `13px ${FONT}`;
  ctx.fillText(t("skill.panelClose"), VIEW_W - 24, 48);

  const layout = skillPanelLayout(skills, ui.libScroll || 0);
  const max = SKILL_CONFIG.maxLevel;

  ctx.fillStyle = "rgba(16,21,28,0.9)";
  ctx.fillRect(layout.talentRect.x, layout.talentRect.y, layout.talentRect.w, layout.talentRect.h);
  ctx.strokeStyle = "#37474f";
  ctx.lineWidth = 1;
  ctx.strokeRect(layout.talentRect.x, layout.talentRect.y, layout.talentRect.w, layout.talentRect.h);
  ctx.textAlign = "left";
  ctx.fillStyle = "#b0bec5";
  ctx.font = `15px ${FONT}`;
  ctx.fillText(t("skill.talentTitle"), layout.talentRect.x + 10, layout.talentRect.y + 8);
  if (skills.talentId) {
    const level = skills.exclusiveLevel();
    const sk = skillById(skills.talentId);
    ctx.fillStyle = sk ? sk.icon : "#90a4ae";
    ctx.beginPath();
    ctx.arc(layout.talentRect.x + 26, layout.talentRect.y + 40, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `15px ${FONT}`;
    ctx.fillText(`${t(`skill.${skills.talentId}.name`)}  ${t("skill.levelLabel", { level, max })}`, layout.talentRect.x + 46, layout.talentRect.y + 14);
    ctx.fillStyle = "#90a4ae";
    ctx.font = `12px ${FONT}`;
    chipLine(ctx, t(`skill.${skills.talentId}.levels.${level}`), layout.talentRect.x + 46, layout.talentRect.y + 36, layout.talentRect.w - 60);
  }

  ctx.fillStyle = "#b0bec5";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(t("skill.equippedTitle"), layout.slots[0].x, layout.talentRect.y + layout.talentRect.h + 12);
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
    if (Input.touchActive && skillId) {
      const btn = layout.slotButtons[i];
      ctx.fillStyle = "rgba(10,14,20,0.85)";
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
      ctx.strokeStyle = "#78909c";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
      ctx.fillStyle = "#cfd8dc";
      ctx.font = `bold 20px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("⋯", btn.x + btn.w / 2, btn.y + btn.h / 2 + 2);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }
  }

  ctx.fillStyle = "rgba(16,21,28,0.9)";
  ctx.fillRect(layout.activeRect.x, layout.activeRect.y, layout.activeRect.w, layout.activeRect.h);
  ctx.strokeStyle = "#37474f";
  ctx.strokeRect(layout.activeRect.x, layout.activeRect.y, layout.activeRect.w, layout.activeRect.h);
  ctx.fillStyle = "#b0bec5";
  ctx.font = `15px ${FONT}`;
  ctx.fillText(t("skill.activeTitle"), layout.activeRect.x + 10, layout.activeRect.y + 8);
  if (skills.activeId) {
    const cd = Math.max(0, skills.player.charSkillCd || 0);
    const total = (CHARACTER_SKILL_CONFIG[skills.activeId] || {}).cooldown || 1;
    ctx.fillStyle = "#ffffff";
    ctx.font = `15px ${FONT}`;
    ctx.fillText(t(`skill.${skills.activeId}.name`), layout.activeRect.x + 110, layout.activeRect.y + 8);
    const bw = layout.activeRect.w - 260;
    ctx.fillStyle = "#263238";
    ctx.fillRect(layout.activeRect.x + 300, layout.activeRect.y + 12, bw, 12);
    const k = cd > 0 ? 1 - cd / total : 1;
    ctx.fillStyle = cd > 0 ? "#ffb300" : "#66bb6a";
    ctx.fillRect(layout.activeRect.x + 300, layout.activeRect.y + 12, bw * Math.max(0, Math.min(1, k)), 12);
    ctx.fillStyle = cd > 0 ? "#ffb300" : "#90a4ae";
    ctx.font = `13px ${FONT}`;
    ctx.fillText(cd > 0 ? t("hud.activeCd", { s: cd.toFixed(1) }) : t("skill.activeReady"), layout.activeRect.x + 300 + bw + 12, layout.activeRect.y + 12);
  }

  ctx.textAlign = "left";
  ctx.fillStyle = "#b0bec5";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(t("skill.libraryCount", { n: skills.unlocked.length }), layout.libHeader.x, layout.libHeader.y);
  ctx.fillStyle = "rgba(16,21,28,0.55)";
  ctx.fillRect(layout.libViewport.x, layout.libViewport.y, layout.libViewport.w, layout.libViewport.h);
  ctx.strokeStyle = "#37474f";
  ctx.lineWidth = 1;
  ctx.strokeRect(layout.libViewport.x, layout.libViewport.y, layout.libViewport.w, layout.libViewport.h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(layout.libViewport.x, layout.libViewport.y, layout.libViewport.w, layout.libViewport.h);
  ctx.clip();
  if (layout.library.length === 0) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#78909c";
    ctx.font = `14px ${FONT}`;
    ctx.fillText(t("skill.libraryEmpty"), VIEW_W / 2, layout.libViewport.y + 40);
    ctx.textAlign = "left";
  } else {
    for (let ci = 0; ci < layout.library.length; ci++) {
      const chip = layout.library[ci];
      ctx.fillStyle = "rgba(16,21,28,0.9)";
      ctx.fillRect(chip.rect.x, chip.rect.y, chip.rect.w, chip.rect.h);
      ctx.strokeStyle = ui.selectedLib === ci ? "#ffd54f" : "#37474f";
      ctx.lineWidth = ui.selectedLib === ci ? 2 : 1;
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
  }
  ctx.restore();
  if (layout.scrollTrack && layout.scrollThumb) {
    ctx.fillStyle = "#263238";
    ctx.fillRect(layout.scrollTrack.x, layout.scrollTrack.y, layout.scrollTrack.w, layout.scrollTrack.h);
    ctx.fillStyle = "#546e7a";
    ctx.fillRect(layout.scrollThumb.x, layout.scrollThumb.y, layout.scrollThumb.w, layout.scrollThumb.h);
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
    if (!hoverSkill && skills.talentId && inRect(layout.talentRect, p)) hoverSkill = skills.talentId;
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

export function routeSkillPanelAction(input, skills, scroll = 0) {
  const layout = skillPanelLayout(skills, scroll);
  if (input.pointer.rightClicked) {
    for (let i = 0; i < layout.slots.length; i++) {
      if (skills.slots[i] && inRect(layout.slots[i], input.pointer)) {
        input.pointer.rightClicked = false;
        return { type: "unequip", slotIndex: i };
      }
    }
    if (skills.activeId && inRect(layout.activeRect, input.pointer)) {
      input.pointer.rightClicked = false;
      return { type: "active" };
    }
  }
  if (input.consumeCancel()) return { type: "close" };
  if (input.consumeClick()) {
    for (let i = 0; i < layout.slots.length; i++) {
      const btn = layout.slotButtons[i];
      if (btn && skills.slots[i] && inRect(btn, input.pointer)) return { type: "unequip", slotIndex: i };
    }
    for (let i = 0; i < layout.slots.length; i++) {
      if (inRect(layout.slots[i], input.pointer)) return { type: "slotClick", slotIndex: i };
    }
    for (let i = 0; i < layout.library.length; i++) {
      if (inRect(layout.library[i].rect, input.pointer)) return { type: "selectLib", slotIndex: i };
    }
  }
  return null;
}
