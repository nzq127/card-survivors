import { config } from '../config.ts';
import {
  ROOMS, DOOR_ANCHORS, INTERACT_POINTS, ITEM_PLACEMENTS, NICHE_PLACEMENTS,
  SPAWN, LIGHT_ANCHORS, HIDE_SPOTS, WALL_T,
  type RoomDef, type SideId, type DoorAnchor,
} from './layout.ts';

export const SIDES: SideId[] = ['north', 'south', 'east', 'west'];

export interface WallSpan {
  dir: 'x' | 'z';
  fixed: number;
  s: number;
  e: number;
}

export interface Lintel {
  dir: 'x' | 'z';
  fixed: number;
  a: number;
  b: number;
}

export interface SideSpan {
  dir: 'x' | 'z';
  fixed: number;
  from: number;
  to: number;
}

export function sideSpan(room: RoomDef, side: SideId): SideSpan {
  switch (side) {
    case 'north':
      return { dir: 'x', fixed: room.z1, from: room.x1, to: room.x2 };
    case 'south':
      return { dir: 'x', fixed: room.z2, from: room.x1, to: room.x2 };
    case 'west':
      return { dir: 'z', fixed: room.x1, from: room.z1, to: room.z2 };
    case 'east':
      return { dir: 'z', fixed: room.x2, from: room.z1, to: room.z2 };
  }
}

export function openingOf(anchor: DoorAnchor): { a: number; b: number } {
  const w = anchor.width ?? config.doors.width;
  const c = anchor.dir === 'x' ? anchor.x : anchor.z;
  return { a: c - w / 2, b: c + w / 2 };
}

export function generateWalls(): { spans: WallSpan[]; lintels: Lintel[] } {
  const lineMap = new Map<string, [number, number][]>();
  const lintelMap = new Map<string, Lintel>();

  for (const room of ROOMS) {
    for (const side of SIDES) {
      const { dir, fixed, from, to } = sideSpan(room, side);
      const lineKey = `${dir}:${fixed.toFixed(2)}`;
      const list = lineMap.get(lineKey) ?? [];
      const openings = room.sides[side]
        .map((id) => DOOR_ANCHORS.find((d) => d.id === id))
        .filter((d): d is DoorAnchor => !!d)
        .map((d) => ({ anchor: d, ...openingOf(d) }))
        .sort((p, q) => p.a - q.a);

      let cursor = from;
      for (const op of openings) {
        if (op.a > cursor + 1e-6) {
          const s = cursor <= from + 1e-6 ? cursor - WALL_T / 2 : cursor;
          list.push([s, op.a]);
        }
        cursor = op.b;
        const key = `L:${dir}:${fixed.toFixed(2)}:${op.a.toFixed(2)}:${op.b.toFixed(2)}`;
        if (!lintelMap.has(key)) lintelMap.set(key, { dir, fixed, a: op.a, b: op.b });
      }
      if (to > cursor + 1e-6) {
        list.push([cursor, to + WALL_T / 2]);
      }
      lineMap.set(lineKey, list);
    }
  }

  const spans: WallSpan[] = [];
  for (const [key, list] of lineMap) {
    const sep = key.indexOf(':');
    const dir = key.slice(0, sep) as 'x' | 'z';
    const fixed = parseFloat(key.slice(sep + 1));
    list.sort((p, q) => p[0] - q[0]);
    const merged: [number, number][] = [];
    for (const [s, e] of list) {
      const last = merged[merged.length - 1];
      if (last && s <= last[1] + 1e-6) last[1] = Math.max(last[1], e);
      else merged.push([s, e]);
    }
    for (const [s, e] of merged) spans.push({ dir, fixed, s, e });
  }

  return { spans, lintels: [...lintelMap.values()] };
}

function fmt(n: number): string {
  return n.toFixed(2);
}

function sideName(side: SideId): string {
  switch (side) {
    case 'north': return '北';
    case 'south': return '南';
    case 'east': return '东';
    case 'west': return '西';
  }
}

export interface CheckResult {
  lines: string[];
  ok: boolean;
  spans: WallSpan[];
  lintels: Lintel[];
}

export function selfCheck(): CheckResult {
  const lines: string[] = [];
  let ok = true;
  const { spans, lintels } = generateWalls();

  for (const room of ROOMS) {
    const sideResults: string[] = [];
    let roomOk = true;
    for (const side of SIDES) {
      const { dir, fixed, from, to } = sideSpan(room, side);
      const clipped = spans
        .filter((sp) => sp.dir === dir && Math.abs(sp.fixed - fixed) < 1e-6)
        .map((sp) => [Math.max(sp.s, from), Math.min(sp.e, to)] as [number, number])
        .filter(([s, e]) => e - s > 1e-6)
        .sort((p, q) => p[0] - q[0]);
      const merged: [number, number][] = [];
      for (const [s, e] of clipped) {
        const last = merged[merged.length - 1];
        if (last && s <= last[1] + 1e-6) last[1] = Math.max(last[1], e);
        else merged.push([s, e]);
      }
      const openings = room.sides[side]
        .map((id) => DOOR_ANCHORS.find((d) => d.id === id))
        .filter((d): d is DoorAnchor => !!d)
        .map((d) => {
          const o = openingOf(d);
          return [o.a, o.b] as [number, number];
        })
        .sort((p, q) => p[0] - q[0]);

      const intervals = [...merged, ...openings].sort((p, q) => p[0] - q[0]);
      let cursor = from;
      const problems: string[] = [];
      for (const [s, e] of intervals) {
        if (s > cursor + 1e-6) problems.push(`未覆盖缺口[${fmt(cursor)},${fmt(s)}]`);
        else if (s < cursor - 1e-6) problems.push(`墙段侵入开口[${fmt(s)},${fmt(cursor)}]`);
        cursor = Math.max(cursor, e);
      }
      if (to > cursor + 1e-6) problems.push(`未覆盖缺口[${fmt(cursor)},${fmt(to)}]`);

      if (problems.length) {
        roomOk = false;
        ok = false;
        sideResults.push(`${sideName(side)}墙✗ ${problems.join('；')}`);
      } else {
        sideResults.push(`${sideName(side)}墙✓`);
      }
    }
    lines.push(`${roomOk ? '✓' : '✗'} ${room.name}（${room.id}）四面墙闭合：${sideResults.join('，')}`);
  }

  for (const anchor of DOOR_ANCHORS) {
    const o = openingOf(anchor);
    const c = anchor.dir === 'x' ? anchor.x : anchor.z;
    const touching = ROOMS.filter((room) => {
      for (const side of SIDES) {
        const ss = sideSpan(room, side);
        if (ss.dir !== anchor.dir) continue;
        if (Math.abs(ss.fixed - (anchor.dir === 'x' ? anchor.z : anchor.x)) > 1e-6) continue;
        if (c >= ss.from - 1e-6 && c <= ss.to + 1e-6 && o.a >= ss.from - 1e-6 && o.b <= ss.to + 1e-6) {
          return true;
        }
      }
      return false;
    });
    const got = touching.map((r) => r.id).sort().join(',');
    const want = [...anchor.rooms].sort().join(',');
    if (got !== want) {
      ok = false;
      lines.push(`✗ 门洞 ${anchor.id}（${fmt(c)}）实际连接【${got || '无'}】，声明【${want}】`);
    } else {
      lines.push(`✓ 门洞 ${anchor.id} 连接 ${touching.map((r) => r.name).join(' ↔ ')}`);
    }
  }

  const degree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const room of ROOMS) {
    degree.set(room.id, 0);
    adj.set(room.id, []);
  }
  for (const anchor of DOOR_ANCHORS) {
    for (const id of anchor.rooms) {
      degree.set(id, (degree.get(id) ?? 0) + 1);
      adj.get(id)!.push(anchor.rooms[0] === id ? anchor.rooms[1] : anchor.rooms[0]);
    }
  }
  const visited = new Set<string>();
  const stack = [ROOMS[0].id];
  visited.add(ROOMS[0].id);
  while (stack.length) {
    const cur = stack.pop()!;
    for (const n of adj.get(cur) ?? []) {
      if (!visited.has(n)) {
        visited.add(n);
        stack.push(n);
      }
    }
  }
  if (visited.size !== ROOMS.length) {
    ok = false;
    lines.push(`✗ 连通图：仅 ${visited.size}/${ROOMS.length} 个房间可达，存在孤立区域`);
  } else {
    lines.push('✓ 连通图：全部房间处于同一连通分量（环形动线成立）');
  }
  for (const room of ROOMS) {
    const d = degree.get(room.id)!;
    if (room.type === 'porch') {
      if (d === 1) {
        lines.push(`✓ ${room.name}：度数 1（终局例外，唯一出口为大门，不反向连通宅内）`);
      } else {
        ok = false;
        lines.push(`✗ ${room.name}：度数应为 1（终局例外），实际 ${d}`);
      }
    } else if (d >= 2) {
      lines.push(`✓ ${room.name}：度数 ${d} ≥ 2（无死胡同）`);
    } else {
      ok = false;
      lines.push(`✗ ${room.name}：度数 ${d} < 2（死胡同）`);
    }
  }

  const badSpans = spans.filter((sp) => sp.e - sp.s <= 1e-6);
  if (badSpans.length) {
    ok = false;
    lines.push(`✗ 存在 ${badSpans.length} 个零长度墙段`);
  }
  lines.push(`墙段数量：${spans.length}（每段对应 1 个可见网格与 1 个碰撞体，一一对应）`);
  lines.push(`过梁数量：${lintels.length}（门洞上方可见段，不参与玩家碰撞）`);

  const wallAABBs = spans.map((sp) =>
    sp.dir === 'x'
      ? { minX: sp.s, maxX: sp.e, minZ: sp.fixed - WALL_T / 2, maxZ: sp.fixed + WALL_T / 2 }
      : { minX: sp.fixed - WALL_T / 2, maxX: sp.fixed + WALL_T / 2, minZ: sp.s, maxZ: sp.e },
  );
  const checkPoint = (label: string, x: number, z: number, roomId: string): void => {
    const room = ROOMS.find((r) => r.id === roomId);
    if (!room) {
      ok = false;
      lines.push(`✗ ${label}：声明房间 ${roomId} 不存在`);
      return;
    }
    const margin = 0.05;
    if (x < room.x1 + margin || x > room.x2 - margin || z < room.z1 + margin || z > room.z2 - margin) {
      ok = false;
      lines.push(`✗ ${label}（${fmt(x)},${fmt(z)}）不在声明房间 ${room.name} 矩形内`);
      return;
    }
    for (const wb of wallAABBs) {
      const cx = Math.max(wb.minX, Math.min(x, wb.maxX));
      const cz = Math.max(wb.minZ, Math.min(z, wb.maxZ));
      if (Math.hypot(x - cx, z - cz) < 0.15) {
        ok = false;
        lines.push(`✗ ${label}（${fmt(x)},${fmt(z)}）与墙段重叠`);
        return;
      }
    }
    lines.push(`✓ ${label}（${fmt(x)},${fmt(z)}）位于 ${room.name} 内，不与墙段重叠`);
  };
  checkPoint('出生点', SPAWN.x, SPAWN.z, SPAWN.roomId);
  for (const p of INTERACT_POINTS) checkPoint(`交互点·${p.label}`, p.x, p.z, p.roomId);
  for (const s of HIDE_SPOTS) checkPoint(`躲藏点·${s.label}`, s.x, s.z, s.roomId);
  for (const it of ITEM_PLACEMENTS) checkPoint(`道具刷点·${it.itemId}`, it.x, it.z, it.roomId);
  for (const it of NICHE_PLACEMENTS) checkPoint(`暗格道具·${it.itemId}`, it.x, it.z, it.roomId);

  const totalLights = LIGHT_ANCHORS.length + 1;
  if (totalLights <= config.lights.maxPointLights) {
    lines.push(`✓ 点光源：环境 ${LIGHT_ANCHORS.length} + 手持蜡烛 1 = ${totalLights} ≤ 上限 ${config.lights.maxPointLights}`);
  } else {
    ok = false;
    lines.push(`✗ 点光源总数 ${totalLights} 超上限 ${config.lights.maxPointLights}`);
  }

  return { lines, ok, spans, lintels };
}