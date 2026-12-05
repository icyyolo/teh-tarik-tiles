import { VoidDeckTable } from './scene/voidDeckTable.js';
import { HUD } from './ui/hud.js';
import { mountTitleScreen } from './ui/titleScreen.js';
import { mountPassPanel, PassPanelHandle } from './ui/passPanel.js';
import { mountRoomModal, RoomModalHandle } from './ui/roomModal.js';
import { GameController } from './game/controller.js';
import { buildCoachStateSummary } from './game/voiceBridge.js';
import { TeachingCoach } from './game/teaching.js';
import { Voice } from './voice/voice.js';
import { mountCoach, setCoachTalking, showCoachSpokenLine } from './voice/coachPanel.js';
import { mountSignIn, onUser } from './auth/auth.js';
import { AwardXpResult, getAhMaVoiceLine } from './progression/battlePass.js';
import { BattlePassStore } from './progression/storage.js';
import { RoomClient } from './multiplayer/roomClient.js';
import { normalizeRoomCode } from './multiplayer/roomLogic.js';

const canvas = document.getElementById('three-canvas') as HTMLCanvasElement;
const coachSlot = document.getElementById('coach-slot');
const authTopbar = document.getElementById('auth-topbar');
const titleOverlay = document.getElementById('title-overlay');
const passSlot = document.getElementById('pass-slot');
const passOverlay = document.getElementById('pass-overlay');
const roomSlot = document.getElementById('room-slot');
const roomOverlay = document.getElementById('room-overlay');
const xpToast = document.getElementById('xp-toast');

const urlParams = new URLSearchParams(window.location.search);
const isAutoplay = urlParams.get('autoplay') === '1';
const inviteRoomCode = normalizeRoomCode(urlParams.get('room') ?? '');

const table = new VoidDeckTable(canvas);
const hud = new HUD();
const teachingCoach = new TeachingCoach();
const passStore = new BattlePassStore();
const roomClient = new RoomClient();
let passPanel: PassPanelHandle | null = null;
let roomModal: RoomModalHandle | null = null;
let pendingAhMaTag: string | undefined;

const voice = new Voice({
  onSpeak: (seat, text, durationMs) => {
    if (seat === 1 || seat === 2 || seat === 3) {
      hud.showBotSpeech(seat, text, durationMs);
    } else if (seat === 0 && coachSlot) {
      showCoachSpokenLine(coachSlot, text, pendingAhMaTag);
      pendingAhMaTag = undefined;
    }
  },
  onTalking: (seat, on) => {
    if (seat === 1 || seat === 2 || seat === 3) {
      hud.setBotTalking(seat, on);
      table.setSeatTalking(seat, on);
    } else if (seat === 0 && coachSlot) {
      setCoachTalking(coachSlot, on);
    }
  },
});

// Apply saved procedural cosmetics immediately and on every equip/sync update.
passStore.onChange((state) => {
  table.applyCosmetics(state.equipped);
});

function notifyXpAward(award: AwardXpResult, label: string) {
  if (!passPanel) return;
  if (award.newlyCompletedMissions.length > 0) {
    const m = award.newlyCompletedMissions[0];
    passPanel.showXpToast(`Mission Ready: ${m.title} (+${m.xpReward} XP to claim!)`, true);
  } else if (award.newlyUnlocked.length > 0) {
    passPanel.showXpToast(`Tier ${award.newTier} Ready to Claim in Pass!`, true);
  } else {
    passPanel.showXpToast(`+${award.xpAdded} XP · ${label}`);
  }
}

const controller = new GameController(table, hud, {
  voice,
  teachingCoach,
  roomClient,
  onTeachingHint: () => {
    pendingAhMaTag = "Ah Ma's Tip";
  },
  onPlayerMeld: (meldType) => {
    const award = passStore.award('callMeld');
    notifyXpAward(award, `Called ${meldType.toUpperCase()}`);
  },
  onHandEnded: (result, viewerSeat) => {
    if (isAutoplay) return;
    const finishAward = passStore.award('finishHand');
    if (result.reason === 'win' && result.winner === viewerSeat) {
      const winAward = passStore.award('winHand');
      const totalAdded = finishAward.xpAdded + winAward.xpAdded;
      const completed = [...finishAward.newlyCompletedMissions, ...winAward.newlyCompletedMissions];
      const unlocked = [...finishAward.newlyUnlocked, ...winAward.newlyUnlocked];
      if (completed.length > 0) {
        passPanel?.showXpToast(`Mission Ready: ${completed[0].title} (+${completed[0].xpReward} XP)!`, true);
      } else if (unlocked.length > 0) {
        passPanel?.showXpToast(`Tier ${winAward.newTier} Ready to Claim in Pass!`, true);
      } else {
        passPanel?.showXpToast(`+${totalAdded} XP · Winning Hand!`, true);
      }
      const cheer = getAhMaVoiceLine(passStore.getState().equipped.ahMaLine);
      pendingAhMaTag = 'Ah Ma Celebrates';
      void voice.speakText(cheer, { seat: 0, voice: 'Aoede', priority: true });
    } else {
      notifyXpAward(finishAward, 'Hand Finished');
    }
  },
  autoStart: isAutoplay || !titleOverlay,
});

if (coachSlot) {
  mountCoach(coachSlot, voice, () => buildCoachStateSummary(controller.game, controller.viewerSeat), {
    hintsEnabled: () => teachingCoach.enabled,
    onToggleHints: (enabled) => {
      teachingCoach.enabled = enabled;
    },
    onQuestionAsked: () => {
      const award = passStore.award('askAhMa');
      notifyXpAward(award, 'Asked Ah Ma');
    },
  });
}

if (passSlot && passOverlay && xpToast) {
  passPanel = mountPassPanel(passSlot, passOverlay, xpToast, passStore, voice, (avatarId) => {
    table.setPlayerAvatar(avatarId);
  });
}

if (roomSlot && roomOverlay) {
  roomModal = mountRoomModal(roomSlot, roomOverlay, roomClient, () => {
    titleOverlay?.classList.add('hidden');
  });
}

if (authTopbar) {
  mountSignIn(authTopbar);
}

// Sync Battle Pass progress with Firestore (`users/{uid}`) when signed in.
onUser((user) => {
  void passStore.syncUser(user);
});

if (titleOverlay && !isAutoplay) {
  mountTitleScreen(titleOverlay, {
    voice,
    onPlay: () => {
      controller.start();
    },
    onPlayWithFriends: () => {
      roomModal?.open(inviteRoomCode || undefined);
    },
    onSelectAvatar: (avatarId) => {
      table.setPlayerAvatar(avatarId);
    },
  });
  if (inviteRoomCode.length === 4) {
    roomModal?.open(inviteRoomCode);
  }
}

(window as any).__table = table;
(window as any).__voice = voice;
(window as any).__pass = passStore;
(window as any).__room = roomClient;

function animate() {
  requestAnimationFrame(animate);
  table.render(controller.game, controller.isLocalDiscardTurn());
}

animate();
