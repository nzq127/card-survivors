import { VIEW_W, VIEW_H, FONT, SKILL_CONFIG, CHARACTERS } from "../config.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";
import { skillById } from "../data/skills.js";
import { drawCharSwitchConfirm } from "./charSelect.js";
import { formatTime } from "./hud.js";
import { wrapText } from "./cardSelect.js";

export const uiRects = {
  start: { x: VIEW_W / 2 - 100, y: 400, w: 200, h: 52 },
  dungeon: { x: VIEW_W / 2 - 100, y: 468, w: 200, h: 52 },
  resume: { x: VIEW_W / 2 - 100, y: 320, w: 200, h: 52 },
  pauseMenu: { x: VIEW_W / 2 - 100, y: 392, w: 200, h: 52 },
  retry: { x: VIEW_W / 2 - 180, y: 560, w: 160, h: 52 },
  overMenu: { x: VIEW_W / 2 + 20, y: 560, w: 160, h: 52 },
  switchChar: { x: VIEW_W / 2 - 90, y: 532, w: 180, h: 44 },
  settings: { x: VIEW_W / 2 - 232, y: 400, w: 120, h: 52 },
  settingsPause: { x: VIEW_W / 2 + 112, y: 392, w: 120, h: 52 },
};

export function inRect(r, p) {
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

export function pauseHomeConfirmRects() {
  const w = 520;
  const h = 200;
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

export function drawPauseHomeConfirm(ctx) {
  const rects = pauseHomeConfirmRects();
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "#1c2330";
  ctx.fillRect(rects.dialog.x, rects.dialog.y, rects.dialog.w, rects.dialog.h);
  ctx.strokeStyle = "#ffd54f";
  ctx.lineWidth = 2;
  ctx.strokeRect(rects.dialog.x, rects.dialog.y, rects.dialog.w, rects.dialog.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 20px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t("pause.homeConfirm"), VIEW_W / 2, rects.dialog.y + 70);
  const hoveredYes = inRect(rects.yes, Input.pointer);
  const hoveredNo = inRect(rects.no, Input.pointer);
  ctx.fillStyle = hoveredYes ? "#37474f" : "#263238";
  ctx.fillRect(rects.yes.x, rects.yes.y, rects.yes.w, rects.yes.h);
  ctx.strokeStyle = "#66bb6a";
  ctx.lineWidth = 2;
  ctx.strokeRect(rects.yes.x, rects.yes.y, rects.yes.w, rects.yes.h);
  ctx.fillStyle = "#ffffff";
  ctx.font = `18px ${FONT}`;
  ctx.fillText(t("skill.removeYes"), rects.yes.x + rects.yes.w / 2, rects.yes.y + rects.yes.h / 2);
  ctx.fillStyle = hoveredNo ? "#37474f" : "#263238";
  ctx.fillRect(rects.no.x, rects.no.y, rects.no.w, rects.no.h);
  ctx.strokeStyle = "#ef5350";
  ctx.strokeRect(rects.no.x, rects.no.y, rects.no.w, rects.no.h);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(t("skill.removeNo"), rects.no.x + rects.no.w / 2, rects.no.y + rects.no.h / 2);
}

export function drawMenu(ctx, game) {
  ctx.fillStyle = "#0d1117";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd54f";
  ctx.font = `bold 56px ${FONT}`;
  ctx.fillText(t("menu.title"), VIEW_W / 2, 170);
  ctx.fillStyle = "#90a4ae";
  ctx.font = `20px ${FONT}`;
  ctx.fillText(t("menu.subtitle"), VIEW_W / 2, 250);
  ctx.fillStyle = "#cfd8dc";
  ctx.font = `18px ${FONT}`;
  ctx.fillText(game.bestTime > 0 ? t("menu.best", { v: formatTime(game.bestTime) }) : t("menu.noBest"), VIEW_W / 2, 320);
  drawButton(ctx, uiRects.start, t("menu.start"));
  drawButton(ctx, uiRects.dungeon, t("menu.dungeon"));
  drawButton(ctx, uiRects.settings, t("menu.settings"));
  if (game.characterId && CHARACTERS[game.characterId]) {
    ctx.fillStyle = CHARACTERS[game.characterId].color;
    ctx.font = `16px ${FONT}`;
    ctx.fillText(t("char.current", { name: t(`char.${game.characterId}.name`) }), VIEW_W / 2, 498);
    drawButton(ctx, uiRects.switchChar, t("char.switch"));
    if (game.charSwitchConfirm) drawCharSwitchConfirm(ctx);
  }
  ctx.fillStyle = "#78909c";
  ctx.font = `15px ${FONT}`;
  ctx.fillText(t("menu.hint"), VIEW_W / 2, 600);
  if (game.legacySummonCleaned) {
    ctx.fillStyle = "#ffb300";
    ctx.font = `14px ${FONT}`;
    ctx.fillText(t("summon.legacyCleaned"), VIEW_W / 2, 630);
  }
  if (game.skillMigrationNotice) {
    ctx.fillStyle = "#ffb300";
    ctx.font = `14px ${FONT}`;
    ctx.fillText(t("skill.mergedNotice"), VIEW_W / 2, 652);
  }
}

export function drawPause(ctx, skills) {
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 40px ${FONT}`;
  ctx.fillText(t("pause.title"), VIEW_W / 2, 120);
  if (skills && skills.charId) {
    const ex = skills.exclusiveId();
    ctx.fillStyle = CHARACTERS[skills.charId].color;
    ctx.font = `16px ${FONT}`;
    ctx.fillText(
      t("pause.char", {
        name: t(`char.${skills.charId}.name`),
        skill: t(`skill.${ex}.name`),
        level: skills.exclusiveLevel(),
        max: SKILL_CONFIG.maxLevel,
      }),
      VIEW_W / 2,
      152
    );
  }
  if (skills && skills.activeId) {
    const cd = Math.max(0, skills.player.charSkillCd || 0);
    ctx.fillStyle = cd > 0 ? "#ffb300" : "#90a4ae";
    ctx.font = `15px ${FONT}`;
    ctx.fillText(cd > 0 ? t("hud.activeCd", { s: cd.toFixed(1) }) : t("skill.activeReady"), VIEW_W / 2, 176);
  }
  if (skills) {
    const max = SKILL_CONFIG.maxLevel;
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = "#90a4ae";
    ctx.fillText(t("skill.libraryTitle"), VIEW_W / 2, 200);
    ctx.fillStyle = "#ffffff";
    const lib = skills.unlocked
      .map((id) => {
        const level = skills.levelOf(id);
        const name = t(`skill.${id}.name`);
        return level > 0 ? `${name} ${t("skill.levelLabel", { level, max })}` : name;
      })
      .join(" · ");
    const libLines = wrapText(ctx, lib || t("skill.libraryEmpty"), 900);
    let y = 224;
    for (const ln of libLines) {
      ctx.fillText(ln, VIEW_W / 2, y);
      y += 20;
    }
    ctx.fillStyle = "#90a4ae";
    ctx.fillText(t("skill.equippedTitle"), VIEW_W / 2, y + 8);
    ctx.fillStyle = "#ffffff";
    const eqParts = [];
    for (const id of skills.slots) {
      if (id) eqParts.push(`${t(`skill.${id}.name`)} ${t("skill.levelLabel", { level: skills.levelOf(id), max })}`);
    }
    const eqLines = wrapText(ctx, eqParts.join(" · ") || t("skill.equippedEmpty"), 900);
    y += 32;
    for (const ln of eqLines) {
      ctx.fillText(ln, VIEW_W / 2, y);
      y += 20;
    }
    ctx.fillStyle = "#90a4ae";
    ctx.fillText(t("pause.slotTitle"), VIEW_W / 2, y + 8);
    const slotParts = [];
    for (let i = 0; i < skills.slots.length; i++) {
      const id = skills.slots[i];
      slotParts.push(id ? `${i + 1}:${t(`skill.${id}.name`)} ${skills.levelOf(id)}` : `${i + 1}:—`);
    }
    const slotLines = wrapText(ctx, slotParts.join(" · "), 900);
    y += 32;
    for (const ln of slotLines) {
      ctx.fillText(ln, VIEW_W / 2, y);
      y += 20;
    }
  }
  drawButton(ctx, uiRects.resume, t("pause.resume"));
  drawButton(ctx, uiRects.pauseMenu, t("pause.home"));
  drawButton(ctx, uiRects.settingsPause, t("menu.settings"));
  ctx.fillStyle = "#78909c";
  ctx.font = `15px ${FONT}`;
  ctx.fillText(t("pause.hint"), VIEW_W / 2, 470);
}

function typeColor(type) {
  if (type === "weapon") return "#ffd166";
  if (type === "passive") return "#4f8ef7";
  return "#b45cf0";
}

export function drawResult(ctx, game) {
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ff8a65";
  ctx.font = `bold 42px ${FONT}`;
  ctx.fillText(t("result.title"), VIEW_W / 2, 70);
  if (game.newRecord) {
    ctx.fillStyle = "#ffd54f";
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(t("result.newRecord"), VIEW_W / 2, 130);
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = `20px ${FONT}`;
  ctx.fillText(t("result.time", { v: formatTime(game.elapsed) }), VIEW_W / 2, 170);
  ctx.fillText(t("result.kills", { v: game.kills }), VIEW_W / 2, 202);
  ctx.fillText(t("result.level", { v: game.player.level }), VIEW_W / 2, 234);

  ctx.fillStyle = "#90a4ae";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(t("result.skills"), VIEW_W / 2, 276);
  ctx.font = `15px ${FONT}`;
  const max = SKILL_CONFIG.maxLevel;
  let i = 0;
  for (const id of game.skills.slots) {
    if (!id) continue;
    const sk = skillById(id);
    if (!sk) continue;
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = VIEW_W / 2 + (col === 0 ? -230 : 30);
    const y = 306 + row * 26;
    ctx.textAlign = "left";
    ctx.fillStyle = typeColor(sk.type);
    ctx.fillText(`${t(`skill.${id}.name`)} ${t("skill.levelLabel", { level: game.skills.levelOf(id), max })}`, x, y);
    i++;
  }
  ctx.textAlign = "center";
  drawButton(ctx, uiRects.retry, t("result.retry"));
  drawButton(ctx, uiRects.overMenu, t("result.menu"));
}