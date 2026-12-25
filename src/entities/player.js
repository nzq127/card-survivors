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
      critChance: ch ? ch.stats.crit : 0,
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
    this.invuln = Math.max(0, this.invuln - dt);
    this.updateHitFeedback(dt);
  }

  draw(ctx, cam) {
    const a = PLAYER_ART;
    const x = cam.sx(this.x);
    const y = cam.sy(this.y);
    ctx.globalAlpha = this.invuln > 0 && Math.floor(this.invuln * 12) % 2 === 0 ? 0.35 : 1;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(x, y + this.radius * 0.8, a.shadowR, a.shadowR * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    const dir = Math.cos(this.facing) < 0 ? -1 : 1;
    const swing = this.moving ? Math.sin(this.walkPhase) * 3 : 0;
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
    const atk = this.attackAnim > 0 ? 1 - this.attackAnim / a.attackTime : 0;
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
    if (atk > 0) {
      ctx.globalAlpha *= 0.5 * (1 - atk);
      ctx.strokeStyle = a.weaponHi;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, a.weaponLen + 4, wa - 0.7, wa + 0.7);
      ctx.stroke();
      ctx.globalAlpha = this.invuln > 0 && Math.floor(this.invuln * 12) % 2 === 0 ? 0.35 : 1;
    }
    ctx.globalAlpha = 1;
  }
}