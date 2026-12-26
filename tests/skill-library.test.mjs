import test from "node:test";
import assert from "node:assert/strict";
import { SKILL_CONFIG, ROLE_POOLS } from "../src/config.js";
import { SKILLS, skillById } from "../src/data/skills.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Player } from "../src/entities/player.js";
import { skillPanelLayout, drawSkillPanel } from "../src/ui/skill-ui.js";
import { Game } from "../src/game.js";
import { Input } from "../src/core/input.js";
import { t } from "../src/data/zh-CN.js";

const ALL_NON_EXCLUSIVE = SKILLS.filter((s) => !s.exclusive).map((s) => s.id);

function mockStorage(store = new Map()) {
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

function recordingCtx() {
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "measureText") return () => ({ width: 10 });
        if (typeof prop === "string") {
          return (...args) => {
            calls.push({ prop, args });
          };
        }
        return () => {};
      },
      set(_target, prop, value) {
        calls.push({ prop, args: [value] });
        return true;
      },
    }
  );
  return { ctx, calls };
}

function fillSix(skills) {
  let placed = 0;
  for (const id of ALL_NON_EXCLUSIVE) {
    if (placed >= SKILL_CONFIG.slotCount) break;
    const res = skills.gainSkill(id);
    if (res.status === "acquired") placed++;
  }
  return placed;
}

test("library capacity is unlimited: every non-exclusive skill enters and none is lost", () => {
  const skills = new SkillSystem(new Player());
  const statuses = { acquired: 0, stored: 0 };
  for (const id of ALL_NON_EXCLUSIVE) {
    const res = skills.gainSkill(id);
    assert.ok(statuses[res.status] !== undefined, `${id}:${res.status}`);
    statuses[res.status]++;
  }
  assert.equal(skills.unlocked.length, ALL_NON_EXCLUSIVE.length);
  for (const id of ALL_NON_EXCLUSIVE) assert.ok(skills.isUnlocked(id), id);
  assert.equal(skills.equippedCount(), SKILL_CONFIG.slotCount);
  assert.equal(statuses.acquired, SKILL_CONFIG.slotCount);
  assert.equal(statuses.stored, ALL_NON_EXCLUSIVE.length - SKILL_CONFIG.slotCount);
});

test("boss-pool skills enter the library like normal skills", () => {
  const skills = new SkillSystem(new Player());
  for (const id of ROLE_POOLS.boss) {
    const sk = skillById(id);
    assert.ok(sk && !sk.exclusive, id);
    const res = skills.gainSkill(id);
    assert.ok(["acquired", "stored"].includes(res.status), `${id}:${res.status}`);
    assert.ok(skills.isUnlocked(id), id);
  }
  assert.equal(skills.unlocked.length, ROLE_POOLS.boss.length);
});

test("scroll range grows with entry count, clamps at both ends, data stays intact", () => {
  const mk = (n) => {
    const s = new SkillSystem(new Player());
    for (const id of ALL_NON_EXCLUSIVE.slice(0, n)) s.gainSkill(id);
    return s;
  };
  const l2 = skillPanelLayout(mk(2), 0);
  assert.equal(l2.maxScroll, 0);
  assert.equal(l2.scrollThumb, null);
  assert.equal(l2.library.length, 2);
  const l20 = skillPanelLayout(mk(20), 0);
  const s37 = mk(ALL_NON_EXCLUSIVE.length);
  const l37 = skillPanelLayout(s37, 0);
  assert.ok(l37.maxScroll > l20.maxScroll);
  assert.equal(l37.library.length, ALL_NON_EXCLUSIVE.length);
  const lOver = skillPanelLayout(s37, 999999);
  assert.equal(lOver.scroll, l37.maxScroll);
  assert.equal(lOver.library.length, l37.library.length);
  assert.ok(lOver.library[0].rect.y < l37.library[0].rect.y);
  const lNeg = skillPanelLayout(s37, -500);
  assert.equal(lNeg.scroll, 0);
  assert.equal(lNeg.library.length, ALL_NON_EXCLUSIVE.length);
});

test("wheel scroll moves the library within clamp and is consumed", () => {
  const game = new Game();
  game.startRun();
  for (const id of ALL_NON_EXCLUSIVE) game.skills.gainSkill(id);
  game.openSkillPanel();
  assert.equal(game.libScroll, 0);
  Input.wheelDelta = 300;
  game.update(1 / 60);
  assert.ok(game.libScroll > 0);
  assert.equal(Input.wheelDelta, 0);
  Input.wheelDelta = 999999;
  game.update(1 / 60);
  const maxS = skillPanelLayout(game.skills, 0).maxScroll;
  assert.equal(game.libScroll, maxS);
});

test("scrollbar drag scrolls the library", () => {
  const game = new Game();
  game.startRun();
  for (const id of ALL_NON_EXCLUSIVE) game.skills.gainSkill(id);
  game.openSkillPanel();
  const layout = skillPanelLayout(game.skills, 0);
  assert.ok(layout.scrollThumb);
  Input.flushFrame();
  Input.pointer.down = true;
  Input.pointer.x = layout.scrollThumb.x + 5;
  Input.pointer.y = layout.scrollThumb.y + layout.scrollThumb.h / 2;
  game.update(1 / 60);
  assert.ok(game.libScroll > 0);
});

test("library chip click only selects: no equip, no level change", () => {
  const game = new Game();
  game.startRun();
  fillSix(game.skills);
  const storedId = ALL_NON_EXCLUSIVE.find((id) => !game.skills.isUnlocked(id));
  const r = game.skills.gainSkill(storedId);
  assert.equal(r.status, "stored");
  game.openSkillPanel();
  const layout = skillPanelLayout(game.skills, 0);
  const idx = layout.library.findIndex((c) => c.skillId === storedId);
  assert.ok(idx >= 0);
  Input.flushFrame();
  Input.pointer.x = layout.library[idx].rect.x + 20;
  Input.pointer.y = layout.library[idx].rect.y + 20;
  Input.pointer.clicked = true;
  game.update(1 / 60);
  assert.equal(game.skillLibSelected, idx);
  assert.equal(game.skills.isEquipped(storedId), false);
  assert.equal(game.skills.levelOf(storedId), 1);
  assert.equal(game.skills.equippedCount(), SKILL_CONFIG.slotCount);
});

test("mirror persists the library; restore brings it back; legacy levels recover; bare mirror reports loss", () => {
  const store = mockStorage();
  try {
    const skills = new SkillSystem(new Player());
    fillSix(skills);
    const storedIds = ALL_NON_EXCLUSIVE.filter((id) => !skills.isUnlocked(id)).slice(0, 3);
    for (const id of storedIds) {
      const res = skills.gainSkill(id);
      assert.equal(res.status, "stored", id);
    }
    const mirror = JSON.parse(store.get("cs.skillMirror"));
    assert.ok(Array.isArray(mirror.unlocked));
    assert.equal(mirror.unlocked.length, skills.unlocked.length);

    const skills2 = new SkillSystem(new Player());
    assert.equal(skills2.restoreSlots(mirror), true);
    assert.equal(skills2.unlocked.length, skills.unlocked.length);
    for (const id of skills.unlocked) assert.ok(skills2.isUnlocked(id), id);
    assert.equal(skills2.restoreReport.lost, false);

    const legacy = { charId: mirror.charId, slots: mirror.slots, levels: { ...mirror.levels } };
    legacy.levels[storedIds[0]] = 2;
    const skills3 = new SkillSystem(new Player());
    skills3.restoreSlots(legacy);
    assert.ok(skills3.isUnlocked(storedIds[0]));
    assert.equal(skills3.levelOf(storedIds[0]), 2);
    assert.ok(skills3.restoreReport.recovered >= 1);
    assert.equal(skills3.restoreReport.lost, false);

    const bare = { charId: mirror.charId, slots: mirror.slots };
    const skills4 = new SkillSystem(new Player());
    skills4.restoreSlots(bare);
    assert.equal(skills4.restoreReport.lost, true);
    assert.equal(skills4.unlocked.length, 0);
  } finally {
    delete globalThis.localStorage;
  }
});

test("game shows the historical-data-lost notice when a bare mirror is restored", () => {
  const store = mockStorage();
  store.set("cs.character", "mage");
  store.set("cs.skillMirror", JSON.stringify({ charId: "mage", slots: new Array(SKILL_CONFIG.slotCount).fill(null) }));
  try {
    const game = new Game();
    assert.equal(game.libraryLossNotice, true);
    game.startRun();
    assert.ok(game.floaters.some((f) => f.text === t("skill.libraryLost")));
    assert.equal(game.libraryLossNotice, false);
  } finally {
    delete globalThis.localStorage;
  }
});

test("skill tooltip uses an opaque background and draws over the panel", () => {
  const skills = new SkillSystem(new Player());
  for (const id of ALL_NON_EXCLUSIVE) skills.gainSkill(id);
  const layout = skillPanelLayout(skills, 0);
  const { ctx, calls } = recordingCtx();
  Input.flushFrame();
  Input.pointer.x = layout.library[0].rect.x + 20;
  Input.pointer.y = layout.library[0].rect.y + 20;
  drawSkillPanel(ctx, skills, { selectedSlot: -1, selectedLib: -1, confirmSkill: null, libScroll: 0 });
  const fills = calls.filter((c) => c.prop === "fillStyle").map((c) => c.args[0]);
  assert.ok(fills.includes("#0c1016"));
});