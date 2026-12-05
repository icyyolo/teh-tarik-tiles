import {
  Scene, PerspectiveCamera, WebGLRenderer, AmbientLight, DirectionalLight, PointLight, PlaneGeometry, Mesh,
  MeshPhysicalMaterial, MeshBasicMaterial, BoxGeometry, ShaderMaterial, Vector3, Vector2, Raycaster, Group,
  Quaternion, Euler, Color, FogExp2, ACESFilmicToneMapping, DoubleSide,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MahjongGame, Tile } from '../engine/index.js';
import { TileMesh, TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH } from './tileMesh.js';

const TABLE_HALF = 21;
const BLOOM_BASE = 0.55;
const Z_AXIS = new Vector3(0, 0, 1);

/** Synthwave grid: glowing lines scrolling toward the camera, fading with distance. */
function makeGridFloor(): { mesh: Mesh; material: ShaderMaterial } {
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xy;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vWorld;
      float line(float coord, float width) {
        float d = abs(fract(coord) - 0.5);
        return smoothstep(width, 0.0, abs(d - 0.5) * 1.0) ;
      }
      void main() {
        vec2 g = vWorld / 6.0;
        g.y -= uTime * 0.35;
        vec2 f = abs(fract(g) - 0.5);
        float lx = smoothstep(0.47, 0.5, f.x);
        float ly = smoothstep(0.47, 0.5, f.y);
        float dist = length(vWorld) / 220.0;
        float fade = clamp(1.0 - dist, 0.0, 1.0);
        vec3 magenta = vec3(1.0, 0.1, 0.85);
        vec3 cyan = vec3(0.0, 0.9, 1.0);
        vec3 col = magenta * lx + cyan * ly;
        float a = max(lx, ly) * fade * fade;
        gl_FragColor = vec4(col * 1.6, a);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(500, 500), material);
  mesh.position.z = -9;
  return { mesh, material };
}

/** Horizon sun: banded gradient disc far behind the table. */
function makeSun(): Mesh {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p);
        if (r > 0.5) discard;
        vec3 top = vec3(1.0, 0.85, 0.2);
        vec3 bottom = vec3(1.0, 0.1, 0.6);
        vec3 col = mix(bottom, top, vUv.y);
        float band = step(0.5, fract(vUv.y * 14.0)) + step(0.55, vUv.y);
        float a = (vUv.y > 0.55 ? 1.0 : clamp(band, 0.0, 1.0)) * smoothstep(0.5, 0.47, r);
        gl_FragColor = vec4(col * 1.3, a * 0.9);
      }`,
  });
  const sun = new Mesh(new PlaneGeometry(110, 110), material);
  sun.position.set(0, 230, 25);
  sun.rotation.x = Math.PI / 2;
  return sun;
}

function seatQuat(seat: number, standing: boolean): Quaternion {
  const q = new Quaternion().setFromAxisAngle(Z_AXIS, (seat * Math.PI) / 2);
  if (standing) q.multiply(new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0)));
  return q;
}

export class NeonTable {
  public scene: Scene;
  public camera: PerspectiveCamera;
  public renderer: WebGLRenderer;
  public composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private grid: ShaderMaterial;

  public tilesGroup = new Group();
  private tileMeshes = new Map<number, TileMesh>();

  private raycaster = new Raycaster();
  private mouse = new Vector2(-10, -10);
  private hoveredTileId: number | null = null;
  public onClickDiscard: ((tileId: number) => void) | null = null;

  private time = 0;
  private lastFrame = performance.now();
  private shake = 0;
  private bloomKick = 0;
  private lastDiscardId: number | null = null;
  private humanHandIds = new Set<number>();

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new Scene();
    this.scene.background = new Color(0x05010d);
    this.scene.fog = new FogExp2(0x05010d, 0.006);

    this.camera = new PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.up.set(0, 0, 1);

    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // threshold ~1: only HDR (>1) colours (edges, rim, grid, sun) bloom; tile faces stay crisp.
    this.bloomPass = new UnrealBloomPass(new Vector2(window.innerWidth, window.innerHeight), BLOOM_BASE, 0.55, 0.95);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.scene.add(new AmbientLight(0x9a8cff, 0.35));
    const key = new DirectionalLight(0xfff4e8, 1.1);
    key.position.set(-8, -30, 40);
    this.scene.add(key);
    const pink = new PointLight(0xff2bd6, 25, 50, 1.6);
    pink.position.set(-22, 18, 10);
    this.scene.add(pink);
    const cyan = new PointLight(0x00e5ff, 25, 50, 1.6);
    cyan.position.set(22, 18, 10);
    this.scene.add(cyan);

    const { mesh: gridMesh, material } = makeGridFloor();
    this.grid = material;
    this.scene.add(gridMesh);
    this.scene.add(makeSun());
    this.setupTable();
    this.scene.add(this.tilesGroup);

    this.updateCamera(0);
    window.addEventListener('resize', this.onResize);
    canvas.addEventListener('pointermove', this.onMouseMove);
    canvas.addEventListener('click', this.onClick);
  }

  private setupTable() {
    const S = TABLE_HALF * 2;
    const glass = new MeshPhysicalMaterial({
      color: 0x07040f, roughness: 0.25, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.2,
      transparent: true, opacity: 0.92,
    });
    const slab = new Mesh(new BoxGeometry(S, S, 1.2), glass);
    slab.position.z = -0.6;
    this.scene.add(slab);

    // Inner felt-ish panel with a faint glow line square in the middle
    const inner = new Mesh(new PlaneGeometry(S - 3, S - 3), new MeshPhysicalMaterial({ color: 0x0c0718, roughness: 0.7, metalness: 0.2, clearcoat: 0.6 }));
    inner.position.z = 0.01;
    this.scene.add(inner);

    // Neon rim: four emissive bars (HDR colour -> bloom)
    const rimColor = new Color(0x00e5ff).multiplyScalar(1.6);
    const rimMat = new MeshBasicMaterial({ color: rimColor, toneMapped: false });
    const bar = (w: number, h: number, x: number, y: number) => {
      const m = new Mesh(new BoxGeometry(w, h, 0.35), rimMat);
      m.position.set(x, y, 0.15);
      this.scene.add(m);
    };
    bar(S + 0.4, 0.3, 0, -TABLE_HALF);
    bar(S + 0.4, 0.3, 0, TABLE_HALF);
    bar(0.3, S + 0.4, -TABLE_HALF, 0);
    bar(0.3, S + 0.4, TABLE_HALF, 0);

    // Centre diamond in magenta
    const centreMat = new MeshBasicMaterial({ color: new Color(0xff2bd6).multiplyScalar(2.2), toneMapped: false });
    const half = 2.4;
    for (let i = 0; i < 4; i++) {
      const m = new Mesh(new BoxGeometry(half * 2 * Math.SQRT2 * 0.5 * 1.42, 0.12, 0.05), centreMat);
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      m.position.set(Math.cos(a - Math.PI / 4) * half * 0.71, Math.sin(a - Math.PI / 4) * half * 0.71, 0.05);
      m.rotation.z = a + Math.PI / 4;
      this.scene.add(m);
    }
  }

  private onResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
  };

  private onMouseMove = (e: PointerEvent) => {
    this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
  };

  private onClick = (e: MouseEvent) => {
    if (!this.onClickDiscard) return;
    // Fresh raycast at the click point so clicks work even between frames.
    this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hand = [...this.humanHandIds].map((id) => this.tileMeshes.get(id)).filter((m): m is TileMesh => !!m);
    const hit = this.raycaster.intersectObjects(hand.map((m) => m.mesh), false)[0];
    const id = hit ? (hit.object.parent as TileMesh).tile.id : this.hoveredTileId;
    if (id !== null) this.onClickDiscard(id);
  };

  private getMesh(tile: Tile, active: Set<number>): TileMesh {
    let m = this.tileMeshes.get(tile.id);
    if (!m) {
      m = new TileMesh(tile);
      m.position.set(0, 0, 4); // new tiles fly in from the centre (wall)
      m.scale.setScalar(0.3);
      this.tileMeshes.set(tile.id, m);
      this.tilesGroup.add(m);
    }
    active.add(tile.id);
    return m;
  }

  /** Place a tile in seat-local coordinates (seat 0 = bottom, x to the right, y towards the centre). */
  private place(m: TileMesh, seat: number, x: number, y: number, z: number, standing: boolean, scale: number) {
    m.targetPos.set(x, y, z).applyAxisAngle(Z_AXIS, (seat * Math.PI) / 2);
    m.targetQuat.copy(seatQuat(seat, standing));
    m.targetScale = scale;
  }

  public syncGame(game: MahjongGame) {
    const active = new Set<number>();
    this.lastDiscardId = game.phase === 'claim' && game.lastDiscard ? game.lastDiscard.tile.id : null;
    this.humanHandIds = new Set(game.players[0].hand.map((t) => t.id));

    game.players.forEach((player, seat) => {
      const human = seat === 0;
      const handScale = human ? 1 : 0.8;
      const step = TILE_WIDTH * handScale * 1.03;
      const n = player.hand.length;
      const drawnId = game.turn === seat ? game.lastDrawn?.id : undefined;
      const hasDrawn = drawnId !== undefined && player.hand.some((t) => t.id === drawnId);
      const rowLen = n + (hasDrawn ? 0.6 : 0);
      let i = 0;
      // keep the drawn tile at the far right, apart from the rest
      const ordered = hasDrawn ? [...player.hand.filter((t) => t.id !== drawnId), player.hand.find((t) => t.id === drawnId)!] : player.hand;
      for (const tile of ordered) {
        const m = this.getMesh(tile, active);
        const gap = hasDrawn && tile.id === drawnId ? 0.6 : 0;
        const x = (i + gap - (rowLen - 1) / 2) * step;
        this.place(m, seat, x, human ? -17.6 : -18, (TILE_HEIGHT * handScale) / 2, true, handScale);
        m.userData.handX = x;
        i++;
      }

      // Exposed melds + bonus tiles: flat, face-up, a row in front of the hand
      const ms = 0.82;
      const mstep = TILE_WIDTH * ms * 1.02;
      let mx = -15;
      for (const meld of player.melds) {
        for (const tile of meld.tiles) {
          const m = this.getMesh(tile, active);
          this.place(m, seat, mx, -14, (TILE_DEPTH * ms) / 2, false, ms);
          mx += mstep;
        }
        mx += mstep * 0.4;
      }
      let bx = 15.5;
      for (const tile of player.bonus) {
        const m = this.getMesh(tile, active);
        this.place(m, seat, bx, -14, (TILE_DEPTH * 0.6) / 2, false, 0.6);
        bx -= TILE_WIDTH * 0.62;
      }

      // Discards: 6 per row, rows moving towards the centre
      const ds = 0.72;
      player.discards.forEach((tile, idx) => {
        const m = this.getMesh(tile, active);
        const c = idx % 6;
        const r = Math.floor(idx / 6);
        this.place(m, seat, (c - 2.5) * TILE_WIDTH * ds * 1.04, -11.5 + r * TILE_HEIGHT * ds * 1.04, (TILE_DEPTH * ds) / 2, false, ds);
      });
    });

    for (const [id, mesh] of this.tileMeshes.entries()) {
      if (!active.has(id)) {
        this.tilesGroup.remove(mesh);
        this.tileMeshes.delete(id);
      }
    }
  }

  public triggerComboFlash() {
    this.bloomKick = 1;
    this.shake = 1;
  }

  private updateCamera(t: number) {
    const sway = Math.sin(t * 0.25) * 2.2;
    const bob = Math.sin(t * 0.17) * 0.8;
    const sx = (Math.random() - 0.5) * this.shake * 0.9;
    const sy = (Math.random() - 0.5) * this.shake * 0.9;
    this.camera.position.set(sway + sx, -40 + bob, 33 + sy);
    this.camera.lookAt(sway * 0.3, -3.5, 0);
  }

  public render(game: MahjongGame, isHumanDiscardPhase: boolean) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.time += dt;

    this.grid.uniforms.uTime.value = this.time;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.bloomKick = Math.max(0, this.bloomKick - dt * 1.8);
    this.bloomPass.strength = BLOOM_BASE + this.bloomKick * 2.2;
    this.updateCamera(this.time);

    // Hover: raycast only against the human hand
    let hovered: TileMesh | null = null;
    if (isHumanDiscardPhase) {
      this.raycaster.setFromCamera(this.mouse, this.camera);
      const hand = game.players[0].hand.map((t) => this.tileMeshes.get(t.id)).filter((m): m is TileMesh => !!m);
      const hit = this.raycaster.intersectObjects(hand.map((m) => m.mesh), false)[0];
      if (hit) hovered = hit.object.parent as TileMesh;
    }
    this.hoveredTileId = hovered ? hovered.tile.id : null;
    document.body.style.cursor = hovered ? 'pointer' : 'default';

    const k = 1 - Math.exp(-dt * 11);
    const pulse = 1.6 + Math.sin(this.time * 8) * 0.6;
    for (const m of this.tileMeshes.values()) {
      const isHover = m === hovered;
      const target = m.targetPos.clone();
      if (isHover) target.z += 0.9;
      // arc: lift tiles that still have far to travel (discards flying to the pool)
      const dist = m.position.distanceTo(m.targetPos);
      if (dist > 1.5) target.z += Math.min(4, dist * 0.35);
      m.position.lerp(target, isHover ? 1 - Math.exp(-dt * 18) : k);
      m.quaternion.slerp(m.targetQuat, k);
      const s = m.targetScale * (isHover ? 1.08 : 1);
      m.scale.setScalar(m.scale.x + (s - m.scale.x) * k);
      m.setGlow(isHover ? 2.2 : m.tile.id === this.lastDiscardId ? pulse : this.humanHandIds.has(m.tile.id) ? 1.2 : 1);
    }

    this.composer.render();
  }
}
