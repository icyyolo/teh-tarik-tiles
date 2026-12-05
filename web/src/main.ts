import { VoidDeckTable } from './scene/voidDeckTable.js';
import { HUD } from './ui/hud.js';
import { mountTitleScreen } from './ui/titleScreen.js';
import { GameController } from './game/controller.js';
import { buildCoachStateSummary } from './game/voiceBridge.js';
import { TeachingCoach } from './game/teaching.js';
import { Voice } from './voice/voice.js';
import { mountCoach, setCoachTalking, showCoachSpokenLine } from './voice/coachPanel.js';
import { mountSignIn } from './auth/auth.js';

const canvas = document.getElementById('three-canvas') as HTMLCanvasElement;
const coachSlot = document.getElementById('coach-slot');
const authTopbar = document.getElementById('auth-topbar');
const titleOverlay = document.getElementById('title-overlay');

const isAutoplay = new URLSearchParams(window.location.search).get('autoplay') === '1';

const table = new VoidDeckTable(canvas);
const hud = new HUD();
const teachingCoach = new TeachingCoach();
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

const controller = new GameController(table, hud, {
  voice,
  teachingCoach,
  onTeachingHint: () => {
    pendingAhMaTag = "Ah Ma's Tip";
  },
  autoStart: isAutoplay || !titleOverlay,
});

if (coachSlot) {
  mountCoach(coachSlot, voice, () => buildCoachStateSummary(controller.game), {
    hintsEnabled: () => teachingCoach.enabled,
    onToggleHints: (enabled) => {
      teachingCoach.enabled = enabled;
    },
  });
}

if (authTopbar) {
  mountSignIn(authTopbar);
}

if (titleOverlay && !isAutoplay) {
  mountTitleScreen(titleOverlay, {
    voice,
    onPlay: () => {
      controller.start();
    },
  });
}

(window as any).__table = table;
(window as any).__voice = voice;

function animate() {
  requestAnimationFrame(animate);
  const isHumanDiscardPhase =
    controller.isStarted() &&
    controller.game.phase === 'discard' &&
    controller.game.turn === 0 &&
    !isAutoplay;
  table.render(controller.game, isHumanDiscardPhase);
}

animate();
