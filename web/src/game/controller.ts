import {
  MahjongGame,
  Claim,
  HandResult,
  botChooseDiscard,
  botChooseClaim,
  botSelfAction,
  tileName,
} from '../engine/index.js';
import { VoidDeckTable } from '../scene/voidDeckTable.js';
import { HUD } from '../ui/hud.js';
import { playChime, playClack, playDraw, playGong } from '../audio/sfx.js';
import { Voice } from '../voice/voice.js';
import { planBotReaction } from './voiceBridge.js';
import { TeachingCoach, TeachingHint } from './teaching.js';
import { BotBanterScheduler } from './banter.js';
import type { RoomClient, RoomSessionState } from '../multiplayer/roomClient.js';
import {
  SeatIndex,
  assembleResolvedClaims,
  getPendingHumanClaimSeats,
  replayRoomGame,
} from '../multiplayer/roomLogic.js';

export interface GameControllerOptions {
  voice?: Voice;
  autoStart?: boolean;
  teachingCoach?: TeachingCoach;
  banterScheduler?: BotBanterScheduler;
  roomClient?: RoomClient;
  onTeachingHint?: (hint: TeachingHint) => void;
  onHandEnded?: (result: HandResult, viewerSeat: number) => void;
  onPlayerMeld?: (meldType: 'chow' | 'pung' | 'kong') => void;
}

export class GameController {
  public game: MahjongGame;
  public viewerSeat: SeatIndex = 0;

  private table: VoidDeckTable;
  private hud: HUD;
  private voice: Voice | null;
  private teachingCoach: TeachingCoach | null;
  private banterScheduler: BotBanterScheduler;
  private roomClient: RoomClient | null;
  private onTeachingHint: ((hint: TeachingHint) => void) | null;
  private onHandEnded: ((result: HandResult, viewerSeat: number) => void) | null;
  private onPlayerMeld: ((meldType: 'chow' | 'pung' | 'kong') => void) | null;

  private autoplay = false;
  private delayMs = 700;
  private handNumber = 0;
  private started = false;
  private handEndReported = false;

  private actionTimeout: ReturnType<typeof setTimeout> | null = null;
  private roomBotTimeout: ReturnType<typeof setTimeout> | null = null;
  private seenEvents = 0;

  private roomSession: RoomSessionState | null = null;
  private roomHandKey: string | null = null;
  private roomBusy = false;

  constructor(table: VoidDeckTable, hud: HUD, options: GameControllerOptions = {}) {
    this.table = table;
    this.hud = hud;
    this.voice = options.voice ?? null;
    this.teachingCoach = options.teachingCoach ?? null;
    this.banterScheduler = options.banterScheduler ?? new BotBanterScheduler();
    this.roomClient = options.roomClient ?? null;
    this.onTeachingHint = options.onTeachingHint ?? null;
    this.onHandEnded = options.onHandEnded ?? null;
    this.onPlayerMeld = options.onPlayerMeld ?? null;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autoplay') === '1') {
      this.autoplay = true;
      this.delayMs = 60;
    }

    this.game = new MahjongGame({ seed: Date.now() });
    (window as any).__game = this.game;

    this.table.onClickDiscard = (tileId: number) => {
      if (this.isInPlayingRoom()) {
        this.handleRoomDiscardClick(tileId);
        return;
      }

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
      if (this.isInPlayingRoom()) {
        if (this.roomSession?.isHost && this.roomClient) {
          void this.roomClient.startHand();
        } else {
          this.hud.setStatusText('Waiting for host to deal the next hand…');
        }
        return;
      }
      this.startNewSoloHand();
    };

    this.table.syncGame(this.game);
    this.hud.update(this.game);

    if (this.roomClient) {
      this.roomClient.onChange((session) => {
        this.handleRoomSession(session);
      });
    }

    const shouldStart = options.autoStart !== false || this.autoplay;
    if (shouldStart) {
      this.start();
    }
  }

  public start() {
    if (this.started) return;
    this.started = true;
    if (!this.isInPlayingRoom()) {
      this.step();
    }
  }

  public isStarted(): boolean {
    return this.started || this.isInPlayingRoom();
  }

  public isLocalDiscardTurn(): boolean {
    if (this.autoplay) return false;
    if (this.isInPlayingRoom()) {
      return this.game.phase === 'discard' && this.game.turn === this.viewerSeat && !this.roomBusy;
    }
    return this.started && this.game.phase === 'discard' && this.game.turn === 0;
  }

  private isInPlayingRoom(): boolean {
    return Boolean(this.roomSession?.room && this.roomSession.room.status === 'playing');
  }

  private startNewSoloHand() {
    if (this.actionTimeout) clearTimeout(this.actionTimeout);
    if (this.roomBotTimeout) clearTimeout(this.roomBotTimeout);
    this.voice?.stop();
    this.hud.clearBotSpeech();
    this.teachingCoach?.resetHand();
    this.banterScheduler.resetHand();
    this.handEndReported = false;
    this.handNumber += 1;
    this.viewerSeat = 0;
    this.table.viewerSeat = 0;
    this.hud.setSeatContext(0, ['You', 'Auntie Mei', 'Uncle Lim', 'Ah Boy']);
    this.game = new MahjongGame({ seed: Date.now() });
    (window as any).__game = this.game;
    this.seenEvents = 0;
    this.hud.hideResult();
    this.table.syncGame(this.game);
    this.hud.update(this.game);
    if (this.started) {
      this.step();
    }
  }

  private handleRoomDiscardClick(tileId: number) {
    const room = this.roomSession?.room;
    if (!room || !this.roomClient || this.roomBusy) return;
    if (this.game.phase !== 'discard' || this.game.turn !== this.viewerSeat) return;

    this.roomBusy = true;
    this.hud.hideClaimOptions();
    void this.roomClient
      .appendAction({ type: 'discard', seat: this.viewerSeat, tileId }, room.actions.length)
      .catch((err) => console.error('[room] discard failed:', err))
      .finally(() => {
        this.roomBusy = false;
      });
  }

  private handleRoomSession(session: RoomSessionState) {
    if (this.roomBotTimeout) {
      clearTimeout(this.roomBotTimeout);
      this.roomBotTimeout = null;
    }

    const wasInRoom = this.roomHandKey !== null;
    this.roomSession = session;

    if (!session.room) {
      if (wasInRoom) {
        this.roomHandKey = null;
        this.startNewSoloHand();
      }
      return;
    }

    const room = session.room;
    const seat: SeatIndex = session.localSeat ?? 0;
    this.viewerSeat = seat;
    this.table.viewerSeat = seat;
    this.hud.setSeatContext(
      seat,
      room.seats.map((s) => s.name),
    );

    if (room.status !== 'playing') {
      return;
    }

    if (this.actionTimeout) {
      clearTimeout(this.actionTimeout);
      this.actionTimeout = null;
    }
    this.started = true;

    const handKey = `${room.code}:${room.handNumber}:${room.seed}`;
    const isNewHand = handKey !== this.roomHandKey;
    if (isNewHand) {
      this.roomHandKey = handKey;
      this.seenEvents = 0;
      this.handEndReported = false;
      this.teachingCoach?.resetHand();
      this.banterScheduler.resetHand();
      this.hud.hideResult();
      this.hud.clearBotSpeech();
      this.voice?.stop();
    }

    this.game = replayRoomGame(room.seed, room.actions);
    (window as any).__game = this.game;

    const botSeats = new Set<number>(room.seats.filter((s) => s.isBot).map((s) => s.seat));
    this.checkEventsForCombos(botSeats);
    this.table.syncGame(this.game);
    this.hud.update(this.game);

    if (this.game.phase === 'ended') {
      this.hud.hideClaimOptions();
      this.hud.showResult(this.game, session.isHost ? 'DEAL NEXT HAND' : 'WAITING FOR HOST');
      if (!this.handEndReported && this.game.result) {
        this.handEndReported = true;
        this.onHandEnded?.(this.game.result, this.viewerSeat);
      }
      return;
    }

    if (this.game.phase === 'discard') {
      const turnSeat = this.game.turn as SeatIndex;
      if (turnSeat === this.viewerSeat) {
        const options: { type: string; text: string; claim: Claim }[] = [];
        const canSelfWin = this.game.canSelfWin(this.viewerSeat);
        if (canSelfWin) {
          options.push({ type: 'win', text: 'Win (self-drawn)', claim: { type: 'win' } });
        }
        const kongs = this.game.selfKongOptions(this.viewerSeat);
        if (kongs.length > 0) {
          options.push({ type: 'kong', text: 'Kong', claim: { type: 'kong' } });
        }
        if (options.length > 0) {
          this.hud.onClaimDecision = (claim: Claim) => {
            if (!this.roomClient || this.roomBusy) return;
            this.roomBusy = true;
            const action =
              claim.type === 'win'
                ? ({ type: 'selfWin', seat: this.viewerSeat } as const)
                : ({ type: 'selfKong', seat: this.viewerSeat, key: kongs[0] } as const);
            void this.roomClient.appendAction(action, room.actions.length).finally(() => {
              this.roomBusy = false;
            });
          };
          this.hud.showClaimOptions(options);
          const hint = this.teachingCoach?.evaluateSelfTurn(
            { canSelfWin, selfKongKeys: kongs, lastDrawn: this.game.lastDrawn },
            Date.now(),
            `${handKey}:${this.game.events.length}`,
          );
          if (hint) {
            this.onTeachingHint?.(hint);
            void this.voice?.speakText(hint.text, { seat: 0, voice: 'Aoede', priority: true });
          }
        } else {
          this.hud.hideClaimOptions();
        }
        return;
      }

      this.hud.hideClaimOptions();
      const activeSeatMeta = room.seats[turnSeat];
      if (session.isHost && activeSeatMeta?.isBot && this.roomClient) {
        const expectedLen = room.actions.length;
        this.roomBotTimeout = setTimeout(() => {
          const selfAction = botSelfAction(this.game, turnSeat);
          const action = selfAction
            ? selfAction.type === 'win'
              ? ({ type: 'selfWin', seat: turnSeat } as const)
              : ({ type: 'selfKong', seat: turnSeat, key: selfAction.key } as const)
            : ({ type: 'discard', seat: turnSeat, tileId: botChooseDiscard(this.game, turnSeat) } as const);
          void this.roomClient?.appendAction(action, expectedLen);
        }, this.delayMs);
      }
      return;
    }

    if (this.game.phase === 'claim' && this.game.lastDiscard) {
      const discarder = this.game.lastDiscard.from;
      const myPending = room.pendingClaims?.[String(this.viewerSeat)];
      if (discarder !== this.viewerSeat && !myPending) {
        const opts = this.game.claimOptions(this.viewerSeat);
        const hasOptions = opts.win || opts.kong || opts.pung || opts.chows.length > 0;
        if (hasOptions) {
          const buttons: { type: string; text: string; claim: Claim }[] = [];
          if (opts.win) buttons.push({ type: 'win', text: 'Win', claim: { type: 'win' } });
          if (opts.kong) buttons.push({ type: 'kong', text: 'Kong', claim: { type: 'kong' } });
          if (opts.pung) buttons.push({ type: 'pung', text: 'Pung', claim: { type: 'pung' } });
          if (opts.chows.length > 0) {
            for (const c of opts.chows) {
              buttons.push({
                type: 'chow',
                text: `Chow ${tileName(c[0])}, ${tileName(c[1])}`,
                claim: { type: 'chow', chowTiles: c },
              });
            }
          }
          buttons.push({ type: 'pass', text: 'Pass', claim: { type: 'pass' } });

          this.hud.onClaimDecision = (claim: Claim) => {
            this.hud.setStatusText('Waiting for other players…');
            void this.roomClient?.submitPendingClaim(this.viewerSeat, claim);
          };
          this.hud.showClaimOptions(buttons);

          const hint = this.teachingCoach?.evaluateClaim(
            { options: opts, discardTile: this.game.lastDiscard.tile },
            Date.now(),
            `${handKey}:${this.game.events.length}`,
          );
          if (hint) {
            this.onTeachingHint?.(hint);
            void this.voice?.speakText(hint.text, { seat: 0, voice: 'Aoede', priority: true });
          }
        } else {
          this.hud.hideClaimOptions();
        }
      } else {
        this.hud.hideClaimOptions();
        if (myPending) {
          this.hud.setStatusText('Waiting for other players…');
        }
      }

      if (session.isHost && this.roomClient) {
        const waitingHumans = getPendingHumanClaimSeats(this.game, room.seats, room.pendingClaims ?? {});
        if (waitingHumans.length === 0) {
          const expectedLen = room.actions.length;
          const claims = assembleResolvedClaims(this.game, room.seats, room.pendingClaims ?? {});
          this.roomBotTimeout = setTimeout(() => {
            void this.roomClient?.appendAction({ type: 'resolveClaims', claims }, expectedLen);
          }, this.delayMs / 2);
        }
      }
    }
  }

  private schedule(fn: () => void, ms: number = this.delayMs) {
    if (this.actionTimeout) clearTimeout(this.actionTimeout);
    this.actionTimeout = setTimeout(fn, ms);
  }

  private checkEventsForCombos(botSeats?: ReadonlySet<number>) {
    const start = this.seenEvents;
    this.seenEvents = this.game.events.length;
    for (let i = start; i < this.game.events.length; i++) {
      const e = this.game.events[i];
      if (e.type === 'discard') {
        playClack();
      } else if (e.type === 'draw' && e.seat === this.viewerSeat) {
        playDraw();
      } else if (e.type === 'pung') {
        playChime();
        this.table.triggerComboFlash();
        this.hud.triggerComboFlash('PUNG!');
        if (e.seat === this.viewerSeat && !this.autoplay) this.onPlayerMeld?.('pung');
      } else if (e.type === 'kong') {
        playChime();
        this.table.triggerComboFlash();
        this.hud.triggerComboFlash('KONG!');
        if (e.seat === this.viewerSeat && !this.autoplay) this.onPlayerMeld?.('kong');
      } else if (e.type === 'chow') {
        playChime();
        this.table.triggerComboFlash();
        this.hud.triggerComboFlash('CHOW!');
        if (e.seat === this.viewerSeat && !this.autoplay) this.onPlayerMeld?.('chow');
      } else if (e.type === 'win') {
        playGong();
        this.table.triggerComboFlash();
        this.hud.triggerComboFlash('HUAT AH!');
      }

      if (this.voice && !this.autoplay) {
        const allowTease = !botSeats || botSeats.has(e.seat);
        const teasePlan = allowTease ? this.banterScheduler.maybePlanTease(e) : null;
        const validTease = teasePlan && (!botSeats || botSeats.has(teasePlan.seat)) ? teasePlan : null;
        const plan = validTease ?? planBotReaction(e, this.game, this.handNumber, botSeats);
        if (plan) {
          void this.voice.react(plan.seat, plan.event, plan.detail);
        }
      }
    }
  }

  public step() {
    if (this.isInPlayingRoom()) return;
    this.checkEventsForCombos();

    if (this.game.phase === 'ended') {
      this.hud.hideClaimOptions();
      this.hud.showResult(this.game);
      if (!this.handEndReported && this.game.result) {
        this.handEndReported = true;
        this.onHandEnded?.(this.game.result, 0);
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
        const options: { type: string; text: string; claim: Claim }[] = [];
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
        return;
      } else {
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
          const buttons: { type: string; text: string; claim: Claim }[] = [];
          if (opts.win) buttons.push({ type: 'win', text: 'Win', claim: { type: 'win' } });
          if (opts.kong) buttons.push({ type: 'kong', text: 'Kong', claim: { type: 'kong' } });
          if (opts.pung) buttons.push({ type: 'pung', text: 'Pung', claim: { type: 'pung' } });
          if (opts.chows.length > 0) {
            for (const c of opts.chows) {
              buttons.push({
                type: 'chow',
                text: `Chow ${tileName(c[0])}, ${tileName(c[1])}`,
                claim: { type: 'chow', chowTiles: c },
              });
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
          return;
        }
      }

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
