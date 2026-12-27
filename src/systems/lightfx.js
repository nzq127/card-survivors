import { VIEW_W, VIEW_H, FONT, LIGHT_CONFIG } from "../config.js";
import { t } from "../data/zh-CN.js";

export class LightFx {
  constructor(opts = {}) {
    this.rng = opts.rng ?? Math.random;
    this.notifications = [];
    this.queue = [];
    this.chatLines = [];
    this.chatCollapsed = opts.collapsed ?? false;
    this.recent = [];
    this.time = 0;
  }

  notify(text, opts = {}) {
    const life = opts.life || LIGHT_CONFIG.notify.barLife;
    const item = { text, color: opts.color || "#ffd54f", life, maxLife: life };
    if (this.notifications.length < LIGHT_CONFIG.notify.maxVisible) {
      this.notifications.push(item);
    } else if (this.queue.length < LIGHT_CONFIG.notify.queueCap) {
      this.queue.push(item);
    }
  }

  say(text) {
    if (!text) return false;
    if (this.recent.includes(text)) return false;
    this.chatLines.push({ text });
    if (this.chatLines.length > LIGHT_CONFIG.chat.maxLines) this.chatLines.shift();
    this.recent.push(text);
    while (this.recent.length > LIGHT_CONFIG.chat.noRepeatWindow) this.recent.shift();
    return true;
  }

  pickFrom(list) {
    if (!list || list.length === 0) return null;
    return list[Math.floor(this.rng() * list.length)];
  }

  toggleChat() {
    this.chatCollapsed = !this.chatCollapsed;
  }

  chatToggleHit(x, y) {
    const c = LIGHT_CONFIG.chat;
    if (this.chatCollapsed) {
      const iconY = VIEW_H - 16 - c.iconSize;
      return x >= c.x && x <= c.x + c.iconSize && y >= iconY && y <= iconY + c.iconSize;
    }
    const lines = this.chatLines.slice(-c.maxLines);
    const h = c.padY * 2 + 16 + Math.max(1, lines.length) * c.lineH;
    const y0 = VIEW_H - 16 - h;
    const btn = { x: c.x + c.w - 20, y: y0 + 4, w: 16, h: 16 };
    return x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h;
  }

  update(dt) {
    this.time += dt;
    for (let i = this.notifications.length - 1; i >= 0; i--) {
      const n = this.notifications[i];
      n.life -= dt;
      if (n.life <= 0) {
        this.notifications.splice(i, 1);
        if (this.queue.length) this.notifications.push(this.queue.shift());
      }
    }
  }

  draw(ctx) {
    this.drawNotifications(ctx);
    this.drawChat(ctx);
  }

  drawNotifications(ctx) {
    const c = LIGHT_CONFIG.notify;
    for (let i = 0; i < this.notifications.length; i++) {
      const n = this.notifications[i];
      const k = n.life / n.maxLife;
      const alpha = k > 0.85 ? (1 - k) / 0.15 : k < 0.25 ? k / 0.25 : 1;
      const y = c.barY0 + i * (c.barH + c.barGap);
      const x = (VIEW_W - c.barW) / 2;
      ctx.globalAlpha = 0.85 * alpha;
      ctx.fillStyle = "rgba(10,14,20,0.72)";
      ctx.fillRect(x, y, c.barW, c.barH);
      ctx.strokeStyle = n.color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, c.barW, c.barH);
      ctx.fillStyle = n.color;
      ctx.font = `13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(n.text, VIEW_W / 2, y + c.barH / 2, c.barW - 16);
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }
  }

  drawChat(ctx) {
    const c = LIGHT_CONFIG.chat;
    const iconY = VIEW_H - 16 - c.iconSize;
    if (this.chatCollapsed) {
      ctx.fillStyle = "rgba(10,14,20,0.6)";
      ctx.fillRect(c.x, iconY, c.iconSize, c.iconSize);
      ctx.strokeStyle = "rgba(96,125,139,0.7)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(c.x, iconY, c.iconSize, c.iconSize);
      this.drawBubbleIcon(ctx, c.x + c.iconSize / 2, iconY + c.iconSize / 2, 9, "#90a4ae");
      return;
    }
    const lines = this.chatLines.slice(-c.maxLines);
    const shown = Math.max(1, lines.length);
    const h = c.padY * 2 + 16 + shown * c.lineH;
    const y = VIEW_H - 16 - h;
    ctx.fillStyle = "rgba(10,14,20,0.55)";
    ctx.fillRect(c.x, y, c.w, h);
    ctx.strokeStyle = "rgba(96,125,139,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(c.x, y, c.w, h);
    this.drawBubbleIcon(ctx, c.x + 12, y + 12, 7, "#78909c");
    ctx.fillStyle = "#78909c";
    ctx.font = `11px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(t("chat.title"), c.x + 24, y + 12);
    ctx.strokeStyle = "rgba(96,125,139,0.8)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(c.x + c.w - 16, y + 8);
    ctx.lineTo(c.x + c.w - 8, y + 16);
    ctx.moveTo(c.x + c.w - 8, y + 8);
    ctx.lineTo(c.x + c.w - 16, y + 16);
    ctx.stroke();
    ctx.fillStyle = "#b0bec5";
    ctx.font = `12px ${FONT}`;
    ctx.textBaseline = "top";
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i].text, c.x + 6, y + c.padY + 16 + i * c.lineH, c.w - 12);
    }
  }

  drawBubbleIcon(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.15, r, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy + r * 0.4);
    ctx.lineTo(cx - r * 0.1, cy + r * 0.4);
    ctx.lineTo(cx - r * 0.45, cy + r * 0.85);
    ctx.closePath();
    ctx.fill();
  }
}