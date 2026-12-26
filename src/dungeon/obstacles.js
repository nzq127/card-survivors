import { OBSTACLE_CONFIG } from "../config.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function obstacleRect(o) {
  return { x: o.x - o.w / 2, y: o.y - o.h / 2, w: o.w, h: o.h };
}

export function circleRectHit(cx, cy, r, rect) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

export function segmentRectHit(x1, y1, x2, y2, rect) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tmin = 0;
  let tmax = 1;
  const axes = [
    [-dx, x1 - rect.x],
    [dx, rect.x + rect.w - x1],
    [-dy, y1 - rect.y],
    [dy, rect.y + rect.h - y1],
  ];
  for (const [p, q] of axes) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > tmax) return false;
        if (t > tmin) tmin = t;
      } else {
        if (t < tmin) return false;
        if (t < tmax) tmax = t;
      }
    }
  }
  return true;
}

export function pointBlockedByObstacle(obstacles, x, y, r) {
  for (const o of obstacles) {
    if (!o.alive || o.kind === "semi") continue;
    if (circleRectHit(x, y, r, obstacleRect(o))) return true;
  }
  return false;
}

export function obstacleAt(room, x, y, r) {
  const obstacles = (room && room.obstacles) || [];
  for (const o of obstacles) {
    if (!o.alive || o.kind === "semi") continue;
    if (circleRectHit(x, y, r, obstacleRect(o))) return o;
  }
  return null;
}

export function slowFactorAt(room, x, y, r) {
  const obstacles = (room && room.obstacles) || [];
  for (const o of obstacles) {
    if (!o.alive || o.kind !== "semi") continue;
    if (circleRectHit(x, y, r, obstacleRect(o))) return OBSTACLE_CONFIG.semiSlow;
  }
  return 1;
}

export function pushOutCircleRect(cx, cy, r, rect) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx;
  const dy = cy - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 > 0) {
    const d = Math.sqrt(d2);
    const k = (r - d) / d;
    return { x: dx * k, y: dy * k };
  }
  const left = cx - rect.x;
  const right = rect.x + rect.w - cx;
  const top = cy - rect.y;
  const bottom = rect.y + rect.h - cy;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: -(r + left), y: 0 };
  if (m === right) return { x: r + right, y: 0 };
  if (m === top) return { x: 0, y: -(r + top) };
  return { x: 0, y: r + bottom };
}

export function rollObstacleType(themeCfg, rng) {
  const entries = Object.entries(themeCfg.weights);
  let total = 0;
  for (const [, w] of entries) total += w;
  let v = rng() * total;
  for (const [k, w] of entries) {
    v -= w;
    if (v < 0) return k;
  }
  return entries[entries.length - 1][0];
}

function rectsOverlap(a, b, pad) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

export function doorApproachRect(room) {
  const d = room.door;
  return { x: d.x - 80, y: d.y - 28, w: d.w + 80, h: d.h + 56 };
}

export function checkConnectivity(room, obstacles, keyPoints) {
  const cell = OBSTACLE_CONFIG.cell;
  const f = room.floor;
  const cols = Math.max(1, Math.ceil(f.w / cell));
  const rows = Math.max(1, Math.ceil(f.h / cell));
  const physical = obstacles.filter((o) => o.alive && o.kind !== "semi");
  const cellBlocked = (ci, cj) => {
    const px = f.x + ci * cell + cell / 2;
    const py = f.y + cj * cell + cell / 2;
    for (const o of physical) {
      if (circleRectHit(px, py, cell / 2 + 3, obstacleRect(o))) return true;
    }
    return false;
  };
  const cellOf = (pt) => ({
    i: Math.min(cols - 1, Math.max(0, Math.floor((pt.x - f.x) / cell))),
    j: Math.min(rows - 1, Math.max(0, Math.floor((pt.y - f.y) / cell))),
  });
  const start = cellOf(keyPoints[0]);
  if (cellBlocked(start.i, start.j)) return { ok: false, isolated: cols * rows };
  const reached = new Set();
  const stack = [start];
  reached.add(`${start.i},${start.j}`);
  while (stack.length) {
    const cur = stack.pop();
    const neighbors = [
      [cur.i + 1, cur.j],
      [cur.i - 1, cur.j],
      [cur.i, cur.j + 1],
      [cur.i, cur.j - 1],
    ];
    for (const [ni, nj] of neighbors) {
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const key = `${ni},${nj}`;
      if (reached.has(key) || cellBlocked(ni, nj)) continue;
      reached.add(key);
      stack.push({ i: ni, j: nj });
    }
  }
  for (const kp of keyPoints) {
    const c = cellOf(kp);
    if (!reached.has(`${c.i},${c.j}`)) return { ok: false, isolated: 0 };
  }
  let isolated = 0;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (cellBlocked(i, j)) continue;
      if (!reached.has(`${i},${j}`)) isolated++;
    }
  }
  return { ok: isolated <= OBSTACLE_CONFIG.maxIsolatedCells, isolated };
}

export function generateObstacles(room, theme, avoidPoints, seed) {
  const themeCfg = OBSTACLE_CONFIG.themes[theme] || OBSTACLE_CONFIG.themes.grassland;
  const types = OBSTACLE_CONFIG.types;
  const rng = mulberry32(seed >>> 0);
  const doorRect = doorApproachRect(room);
  const avoid = (avoidPoints || []).filter(Boolean);
  const f = room.floor;
  for (let attempt = 0; attempt < OBSTACLE_CONFIG.genAttempts; attempt++) {
    const count = themeCfg.count[0] + Math.floor(rng() * (themeCfg.count[1] - themeCfg.count[0] + 1));
    const obstacles = [];
    let failed = false;
    for (let i = 0; i < count; i++) {
      const type = rollObstacleType(themeCfg, rng);
      const def = types[type];
      let placed = false;
      for (let tries = 0; tries < 50; tries++) {
        const x = f.x + def.w / 2 + 6 + rng() * Math.max(1, f.w - def.w - 12);
        const y = f.y + def.h / 2 + 6 + rng() * Math.max(1, f.h - def.h - 12);
        const rect = { x: x - def.w / 2, y: y - def.h / 2, w: def.w, h: def.h };
        if (rectsOverlap(rect, doorRect, 0)) continue;
        let hitAvoid = false;
        for (const kp of avoid) {
          if (circleRectHit(kp.x, kp.y, OBSTACLE_CONFIG.avoidRadius, rect)) {
            hitAvoid = true;
            break;
          }
        }
        if (hitAvoid) continue;
        let hitOther = false;
        for (const o of obstacles) {
          if (rectsOverlap(rect, obstacleRect(o), 8)) {
            hitOther = true;
            break;
          }
        }
        if (hitOther) continue;
        obstacles.push({
          id: obstacles.length + 1,
          type,
          def,
          kind: def.kind,
          x,
          y,
          w: def.w,
          h: def.h,
          hp: def.hp || 0,
          maxHp: def.hp || 0,
          alive: true,
        });
        placed = true;
        break;
      }
      if (!placed) {
        failed = true;
        break;
      }
    }
    if (failed) continue;
    const keys = avoid.length > 0 ? avoid : [{ x: f.x + f.w / 2, y: f.y + f.h / 2 }];
    const conn = checkConnectivity(room, obstacles, keys);
    if (conn.ok) return obstacles;
  }
  return [];
}

const OUTLINE = "rgba(15,20,26,0.55)";

function drawDamage(ctx, o, x, y, w, h, height) {
  const ratio = o.maxHp > 0 ? o.hp / o.maxHp : 0;
  const cracks = 1 + Math.floor((1 - ratio) * 3);
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = 2;
  for (let i = 0; i < cracks; i++) {
    const ox = x - w * 0.3 + i * w * 0.22;
    ctx.beginPath();
    ctx.moveTo(ox, y - height * 0.5);
    ctx.lineTo(ox + w * 0.1, y - height * 0.15);
    ctx.lineTo(ox - w * 0.06, y + h * 0.2);
    ctx.stroke();
  }
  const bw = w * 0.8;
  const by = y - height - 12;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(x - bw / 2, by, bw, 5);
  ctx.fillStyle = "#ffb300";
  ctx.fillRect(x - bw / 2, by, bw * Math.max(0, ratio), 5);
}

export function drawObstacleShape(ctx, o, x, y, time = 0) {
  const def = o.def;
  const w = o.w;
  const h = o.h;
  const height = def.height || h;
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x, y + h / 2 - 2, w / 2 + 4, h / 4 + 3, 0, 0, Math.PI * 2);
  ctx.fill();
  const semi = o.kind === "semi";
  const damaged = o.kind === "destructible" && o.maxHp > 0 && o.hp < o.maxHp;
  switch (o.type) {
    case "rock": {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(x - w * 0.17, y - 2, w * 0.33, h * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + w * 0.18, y, w * 0.29, h * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x, y - h * 0.2, w * 0.36, h * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y - h * 0.08, w * 0.5, h * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = def.hi;
      ctx.beginPath();
      ctx.ellipse(x - w * 0.1, y - h * 0.34, w * 0.16, h * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7cb342";
      ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        const gx = x + i * w * 0.17;
        const gy = y - h * 0.44;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx - 3, gy - 8);
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + 3, gy - 9);
        ctx.stroke();
      }
      break;
    }
    case "deadTree": {
      const topY = y - height + 8;
      ctx.fillStyle = def.color;
      ctx.fillRect(x - 5, topY + 10, 10, height - 8);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 5, topY + 10, 10, height - 8);
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.moveTo(x - 5, y + h * 0.28);
      ctx.lineTo(x - 14, y + h * 0.44);
      ctx.lineTo(x - 5, y + h * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 5, y + h * 0.28);
      ctx.lineTo(x + 14, y + h * 0.44);
      ctx.lineTo(x + 5, y + h * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#558b2f";
      ctx.beginPath();
      ctx.arc(x - 10, topY + 2, 11, 0, Math.PI * 2);
      ctx.arc(x + 10, topY + 2, 11, 0, Math.PI * 2);
      ctx.arc(x, topY - 8, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, topY - 3, 17, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#7cb342";
      ctx.beginPath();
      ctx.arc(x - 5, topY - 11, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "stonePillar": {
      ctx.fillStyle = def.color;
      ctx.fillRect(x - w / 2 + 4, y - height + 8, w - 8, height - 4);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2 + 4, y - height + 8, w - 8, height - 4);
      ctx.fillStyle = def.hi;
      ctx.beginPath();
      ctx.ellipse(x, y - height + 8, w / 2 - 4, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = def.color;
      ctx.fillRect(x - w / 2, y - 6, w, 8);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - w / 2, y - 6, w, 8);
      break;
    }
    case "pond": {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0288d1";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = def.hi;
      ctx.lineWidth = 1.5;
      const ripple = Math.sin(time * 2) * 3;
      ctx.beginPath();
      ctx.ellipse(x - w / 6 + ripple, y - h / 6, w / 5, h / 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "bonePile": {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(x, y - 4, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#37474f";
      ctx.beginPath();
      ctx.arc(x - 3, y - 6, 1.6, 0, Math.PI * 2);
      ctx.arc(x + 3, y - 6, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + 0.4;
        const bx = x + Math.cos(ang) * (w / 3);
        const by = y + Math.sin(ang) * (h / 3);
        ctx.beginPath();
        ctx.moveTo(bx - 5, by - 3);
        ctx.lineTo(bx + 5, by + 3);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx - 5, by - 3, 2.2, 0, Math.PI * 2);
        ctx.arc(bx + 5, by + 3, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = def.color;
        ctx.fill();
      }
      ctx.strokeStyle = def.hi;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y - 4, 8, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "brokenPillar": {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 3, y + h * 0.3);
      ctx.lineTo(x - w / 2 + 5, y - height + 10);
      ctx.lineTo(x - 2, y - height + 2);
      ctx.lineTo(x + w / 2 - 6, y - height + 12);
      ctx.lineTo(x + w / 2 - 3, y + h * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = def.hi;
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 5, y - height + 10);
      ctx.lineTo(x - 2, y - height + 2);
      ctx.lineTo(x + 2, y - height + 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - height + 14);
      ctx.lineTo(x + 2, y - height * 0.3);
      ctx.lineTo(x - 3, y + h * 0.1);
      ctx.stroke();
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(x + w / 2 - 2, y + h * 0.24, 4, 0, Math.PI * 2);
      ctx.arc(x - w / 2 + 1, y + h * 0.3, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "glassJar": {
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(x, y - 4, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y - 4, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#26a69a";
      ctx.beginPath();
      ctx.ellipse(x, y + 2, w / 2 - 4, h / 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = def.hi;
      ctx.fillRect(x - w / 6, y - h / 2 + 2, 3, h - 8);
      break;
    }
    case "barrel": {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#4e342e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y - h * 0.18, w / 2 - 2, h * 0.16, 0, 0, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x, y + h * 0.2, w / 2 - 2, h * 0.16, 0, 0, Math.PI);
      ctx.stroke();
      const glowK = 0.6 + 0.4 * Math.sin(time * 3);
      ctx.globalAlpha = 0.7 * glowK;
      ctx.fillStyle = "#9ccc65";
      ctx.beginPath();
      ctx.ellipse(x, y - h * 0.05, w * 0.16, h * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = def.hi;
      ctx.beginPath();
      ctx.ellipse(x - w * 0.2, y - h * 0.3, w * 0.14, h * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "experimentTable": {
      ctx.fillStyle = def.color;
      ctx.fillRect(x - w / 2, y - height + 10, w, 10);
      ctx.fillRect(x - w / 2 + 4, y - height + 20, 6, height - 12);
      ctx.fillRect(x + w / 2 - 10, y - height + 20, 6, height - 12);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2, y - height + 10, w, 10);
      ctx.fillStyle = def.hi;
      ctx.fillRect(x - w / 2, y - height + 10, w, 3);
      ctx.fillStyle = "#4dd0e1";
      ctx.beginPath();
      ctx.moveTo(x - w * 0.22, y - height + 10);
      ctx.lineTo(x - w * 0.16, y - height - 2);
      ctx.lineTo(x - w * 0.1, y - height + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ba68c8";
      ctx.beginPath();
      ctx.arc(x + w * 0.18, y - height + 4, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "sarcophagus": {
      ctx.fillStyle = def.color;
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2, y - h / 2, w, h);
      ctx.fillStyle = def.hi;
      ctx.fillRect(x - w / 2 + 4, y - h / 2 + 4, w - 8, h - 8);
      ctx.fillStyle = def.color;
      ctx.fillRect(x - 3, y - h / 2 + 8, 6, h - 16);
      ctx.strokeStyle = "rgba(0,0,0,0.4)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.3, y);
      ctx.lineTo(x - w * 0.12, y - h * 0.2);
      ctx.lineTo(x + w * 0.05, y);
      ctx.stroke();
      break;
    }
    case "goldPile": {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(x, y, w / 2, h / 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, w / 2, h / 2.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = def.hi;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(x - w / 4 + (i * w) / 6, y - 4 - (i % 2) * 5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const tw = 0.5 + 0.5 * Math.sin(time * 4 + x);
      ctx.globalAlpha = tw;
      ctx.fillStyle = "#fff8e1";
      ctx.beginPath();
      ctx.arc(x + w * 0.15, y - h * 0.3, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case "shrub": {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(x - w / 4, y, w / 3.4, 0, Math.PI * 2);
      ctx.arc(x + w / 4, y, w / 3.4, 0, Math.PI * 2);
      ctx.arc(x, y - 5, w / 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y - 2, w / 2.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = def.hi;
      ctx.beginPath();
      ctx.arc(x - w / 6, y - 8, w / 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e53935";
      ctx.beginPath();
      ctx.arc(x + w * 0.16, y - 2, 2.2, 0, Math.PI * 2);
      ctx.arc(x - w * 0.2, y + 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "crate": {
      ctx.fillStyle = def.color;
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = def.hi;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, y - h / 2);
      ctx.lineTo(x + w / 2, y + h / 2);
      ctx.moveTo(x + w / 2, y - h / 2);
      ctx.lineTo(x - w / 2, y + h / 2);
      ctx.stroke();
      ctx.fillStyle = def.hi;
      ctx.fillRect(x - w / 2, y - h / 2, w, 3);
      break;
    }
    case "cage": {
      ctx.fillStyle = "rgba(62,39,35,0.85)";
      ctx.fillRect(x - w / 2, y - height + 6, w, height - 2);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2, y - height + 6, w, height - 2);
      ctx.strokeStyle = def.hi;
      ctx.lineWidth = 2.5;
      for (let i = 1; i < 4; i++) {
        const bx = x - w / 2 + (i * w) / 4;
        ctx.beginPath();
        ctx.moveTo(bx, y - height + 6);
        ctx.lineTo(bx, y + h * 0.35);
        ctx.stroke();
      }
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, y - height + 6);
      ctx.lineTo(x + w / 2, y - height + 6);
      ctx.moveTo(x - w / 2, y - height * 0.3);
      ctx.lineTo(x + w / 2, y - height * 0.3);
      ctx.stroke();
      ctx.fillStyle = "#bf360c";
      ctx.beginPath();
      ctx.arc(x - w * 0.3, y - height * 0.5, 2.5, 0, Math.PI * 2);
      ctx.arc(x + w * 0.22, y - height * 0.15, 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      ctx.fillStyle = def.color;
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2, y - h / 2, w, h);
      break;
    }
  }
  if (semi) {
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = def.hi;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y, w / 2 + 3, h / 2 + 3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (damaged) drawDamage(ctx, o, x, y, w, h, height);
}