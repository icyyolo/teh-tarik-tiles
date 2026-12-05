import { MahjongGame, Claim, tileName } from '../engine/index.js';
import { isMuted, toggleMute } from '../audio/sfx.js';

export type BannerVariant = 'chow' | 'pung' | 'kong' | 'win' | 'default';

export interface BannerContent {
  main: string;
  sub: string;
  variant: BannerVariant;
}

/** Maps an incoming combo/banner text string into CNY banner display copy. */
export function resolveBannerContent(text: string): BannerContent {
  const upper = text.trim().toUpperCase();
  if (upper.includes('CHOW') || text.includes('上')) {
    return { main: '上!', sub: 'CHOW', variant: 'chow' };
  }
  if (upper.includes('PUNG') || text.includes('碰')) {
    return { main: '碰!', sub: 'PUNG', variant: 'pung' };
  }
  if (upper.includes('KONG') || text.includes('杠')) {
    return { main: '杠!', sub: 'KONG', variant: 'kong' };
  }
  if (upper.includes('WIN') || upper.includes('HUAT') || text.includes('胡')) {
    return { main: '胡! HUAT AH!', sub: 'WIN', variant: 'win' };
  }
  return { main: text, sub: '', variant: 'default' };
}

export class HUD {
  private turnIndicator = document.getElementById('turn-indicator')!;
  private tilesLeft = document.getElementById('tiles-left')!;
  private muteBtn = document.getElementById('mute-btn') as HTMLButtonElement | null;
  private statusLine = document.getElementById('status-line')!;
  private botPlatesRoot = document.getElementById('bot-plates');
  private claimBar = document.getElementById('claim-bar')!;
  private comboFlash = document.getElementById('combo-flash')!;
  private resultPanel = document.getElementById('result-panel')!;
  private bannerHideTimer: ReturnType<typeof setTimeout> | null = null;
  private botPlates = new Map<1 | 2 | 3, { root: HTMLElement; windEl: HTMLElement; nameEl: HTMLElement; bubbleEl: HTMLElement }>();
  private botSpeechTimers = new Map<1 | 2 | 3, ReturnType<typeof setTimeout>>();
  private viewerSeat = 0;
  private seatNames: string[] = ['You', 'Auntie Mei', 'Uncle Lim', 'Ah Boy'];

  public onClaimDecision: ((claim: Claim) => void) | null = null;
  public onPlayAgain: (() => void) | null = null;

  constructor() {
    this.initBotPlates();

    // Result panel structure
    this.resultPanel.innerHTML = `
      <h2 id="result-title"></h2>
      <ul id="result-tai-list" class="tai-list"></ul>
      <div id="result-total" class="result-total"></div>
      <button id="play-again-btn">PLAY AGAIN</button>
    `;
    document.getElementById('play-again-btn')!.addEventListener('click', () => {
      if (this.onPlayAgain) this.onPlayAgain();
    });

    if (this.muteBtn) {
      this.syncMuteButton(isMuted());
      this.muteBtn.addEventListener('click', () => {
        const nowMuted = toggleMute();
        this.syncMuteButton(nowMuted);
      });
    }

    this.comboFlash.addEventListener('animationend', () => {
      this.hideBanner();
    });
  }

  private initBotPlates() {
    if (!this.botPlatesRoot) return;
    this.botPlatesRoot.replaceChildren();
    const specs: Array<{ seat: 1 | 2 | 3; name: string; windChar: string }> = [
      { seat: 1, name: 'Auntie Mei', windChar: '南' },
      { seat: 2, name: 'Uncle Lim', windChar: '西' },
      { seat: 3, name: 'Ah Boy', windChar: '北' },
    ];
    for (const spec of specs) {
      const root = document.createElement('div');
      root.className = `bot-plate bot-plate--${spec.seat}`;
      root.dataset.seat = String(spec.seat);

      const bubbleEl = document.createElement('div');
      bubbleEl.className = 'bot-bubble hidden';
      bubbleEl.setAttribute('role', 'status');

      const card = document.createElement('div');
      card.className = 'bot-plate-card';

      const windEl = document.createElement('span');
      windEl.className = 'bot-plate-wind';
      windEl.textContent = spec.windChar;

      const nameEl = document.createElement('span');
      nameEl.className = 'bot-plate-name';
      nameEl.textContent = spec.name;

      const eqEl = document.createElement('span');
      eqEl.className = 'bot-voice-bars';
      eqEl.setAttribute('aria-hidden', 'true');
      eqEl.innerHTML = '<i></i><i></i><i></i>';

      card.append(windEl, nameEl, eqEl);
      root.append(bubbleEl, card);
      this.botPlatesRoot.append(root);
      this.botPlates.set(spec.seat, { root, windEl, nameEl, bubbleEl });
    }
  }

  private visualSlot(seat: number): 1 | 2 | 3 | null {
    const v = (((seat - this.viewerSeat) % 4) + 4) % 4;
    if (v === 1 || v === 2 || v === 3) return v;
    return null;
  }

  public setSeatContext(viewerSeat: number, names: readonly string[]) {
    this.viewerSeat = viewerSeat;
    this.seatNames = [
      names[0] ?? 'You',
      names[1] ?? 'Auntie Mei',
      names[2] ?? 'Uncle Lim',
      names[3] ?? 'Ah Boy',
    ];
    for (const vSlot of [1, 2, 3] as const) {
      const plate = this.botPlates.get(vSlot);
      if (!plate) continue;
      const absSeat = (this.viewerSeat + vSlot) % 4;
      plate.nameEl.textContent = this.seatNames[absSeat];
    }
  }

  public showBotSpeech(seat: number, text: string, durationMs = 3000) {
    const slot = this.visualSlot(seat);
    if (!slot) return;
    const plate = this.botPlates.get(slot);
    if (!plate) return;

    const existing = this.botSpeechTimers.get(slot);
    if (existing) clearTimeout(existing);

    plate.bubbleEl.textContent = text;
    plate.bubbleEl.classList.remove('hidden');
    // Trigger CSS transition cleanly
    void plate.bubbleEl.offsetWidth;
    plate.bubbleEl.classList.add('is-visible');

    const holdMs = Math.max(durationMs + 450, 2800);
    const timer = setTimeout(() => {
      this.hideBotSpeech(slot);
    }, holdMs);
    this.botSpeechTimers.set(slot, timer);
  }

  public hideBotSpeech(slot: 1 | 2 | 3) {
    const existing = this.botSpeechTimers.get(slot);
    if (existing) {
      clearTimeout(existing);
      this.botSpeechTimers.delete(slot);
    }
    const plate = this.botPlates.get(slot);
    if (!plate) return;
    plate.bubbleEl.classList.remove('is-visible');
    plate.bubbleEl.classList.add('hidden');
  }

  public setBotTalking(seat: number, on: boolean) {
    const slot = this.visualSlot(seat);
    if (!slot) return;
    const plate = this.botPlates.get(slot);
    if (!plate) return;
    plate.root.classList.toggle('is-talking', on);
  }

  public clearBotSpeech() {
    for (const slot of [1, 2, 3] as const) {
      this.hideBotSpeech(slot);
      const plate = this.botPlates.get(slot);
      plate?.root.classList.remove('is-talking');
    }
  }

  public setStatusText(text: string) {
    this.statusLine.textContent = text;
  }

  private syncMuteButton(muted: boolean) {
    if (!this.muteBtn) return;
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    this.muteBtn.title = muted ? 'Unmute sound' : 'Mute sound';
  }

  private hideBanner() {
    if (this.bannerHideTimer) {
      clearTimeout(this.bannerHideTimer);
      this.bannerHideTimer = null;
    }
    this.comboFlash.classList.remove('cny-banner-active');
    this.comboFlash.classList.add('hidden');
  }

  public update(game: MahjongGame) {
    // Turn Indicator
    const names = this.seatNames;
    const winds = ['East', 'South', 'West', 'North'];
    const windChars = ['東', '南', '西', '北'];
    let turnHtml = '';
    for (let i = 0; i < 4; i++) {
      const p = game.players[i];
      const active = game.turn === i ? 'active-seat' : '';
      const label = i === this.viewerSeat ? `${names[i]} (You)` : names[i];
      const display = names[i] === 'You' && i === this.viewerSeat ? 'You' : label;
      turnHtml += `<span class="${active}">${display} (${winds[p.seatWind]})</span>`;
      if (i < 3) turnHtml += ' | ';
    }
    this.turnIndicator.innerHTML = turnHtml;

    // Update floating nameplates relative to viewerSeat
    for (const vSlot of [1, 2, 3] as const) {
      const plate = this.botPlates.get(vSlot);
      if (!plate) continue;
      const absSeat = (this.viewerSeat + vSlot) % 4;
      plate.windEl.textContent = windChars[game.players[absSeat].seatWind] ?? '南';
      plate.nameEl.textContent = names[absSeat];
      plate.root.classList.toggle('is-active', game.phase !== 'ended' && game.turn === absSeat);
    }

    // Tiles left
    this.tilesLeft.textContent = `Tiles: ${game.tilesLeft()}`;

    // Status
    if (game.phase === 'ended') {
      this.statusLine.textContent = 'Hand Ended';
    } else if (game.phase === 'discard') {
      if (game.turn === this.viewerSeat) {
        this.statusLine.textContent = 'Your turn — tap a tile to discard';
      } else {
        this.statusLine.textContent = `${names[game.turn]} is thinking...`;
      }
    } else if (game.phase === 'claim') {
      if (game.lastDiscard) {
        this.statusLine.textContent = `${names[game.lastDiscard.from]} discarded ${tileName(game.lastDiscard.tile)}`;
      }
    } else {
      this.statusLine.textContent = 'Drawing...';
    }
  }

  public showClaimOptions(options: { type: string, text: string, claim: Claim }[]) {
    this.claimBar.innerHTML = '';
    this.claimBar.classList.remove('hidden');

    for (const opt of options) {
      const btn = document.createElement('button');
      btn.className = 'claim-btn';
      btn.textContent = opt.text;
      btn.addEventListener('click', () => {
        this.claimBar.classList.add('hidden');
        if (this.onClaimDecision) this.onClaimDecision(opt.claim);
      });
      this.claimBar.appendChild(btn);
    }
  }

  public hideClaimOptions() {
    this.claimBar.classList.add('hidden');
  }

  public triggerComboFlash(text: string) {
    const banner = resolveBannerContent(text);
    this.comboFlash.textContent = '';

    const mainEl = document.createElement('span');
    mainEl.className = 'cny-banner-main';
    mainEl.textContent = banner.main;
    this.comboFlash.appendChild(mainEl);

    if (banner.sub) {
      const subEl = document.createElement('span');
      subEl.className = 'cny-banner-sub';
      subEl.textContent = banner.sub;
      this.comboFlash.appendChild(subEl);
    }

    this.comboFlash.classList.remove(
      'hidden',
      'cny-banner-active',
      'cny-banner--chow',
      'cny-banner--pung',
      'cny-banner--kong',
      'cny-banner--win',
      'cny-banner--default',
    );
    this.comboFlash.classList.add(`cny-banner--${banner.variant}`);

    // Restart CSS keyframe animation cleanly on rapid consecutive triggers
    void this.comboFlash.offsetWidth;
    this.comboFlash.classList.add('cny-banner-active');

    if (this.bannerHideTimer) clearTimeout(this.bannerHideTimer);
    this.bannerHideTimer = setTimeout(() => {
      this.hideBanner();
    }, 1150);
  }

  public showResult(game: MahjongGame, playAgainLabel = 'PLAY AGAIN') {
    this.resultPanel.classList.remove('hidden');
    const title = document.getElementById('result-title')!;
    const list = document.getElementById('result-tai-list')!;
    const total = document.getElementById('result-total')!;
    const playBtn = document.getElementById('play-again-btn') as HTMLButtonElement | null;
    if (playBtn) playBtn.textContent = playAgainLabel;
    const names = this.seatNames;

    if (game.result?.reason === 'draw') {
      title.textContent = 'Draw Game — Wall ran out';
      list.innerHTML = '';
      total.textContent = '';
    } else if (game.result?.reason === 'win') {
      const r = game.result;
      const winner = r.winner!;
      const how = r.selfDrawn ? 'self-drawn' : r.from === 0 ? 'on your discard' : `on ${names[r.from!]}'s discard`;
      const tile = r.winningTile ? tileName(r.winningTile) : '';
      title.innerHTML = `${winner === this.viewerSeat ? 'You win!' : `${names[winner]} wins!`}<div class="result-sub">${tile} ${how}</div>`;

      list.innerHTML = '';
      if (r.items.length === 0) {
        const li = document.createElement('li');
        const nameSpan = document.createElement('span');
        nameSpan.textContent = 'No tai this time (chicken hand)';
        const taiSpan = document.createElement('span');
        taiSpan.textContent = '0 Tai';
        li.append(nameSpan, ' ', taiSpan);
        list.appendChild(li);
      }
      r.items.forEach(item => {
        const li = document.createElement('li');
        const nameSpan = document.createElement('span');
        nameSpan.textContent = item.name;
        const taiSpan = document.createElement('span');
        taiSpan.textContent = `${item.tai} Tai`;
        li.append(nameSpan, ' ', taiSpan);
        list.appendChild(li);
      });

      const raw = r.items.reduce((a, b) => a + b.tai, 0);
      total.textContent = `Total: ${r.tai} Tai${raw > r.tai ? ' (capped at 5)' : ''}`;
    }
  }

  public hideResult() {
    this.resultPanel.classList.add('hidden');
  }
}
