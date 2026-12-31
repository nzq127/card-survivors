export class HUD {
  private root: HTMLElement;
  private zoneEl: HTMLElement;
  private dayEl: HTMLElement;
  private toastEl: HTMLElement;
  private promptEl: HTMLElement;
  private crosshairEl: HTMLElement;
  private heartEl: HTMLElement;
  private heartFill: HTMLElement;
  private hideHintEl: HTMLElement;
  private threatEl: HTMLElement;
  private fadeEl: HTMLElement;
  private barFill: HTMLElement;
  private escapeEl: HTMLElement;
  private lastZone = '';
  private toastTimer = 0;

  constructor(root: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud hidden';
    this.root.innerHTML = `
      <div class="hud-stamina">
        <span class="hud-label">体力</span>
        <div class="hud-bar"><div class="hud-bar-fill"></div></div>
      </div>
      <div class="hud-hint">Esc 暂停 · Tab 线索</div>
    `;
    root.appendChild(this.root);
    this.barFill = this.root.querySelector('.hud-bar-fill') as HTMLElement;

    this.zoneEl = document.createElement('div');
    this.zoneEl.className = 'zone hidden';
    root.appendChild(this.zoneEl);

    this.dayEl = document.createElement('div');
    this.dayEl.className = 'day hidden';
    root.appendChild(this.dayEl);

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'toast hidden';
    root.appendChild(this.toastEl);

    this.promptEl = document.createElement('div');
    this.promptEl.className = 'prompt hidden';
    root.appendChild(this.promptEl);

    this.crosshairEl = document.createElement('div');
    this.crosshairEl.className = 'crosshair hidden';
    root.appendChild(this.crosshairEl);

    this.heartEl = document.createElement('div');
    this.heartEl.className = 'heart hidden';
    this.heartEl.innerHTML = `
      <span class="heart-label">屏息</span>
      <div class="heart-bar"><div class="heart-fill"></div></div>
    `;
    root.appendChild(this.heartEl);
    this.heartFill = this.heartEl.querySelector('.heart-fill') as HTMLElement;

    this.hideHintEl = document.createElement('div');
    this.hideHintEl.className = 'hide-hint hidden';
    root.appendChild(this.hideHintEl);

    this.threatEl = document.createElement('div');
    this.threatEl.className = 'threat-overlay';
    root.appendChild(this.threatEl);

    this.fadeEl = document.createElement('div');
    this.fadeEl.className = 'fade-overlay hidden';
    root.appendChild(this.fadeEl);

    this.escapeEl = document.createElement('div');
    this.escapeEl.className = 'escape-progress hidden';
    root.appendChild(this.escapeEl);
  }

  show(): void {
    this.root.classList.remove('hidden');
    this.zoneEl.classList.remove('hidden');
    this.dayEl.classList.remove('hidden');
    this.crosshairEl.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.zoneEl.classList.add('hidden');
    this.dayEl.classList.add('hidden');
    this.toastEl.classList.add('hidden');
    this.promptEl.classList.add('hidden');
    this.crosshairEl.classList.add('hidden');
    this.heartEl.classList.add('hidden');
    this.hideHintEl.classList.add('hidden');
    this.fadeEl.classList.add('hidden');
    this.fadeEl.style.opacity = '0';
    this.escapeEl.classList.add('hidden');
  }

  setStamina(ratio: number): void {
    this.barFill.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  }

  setZone(name: string): void {
    if (name === this.lastZone) return;
    this.lastZone = name;
    this.zoneEl.textContent = `当前区域：${name}`;
  }

  setDay(day: number, total: number): void {
    this.dayEl.textContent = `第 ${day} 天 / ${total}`;
  }

  toast(text: string, ms: number): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, ms);
  }

  setPrompt(text: string | null): void {
    if (text) {
      this.promptEl.textContent = text;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
    }
  }

  setHeart(ratio: number | null): void {
    if (ratio === null) {
      this.heartEl.classList.add('hidden');
      return;
    }
    this.heartEl.classList.remove('hidden');
    this.heartFill.style.width = `${Math.min(1, Math.max(0, ratio)) * 100}%`;
  }

  setHideHint(text: string | null): void {
    if (text === null) {
      this.hideHintEl.classList.add('hidden');
      return;
    }
    this.hideHintEl.textContent = text;
    this.hideHintEl.classList.remove('hidden');
  }

  setThreat(level: number): void {
    this.threatEl.style.opacity = `${Math.max(0, Math.min(1, level)) * 0.55}`;
  }

  setFade(v: number): void {
    if (v <= 0) {
      this.fadeEl.classList.add('hidden');
      this.fadeEl.style.opacity = '0';
      return;
    }
    this.fadeEl.classList.remove('hidden');
    this.fadeEl.style.opacity = `${Math.max(0, Math.min(1, v))}`;
  }

  setEscape(escaped: number, total: number): void {
    if (total <= 0) {
      this.escapeEl.classList.add('hidden');
      return;
    }
    this.escapeEl.classList.remove('hidden');
    let html = '<span class="escape-label">出门</span>';
    for (let i = 0; i < total; i++) {
      html += `<span class="escape-lantern${i < escaped ? ' lit' : ''}"></span>`;
    }
    this.escapeEl.innerHTML = html;
  }
}