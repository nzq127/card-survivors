import { t } from "../data/zh-CN.js";

export const DoorPhase = { CLOSED: "closed", OPEN: "open" };
export const DOOR_COLORS = { closed: "#c62828", open: "#43a047" };

export class DoorController {
  constructor() {
    this.phase = DoorPhase.CLOSED;
    this.hintShown = false;
    this.openCount = 0;
  }

  sync(waves) {
    const open = waves.isCleared();
    if (open && this.phase !== DoorPhase.OPEN) {
      this.phase = DoorPhase.OPEN;
      this.hintShown = false;
      this.openCount += 1;
    } else if (!open && this.phase !== DoorPhase.CLOSED) {
      this.phase = DoorPhase.CLOSED;
    }
    return this.phase;
  }

  isOpen() {
    return this.phase === DoorPhase.OPEN;
  }

  isPassable() {
    return this.isOpen();
  }

  color() {
    return DOOR_COLORS[this.phase];
  }

  hint() {
    if (this.isOpen() && !this.hintShown) {
      this.hintShown = true;
      return t("dungeon.cleared");
    }
    return null;
  }

  statusText() {
    return t(this.isOpen() ? "dungeon.doorOpen" : "dungeon.doorClosed");
  }
}