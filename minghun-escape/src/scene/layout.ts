export type RoomType = 'room' | 'corridor' | 'courtyard' | 'passage' | 'porch';
export type SideId = 'north' | 'south' | 'east' | 'west';

export interface DoorAnchor {
  id: string;
  x: number;
  z: number;
  dir: 'x' | 'z';
  rooms: [string, string];
  width?: number;
}

export interface RoomDef {
  id: string;
  name: string;
  type: RoomType;
  x1: number;
  x2: number;
  z1: number;
  z2: number;
  floor: 'wood' | 'stone';
  ceiling: boolean;
  sides: Record<SideId, string[]>;
}

export interface InteractPoint {
  id: string;
  label: string;
  x: number;
  z: number;
  roomId: string;
}

export interface ItemPlacement {
  itemId: string;
  x: number;
  y: number;
  z: number;
  rotY?: number;
  roomId: string;
}

export interface LightAnchor {
  x: number;
  y: number;
  z: number;
  kind: 'lantern' | 'candle' | 'fire';
  scale?: number;
}

export const WALL_H = 3.4;
export const WALL_T = 0.3;
export const DOOR_H = 2.3;

export const SPAWN = { x: 12, z: -2, yaw: Math.PI / 2, roomId: 'side_a' };

export const ROOMS: RoomDef[] = [
  {
    id: 'courtyard', name: '天井', type: 'courtyard',
    x1: -5, x2: 5, z1: -5, z2: 5, floor: 'stone', ceiling: false,
    sides: { north: ['d_tian_n'], south: ['d_tian_s'], east: ['d_tian_e'], west: ['d_tian_w'] },
  },
  {
    id: 'corridor_n', name: '回廊·北', type: 'corridor',
    x1: -1.2, x2: 1.2, z1: -8, z2: -5, floor: 'stone', ceiling: true,
    sides: { north: ['d_corN_xi'], south: ['d_tian_n'], east: [], west: [] },
  },
  {
    id: 'xi_tang', name: '喜堂', type: 'room',
    x1: -8, x2: 8, z1: -18, z2: -8, floor: 'wood', ceiling: true,
    sides: { north: [], south: ['d_corN_xi'], east: ['d_xi_e'], west: ['d_xi_w'] },
  },
  {
    id: 'corridor_w', name: '回廊·西', type: 'corridor',
    x1: -8, x2: -5, z1: -1.2, z2: 1.2, floor: 'stone', ceiling: true,
    sides: { north: [], south: [], east: ['d_corW_ling'], west: ['d_tian_w'] },
  },
  {
    id: 'ling_tang', name: '灵堂', type: 'room',
    x1: -18, x2: -8, z1: -5, z2: 5, floor: 'wood', ceiling: true,
    sides: { north: ['d_ling_n'], south: ['d_ling_s'], east: ['d_corW_ling'], west: [] },
  },
  {
    id: 'corridor_e', name: '回廊·东', type: 'corridor',
    x1: 5, x2: 8, z1: -1.2, z2: 1.2, floor: 'stone', ceiling: true,
    sides: { north: [], south: [], east: ['d_corE_a'], west: ['d_tian_e'] },
  },
  {
    id: 'side_a', name: '厢房·甲', type: 'room',
    x1: 8, x2: 16, z1: -6, z2: 2, floor: 'wood', ceiling: true,
    sides: { north: ['d_a_n'], south: ['d_a_b'], east: [], west: ['d_corE_a'] },
  },
  {
    id: 'side_b', name: '厢房·乙', type: 'room',
    x1: 8, x2: 16, z1: 2, z2: 10, floor: 'wood', ceiling: true,
    sides: { north: ['d_a_b'], south: [], east: [], west: ['d_b_ci'] },
  },
  {
    id: 'corridor_s', name: '回廊·南', type: 'corridor',
    x1: -1.2, x2: 1.2, z1: 5, z2: 8, floor: 'stone', ceiling: true,
    sides: { north: ['d_ci_n'], south: ['d_tian_s'], east: [], west: [] },
  },
  {
    id: 'ci_tang', name: '祠堂', type: 'room',
    x1: -8, x2: 8, z1: 8, z2: 18, floor: 'wood', ceiling: true,
    sides: { north: ['d_ci_n'], south: ['d_ci_s'], east: ['d_b_ci'], west: ['d_ci_w'] },
  },
  {
    id: 'zha_shop', name: '纸扎铺·库房', type: 'room',
    x1: -18, x2: -8, z1: 7, z2: 15, floor: 'wood', ceiling: true,
    sides: { north: ['d_sw_shop'], south: [], east: ['d_ci_w'], west: [] },
  },
  {
    id: 'link_nw_a', name: '回廊·西北甲', type: 'corridor',
    x1: -10.8, x2: -8, z1: -13.2, z2: -10.8, floor: 'stone', ceiling: true,
    sides: { north: [], south: [], east: ['d_xi_w'], west: ['d_link_nw_a_w'] },
  },
  {
    id: 'link_nw_b', name: '回廊·西北乙', type: 'corridor',
    x1: -13.2, x2: -10.8, z1: -13.2, z2: -5, floor: 'stone', ceiling: true,
    sides: { north: [], south: ['d_ling_n'], east: ['d_link_nw_a_w'], west: [] },
  },
  {
    id: 'link_ne_a', name: '回廊·东北甲', type: 'corridor',
    x1: 8, x2: 10.8, z1: -13.2, z2: -10.8, floor: 'stone', ceiling: true,
    sides: { north: [], south: [], east: ['d_link_ne_a_e'], west: ['d_xi_e'] },
  },
  {
    id: 'link_ne_b', name: '回廊·东北乙', type: 'corridor',
    x1: 10.8, x2: 13.2, z1: -13.2, z2: -6, floor: 'stone', ceiling: true,
    sides: { north: [], south: ['d_a_n'], east: [], west: ['d_link_ne_a_e'] },
  },
  {
    id: 'link_sw', name: '回廊·西南连接', type: 'corridor',
    x1: -13.2, x2: -10.8, z1: 5, z2: 7, floor: 'stone', ceiling: true,
    sides: { north: ['d_ling_s'], south: ['d_sw_shop'], east: [], west: [] },
  },
  {
    id: 'gate_passage', name: '大门通道', type: 'passage',
    x1: -1.2, x2: 1.2, z1: 18, z2: 22, floor: 'stone', ceiling: true,
    sides: { north: ['d_ci_s'], south: ['d_gate'], east: [], west: [] },
  },
  {
    id: 'porch', name: '门外门厅', type: 'porch',
    x1: -3, x2: 3, z1: 22, z2: 25, floor: 'stone', ceiling: false,
    sides: { north: ['d_gate'], south: [], east: [], west: [] },
  },
];

export const DOOR_ANCHORS: DoorAnchor[] = [
  { id: 'd_tian_n', x: 0, z: -5, dir: 'x', rooms: ['courtyard', 'corridor_n'] },
  { id: 'd_tian_s', x: 0, z: 5, dir: 'x', rooms: ['courtyard', 'corridor_s'] },
  { id: 'd_tian_w', x: -5, z: 0, dir: 'z', rooms: ['courtyard', 'corridor_w'] },
  { id: 'd_tian_e', x: 5, z: 0, dir: 'z', rooms: ['courtyard', 'corridor_e'] },
  { id: 'd_corN_xi', x: 0, z: -8, dir: 'x', rooms: ['corridor_n', 'xi_tang'] },
  { id: 'd_xi_w', x: -8, z: -12, dir: 'z', rooms: ['xi_tang', 'link_nw_a'] },
  { id: 'd_xi_e', x: 8, z: -12, dir: 'z', rooms: ['xi_tang', 'link_ne_a'] },
  { id: 'd_corW_ling', x: -8, z: 0, dir: 'z', rooms: ['corridor_w', 'ling_tang'] },
  { id: 'd_ling_n', x: -12, z: -5, dir: 'x', rooms: ['ling_tang', 'link_nw_b'] },
  { id: 'd_ling_s', x: -12, z: 5, dir: 'x', rooms: ['ling_tang', 'link_sw'] },
  { id: 'd_corE_a', x: 8, z: 0, dir: 'z', rooms: ['corridor_e', 'side_a'] },
  { id: 'd_a_n', x: 12, z: -6, dir: 'x', rooms: ['side_a', 'link_ne_b'] },
  { id: 'd_a_b', x: 12, z: 2, dir: 'x', rooms: ['side_a', 'side_b'], width: 2.0 },
  { id: 'd_b_ci', x: 8, z: 9, dir: 'z', rooms: ['side_b', 'ci_tang'], width: 1.6 },
  { id: 'd_ci_n', x: 0, z: 8, dir: 'x', rooms: ['ci_tang', 'corridor_s'] },
  { id: 'd_ci_w', x: -8, z: 11, dir: 'z', rooms: ['ci_tang', 'zha_shop'], width: 2.0 },
  { id: 'd_ci_s', x: 0, z: 18, dir: 'x', rooms: ['ci_tang', 'gate_passage'] },
  { id: 'd_sw_shop', x: -12, z: 7, dir: 'x', rooms: ['link_sw', 'zha_shop'] },
  { id: 'd_link_nw_a_w', x: -10.8, z: -12, dir: 'z', rooms: ['link_nw_a', 'link_nw_b'] },
  { id: 'd_link_ne_a_e', x: 10.8, z: -12, dir: 'z', rooms: ['link_ne_a', 'link_ne_b'] },
  { id: 'd_gate', x: 0, z: 22, dir: 'x', rooms: ['gate_passage', 'porch'], width: 1.8 },
];

export const INTERACT_POINTS: InteractPoint[] = [
  { id: 'p_table', label: '喜堂供桌', x: 0, z: -16.9, roomId: 'xi_tang' },
  { id: 'p_basin', label: '灵堂火盆', x: -13, z: 0, roomId: 'ling_tang' },
  { id: 'p_cabinet', label: '祠堂铜锁木柜', x: 7.55, z: 14, roomId: 'ci_tang' },
  { id: 'p_gate', label: '大门', x: 0, z: 21.8, roomId: 'gate_passage' },
];

export const ITEM_PLACEMENTS: ItemPlacement[] = [
  { itemId: 'diary', x: 13.0, y: 0.03, z: -2.8, rotY: 0.6, roomId: 'side_a' },
  { itemId: 'joy_cake', x: 12.35, y: 0.96, z: 6.2, roomId: 'side_b' },
  { itemId: 'paper_money', x: 2.9, y: 0.03, z: -1.0, rotY: 0.9, roomId: 'courtyard' },
  { itemId: 'ledger', x: -12.3, y: 0.96, z: 13.4, rotY: -0.4, roomId: 'zha_shop' },
  { itemId: 'paper_key', x: -16.4, y: 0.03, z: 11.0, rotY: 0.3, roomId: 'zha_shop' },
  { itemId: 'copper_bell', x: -10.0, y: 1.02, z: 8.5, roomId: 'zha_shop' },
  { itemId: 'soul_banner', x: -10.4, y: 0, z: 14.3, rotY: 0.5, roomId: 'zha_shop' },
  { itemId: 'red_veil', x: -4.6, y: 0.03, z: -10.4, rotY: 0.8, roomId: 'xi_tang' },
  { itemId: 'cinnabar_talisman', x: -16.4, y: 0.95, z: 0.3, rotY: 1.2, roomId: 'ling_tang' },
  { itemId: 'ink_line', x: -6.5, y: 0.02, z: 0.6, rotY: -0.5, roomId: 'corridor_w' },
];

export const NICHE_PLACEMENTS: ItemPlacement[] = [
  { itemId: 'yin_contract', x: 7.5, y: 0.12, z: 13.85, roomId: 'ci_tang' },
  { itemId: 'hun_shu', x: 7.5, y: 0.12, z: 14.15, roomId: 'ci_tang' },
];

export interface HideSpot {
  id: string;
  label: string;
  x: number;
  z: number;
  eyeHeight: number;
  roomId: string;
  requireCrouch: boolean;
}

export const HIDE_SPOTS: HideSpot[] = [
  { id: 'bed_a', label: '床底', x: 14.6, z: -4.6, eyeHeight: 0.35, roomId: 'side_a', requireCrouch: true },
  { id: 'ward_a', label: '衣柜', x: 9.5, z: -5.45, eyeHeight: 1.2, roomId: 'side_a', requireCrouch: false },
  { id: 'ward_b', label: '衣柜', x: 12, z: 9.45, eyeHeight: 1.2, roomId: 'side_b', requireCrouch: false },
  { id: 'screen', label: '屏风后', x: -12.6, z: -9.9, eyeHeight: 1.35, roomId: 'link_nw_b', requireCrouch: false },
];

export const LIGHT_ANCHORS: LightAnchor[] = [
  { x: 3.8, y: 2.6, z: -3.8, kind: 'lantern' },
  { x: -3.8, y: 2.6, z: 3.8, kind: 'lantern' },
  { x: 0, y: 1.5, z: -16.9, kind: 'candle' },
  { x: -13, y: 1.0, z: 0, kind: 'fire' },
  { x: 0, y: 1.7, z: 15.2, kind: 'candle' },
  { x: 0, y: 2.6, z: 20, kind: 'lantern', scale: 0.8 },
];

export function roomAt(x: number, z: number): RoomDef | null {
  for (const room of ROOMS) {
    if (x >= room.x1 && x <= room.x2 && z >= room.z1 && z <= room.z2) return room;
  }
  return null;
}

export function roomLabel(room: RoomDef): string {
  if (room.type === 'corridor') return '回廊';
  if (room.type === 'porch') return '门外';
  if (room.type === 'passage') return '大门';
  return room.name;
}