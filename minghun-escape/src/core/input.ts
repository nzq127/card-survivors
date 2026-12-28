export class Input {
  keys = new Set<string>();
  locked = false;
  onLockChange?: (locked: boolean) => void;
  onEscape?: () => void;
  onInteract?: () => void;
  onTab?: () => void;
  onDebugDay?: () => void;
  onDebugWalls?: () => void;
  onMap?: () => void;
  onUseSlot?: (n: number) => void;
  private dx = 0;
  private dy = 0;
  private el: HTMLElement;

  constructor(el: HTMLElement) {
    this.el = el;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      if (e.code === 'Escape') {
        this.onEscape?.();
        return;
      }
      if (e.code === 'KeyE') this.onInteract?.();
      if (e.code === 'Tab') this.onTab?.();
      if (e.code === 'F9') this.onDebugDay?.();
      if (e.code === 'F10') this.onDebugWalls?.();
      if (e.code === 'KeyM') this.onMap?.();
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (m) this.onUseSlot?.(parseInt(m[1], 10));
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.el;
      this.onLockChange?.(this.locked);
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
  }

  consumeMouse(): [number, number] {
    const out: [number, number] = [this.dx, this.dy];
    this.dx = 0;
    this.dy = 0;
    return out;
  }

  lock(): void {
    this.el.requestPointerLock();
  }

  unlock(): void {
    if (document.pointerLockElement === this.el) document.exitPointerLock();
  }
}