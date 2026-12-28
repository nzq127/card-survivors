export interface InvSlot {
  id: string;
  name: string;
  usable: boolean;
}

export class Inventory {
  slots: InvSlot[] = [];

  has(id: string): boolean {
    return this.slots.some((s) => s.id === id);
  }

  add(id: string, name: string, usable: boolean): void {
    if (this.has(id)) return;
    this.slots.push({ id, name, usable });
  }

  remove(id: string): void {
    const i = this.slots.findIndex((s) => s.id === id);
    if (i >= 0) this.slots.splice(i, 1);
  }
}