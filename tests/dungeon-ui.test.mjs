import test from "node:test";
import assert from "node:assert/strict";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { Input } from "../src/core/input.js";
import {
  drawPausePanel,
  drawVictoryScreen,
  drawFailureScreen,
  dungeonRects,
  hitPause,
  hitSettlement,
  routePauseAction,
  routeSettlementAction,
} from "../src/ui/dungeon-ui.js";
import { describeEquipment } from "../src/dungeon/equipment-slots.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Player } from "../src/entities/player.js";
import { SKILL_CONFIG } from "../src/config.js";
import { t } from "../src/data/zh-CN.js";

function stubCtx() {
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "fillText") return (...args) => { calls.push(args); };
        if (prop === "measureText") return () => ({ width: 10 });
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
  return { ctx, calls };
}

function makeRun() {
  const run = new CampaignRun({ rng: () => 0.9 });
  run.start();
  return run;
}

function drawnTexts(calls) {
  return calls.map((c) => c[0]);
}

function fakeInput(state) {
  return {
    get pointer() {
      return state.pointer;
    },
    consumeCancel() {
      const v = !!state.cancel;
      state.cancel = false;
      return v;
    },
    consumeClick() {
      const v = !!state.click;
      state.click = false;
      return v;
    },
    consumeConfirm() {
      const v = !!state.confirm;
      state.confirm = false;
      return v;
    },
  };
}

test("pause panel: floor, build, equipment, controls, buttons all from zh-CN", () => {
  const run = makeRun();
  run.recordCard("knife");
  run.recordCard("knife");
  run.recordCard("whip");
  run.equipment.items.push("ironSword");
  const { ctx, calls } = stubCtx();
  drawPausePanel(ctx, run);
  const texts = drawnTexts(calls);
  assert.ok(texts.includes(t("pause.title")));
  assert.ok(texts.includes(`${run.roundLabel()} · ${run.floorRun.floorLabel()}`));
  assert.ok(texts.includes(t("campaign.buildLabel")));
  assert.ok(texts.includes(t("campaign.equipmentOwned")));
  assert.ok(texts.includes(t("campaign.controlsLabel")));
  assert.ok(texts.includes(t("campaign.controls")));
  const expectedDeck = `${t("skill.knife.name")}×2 · ${t("skill.whip.name")}×1`;
  assert.ok(texts.some((s) => s.includes(expectedDeck)));
  const eqDisplay = describeEquipment("ironSword");
  assert.ok(texts.some((s) => s.includes(eqDisplay)));
  assert.ok(texts.includes(t("pause.resume")));
  assert.ok(texts.includes(t("campaign.restart")));
});

test("pause panel: library and equipped sections render with levels", () => {
  const run = makeRun();
  const skills = new SkillSystem(new Player());
  skills.unlock("knife");
  skills.equip("knife");
  skills.equip("knife");
  skills.unlock("whip");
  const { ctx, calls } = stubCtx();
  drawPausePanel(ctx, run, skills);
  const texts = drawnTexts(calls);
  assert.ok(texts.includes(t("skill.libraryTitle")));
  assert.ok(texts.includes(t("skill.equippedTitle")));
  assert.ok(
    texts.some(
      (s) =>
        s.includes(
          `${t("skill.knife.name")} ${t("skill.levelLabel", { level: 2, max: SKILL_CONFIG.maxLevel })}`
        )
    )
  );
  assert.ok(texts.some((s) => s.includes(t("skill.whip.name"))));
});

test("pause panel: boss floor label and empty placeholders", () => {
  const run = makeRun();
  run.floorRun = null;
  const { ctx, calls } = stubCtx();
  drawPausePanel(ctx, run);
  const texts = drawnTexts(calls);
  assert.ok(texts.includes(`${run.roundLabel()} · ${t("campaign.bossFloor")}`));
  assert.ok(texts.includes(t("campaign.noCards")));
  assert.ok(texts.includes(t("campaign.noEquipment")));
});

test("victory screen: title, stats, lists, restart button", () => {
  const run = makeRun();
  run.elapsed = 65;
  run.kills = 42;
  run.bossKills = 3;
  run.round = 3;
  run.recordCard("guardAura");
  const { ctx, calls } = stubCtx();
  drawVictoryScreen(ctx, run);
  const texts = drawnTexts(calls);
  assert.ok(texts.includes(t("campaign.victoryText")));
  assert.ok(texts.includes(t("campaign.elapsed", { v: "01:05" })));
  assert.ok(texts.includes(t("campaign.kills", { v: 42 })));
  assert.ok(texts.includes(t("campaign.bossKills", { v: 3 })));
  assert.ok(texts.includes(t("campaign.roundLabel", { n: 3 })));
  assert.ok(texts.includes(t("campaign.equipment")));
  assert.ok(texts.includes(t("campaign.deck")));
  assert.ok(texts.includes(t("campaign.restart")));
  assert.ok(texts.some((s) => s.includes(t("skill.guardAura.name"))));
  assert.ok(!texts.includes(t("campaign.failedText")));
});

test("failure screen: failed title, no victory title, restart available", () => {
  const run = makeRun();
  run.kills = 7;
  const { ctx, calls } = stubCtx();
  drawFailureScreen(ctx, run);
  const texts = drawnTexts(calls);
  assert.ok(texts.includes(t("campaign.failedText")));
  assert.ok(!texts.includes(t("campaign.victoryText")));
  assert.ok(texts.includes(t("campaign.restart")));
  assert.ok(texts.includes(t("campaign.noEquipment")));
});

test("hit tests: pause and settlement buttons", () => {
  const pResume = { x: dungeonRects.pauseResume.x + 10, y: dungeonRects.pauseResume.y + 10 };
  const pRestart = { x: dungeonRects.pauseRestart.x + 10, y: dungeonRects.pauseRestart.y + 10 };
  assert.equal(hitPause(pResume), "resume");
  assert.equal(hitPause(pRestart), "restart");
  assert.equal(hitPause({ x: 0, y: 0 }), null);
  const pSettle = {
    x: dungeonRects.settlementRestart.x + 5,
    y: dungeonRects.settlementRestart.y + 5,
  };
  assert.equal(hitSettlement(pSettle), "restart");
  assert.equal(hitSettlement({ x: 1279, y: 719 }), null);
});

test("input routing: Esc resumes, clicks map to actions, confirm restarts", () => {
  const state = { cancel: false, click: false, confirm: false, pointer: { x: 0, y: 0 } };
  const input = fakeInput(state);
  assert.equal(routePauseAction(input), null);
  state.cancel = true;
  assert.equal(routePauseAction(input), "resume");
  state.click = true;
  state.pointer = { x: dungeonRects.pauseResume.x + 5, y: dungeonRects.pauseResume.y + 5 };
  assert.equal(routePauseAction(input), "resume");
  state.click = true;
  state.pointer = { x: dungeonRects.pauseRestart.x + 5, y: dungeonRects.pauseRestart.y + 5 };
  assert.equal(routePauseAction(input), "restart");
  state.click = true;
  state.pointer = { x: 0, y: 0 };
  assert.equal(routePauseAction(input), null);

  assert.equal(routeSettlementAction(input), null);
  state.confirm = true;
  assert.equal(routeSettlementAction(input), "restart");
  state.click = true;
  state.pointer = {
    x: dungeonRects.settlementRestart.x + 5,
    y: dungeonRects.settlementRestart.y + 5,
  };
  assert.equal(routeSettlementAction(input), "restart");
  state.click = true;
  state.pointer = { x: 0, y: 0 };
  assert.equal(routeSettlementAction(input), null);
});

test("UI layer is read-only: run state unchanged after draw and routing", () => {
  const run = makeRun();
  run.recordCard("knife");
  run.equipment.items.push("swiftBoots");
  run.elapsed = 12;
  run.kills = 5;
  const snapshot = () =>
    JSON.stringify({
      state: run.state,
      round: run.round,
      bossKills: run.bossKills,
      kills: run.kills,
      elapsed: run.elapsed,
      deck: run.deck,
      equipment: run.equipment.items,
      hp: run.playerHp,
      floor: run.floorRun ? run.floorRun.floor : null,
    });
  const before = snapshot();
  const { ctx } = stubCtx();
  drawPausePanel(ctx, run);
  drawVictoryScreen(ctx, run);
  drawFailureScreen(ctx, run);
  const state = {
    click: true,
    confirm: true,
    pointer: {
      x: dungeonRects.pauseRestart.x + 5,
      y: dungeonRects.pauseRestart.y + 5,
    },
  };
  const input = fakeInput(state);
  routePauseAction(input);
  routeSettlementAction(input);
  assert.equal(snapshot(), before);
  assert.equal(run.state, "floors");
});

test("route functions work with the real Input object", () => {
  Input.flushFrame();
  Input.pointer.x = dungeonRects.pauseResume.x + 5;
  Input.pointer.y = dungeonRects.pauseResume.y + 5;
  Input.pointer.clicked = true;
  assert.equal(routePauseAction(Input), "resume");
  assert.equal(Input.pointer.clicked, false);

  Input.pointer.x = dungeonRects.settlementRestart.x + 5;
  Input.pointer.y = dungeonRects.settlementRestart.y + 5;
  Input.pointer.clicked = true;
  assert.equal(routeSettlementAction(Input), "restart");
  assert.equal(Input.pointer.clicked, false);

  Input.flushFrame();
  Input.pointer.x = 0;
  Input.pointer.y = 0;
  Input.pointer.clicked = false;
});