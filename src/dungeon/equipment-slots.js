import { DROP_CONFIG } from "../config.js";
import { t } from "../data/zh-CN.js";
import { equipmentById } from "../data/equipment.js";

export function roleOnlyText(item) {
  return t("equipment.roleOnly", { role: t(`roleLabel.${item.roleOnly}`) });
}

export function describeEquipment(equipmentId) {
  const eq = equipmentById(equipmentId);
  if (!eq) return null;
  return t("equipment.pickupFormat", {
    quality: t(`equipment.quality.${eq.quality}`),
    name: t(`equipment.${eq.id}.name`),
    desc: t(`equipment.${eq.id}.desc`),
  });
}

export class EquipmentSlots {
  constructor(opts = {}) {
    this.cap = opts.cap ?? DROP_CONFIG.equipmentSlotCap;
    this.bonus = opts.bonus ?? 0;
    this.items = [];
  }

  isFull(bonus = this.bonus) {
    return this.items.length >= this.cap + bonus;
  }

  add(equipmentId, bonus = this.bonus) {
    if (this.isFull(bonus)) return { status: "full", text: t("equipment.full") };
    this.items.push(equipmentId);
    return { status: "ok", text: describeEquipment(equipmentId) };
  }
}

export function collectEquipment(field, slots, id) {
  const drop = field.find(id);
  if (!drop || drop.kind !== "equipment") return { status: "missing" };
  if (slots.isFull()) return { status: "full", text: t("equipment.full") };
  field.collect(id);
  slots.add(drop.equipmentId);
  return { status: "ok", equipmentId: drop.equipmentId, text: describeEquipment(drop.equipmentId) };
}