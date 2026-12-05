import { MahjongGame, Claim, HandResult, botChooseDiscard, botChooseClaim, botSelfAction, tileName } from '../engine/index.js';
import { VoidDeckTable } from '../scene/voidDeckTable.js';
import { HUD } from '../ui/hud.js';
import { playChime, playClack, playDraw, playGong } from '../audio/sfx.js';
import { Voice } from '../voice/voice.js';
import { planBotReaction } from './voiceBridge.js';
import { TeachingCoach, TeachingHint } from './teaching.js';
import { BotBanterScheduler } from './banter.js';

export interface GameControllerOptions {
  voice?: Voice;
  autoStart?: boolean;
  teachingCoach?: TeachingCoach;
  banterScheduler?: BotBanterScheduler;
  onTeachingHint?: (hint: TeachingHint) => void;
  onHandEnded?: (result: HandResult) => void;
}

export class GameController {
  public game: MahjongGame;
  private table: VoidDeckTable;
  private hud: HUD;
  private voice: Voice | null;
  private teachingCoach: TeachingCoach | null;
  private banterScheduler: BotBanterScheduler;
  private onTeachingHint: ((hint: TeachingHint) => void) | null;
  private onHandEnded: ((result: HandResult) => void) | null;
  private autoplay: boolean = false;
  private delayMs: number = 700;
  private handNumber = 0;
  private started = false;
  private handEndReported = false;

  private actionTimeout: ReturnType<typeof setTimeout> | null = null;
  private seenEvents = 0;

  constructor(table: VoidDeckTable, hud: HUD, options: GameControllerOptions = {}) {
    this.table = table;
    this.hud = hud;
    this.voice = options.voice ?? null;
    this.teachingCoach = options.teachingCoach ?? null;
    this.banterScheduler = options.banterScheduler ?? new BotBanterScheduler();
    this.onTeachingHint = options.onTeachingHint ?? null;
    this.onHandEnded = options.onHandEnded ?? null;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autoplay') === '1') {
      this.autoplay = true;
      this.delayMs = 60;
    }

    this.game = new MahjongGame({ seed: Date.now() });
    (window as any).__game = this.game;

    this.table.onClickDiscard = (tileId: number) => {
      if (this.started && this.game.phase === 'discard' && this.game.turn === 0 && !this.autoplay) {
        try {
          this.game.discard(0, tileId);
          this.hud.hideClaimOptions();
          this.table.syncGame(this.game);
          this.hud.update(this.game);
          this.step();
        } catch (e) {
          console.error(e);
        }
      }
    };

    this.hud.onClaimDecision = (claim: Claim) => {
      this.resolveAllClaims(claim);
    };

    this.hud.onPlayAgain = () => {
      if (this.actionTimeout) clearTimeout(this.actionTimeout);
      this.voice?.stop();
      this.hud.clearBotSpeech();
      this.teachingCoach?.resetHand();
      this.banterScheduler.resetHand();
      this.handEndReported = false;
      this.handNumber += 1;
      this.game = new MahjongGame({ seed: Date.now() });
      (window as any).__game = this.game;
      this.seenEvents = 0;
      this.hud.hideResult();
      this.table.syncGame(this.game);
      this.hud.update(this.game);
      this.step();
    };

    this.table.syncGame(this.game);
    this.hud.update(this.game);

    const shouldStart = options.autoStart !== false || this.autoplay;
    if (shouldStart) {
      this.start();
    }
  }

  public start() {
    if (this.started) return;
    this.started = true;
    this.step();
  }

  public isStarted(): boolean {
    return this.started;
  }

  private schedule(fn: () => void, ms: number = this.delayMs) {
    if (this.actionTimeout) clearTimeout(this.actionTimeout);
    this.actionTimeout = setTimeout(fn, ms);
  }

  private checkEventsForCombos() {
    const start = this.seenEvents;
    this.seenEvents = this.game.events.length;
    for (let i = start; i < this.game.events.length; i++) {
      const e = this.game.events[i];
      if (e.type === 'discard') {
        playClack();
      } else if (e.type === 'draw' && e.seat === 0) {
        playDraw();
      } else if (e.type === 'pung') {
        playChime();
        this.table.triggerComboFlash();
        this.hud.triggerComboFlash('PUNG!');
      } else if (e.type === 'kong') {
        playChime();
        this.table.triggerComboFlash();
        this.hud.triggerComboFlash('KONG!');
      } else if (e.type === 'chow') {
        playChime();
        this.table.triggerComboFlash();
        this.hud.triggerComboFlash('CHOW!');
      } else if (e.type === 'win') {
        playGong();
        this.table.triggerComboFlash();
        this.hud.triggerComboFlash('HUAT AH!');
      }

      if (this.voice && !this.autoplay) {
        const teasePlan = this.banterScheduler.maybePlanTease(e);
        const plan = teasePlan ?? planBotReaction(e, this.game, this.handNumber);
        if (plan) {
          void this.voice.react(plan.seat, plan.event, plan.detail);
        }
      }
    }
  }

  public step() {
    this.checkEventsForCombos();

    if (this.game.phase === 'ended') {
      this.hud.hideClaimOptions();
      this.hud.showResult(this.game);
      if (!this.handEndReported && this.game.result) {
        this.handEndReported = true;
        this.onHandEnded?.(this.game.result);
      }
      return;
    }

    if (this.game.phase === 'draw') {
      this.game.draw();
      this.checkEventsForCombos();
      this.table.syncGame(this.game);
      this.hud.update(this.game);
      this.schedule(() => this.step(), this.delayMs / 2);
      return;
    }

    if (this.game.phase === 'discard') {
      const seat = this.game.turn;

      if (seat === 0 && !this.autoplay) {
        // Human's turn to discard
        // Check for self win / self kong
        // Self-drawn win / kong buttons. Discarding a tile (click) skips them.
        const options: { type: string, text: string, claim: Claim }[] = [];
        const canSelfWin = this.game.canSelfWin(0);
        if (canSelfWin) {
          options.push({ type: 'win', text: 'Win (self-drawn)', claim: { type: 'win' } });
        }
        const kongs = this.game.selfKongOptions(0);
        if (kongs.length > 0) {
          options.push({ type: 'kong', text: 'Kong', claim: { type: 'kong' } });
        }
        if (options.length > 0) {
          this.hud.onClaimDecision = (claim: Claim) => {
            if (claim.type === 'win') this.game.declareSelfWin(0);
            else if (claim.type === 'kong') this.game.declareSelfKong(0, kongs[0]);
            this.table.syncGame(this.game);
            this.hud.update(this.game);
            this.step();
          };
          this.hud.showClaimOptions(options);
          const hint = this.teachingCoach?.evaluateSelfTurn(
            { canSelfWin, selfKongKeys: kongs, lastDrawn: this.game.lastDrawn },
            Date.now(),
            `${this.handNumber}:${this.game.events.length}`,
          );
          if (hint) {
            this.onTeachingHint?.(hint);
            void this.voice?.speakText(hint.text, { seat: 0, voice: 'Aoede', priority: true });
          }
        } else {
          this.hud.hideClaimOptions();
        }

        // Wait for click on table...
        return;
      } else {
        // Bot or Autoplay human
        this.schedule(() => {
          const selfAction = botSelfAction(this.game, seat);
          if (selfAction) {
            if (selfAction.type === 'win') this.game.declareSelfWin(seat);
            else if (selfAction.type === 'kong') this.game.declareSelfKong(seat, selfAction.key);
          } else {
            const discardId = botChooseDiscard(this.game, seat);
            this.game.discard(seat, discardId);
          }
          this.table.syncGame(this.game);
          this.hud.update(this.game);
          this.step();
        });
      }
      return;
    }

    if (this.game.phase === 'claim') {
      const discarder = this.game.lastDiscard!.from;

      if (discarder !== 0 && !this.autoplay) {
        const opts = this.game.claimOptions(0);
        const hasOptions = opts.win || opts.kong || opts.pung || opts.chows.length > 0;
        if (hasOptions) {
          const buttons: { type: string, text: string, claim: Claim }[] = [];
          if (opts.win) buttons.push({ type: 'win', text: 'Win', claim: { type: 'win' } });
          if (opts.kong) buttons.push({ type: 'kong', text: 'Kong', claim: { type: 'kong' } });
          if (opts.pung) buttons.push({ type: 'pung', text: 'Pung', claim: { type: 'pung' } });
          if (opts.chows.length > 0) {
            for (const c of opts.chows) {
              buttons.push({ type: 'chow', text: `Chow ${tileName(c[0])}, ${tileName(c[1])}`, claim: { type: 'chow', chowTiles: c } });
            }
          }
          buttons.push({ type: 'pass', text: 'Pass', claim: { type: 'pass' } });

          this.hud.onClaimDecision = (claim: Claim) => {
            this.resolveAllClaims(claim);
          };
          this.hud.showClaimOptions(buttons);
          const hint = this.teachingCoach?.evaluateClaim(
            { options: opts, discardTile: this.game.lastDiscard!.tile },
            Date.now(),
            `${this.handNumber}:${this.game.events.length}`,
          );
          if (hint) {
            this.onTeachingHint?.(hint);
            void this.voice?.speakText(hint.text, { seat: 0, voice: 'Aoede', priority: true });
          }
          return; // Wait for human UI decision
        }
      }

      // No human options or autoplay, resolve immediately (with slight delay)
      this.schedule(() => {
        this.resolveAllClaims({ type: 'pass' });
      }, this.delayMs / 2);
    }
  }

  private resolveAllClaims(humanClaim: Claim) {
    const claims: Record<number, Claim> = {};
    for (let i = 0; i < 4; i++) {
      if (i === this.game.lastDiscard!.from) continue;
      if (i === 0 && !this.autoplay) {
        claims[0] = humanClaim;
      } else {
        claims[i] = botChooseClaim(this.game, i);
      }
    }
    
    this.game.resolveClaims(claims);
    
    this.table.syncGame(this.game);
    this.hud.update(this.game);
    this.step();
  }
}
