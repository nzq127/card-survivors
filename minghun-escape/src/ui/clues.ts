export class CluesPanel {
  private root: HTMLElement;
  private goalEl: HTMLElement;
  private listEl: HTMLElement;
  private invEl: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'clues hidden';
    this.root.innerHTML = `
      <div class="clues-title">线索与目标</div>
      <div class="clues-goal"></div>
      <div class="clues-list"></div>
      <div class="clues-inv-title">物品 <span class="clues-inv-hint">（按数字键使用）</span></div>
      <div class="clues-inv"></div>
      <div class="clues-hint">按 Tab 关闭</div>
    `;
    root.appendChild(this.root);
    this.goalEl = this.root.querySelector('.clues-goal') as HTMLElement;
    this.listEl = this.root.querySelector('.clues-list') as HTMLElement;
    this.invEl = this.root.querySelector('.clues-inv') as HTMLElement;
  }

  show(): void {
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  setGoal(goal: string): void {
    this.goalEl.textContent = `当前目标：${goal}`;
  }

  setClues(clues: string[]): void {
    this.listEl.innerHTML = clues.length
      ? clues.map((c) => `<div class="clue-item">${c}</div>`).join('')
      : '<div class="clue-item empty">尚无线索。搜刮深宅，留意字条。</div>';
  }

  setInventory(slots: { name: string; usable: boolean }[]): void {
    this.invEl.innerHTML = slots.length
      ? slots
          .map((s, i) => `<div class="inv-item">[${i + 1}] ${s.name}${s.usable ? ' · 可用' : ''}</div>`)
          .join('')
      : '<div class="inv-item empty">（空）</div>';
  }
}