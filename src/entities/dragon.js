import { DRAGON_CONFIG } from "../config.js";

export const DRAGON_POSES = ["hover", "charge", "windup", "downed", "wake", "death"];

const ANATOMY_DEFAULTS = {
  neckLen: 0.95,
  tailLen: 1.55,
  bodyWidth: 0.42,
  wingFingers: 3,
  hornLen: 0.5,
  snoutLen: 0.5,
  spikeCount: 6,
  clawLen: 0.18,
  wingShape: "wide",
};

export function dragonAnatomy(dragonId) {
  const d = DRAGON_CONFIG[dragonId] || DRAGON_CONFIG.ember;
  return {
    colors: d.colors,
    visual: Object.assign({}, ANATOMY_DEFAULTS, d.visual),
  };
}

function poseParams(pose, time, wakeK) {
  switch (pose) {
    case "charge":
      return { flap: 0.16, pitch: 0.16, headRaise: -0.08, legSpread: 1.25, glow: 0.55, squash: 1 };
    case "windup":
      return { flap: 0.9, pitch: -0.1, headRaise: 0.55, legSpread: 0.85, glow: 1, squash: 1 };
    case "downed":
      return { flap: -0.5, pitch: Math.PI, headRaise: -0.35, legSpread: 0.5, glow: 0, squash: 1 };
    case "wake": {
      const k = Math.max(0, Math.min(1, wakeK));
      return {
        flap: 0.25 + 0.5 * k,
        pitch: Math.PI * (1 - k),
        headRaise: 0.15 * k,
        legSpread: 0.7 + 0.4 * k,
        glow: 0.3 * k,
        squash: 1,
      };
    }
    case "death":
      return { flap: -0.25, pitch: Math.PI * 0.5, headRaise: -0.5, legSpread: 0.4, glow: 0, squash: 0.55 };
    default:
      return {
        flap: 0.28 + 0.24 * Math.sin(time * 3.2),
        pitch: 0,
        headRaise: 0.06 * Math.sin(time * 2.1),
        legSpread: 1,
        glow: 0.3,
        squash: 1,
      };
  }
}

function drawTail(ctx, BL, v, colors, time) {
  const len = BL * v.tailLen;
  const wig = Math.sin(time * 2.6) * BL * 0.12;
  ctx.strokeStyle = colors.body;
  ctx.lineCap = "round";
  ctx.lineWidth = BL * 0.16;
  ctx.beginPath();
  ctx.moveTo(-BL * 0.5, 0);
  ctx.quadraticCurveTo(-BL * 0.9, wig, -BL * 1.2, wig * 0.6);
  ctx.stroke();
  ctx.lineWidth = BL * 0.08;
  ctx.beginPath();
  ctx.moveTo(-BL * 1.2, wig * 0.6);
  ctx.quadraticCurveTo(-BL * 1.5, -wig * 0.8, -len, -wig * 0.3);
  ctx.stroke();
  ctx.fillStyle = colors.accent;
  ctx.beginPath();
  ctx.moveTo(-len, -wig * 0.3);
  ctx.lineTo(-len - BL * 0.24, -wig * 0.3 - BL * 0.17);
  ctx.lineTo(-len - BL * 0.18, -wig * 0.3 + BL * 0.15);
  ctx.closePath();
  ctx.fill();
}

function drawWings(ctx, BL, wingSpan, v, colors, pp) {
  const spread = 0.5 + pp.flap * 0.55;
  const fingers = v.wingFingers;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * pp.flap * 0.3);
    const rx = BL * 0.08;
    const ry = side * BL * 0.14;
    const ex = -BL * 0.3;
    const ey = side * wingSpan * 0.4 * spread;
    const tipX = ex - BL * 0.6;
    const tipY = side * wingSpan * 0.66 * spread;
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = colors.accent;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.quadraticCurveTo(ex - BL * 0.25, side * wingSpan * 0.28 * spread, tipX, tipY);
    for (let i = fingers - 1; i >= 1; i--) {
      const k = i / fingers;
      ctx.lineTo(tipX + BL * 0.5 * k, side * wingSpan * (0.66 - 0.34 * k) * spread);
    }
    ctx.quadraticCurveTo(ex + BL * 0.3, side * wingSpan * 0.18 * spread, rx + BL * 0.14, ry);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = colors.body;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    for (let i = 0; i < fingers; i++) {
      const k = i / fingers;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(tipX + BL * 0.5 * k, side * wingSpan * (0.66 - 0.34 * k) * spread);
      ctx.stroke();
    }
    if (v.wingShape === "slender") {
      ctx.fillStyle = "#e1f5fe";
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - BL * 0.18, tipY + side * BL * 0.1);
      ctx.lineTo(tipX + BL * 0.06, tipY - side * BL * 0.04);
      ctx.closePath();
      ctx.fill();
    } else if (v.wingShape === "torn") {
      ctx.fillStyle = "rgba(12,6,20,0.75)";
      for (let i = 0; i < 3; i++) {
        const k = 0.3 + i * 0.25;
        const nx = tipX + BL * 0.55 * k;
        const ny = side * wingSpan * (0.66 - 0.3 * k) * spread;
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(nx + BL * 0.1, ny - side * BL * 0.12);
        ctx.lineTo(nx + BL * 0.16, ny + side * BL * 0.04);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawBody(ctx, BL, v, colors) {
  ctx.fillStyle = colors.body;
  ctx.beginPath();
  ctx.ellipse(0, 0, BL * 0.55, BL * v.bodyWidth * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = colors.accent;
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.65;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * BL * 0.17, -BL * v.bodyWidth * 0.32);
    ctx.lineTo(i * BL * 0.17, BL * v.bodyWidth * 0.32);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawSpikes(ctx, BL, v, colors) {
  const n = v.spikeCount;
  const baseY = -BL * v.bodyWidth * 0.5;
  ctx.fillStyle = colors.accent;
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) : 0;
    const x0 = BL * 0.42 - k * BL * 1.05;
    const h = BL * (0.15 - 0.08 * k);
    ctx.beginPath();
    ctx.moveTo(x0, baseY + 2);
    ctx.lineTo(x0 + BL * 0.05, baseY - h);
    ctx.lineTo(x0 + BL * 0.1, baseY + 2);
    ctx.closePath();
    ctx.fill();
  }
}

function drawLegs(ctx, BL, v, colors, pp) {
  const spread = pp.legSpread;
  const claw = BL * v.clawLen * 0.55;
  const legs = [
    [BL * 0.3, -1],
    [BL * 0.3, 1],
    [-BL * 0.32, -1],
    [-BL * 0.32, 1],
  ];
  for (const [lx, side] of legs) {
    const kneeX = lx - BL * 0.07;
    const kneeY = side * BL * (0.2 + 0.12 * spread);
    ctx.strokeStyle = colors.body;
    ctx.lineWidth = BL * 0.09;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lx, side * BL * 0.1);
    ctx.lineTo(kneeX, kneeY);
    ctx.stroke();
    ctx.strokeStyle = "#eceff1";
    ctx.lineWidth = 1.8;
    for (let c = -1; c <= 1; c++) {
      ctx.beginPath();
      ctx.moveTo(kneeX, kneeY);
      ctx.lineTo(kneeX - claw * 0.5 + c * claw * 0.4, kneeY + side * claw);
      ctx.stroke();
    }
  }
}

function drawNeckHead(ctx, BL, v, colors, pp, time, glow) {
  const neckLen = BL * v.neckLen * 0.62;
  ctx.save();
  ctx.translate(BL * 0.45, 0);
  ctx.rotate(-(pp.headRaise || 0));
  ctx.strokeStyle = colors.body;
  ctx.lineWidth = BL * 0.15;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(neckLen * 0.5, -BL * 0.07, neckLen, -BL * 0.03);
  ctx.stroke();
  ctx.translate(neckLen, -BL * 0.03);
  ctx.fillStyle = colors.body;
  ctx.beginPath();
  ctx.ellipse(0, 0, BL * 0.16, BL * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  const snout = BL * v.snoutLen * 0.45;
  ctx.beginPath();
  ctx.moveTo(BL * 0.06, -BL * 0.08);
  ctx.lineTo(snout + BL * 0.14, -BL * 0.03);
  ctx.lineTo(snout + BL * 0.14, BL * 0.05);
  ctx.lineTo(BL * 0.06, BL * 0.09);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = colors.accent;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(BL * 0.08, BL * 0.02);
  ctx.lineTo(snout + BL * 0.12, BL * 0.03);
  ctx.stroke();
  const horn = BL * v.hornLen * 0.55;
  ctx.strokeStyle = "#eceff1";
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-BL * 0.05, -BL * 0.1);
  ctx.quadraticCurveTo(-BL * 0.18, -BL * 0.18, -BL * 0.08 - horn, -BL * 0.22 - horn * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-BL * 0.05, BL * 0.1);
  ctx.quadraticCurveTo(-BL * 0.18, BL * 0.18, -BL * 0.08 - horn, BL * 0.22 + horn * 0.5);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(BL * 0.03, -BL * 0.05, BL * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(BL * 0.03, BL * 0.05, BL * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#263238";
  ctx.beginPath();
  ctx.arc(BL * 0.04, -BL * 0.05, BL * 0.016, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(BL * 0.04, BL * 0.05, BL * 0.016, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#37474f";
  ctx.beginPath();
  ctx.arc(snout + BL * 0.1, -BL * 0.015, BL * 0.013, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(snout + BL * 0.1, BL * 0.015, BL * 0.013, 0, Math.PI * 2);
  ctx.fill();
  if (glow > 0.05) {
    const pulse = 0.7 + 0.3 * Math.sin(time * 7);
    ctx.globalAlpha = 0.45 * glow * pulse;
    ctx.fillStyle = colors.telegraph || colors.accent;
    ctx.beginPath();
    ctx.arc(snout + BL * 0.16, 0, BL * 0.09 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.28 * glow;
    ctx.beginPath();
    ctx.arc(snout + BL * 0.22, 0, BL * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawExtras(ctx, BL, v, colors, time) {
  if (v.extras === "sparks") {
    ctx.fillStyle = "#ffab40";
    for (let i = 0; i < 5; i++) {
      const a = time * 2 + i * 1.3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * BL * 0.85, Math.sin(a) * BL * 0.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (v.extras === "frost") {
    ctx.strokeStyle = "rgba(225,245,254,0.7)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const a = time * 1.5 + i * 2.1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * BL * 0.75, Math.sin(a) * BL * 0.5);
      ctx.lineTo(Math.cos(a + 0.5) * BL * 0.95, Math.sin(a + 0.5) * BL * 0.62);
      ctx.lineTo(Math.cos(a + 0.9) * BL * 0.8, Math.sin(a + 0.9) * BL * 0.52);
      ctx.stroke();
    }
  } else if (v.extras === "shadow") {
    ctx.fillStyle = "rgba(30,15,45,0.45)";
    ctx.beginPath();
    ctx.ellipse(-BL * 1.05, 0, BL * 0.7, BL * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-BL * 0.2, 0, BL * 0.9, BL * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawDragon(ctx, opts) {
  const { dragonId = "ember", x = 0, y = 0, facing = 0, time = 0, pose = "hover", wakeK = 1 } = opts || {};
  const { colors, visual: v } = dragonAnatomy(dragonId);
  const pp = poseParams(pose, time, wakeK);
  const s = v.scale || 1;
  const BL = (v.bodyLen || 74) * s;
  const wingSpan = (v.wingSpan || 170) * s;
  const glow = (pp.glow || 0) * (0.6 + 0.4 * Math.sin(time * 6));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(facing + (pp.pitch || 0));
  if (pp.squash && pp.squash !== 1) ctx.scale(1, pp.squash);
  drawTail(ctx, BL, v, colors, time);
  drawWings(ctx, BL, wingSpan, v, colors, pp);
  drawBody(ctx, BL, v, colors);
  drawSpikes(ctx, BL, v, colors);
  drawLegs(ctx, BL, v, colors, pp);
  drawNeckHead(ctx, BL, v, colors, pp, time, glow);
  drawExtras(ctx, BL, v, colors, time);
  ctx.restore();
}