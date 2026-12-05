import { VoidDeckTable } from './scene/voidDeckTable.js';
import { HUD } from './ui/hud.js';
import { GameController } from './game/controller.js';

const canvas = document.getElementById('three-canvas') as HTMLCanvasElement;

const table = new VoidDeckTable(canvas);
const hud = new HUD();
const controller = new GameController(table, hud);
(window as any).__table = table;

function animate() {
  requestAnimationFrame(animate);
  const isHumanDiscardPhase = controller.game.phase === 'discard' && controller.game.turn === 0 && !new URLSearchParams(window.location.search).has('autoplay');
  table.render(controller.game, isHumanDiscardPhase);
}

animate();
