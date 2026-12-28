import { VIEW_W, VIEW_H, FONT, SERIES, SKILL_CONFIG, CHARACTER_SKILL_CONFIG } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";
import { describeEquipment } from "../dungeon/equipment-slots.js";
import { computeBondState } from "../dungeon/bonds.js";
import { formatEffectValue } from "../dungeon/equipment-effects.js";
import { formatTime } from "./hud.js";
import { wrapText } from "./cardSelect.js";

export const dungeonRects = {
  pauseResume: { x: VIEW_W / 2 - 210, y: 664, w: 190, h: 52 },
  pauseRestart: { x: VIEW_W / 2 + 20, y: 664, w: 190, h: 52 },
  pauseHome: { x: VIEW_W / 2 - 95, y: 596, w: 190, h: 52 },
  pauseSettings: { x: VIEW_W / 2 - 95, y: 528, w: 190, h: 52 },
  settlementRestart: { x: VIEW_W / 2 - 100, y: 600, w: 200, h: 52 },
};

function inRect(r, p) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function drawButton(ctx, r, label) {
  const hovered = inRect(r, Input.pointer);
  ctx.fillStyle = hovered ? "#37474f" : "#263238";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = "#546e7a";
  ctx.lineWidth = 2;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `18px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2);
}

function deckText(run) {
  if (run.deck.length === 0) return "";
  const counts = new Map();
  for (const id of run.deck) counts.set(id, (counts.get(id) || 0) + 1);
  return [...counts].map(([id, n]) => `${t(`skill.${id}.name`)}×${n}`).join(" · ");
}

function equipmentText(run) {
  if (run.equipment.items.length === 0) return "";
  return run.equipment.items.map((id) => describeEquipment(id)).join(" · ");
}

function floorText(run) {
  const floorPart = run.floorRun ? run.floorRun.floorLabel() : t("campaign.bossFloor");
  return `${run.roundLabel()} · ${floorPart}`;
}

function bondText(run) {
  const state = computeBondState(run.equipment.items);
  const parts = [];
  for (const [id, st] of Object.entries(state)) {
    if (st.count === 0) continue;
    const def = SERIES[id];
    const effects = [];
    for (const th of st.activeThresholds) {
      for (const eff of th.effects) {
        effects.push(t(`equipment.effect.${eff.type}`, { v: formatEffectValue(eff.type, eff.value) }));
      }
    }
    const effText = effects.length ? effects.join("，") : t("bond.inactive");
    let line = t("equipment.setLine", { set: t(def.nameKey), n: st.count, effects: effText });
    if (st.nextThreshold) line += t("bond.nextSep", { n: st.nextNeed });
    parts.push(line);
  }
  return parts.join(" · ");
}

function libraryText(skills) {
  if (!skills || skills.unlocked.length === 0) return "";
  const max = SKILL_CONFIG.maxLevel;
  return skills.unlocked
    .map((id) => {
      const level = skills.levelOf(id);
      const name = t(`skill.${id}.name`);
      return level > 0 ? `${name} ${t("skill.levelLabel", { level, max })}` : name;
    })
    .join(" · ");
}

function equippedText(skills) {
  if (!skills) return "";
  const parts = [];
  const max = SKILL_CONFIG.maxLevel;
  for (const id of skills.slots) {
    if (id) parts.push(`${t(`skill.${id}.name`)} ${t("skill.levelLabel", { level: skills.levelOf(id), max })}`);
  }
  return parts.join(" · ");
}

function slotStatusText(skills) {
  const parts = [];
  for (let i = 0; i < skills.slots.length; i++) {
    const id = skills.slots[i];
    parts.push(id ? `${i + 1}:${t(`skill.${id}.name`)} ${skills.levelOf(id)}` : `${i + 1}:—`);
  }
  return parts.join(" · ");
}

function drawListSection(ctx, label, text, y, emptyText) {
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#90a4ae";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(label, VIEW_W / 2, y);
  y += 26;
  ctx.font = `14px ${FONT}`;
  if (!text) {
    ctx.fillStyle = "#78909c";
    ctx.fillText(emptyText, VIEW_W / 2, y);
    return y + 24;
  }
  const lines = wrapText(ctx, text, 760);
  ctx.fillStyle = "#ffffff";
  for (const ln of lines) {
    ctx.fillText(ln, VIEW_W / 2, y);
    y += 22;
  }
  return y + 8;
}

export function drawPausePanel(ctx, run, skills) {
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 36px ${FONT}`;
  ctx.fillText(t("pause.title"), VIEW_W / 2, 50);
  ctx.fillStyle = "#ffd54f";
  ctx.font = `20px ${FONT}`;
  ctx.fillText(floorText(run), VIEW_W / 2, 108);
  let y = drawListSection(ctx, t("campaign.buildLabel"), deckText(run), 158, t("campaign.noCards"));
  y = drawListSection(
    ctx,
    t("campaign.equipmentOwned"),
    equipmentText(run),
    y + 8,
    t("campaign.noEquipment")
  );
  y = drawListSection(ctx, t("bond.title"), bondText(run), y + 8, t("bond.none"));
  if (skills && skills.charId) {
    const ex = skills.exclusiveId();
    y = drawListSection(
      ctx,
      t("pause.charLabel"),
      t("pause.char", {
        name: t(`char.${skills.charId}.name`),
        skill: t(`skill.${ex}.name`),
        level: skills.exclusiveLevel(),
        max: SKILL_CONFIG.maxLevel,
      }),
      y + 8,
      ""
    );
  }
  if (skills && skills.activeId) {
    const cd = Math.max(0, skills.player.charSkillCd || 0);
    y = drawListSection(
      ctx,
      t("skill.activeTitle"),
      cd > 0 ? t("hud.activeCd", { s: cd.toFixed(1) }) : t("skill.activeReady"),
      y + 8,
      ""
    );
  }
  if (skills) {
    y = drawListSection(ctx, t("skill.libraryTitle"), libraryText(skills), y + 8, t("skill.libraryEmpty"));
    y = drawListSection(ctx, t("skill.equippedTitle"), equippedText(skills), y + 8, t("skill.equippedEmpty"));
    y = drawListSection(ctx, t("pause.slotTitle"), slotStatusText(skills), y + 8, "");
  }
  drawListSection(ctx, t("campaign.controlsLabel"), t("campaign.controls"), y + 8, "");
  drawButton(ctx, dungeonRects.pauseSettings, t("menu.settings"));
  drawButton(ctx, dungeonRects.pauseHome, t("pause.home"));
  drawButton(ctx, dungeonRects.pauseResume, t("pause.resume"));
  drawButton(ctx, dungeonRects.pauseRestart, t("campaign.restart"));
}

function drawSettlement(ctx, run, success) {
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = success ? "#ffd54f" : "#ff8a65";
  ctx.font = `bold 42px ${FONT}`;
  ctx.fillText(t(success ? "campaign.victoryText" : "campaign.failedText"), VIEW_W / 2, 56);
  let y = 130;
  ctx.fillStyle = "#ffffff";
  ctx.font = `18px ${FONT}`;
  const stats = [
    t("campaign.elapsed", { v: formatTime(run.elapsed) }),
    t("campaign.kills", { v: run.kills }),
    t("campaign.bossKills", { v: run.bossKills }),
    t("campaign.roundLabel", { n: run.round }),
  ];
  for (const s of stats) {
    ctx.fillText(s, VIEW_W / 2, y);
    y += 30;
  }
  y = drawListSection(
    ctx,
    t("campaign.equipment"),
    equipmentText(run),
    y + 6,
    t("campaign.noEquipment")
  );
  y = drawListSection(ctx, t("campaign.deck"), deckText(run), y + 6, t("campaign.noCards"));
  drawButton(ctx, dungeonRects.settlementRestart, t("campaign.restart"));
}

export function drawVictoryScreen(ctx, run) {
  drawSettlement(ctx, run, true);
}

export function drawFailureScreen(ctx, run) {
  drawSettlement(ctx, run, false);
}

export function hitPause(pointer) {
  if (inRect(dungeonRects.pauseResume, pointer)) return "resume";
  if (inRect(dungeonRects.pauseRestart, pointer)) return "restart";
  if (inRect(dungeonRects.pauseHome, pointer)) return "home";
  if (inRect(dungeonRects.pauseSettings, pointer)) return "settings";
  return null;
}

export function hitSettlement(pointer) {
  if (inRect(dungeonRects.settlementRestart, pointer)) return "restart";
  return null;
}

export function routePauseAction(input) {
  if (input.consumeCancel()) return "resume";
  if (input.consumeClick()) return hitPause(input.pointer);
  return null;
}

export function routeSettlementAction(input) {
  if (input.consumeConfirm()) return "restart";
  if (input.consumeClick()) return hitSettlement(input.pointer);
  return null;
}