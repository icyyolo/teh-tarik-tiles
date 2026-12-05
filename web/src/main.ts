import { VoidDeckTable } from './scene/voidDeckTable.js';
import { HUD } from './ui/hud.js';
import { GameController } from './game/controller.js';
import { buildCoachStateSummary } from './game/voiceBridge.js';
import { Voice } from './voice/voice.js';
import { mountCoach } from './voice/coachPanel.js';
import { mountSignIn } from './auth/auth.js';

const canvas = document.getElementById('three-canvas') as HTMLCanvasElement;

const table = new VoidDeckTable(canvas);
const hud = new HUD();

const voice = new Voice({
  onSpeak: (seat, text, durationMs) => {
    if (seat === 1 || seat === 2 || seat === 3) {
      hud.showBotSpeech(seat, text, durationMs);
    }
  },
  onTalking: (seat, on) => {
    if (seat === 1 || seat === 2 || seat === 3) {
      hud.setBotTalking(seat, on);
    }
  },
});

const controller = new GameController(table, hud, { voice });

const coachSlot = document.getElementById('coach-slot');
if (coachSlot) {
  mountCoach(coachSlot, voice, () => buildCoachStateSummary(controller.game));
}

const authTopbar = document.getElementById('auth-topbar');
if (authTopbar) {
  mountSignIn(authTopbar);
}

(window as any).__table = table;
(window as any).__voice = voice;

const isAutoplay = new URLSearchParams(window.location.search).get('autoplay') === '1';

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
