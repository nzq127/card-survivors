import { config } from '../config';
import { Session, type SessionState } from '../net/session';
import { parseInviteLink } from '../net/room';

export interface LobbyOptions {
  onSingle: () => void;
  onNetStart: (mode: 'host' | 'client', session: Session) => void;
}

export class Lobby {
  private session: Session;
  private opts: LobbyOptions;
  private box: HTMLElement;
  private statusEl: HTMLElement;
  private errorEl: HTMLElement;
  private views: Record<string, HTMLElement> = {};
  private clientStarted = false;

  constructor(root: HTMLElement, opts: LobbyOptions) {
    this.opts = opts;
    this.box = document.createElement('div');
    this.box.className = 'lobby overlay';
    this.box.innerHTML = `
      <h1>冥婚·深宅</h1>
      <div class="sub">中式冥婚恐怖逃脱 · 2-4 人合作</div>
      <div class="lobby-status"></div>
      <div class="lobby-error"></div>
      <div class="lobby-views"></div>
    `;
    root.appendChild(this.box);
    this.statusEl = this.box.querySelector('.lobby-status') as HTMLElement;
    this.errorEl = this.box.querySelector('.lobby-error') as HTMLElement;
    const viewsEl = this.box.querySelector('.lobby-views') as HTMLElement;

    this.views.menu = this.buildMenu(viewsEl);
    this.views.host = this.buildHost(viewsEl);
    this.views.discover = this.buildDiscover(viewsEl);
    this.views.manualHost = this.buildManualHost(viewsEl);
    this.views.manualClient = this.buildManualClient(viewsEl);
    this.views.connected = this.buildConnected(viewsEl);
    this.views.failed = this.buildFailed(viewsEl);

    this.session = new Session((s) => this.render(s));
  }

  private mkView(parent: HTMLElement, name: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'lobby-view hidden';
    el.dataset.view = name;
    parent.appendChild(el);
    return el;
  }

  private buildMenu(parent: HTMLElement): HTMLElement {
    const el = this.mkView(parent, 'menu');
    el.innerHTML = `
      <div class="lobby-col">
        <button class="cn" data-act="single">单 机 模 式</button>
        <div class="lobby-hint">不组队即可直接游玩（断网可玩）</div>
      </div>
      <div class="lobby-row">
        <button class="cn ghost" data-act="host">创建房间（房主）</button>
        <button class="cn ghost" data-act="join">加入房间</button>
      </div>
      <div class="lobby-note">联机组队需网络；房间信息经公共信令中转，请勿填写真实个人信息。</div>
    `;
    el.querySelector('[data-act="single"]')!.addEventListener('click', () => this.opts.onSingle());
    el.querySelector('[data-act="host"]')!.addEventListener('click', () => void this.session.startHost());
    el.querySelector('[data-act="join"]')!.addEventListener('click', () => this.showJoinOptions());
    return el;
  }

  private showJoinOptions(): void {
    this.show('discover');
    this.views.discover.querySelector('.join-paste')!.classList.remove('hidden');
    void this.session.startClient(null);
  }

  private buildHost(parent: HTMLElement): HTMLElement {
    const el = this.mkView(parent, 'host');
    el.innerHTML = `
      <div class="lobby-title">房间已创建 · 等待队友</div>
      <div class="lobby-field">
        <span class="lobby-label">邀请链接</span>
        <span class="lobby-value" data-f="link"></span>
        <button class="cn ghost sm" data-act="copylink">复制</button>
      </div>
      <div class="lobby-field">
        <span class="lobby-label">房间码</span>
        <span class="lobby-value" data-f="code"></span>
        <button class="cn ghost sm" data-act="copycode">复制</button>
      </div>
      <div class="lobby-players">玩家：<span data-f="players"></span> / ${config.net.room.maxPlayers}</div>
      <div class="lobby-row">
        <button class="cn ghost sm" data-act="manualhost">信令不可用？手动邀请码</button>
        <button class="cn ghost sm" data-act="cancel">取消</button>
      </div>
    `;
    el.querySelector('[data-act="copylink"]')!.addEventListener('click', () => this.copy(this.session.state.link ?? ''));
    el.querySelector('[data-act="copycode"]')!.addEventListener('click', () => this.copy(this.session.state.shortCode ?? ''));
    el.querySelector('[data-act="manualhost"]')!.addEventListener('click', () => void this.session.startManualHost());
    el.querySelector('[data-act="cancel"]')!.addEventListener('click', () => { this.session.cancel(); this.show('menu'); });
    return el;
  }

  private buildDiscover(parent: HTMLElement): HTMLElement {
    const el = this.mkView(parent, 'discover');
    el.innerHTML = `
      <div class="lobby-title">加入房间</div>
      <div class="lobby-search">正在搜索可加入的房间…</div>
      <div class="join-list"></div>
      <div class="join-paste hidden">
        <div class="lobby-field">
          <span class="lobby-label">粘贴邀请链接或房间码</span>
          <input class="lobby-input" data-f="paste" placeholder="https://…#room=… 或房间码" />
          <button class="cn ghost sm" data-act="joinpaste">加入</button>
        </div>
        <div class="lobby-row">
          <button class="cn ghost sm" data-act="manualclient">手动邀请码</button>
          <button class="cn ghost sm" data-act="cancel">返回</button>
        </div>
      </div>
    `;
    el.querySelector('[data-act="joinpaste"]')!.addEventListener('click', () => {
      const raw = (el.querySelector('[data-f="paste"]') as HTMLInputElement).value.trim();
      if (!raw) return;
      const fromLink = parseInviteLink(raw);
      const roomId = fromLink ?? raw;
      if (roomId.length >= 4) void this.session.joinRoom(roomId);
      else this.setError('房间码或链接无效');
    });
    el.querySelector('[data-act="manualclient"]')!.addEventListener('click', () => this.session.startManualClient());
    el.querySelector('[data-act="cancel"]')!.addEventListener('click', () => { this.session.cancel(); this.show('menu'); });
    return el;
  }

  private buildManualHost(parent: HTMLElement): HTMLElement {
    const el = this.mkView(parent, 'manualHost');
    el.innerHTML = `
      <div class="lobby-title">手动邀请（无需信令）</div>
      <div class="lobby-field col">
        <span class="lobby-label">① 复制此邀请码发给队友</span>
        <textarea class="lobby-text" data-f="offer" readonly></textarea>
        <button class="cn ghost sm" data-act="copyoffer">复制邀请码</button>
      </div>
      <div class="lobby-field col">
        <span class="lobby-label">② 粘贴队友发回的应答码</span>
        <textarea class="lobby-text" data-f="answer" placeholder="粘贴应答码…"></textarea>
        <button class="cn sm" data-act="submitanswer">确认连接</button>
      </div>
      <div class="lobby-row"><button class="cn ghost sm" data-act="cancel">取消</button></div>
    `;
    el.querySelector('[data-act="copyoffer"]')!.addEventListener('click', () => this.copy(this.session.state.manualOfferText ?? ''));
    el.querySelector('[data-act="submitanswer"]')!.addEventListener('click', () => {
      const t = (el.querySelector('[data-f="answer"]') as HTMLTextAreaElement).value;
      void this.session.submitManualAnswerHost(t);
    });
    el.querySelector('[data-act="cancel"]')!.addEventListener('click', () => { this.session.cancel(); this.show('menu'); });
    return el;
  }

  private buildManualClient(parent: HTMLElement): HTMLElement {
    const el = this.mkView(parent, 'manualClient');
    el.innerHTML = `
      <div class="lobby-title">手动加入（无需信令）</div>
      <div class="lobby-field col">
        <span class="lobby-label">① 粘贴房主的邀请码</span>
        <textarea class="lobby-text" data-f="offer" placeholder="粘贴邀请码…"></textarea>
        <button class="cn sm" data-act="genanswer">生成应答码</button>
      </div>
      <div class="lobby-field col">
        <span class="lobby-label">② 复制应答码发回房主</span>
        <textarea class="lobby-text" data-f="answer" readonly></textarea>
        <button class="cn ghost sm" data-act="copyanswer">复制应答码</button>
      </div>
      <div class="lobby-row"><button class="cn ghost sm" data-act="cancel">取消</button></div>
    `;
    el.querySelector('[data-act="genanswer"]')!.addEventListener('click', () => {
      const t = (el.querySelector('[data-f="offer"]') as HTMLTextAreaElement).value;
      void this.session.submitManualOfferClient(t);
    });
    el.querySelector('[data-act="copyanswer"]')!.addEventListener('click', () => this.copy(this.session.state.manualAnswerText ?? ''));
    el.querySelector('[data-act="cancel"]')!.addEventListener('click', () => { this.session.cancel(); this.show('menu'); });
    return el;
  }

  private buildConnected(parent: HTMLElement): HTMLElement {
    const el = this.mkView(parent, 'connected');
    el.innerHTML = `
      <div class="lobby-title">已连接</div>
      <div class="lobby-players" data-f="conninfo"></div>
      <div class="lobby-hint" data-f="connthint"></div>
      <div class="lobby-row">
        <button class="cn sm" data-act="start">进入深宅</button>
        <button class="cn ghost sm" data-act="cancel">断开</button>
      </div>
    `;
    el.querySelector('[data-act="start"]')!.addEventListener('click', () => {
      this.opts.onNetStart(this.session.state.mode, this.session);
    });
    el.querySelector('[data-act="cancel"]')!.addEventListener('click', () => { this.session.cancel(); this.show('menu'); });
    return el;
  }

  private buildFailed(parent: HTMLElement): HTMLElement {
    const el = this.mkView(parent, 'failed');
    el.innerHTML = `
      <div class="lobby-title">连接失败</div>
      <div class="lobby-error" data-f="failmsg"></div>
      <div class="lobby-row">
        <button class="cn ghost sm" data-act="retry">重试</button>
        <button class="cn ghost sm" data-act="manual">手动邀请码</button>
        <button class="cn" data-act="single">单机模式</button>
      </div>
    `;
    el.querySelector('[data-act="retry"]')!.addEventListener('click', () => this.show('menu'));
    el.querySelector('[data-act="manual"]')!.addEventListener('click', () => {
      if (this.session.state.mode === 'host') void this.session.startManualHost();
      else this.session.startManualClient();
    });
    el.querySelector('[data-act="single"]')!.addEventListener('click', () => this.opts.onSingle());
    return el;
  }

  private setError(msg: string): void {
    this.errorEl.textContent = msg;
    this.errorEl.classList.toggle('hidden', !msg);
  }

  private show(name: string): void {
    for (const key of Object.keys(this.views)) this.views[key].classList.add('hidden');
    this.views[name]?.classList.remove('hidden');
  }

  private async copy(text: string): Promise<void> {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
  }

  render(s: SessionState): void {
    this.errorEl.textContent = s.error ?? '';
    this.errorEl.classList.toggle('hidden', !s.error);

    const provider = s.providerName ? `信令：${s.providerName}` : '';
    switch (s.phase) {
      case 'idle':
        this.show('menu');
        this.statusEl.textContent = '';
        break;
      case 'connecting-signaling':
        this.statusEl.textContent = '正在连接信令服务…';
        if (s.mode === 'host') this.show('host');
        else this.show('discover');
        break;
      case 'signaling-failed':
        this.statusEl.textContent = provider;
        this.show('failed');
        break;
      case 'hosting':
        this.statusEl.textContent = provider;
        this.show('host');
        (this.views.host.querySelector('[data-f="link"]') as HTMLElement).textContent = s.link ?? '';
        (this.views.host.querySelector('[data-f="code"]') as HTMLElement).textContent = s.shortCode ?? '';
        (this.views.host.querySelector('[data-f="players"]') as HTMLElement).textContent = String(s.players + 1);
        break;
      case 'discovering':
        this.statusEl.textContent = provider;
        this.show('discover');
        this.renderDiscoverList(s);
        break;
      case 'joining':
        this.statusEl.textContent = '正在加入房间…';
        this.show('discover');
        break;
      case 'manual-host':
        this.show('manualHost');
        (this.views.manualHost.querySelector('[data-f="offer"]') as HTMLTextAreaElement).value = s.manualOfferText ?? '';
        break;
      case 'manual-client':
        this.show('manualClient');
        break;
      case 'connected': {
        this.show('connected');
        const startBtn = this.views.connected.querySelector('[data-act="start"]') as HTMLElement;
        if (s.mode === 'host') {
          (this.views.connected.querySelector('[data-f="conninfo"]') as HTMLElement).textContent = `已连接 ${s.players} 名队友`;
          (this.views.connected.querySelector('[data-f="connthint"]') as HTMLElement).textContent = '队友就绪后即可进入深宅';
          startBtn.style.display = '';
        } else {
          (this.views.connected.querySelector('[data-f="conninfo"]') as HTMLElement).textContent = '已加入房间';
          (this.views.connected.querySelector('[data-f="connthint"]') as HTMLElement).textContent = '正在进入深宅…';
          startBtn.style.display = 'none';
          if (!this.clientStarted) {
            this.clientStarted = true;
            this.opts.onNetStart('client', this.session);
          }
        }
        break;
      }
      case 'failed':
        this.show('failed');
        (this.views.failed.querySelector('[data-f="failmsg"]') as HTMLElement).textContent = s.error ?? '连接失败';
        break;
      case 'closed':
        this.show('menu');
        this.statusEl.textContent = '';
        break;
      default:
        break;
    }
  }

  private renderDiscoverList(s: SessionState): void {
    const list = this.views.discover.querySelector('.join-list') as HTMLElement;
    list.innerHTML = '';
    if (s.discoveredRooms.length === 0) {
      list.innerHTML = '<div class="lobby-hint">暂未发现可加入房间。可粘贴邀请链接/房间码，或让房主创建房间。</div>';
      return;
    }
    for (const room of s.discoveredRooms) {
      const row = document.createElement('div');
      row.className = 'lobby-roomrow';
      const label = document.createElement('span');
      label.textContent = `房间 ${room.roomId.slice(0, 6)}… · ${room.current}/${room.capacity} 人`;
      const btn = document.createElement('button');
      btn.className = 'cn ghost sm';
      btn.textContent = '加入';
      btn.addEventListener('click', () => void this.session.joinRoom(room.roomId));
      row.appendChild(label);
      row.appendChild(btn);
      list.appendChild(row);
    }
    if (s.discoveredRooms.length === 1) {
      const hint = document.createElement('div');
      hint.className = 'lobby-hint';
      hint.textContent = '发现唯一可加入房间，自动加入中…';
      list.appendChild(hint);
    }
  }

  tryAutoJoinFromUrl(): boolean {
    const roomId = parseInviteLink(location.href);
    if (roomId) {
      void this.session.startClient(roomId);
      return true;
    }
    return false;
  }

  hide(): void {
    this.box.classList.add('hidden');
  }

  showLobby(): void {
    this.box.classList.remove('hidden');
    this.show('menu');
  }
}