import { VIEW_W, VIEW_H, SKILL_CONFIG, HIT_FEEDBACK, CHARACTER_SKILL_CONFIG, FONT, COMBAT_CONFIG } from "./config.js";
import { loadBest, saveBest, storageDegraded, loadCharacter, saveCharacter, cleanLegacySummonData, cleanLegacySkillData, cleanLegacyEquipmentData, loadSkillMirror, loadGroundFilter, saveGroundFilter } from "./core/storage.js";
import { t } from "./data/zh-CN.js";
import { Input } from "./core/input.js";
import { Camera } from "./core/camera.js";
import { compact } from "./core/pool.js";
import { Player } from "./entities/player.js";
import { makeFloater, updateFloaters, drawFloaters } from "./entities/floater.js";
import { updateParticles, drawParticles } from "./entities/particles.js";
import { makeGem, updateGem, drawGems } from "./entities/gem.js";
import { drawProjectiles } from "./entities/projectile.js";
import { addXp } from "./systems/xp.js";
import { Spawner } from "./systems/spawner.js";
import { SkillSystem } from "./systems/skills.js";
import { updateWeapons, updateEnemies, updateProjectiles, updateEffects, drawEffects, calcDamage, damageEnemy } from "./systems/combat.js";
import { computeAttack } from "./dungeon/equipment-effects.js";
import { triggerCharacterSkill, makeSummon, exclusiveDamage, updateCharacterTimers, summonContext, updateChainQueue } from "./systems/character.js";
import { drawSummon, Summon } from "./entities/summon.js";
import { updateSkillEffects, drawZones } from "./systems/skill-effects.js";
import { fxDegraded, fxEnabled, fxTier, spawnBurstFx } from "./systems/fx.js";
import { drawCharSelect, routeCharSelect, drawCharSwitchConfirm, routeCharSwitchConfirm } from "./ui/charSelect.js";
import { sfx } from "./systems/audio.js";
import { drawHud, shakeOffset, equipPanelButtonRect, equipPanelButtonHitRect } from "./ui/hud.js";
import { drawCardSelect, cardSelectRects } from "./ui/cardSelect.js";
import { skillSlots, skillBarLayout, hitSkillSlot, hitSkillSlotButton, routeSkillUnequipConfirm, routeSkillPanelAction, drawSkillPanel, skillGainFloaterSpec, skillConfirmDialogRect, skillPanelLayout, skillConfirmRects } from "./ui/skill-ui.js";
import { drawSettings, routeSettingsClick } from "./ui/settings-ui.js";
import { drawMenu, drawPause, drawResult, uiRects, inRect, pauseHomeConfirmRects, drawPauseHomeConfirm } from "./ui/overlays.js";
import { DungeonScene } from "./dungeon/scene.js";
import { drawPausePanel, drawVictoryScreen, drawFailureScreen, routePauseAction, routeSettlementAction, dungeonRects, hitPause } from "./ui/dungeon-ui.js";
import {
  equipPanelLayout,
  drawEquipPanel,
  hitEquipPanelItem,
  hitEquipPanelDelete,
  routeDropConfirm,
  equipBarRects,
  hitEquipSlot,
  confirmRects,
  replacePanelLayout,
  shopPanelLayout,
} from "./ui/equipment-ui.js";
import { touchCardLayout, drawTouchCard, portraitGuideLayout, touchKeyHintLayout } from "./ui/touch-ui.js";
import { noteFrame } from "./systems/fx.js";

function skillEquipRejectKey(reason) {
  if (reason === "pool") return "skill.poolMismatch";
  if (reason === "duplicate") return "skill.alreadyEquipped";
  if (reason === "full") return "skill.slotFull";
  if (reason === "exclusive") return "skill.rejectExclusive";
  if (reason === "unknown") return "skill.rejectUnknown";
  return "skill.needSlot";
}

export class Game {
  constructor() {
    this.camera = new Camera();
    this.state = "menu";
    this.floaters = [];
    this.particles = [];
    this.effects = [];
    this.lastMuted = Input.muted;
    this.bestTime = loadBest();
    this.newRecord = false;
    this.storageNoticeShown = false;
    this.summons = [];
    this.charSwitchConfirm = false;
    this.pauseHomeConfirm = false;
    this.legacySummonCleaned = cleanLegacySummonData();
    this.skillMigrationNotice = cleanLegacySkillData();
    this.equipmentCleanNotice = false;
    this.characterId = loadCharacter();
    this.libraryLossNotice = false;
    this.bossSkillLostNotice = false;
    this.talentSyncNotice = false;
    this.groundFilter = loadGroundFilter();
    this.settingsOpen = false;
    this.talentBanner = null;
    this.libScroll = 0;
    this.portraitGuideDismissed = false;
    this.portraitGuideFallback = false;
    this.guideAttempt = null;
    this.guideAttemptedAt = 0;
    this.touchKeyHint = false;
    this.touchKeyHintSeen = false;
    try {
      this.touchKeyHintSeen = localStorage.getItem("cs.touchKeyHintSeen") === "1";
    } catch {
      /* storage unavailable */
    }
    Input.zoneProbe = (lx, ly) => this.computeGestureZone(lx, ly);
    this.resetRun();
    if (this.characterId) {
      this.equipmentCleanNotice = cleanLegacyEquipmentData(this.characterId) > 0;
      this.skills.setCharacter(this.characterId);
      const mirror = loadSkillMirror();
      if (mirror && mirror.charId === this.characterId) {
        this.skills.restoreSlots(mirror);
        if (mirror.levels && this.skills.talentId && typeof mirror.levels[this.skills.talentId] === "number") {
          this.skills.levels[this.skills.talentId] = mirror.levels[this.skills.talentId];
        }
        if (this.skills.syncTalentLevel()) this.talentSyncNotice = true;
        if (this.skills.restoreReport && this.skills.restoreReport.lost) this.libraryLossNotice = true;
        if (this.skills.bossSkillLostReport) this.bossSkillLostNotice = true;
      }
      this.state = "menu";
    } else {
      this.state = "charSelect";
    }
  }

  resetRun() {
    this.player = new Player();
    this.skills = new SkillSystem(this.player);
    if (this.skills.migrationNotice) this.skillMigrationNotice = true;
    if (this.characterId) this.skills.setCharacter(this.characterId);
    this.enemies = [];
    this.projectiles = [];
    this.summons = [];
    this.zones = [];
    this.effects = [];
    this.particles = [];
    this.floaters = [];
    this.gems = [];
    this.spawner = new Spawner();
    this.kills = 0;
    this.elapsed = 0;
    this.pendingLevels = 0;
    this.newRecord = false;
    this.dungeonMode = false;
    this.scene = null;
    this.skillHoverIndex = -1;
    this.skillSelectedIndex = -1;
    this.skillUnequip = null;
    this.skillUnequipEntered = false;
    this.skillEquipSlot = -1;
    this.skillLibSelected = -1;
    this.equipPanelConfirm = null;
    this.lastEquipAttempt = null;
    this.touchCard = null;
    this.stateBeforePanel = null;
    this.shake = 0;
    this.shakeMag = HIT_FEEDBACK.shakeMag;
    this.hitGlow = 0;
    this.hitStop = 0;
    this.fxHitStopCd = 0;
    this.fxUltCd = {};
    this.libScroll = 0;
    this.talentBanner = null;
    this.combatLastHit = -1e9;
    this.combatLastAttack = -1e9;
    this.combatActive = false;
  }

  markCombatAttack() {
    this.combatLastAttack = this.elapsed;
  }

  markCombatHit() {
    this.combatLastHit = this.elapsed;
  }

  combatInfo() {
    const w = COMBAT_CONFIG.combatWindow;
    return {
      active: this.combatActive,
      remaining: Math.max(0, Math.max(this.combatLastHit, this.combatLastAttack) + w - this.elapsed),
    };
  }

  updateCombatState(dt) {
    const w = COMBAT_CONFIG.combatWindow;
    const active = this.elapsed - this.combatLastHit <= w || this.elapsed - this.combatLastAttack <= w;
    if (active !== this.combatActive) {
      this.combatActive = active;
      if (!active) {
        makeFloater(this.floaters, this.player.x, this.player.y - 60, t("combat.outOfCombat"), {
          color: "#a5d6a7",
          size: 16,
          life: 1.6,
        });
      }
    }
  }

  spawnCharacterSummon() {
    this.summons = [];
    if (this.player.characterId === "elf") {
      this.summons.push(makeSummon(this.player, this.skills, []));
      makeFloater(this.floaters, this.player.x, this.player.y - 40, t("summon.ready"), {
        color: "#a5d6a7",
        size: 16,
        life: 1.6,
      });
    }
  }

  startRun() {
    this.resetRun();
    this.state = "playing";
    this.spawnCharacterSummon();
    this.checkDedupNotice();
    sfx("click");
  }

  startDungeon() {
    this.resetRun();
    this.dungeonMode = true;
    this.scene = new DungeonScene(this);
    this.state = "dungeon";
    this.spawnCharacterSummon();
    this.checkDedupNotice();
    sfx("click");
  }

  checkDedupNotice() {
    if (this.skills.dedupedCount > 0) {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 60, t("skill.deduped"), {
        color: "#ffb300",
        size: 16,
        life: 2.0,
      });
      this.skills.dedupedCount = 0;
    }
    if (this.equipmentCleanNotice) {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 60, t("equipment.roleCleaned"), {
        color: "#ffb300",
        size: 16,
        life: 2.0,
      });
      this.equipmentCleanNotice = false;
    }
    if (this.libraryLossNotice) {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 60, t("skill.libraryLost"), {
        color: "#ef9a9a",
        size: 16,
        life: 2.2,
      });
      this.libraryLossNotice = false;
    }
    if (this.bossSkillLostNotice) {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 84, t("boss.bossSkillLost"), {
        color: "#ef9a9a",
        size: 16,
        life: 2.4,
      });
      this.bossSkillLostNotice = false;
    }
    if (this.talentSyncNotice) {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 60, t("skill.talentSynced"), {
        color: "#81d4fa",
        size: 16,
        life: 2.0,
      });
      this.talentSyncNotice = false;
    }
  }

  gameOver() {
    if (this.state === "over") return;
    this.state = "over";
    sfx("death");
    if (this.elapsed > this.bestTime) {
      this.bestTime = this.elapsed;
      this.newRecord = true;
      saveBest(this.elapsed);
      if (storageDegraded() && !this.storageNoticeShown) {
        this.storageNoticeShown = true;
        makeFloater(this.floaters, this.player.x, this.player.y - 60, t("hud.storageMemory"), {
          color: "#ffb300",
          size: 15,
          life: 2.5,
        });
      }
    }
  }

  update(dt) {
    Input.updateTouch(dt);
    Input.updateMove();
    if (Input.touchPressAt && !Input.touchPressMeasured) {
      Input.lastPressLatency = performance.now() - Input.touchPressAt;
      Input.touchPressMeasured = true;
    }
    noteFrame(dt);
    this.tickTalentBanner(dt);
    if (Input.muted !== this.lastMuted) {
      this.lastMuted = Input.muted;
      makeFloater(this.floaters, this.player.x, this.player.y - 50, t(Input.muted ? "hud.muted" : "hud.unmuted"), {
        color: "#cfd8dc",
        size: 16,
        life: 1.2,
      });
    }
    Input.touchBlocked = this.portraitGuideVisible();
    this.updatePortraitGuide();
    this.maybeShowTouchKeyHint();
    this.updateTouchKeyHint();
    this.updateTouchCard();
    if (this.settingsOpen) {
      this.updateSettings();
      Input.flushFrame();
      return;
    }
    switch (this.state) {
      case "charSelect":
        this.updateCharSelect();
        break;
      case "menu":
        this.updateMenu();
        break;
      case "playing":
        this.updatePlaying(dt);
        break;
      case "dungeon":
        this.updateDungeon(dt);
        break;
      case "cardSelect":
        this.updateCardSelect();
        break;
      case "skillPanel":
        this.updateSkillPanel();
        break;
      case "equipPanel":
        this.updateEquipPanel();
        break;
      case "paused":
        this.updatePaused();
        break;
      case "over":
        this.updateOver();
        break;
    }
    Input.flushFrame();
  }

  updateCharSelect() {
    const id = routeCharSelect();
    if (!id) return;
    saveCharacter(id);
    this.characterId = id;
    this.resetRun();
    this.skills.setCharacter(id);
    if (cleanLegacyEquipmentData(id) > 0) this.equipmentCleanNotice = true;
    this.state = "menu";
    sfx("click");
  }

  updateMenu() {
    if (this.charSwitchConfirm) {
      const action = routeCharSwitchConfirm(Input);
      if (action === "confirm") {
        this.charSwitchConfirm = false;
        this.scene = null;
        this.dungeonMode = false;
        this.resetRun();
        this.state = "charSelect";
      } else if (action === "cancel") {
        this.charSwitchConfirm = false;
      }
      return;
    }
    if (Input.consumeConfirm()) {
      this.startRun();
      return;
    }
    if (Input.pointer.clicked) {
      if (inRect(uiRects.start, Input.pointer)) {
        this.startRun();
        return;
      }
      if (inRect(uiRects.dungeon, Input.pointer)) {
        this.startDungeon();
        return;
      }
      if (this.characterId && inRect(uiRects.switchChar, Input.pointer)) {
        this.charSwitchConfirm = true;
        return;
      }
      if (inRect(uiRects.settings, Input.pointer)) {
        this.settingsOpen = true;
        sfx("click");
        return;
      }
    }
  }

  updateSettings() {
    const action = routeSettingsClick(Input, this);
    if (!action) return;
    if (action === "close") {
      this.settingsOpen = false;
      sfx("click");
      return;
    }
    if (action.startsWith("set:")) {
      this.groundFilter = action.slice(4);
      saveGroundFilter(this.groundFilter);
      sfx("click");
    }
  }

  characterContext() {
    const dungeon = this.dungeonMode && this.scene;
    return {
      player: this.player,
      enemies: dungeon ? this.scene.combatTargets() : this.enemies,
      projectiles: dungeon ? this.scene.projectiles : this.projectiles,
      particles: dungeon ? this.scene.particles : this.particles,
      floaters: this.floaterList(),
      effects: dungeon ? this.scene.effects : this.effects,
      summons: dungeon ? this.scene.summons : this.summons,
      makeSummon: (life) =>
        makeSummon(this.player, this.skills, dungeon ? this.scene.manager.activeEffects : [], life),
      fxLevel: this.skills.exclusiveLevel() || 1,
      orbDamage: exclusiveDamage(this.player, this.skills),
      chainExtra: (this.skills.activeEffects.chainAmplify || {}).extra || 0,
      chainCap: CHARACTER_SKILL_CONFIG.chainLightning.chainCap,
      rollAttack: dungeon
        ? (base) => computeAttack(this.player, this.scene.manager.activeEffects, base, this.scene.combatRng)
        : (base) => calcDamage(this.player, base),
      damage: dungeon
        ? (e, dmg, crit, lvl, id) => this.scene.applyHit(e, { dmg, crit }, lvl, id)
        : (e, dmg, crit, lvl, id) => damageEnemy(this, e, dmg, crit, lvl, id),
    };
  }

  triggerCharSkill() {
    const res = triggerCharacterSkill(this.characterContext());
    if (res.status === "cooldown") {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 50, t("skill.activeCooldown"), {
        color: "#ffb300",
        size: 15,
        life: 1.2,
      });
    } else if (res.status === "noTarget") {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 50, t("char.noTarget"), {
        color: "#b0bec5",
        size: 15,
        life: 1.2,
      });
    } else if (res.status === "noUses") {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 50, t("skill.summonNoUses"), {
        color: "#ffb300",
        size: 15,
        life: 1.2,
      });
    }
  }

  updateSummons(dt) {
    if (!this.summons.length) return;
    const lock = this.player.summonLock;
    const mirror = this.skills.summonMirror([]);
    for (const s of this.summons) s.mirror = mirror;
    const sctx = {
      player: this.player,
      enemies: this.enemies,
      projectiles: this.projectiles,
      particles: this.particles,
      floaters: this.floaters,
      summons: this.summons,
      obstacles: [],
      rng: Math.random,
      damageEnemy: (e, dmg, crit, lvl, id) => damageEnemy(this, e, dmg, crit, lvl, id),
      slowEnemy: () => {},
      lockActive: !!lock,
      lockDmgMul: lock ? lock.dmgMul : 1,
      ...summonContext(this.player, this.skills),
    };
    for (const s of this.summons) s.update(dt, sctx);
  }

  updatePlaying(dt) {
    if (Input.consumeSkillPanel()) {
      this.openSkillPanel();
      return;
    }
    this.fxHitStopCd = Math.max(0, (this.fxHitStopCd || 0) - dt);
    if (this.skillUnequip !== null || this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      this.handleSkillInput();
      updateFloaters(this.floaters, dt);
      updateParticles(this.particles, dt);
      updateEffects(this.effects, dt);
      this.player.updateHitFeedback(dt);
      return;
    }
    this.elapsed += dt;
    this.updateCombatState(dt);
    this.shake = Math.max(0, this.shake - dt);
    this.hitGlow = Math.max(0, this.hitGlow - dt);
    this.player.update(dt, Input.move);
    const mv = Input.move;
    const spd = this.player.stats.speed;
    this.moveInfo = {
      x: this.player.x,
      y: this.player.y,
      vx: mv.x * spd,
      vy: mv.y * spd,
      rollback: false,
      radius: this.player.radius,
      source: mv.x || mv.y ? "move" : "idle",
    };
    this.camera.follow(this.player);
    this.spawner.update(dt, this);
    updateWeapons(this, dt);
    updateEnemies(this, dt);
    updateProjectiles(this, dt);
    const lockEnded = updateCharacterTimers(this.player, dt);
    if (lockEnded) {
      const w = CHARACTER_SKILL_CONFIG.twinSummon.weakness;
      for (const s of this.summons) s.weak = { time: w.duration, dmgMul: w.dmgMul, speedMul: w.speedMul };
    }
    updateSkillEffects(this.skillHost(), dt);
    updateChainQueue(this.skillHost(), dt);
    this.updateSummons(dt);
    this.updateGems(dt);
    updateFloaters(this.floaters, dt);
    updateParticles(this.particles, dt);
    updateEffects(this.effects, dt);

    this.handleSkillInput();
    if (Input.consumeCancel()) {
      this.state = "paused";
      return;
    }
    if (this.pendingLevels > 0) this.openCardSelect();
  }

  floaterList() {
    return this.dungeonMode && this.scene ? this.scene.floaters : this.floaters;
  }

  announceTalentAdvance(adv) {
    const name = t(`skill.${adv.skillId}.name`);
    this.talentBanner = { text: t("skill.talentAdvance", { name, level: adv.level }), life: 2.4, maxLife: 2.4, color: "#81d4fa" };
    const particles = this.dungeonMode && this.scene ? this.scene.particles : this.particles;
    if (fxEnabled()) spawnBurstFx(particles, this.player.x, this.player.y - 20, fxTier(adv.level, false));
    sfx("levelup");
  }

  tickTalentBanner(dt) {
    if (!this.talentBanner) return;
    this.talentBanner.life -= dt;
    if (this.talentBanner.life <= 0) this.talentBanner = null;
  }

  drawTalentBanner(ctx) {
    const b = this.talentBanner;
    if (!b) return;
    const k = b.life / b.maxLife;
    const alpha = k > 0.85 ? (1 - k) / 0.15 : k < 0.3 ? k / 0.3 : 1;
    ctx.globalAlpha = 0.9 * alpha;
    ctx.fillStyle = "rgba(8,10,16,0.6)";
    ctx.fillRect(0, 150, VIEW_W, 84);
    ctx.fillStyle = b.color;
    ctx.font = `bold 30px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.text, VIEW_W / 2, 192);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.globalAlpha = 1;
  }

  skillHost() {
    return {
      player: this.player,
      skills: this.skills,
      enemies: this.enemies,
      projectiles: this.projectiles,
      particles: this.particles,
      floaters: this.floaters,
      effects: this.effects,
      zones: this.zones,
      summons: this.summons,
      rng: Math.random,
      time: this.elapsed,
      damageEnemy: (e, dmg, crit, lvl, id) => damageEnemy(this, e, dmg, crit, lvl, id),
      spawnMirror: (life) => this.spawnMirror(life),
      jumpPlayer: (dx, dy) => this.player.applyJump(dx, dy),
      isInCombat: () => this.combatActive,
      mouseWorld: () => ({
        x: Input.pointer.x + this.camera.x - VIEW_W / 2,
        y: Input.pointer.y + this.camera.y - VIEW_H / 2,
      }),
    };
  }

  spawnMirror(life) {
    this.summons.push(
      new Summon({
        x: this.player.x - 40,
        y: this.player.y + 10,
        maxHp: 1,
        speed: 0,
        cooldown: 0.9,
        range: 430,
        projectileSpeed: 480,
        radius: 12,
        color: "#b39ddb",
        downRegen: 0,
        follow: 130,
        hitCd: 0.6,
        life,
        kind: "mirror",
        projectileShape: "circle",
        dmgBase: exclusiveDamage(this.player, this.skills),
      })
    );
  }

  drawMoveDebug(ctx) {
    const mi =
      this.dungeonMode && this.scene
        ? this.scene.moveInfo
        : { x: this.player.x, y: this.player.y, vx: 0, vy: 0, rollback: false, source: "player-update" };
    if (!mi) return;
    ctx.fillStyle = "#80deea";
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(
      `pos ${mi.x.toFixed(1)},${mi.y.toFixed(1)}  vel ${mi.vx.toFixed(0)},${mi.vy.toFixed(0)}  rollback ${mi.rollback ? "Y" : "N"}  src ${mi.source}  r ${mi.radius ?? this.player.radius}`,
      16,
      620
    );
    const fxHost = this.dungeonMode && this.scene ? this.scene : this;
    const effCount = fxHost.effects ? fxHost.effects.length : 0;
    const partCount = fxHost.particles ? fxHost.particles.length : 0;
    const cap = fxHost.fxPoolCap || 600;
    ctx.fillText(
      `fx: effects ${effCount}/${cap} particles ${partCount} degraded ${fxDegraded() ? "Y" : "N"}`,
      16,
      636
    );
    const ci = this.dungeonMode && this.scene ? this.scene.combatInfo() : this.combatInfo();
    ctx.fillText(`combat ${ci.active ? "Y" : "N"} window ${ci.remaining.toFixed(1)}s`, 16, 652);
    if (this.dungeonMode && this.scene) {
      const affixInfo = this.scene.nearestAffixDebug();
      ctx.fillText(`affix ${affixInfo || "-"}`, 16, 684);
    }
    if (this.lastEquipAttempt) {
      ctx.fillText(
        `equip try slot ${this.lastEquipAttempt.slot} reason ${this.lastEquipAttempt.reason ?? "-"}`,
        16,
        668
      );
    }
    if (Input.touchActive && Input.lastPressLatency != null) {
      ctx.fillText(`touch->frame ${Input.lastPressLatency.toFixed(1)}ms`, 16, 700);
    }
    if (this.dungeonMode && this.scene && this.scene.bossDebugInfo) {
      const di = this.scene.bossDebugInfo();
      if (di) {
        ctx.fillText(
          `dragon r${di.round} ${di.dragonId} dmg×${di.dmgMul.toFixed(2)} rate×${di.rateMul.toFixed(2)} dens×${di.densityMul.toFixed(2)} ph50 ${di.phase50} ph25 ${di.phase25} tfloor ${di.telegraphFloor}`,
          16,
          716
        );
      }
    }
  }

  handleSkillInput() {
    const layout = skillBarLayout();
    const slot = hitSkillSlot(layout.slots, Input.pointer);
    this.skillHoverIndex =
      slot !== -1
        ? slot
        : inRect(layout.talent, Input.pointer)
          ? -2
          : inRect(layout.active, Input.pointer)
            ? -3
            : -1;
    if (this.skillUnequip !== null) {
      Input.consumeRightClick();
      const dlg = skillConfirmDialogRect();
      if (inRect(dlg, Input.pointer)) this.skillUnequipEntered = true;
      const action = routeSkillUnequipConfirm(Input, this.skillUnequipEntered);
      if (action === "confirm") {
        const res = this.skills.unequip(this.skillUnequip);
        if (res.status === "unequipped") {
          makeFloater(
            this.floaterList(),
            this.player.x,
            this.player.y - 50,
            t("skill.unequipped", { name: t(`skill.${res.skillId}.name`) }),
            { color: "#90caf9", size: 16, life: 1.4 }
          );
        } else if (res.status === "failed") {
          makeFloater(this.floaterList(), this.player.x, this.player.y - 50, t("skill.unequipFailed"), {
            color: "#ef9a9a",
            size: 16,
            life: 1.4,
          });
        }
        this.skillUnequip = null;
        this.skillSelectedIndex = -1;
        this.skillEquipSlot = -1;
        this.skillLibSelected = -1;
        this.skillUnequipEntered = false;
      } else if (action === "cancel") {
        makeFloater(this.floaterList(), this.player.x, this.player.y - 50, t("skill.cancelled"), {
          color: "#b0bec5",
          size: 16,
          life: 1.2,
        });
        this.skillUnequip = null;
        this.skillSelectedIndex = -1;
        this.skillUnequipEntered = false;
      }
      return;
    }
    const digit = Input.consumeDigit();
    if (digit >= 1 && digit <= SKILL_CONFIG.slotCount) this.skillSelectedIndex = digit - 1;
    if (Input.touchActive && Input.pointer.clicked) {
      const btnIdx = hitSkillSlotButton(layout.slotButtons, Input.pointer);
      if (btnIdx !== -1 && this.skills.slots[btnIdx]) {
        Input.pointer.clicked = false;
        this.skillUnequip = btnIdx;
        this.skillSelectedIndex = btnIdx;
        this.skillUnequipEntered = false;
        return;
      }
    }
    if (Input.pointer.clicked && slot !== -1 && this.skills.slots[slot]) {
      this.skillSelectedIndex = slot;
    }
    const equipBusy =
      this.dungeonMode && this.scene && (!!this.scene.confirmTarget || !!this.scene.replacePanel);
    if (equipBusy) return;
    if (slot !== -1 && this.skills.slots[slot] && Input.pointer.rightClicked) {
      Input.consumeRightClick();
      this.skillUnequip = slot;
      this.skillSelectedIndex = slot;
      this.skillUnequipEntered = false;
      return;
    }
    if (slot === -1 && Input.pointer.rightClicked) {
      Input.consumeRightClick();
      this.triggerCharSkill();
      return;
    }
    if (
      Input.consumeSkillRemove() &&
      this.skillSelectedIndex >= 0 &&
      this.skills.slots[this.skillSelectedIndex]
    ) {
      this.skillUnequip = this.skillSelectedIndex;
      this.skillUnequipEntered = false;
    }
  }

  openSkillPanel() {
    this.stateBeforePanel = this.state;
    this.state = "skillPanel";
    this.libScroll = 0;
    Input.wheelDelta = 0;
    sfx("click");
  }

  closeSkillPanel() {
    this.state = this.stateBeforePanel || "playing";
    this.stateBeforePanel = null;
    this.skillUnequip = null;
    this.skillUnequipEntered = false;
    this.skillEquipSlot = -1;
  }

  skillPanelUi() {
    return {
      selectedSlot: this.skillEquipSlot,
      selectedLib: this.skillLibSelected,
      libScroll: this.libScroll,
      confirmSkill:
        this.skillUnequip !== null && this.skills.slots[this.skillUnequip]
          ? this.skills.slots[this.skillUnequip]
          : null,
    };
  }

  updateSkillPanel() {
    if (Input.consumeSkillPanel()) {
      this.closeSkillPanel();
      return;
    }
    if (this.skillUnequip !== null) {
      const dlg = skillConfirmDialogRect();
      if (inRect(dlg, Input.pointer)) this.skillUnequipEntered = true;
      const action = routeSkillUnequipConfirm(Input, this.skillUnequipEntered);
      if (action === "confirm") {
        const res = this.skills.unequip(this.skillUnequip);
        if (res.status === "unequipped") {
          makeFloater(
            this.floaterList(),
            this.player.x,
            this.player.y - 40,
            t("skill.unequipped", { name: t(`skill.${res.skillId}.name`) }),
            { color: "#90caf9", size: 18, life: 1.4 }
          );
        } else if (res.status === "failed") {
          makeFloater(this.floaterList(), this.player.x, this.player.y - 40, t("skill.unequipFailed"), {
            color: "#ef9a9a",
            size: 16,
            life: 1.4,
          });
        }
        this.skillUnequip = null;
        this.skillEquipSlot = -1;
        this.skillLibSelected = -1;
        this.skillUnequipEntered = false;
      } else if (action === "cancel") {
        makeFloater(this.floaterList(), this.player.x, this.player.y - 40, t("skill.cancelled"), {
          color: "#b0bec5",
          size: 16,
          life: 1.2,
        });
        this.skillUnequip = null;
        this.skillEquipSlot = -1;
        this.skillLibSelected = -1;
        this.skillUnequipEntered = false;
      }
      return;
    }
    if (Input.consumeSkillRemove() && this.skillEquipSlot >= 0 && this.skills.slots[this.skillEquipSlot]) {
      this.skillUnequip = this.skillEquipSlot;
      return;
    }
    if (Input.consumeDebugUpgrade() && this.skillEquipSlot >= 0) {
      const res = this.skills.debugUpgrade(this.skillEquipSlot);
      if (res) {
        makeFloater(this.floaterList(), this.player.x, this.player.y - 40, t("skill.debugUp", { name: t(`skill.${res.skillId}.name`), level: res.level }), {
          color: "#80deea",
          size: 16,
          life: 1.4,
        });
      }
      return;
    }
    const layout = skillPanelLayout(this.skills, this.libScroll);
    const wheel = Input.consumeWheel();
    if (wheel !== 0 && layout.maxScroll > 0) {
      this.libScroll = Math.max(0, Math.min(layout.maxScroll, this.libScroll + wheel));
    }
    if (layout.scrollThumb && Input.pointer.down && inRect(layout.scrollThumb, Input.pointer)) {
      const usable = Math.max(1, layout.scrollTrack.h - layout.scrollThumb.h);
      const ratio = (Input.pointer.y - layout.scrollTrack.y) / usable;
      this.libScroll = Math.max(0, Math.min(layout.maxScroll, ratio * layout.maxScroll));
    }
    const drag = Input.touch.drag;
    if (Input.touchActive && drag && drag.moved && !drag.consumed && inRect(layout.libViewport, { x: drag.startX, y: drag.startY })) {
      this.libScroll = Math.max(0, Math.min(layout.maxScroll, this.libScroll - (drag.y - drag.startY)));
      drag.consumed = true;
    }
    const action = routeSkillPanelAction(Input, this.skills, this.libScroll);
    if (!action) return;
    if (action.type === "close") {
      this.closeSkillPanel();
      return;
    }
    if (action.type === "active") {
      this.closeSkillPanel();
      this.triggerCharSkill();
      return;
    }
    if (action.type === "unequip") {
      this.skillUnequip = action.slotIndex;
      return;
    }
    if (action.type === "slotClick") {
      this.skillEquipSlot = this.skillEquipSlot === action.slotIndex ? -1 : action.slotIndex;
      return;
    }
    if (action.type === "selectLib") {
      this.skillLibSelected = action.slotIndex;
      const chipLayout = skillPanelLayout(this.skills, this.libScroll);
      const chip = chipLayout.library[action.slotIndex];
      if (Input.touchActive && chip) {
        this.openTouchCard({ kind: "skill", skillId: chip.skillId, libIndex: action.slotIndex });
      } else {
        this.equipFromLibrary(action.slotIndex);
      }
      return;
    }
  }

  equipFromLibrary(libIndex) {
    const layout = skillPanelLayout(this.skills, this.libScroll);
    const chip = layout.library[libIndex];
    if (!chip) return;
    const skillId = chip.skillId;
    const prefer =
      this.skillEquipSlot >= 0 &&
      this.skillEquipSlot < this.skills.slots.length &&
      this.skills.slots[this.skillEquipSlot] === null
        ? this.skillEquipSlot
        : -1;
    const res = this.skills.tryEquip(skillId, prefer);
    const emptyIdx = this.skills.slots.indexOf(null);
    this.lastEquipAttempt = {
      skillId,
      slot: res.status === "ok" ? res.slotIndex : prefer >= 0 ? prefer : emptyIdx,
      reason: res.reason ?? null,
    };
    const name = t(`skill.${skillId}.name`);
    if (res.status === "ok") {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 40, t("skill.equipPromptEquipped", { name }), {
        color: "#c5e1a5",
        size: 16,
        life: 1.6,
      });
      sfx("card");
    } else {
      makeFloater(this.floaterList(), this.player.x, this.player.y - 40, t(skillEquipRejectKey(res.reason)), {
        color: "#ffb300",
        size: 16,
        life: 1.6,
      });
    }
  }

  openEquipPanel() {
    this.state = "equipPanel";
    this.equipPanelConfirm = null;
    sfx("click");
  }

  closeEquipPanel() {
    this.state = this.dungeonMode && this.scene ? "dungeon" : "playing";
    this.equipPanelConfirm = null;
  }

  updateEquipPanel() {
    if (!this.dungeonMode || !this.scene) {
      this.closeEquipPanel();
      return;
    }
    if (this.equipPanelConfirm) {
      const action = routeDropConfirm(Input);
      if (action === "confirm") {
        const id = this.equipPanelConfirm;
        this.equipPanelConfirm = null;
        const name = t(`equipment.${id}.name`);
        this.scene.manager.drop(id);
        this.scene.hoverIndex = -1;
        this.scene.selectedIndex = -1;
        makeFloater(this.floaterList(), this.player.x, this.player.y - 50, t("equipment.unequipped", { name }), {
          color: "#ef9a9a",
          size: 16,
          life: 1.4,
        });
        sfx("click");
      } else if (action === "cancel") {
        this.equipPanelConfirm = null;
      }
      return;
    }
    if (Input.consumeEquipPanel() || Input.consumeCancel()) {
      this.closeEquipPanel();
      return;
    }
    const layout = equipPanelLayout(this.scene.manager);
    if (Input.pointer.clicked) {
      const p = Input.pointer;
      Input.pointer.clicked = false;
      if (inRect(layout.closeBtn, p) || !inRect(layout.box, p)) {
        this.closeEquipPanel();
        return;
      }
      if (Input.touchActive) {
        const delIdx = hitEquipPanelDelete(layout, p);
        if (delIdx >= 0) {
          const delId = this.scene.manager.slots.items[delIdx];
          if (delId) {
            this.equipPanelConfirm = delId;
            return;
          }
        }
        const idx = hitEquipPanelItem(layout, p);
        if (idx >= 0) {
          const id = this.scene.manager.slots.items[idx];
          if (id) this.openTouchCard({ kind: "equipment", equipmentId: id, source: "panel" });
        }
      }
    }
    if (Input.consumeRightClick()) {
      const idx = hitEquipPanelItem(layout, Input.pointer);
      if (idx >= 0) {
        const id = this.scene.manager.slots.items[idx];
        if (id) this.equipPanelConfirm = id;
      }
    }
  }

  openTouchCard(card) {
    this.touchCard = card;
    sfx("click");
  }

  closeTouchCard() {
    this.touchCard = null;
  }

  updateTouchCard() {
    const card = this.touchCard;
    if (!card) return;
    if (this.state === "menu" || this.state === "charSelect" || this.state === "over") {
      this.touchCard = null;
      return;
    }
    if (!Input.pointer.clicked) return;
    Input.pointer.clicked = false;
    const layout = touchCardLayout(card);
    for (const b of layout.buttons) {
      if (inRect(b.rect, Input.pointer)) {
        this.touchCard = null;
        if (b.id === "equip") this.equipFromLibrary(card.libIndex);
        else if (b.id === "buy") {
          const sc = this.scene;
          if (sc && sc.shop && sc.shop.items[card.index] && sc.shop.items[card.index].id === card.equipmentId) {
            sc.buyShopItem(card.index);
          }
        } else if (b.id === "discard") {
          if (card.source === "bar" && this.scene) this.scene.confirmTarget = card.equipmentId;
          else if (card.source === "panel") this.equipPanelConfirm = card.equipmentId;
        }
        return;
      }
    }
    if (!inRect(layout.box, Input.pointer)) this.touchCard = null;
  }

  isPortrait() {
    const w = globalThis.window;
    return !!w && w.innerHeight > w.innerWidth;
  }

  portraitGuideVisible() {
    if (!Input.touchActive || this.portraitGuideDismissed || !this.isPortrait()) return false;
    return this.state === "menu" || this.state === "charSelect";
  }

  updatePortraitGuide() {
    if (!this.portraitGuideVisible()) return;
    if (
      this.guideAttempt &&
      this.guideAttempt.fs === true &&
      this.guideAttempt.lock === true &&
      Date.now() - this.guideAttemptedAt > 2000
    ) {
      this.portraitGuideFallback = true;
    }
    if (!Input.pointer.clicked) return;
    Input.pointer.clicked = false;
    const layout = portraitGuideLayout();
    if (!inRect(layout.button, Input.pointer)) return;
    if (this.portraitGuideFallback) {
      this.portraitGuideDismissed = true;
      this.portraitGuideFallback = false;
    } else {
      this.attemptLandscape();
    }
  }

  attemptLandscape() {
    this.guideAttempt = { fs: null, lock: null };
    this.guideAttemptedAt = Date.now();
    const doc = globalThis.document;
    const el = doc && doc.documentElement;
    let fsP = Promise.resolve(false);
    if (el && typeof el.requestFullscreen === "function") {
      try {
        fsP = Promise.resolve(el.requestFullscreen()).then(() => true, () => false);
      } catch {
        fsP = Promise.resolve(false);
      }
    }
    let lockP = this.lockLandscape();
    lockP = lockP.then((ok) => (ok ? ok : this.lockLandscape()));
    Promise.all([fsP, lockP]).then(([fs, lock]) => {
      this.guideAttempt = { fs, lock };
      if (!fs || !lock) this.portraitGuideFallback = true;
    });
  }

  lockLandscape() {
    const scr = globalThis.screen;
    if (scr && scr.orientation && typeof scr.orientation.lock === "function") {
      try {
        return Promise.resolve(scr.orientation.lock("landscape")).then(
          () => true,
          () => false
        );
      } catch {
        return Promise.resolve(false);
      }
    }
    return Promise.resolve(false);
  }

  relockLandscape() {
    this.lockLandscape();
  }

  maybeShowTouchKeyHint() {
    if (!Input.touchActive || this.touchKeyHintSeen || this.touchKeyHint) return;
    if (this.state !== "playing" && this.state !== "dungeon") return;
    this.touchKeyHint = true;
  }

  updateTouchKeyHint() {
    if (!this.touchKeyHint) return;
    if (!Input.pointer.clicked) return;
    const layout = touchKeyHintLayout();
    if (inRect(layout.button, Input.pointer)) {
      Input.pointer.clicked = false;
      this.touchKeyHint = false;
      this.touchKeyHintSeen = true;
      try {
        localStorage.setItem("cs.touchKeyHintSeen", "1");
      } catch {
        /* storage unavailable */
      }
    }
  }

  computeGestureZone(lx, ly) {
    const p = { x: lx, y: ly };
    if (this.portraitGuideVisible() && inRect(portraitGuideLayout().button, p)) return "option";
    if (this.touchKeyHint && inRect(touchKeyHintLayout().button, p)) return "option";
    if (this.touchCard) {
      const c = touchCardLayout(this.touchCard);
      for (const b of c.buttons) if (inRect(b.rect, p)) return "option";
    }
    if (this.state === "paused") {
      if (this.pauseHomeConfirm) {
        const r = pauseHomeConfirmRects();
        if (inRect(r.yes, p) || inRect(r.no, p)) return "option";
      } else if (hitPause(p)) return "option";
    }
    if (this.state === "cardSelect") {
      for (const r of cardSelectRects()) if (inRect(r, p)) return "option";
    }
    if (this.skillUnequip !== null) {
      const r = skillConfirmRects();
      if (inRect(r.yes, p) || inRect(r.no, p)) return "option";
    }
    if (this.dungeonMode && this.scene) {
      const s = this.scene;
      if (s.skillEquipPrompt && inRect(skillConfirmDialogRect(), p)) return "option";
      if (
        (s.confirmTarget || s.replaceConfirm || s.pickupConfirm) &&
        (inRect(confirmRects.yes, p) || inRect(confirmRects.no, p))
      ) {
        return "option";
      }
      if (s.replacePanel) {
        const rl = replacePanelLayout(s.manager.capBonus());
        if (inRect(rl.abandon, p)) return "option";
        for (const it of rl.items) if (inRect(it, p)) return "option";
      }
      if (s.shop) {
        const sl = shopPanelLayout(s.shop.items.length);
        for (const r of sl.items) if (inRect(r, p)) return "option";
      }
      if (s.isChestInteractive(lx, ly)) return "option";
      const ebr = equipBarRects(s.manager.capBonus());
      const es = hitEquipSlot(ebr, p);
      if (es >= 0 && s.manager.slots.items[es]) return "rightclick";
    }
    const bar = skillBarLayout();
    for (let i = 0; i < bar.slots.length; i++) {
      if (inRect(bar.slots[i], p) && this.skills.slots[i]) return "rightclick";
    }
    if (inRect(bar.active, p)) return "rightclick";
    return null;
  }

  sceneUiBusy() {
    const s = this.scene;
    return !!(s && (s.replacePanel || s.pickupConfirm || s.confirmTarget || s.skillEquipPrompt || s.shop));
  }

  updateDungeon(dt) {
    if (Input.consumeSkillPanel()) {
      this.openSkillPanel();
      return;
    }
    if (Input.consumeEquipPanel() && this.dungeonMode && this.scene && !this.sceneUiBusy()) {
      this.openEquipPanel();
      return;
    }
    if (
      this.dungeonMode &&
      this.scene &&
      !this.sceneUiBusy() &&
      Input.pointer.clicked &&
      inRect(equipPanelButtonHitRect(), Input.pointer)
    ) {
      Input.pointer.clicked = false;
      this.openEquipPanel();
      return;
    }
    if (Input.touchActive && this.scene && !this.sceneUiBusy() && Input.pointer.clicked) {
      const rects = equipBarRects(this.scene.manager.capBonus());
      const slot = hitEquipSlot(rects, Input.pointer);
      if (slot >= 0 && this.scene.manager.slots.items[slot]) {
        Input.pointer.clicked = false;
        this.openTouchCard({ kind: "equipment", equipmentId: this.scene.manager.slots.items[slot], source: "bar" });
      }
    }
    this.fxHitStopCd = Math.max(0, (this.fxHitStopCd || 0) - dt);
    if (this.skillUnequip !== null || this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      this.handleSkillInput();
      this.scene.update(dt);
      return;
    }
    if (!this.scene.introActive) this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt);
    this.hitGlow = Math.max(0, this.hitGlow - dt);
    this.kills = this.scene.campaign.kills;
    if (!this.scene.introActive) this.handleSkillInput();
    this.scene.update(dt);
    if (this.scene.result) {
      this.state = "over";
      this.summons = [];
      if (this.scene) this.scene.summons = [];
      sfx(this.scene.result === "victory" ? "levelup" : "death");
      return;
    }
    if (this.scene.pendingLevels > 0) {
      this.pendingLevels = this.scene.consumePendingLevels();
      this.openCardSelect();
      return;
    }
    if (Input.consumeCancel()) {
      this.state = "paused";
    }
  }

  updateGems(dt) {
    for (const g of this.gems) {
      if (!g.alive) continue;
      if (updateGem(g, dt, this.player)) {
        const ups = addXp(this.player, g.value);
        if (ups > 0) {
          this.pendingLevels += ups;
          const up = this.skills.levelUpExclusive(ups);
          if (up) {
            makeFloater(this.floaters, this.player.x, this.player.y - 60, t("skill.exclusiveUp", { name: t(`skill.${up.skillId}.name`), level: up.level }), {
              color: "#81d4fa",
              size: 16,
              life: 1.6,
            });
            if (up.up) this.announceTalentAdvance(up);
          }
          sfx("levelup");
        }
      }
    }
    compact(this.gems);
    if (this.gems.length > 400) this.gems.splice(0, this.gems.length - 400);
  }

  openCardSelect() {
    this.pendingLevels--;
    this.skills.drawOptions();
    this.state = "cardSelect";
    makeFloater(this.floaterList(), this.player.x, this.player.y - 70, t("floater.levelUp"), {
      color: "#ffd54f",
      size: 26,
      life: 1.5,
      vy: -20,
    });
  }

  updateCardSelect() {
    const digit = Input.consumeDigit();
    if (digit >= 1 && digit <= 3) {
      this.chooseSkill(digit - 1);
      return;
    }
    if (Input.pointer.clicked) {
      const rects = cardSelectRects();
      for (let i = 0; i < 3; i++) {
        if (inRect(rects[i], Input.pointer)) {
          this.chooseSkill(i);
          return;
        }
      }
    }
  }

  showSkillGainFloater(res) {
    const spec = skillGainFloaterSpec(res);
    if (!spec) return;
    makeFloater(this.floaterList(), this.player.x, this.player.y - 40, spec.text, {
      color: spec.color,
      size: 18,
      life: 1.5,
    });
  }

  chooseSkill(i) {
    const skillId = this.skills.options[i];
    if (!skillId) return;
    let res = this.skills.gainSkill(skillId);
    if (res.status === "unknown") return;
    sfx("card");
    if (res.status === "upgradedUnequipped" && res.emptySlot >= 0) {
      this.skills.tryEquip(skillId, res.emptySlot);
      res = { status: "upgraded", skillId, level: res.level };
    }
    if (res.status === "acquired" || res.status === "stored") {
      if (this.dungeonMode && this.scene) this.scene.campaign.recordCard(skillId);
    }
    this.showSkillGainFloater(res);
    if (this.pendingLevels > 0) this.openCardSelect();
    else this.state = this.dungeonMode ? "dungeon" : "playing";
  }

  returnToHome() {
    this.pauseHomeConfirm = false;
    if (this.scene) {
      const fr = this.scene.campaign.floorRun;
      if (fr) fr.cleanupFloor();
      this.scene = null;
    }
    this.dungeonMode = false;
    this.resetRun();
    this.state = "menu";
  }

  updatePaused() {
    if (this.pauseHomeConfirm) {
      if (Input.consumeConfirm()) {
        this.returnToHome();
        return;
      }
      if (Input.consumeCancel()) {
        this.pauseHomeConfirm = false;
        return;
      }
      const rects = pauseHomeConfirmRects();
      if (Input.pointer.clicked) {
        Input.pointer.clicked = false;
        if (inRect(rects.yes, Input.pointer)) this.returnToHome();
        else if (inRect(rects.no, Input.pointer)) this.pauseHomeConfirm = false;
      }
      return;
    }
    if (this.dungeonMode && this.scene) {
      const action = routePauseAction(Input);
      if (action === "resume") {
        this.state = "dungeon";
        return;
      }
      if (action === "restart") {
        this.startDungeon();
        return;
      }
      if (action === "settings") {
        this.settingsOpen = true;
        return;
      }
      if (action === "home") {
        this.pauseHomeConfirm = true;
      }
      return;
    }
    if (Input.pointer.clicked && inRect(uiRects.settingsPause, Input.pointer)) {
      this.settingsOpen = true;
      return;
    }
    if (Input.pointer.clicked && inRect(uiRects.pauseMenu, Input.pointer)) {
      this.pauseHomeConfirm = true;
      return;
    }
    if (Input.consumeCancel() || Input.consumeConfirm()) {
      this.state = "playing";
      return;
    }
    if (Input.pointer.clicked) {
      if (inRect(uiRects.resume, Input.pointer)) {
        this.state = "playing";
        return;
      }
    }
  }

  updateOver() {
    if (this.dungeonMode && this.scene) {
      const action = routeSettlementAction(Input);
      if (action === "restart") {
        this.startDungeon();
        return;
      }
      if (Input.consumeCancel()) this.state = "menu";
      return;
    }
    if (Input.consumeConfirm()) {
      this.startRun();
      return;
    }
    if (Input.pointer.clicked) {
      if (inRect(uiRects.retry, Input.pointer)) {
        this.startRun();
        return;
      }
      if (inRect(uiRects.overMenu, Input.pointer)) this.state = "menu";
    }
  }

  render(ctx) {
    this.renderBase(ctx);
    if (this.settingsOpen) drawSettings(ctx, this);
  }

  renderBase(ctx) {
    if (this.state === "charSelect") {
      drawCharSelect(ctx);
      return;
    }
    if (this.state === "menu") {
      drawMenu(ctx, this);
      return;
    }
    if (this.dungeonMode && this.scene) {
      if (this.state === "over") {
        if (this.scene.result === "victory") drawVictoryScreen(ctx, this.scene.campaign);
        else drawFailureScreen(ctx, this.scene.campaign);
        return;
      }
      this.scene.render(ctx);
      drawHud(ctx, this);
      if (this.scene.introActive) this.scene.drawBossIntro(ctx);
      if (Input.debugMove && !Input.touchActive) this.drawMoveDebug(ctx);
      if (this.state === "cardSelect") drawCardSelect(ctx, this);
      else if (this.state === "skillPanel") drawSkillPanel(ctx, this.skills, this.skillPanelUi());
      else if (this.state === "equipPanel") drawEquipPanel(ctx, this.scene.manager, { confirmId: this.equipPanelConfirm });
      else if (this.state === "paused") drawPausePanel(ctx, this.scene.campaign, this.skills);
      this.drawTalentBanner(ctx);
      if (this.pauseHomeConfirm) drawPauseHomeConfirm(ctx);
      if (this.touchCard) drawTouchCard(ctx, this, this.touchCard);
      return;
    }
    this.drawWorld(ctx);
    drawHud(ctx, this);
    if (Input.debugMove && !Input.touchActive) this.drawMoveDebug(ctx);
    if (this.state === "cardSelect") drawCardSelect(ctx, this);
    else if (this.state === "skillPanel") drawSkillPanel(ctx, this.skills, this.skillPanelUi());
    else if (this.state === "paused") drawPause(ctx, this.skills);
    else if (this.state === "over") drawResult(ctx, this);
    this.drawTalentBanner(ctx);
    if (this.pauseHomeConfirm) drawPauseHomeConfirm(ctx);
    if (this.touchCard) drawTouchCard(ctx, this, this.touchCard);
  }

  drawWorld(ctx) {
    const cam = this.camera;
    const sh = shakeOffset(this.shake, this.shakeMag);
    cam.x += sh.x;
    cam.y += sh.y;
    const gs = 120;
    const left = cam.x - VIEW_W / 2;
    const right = cam.x + VIEW_W / 2;
    const top = cam.y - VIEW_H / 2;
    const bottom = cam.y + VIEW_H / 2;
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.floor(left / gs) * gs; x <= right; x += gs) {
      ctx.moveTo(cam.sx(x), 0);
      ctx.lineTo(cam.sx(x), VIEW_H);
    }
    for (let y = Math.floor(top / gs) * gs; y <= bottom; y += gs) {
      ctx.moveTo(0, cam.sy(y));
      ctx.lineTo(VIEW_W, cam.sy(y));
    }
    ctx.stroke();

    drawGems(ctx, this.gems, cam);
    drawZones(ctx, this.zones, cam, this.elapsed);
    for (const e of this.enemies) e.draw(ctx, cam);
    for (const s of this.summons) drawSummon(ctx, s, cam, this.elapsed);
    drawProjectiles(ctx, this.projectiles, cam);
    this.player.draw(ctx, cam);
    drawEffects(ctx, this.effects, cam);
    drawParticles(ctx, this.particles, cam);
    drawFloaters(ctx, this.floaters, cam);
    cam.x -= sh.x;
    cam.y -= sh.y;
  }
}
