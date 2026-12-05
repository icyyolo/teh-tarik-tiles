import { MahjongGame, Claim, tileName } from '../engine/index.js';

export class HUD {
  private turnIndicator = document.getElementById('turn-indicator')!;
  private tilesLeft = document.getElementById('tiles-left')!;
  private statusLine = document.getElementById('status-line')!;
  private claimBar = document.getElementById('claim-bar')!;
  private comboFlash = document.getElementById('combo-flash')!;
  private resultPanel = document.getElementById('result-panel')!;

  public onClaimDecision: ((claim: Claim) => void) | null = null;
  public onPlayAgain: (() => void) | null = null;

  constructor() {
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
  }

  public update(game: MahjongGame) {
    // Turn Indicator
    const names = ['You', 'Auntie Mei', 'Uncle Lim', 'Ah Boy'];
    const winds = ['East', 'South', 'West', 'North'];
    let turnHtml = '';
    for (let i = 0; i < 4; i++) {
      const p = game.players[i];
      const active = game.turn === i ? 'active-seat' : '';
      turnHtml += `<span class="${active}">${names[i]} (${winds[p.seatWind]})</span>`;
      if (i < 3) turnHtml += ' | ';
    }
    this.turnIndicator.innerHTML = turnHtml;

    // Tiles left
    this.tilesLeft.textContent = `Tiles: ${game.tilesLeft()}`;

    // Status
    if (game.phase === 'ended') {
      this.statusLine.textContent = 'Hand Ended';
    } else if (game.phase === 'discard') {
      if (game.turn === 0) {
        this.statusLine.textContent = 'Your turn — click a tile to discard';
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
    this.comboFlash.textContent = text;
    this.comboFlash.classList.remove('hidden');
    this.comboFlash.classList.add('show');
    setTimeout(() => {
      this.comboFlash.classList.remove('show');
      setTimeout(() => {
        this.comboFlash.classList.add('hidden');
      }, 200);
    }, 1000);
  }

  public showResult(game: MahjongGame) {
    this.resultPanel.classList.remove('hidden');
    const title = document.getElementById('result-title')!;
    const list = document.getElementById('result-tai-list')!;
    const total = document.getElementById('result-total')!;
    const names = ['You', 'Auntie Mei', 'Uncle Lim', 'Ah Boy'];

    if (game.result?.reason === 'draw') {
      title.textContent = 'Draw Game — Wall ran out';
      list.innerHTML = '';
      total.textContent = '';
    } else if (game.result?.reason === 'win') {
      const r = game.result;
      const winner = r.winner!;
      const how = r.selfDrawn ? 'self-drawn' : `on ${names[r.from!]}'s discard`;
      const tile = r.winningTile ? tileName(r.winningTile) : '';
      title.innerHTML = `${winner === 0 ? 'You win!' : `${names[winner]} wins!`}<div class="result-sub">${tile} ${how}</div>`;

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
