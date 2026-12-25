export const DEFAULT_WALL_THICKNESS = 40;
export const DEFAULT_DOOR_WIDTH = 120;

export function generateRoom(opts = {}) {
  const width = opts.width ?? 1600;
  const height = opts.height ?? 1200;
  const wallThickness = opts.wallThickness ?? DEFAULT_WALL_THICKNESS;
  const doorWidth = opts.doorWidth ?? DEFAULT_DOOR_WIDTH;
  const doorY = (height - doorWidth) / 2;
  const segH = doorY - wallThickness;
  const walls = [
    { x: 0, y: 0, w: width, h: wallThickness },
    { x: 0, y: height - wallThickness, w: width, h: wallThickness },
    { x: 0, y: wallThickness, w: wallThickness, h: height - 2 * wallThickness },
    { x: width - wallThickness, y: wallThickness, w: wallThickness, h: segH },
    { x: width - wallThickness, y: doorY + doorWidth, w: wallThickness, h: segH },
  ];
  const door = {
    x: width - wallThickness,
    y: doorY,
    w: wallThickness,
    h: doorWidth,
    side: "east",
  };
  const floor = {
    x: wallThickness,
    y: wallThickness,
    w: width - 2 * wallThickness,
    h: height - 2 * wallThickness,
  };
  return { width, height, wallThickness, doorWidth, walls, door, floor, theme: opts.theme ?? "grassland", obstacles: [] };
}

function circleRectHit(cx, cy, r, rect) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

export function isWalkable(room, x, y, r, doorOpen) {
  const inFloor =
    x >= room.floor.x &&
    x <= room.floor.x + room.floor.w &&
    y >= room.floor.y &&
    y <= room.floor.y + room.floor.h;
  const inDoor =
    x >= room.door.x &&
    x <= room.door.x + room.door.w &&
    y >= room.door.y &&
    y <= room.door.y + room.door.h;
  if (!inFloor && !(doorOpen && inDoor)) return false;
  for (const wall of room.walls) {
    if (circleRectHit(x, y, r, wall)) return false;
  }
  if (!doorOpen && circleRectHit(x, y, r, room.door)) return false;
  const obstacles = room.obstacles || [];
  for (const o of obstacles) {
    if (!o.alive || o.kind === "semi") continue;
    if (circleRectHit(x, y, r, { x: o.x - o.w / 2, y: o.y - o.h / 2, w: o.w, h: o.h })) return false;
  }
  return true;
}

export function clampCamera(camX, camY, room, viewW, viewH) {
  const hw = viewW / 2;
  const hh = viewH / 2;
  let x = camX;
  let y = camY;
  if (room.width <= viewW) x = room.width / 2;
  else x = Math.min(Math.max(x, hw), room.width - hw);
  if (room.height <= viewH) y = room.height / 2;
  else y = Math.min(Math.max(y, hh), room.height - hh);
  return { x, y };
}