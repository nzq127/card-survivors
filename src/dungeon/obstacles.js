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