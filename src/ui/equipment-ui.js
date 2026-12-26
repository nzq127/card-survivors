import { VIEW_W, VIEW_H, FONT, DROP_CONFIG, EQUIP_QUALITY, SERIES, BOND_FX, CHEST_CONFIG, CHARACTERS } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";
import { equipmentById, equipmentAllowedFor } from "../data/equipment.js";
import { roleOnlyText } from "../dungeon/equipment-slots.js";
import { formatEffectValue } from "../dungeon/equipment-effects.js";
import { bondSeriesFor, computeBondState } from "../dungeon/bonds.js";
import { fxEnabled } from "../systems/fx.js";
import { inRect } from "./overlays.js";
import { wrapText } from "./cardSelect.js";

export const EQUIP_SLOT = { size: 52, gap: 6, x0: 16, y0: 140 };

export function equipBarRects(bonus = 0) {
  const rects = [];
  const count = DROP_CONFIG.equipmentSlotCap + Math.max(0, Math.floor(bonus || 0));
  for (let i = 0; i < count; i++) {
    rects.push({
      x: EQUIP_SLOT.x0 + i * (EQUIP_SLOT.size + EQUIP_SLOT.gap),
      y: EQUIP_SLOT.y0,
      w: EQUIP_SLOT.size,
      h: EQUIP_SLOT.size,
    });
  }
  return rects;
}

export function hitEquipSlot(rects, p) {
  for (let i = 0; i < rects.length; i++) {
    if (inRect(rects[i], p)) return i;
  }
  return -1;
}

export function drawEquipIcon(ctx, equipmentId, cx, cy) {
  const eq = equipmentById(equipmentId);
  const color = eq ? EQUIP_QUALITY[eq.quality].color : "#bdbdbd";
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fill();
  const roleColor = eq && eq.roleOnly && CHARACTERS[eq.roleOnly] ? CHARACTERS[eq.roleOnly].color : null;
  ctx.strokeStyle = roleColor || "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 19, 0, Math.PI * 2);
  ctx.stroke();
  if (roleColor) {
    ctx.fillStyle = roleColor;
    ctx.beginPath();
    ctx.arc(cx + 13, cy - 13, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0c1016";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx + 13, cy - 13, 7, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function bondHighlightColors(manager) {
  const map = {};
  if (!fxEnabled()) return map;
  const st = manager.bondState();
  for (const [id, s] of Object.entries(st)) {
    if (s.activeThresholds.length && BOND_FX.tiers[s.tier]) map[id] = BOND_FX.tiers[s.tier].color;
  }
  return map;
}

export function drawEquipmentBar(ctx, manager, ui) {
  const rects = equipBarRects(manager.capBonus());
  const items = manager.slots.items;
  const bondColors = bondHighlightColors(manager);
  const charId = manager.player.characterId;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = "#90a4ae";
  ctx.fillText(t("hud.equipment"), rects[0].x, rects[0].y - 20);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    ctx.fillStyle = "rgba(10,14,20,0.6)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const id = items[i];
    if (id) {
      const eq = equipmentById(id);
      const mismatch = eq && !equipmentAllowedFor(eq, charId);
      if (mismatch) {
        ctx.globalAlpha = 0.35;
        drawEquipIcon(ctx, id, r.x + r.w / 2, r.y + r.h / 2);
        ctx.globalAlpha = 1;
        ctx.fillStyle = "rgba(120,130,140,0.4)";
        ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      } else {
        drawEquipIcon(ctx, id, r.x + r.w / 2, r.y + r.h / 2);
        for (const sid of bondSeriesFor(id)) {
          if (bondColors[sid]) {
            ctx.globalAlpha = 0.9;
            ctx.strokeStyle = bondColors[sid];
            ctx.lineWidth = 3;
            ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
            ctx.globalAlpha = 1;
            break;
          }
        }
      }
    }
    const active = i === ui.hoverIndex || i === ui.selectedIndex;
    ctx.strokeStyle = active ? "#ffd54f" : "#37474f";
    ctx.lineWidth = active ? 2 : 1;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  }
  ctx.font = `13px ${FONT}`;
  let bx = rects[0].x;
  const by = rects[0].y + rects[0].h + 6;
  for (const [sid, s] of Object.entries(manager.bondState())) {
    if (!s.activeThresholds.length) continue;
    const label = t("equipment.seriesLine", { set: t(SERIES[sid].nameKey), n: s.count });
    const tierFx = BOND_FX.tiers[s.tier];
    ctx.fillStyle = tierFx ? tierFx.color : "#ffd54f";
    ctx.fillText(label, bx, by);
    bx += ctx.measureText(label).width + 16;
  }
}

export function tooltipSize(data = null) {
  const w = 360;
  if (!data) return { w, h: 300 };
  let h = 12 + 26 + 22;
  if (data.roleNote) h += 20;
  h += data.effectLines.length * 20;
  for (const block of data.bondBlocks) {
    h += 20;
    if (block.held) h += 18;
    if (block.missing) h += 18;
    if (block.sameNameNote) h += 18;
    h += block.activeLines.length * 18;
    if (block.nextText) h += 18;
  }
  h += 4 + 18 * 3;
  return { w, h };
}

export function clampTooltipPos(x, y, w, h) {
  return {
    x: Math.min(Math.max(x, 8), VIEW_W - w - 8),
    y: Math.min(Math.max(y, 8), VIEW_H - h - 8),
  };
}

export function buildTooltipData(manager, equipmentId) {
  const def = equipmentById(equipmentId);
  if (!def) return null;
  const effectLines = def.effects.map((eff) =>
    t(`equipment.effect.${eff.type}`, { v: formatEffectValue(eff.type, eff.value) })
  );
  const equippedIds = manager.allowedSlotIds();
  const bondBlocks = [];
  for (const seriesId of bondSeriesFor(equipmentId)) {
    const st = computeBondState(equippedIds)[seriesId];
    const sDef = SERIES[seriesId];
    bondBlocks.push({
      header: t("equipment.seriesLine", { set: t(sDef.nameKey), n: st.count }),
      held: t("bond.held", {
        list: st.held.map((id) => t(`equipment.${id}.name`)).join(" · "),
      }),
      missing: st.missing.length
        ? t("bond.missing", { list: st.missing.map((id) => t(`equipment.${id}.name`)).join(" · ") })
        : "",
      sameNameNote: t("equipment.sameNameNote"),
      activeLines: manager.activeBondLines(seriesId),
      nextText: st.nextThreshold ? t("bond.nextNeed", { n: st.nextNeed }) : "",
    });
  }
  return {
    name: t(`equipment.${def.id}.name`),
    quality: t(`equipment.quality.${def.quality}`),
    color: EQUIP_QUALITY[def.quality].color,
    effectLines,
    bondBlocks,
    desc: t(`equipment.${def.id}.desc`),
    roleNote: def.roleOnly ? roleOnlyText(def) : "",
  };
}

export function drawTooltip(ctx, data, x, y) {
  const size = tooltipSize(data);
  ctx.fillStyle = "rgba(12,16,22,0.94)";
  ctx.fillRect(x, y, size.w, size.h);
  ctx.strokeStyle = data.color;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, size.w, size.h);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  let ty = y + 12;
  ctx.fillStyle = data.color;
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText(data.name, x + 14, ty);
  ty += 26;
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = "#b0bec5";
  ctx.fillText(`${t("equipment.tooltip.rarity")}${data.quality}`, x + 14, ty);
  ty += 22;
  if (data.roleNote) {
    ctx.fillStyle = "#ffcc80";
    ctx.fillText(data.roleNote, x + 14, ty);
    ty += 20;
  }
  ctx.fillStyle = "#ffffff";
  for (const line of data.effectLines) {
    ctx.fillText(line, x + 14, ty);
    ty += 20;
  }
  for (const block of data.bondBlocks) {
    ctx.fillStyle = "#90caf9";
    ctx.fillText(block.header, x + 14, ty);
    ty += 20;
    ctx.fillStyle = "#78909c";
    ctx.fillText(block.held, x + 14, ty);
    ty += 18;
    if (block.missing) {
      ctx.fillText(block.missing, x + 14, ty);
      ty += 18;
    }
    ctx.fillStyle = "#8d6e63";
    ctx.fillText(block.sameNameNote, x + 14, ty);
    ty += 18;
    ctx.fillStyle = "#ce93d8";
    for (const line of block.activeLines) {
      ctx.fillText(line, x + 14, ty);
      ty += 18;
    }
    if (block.nextText) {
      ctx.fillStyle = "#ffd54f";
      ctx.fillText(block.nextText, x + 14, ty);
      ty += 18;
    }
  }
  ty += 4;
  ctx.fillStyle = "#78909c";
  const lines = wrapText(ctx, data.desc, size.w - 28);
  for (const ln of lines) {
    ctx.fillText(ln, x + 14, ty);
    ty += 18;
  }
}

export const confirmDialogRect = { x: VIEW_W / 2 - 240, y: VIEW_H / 2 - 150, w: 480, h: 200 };

export const confirmRects = {
  yes: { x: confirmDialogRect.x + 80, y: confirmDialogRect.y + 130, w: 140, h: 50 },
  no: { x: confirmDialogRect.x + 260, y: confirmDialogRect.y + 130, w: 140, h: 50 },
};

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

export function drawDropConfirm(ctx, equipmentId) {
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const def = equipmentById(equipmentId);
  const { x, y, w, h } = confirmDialogRect;
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = def ? EQUIP_QUALITY[def.quality].color : "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(t("equipment.confirmDrop"), VIEW_W / 2, y + 24);
  if (def) {
    ctx.fillStyle = EQUIP_QUALITY[def.quality].color;
    ctx.font = `16px ${FONT}`;
    ctx.fillText(
      `${t(`equipment.${def.id}.name`)} · ${t(`equipment.quality.${def.quality}`)}`,
      VIEW_W / 2,
      y + 62
    );
  }
  drawConfirmButton(ctx, confirmRects.yes, t("ui.yes"), "#66bb6a");
  drawConfirmButton(ctx, confirmRects.no, t("ui.no"), "#ef5350");
}

export function routeDropConfirm(input) {
  if (input.consumeCancel()) return "cancel";
  if (input.consumeConfirm && input.consumeConfirm()) return "confirm";
  if (input.consumeClick()) {
    if (inRect(confirmRects.yes, input.pointer)) return "confirm";
    if (inRect(confirmRects.no, input.pointer)) return "cancel";
    if (!inRect(confirmDialogRect, input.pointer)) return "cancel";
  }
  return null;
}

export function drawPickupConfirm(ctx, equipmentId) {
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const def = equipmentById(equipmentId);
  const { x, y, w, h } = confirmDialogRect;
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = def ? EQUIP_QUALITY[def.quality].color : "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(t("equipment.pickupTitle"), VIEW_W / 2, y + 22);
  if (def) {
    ctx.fillStyle = EQUIP_QUALITY[def.quality].color;
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillText(t(`equipment.${def.id}.name`), VIEW_W / 2, y + 56);
    ctx.fillStyle = "#b0bec5";
    ctx.font = `13px ${FONT}`;
    ctx.fillText(t(`equipment.quality.${def.quality}`), VIEW_W / 2, y + 82);
  }
  drawConfirmButton(ctx, confirmRects.yes, t("equipment.pickupYes"), "#66bb6a");
  drawConfirmButton(ctx, confirmRects.no, t("equipment.pickupNo"), "#ef5350");
  ctx.textAlign = "left";
}

export function routePickupConfirm(input) {
  if (input.consumeCancel()) return "cancel";
  if (input.consumeConfirm && input.consumeConfirm()) return "pickup";
  if (input.consumeClick()) {
    if (inRect(confirmRects.yes, input.pointer)) return "pickup";
    if (inRect(confirmRects.no, input.pointer)) return "abandon";
    if (!inRect(confirmDialogRect, input.pointer)) return "cancel";
  }
  return null;
}

export function chestOptionLayout(center, optionCount) {
  const w = CHEST_CONFIG.optionW;
  const h = CHEST_CONFIG.optionH;
  const rects = [];
  for (let i = 0; i < optionCount; i++) {
    const dx = (i - (optionCount - 1) / 2) * (w + CHEST_CONFIG.optionGap);
    rects.push({ x: center.x + dx - w / 2, y: center.y + CHEST_CONFIG.optionY - h / 2, w, h });
  }
  return rects;
}

export function replacePanelLayout(bonus = 0) {
  const box = { x: 140, y: 90, w: 1000, h: 540 };
  const pending = { x: box.x + 30, y: box.y + 66, w: 360, h: 430 };
  const items = [];
  const itemW = 250;
  const itemH = 64;
  const gapX = 20;
  const gapY = 12;
  const colX0 = box.x + 440;
  const rowY0 = box.y + 92;
  const count = DROP_CONFIG.equipmentSlotCap + Math.max(0, Math.floor(bonus || 0));
  for (let i = 0; i < count; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    items.push({ x: colX0 + col * (itemW + gapX), y: rowY0 + row * (itemH + gapY), w: itemW, h: itemH });
  }
  const abandon = { x: box.x + box.w / 2 - 80, y: box.y + box.h - 66, w: 160, h: 48 };
  return { box, pending, items, abandon };
}

function drawEquipmentDetails(ctx, data, x, y, maxW) {
  let ty = y;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = data.color;
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText(data.name, x, ty);
  ty += 26;
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = "#b0bec5";
  ctx.fillText(`${t("equipment.tooltip.rarity")}${data.quality}`, x, ty);
  ty += 22;
  if (data.roleNote) {
    ctx.fillStyle = "#ffcc80";
    ctx.fillText(data.roleNote, x, ty);
    ty += 20;
  }
  ctx.fillStyle = "#ffffff";
  for (const line of data.effectLines) {
    ctx.fillText(line, x, ty);
    ty += 20;
  }
  for (const block of data.bondBlocks) {
    ctx.fillStyle = "#90caf9";
    ctx.fillText(block.header, x, ty);
    ty += 20;
    ctx.fillStyle = "#78909c";
    for (const ln of wrapText(ctx, block.held, maxW)) {
      ctx.fillText(ln, x, ty);
      ty += 18;
    }
    if (block.missing) {
      for (const ln of wrapText(ctx, block.missing, maxW)) {
        ctx.fillText(ln, x, ty);
        ty += 18;
      }
    }
    ctx.fillStyle = "#8d6e63";
    ctx.fillText(block.sameNameNote, x, ty);
    ty += 18;
    ctx.fillStyle = "#ce93d8";
    for (const line of block.activeLines) {
      ctx.fillText(line, x, ty);
      ty += 18;
    }
    if (block.nextText) {
      ctx.fillStyle = "#ffd54f";
      ctx.fillText(block.nextText, x, ty);
      ty += 18;
    }
  }
  ty += 4;
  ctx.fillStyle = "#78909c";
  for (const ln of wrapText(ctx, data.desc, maxW)) {
    ctx.fillText(ln, x, ty);
    ty += 18;
  }
}

export function drawReplaceConfirm(ctx, confirm) {
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 540;
  const h = 170;
  const x = (VIEW_W - w) / 2;
  const y = (VIEW_H - h) / 2 - 60;
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#ffd54f";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText(
    t("equipment.replaceConfirm", {
      new: t(`equipment.${confirm.newId}.name`),
      old: t(`equipment.${confirm.oldId}.name`),
    }),
    VIEW_W / 2,
    y + 26
  );
  drawConfirmButton(ctx, confirmRects.yes, t("ui.yes"), "#66bb6a");
  drawConfirmButton(ctx, confirmRects.no, t("ui.no"), "#ef5350");
}

export function drawReplacePanel(ctx, manager, panel, ui) {
  const layout = replacePanelLayout(manager.capBonus());
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(layout.box.x, layout.box.y, layout.box.w, layout.box.h);
  ctx.strokeStyle = "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(layout.box.x, layout.box.y, layout.box.w, layout.box.h);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd54f";
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillText(t("equipment.panelTitle"), VIEW_W / 2, layout.box.y + 16);
  ctx.fillStyle = "#ffb300";
  ctx.font = `14px ${FONT}`;
  ctx.fillText(t("equipment.fullReplaceHint"), VIEW_W / 2, layout.box.y + 46);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#90a4ae";
  ctx.font = `15px ${FONT}`;
  ctx.fillText(t("equipment.pendingTitle"), layout.pending.x, layout.pending.y);
  const pendingData = buildTooltipData(manager, panel.equipmentId);
  if (pendingData) {
    drawEquipmentDetails(ctx, pendingData, layout.pending.x, layout.pending.y + 26, layout.pending.w);
  }

  const items = manager.slots.items;
  if (items.length > 0) {
    ctx.fillStyle = "#90a4ae";
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(t("equipment.currentTitle"), layout.items[0].x, layout.box.y + 70);
    let hoverItem = null;
    for (let i = 0; i < layout.items.length; i++) {
      const r = layout.items[i];
      const id = items[i];
      ctx.fillStyle = "rgba(16,21,28,0.9)";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      if (id) {
        const hovered = inRect(r, Input.pointer);
        ctx.strokeStyle = hovered ? "#ffd54f" : "#37474f";
        ctx.lineWidth = hovered ? 2 : 1;
        ctx.strokeRect(r.x, r.y, r.w, r.h);
        const eq = equipmentById(id);
        const mismatch = eq && !equipmentAllowedFor(eq, manager.player.characterId);
        if (mismatch) {
          ctx.globalAlpha = 0.35;
          drawEquipIcon(ctx, id, r.x + 28, r.y + r.h / 2);
          ctx.globalAlpha = 1;
        } else {
          drawEquipIcon(ctx, id, r.x + 28, r.y + r.h / 2);
        }
        ctx.fillStyle = "#ffffff";
        ctx.font = `14px ${FONT}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(t(`equipment.${id}.name`), r.x + 52, r.y + 12);
        ctx.font = `12px ${FONT}`;
        if (mismatch) {
          ctx.fillStyle = "#ef9a9a";
          ctx.fillText(roleOnlyText(eq), r.x + 52, r.y + 34);
        } else {
          ctx.fillStyle = eq ? EQUIP_QUALITY[eq.quality].color : "#bdbdbd";
          ctx.fillText(t(`equipment.quality.${eq ? eq.quality : "common"}`), r.x + 52, r.y + 34);
        }
        if (hovered) hoverItem = id;
      } else {
        ctx.strokeStyle = "#2c3a47";
        ctx.lineWidth = 1;
        ctx.strokeRect(r.x, r.y, r.w, r.h);
        ctx.fillStyle = "#546e7a";
        ctx.font = `13px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(t("equipment.emptySlot"), r.x + r.w / 2, r.y + r.h / 2);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
      }
    }
    if (hoverItem && !ui.confirm) {
      const data = buildTooltipData(manager, hoverItem);
      if (data) {
        const size = tooltipSize(data);
        const pos = clampTooltipPos(Input.pointer.x + 18, Input.pointer.y + 18, size.w, size.h);
        drawTooltip(ctx, data, pos.x, pos.y);
      }
    }
  }

  drawConfirmButton(ctx, layout.abandon, t("equipment.abandonButton"), "#ef5350");
  if (ui.confirm) drawReplaceConfirm(ctx, ui.confirm);
}

export function routeReplacePanel(input, manager) {
  if (input.consumeCancel()) return { type: "cancel" };
  if (input.consumeClick()) {
    const layout = replacePanelLayout(manager.capBonus());
    if (inRect(layout.abandon, input.pointer)) return { type: "abandon" };
    const items = manager.slots.items;
    for (let i = 0; i < layout.items.length; i++) {
      if (items[i] && inRect(layout.items[i], input.pointer)) {
        return { type: "replace", slotIndex: i };
      }
    }
  }
  return null;
}

export function routeReplaceConfirm(input) {
  if (input.consumeCancel()) return "cancel";
  if (input.consumeClick()) {
    if (inRect(confirmRects.yes, input.pointer)) return "confirm";
    if (inRect(confirmRects.no, input.pointer)) return "cancel";
  }
  return null;
}