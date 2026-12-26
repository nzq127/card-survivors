import { PLAYER, HP_FEEDBACK, PLAYER_ART, CHARACTERS, SKILL_CONFIG, xpNeed } from "../config.js";

export class Player {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.radius = PLAYER.radius;
    this.level = 1;
    this.xp = 0;
    this.xpNeed = xpNeed(1);
    this.hp = PLAYER.maxHp;
    this.hpTrail = this.hp;
    this.hpFlash = 0;
    this.invuln = 0;
    this.facing = 0;
    this.walkPhase = 0;
    this.moving = false;
    this.attackAnim = 0;
    this.characterId = null;
    this.charSkillCd = 0;
    this.bloodBattle = null;
    this.summonLock = null;
    this.summonUsesLeft = 2;
    this.animTime = 0;
    this.weapons = [];
    this.stacks = {};
    this.skillStats = {};
    this.equipSlotBonus = 0;
    this.stats = {};
    this.recompute();
    this.hp = this.stats.maxHp;
  }

  recompute() {
    const ss = this.skillStats || {};
    const ch = this.characterId ? CHARACTERS[this.characterId] : null;
    const baseHp = ch ? ch.stats.maxHp : PLAYER.maxHp;
    const baseSpeed = ch ? ch.stats.speed : PLAYER.speed;
    const charDmgMul = ch ? ch.stats.dmgMul : 1;
    let maxHp = baseHp + (ss.maxHpFlat || 0);
    if (ss.maxHpPct) maxHp *= 1 + ss.maxHpPct / 100;
    this.stats = {
      speed: baseSpeed * (1 + (ss.speedPct || 0) / 100),
      maxHp,
      magnet: PLAYER.magnet + (ss.magnetFlat || 0),
      cdMul: 1,
      dmgMul: charDmgMul * (1 + (ss.dmgPct || 0) / 100),
      critChance: (ch ? ch.stats.crit : 0) + (ss.critRate || 0),
      xpMul: 1 + (ss.xpPct || 0) / 100,
      summonDmgMul: 1 + (ss.summonDmgPct || 0) / 100,
      summonSpeedMul: 1 + (ss.summonSpeedPct || 0) / 100,
      atkSpeedMul: 1 + (ss.attackSpeedPct || 0) / 100,
      armorSlots: ch ? ch.stats.armorSlots : 6,
      skillSlots: SKILL_CONFIG.slotCount,
    };
    this.hp = Math.min(this.hp, this.stats.maxHp);
    this.hpTrail = Math.min(this.hpTrail, this.stats.maxHp);
  }

  heal(v) {
    this.hp = Math.min(this.stats.maxHp, this.hp + v);
    if (this.hpTrail < this.hp) this.hpTrail = this.hp;
  }

  applyDamage(amount) {
    const applied = Math.max(0, amount);
    this.hp = Math.max(0, this.hp - applied);
    this.hpFlash = HP_FEEDBACK.flashTime;
    return applied;
  }

  updateHitFeedback(dt) {
    this.hpFlash = Math.max(0, this.hpFlash - dt);
    if (this.hpTrail > this.hp) {
      const step = (this.stats.maxHp / HP_FEEDBACK.trailTime) * dt;
      this.hpTrail = Math.max(this.hp, this.hpTrail - step);
    } else {
      this.hpTrail = this.hp;
    }
  }

  applyJump(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  update(dt, move) {
    if (move.x || move.y) {
      this.x += move.x * this.stats.speed * dt;
      this.y += move.y * this.stats.speed * dt;
      this.facing = Math.atan2(move.y, move.x);
      this.moving = true;
      this.walkPhase += dt * PLAYER_ART.walkSpeed;
    } else {
      this.moving = false;
    }
    this.attackAnim = Math.max(0, this.attackAnim - dt);
    this.animTime += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.updateHitFeedback(dt);
  }

  draw(ctx, cam) {
    const a = PLAYER_ART;
    const x = cam.sx(this.x);
    const y = cam.sy(this.y);
    const alpha = this.invuln > 0 && Math.floor(this.invuln * 12) % 2 === 0 ? 0.35 : 1;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(x, y + this.radius * 0.8, a.shadowR, a.shadowR * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    const ch = this.characterId ? CHARACTERS[this.characterId] : null;
    const model = ch ? ch.model : null;
    const dir = Math.cos(this.facing) < 0 ? -1 : 1;
    const swing = this.moving ? Math.sin(this.walkPhase) * 3 : 0;
    const atkTime = model ? model.anim.attack : a.attackTime;
    const atk = this.attackAnim > 0 ? 1 - this.attackAnim / atkTime : 0;
    const idle = Math.sin(this.animTime * (model ? model.anim.idle : 2));
    if (!model) {
      ctx.fillStyle = a.legColor;
      ctx.fillRect(x - 5 + swing, y + 2, a.legW, a.legH);
      ctx.fillRect(x + 1 - swing, y + 2, a.legW, a.legH);
      ctx.fillStyle = a.bodyColor;
      ctx.fillRect(x - a.bodyW / 2, y - 8, a.bodyW, a.bodyH);
      ctx.fillStyle = a.bodyHi;
      ctx.fillRect(x - a.bodyW / 2, y - 8, a.bodyW, 4);
      ctx.fillStyle = a.armColor;
      ctx.fillRect(x - a.bodyW / 2 - a.armW + 1, y - 6, a.armW, a.armH);
      ctx.fillRect(x + a.bodyW / 2 - 1, y - 6, a.armW, a.armH);
      ctx.fillStyle = a.headColor;
      ctx.beginPath();
      ctx.arc(x, y - 15, a.headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = a.headHi;
      ctx.beginPath();
      ctx.arc(x - dir * 2, y - 17, a.headR * 0.45, 0, Math.PI * 2);
      ctx.fill();
      const wa = this.facing + (atk > 0 ? (atk - 0.5) * 1.8 * dir : 0);
      const hx = x + dir * 7;
      const hy = y - 4;
      ctx.strokeStyle = atk > 0.4 ? a.weaponHi : a.weaponColor;
      ctx.lineWidth = atk > 0.4 ? 4 : 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + Math.cos(wa) * a.weaponLen, hy + Math.sin(wa) * a.weaponLen);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }
    const pal = model.palette;
    if (this.characterId === "mage") {
      const sway = idle * 1.5;
      ctx.fillStyle = pal.main;
      ctx.beginPath();
      ctx.moveTo(x - 5, y - 4);
      ctx.lineTo(x + 5, y - 4);
      ctx.lineTo(x + 8, y + 10);
      ctx.lineTo(x - 8, y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pal.dark;
      ctx.fillRect(x - 5, y - 4, 10, 3);
      ctx.fillStyle = pal.skin;
      ctx.beginPath();
      ctx.arc(x + sway * 0.3, y - 10, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.dark;
      ctx.beginPath();
      ctx.moveTo(x - 7 + sway * 0.3, y - 12);
      ctx.lineTo(x + 7 + sway * 0.3, y - 12);
      ctx.lineTo(x + dir * 2 + sway * 0.3, y - 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x - 8 + sway * 0.3, y - 13, 16, 2);
      const reach = 6 + (atk > 0 ? atk * 6 : 0);
      ctx.strokeStyle = "#8d6e63";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + dir * 6, y + 6);
      ctx.lineTo(x + dir * (6 + reach), y - 14);
      ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(x + dir * (6 + reach), y - 16, 3.5 + (atk > 0 ? 1.5 * atk : 0), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = alpha * 0.8;
      ctx.beginPath();
      ctx.arc(x + dir * (6 + reach) - 1, y - 17, 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
    } else if (this.characterId === "warrior") {
      const lean = atk > 0 ? atk * 3 * dir : 0;
      ctx.fillStyle = pal.dark;
      ctx.fillRect(x - 5 + swing, y + 8, 4, 6);
      ctx.fillRect(x + 1 - swing, y + 8, 4, 6);
      ctx.fillStyle = pal.main;
      ctx.fillRect(x - 8 + lean, y - 6, 16, 14);
      ctx.fillStyle = pal.accent;
      ctx.fillRect(x - 8 + lean, y - 6, 16, 3);
      ctx.fillStyle = pal.dark;
      ctx.fillRect(x - 11 + lean, y - 7, 5, 6);
      ctx.fillRect(x + 6 + lean, y - 7, 5, 6);
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(x + lean, y - 11, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.dark;
      ctx.fillRect(x - 5 + lean, y - 13, 10, 3);
      const wa = this.facing + (atk > 0 ? (atk - 0.5) * 2.2 * dir : 0.6);
      const bx = x + dir * 8 + lean;
      const by = y;
      ctx.strokeStyle = atk > 0.4 ? "#ffffff" : pal.accent;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(wa) * 18, by + Math.sin(wa) * 18);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(bx + Math.cos(wa) * 18, by + Math.sin(wa) * 18, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = pal.dark;
      ctx.beginPath();
      ctx.moveTo(x - dir * 4, y - 6);
      ctx.lineTo(x - dir * 10, y + 10);
      ctx.lineTo(x - dir * 2, y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pal.main;
      ctx.fillRect(x - 4, y - 6, 8, 12);
      ctx.fillStyle = pal.dark;
      ctx.fillRect(x - 3 + swing, y + 6, 3, 6);
      ctx.fillRect(x - swing, y + 6, 3, 6);
      ctx.fillStyle = pal.skin;
      ctx.beginPath();
      ctx.arc(x, y - 11, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 5, y - 12);
      ctx.lineTo(x - 8, y - 16);
      ctx.lineTo(x - 4, y - 14);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 5, y - 12);
      ctx.lineTo(x + 8, y - 16);
      ctx.lineTo(x + 4, y - 14);
      ctx.closePath();
      ctx.fill();
      const pull = atk > 0 ? atk * 4 : 0;
      const a0 = dir > 0 ? -1.2 : Math.PI - 1.2;
      const a1 = dir > 0 ? 1.2 : Math.PI + 1.2;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + dir * 8, y - 2, 8, a0, a1);
      ctx.stroke();
      ctx.strokeStyle = "#eceff1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + dir * 8 + Math.cos(a0) * 8, y - 2 + Math.sin(a0) * 8);
      ctx.lineTo(x + dir * 8 - dir * pull, y - 2);
      ctx.lineTo(x + dir * 8 + Math.cos(a1) * 8, y - 2 + Math.sin(a1) * 8);
      ctx.stroke();
      if (atk > 0) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + dir * 8 - dir * pull, y - 2);
        ctx.lineTo(x + dir * 20, y - 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}