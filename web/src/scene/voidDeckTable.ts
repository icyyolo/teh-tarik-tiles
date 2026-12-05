import {
  Scene, PerspectiveCamera, WebGLRenderer, HemisphereLight, DirectionalLight, PointLight,
  PlaneGeometry, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial,
  BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, RingGeometry,
  ShaderMaterial, CanvasTexture, SRGBColorSpace, RepeatWrapping,
  Vector3, Vector2, Raycaster, Group, Quaternion, Euler, Color, FogExp2,
  ACESFilmicToneMapping, DoubleSide, Sprite, SpriteMaterial,
  AdditiveBlending, BufferAttribute, BufferGeometry, Points, PointsMaterial,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MahjongGame, Tile } from '../engine/index.js';
import { TileMesh } from './tileMesh.js';
import { setTileBackStyle } from './tileTextures.js';
import { computeSeatTileSlots } from './tableLayout.js';
import {
  BotCharacterId,
  PlayerAvatarId,
  PlayerHandRig,
  SeatedCharacter,
  loadSavedPlayerAvatar,
} from './characters.js';
import type { EquippedCosmetics, LanternStyleId, TableFeltId } from '../progression/battlePass.js';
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
import {
  FlightKind,
  Point3,
  computeArcHeight,
  computeCameraFraming,
  computeFlightApex,
  computeFlightDuration,
  computeFlightSpin,
  computeSettleBounce,
  computeWallOrigin,
  easeOutCubic,
  stepHoverSpring,
} from './motion.js';
import { playHover } from '../audio/sfx.js';

const TABLE_HALF = 18;
const BLOOM_BASE = 0.16;
const Z_AXIS = new Vector3(0, 0, 1);
const SETTLE_DURATION = 0.2;
const SPARK_COUNT = 96;
const CONFETTI_COUNT = 48;
const FLASH_COUNT = 4;

function seatQuat(seat: number, standing: boolean): Quaternion {
  const q = new Quaternion().setFromAxisAngle(Z_AXIS, (seat * Math.PI) / 2);
  if (standing) q.multiply(new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0)));
  return q;
}

const FELT_PALETTES: Record<TableFeltId, { base: string; compassBg: string }> = {
  emerald: { base: '#156b49', compassBg: '#11583b' },
  'crimson-reunion': { base: '#6b1622', compassBg: '#4e0f19' },
  'midnight-indigo': { base: '#1d3557', compassBg: '#152742' },
};

const LANTERN_PALETTES: Record<
  LanternStyleId,
  { fill: string; rib: string; band: string; emissive: number; light: number; tassel: number }
> = {
  'cny-red': {
    fill: '#e32626',
    rib: 'rgba(110, 10, 10, 0.45)',
    band: 'rgba(245, 194, 66, 0.55)',
    emissive: 0xd12c1a,
    light: 0xff6b35,
    tassel: 0xd92626,
  },
  'imperial-gold': {
    fill: '#e6a817',
    rib: 'rgba(130, 74, 8, 0.45)',
    band: 'rgba(210, 32, 32, 0.7)',
    emissive: 0xd98a12,
    light: 0xffb84d,
    tassel: 0xe32626,
  },
  'jade-lotus': {
    fill: '#1e8a64',
    rib: 'rgba(10, 62, 42, 0.48)',
    band: 'rgba(255, 224, 130, 0.72)',
    emissive: 0x1e8f64,
    light: 0x7be0b0,
    tassel: 0xf5c242,
  },
};

function makeFeltTexture(style: TableFeltId = 'emerald'): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = FELT_PALETTES[style].base;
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

function makeCompassTexture(style: TableFeltId = 'emerald'): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = FELT_PALETTES[style].compassBg;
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

function makeLanternTexture(style: LanternStyleId = 'cny-red'): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const pal = LANTERN_PALETTES[style];

  ctx.fillStyle = pal.fill;
  ctx.fillRect(0, 0, 256, 128);

  // Vertical bamboo ribs
  ctx.strokeStyle = pal.rib;
  ctx.lineWidth = 3;
  for (let x = 0; x < 256; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }

  // Horizontal gold bands
  ctx.strokeStyle = pal.band;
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

function makeRedPacketTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  // Rich CNY red packet body
  ctx.fillStyle = '#d41b24';
  ctx.fillRect(0, 0, 64, 96);

  // Subtle top flap shade
  ctx.fillStyle = '#b4121a';
  ctx.fillRect(0, 0, 64, 24);

  // Thin gold outer border
  ctx.strokeStyle = '#f5c242';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 58, 90);

  // Horizontal gold stripe across the packet
  ctx.fillStyle = '#f5c242';
  ctx.fillRect(0, 39, 64, 14);

  // Small centred gold diamond emblem
  ctx.save();
  ctx.translate(32, 46);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#ffe588';
  ctx.fillRect(-7, -7, 14, 14);
  ctx.strokeStyle = '#b4121a';
  ctx.lineWidth = 2;
  ctx.strokeRect(-4, -4, 8, 8);
  ctx.restore();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeFlashTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);

  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 240, 1)');
  grad.addColorStop(0.28, 'rgba(255, 224, 102, 0.92)');
  grad.addColorStop(0.6, 'rgba(255, 86, 36, 0.45)');
  grad.addColorStop(1, 'rgba(255, 40, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeSparkTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 32, 32);

  const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 14);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);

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

interface FirecrackerFlash {
  sprite: Sprite;
  material: SpriteMaterial;
  delay: number;
  age: number;
  duration: number;
  maxScale: number;
  peakOpacity: number;
  active: boolean;
}

interface SparkParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  delay: number;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
  active: boolean;
}

export class VoidDeckTable {
  public scene: Scene;
  public camera: PerspectiveCamera;
  public renderer: WebGLRenderer;
  public composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  public tilesGroup = new Group();
  public viewerSeat = 0;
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
  private hasInitialSync = false;
  private pendingLandingIds = new Set<number>();

  private lanternPivots: Group[] = [];
  private lanternBodyMats: MeshStandardMaterial[] = [];
  private lanternTasselMat: MeshStandardMaterial | null = null;
  private lanternLights: PointLight[] = [];
  private lanternSwingAmp = 0;
  private lightSurge = 0;

  private feltMat: MeshStandardMaterial | null = null;
  private compassMat: MeshStandardMaterial | null = null;
  private currentFeltStyle: TableFeltId = 'emerald';
  private currentLanternStyle: LanternStyleId = 'cny-red';

  private hdbBanks: HdbWindowBank[] = [];
  private skylineStripMats: MeshStandardMaterial[] = [];
  private skylineTimer = 0;
  private skylineBankCursor = 0;
  private skylineChangedBuf = new Int32Array(4);

  private flickerTubeMat: MeshStandardMaterial | null = null;
  private flickerLight: PointLight | null = null;

  private steamPuffs: SteamPuffInstance[] = [];
  private stoolGroups: Group[] = [];
  private seatedChars = new Map<1 | 2 | 3, SeatedCharacter>();
  private playerHand!: PlayerHandRig;
  private talkingSeats = new Set<number>();
  private reducedMotion = false;
  private reducedMotionQuery: MediaQueryList | null = null;

  private tmpTarget = new Vector3();
  private tmpPrevTarget = new Vector3();
  private tmpWallOrigin: Point3 = { x: 0, y: 0, z: 0 };
  private tmpQuat = new Quaternion();
  private tmpSpinQuat = new Quaternion();
  private tmpLanternPose: LanternPose = { rotX: 0, rotY: 0 };
  private tmpSteamSample: SteamPuffSample = { x: 0, y: 0, z: 0, scale: 1, opacity: 0 };
  private raycastHandMeshes: Mesh[] = [];

  private ringPool: RingEffect[] = [];
  private confettiPool: ConfettiPiece[] = [];
  private confettiMat: MeshBasicMaterial | null = null;
  private confettiTimer = 0;

  private flashPool: FirecrackerFlash[] = [];
  private firecrackerLight: PointLight | null = null;
  private sparkPool: SparkParticle[] = [];
  private sparkPoints: Points | null = null;
  private sparkPosAttr: BufferAttribute | null = null;
  private sparkColAttr: BufferAttribute | null = null;
  private firecrackerTimer = 0;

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
    this.feltMat = feltMat;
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
    const compassMat = new MeshStandardMaterial({ map: makeCompassTexture(), roughness: 0.82, metalness: 0.12 });
    this.compassMat = compassMat;
    const compass = new Mesh(new PlaneGeometry(5, 5), compassMat);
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
    this.lanternTasselMat = tasselMat;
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
      this.stoolGroups.push(stool);
    }

    // Stylized procedural 3D characters seated on the 3 opponent red stools (visual seats 1, 2, 3)
    const charSpecs: Array<{
      vSeat: 1 | 2 | 3;
      kind: BotCharacterId;
      x: number;
      y: number;
      rotZ: number;
      phase: number;
    }> = [
      { vSeat: 1, kind: 'auntie-mei', x: 23.4, y: 0, rotZ: Math.PI / 2, phase: 0.4 },
      { vSeat: 2, kind: 'uncle-lim', x: 0, y: 23.4, rotZ: Math.PI, phase: 2.1 },
      { vSeat: 3, kind: 'ah-boy', x: -23.4, y: 0, rotZ: -Math.PI / 2, phase: 3.8 },
    ];
    for (const spec of charSpecs) {
      const ch = new SeatedCharacter(spec.kind, spec.phase);
      ch.root.position.set(spec.x, spec.y, -4.0);
      ch.root.rotation.z = spec.rotZ;
      this.scene.add(ch.root);
      this.seatedChars.set(spec.vSeat, ch);
    }

    // First-person stylized player hand & sleeve that reaches in to flick-throw tiles
    this.playerHand = new PlayerHandRig(loadSavedPlayerAvatar());
    this.scene.add(this.playerHand.root);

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

    // Red-packet (ang bao) confetti pool: small red rectangles with gold stripe tumbling on win
    const confettiGeo = new PlaneGeometry(0.54, 0.82);
    const confettiMat = new MeshBasicMaterial({
      map: makeRedPacketTexture(),
      side: DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    this.confettiMat = confettiMat;
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      const mesh = new Mesh(confettiGeo, confettiMat);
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

    // Pooled firecracker flashes at table centre
    const flashTex = makeFlashTexture();
    for (let i = 0; i < FLASH_COUNT; i++) {
      const material = new SpriteMaterial({
        map: flashTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new Sprite(material);
      sprite.visible = false;
      this.scene.add(sprite);
      this.flashPool.push({
        sprite,
        material,
        delay: 0,
        age: 0,
        duration: 0.16,
        maxScale: 7.5,
        peakOpacity: 0.95,
        active: false,
      });
    }

    const firecrackerLight = new PointLight(0xffcf5c, 0, 44, 1.5);
    firecrackerLight.position.set(0, 0, 3.0);
    this.scene.add(firecrackerLight);
    this.firecrackerLight = firecrackerLight;

    // Pooled red & gold firecracker sparks (single Points draw call, pre-allocated typed arrays)
    const sparkPositions = new Float32Array(SPARK_COUNT * 3);
    const sparkColors = new Float32Array(SPARK_COUNT * 3);
    const sparkGeo = new BufferGeometry();
    const posAttr = new BufferAttribute(sparkPositions, 3);
    const colAttr = new BufferAttribute(sparkColors, 3);
    sparkGeo.setAttribute('position', posAttr);
    sparkGeo.setAttribute('color', colAttr);

    const sparkMat = new PointsMaterial({
      size: 0.72,
      map: makeSparkTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      blending: AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const sparkPoints = new Points(sparkGeo, sparkMat);
    sparkPoints.visible = false;
    sparkPoints.frustumCulled = false;
    this.scene.add(sparkPoints);

    this.sparkPoints = sparkPoints;
    this.sparkPosAttr = posAttr;
    this.sparkColAttr = colAttr;
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparkPool.push({
        x: 0,
        y: 0,
        z: -100,
        vx: 0,
        vy: 0,
        vz: 0,
        delay: 0,
        age: 0,
        maxAge: 1,
        r: 1,
        g: 0.85,
        b: 0.3,
        active: false,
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

  private resetWinBurst() {
    this.confettiTimer = 0;
    for (const p of this.confettiPool) p.mesh.visible = false;
    this.firecrackerTimer = 0;
    for (const f of this.flashPool) {
      f.active = false;
      f.sprite.visible = false;
      f.material.opacity = 0;
    }
    if (this.firecrackerLight) this.firecrackerLight.intensity = 0;
    for (const s of this.sparkPool) s.active = false;
    if (this.sparkPoints) this.sparkPoints.visible = false;
  }

  private spawnWinBurst() {
    this.spawnConfetti();
    this.spawnFirecrackerBurst();
  }

  private spawnConfetti() {
    const reduced = this.reducedMotion;
    this.confettiTimer = reduced ? 3.2 : 4.6;
    if (this.confettiMat) this.confettiMat.opacity = 0.95;
    const activeCount = reduced ? Math.floor(this.confettiPool.length * 0.5) : this.confettiPool.length;
    this.confettiPool.forEach((p, idx) => {
      if (idx >= activeCount) {
        p.mesh.visible = false;
        return;
      }
      p.mesh.visible = true;
      const spreadX = ((idx * 37) % 34) - 17 + (Math.random() - 0.5) * 2.4;
      const spreadY = ((idx * 53) % 28) - 14 + (Math.random() - 0.5) * 2.4;
      p.mesh.position.set(spreadX, spreadY, 13.5 + (idx % 10) * 1.15);
      p.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.vx = (Math.random() - 0.5) * (reduced ? 0.9 : 2.2);
      p.vy = (Math.random() - 0.5) * (reduced ? 0.9 : 2.2);
      p.vz = reduced ? -2.4 - Math.random() * 1.1 : -3.8 - Math.random() * 2.6;
      p.rx = (Math.random() - 0.5) * (reduced ? 2.2 : 6.8);
      p.ry = (Math.random() - 0.5) * (reduced ? 2.2 : 6.8);
      p.rz = (Math.random() - 0.5) * (reduced ? 1.6 : 4.8);
    });
  }

  private spawnFirecrackerBurst() {
    const reduced = this.reducedMotion;
    this.firecrackerTimer = reduced ? 1.4 : 2.1;

    // Staggered bright firecracker pops near table centre (single soft glow under reduced motion)
    const popSpecs: [number, number, number, number][] = reduced
      ? [[0, 0, 2.2, 0]]
      : [
          [0, 0, 1.8, 0.0],
          [-2.3, 1.4, 2.5, 0.1],
          [2.4, -1.2, 2.3, 0.21],
          [0.4, 2.0, 2.9, 0.34],
        ];

    for (let i = 0; i < this.flashPool.length; i++) {
      const flash = this.flashPool[i];
      if (i < popSpecs.length) {
        const [px, py, pz, delay] = popSpecs[i];
        flash.active = true;
        flash.delay = delay;
        flash.age = 0;
        flash.duration = reduced ? 0.45 : 0.16;
        flash.maxScale = reduced ? 5.2 : 7.8 + (i % 2) * 1.4;
        flash.peakOpacity = reduced ? 0.52 : 0.98;
        flash.sprite.position.set(px, py, pz);
        flash.sprite.scale.setScalar(0.5);
        flash.sprite.visible = false;
        flash.material.opacity = 0;
      } else {
        flash.active = false;
        flash.sprite.visible = false;
      }
    }

    // Spark palette: bright gold, warm amber, festive vermilion-red, hot white-gold core
    const palette: readonly [number, number, number][] = [
      [1.0, 0.88, 0.28],
      [1.0, 0.62, 0.14],
      [1.0, 0.22, 0.14],
      [1.0, 0.96, 0.72],
    ];

    const sparkLimit = reduced ? 40 : this.sparkPool.length;
    const posArr = this.sparkPosAttr?.array as Float32Array | undefined;
    const colArr = this.sparkColAttr?.array as Float32Array | undefined;

    for (let i = 0; i < this.sparkPool.length; i++) {
      const s = this.sparkPool[i];
      if (i >= sparkLimit) {
        s.active = false;
        if (posArr) {
          posArr[i * 3] = 0;
          posArr[i * 3 + 1] = 0;
          posArr[i * 3 + 2] = -100;
        }
        if (colArr) {
          colArr[i * 3] = 0;
          colArr[i * 3 + 1] = 0;
          colArr[i * 3 + 2] = 0;
        }
        continue;
      }

      const [ox, oy, oz, delay] = popSpecs[i % popSpecs.length];
      const theta = Math.random() * Math.PI * 2;
      const elev = 0.22 + Math.random() * 1.05;
      const speed = (reduced ? 4.5 + Math.random() * 4.5 : 8.5 + Math.random() * 10.5);
      const horiz = Math.cos(elev) * speed;
      const [r, g, b] = palette[i % palette.length];

      s.x = ox + (Math.random() - 0.5) * 0.5;
      s.y = oy + (Math.random() - 0.5) * 0.5;
      s.z = oz + (Math.random() - 0.5) * 0.4;
      s.vx = Math.cos(theta) * horiz;
      s.vy = Math.sin(theta) * horiz;
      s.vz = Math.sin(elev) * speed + (reduced ? 1.5 : 3.2);
      s.delay = delay;
      s.age = 0;
      s.maxAge = reduced ? 0.75 + Math.random() * 0.35 : 0.8 + Math.random() * 0.75;
      s.r = r;
      s.g = g;
      s.b = b;
      s.active = true;

      if (posArr) {
        posArr[i * 3] = s.x;
        posArr[i * 3 + 1] = s.y;
        posArr[i * 3 + 2] = delay > 0 ? -100 : s.z;
      }
      if (colArr) {
        colArr[i * 3] = delay > 0 ? 0 : r;
        colArr[i * 3 + 1] = delay > 0 ? 0 : g;
        colArr[i * 3 + 2] = delay > 0 ? 0 : b;
      }
    }

    if (this.sparkPosAttr) this.sparkPosAttr.needsUpdate = true;
    if (this.sparkColAttr) this.sparkColAttr.needsUpdate = true;
    if (this.sparkPoints) this.sparkPoints.visible = true;
  }

  /** Camera framing per aspect ratio: landscape tilted view, portrait (phone) steeper and further back. */
  private camY = -33;
  private camZ = 30;
  private lookY = -2.5;
  private fitCamera() {
    const framing = computeCameraFraming(window.innerWidth, window.innerHeight);
    this.camera.fov = framing.fov;
    this.camY = framing.camY;
    this.camZ = framing.camZ;
    this.lookY = framing.lookY;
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

  private visualSeat(seat: number): number {
    return (((seat - this.viewerSeat) % 4) + 4) % 4;
  }

  private getMesh(tile: Tile, active: Set<number>, seat: number, newlyCreated: Set<number>): TileMesh {
    let m = this.tileMeshes.get(tile.id);
    if (!m) {
      m = new TileMesh(tile);
      const vSeat = this.visualSeat(seat);
      if (this.hasInitialSync) {
        const wall = computeWallOrigin(vSeat, this.tmpWallOrigin);
        m.position.set(wall.x, wall.y, wall.z);
        m.restZ = wall.z;
        m.quaternion.copy(seatQuat(vSeat, false));
        m.scale.setScalar(0.84);
        m.restScale = 0.84;
        newlyCreated.add(tile.id);
      } else {
        m.position.set(0, 0, 2.4);
        m.restZ = 2.4;
        m.scale.setScalar(0.35);
        m.restScale = 0.35;
      }
      this.tileMeshes.set(tile.id, m);
      this.tilesGroup.add(m);
    }
    active.add(tile.id);
    return m;
  }

  private startFlight(m: TileMesh, kind: FlightKind) {
    const dist = m.position.distanceTo(m.targetPos);
    if (dist < 0.35) return;
    const sign = m.tile.id % 2 === 0 ? 1 : -1;
    const baseSpin = kind === 'draw' ? 0.32 : kind === 'discard' ? 0.38 : 0.24;
    const spinJitter = ((m.tile.id * 17) % 9) * 0.014;
    m.flight = {
      kind,
      startPos: m.position.clone(),
      endPos: m.targetPos.clone(),
      startQuat: m.quaternion.clone(),
      endQuat: m.targetQuat.clone(),
      startScale: m.scale.x,
      endScale: m.targetScale,
      elapsed: 0,
      duration: computeFlightDuration(dist, kind, this.reducedMotion),
      apex: computeFlightApex(dist, this.reducedMotion),
      spinRad: sign * (baseSpin + spinJitter),
    };
    m.settleTimer = -1;
  }

  /** Place a tile in seat-local coordinates (viewerSeat = bottom, x to the right, y towards the centre). */
  private place(m: TileMesh, seat: number, x: number, y: number, z: number, standing: boolean, scale: number) {
    const vSeat = this.visualSeat(seat);
    m.targetPos.set(x, y, z).applyAxisAngle(Z_AXIS, (vSeat * Math.PI) / 2);
    m.targetQuat.copy(seatQuat(vSeat, standing));
    m.targetScale = scale;
  }

  private placeWithMotion(
    m: TileMesh,
    seat: number,
    x: number,
    y: number,
    z: number,
    standing: boolean,
    scale: number,
    newlyCreated: Set<number>,
    discardIds: Set<number>,
    meldIds: Set<number>,
  ) {
    this.tmpPrevTarget.copy(m.targetPos);
    this.place(m, seat, x, y, z, standing, scale);

    if (newlyCreated.has(m.tile.id)) {
      this.startFlight(m, 'draw');
    } else if (discardIds.has(m.tile.id)) {
      this.startFlight(m, 'discard');
    } else if (meldIds.has(m.tile.id)) {
      this.startFlight(m, 'meld');
    } else if (m.flight) {
      // Keep an active flight aimed cleanly at its latest slot if hand order shifts
      m.flight.endPos.copy(m.targetPos);
      m.flight.endQuat.copy(m.targetQuat);
      m.flight.endScale = m.targetScale;
    } else if (this.hasInitialSync && this.tmpPrevTarget.distanceTo(m.targetPos) > 4.5) {
      this.startFlight(m, 'meld');
    }
  }

  public syncGame(game: MahjongGame) {
    // Detect new game reset
    if (game.events.length < this.seenEventCount) {
      this.seenEventCount = 0;
      this.hasInitialSync = false;
      this.pendingLandingIds.clear();
      this.winCascadeSeat = null;
      this.winCascadeTimer = 0;
      this.resetWinBurst();
      for (const r of this.ringPool) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    // Collect newly observed discard/meld tile ids so flights launch accurately on this sync
    const discardIds = new Set<number>();
    const meldIds = new Set<number>();
    for (let i = this.seenEventCount; i < game.events.length; i++) {
      const ev = game.events[i];
      if (ev.type === 'discard' && ev.tile) {
        discardIds.add(ev.tile.id);
      } else if (ev.type === 'chow' || ev.type === 'pung' || ev.type === 'kong') {
        if (ev.tile) meldIds.add(ev.tile.id);
        if (ev.tiles) {
          for (const t of ev.tiles) meldIds.add(t.id);
        }
      }
    }

    const active = new Set<number>();
    const newlyCreated = new Set<number>();
    this.lastDiscardId = game.phase === 'claim' && game.lastDiscard ? game.lastDiscard.tile.id : null;
    this.humanHandIds = new Set((game.players[this.viewerSeat]?.hand ?? []).map((t) => t.id));
    this.tileSeats.clear();
    this.tileHandIdx.clear();

    game.players.forEach((player, seat) => {
      const human = seat === this.viewerSeat;
      const drawnId = game.turn === seat ? game.lastDrawn?.id : undefined;
      const slots = computeSeatTileSlots({
        hand: player.hand,
        melds: player.melds,
        bonus: player.bonus,
        discards: player.discards,
        isViewer: human,
        drawnTileId: drawnId,
      });

      for (const slot of slots) {
        const m = this.getMesh(slot.tile, active, seat, newlyCreated);
        this.placeWithMotion(
          m,
          seat,
          slot.x,
          slot.y,
          slot.z,
          slot.standing,
          slot.scale,
          newlyCreated,
          discardIds,
          meldIds,
        );
        if (slot.handIndex !== undefined) {
          m.userData.handX = slot.x;
          this.tileSeats.set(slot.tile.id, seat);
          this.tileHandIdx.set(slot.tile.id, slot.handIndex);
        }
      }
    });

    for (const [id, mesh] of this.tileMeshes.entries()) {
      if (!active.has(id)) {
        this.tilesGroup.remove(mesh);
        mesh.dispose();
        this.tileMeshes.delete(id);
      }
    }

    // Trigger signature scene animations for newly observed game events
    for (let i = this.seenEventCount; i < game.events.length; i++) {
      const ev = game.events[i];
      const vSeat = this.visualSeat(ev.seat);
      if (ev.type === 'discard' && ev.tile) {
        this.pendingLandingIds.add(ev.tile.id);
        const tileMesh = this.tileMeshes.get(ev.tile.id);
        if (vSeat === 0 && tileMesh) {
          const fromPos = tileMesh.flight ? tileMesh.flight.startPos : tileMesh.position;
          this.playerHand.triggerThrow(fromPos, tileMesh.targetPos);
        } else if (vSeat === 1 || vSeat === 2 || vSeat === 3) {
          this.seatedChars.get(vSeat)?.triggerThrow();
        }
      } else if (ev.type === 'chow' || ev.type === 'pung' || ev.type === 'kong') {
        this.lanternSwingAmp = Math.max(this.lanternSwingAmp, 0.16);
        if (!this.reducedMotion) this.shake = Math.max(this.shake, 0.55);
        const pos = new Vector3(-6, -13.9, 0.04).applyAxisAngle(Z_AXIS, (vSeat * Math.PI) / 2);
        this.spawnRing(pos.x, pos.y, pos.z, 0xf5c242, 1.1, 4.2, 0.65, 0.85);
        if (vSeat === 0) {
          this.playerHand.triggerThrow(new Vector3(-1, -16.8, 1.6), new Vector3(-4, -13.9, 1.0));
        } else if (vSeat === 1 || vSeat === 2 || vSeat === 3) {
          this.seatedChars.get(vSeat)?.triggerThrow();
        }
      } else if (ev.type === 'win') {
        this.lanternSwingAmp = Math.max(this.lanternSwingAmp, 0.18);
        this.lightSurge = 1.0;
        if (!this.reducedMotion) this.shake = Math.max(this.shake, 0.85);
        this.winCascadeSeat = ev.seat;
        this.winCascadeStart = this.time;
        this.winCascadeTimer = 2.0;
        this.spawnWinBurst();
      }
    }
    this.seenEventCount = game.events.length;
    this.hasInitialSync = true;
  }

  public setSeatTalking(seat: number, on: boolean) {
    const vSeat = this.visualSeat(seat);
    if (vSeat === 0) return;
    if (on) this.talkingSeats.add(vSeat);
    else this.talkingSeats.delete(vSeat);
    if (vSeat === 1 || vSeat === 2 || vSeat === 3) {
      const ch = this.seatedChars.get(vSeat);
      if (ch) ch.talking = on;
    }
  }

  public setPlayerAvatar(avatarId: PlayerAvatarId) {
    this.playerHand.setAvatar(avatarId);
  }

  /** Apply unlocked procedural cosmetics (tile backs, table felt, lantern styles) live. */
  public applyCosmetics(equipped: EquippedCosmetics) {
    setTileBackStyle(equipped.tileBack);

    if (equipped.tableFelt !== this.currentFeltStyle) {
      this.currentFeltStyle = equipped.tableFelt;
      if (this.feltMat) {
        const old = this.feltMat.map;
        this.feltMat.map = makeFeltTexture(equipped.tableFelt);
        this.feltMat.needsUpdate = true;
        old?.dispose();
      }
      if (this.compassMat) {
        const old = this.compassMat.map;
        this.compassMat.map = makeCompassTexture(equipped.tableFelt);
        this.compassMat.needsUpdate = true;
        old?.dispose();
      }
    }

    if (equipped.lanternStyle !== this.currentLanternStyle) {
      this.currentLanternStyle = equipped.lanternStyle;
      const pal = LANTERN_PALETTES[equipped.lanternStyle];
      const nextTex = makeLanternTexture(equipped.lanternStyle);
      const oldTex = this.lanternBodyMats[0]?.map ?? null;
      for (const mat of this.lanternBodyMats) {
        mat.map = nextTex;
        mat.emissive.setHex(pal.emissive);
        mat.needsUpdate = true;
      }
      oldTex?.dispose();
      if (this.lanternTasselMat) {
        this.lanternTasselMat.color.setHex(pal.tassel);
      }
      for (const light of this.lanternLights) {
        light.color.setHex(pal.light);
      }
    }
  }

  public triggerComboFlash() {
    if (!this.reducedMotion) {
      this.shake = Math.max(this.shake, 0.75);
    }
    this.lanternSwingAmp = Math.max(this.lanternSwingAmp, 0.16);
  }

  private updateCamera(t: number) {
    const swayScale = this.reducedMotion ? 0.18 : 1.0;
    const sway = Math.sin(t * 0.22) * 1.0 * swayScale;
    const bob = Math.sin(t * 0.16) * 0.35 * swayScale;
    const shakeAmp = this.reducedMotion ? 0 : this.shake;
    const sx = shakeAmp > 0 ? (Math.random() - 0.5) * shakeAmp * 0.6 : 0;
    const sy = shakeAmp > 0 ? (Math.random() - 0.5) * shakeAmp * 0.6 : 0;
    this.camera.position.set(sway + sx, this.camY, this.camZ + bob + sy);
    this.camera.lookAt(sway * 0.25, this.lookY, 0);
  }

  private updateFirecrackerBurst(dt: number) {
    if (this.firecrackerTimer <= 0) return;
    this.firecrackerTimer = Math.max(0, this.firecrackerTimer - dt);

    // Quick bright firecracker flashes + central flash light
    let peakLight = 0;
    for (const f of this.flashPool) {
      if (!f.active) continue;
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.age += dt;
      const p = f.age / f.duration;
      if (p >= 1) {
        f.active = false;
        f.sprite.visible = false;
        f.material.opacity = 0;
      } else {
        f.sprite.visible = true;
        // Sharp flash peak at p ~ 0.18 then quick decay
        const env = p < 0.18 ? p / 0.18 : Math.pow(1 - (p - 0.18) / 0.82, 1.8);
        const scale = 1.2 + f.maxScale * easeOutCubic(p);
        f.sprite.scale.setScalar(scale);
        f.material.opacity = f.peakOpacity * env;
        peakLight = Math.max(peakLight, env);
      }
    }

    if (this.firecrackerLight) {
      const maxIntensity = this.reducedMotion ? 16 : 42;
      this.firecrackerLight.intensity = peakLight * maxIntensity;
    }

    // Update red/gold spark particles in pre-allocated typed arrays
    const posArr = this.sparkPosAttr?.array as Float32Array | undefined;
    const colArr = this.sparkColAttr?.array as Float32Array | undefined;
    if (posArr && colArr) {
      const drag = Math.exp(-dt * 2.1);
      const gravity = this.reducedMotion ? 8.5 : 15.5;
      let anyAlive = false;

      for (let i = 0; i < this.sparkPool.length; i++) {
        const s = this.sparkPool[i];
        const i3 = i * 3;
        if (!s.active) {
          posArr[i3 + 2] = -100;
          colArr[i3] = 0;
          colArr[i3 + 1] = 0;
          colArr[i3 + 2] = 0;
          continue;
        }
        anyAlive = true;
        if (s.delay > 0) {
          s.delay -= dt;
          posArr[i3 + 2] = -100;
          colArr[i3] = 0;
          colArr[i3 + 1] = 0;
          colArr[i3 + 2] = 0;
          continue;
        }

        s.age += dt;
        const p = s.age / s.maxAge;
        if (p >= 1) {
          s.active = false;
          posArr[i3 + 2] = -100;
          colArr[i3] = 0;
          colArr[i3 + 1] = 0;
          colArr[i3 + 2] = 0;
          continue;
        }

        s.vx *= drag;
        s.vy *= drag;
        s.vz = s.vz * drag - gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (s.z < 0.08) {
          s.z = 0.08;
          s.vz = Math.abs(s.vz) * 0.25;
        }

        const brightness = Math.pow(1 - p, 1.35);
        posArr[i3] = s.x;
        posArr[i3 + 1] = s.y;
        posArr[i3 + 2] = s.z;
        colArr[i3] = s.r * brightness;
        colArr[i3 + 1] = s.g * brightness;
        colArr[i3 + 2] = s.b * brightness;
      }

      if (this.sparkPosAttr) this.sparkPosAttr.needsUpdate = true;
      if (this.sparkColAttr) this.sparkColAttr.needsUpdate = true;
      if (this.sparkPoints && (!anyAlive || this.firecrackerTimer <= 0)) {
        this.sparkPoints.visible = false;
      }
    }

    if (this.firecrackerTimer <= 0 && this.firecrackerLight) {
      this.firecrackerLight.intensity = 0;
    }
  }

  public render(game: MahjongGame, isHumanDiscardPhase: boolean) {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.time += dt;

    this.shake = this.reducedMotion ? 0 : Math.max(0, this.shake - dt * 2.5);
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

    // Subtle idle & talking bob on bot red plastic stools + seated 3D character animations
    for (let seat = 1; seat <= 3; seat++) {
      const stool = this.stoolGroups[seat];
      if (!stool) continue;
      if (this.reducedMotion) {
        stool.position.z = -7.25;
      } else if (this.talkingSeats.has(seat)) {
        stool.position.z = -7.25 + Math.abs(Math.sin(this.time * 7.5 + seat)) * 0.24;
      } else {
        stool.position.z = -7.25 + Math.sin(this.time * 1.4 + seat * 1.9) * 0.06;
      }
      const ch = this.seatedChars.get(seat as 1 | 2 | 3);
      if (ch) {
        ch.root.position.z = stool.position.z + 3.25;
        ch.update(this.time, dt, this.reducedMotion);
      }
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

    // Firecracker flashes & red/gold sparks on win
    this.updateFirecrackerBurst(dt);

    // Tumbling red-packet confetti falling on win
    if (this.confettiTimer > 0) {
      this.confettiTimer = Math.max(0, this.confettiTimer - dt);
      const fade = Math.min(1, this.confettiTimer / 0.85);
      if (this.confettiMat) this.confettiMat.opacity = 0.95 * fade;
      const flutter = this.reducedMotion ? 0.45 : 1.4;
      for (const p of this.confettiPool) {
        if (!p.mesh.visible) continue;
        p.mesh.position.x += (p.vx + Math.sin(this.time * 2.8 + p.phase) * flutter) * dt;
        p.mesh.position.y += (p.vy + Math.cos(this.time * 2.4 + p.phase) * (flutter * 0.8)) * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += p.rx * dt;
        p.mesh.rotation.y += p.ry * dt;
        p.mesh.rotation.z += p.rz * dt;
        if (p.mesh.position.z < 0.1 && this.confettiTimer > 1.2) {
          p.mesh.position.z = 16 + Math.random() * 6;
        }
        if (this.confettiTimer <= 0) {
          p.mesh.visible = false;
        }
      }
    }

    if (this.winCascadeTimer > 0) {
      this.winCascadeTimer = Math.max(0, this.winCascadeTimer - dt);
    }

    this.updateCamera(this.time);

    // Hover: raycast only against the local viewer's hand
    let hovered: TileMesh | null = null;
    if (isHumanDiscardPhase) {
      this.raycaster.setFromCamera(this.mouse, this.camera);
      this.raycastHandMeshes.length = 0;
      const handTiles = game.players[this.viewerSeat]?.hand ?? [];
      for (let i = 0; i < handTiles.length; i++) {
        const tm = this.tileMeshes.get(handTiles[i].id);
        if (tm) this.raycastHandMeshes.push(tm.mesh);
      }
      const hit = this.raycaster.intersectObjects(this.raycastHandMeshes, false)[0];
      if (hit) hovered = hit.object.parent as TileMesh;
    }
    const prevHoveredId = this.hoveredTileId;
    this.hoveredTileId = hovered ? hovered.tile.id : null;
    if (this.hoveredTileId !== null && this.hoveredTileId !== prevHoveredId) {
      playHover();
    }
    this.playerHand.setHoverX(hovered ? hovered.position.x : null);
    this.playerHand.update(this.time, dt, this.reducedMotion);
    document.body.style.cursor = hovered ? 'pointer' : 'default';

    const k = 1 - Math.exp(-dt * 12);
    const pulse = 1.45 + Math.sin(this.time * 7) * 0.4;
    const hoverLiftMax = this.reducedMotion ? 0.5 : 1.05;
    const hoverScaleMax = this.reducedMotion ? 0.03 : 0.075;
    const hoverEmissiveMax = this.reducedMotion ? 0.16 : 0.24;
    const target = this.tmpTarget;

    for (const m of this.tileMeshes.values()) {
      const isHover = m === hovered;
      const hoverVal = stepHoverSpring(m.hoverSpring, isHover ? 1 : 0, dt, this.reducedMotion);

      if (m.flight) {
        const f = m.flight;
        f.elapsed += dt;
        const u = Math.min(1, f.elapsed / f.duration);
        const e = easeOutCubic(u);

        m.position.lerpVectors(f.startPos, f.endPos, e);
        m.position.z += computeArcHeight(u, f.apex) + hoverVal * hoverLiftMax;

        this.tmpQuat.copy(f.startQuat).slerp(f.endQuat, e);
        const spin = computeFlightSpin(u, f.spinRad, this.reducedMotion);
        if (spin !== 0) {
          this.tmpSpinQuat.setFromAxisAngle(Z_AXIS, spin);
          m.quaternion.copy(this.tmpSpinQuat).multiply(this.tmpQuat);
        } else {
          m.quaternion.copy(this.tmpQuat);
        }

        const baseScale = f.startScale + (f.endScale - f.startScale) * e;
        m.restScale = baseScale;
        m.scale.setScalar(baseScale * (1 + hoverVal * hoverScaleMax));

        if (u >= 1) {
          m.restZ = f.endPos.z;
          m.restScale = f.endScale;
          m.flight = null;
          m.settleTimer = 0;
          if (this.pendingLandingIds.has(m.tile.id)) {
            this.pendingLandingIds.delete(m.tile.id);
            this.spawnRing(m.targetPos.x, m.targetPos.y, 0.03, 0xffe4a8, 0.65, 2.3, 0.45, 0.55);
          }
        }
      } else {
        target.copy(m.targetPos);
        m.position.x += (target.x - m.position.x) * k;
        m.position.y += (target.y - m.position.y) * k;
        m.restZ += (target.z - m.restZ) * k;

        let zOffset = hoverVal * hoverLiftMax;

        if (m.settleTimer >= 0) {
          m.settleTimer += dt;
          const p = m.settleTimer / SETTLE_DURATION;
          if (p >= 1) {
            m.settleTimer = -1;
          } else {
            zOffset += computeSettleBounce(p, this.reducedMotion);
          }
        }

        // Winning hand domino cascade wave
        if (this.winCascadeTimer > 0 && this.tileSeats.get(m.tile.id) === this.winCascadeSeat) {
          const idx = this.tileHandIdx.get(m.tile.id) ?? 0;
          const elapsed = this.time - this.winCascadeStart - idx * 0.04;
          if (elapsed > 0 && elapsed < 0.55) {
            zOffset += Math.sin((elapsed / 0.55) * Math.PI) * (this.reducedMotion ? 0.35 : 1.1);
          }
        }

        m.position.z = m.restZ + zOffset;
        m.quaternion.slerp(m.targetQuat, k);
        m.restScale += (m.targetScale - m.restScale) * k;
        m.scale.setScalar(m.restScale * (1 + hoverVal * hoverScaleMax));
      }

      const glow = hoverVal > 0.02 ? 1 + hoverVal * 1.2 : m.tile.id === this.lastDiscardId ? pulse : 1;
      m.setGlow(glow);
      m.setFaceEmissive(hoverVal * hoverEmissiveMax);
    }

    this.composer.render();
  }
}
