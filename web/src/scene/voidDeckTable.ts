import {
  Scene, PerspectiveCamera, WebGLRenderer, HemisphereLight, DirectionalLight, PointLight,
  PlaneGeometry, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial,
  BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, RingGeometry,
  ShaderMaterial, CanvasTexture, SRGBColorSpace, RepeatWrapping,
  Vector3, Vector2, Raycaster, Group, Quaternion, Euler, Color, FogExp2,
  ACESFilmicToneMapping, DoubleSide, Sprite, SpriteMaterial,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MahjongGame, Tile } from '../engine/index.js';
import { TileMesh, TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH } from './tileMesh.js';
import {
  HDB_WINDOW_COLORS,
  HdbWindowGrid,
  LanternPose,
  SteamPuffConfig,
  SteamPuffSample,
  computeFluorescentFlicker,
  computeLanternEmissive,
  computeLanternPose,
  computeSteamPuff,
} from './ambient.js';

const TABLE_HALF = 18;
const BLOOM_BASE = 0.16;
const Z_AXIS = new Vector3(0, 0, 1);

function seatQuat(seat: number, standing: boolean): Quaternion {
  const q = new Quaternion().setFromAxisAngle(Z_AXIS, (seat * Math.PI) / 2);
  if (standing) q.multiply(new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0)));
  return q;
}

function makeFeltTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#156b49';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle woven baize texture
  for (let i = 0; i < 2200; i++) {
    const x = (i * 73) % 256;
    const y = (i * 139) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.025)';
  ctx.lineWidth = 1;
  for (let p = 0; p < 256; p += 8) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 256);
    ctx.moveTo(0, p);
    ctx.lineTo(256, p);
    ctx.stroke();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function makeCompassTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#11583b';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#f5c242';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 240, 240);
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 220, 220);

  // Diagonal corner accents & inner square
  ctx.strokeStyle = 'rgba(245, 194, 66, 0.45)';
  ctx.beginPath();
  ctx.moveTo(18, 18);
  ctx.lineTo(86, 86);
  ctx.moveTo(238, 18);
  ctx.lineTo(170, 86);
  ctx.moveTo(18, 238);
  ctx.lineTo(86, 170);
  ctx.moveTo(238, 238);
  ctx.lineTo(170, 170);
  ctx.stroke();

  ctx.strokeStyle = '#f5c242';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(86, 86, 84, 84);

  ctx.fillStyle = 'rgba(245, 194, 66, 0.85)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 28px system-ui, -apple-system, "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('88', 128, 128);

  // Seat winds: bottom=東 (seat 0), right=南 (seat 1), top=西 (seat 2), left=北 (seat 3)
  const winds: [string, number, number, number][] = [
    ['東', 128, 210, 0],
    ['南', 210, 128, -Math.PI / 2],
    ['西', 128, 46, Math.PI],
    ['北', 46, 128, Math.PI / 2],
  ];
  ctx.font = 'bold 34px system-ui, -apple-system, "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillStyle = '#f5c242';
  for (const [char, x, y, rot] of winds) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillText(char, 0, 0);
    ctx.restore();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makePillarTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Warm grey speckled concrete
  ctx.fillStyle = '#b8b2a6';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 3200; i++) {
    const x = (i * 97) % 256;
    const y = (i * 193) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(60,55,48,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Lower terracotta heartland band (bottom ~27% of height: z = -10.5..-1.3)
  ctx.fillStyle = '#c44d34';
  ctx.fillRect(0, 372, 256, 140);

  // Cream trim stripe
  ctx.fillStyle = '#efe7d6';
  ctx.fillRect(0, 356, 256, 16);

  // Stencilled "BLK 88" positioned so it sits clearly in view above the table
  ctx.fillStyle = '#2d2824';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 52px system-ui, -apple-system, sans-serif';
  ctx.fillText('BLK', 128, 258);
  ctx.font = 'bold 74px system-ui, -apple-system, sans-serif';
  ctx.fillText('88', 128, 316);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeConcreteFloorTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#7c7a74';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 5500; i++) {
    const x = (i * 131) % 512;
    const y = (i * 257) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(30,28,24,0.055)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Slab expansion joints
  ctx.strokeStyle = 'rgba(42, 40, 36, 0.25)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(6, 4);
  return tex;
}

function makeLanternTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e32626';
  ctx.fillRect(0, 0, 256, 128);

  // Vertical bamboo ribs
  ctx.strokeStyle = 'rgba(110, 10, 10, 0.45)';
  ctx.lineWidth = 3;
  for (let x = 0; x < 256; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }

  // Horizontal gold bands
  ctx.strokeStyle = 'rgba(245, 194, 66, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 24);
  ctx.lineTo(256, 24);
  ctx.moveTo(0, 104);
  ctx.lineTo(256, 104);
  ctx.stroke();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

interface HdbWindowBank {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: CanvasTexture;
  grid: HdbWindowGrid;
}

const HDB_COLS = 6;
const HDB_ROWS = 12;

function redrawHdbWindowCell(bank: HdbWindowBank, idx: number) {
  const r = Math.floor(idx / bank.grid.cols);
  const c = idx - r * bank.grid.cols;
  const state = bank.grid.states[idx];
  bank.ctx.fillStyle = HDB_WINDOW_COLORS[state];
  bank.ctx.fillRect(8 + c * 19, 6 + r * 21, 12, 10);
}

function createHdbWindowBank(seedOffset: number): HdbWindowBank {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grid = new HdbWindowGrid(HDB_COLS, HDB_ROWS, seedOffset);

  ctx.fillStyle = '#1b2033';
  ctx.fillRect(0, 0, 128, 256);

  // Horizontal corridor bands
  ctx.fillStyle = '#131726';
  for (let r = 0; r < HDB_ROWS; r++) {
    ctx.fillRect(0, r * 21, 128, 3);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const bank: HdbWindowBank = { canvas, ctx, texture, grid };
  for (let i = 0; i < grid.states.length; i++) {
    redrawHdbWindowCell(bank, i);
  }
  return bank;
}

function makeSteamTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);

  const g1 = ctx.createRadialGradient(30, 32, 2, 30, 32, 26);
  g1.addColorStop(0, 'rgba(255, 249, 238, 0.72)');
  g1.addColorStop(0.45, 'rgba(255, 247, 234, 0.28)');
  g1.addColorStop(1, 'rgba(255, 247, 234, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, 64, 64);

  // Slightly offset secondary soft wisp so puffs feel organic
  const g2 = ctx.createRadialGradient(36, 28, 1, 36, 28, 20);
  g2.addColorStop(0, 'rgba(255, 250, 240, 0.45)');
  g2.addColorStop(0.5, 'rgba(255, 248, 235, 0.16)');
  g2.addColorStop(1, 'rgba(255, 248, 235, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

interface SteamPuffInstance {
  sprite: Sprite;
  material: SpriteMaterial;
  config: SteamPuffConfig;
}

interface RingEffect {
  mesh: Mesh;
  active: boolean;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

interface ConfettiPiece {
  mesh: Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  phase: number;
}

export class VoidDeckTable {
  public scene: Scene;
  public camera: PerspectiveCamera;
  public renderer: WebGLRenderer;
  public composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  public tilesGroup = new Group();
  private tileMeshes = new Map<number, TileMesh>();
  private tileSeats = new Map<number, number>();
  private tileHandIdx = new Map<number, number>();

  private raycaster = new Raycaster();
  private mouse = new Vector2(-10, -10);
  private hoveredTileId: number | null = null;
  public onClickDiscard: ((tileId: number) => void) | null = null;

  private time = 0;
  private lastFrame = performance.now();
  private shake = 0;
  private lastDiscardId: number | null = null;
  private humanHandIds = new Set<number>();

  private seenEventCount = 0;
  private pendingLandingIds = new Set<number>();
  private landingBounces = new Map<number, number>();

  private lanternPivots: Group[] = [];
  private lanternBodyMats: MeshStandardMaterial[] = [];
  private lanternLights: PointLight[] = [];
  private lanternSwingAmp = 0;
  private lightSurge = 0;

  private hdbBanks: HdbWindowBank[] = [];
  private skylineStripMats: MeshStandardMaterial[] = [];
  private skylineTimer = 0;
  private skylineBankCursor = 0;
  private skylineChangedBuf = new Int32Array(4);

  private flickerTubeMat: MeshStandardMaterial | null = null;
  private flickerLight: PointLight | null = null;

  private steamPuffs: SteamPuffInstance[] = [];
  private reducedMotion = false;
  private reducedMotionQuery: MediaQueryList | null = null;

  private tmpTarget = new Vector3();
  private tmpLanternPose: LanternPose = { rotX: 0, rotY: 0 };
  private tmpSteamSample: SteamPuffSample = { x: 0, y: 0, z: 0, scale: 1, opacity: 0 };
  private raycastHandMeshes: Mesh[] = [];

  private ringPool: RingEffect[] = [];
  private confettiPool: ConfettiPiece[] = [];
  private confettiTimer = 0;

  private winCascadeSeat: number | null = null;
  private winCascadeStart = 0;
  private winCascadeTimer = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new Scene();
    this.scene.background = new Color(0x1c2238);
    this.scene.fog = new FogExp2(0x1c2238, 0.0042);

    this.camera = new PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 500);
    this.camera.up.set(0, 0, 1);

    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new Vector2(window.innerWidth, window.innerHeight), BLOOM_BASE, 0.35, 1.08);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Twilight sky fill + concrete bounce + crisp overhead void-deck key light + warm CNY lantern point lights
    this.scene.add(new HemisphereLight(0x8899d4, 0x45352b, 0.85));
    const key = new DirectionalLight(0xfff0d6, 1.22);
    key.position.set(-12, -26, 38);
    this.scene.add(key);

    // Matching soft warm fluorescent fill above table so all four seats & tile faces stay evenly crisp
    const ceilingFill = new PointLight(0xfff2d8, 22, 85, 1.45);
    ceilingFill.position.set(0, 4, 15.5);
    this.scene.add(ceilingFill);

    for (const lx of [-20, 20]) {
      const pt = new PointLight(0xff6b35, 18, 60, 1.5);
      pt.position.set(lx, 12, 14);
      this.scene.add(pt);
      this.lanternLights.push(pt);
    }

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.reducedMotionQuery.matches;
      this.reducedMotionQuery.addEventListener('change', this.onReducedMotionChange);
    }

    this.setupEnvironment();
    this.setupSkyline();
    this.setupTable();
    this.setupPillars();
    this.setupCeilingLights();
    this.setupLanterns();
    this.setupProps();
    this.setupPools();
    this.scene.add(this.tilesGroup);

    this.updateCamera(0);
    window.addEventListener('resize', this.onResize);
    this.onResize();
    canvas.addEventListener('pointermove', this.onMouseMove);
    canvas.addEventListener('click', this.onClick);
  }

  private onReducedMotionChange = (e: MediaQueryListEvent) => {
    this.reducedMotion = e.matches;
  };

  private setupEnvironment() {
    // Concrete void-deck slab
    const floorMat = new MeshStandardMaterial({
      map: makeConcreteFloorTexture(),
      roughness: 0.92,
      metalness: 0.0,
    });
    const floor = new Mesh(new PlaneGeometry(140, 80), floorMat);
    floor.position.set(0, -12, -10.5);
    this.scene.add(floor);

    // Yellow safety border line along y = 26
    const safetyLine = new Mesh(
      new PlaneGeometry(140, 0.65),
      new MeshStandardMaterial({ color: 0xe0b43c, roughness: 0.75 }),
    );
    safetyLine.position.set(0, 26, -10.48);
    this.scene.add(safetyLine);

    // Twilight grass apron beyond the void-deck pillars
    const lawn = new Mesh(
      new PlaneGeometry(380, 170),
      new MeshStandardMaterial({ color: 0x1e3326, roughness: 0.95 }),
    );
    lawn.position.set(0, 113, -10.6);
    this.scene.add(lawn);

    // Concrete apron walkway
    const walkway = new Mesh(
      new PlaneGeometry(380, 6),
      new MeshStandardMaterial({ color: 0x6b6a66, roughness: 0.9 }),
    );
    walkway.position.set(0, 31, -10.55);
    this.scene.add(walkway);

    // Dusk gradient sky backdrop
    const skyMat = new ShaderMaterial({
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          vec3 horizon = vec3(0.36, 0.19, 0.25);
          vec3 mid     = vec3(0.18, 0.17, 0.30);
          vec3 zenith  = vec3(0.11, 0.13, 0.22);
          vec3 col = mix(horizon, mid, smoothstep(0.0, 0.45, vUv.y));
          col = mix(col, zenith, smoothstep(0.42, 1.0, vUv.y));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const sky = new Mesh(new PlaneGeometry(400, 160), skyMat);
    sky.position.set(0, 175, 16);
    sky.rotation.x = Math.PI / 2;
    this.scene.add(sky);
  }

  private setupSkyline() {
    const bankA = createHdbWindowBank(1);
    const bankB = createHdbWindowBank(5);
    this.hdbBanks.push(bankA, bankB);

    const matA = new MeshStandardMaterial({
      map: bankA.texture,
      emissiveMap: bankA.texture,
      emissive: new Color(0xffffff),
      emissiveIntensity: 0.85,
      roughness: 0.88,
    });
    const matB = new MeshStandardMaterial({
      map: bankB.texture,
      emissiveMap: bankB.texture,
      emissive: new Color(0xffffff),
      emissiveIntensity: 0.8,
      roughness: 0.88,
    });

    // Reusable geometry & materials for festive CNY roofline light strips
    const stripGeo = new BoxGeometry(1, 0.65, 0.55);
    const redStripMat = new MeshStandardMaterial({
      color: 0xff4040,
      emissive: new Color(0xff2a2a),
      emissiveIntensity: 1.25,
      roughness: 0.35,
    });
    const goldStripMat = new MeshStandardMaterial({
      color: 0xffd65c,
      emissive: new Color(0xffc633),
      emissiveIntensity: 1.25,
      roughness: 0.35,
    });
    this.skylineStripMats.push(redStripMat, goldStripMat);

    // [x, y, w, d, h, windowBankIdx, cnyStrip: 0=none, 1=red, 2=gold]
    const blocks: [number, number, number, number, number, number, number][] = [
      [-58, 112, 22, 10, 22, 0, 0],
      [-26, 126, 20, 10, 26, 1, 1],
      [4, 118, 22, 10, 20, 0, 2],
      [34, 128, 20, 10, 25, 1, 0],
      [64, 114, 22, 10, 21, 0, 1],
    ];
    for (const [x, y, w, d, h, mIdx, stripType] of blocks) {
      const slab = new Mesh(new BoxGeometry(w, d, h), mIdx === 0 ? matA : matB);
      slab.position.set(x, y, -10.5 + h / 2);
      this.scene.add(slab);

      if (stripType > 0) {
        const strip = new Mesh(stripGeo, stripType === 1 ? redStripMat : goldStripMat);
        strip.scale.set(w + 0.3, 1, 1);
        strip.position.set(x, y - d / 2 - 0.15, -10.5 + h - 0.35);
        this.scene.add(strip);
      }
    }
  }

  private setupTable() {
    // Playable emerald baize felt (36x36, top at z = 0)
    const feltMat = new MeshStandardMaterial({
      map: makeFeltTexture(),
      roughness: 0.88,
      metalness: 0.04,
    });
    const feltSlab = new Mesh(new BoxGeometry(TABLE_HALF * 2, TABLE_HALF * 2, 0.6), feltMat);
    feltSlab.position.z = -0.3;
    this.scene.add(feltSlab);

    // Dark backing plate underneath
    const basePlate = new Mesh(
      new BoxGeometry(TABLE_HALF * 2 + 0.2, TABLE_HALF * 2 + 0.2, 0.45),
      new MeshStandardMaterial({ color: 0x1d2321, roughness: 0.75 }),
    );
    basePlate.position.z = -0.62;
    this.scene.add(basePlate);

    // Central gold wind-compass square (5x5)
    const compass = new Mesh(
      new PlaneGeometry(5, 5),
      new MeshStandardMaterial({ map: makeCompassTexture(), roughness: 0.82, metalness: 0.12 }),
    );
    compass.position.set(0, 0, 0.015);
    this.scene.add(compass);

    // Outer brushed-aluminium folding rim (38x38 outer footprint, z in [-0.8, 0.25])
    const rimMat = new MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.35, metalness: 0.75 });
    const rimH = 1.05;
    const rimZ = -0.275;
    const addRim = (w: number, d: number, x: number, y: number) => {
      const m = new Mesh(new BoxGeometry(w, d, rimH), rimMat);
      m.position.set(x, y, rimZ);
      this.scene.add(m);
    };
    addRim(38, 1.0, 0, -18.5);
    addRim(38, 1.0, 0, 18.5);
    addRim(1.0, 36, -18.5, 0);
    addRim(1.0, 36, 18.5, 0);

    // Corner metal caps + ashtray/drink recesses
    const cornerGeo = new BoxGeometry(1.3, 1.3, 1.1);
    const recessGeo = new CylinderGeometry(0.38, 0.38, 0.08, 12);
    const recessMat = new MeshStandardMaterial({ color: 0x3b4046, roughness: 0.5, metalness: 0.6 });
    for (const sx of [-18.5, 18.5]) {
      for (const sy of [-18.5, 18.5]) {
        const cap = new Mesh(cornerGeo, rimMat);
        cap.position.set(sx, sy, -0.26);
        this.scene.add(cap);

        const recess = new Mesh(recessGeo, recessMat);
        recess.rotation.x = Math.PI / 2;
        recess.position.set(sx, sy, 0.28);
        this.scene.add(recess);
      }
    }

    // Four angled metallic scissor legs under the corners
    const legGeo = new CylinderGeometry(0.35, 0.35, 11.2, 12);
    const legMat = new MeshStandardMaterial({ color: 0xb0b6bf, roughness: 0.4, metalness: 0.75 });
    const legTop = new Vector3();
    const legBot = new Vector3();
    const dir = new Vector3();
    const upY = new Vector3(0, 1, 0);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        legTop.set(sx * 15.2, sy * 15.2, -0.7);
        legBot.set(sx * 17.6, sy * 17.6, -10.5);
        const leg = new Mesh(legGeo, legMat);
        leg.position.copy(legTop).add(legBot).multiplyScalar(0.5);
        dir.copy(legBot).sub(legTop).normalize();
        leg.quaternion.setFromUnitVectors(upY, dir);
        this.scene.add(leg);
      }
    }
  }

  private setupPillars() {
    const pillarMat = new MeshStandardMaterial({
      map: makePillarTexture(),
      roughness: 0.92,
      metalness: 0.0,
    });
    const plinthMat = new MeshStandardMaterial({ color: 0x999286, roughness: 0.92 });
    const pillarGeo = new BoxGeometry(6, 6, 34);
    const plinthGeo = new BoxGeometry(6.6, 6.6, 1.8);

    const coords: [number, number][] = [
      [-28, 22],
      [28, 22],
      [-30, -14],
      [30, -14],
    ];
    for (const [x, y] of coords) {
      const pillar = new Mesh(pillarGeo, pillarMat);
      pillar.position.set(x, y, 6.5);
      this.scene.add(pillar);

      const plinth = new Mesh(plinthGeo, plinthMat);
      plinth.position.set(x, y, -9.6);
      this.scene.add(plinth);
    }
  }

  private setupCeilingLights() {
    // 3 void-deck ceiling fluorescent tube fixtures mounted high near the pillars, clear of the table camera view
    const battenGeo = new BoxGeometry(11.4, 0.65, 0.25);
    const tubeGeo = new BoxGeometry(11.0, 0.26, 0.18);
    const endCapGeo = new BoxGeometry(0.24, 0.48, 0.30);

    const battenMat = new MeshStandardMaterial({ color: 0xd2d0c8, roughness: 0.7, metalness: 0.15 });
    const steadyTubeMat = new MeshStandardMaterial({
      color: 0xfff8e7,
      emissive: new Color(0xffeed0),
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    const flickerTubeMat = new MeshStandardMaterial({
      color: 0xfff8e7,
      emissive: new Color(0xffeed0),
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    this.flickerTubeMat = flickerTubeMat;

    const addFixture = (x: number, y: number, z: number, rotZ: number, flickers: boolean) => {
      const fixture = new Group();
      fixture.position.set(x, y, z);
      fixture.rotation.z = rotZ;

      const batten = new Mesh(battenGeo, battenMat);
      fixture.add(batten);

      const tube = new Mesh(tubeGeo, flickers ? flickerTubeMat : steadyTubeMat);
      tube.position.z = -0.22;
      fixture.add(tube);

      const leftCap = new Mesh(endCapGeo, battenMat);
      leftCap.position.set(-5.55, 0, -0.14);
      fixture.add(leftCap);

      const rightCap = new Mesh(endCapGeo, battenMat);
      rightCap.position.set(5.55, 0, -0.14);
      fixture.add(rightCap);

      this.scene.add(fixture);
    };

    // Rear bay between back pillars + flanking bays along the left and right pillar corridors
    addFixture(0, 21.5, 14.2, 0, false);
    addFixture(-24.5, 6, 13.8, Math.PI / 2, false);
    addFixture(24.5, 6, 13.8, Math.PI / 2, true);

    const flickerLight = new PointLight(0xfff0d0, 10, 52, 1.5);
    flickerLight.position.set(24.5, 6, 13.0);
    this.scene.add(flickerLight);
    this.flickerLight = flickerLight;
  }

  private setupLanterns() {
    const lanternTex = makeLanternTexture();
    const goldMat = new MeshStandardMaterial({ color: 0xf5c242, metalness: 0.7, roughness: 0.25 });
    const tasselMat = new MeshStandardMaterial({ color: 0xd92626, roughness: 0.65 });
    const cordMat = new MeshStandardMaterial({ color: 0x3b2618, roughness: 0.8 });

    const bodyGeo = new SphereGeometry(1.45, 16, 12);
    const capGeo = new CylinderGeometry(0.58, 0.58, 0.28, 12);
    const tasselGeo = new CylinderGeometry(0.11, 0.22, 1.35, 10);
    const cordGeo = new CylinderGeometry(0.06, 0.06, 1.0, 6);

    // Garland cord across y = 20
    const garlandCord = new Mesh(new CylinderGeometry(0.06, 0.06, 56, 8), cordMat);
    garlandCord.rotation.z = Math.PI / 2;
    garlandCord.position.set(0, 20, 12.6);
    this.scene.add(garlandCord);

    const buildLantern = (x: number, y: number, zTop: number) => {
      const pivot = new Group();
      pivot.position.set(x, y, zTop);

      const cord = new Mesh(cordGeo, cordMat);
      cord.rotation.x = Math.PI / 2;
      cord.position.z = -0.5;
      pivot.add(cord);

      // Per-lantern material reusing shared texture/geometry for independent slow warm emissive glow
      const bodyMat = new MeshStandardMaterial({
        map: lanternTex,
        emissive: new Color(0xd12c1a),
        emissiveIntensity: 0.72,
        roughness: 0.45,
      });
      const body = new Mesh(bodyGeo, bodyMat);
      body.scale.set(1, 1, 0.78);
      body.position.z = -1.95;
      pivot.add(body);

      const topCap = new Mesh(capGeo, goldMat);
      topCap.rotation.x = Math.PI / 2;
      topCap.position.z = -0.95;
      pivot.add(topCap);

      const botCap = new Mesh(capGeo, goldMat);
      botCap.rotation.x = Math.PI / 2;
      botCap.position.z = -2.95;
      pivot.add(botCap);

      const tassel = new Mesh(tasselGeo, tasselMat);
      tassel.rotation.x = Math.PI / 2;
      tassel.position.z = -3.72;
      pivot.add(tassel);

      this.scene.add(pivot);
      this.lanternPivots.push(pivot);
      this.lanternBodyMats.push(bodyMat);
    };

    const xs = [-16, -8, 0, 8, 16];
    for (const x of xs) {
      const sag = 0.65 * (1 - (x / 18) * (x / 18));
      buildLantern(x, 20, 12.6 - sag);
    }
    buildLantern(-21, 5, 12.8);
    buildLantern(21, 5, 12.8);
  }

  private setupProps() {
    // 4 bright-red stackable plastic void-deck stools
    const stoolMat = new MeshStandardMaterial({ color: 0xd92b2b, roughness: 0.45, metalness: 0.05 });
    const holeMat = new MeshStandardMaterial({ color: 0x6e1414, roughness: 0.7 });
    const stoolGeo = new CylinderGeometry(2.1, 2.5, 6.5, 16);
    const rimGeo = new TorusGeometry(2.08, 0.14, 8, 20);
    const holeGeo = new CylinderGeometry(0.32, 0.32, 0.08, 12);

    const stoolSpots: [number, number][] = [
      [0, -24],
      [24, 0],
      [0, 24],
      [-24, 0],
    ];
    for (const [x, y] of stoolSpots) {
      const stool = new Group();
      stool.position.set(x, y, -7.25);

      const body = new Mesh(stoolGeo, stoolMat);
      body.rotation.x = Math.PI / 2;
      stool.add(body);

      const rim = new Mesh(rimGeo, stoolMat);
      rim.position.z = 3.22;
      stool.add(rim);

      const hole = new Mesh(holeGeo, holeMat);
      hole.rotation.x = Math.PI / 2;
      hole.position.z = 3.26;
      stool.add(hole);

      this.scene.add(stool);
    }

    // Corner CNY snack & teh tarik stool at (22.5, -15.5)
    const snackGroup = new Group();
    snackGroup.position.set(22.5, -15.5, 0);

    const snackStool = new Mesh(new CylinderGeometry(2.4, 2.7, 7.0, 16), stoolMat);
    snackStool.rotation.x = Math.PI / 2;
    snackStool.position.z = -7.0;
    snackGroup.add(snackStool);

    const snackRim = new Mesh(new TorusGeometry(2.38, 0.14, 8, 20), stoolMat);
    snackRim.position.z = -3.52;
    snackGroup.add(snackRim);

    // Pineapple-tart jar (resting at z = -3.5)
    const jarGlassMat = new MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.15,
      transmission: 0.55,
      transparent: true,
      opacity: 0.45,
    });
    const jar = new Mesh(new CylinderGeometry(1.25, 1.25, 2.2, 16), jarGlassMat);
    jar.rotation.x = Math.PI / 2;
    jar.position.set(-0.65, 0.55, -2.4);
    snackGroup.add(jar);

    const jarLid = new Mesh(new CylinderGeometry(1.3, 1.3, 0.3, 16), stoolMat);
    jarLid.rotation.x = Math.PI / 2;
    jarLid.position.set(-0.65, 0.55, -1.25);
    snackGroup.add(jarLid);

    const tartGeo = new SphereGeometry(0.28, 8, 8);
    const tartMat = new MeshStandardMaterial({ color: 0xf2b705, roughness: 0.55 });
    const tartOffsets: [number, number, number][] = [
      [-0.95, 0.3, -3.15], [-0.35, 0.35, -3.15], [-0.65, 0.9, -3.15],
      [-0.9, 0.7, -2.65], [-0.35, 0.75, -2.65], [-0.65, 0.25, -2.65],
      [-0.85, 0.45, -2.15], [-0.45, 0.65, -2.15],
    ];
    for (const [tx, ty, tz] of tartOffsets) {
      const tart = new Mesh(tartGeo, tartMat);
      tart.position.set(tx, ty, tz);
      snackGroup.add(tart);
    }

    // Two mandarin oranges
    const orangeGeo = new SphereGeometry(0.62, 12, 10);
    const orangeMat = new MeshStandardMaterial({ color: 0xff7b1c, roughness: 0.55 });
    const leafGeo = new BoxGeometry(0.25, 0.12, 0.06);
    const leafMat = new MeshStandardMaterial({ color: 0x227a34, roughness: 0.6 });
    for (const [ox, oy] of [[1.05, 0.7], [1.25, -0.5]]) {
      const orange = new Mesh(orangeGeo, orangeMat);
      orange.scale.set(1, 1, 0.88);
      orange.position.set(ox, oy, -2.95);
      snackGroup.add(orange);

      const leaf = new Mesh(leafGeo, leafMat);
      leaf.position.set(ox + 0.12, oy, -2.38);
      leaf.rotation.z = 0.4;
      snackGroup.add(leaf);
    }

    // Cream teh tarik mug
    const mugMat = new MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.35 });
    const mug = new Mesh(new CylinderGeometry(0.74, 0.62, 1.5, 14), mugMat);
    mug.rotation.x = Math.PI / 2;
    mug.position.set(-0.35, -1.05, -2.75);
    snackGroup.add(mug);

    const handle = new Mesh(new TorusGeometry(0.4, 0.1, 8, 14), mugMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0.32, -1.05, -2.75);
    snackGroup.add(handle);

    const froth = new Mesh(
      new CylinderGeometry(0.66, 0.66, 0.08, 14),
      new MeshStandardMaterial({ color: 0xd99b52, roughness: 0.65 }),
    );
    froth.rotation.x = Math.PI / 2;
    froth.position.set(-0.35, -1.05, -2.02);
    snackGroup.add(froth);

    // Rising steam wisps above the teh tarik mug (reusing one radial-gradient CanvasTexture)
    const steamTex = makeSteamTexture();
    const puffCount = 6;
    for (let i = 0; i < puffCount; i++) {
      const material = new SpriteMaterial({
        map: steamTex,
        color: 0xfff6e8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new Sprite(material);
      sprite.position.set(-0.35, -1.05, -1.94);
      snackGroup.add(sprite);

      this.steamPuffs.push({
        sprite,
        material,
        config: {
          phase: i / puffCount,
          speed: 0.19 + (i % 3) * 0.025,
          driftX: 0.25 + (i % 2 === 0 ? 0.14 : -0.08),
          driftY: 0.12 + ((i + 1) % 3) * 0.08,
          swirlFreq: 0.85 + (i % 3) * 0.2,
          swirlAmp: 0.22 + (i % 2) * 0.08,
          maxRise: 3.3 + (i % 3) * 0.3,
          startScale: 0.55 + (i % 2) * 0.08,
          endScale: 1.95 + (i % 3) * 0.18,
          peakOpacity: 0.22 + (i % 2) * 0.05,
        },
      });
    }

    this.scene.add(snackGroup);
  }

  private setupPools() {
    // Ring ripple pool (discard dust motes & meld gold stamp ripples)
    const ringGeo = new RingGeometry(0.55, 0.88, 24);
    for (let i = 0; i < 8; i++) {
      const mat = new MeshBasicMaterial({
        color: 0xf5c242,
        transparent: true,
        opacity: 0,
        side: DoubleSide,
        depthWrite: false,
      });
      const mesh = new Mesh(ringGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.ringPool.push({
        mesh,
        active: false,
        age: 0,
        duration: 0.5,
        startScale: 0.7,
        endScale: 2.4,
        baseOpacity: 0.65,
      });
    }

    // Red & gold confetti pool (40 squares for Hu win cascade)
    const confettiGeo = new PlaneGeometry(0.58, 0.58);
    const redMat = new MeshBasicMaterial({ color: 0xe32626, side: DoubleSide, transparent: true, opacity: 0.95 });
    const goldMat = new MeshBasicMaterial({ color: 0xf5c242, side: DoubleSide, transparent: true, opacity: 0.95 });
    for (let i = 0; i < 40; i++) {
      const mesh = new Mesh(confettiGeo, i % 2 === 0 ? redMat : goldMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.confettiPool.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: -5,
        rx: 2,
        ry: 3,
        rz: 1.5,
        phase: i * 0.4,
      });
    }
  }

  private spawnRing(x: number, y: number, z: number, colorHex: number, startScale: number, endScale: number, duration: number, baseOpacity: number) {
    const slot = this.ringPool.find((r) => !r.active) ?? this.ringPool[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = duration;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.baseOpacity = baseOpacity;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(startScale);
    slot.mesh.visible = true;
    const mat = slot.mesh.material as MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = baseOpacity;
  }

  private spawnConfetti() {
    this.confettiTimer = 4.6;
    this.confettiPool.forEach((p, idx) => {
      p.mesh.visible = true;
      p.mesh.position.set(
        ((idx * 37) % 36) - 18 + (Math.random() - 0.5) * 2,
        ((idx * 53) % 30) - 15 + (Math.random() - 0.5) * 2,
        14 + (idx % 10) * 1.1,
      );
      p.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.vx = (Math.random() - 0.5) * 2.2;
      p.vy = (Math.random() - 0.5) * 2.2;
      p.vz = -4.2 - Math.random() * 2.8;
      p.rx = (Math.random() - 0.5) * 7;
      p.ry = (Math.random() - 0.5) * 7;
      p.rz = (Math.random() - 0.5) * 5;
    });
  }

  /** Camera framing per aspect ratio: landscape tilted view, portrait (phone) steeper and further back. */
  private camY = -33;
  private camZ = 30;
  private lookY = -2.5;
  private fitCamera() {
    const a = window.innerWidth / window.innerHeight;
    if (a >= 1.15) {
      this.camera.fov = 40;
      this.camY = -38; this.camZ = 25; this.lookY = -2;
    } else {
      // Fit the ~40-unit-wide hand row: wider fov and higher camera as the screen narrows.
      const k = Math.min(1, (1.15 - a) / 0.7);
      this.camera.fov = 40 + 34 * k;
      this.camY = -36 - 8 * k; this.camZ = 30 + 6 * k; this.lookY = -4.5 + 7 * k;
    }
  }

  private onResize = () => {
    this.fitCamera();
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
      m.position.set(0, 0, 4);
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
    // Detect new game reset
    if (game.events.length < this.seenEventCount) {
      this.seenEventCount = 0;
      this.pendingLandingIds.clear();
      this.landingBounces.clear();
      this.winCascadeSeat = null;
      this.winCascadeTimer = 0;
      this.confettiTimer = 0;
      for (const p of this.confettiPool) p.mesh.visible = false;
      for (const r of this.ringPool) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    const active = new Set<number>();
    this.lastDiscardId = game.phase === 'claim' && game.lastDiscard ? game.lastDiscard.tile.id : null;
    this.humanHandIds = new Set(game.players[0].hand.map((t) => t.id));
    this.tileSeats.clear();
    this.tileHandIdx.clear();

    game.players.forEach((player, seat) => {
      const human = seat === 0;
      const handScale = human ? 1 : 0.8;
      const step = TILE_WIDTH * handScale * 1.03;
      const n = player.hand.length;
      const drawnId = game.turn === seat ? game.lastDrawn?.id : undefined;
      const hasDrawn = drawnId !== undefined && player.hand.some((t) => t.id === drawnId);
      const rowLen = n + (hasDrawn ? 0.6 : 0);
      let i = 0;
      const ordered = hasDrawn
        ? [...player.hand.filter((t) => t.id !== drawnId), player.hand.find((t) => t.id === drawnId)!]
        : player.hand;
      for (const tile of ordered) {
        const m = this.getMesh(tile, active);
        const gap = hasDrawn && tile.id === drawnId ? 0.6 : 0;
        const x = (i + gap - (rowLen - 1) / 2) * step;
        this.place(m, seat, x, human ? -17 : -15.8, (TILE_HEIGHT * handScale) / 2, true, handScale);
        m.userData.handX = x;
        this.tileSeats.set(tile.id, seat);
        this.tileHandIdx.set(tile.id, i);
        i++;
      }

      // Exposed melds + bonus tiles: flat, face-up, a row in front of the hand
      const ms = 0.82;
      const mstep = TILE_WIDTH * ms * 1.02;
      let mx = -14.2;
      for (const meld of player.melds) {
        for (const tile of meld.tiles) {
          const m = this.getMesh(tile, active);
          this.place(m, seat, mx, -12.0, (TILE_DEPTH * ms) / 2, false, ms);
          mx += mstep;
        }
        mx += mstep * 0.4;
      }
      let bx = 14.5;
      for (const tile of player.bonus) {
        const m = this.getMesh(tile, active);
        this.place(m, seat, bx, -12.0, (TILE_DEPTH * 0.6) / 2, false, 0.6);
        bx -= TILE_WIDTH * 0.62;
      }

      // Discards: 7 per row, larger tiles, rows from y = -9.3 inward so the four pools fill the felt
      const ds = 0.86;
      player.discards.forEach((tile, idx) => {
        const m = this.getMesh(tile, active);
        const c = idx % 7;
        const r = Math.floor(idx / 7);
        this.place(
          m,
          seat,
          (c - 3) * TILE_WIDTH * ds * 1.04,
          -9.3 + r * TILE_HEIGHT * ds * 1.03,
          (TILE_DEPTH * ds) / 2,
          false,
          ds,
        );
      });
    });

    for (const [id, mesh] of this.tileMeshes.entries()) {
      if (!active.has(id)) {
        this.tilesGroup.remove(mesh);
        this.tileMeshes.delete(id);
      }
    }

    // Trigger signature scene animations for newly observed game events
    for (let i = this.seenEventCount; i < game.events.length; i++) {
      const ev = game.events[i];
      if (ev.type === 'discard' && ev.tile) {
        this.pendingLandingIds.add(ev.tile.id);
      } else if (ev.type === 'chow' || ev.type === 'pung' || ev.type === 'kong') {
        this.lanternSwingAmp = Math.max(this.lanternSwingAmp, 0.16);
        this.shake = Math.max(this.shake, 0.55);
        const pos = new Vector3(-6, -12.0, 0.04).applyAxisAngle(Z_AXIS, (ev.seat * Math.PI) / 2);
        this.spawnRing(pos.x, pos.y, pos.z, 0xf5c242, 1.1, 4.2, 0.65, 0.85);
      } else if (ev.type === 'win') {
        this.lanternSwingAmp = Math.max(this.lanternSwingAmp, 0.18);
        this.lightSurge = 1.0;
        this.shake = Math.max(this.shake, 0.85);
        this.winCascadeSeat = ev.seat;
        this.winCascadeStart = this.time;
        this.winCascadeTimer = 2.0;
        this.spawnConfetti();
      }
    }
    this.seenEventCount = game.events.length;
  }

  public triggerComboFlash() {
    this.shake = Math.max(this.shake, 0.75);
    this.lanternSwingAmp = Math.max(this.lanternSwingAmp, 0.16);
  }

  private updateCamera(t: number) {
    const sway = Math.sin(t * 0.22) * 1.0;
    const bob = Math.sin(t * 0.16) * 0.35;
    const sx = (Math.random() - 0.5) * this.shake * 0.6;
    const sy = (Math.random() - 0.5) * this.shake * 0.6;
    this.camera.position.set(sway + sx, this.camY, this.camZ + bob + sy);
    this.camera.lookAt(sway * 0.25, this.lookY, 0);
  }

  public render(game: MahjongGame, isHumanDiscardPhase: boolean) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.time += dt;

    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.lanternSwingAmp = Math.max(0, this.lanternSwingAmp - dt * 0.11);
    this.lightSurge = Math.max(0, this.lightSurge - dt * 0.65);

    const glowBreathScale = this.reducedMotion ? 0.025 : 0.08;
    for (let i = 0; i < this.lanternLights.length; i++) {
      const breath = 1 + Math.sin(this.time * 0.58 + i * 1.7) * glowBreathScale;
      this.lanternLights[i].intensity = 18 * (breath + this.lightSurge * 0.8);
    }

    // Overhead lanterns: gentle out-of-phase idle sway + damped swing on melds/win + slow warm glow pulse
    for (let i = 0; i < this.lanternPivots.length; i++) {
      computeLanternPose(this.time, i, this.lanternSwingAmp, this.reducedMotion, this.tmpLanternPose);
      this.lanternPivots[i].rotation.y = this.tmpLanternPose.rotY;
      this.lanternPivots[i].rotation.x = this.tmpLanternPose.rotX;
      this.lanternBodyMats[i].emissiveIntensity = computeLanternEmissive(
        this.time,
        i,
        this.lightSurge,
        this.reducedMotion,
      );
    }

    // HDB skyline: toggle a few random windows on one small 128x256 bank per tick + gentle CNY roofline shimmer
    if (this.hdbBanks.length > 0) {
      this.skylineTimer += dt;
      const flickerInterval = this.reducedMotion ? 3.2 : 0.85;
      if (this.skylineTimer >= flickerInterval) {
        this.skylineTimer -= flickerInterval;
        const bank = this.hdbBanks[this.skylineBankCursor];
        this.skylineBankCursor = (this.skylineBankCursor + 1) % this.hdbBanks.length;
        const toggleCount = this.reducedMotion ? 1 : 3;
        const changed = bank.grid.stepFlicker(toggleCount, this.skylineChangedBuf);
        for (let i = 0; i < changed; i++) {
          redrawHdbWindowCell(bank, this.skylineChangedBuf[i]);
        }
        bank.texture.needsUpdate = true;
      }
      const stripPulseAmp = this.reducedMotion ? 0.04 : 0.14;
      for (let i = 0; i < this.skylineStripMats.length; i++) {
        this.skylineStripMats[i].emissiveIntensity = 1.25 + Math.sin(this.time * 0.9 + i * 1.9) * stripPulseAmp;
      }
    }

    // Subtle occasional fluorescent flicker on one ceiling void-deck tube
    if (this.flickerTubeMat && this.flickerLight) {
      const tubeFactor = computeFluorescentFlicker(this.time, this.reducedMotion);
      this.flickerTubeMat.emissiveIntensity = 1.35 * tubeFactor;
      this.flickerLight.intensity = 10 * tubeFactor;
    }

    // Rising steam wisps above the teh tarik mug on the corner snack stool
    for (let i = 0; i < this.steamPuffs.length; i++) {
      const puff = this.steamPuffs[i];
      computeSteamPuff(this.time, -0.35, -1.05, -1.94, puff.config, this.reducedMotion, this.tmpSteamSample);
      puff.sprite.position.set(this.tmpSteamSample.x, this.tmpSteamSample.y, this.tmpSteamSample.z);
      puff.sprite.scale.set(this.tmpSteamSample.scale, this.tmpSteamSample.scale, 1);
      puff.material.opacity = this.tmpSteamSample.opacity;
    }

    // Expanding felt rings (discard dust motes & meld gold stamp)
    for (const r of this.ringPool) {
      if (!r.active) continue;
      r.age += dt;
      const p = r.age / r.duration;
      if (p >= 1) {
        r.active = false;
        r.mesh.visible = false;
      } else {
        const s = r.startScale + (r.endScale - r.startScale) * (1 - (1 - p) * (1 - p));
        r.mesh.scale.setScalar(s);
        (r.mesh.material as MeshBasicMaterial).opacity = r.baseOpacity * (1 - p);
      }
    }

    // Confetti squares falling on win
    if (this.confettiTimer > 0) {
      this.confettiTimer = Math.max(0, this.confettiTimer - dt);
      const fade = Math.min(1, this.confettiTimer / 0.8);
      for (const p of this.confettiPool) {
        p.mesh.position.x += (p.vx + Math.sin(this.time * 3 + p.phase) * 1.4) * dt;
        p.mesh.position.y += (p.vy + Math.cos(this.time * 2.6 + p.phase) * 1.1) * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += p.rx * dt;
        p.mesh.rotation.y += p.ry * dt;
        p.mesh.rotation.z += p.rz * dt;
        if (p.mesh.position.z < 0.1 && this.confettiTimer > 1.2) {
          p.mesh.position.z = 16 + Math.random() * 6;
        }
        if (this.confettiTimer <= 0) {
          p.mesh.visible = false;
        } else {
          (p.mesh.material as MeshBasicMaterial).opacity = 0.95 * fade;
        }
      }
    }

    if (this.winCascadeTimer > 0) {
      this.winCascadeTimer = Math.max(0, this.winCascadeTimer - dt);
    }

    this.updateCamera(this.time);

    // Hover: raycast only against the human hand
    let hovered: TileMesh | null = null;
    if (isHumanDiscardPhase) {
      this.raycaster.setFromCamera(this.mouse, this.camera);
      this.raycastHandMeshes.length = 0;
      const handTiles = game.players[0].hand;
      for (let i = 0; i < handTiles.length; i++) {
        const tm = this.tileMeshes.get(handTiles[i].id);
        if (tm) this.raycastHandMeshes.push(tm.mesh);
      }
      const hit = this.raycaster.intersectObjects(this.raycastHandMeshes, false)[0];
      if (hit) hovered = hit.object.parent as TileMesh;
    }
    this.hoveredTileId = hovered ? hovered.tile.id : null;
    document.body.style.cursor = hovered ? 'pointer' : 'default';

    const k = 1 - Math.exp(-dt * 11);
    const pulse = 1.45 + Math.sin(this.time * 7) * 0.4;
    const target = this.tmpTarget;
    for (const m of this.tileMeshes.values()) {
      const isHover = m === hovered;
      target.copy(m.targetPos);
      if (isHover) target.z += 0.9;

      // Parabolic arc lift while flying + felt dust ring & tiny bounce on discard landing
      const dist = m.position.distanceTo(m.targetPos);
      if (dist > 1.5) {
        target.z += Math.min(3.5, dist * 0.35);
      } else if (this.pendingLandingIds.has(m.tile.id)) {
        this.pendingLandingIds.delete(m.tile.id);
        this.landingBounces.set(m.tile.id, 1.0);
        this.spawnRing(m.targetPos.x, m.targetPos.y, 0.03, 0xffe4a8, 0.65, 2.3, 0.45, 0.55);
      }

      const bounce = this.landingBounces.get(m.tile.id);
      if (bounce !== undefined) {
        const nextB = bounce - dt * 4.5;
        if (nextB <= 0) {
          this.landingBounces.delete(m.tile.id);
        } else {
          this.landingBounces.set(m.tile.id, nextB);
          target.z += Math.sin(nextB * Math.PI) * 0.22;
        }
      }

      // Winning hand domino cascade wave
      if (this.winCascadeTimer > 0 && this.tileSeats.get(m.tile.id) === this.winCascadeSeat) {
        const idx = this.tileHandIdx.get(m.tile.id) ?? 0;
        const elapsed = this.time - this.winCascadeStart - idx * 0.04;
        if (elapsed > 0 && elapsed < 0.55) {
          target.z += Math.sin((elapsed / 0.55) * Math.PI) * 1.1;
        }
      }

      m.position.lerp(target, isHover ? 1 - Math.exp(-dt * 18) : k);
      m.quaternion.slerp(m.targetQuat, k);
      const s = m.targetScale * (isHover ? 1.07 : 1);
      m.scale.setScalar(m.scale.x + (s - m.scale.x) * k);
      m.setGlow(isHover ? 2.2 : m.tile.id === this.lastDiscardId ? pulse : 1);
    }

    this.composer.render();
  }
}
