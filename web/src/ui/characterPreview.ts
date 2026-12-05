import {
  ACESFilmicToneMapping,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  TorusGeometry,
  WebGLRenderer,
} from 'three';
import { PlayerAvatarId, SeatedCharacter } from '../scene/characters.js';

export interface CharacterPreviewHandle {
  setAvatar: (id: PlayerAvatarId) => void;
  triggerThrow: () => void;
  dispose: () => void;
}

/**
 * Renders a live interactive 3D turntable preview of the player's selectable character
 * on a festive Block 88 stool & glowing gold pedestal before starting the game.
 */
export function mountCharacterPreview(
  canvas: HTMLCanvasElement,
  initialAvatar: PlayerAvatarId,
): CharacterPreviewHandle {
  const scene = new Scene();
  scene.background = new Color(0x1f1420);

  const camera = new PerspectiveCamera(38, 1, 0.1, 100);
  camera.up.set(0, 0, 1);
  camera.position.set(0, -17.2, 6.4);
  camera.lookAt(0, 0, 3.1);

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  // Cohesive key + twilight fill + warm golden rim light for vinyl-toy pop
  scene.add(new HemisphereLight(0xc2d0ff, 0x4b2b28, 0.95));

  const keyLight = new DirectionalLight(0xfff4e0, 1.35);
  keyLight.position.set(5, -10, 12);
  scene.add(keyLight);

  const rimLight = new DirectionalLight(0xffcf66, 2.1);
  rimLight.position.set(-7, 9, 8);
  scene.add(rimLight);

  // Turntable pedestal + iconic red void-deck stool
  const stage = new Group();
  scene.add(stage);

  const pedestalMat = new MeshStandardMaterial({ color: 0x155d40, roughness: 0.65, metalness: 0.1 });
  const goldMat = new MeshStandardMaterial({ color: 0xf5c242, roughness: 0.28, metalness: 0.72 });
  const stoolMat = new MeshStandardMaterial({ color: 0xd92b2b, roughness: 0.42, metalness: 0.05 });

  const baseDisc = new Mesh(new CylinderGeometry(4.0, 4.3, 0.55, 28), pedestalMat);
  baseDisc.rotation.x = Math.PI / 2;
  baseDisc.position.z = -3.75;
  stage.add(baseDisc);

  const goldRing = new Mesh(new TorusGeometry(4.02, 0.1, 10, 36), goldMat);
  goldRing.position.z = -3.48;
  stage.add(goldRing);

  const stoolBody = new Mesh(new CylinderGeometry(1.75, 2.05, 3.3, 18), stoolMat);
  stoolBody.rotation.x = Math.PI / 2;
  stoolBody.position.z = -1.85;
  stage.add(stoolBody);

  const stoolRim = new Mesh(new TorusGeometry(1.74, 0.12, 8, 22), stoolMat);
  stoolRim.position.z = -0.22;
  stage.add(stoolRim);

  const charMount = new Group();
  charMount.position.z = -0.2;
  stage.add(charMount);

  let currentChar: SeatedCharacter | null = null;
  let popScale = 1;

  const setAvatar = (id: PlayerAvatarId) => {
    if (currentChar) {
      charMount.remove(currentChar.root);
    }
    const ch = new SeatedCharacter(id, 0);
    // Face viewer (-Y in Z-up camera space): SeatedCharacter faces +Y, so rotateZ(PI) faces camera!
    ch.root.rotation.z = Math.PI;
    charMount.add(ch.root);
    currentChar = ch;
    popScale = 0.72;
  };

  setAvatar(initialAvatar);

  // Interactive drag-to-spin
  let dragging = false;
  let lastX = 0;
  let spinAngle = 0;

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture failures.
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    spinAngle += dx * 0.015;
  };
  const onPointerUp = () => {
    dragging = false;
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  let disposed = false;
  let rafId = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  const resize = () => {
    const w = Math.max(160, canvas.clientWidth || 240);
    const h = Math.max(160, canvas.clientHeight || 240);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  resize();

  const tick = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
      const targetW = Math.round(canvas.clientWidth * renderer.getPixelRatio());
      if (Math.abs(canvas.width - targetW) > 4) {
        resize();
      }
    }

    if (!dragging) {
      spinAngle += dt * 0.42;
    }
    stage.rotation.z = Math.sin(spinAngle) * 0.55;

    if (popScale < 1) {
      popScale = Math.min(1, popScale + dt * 3.8);
      const s = 0.72 + (1 - Math.pow(1 - (popScale - 0.72) / 0.28, 3)) * 0.28;
      charMount.scale.setScalar(s);
    } else {
      charMount.scale.setScalar(1);
    }

    currentChar?.update(elapsed, dt, false);
    renderer.render(scene, camera);
  };

  rafId = requestAnimationFrame(tick);

  return {
    setAvatar,
    triggerThrow: () => {
      currentChar?.triggerThrow();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      renderer.dispose();
    },
  };
}
