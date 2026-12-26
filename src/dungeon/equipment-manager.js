import { SERIES, EQUIP_LOG } from "../config.js";
import { t } from "../data/zh-CN.js";
import { equipmentById, equipmentAllowedFor } from "../data/equipment.js";
import { EquipmentSlots, describeEquipment, roleOnlyText } from "./equipment-slots.js";
import { EFFECT_HANDLERS, formatEffectValue } from "./equipment-effects.js";
import { computeBondState, collectBondEffects } from "./bonds.js";

export class EquipmentManager {
  constructor(player, opts = {}) {
    this.player = player;
    this.slots = opts.slots ?? new EquipmentSlots();
    if (!player.equipState) {
      player.equipState = {
        flatDamage: 0,
        critRate: 0,
        damageReduction: 0,
        damagePercent: 0,
        critDamage: 0,
        slotBonus: 0,
      };
    }
    if (player.equipState.slotBonus === undefined) player.equipState.slotBonus = 0;
    this.activeEffects = [];
    this.listeners = [];
    this.activeBondCounts = {};
    this.syncSlotBonus();
  }

  capBonus() {
    return (this.player.equipState?.slotBonus || 0) + (this.player.equipSlotBonus || 0);
  }

  syncSlotBonus() {
    this.slots.bonus = this.capBonus();
  }

  logChange(kind, equipmentId) {
    if (!EQUIP_LOG.enabled) return;
    const key = kind === "on" ? "equipLog.equipped" : "equipLog.unequipped";
    console.log(t(key, { name: t(`equipment.${equipmentId}.name`) }));
  }

  on(fn) {
    this.listeners.push(fn);
    return this;
  }

  emit(evt) {
    for (const fn of this.listeners) fn(evt);
  }

  allowedSlotIds() {
    return this.slots.items.filter((id) => {
      const item = equipmentById(id);
      return item && equipmentAllowedFor(item, this.player.characterId);
    });
  }

  bondState() {
    return computeBondState(this.allowedSlotIds());
  }

  countSeries(seriesId) {
    const st = this.bondState()[seriesId];
    return st ? st.count : 0;
  }

  activateEffect(eff, source) {
    this.activeEffects.push({ type: eff.type, value: eff.value, source });
    const h = EFFECT_HANDLERS[eff.type];
    if (h && h.onEquip) h.onEquip(this.player, eff.value);
    this.syncSlotBonus();
  }

  deactivateEffect(index) {
    const [removed] = this.activeEffects.splice(index, 1);
    const h = EFFECT_HANDLERS[removed.type];
    if (h && h.onUnequip) h.onUnequip(this.player, removed.value);
    this.syncSlotBonus();
    return removed;
  }

  equip(equipmentId) {
    const item = equipmentById(equipmentId);
    if (!item) return { status: "missing" };
    if (!equipmentAllowedFor(item, this.player.characterId)) {
      const text = roleOnlyText(item);
      this.emit({ type: "roleRejected", equipmentId, text });
      return { status: "roleMismatch", text };
    }
    for (const eff of item.effects) this.activateEffect(eff, "item");
    this.refreshBonds();
    this.logChange("on", equipmentId);
    return { status: "ok" };
  }

  syncFromSlots() {
    for (let i = this.activeEffects.length - 1; i >= 0; i--) {
      if (this.activeEffects[i].source === "item") this.deactivateEffect(i);
    }
    for (const id of this.slots.items) {
      const item = equipmentById(id);
      if (item && equipmentAllowedFor(item, this.player.characterId)) {
        for (const eff of item.effects) this.activateEffect(eff, "item");
      }
    }
    this.refreshBonds();
    this.syncSlotBonus();
  }

  drop(equipmentId) {
    const idx = this.slots.items.indexOf(equipmentId);
    if (idx === -1) return { status: "missing" };
    this.slots.items.splice(idx, 1);
    const item = equipmentById(equipmentId);
    if (item) {
      for (const eff of item.effects) {
        const i = this.activeEffects.findIndex(
          (e) => e.source === "item" && e.type === eff.type && e.value === eff.value
        );
        if (i !== -1) this.deactivateEffect(i);
      }
    }
    this.refreshBonds();
    this.syncSlotBonus();
    this.logChange("off", equipmentId);
    this.emit({ type: "drop", equipmentId });
    return { status: "ok" };
  }

  swapEquipment(slotIndex, newEquipmentId) {
    if (slotIndex < 0 || slotIndex >= this.slots.items.length) return { status: "invalid" };
    const oldId = this.slots.items[slotIndex];
    if (!oldId) return { status: "missing" };
    const newItem = equipmentById(newEquipmentId);
    if (!newItem) return { status: "invalid" };
    if (!equipmentAllowedFor(newItem, this.player.characterId)) {
      const text = roleOnlyText(newItem);
      this.emit({ type: "roleRejected", equipmentId: newEquipmentId, text });
      return { status: "roleMismatch", text };
    }
    this.slots.items[slotIndex] = newEquipmentId;
    this.logChange("off", oldId);
    this.syncFromSlots();
    this.logChange("on", newEquipmentId);
    this.emit({ type: "swap", oldId, newId: newEquipmentId });
    return { status: "ok", oldId, newId: newEquipmentId };
  }

  pickupFromField(field, id) {
    const drop = field.find(id);
    if (!drop || drop.kind !== "equipment") return { status: "missing" };
    const item = equipmentById(drop.equipmentId);
    if (item && !equipmentAllowedFor(item, this.player.characterId)) {
      const text = roleOnlyText(item);
      this.emit({ type: "roleRejected", equipmentId: drop.equipmentId, text });
      return { status: "roleMismatch", text };
    }
    const bonus = this.capBonus();
    if (this.slots.isFull(bonus)) {
      const text = t("equipment.full");
      this.emit({ type: "full", text });
      return { status: "full", text };
    }
    field.collect(id);
    this.slots.add(drop.equipmentId, bonus);
    this.equip(drop.equipmentId);
    const text = describeEquipment(drop.equipmentId);
    this.emit({ type: "equip", equipmentId: drop.equipmentId, text });
    return { status: "ok", equipmentId: drop.equipmentId, text };
  }

  refreshBonds() {
    const bonds = this.bondState();
    const nextCounts = {};
    for (const [id, st] of Object.entries(bonds)) {
      nextCounts[id] = st.activeThresholds.map((th) => th.count);
    }
    for (const id of Object.keys(nextCounts)) {
      const prev = this.activeBondCounts[id] || [];
      const next = nextCounts[id];
      for (const c of next) {
        if (!prev.includes(c)) {
          this.emit({ type: "bondActivate", seriesId: id, threshold: c, held: bonds[id].count });
        }
      }
      for (const c of prev) {
        if (!next.includes(c)) {
          this.emit({ type: "bondDeactivate", seriesId: id, threshold: c, held: bonds[id].count });
        }
      }
    }
    this.activeBondCounts = nextCounts;
    for (let i = this.activeEffects.length - 1; i >= 0; i--) {
      if (this.activeEffects[i].source.startsWith("bond:")) this.deactivateEffect(i);
    }
    for (const eff of collectBondEffects(bonds)) this.activateEffect(eff, eff.source);
  }

  activeBondLines(seriesId) {
    const def = SERIES[seriesId];
    if (!def) return [];
    const st = this.bondState()[seriesId];
    const lines = [];
    for (const th of st.activeThresholds) {
      const effects = th.effects.map(
        (eff) => t(`equipment.effect.${eff.type}`, { v: formatEffectValue(eff.type, eff.value) })
      );
      lines.push(t("bond.line", { n: th.count, effects: effects.join("，") }));
    }
    return lines;
  }
}