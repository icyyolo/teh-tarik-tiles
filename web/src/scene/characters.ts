import {
  CanvasTexture,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  SRGBColorSpace,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';

export type BotCharacterId = 'auntie-mei' | 'uncle-lim' | 'ah-boy';
export type PlayerAvatarId = 'cny-cousin' | 'kopi-uncle' | 'void-deck-auntie' | 'ah-ma-apprentice';
export type CharacterVisualId = BotCharacterId | PlayerAvatarId;

export const PLAYER_AVATAR_STORAGE_KEY = 'ttt-player-avatar';

export interface PlayerAvatarSpec {
  id: PlayerAvatarId;
  name: string;
  tagline: string;
  bio: string;
  sleeveColor: number;
  cuffColor: number;
  accessoryColor: number;
  skinColor: number;
  swatchHex: string;
  accentHex: string;
}

export const PLAYER_AVATARS: readonly PlayerAvatarSpec[] = [
  {
    id: 'cny-cousin',
    name: 'CNY Cousin',
    tagline: 'Crimson brocade mandarin top & jade beads',
    bio: 'Ready for reunion dinner with a crisp red mandarin collar and lucky jade beads.',
    sleeveColor: 0xc92230,
    cuffColor: 0xf5c242,
    accessoryColor: 0x1ea36e,
    skinColor: 0xf3c5a2,
    swatchHex: '#c92230',
    accentHex: '#f5c242',
  },
  {
    id: 'kopi-uncle',
    name: 'Kopi Uncle',
    tagline: 'Sky-blue kopitiam polo & silver watch',
    bio: 'Calm kopitiam strategist in a pressed sky-blue polo and classic silver watch.',
    sleeveColor: 0x5c8eb8,
    cuffColor: 0xf4ecd8,
    accessoryColor: 0xdce2ec,
    skinColor: 0xe6b48c,
    swatchHex: '#5c8eb8',
    accentHex: '#f4ecd8',
  },
  {
    id: 'void-deck-auntie',
    name: 'CNY Auntie',
    tagline: 'Festive vermilion blouse & emerald bangle',
    bio: 'Sharp eyes, warm laugh, festive gold-trimmed blouse and heirloom jade bangle.',
    sleeveColor: 0xd8323e,
    cuffColor: 0xffd56b,
    accessoryColor: 0x24b47e,
    skinColor: 0xf6c9a8,
    swatchHex: '#d8323e',
    accentHex: '#24b47e',
  },
  {
    id: 'ah-ma-apprentice',
    name: 'Block 88 Youth',
    tagline: 'Emerald hoodie & red lucky string',
    bio: 'Learning fast from Ah Ma in a cozy emerald hoodie with a CNY red lucky charm.',
    sleeveColor: 0x1b7a54,
    cuffColor: 0xf5c242,
    accessoryColor: 0xe32626,
    skinColor: 0xf0bf9a,
    swatchHex: '#1b7a54',
    accentHex: '#e32626',
  },
] as const;

export function getPlayerAvatarSpec(id: string | null | undefined): PlayerAvatarSpec {
  return PLAYER_AVATARS.find((a) => a.id === id) ?? PLAYER_AVATARS[0];
}

export function loadSavedPlayerAvatar(storage?: Pick<Storage, 'getItem'>): PlayerAvatarId {
  try {
    const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    const saved = target?.getItem(PLAYER_AVATAR_STORAGE_KEY);
    return getPlayerAvatarSpec(saved).id;
  } catch {
    return PLAYER_AVATARS[0].id;
  }
}

export function savePlayerAvatar(id: PlayerAvatarId, storage?: Pick<Storage, 'setItem'>): void {
  try {
    const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    target?.setItem(PLAYER_AVATAR_STORAGE_KEY, id);
  } catch {
    // Ignore private browsing errors.
  }
}

export interface ThrowPoseSample {
  reach: number;
  lift: number;
  flick: number;
}

/** Pure animation curve for a crisp grab-flick-return tile throw over normalized progress u in [0, 1]. */
export function sampleThrowCurve(u: number): ThrowPoseSample {
  const t = Math.max(0, Math.min(1, u));
  if (t < 0.28) {
    const p = t / 0.28;
    const ease = 1 - (1 - p) * (1 - p);
    return { reach: ease * 0.55, lift: ease * 0.65, flick: -ease * 0.35 };
  }
  if (t < 0.62) {
    const p = (t - 0.28) / 0.34;
    const ease = 1 - Math.pow(1 - p, 3);
    return {
      reach: 0.55 + ease * 0.45,
      lift: 0.65 + Math.sin(p * Math.PI) * 0.35 - p * 0.25,
      flick: -0.35 + ease * 1.35,
    };
  }
  const p = (t - 0.62) / 0.38;
  const ease = p * p * (3 - 2 * p);
  return {
    reach: 1 - ease,
    lift: (1 - ease) * 0.4,
    flick: (1 - ease) * 1.0,
  };
}

// --- Shared Stylized Toon Ramp & Procedural Face / Outfit CanvasTextures ---

let cachedToonRamp: CanvasTexture | null = null;
function getToonRamp(): CanvasTexture {
  if (cachedToonRamp) return cachedToonRamp;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 1;
  const ctx = c.getContext('2d')!;
  // Soft 4-step warm vinyl/cel shading ramp (no harsh black shadows)
  ctx.fillStyle = '#9c8f88';
  ctx.fillRect(0, 0, 1, 1);
  ctx.fillStyle = '#c9c0b8';
  ctx.fillRect(1, 0, 1, 1);
  ctx.fillStyle = '#eae5de';
  ctx.fillRect(2, 0, 1, 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(3, 0, 1, 1);

  const tex = new CanvasTexture(c);
  tex.minFilter = NearestFilter;
  tex.magFilter = NearestFilter;
  cachedToonRamp = tex;
  return tex;
}

interface CharacterStyle {
  skinHex: string;
  skinNum: number;
  shirtHex: string;
  shirtNum: number;
  trimHex: string;
  trimNum: number;
  pantsNum: number;
  hairNum: number;
  outfitPattern: 'brocade' | 'polo' | 'hoodie';
  faceMood: 'warm' | 'gruff' | 'cheeky' | 'bright';
  accessory: 'bun' | 'glasses' | 'cap' | 'side-part' | 'hoodie-tuft';
  eyelashes?: boolean;
  mustache?: boolean;
}

const CHARACTER_STYLES: Record<CharacterVisualId, CharacterStyle> = {
  'auntie-mei': {
    skinHex: '#f6c9a8',
    skinNum: 0xf6c9a8,
    shirtHex: '#c92230',
    shirtNum: 0xc92230,
    trimHex: '#f5c242',
    trimNum: 0xf5c242,
    pantsNum: 0x262938,
    hairNum: 0x1f181a,
    outfitPattern: 'brocade',
    faceMood: 'warm',
    accessory: 'bun',
    eyelashes: true,
  },
  'uncle-lim': {
    skinHex: '#e6b48c',
    skinNum: 0xe6b48c,
    shirtHex: '#6393ba',
    shirtNum: 0x6393ba,
    trimHex: '#f4ecd8',
    trimNum: 0xf4ecd8,
    pantsNum: 0x383c48,
    hairNum: 0x8a8f98,
    outfitPattern: 'polo',
    faceMood: 'gruff',
    accessory: 'glasses',
    mustache: true,
  },
  'ah-boy': {
    skinHex: '#f1c29c',
    skinNum: 0xf1c29c,
    shirtHex: '#e6a825',
    shirtNum: 0xe6a825,
    trimHex: '#176b48',
    trimNum: 0x176b48,
    pantsNum: 0x243040,
    hairNum: 0x1a1920,
    outfitPattern: 'hoodie',
    faceMood: 'cheeky',
    accessory: 'cap',
  },
  'cny-cousin': {
    skinHex: '#f3c5a2',
    skinNum: 0xf3c5a2,
    shirtHex: '#c92230',
    shirtNum: 0xc92230,
    trimHex: '#f5c242',
    trimNum: 0xf5c242,
    pantsNum: 0x252a38,
    hairNum: 0x1c191f,
    outfitPattern: 'brocade',
    faceMood: 'bright',
    accessory: 'side-part',
  },
  'kopi-uncle': {
    skinHex: '#e6b48c',
    skinNum: 0xe6b48c,
    shirtHex: '#5c8eb8',
    shirtNum: 0x5c8eb8,
    trimHex: '#f4ecd8',
    trimNum: 0xf4ecd8,
    pantsNum: 0x343844,
    hairNum: 0x6c717a,
    outfitPattern: 'polo',
    faceMood: 'gruff',
    accessory: 'glasses',
    mustache: true,
  },
  'void-deck-auntie': {
    skinHex: '#f6c9a8',
    skinNum: 0xf6c9a8,
    shirtHex: '#d8323e',
    shirtNum: 0xd8323e,
    trimHex: '#ffd56b',
    trimNum: 0xffd56b,
    pantsNum: 0x282936,
    hairNum: 0x22191c,
    outfitPattern: 'brocade',
    faceMood: 'warm',
    accessory: 'bun',
    eyelashes: true,
  },
  'ah-ma-apprentice': {
    skinHex: '#f0bf9a',
    skinNum: 0xf0bf9a,
    shirtHex: '#1b7a54',
    shirtNum: 0x1b7a54,
    trimHex: '#f5c242',
    trimNum: 0xf5c242,
    pantsNum: 0x232d3b,
    hairNum: 0x1a1920,
    outfitPattern: 'hoodie',
    faceMood: 'cheeky',
    accessory: 'hoodie-tuft',
  },
};

const faceTexCache = new Map<CharacterVisualId, CanvasTexture>();
const outfitTexCache = new Map<CharacterVisualId, CanvasTexture>();

function getFaceTexture(id: CharacterVisualId): CanvasTexture {
  const cached = faceTexCache.get(id);
  if (cached) return cached;

  const s = CHARACTER_STYLES[id];
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Warm smooth skin base
  ctx.fillStyle = s.skinHex;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle soft cheek radial blush centered around UV front (u = 0.5 -> x = 256)
  const drawBlush = (cx: number, cy: number) => {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 26);
    g.addColorStop(0, 'rgba(240, 112, 112, 0.42)');
    g.addColorStop(1, 'rgba(240, 112, 112, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBlush(204, 150);
  drawBlush(308, 150);

  // Big glossy stylized eyes with double specular catchlights
  const drawEye = (cx: number, cy: number) => {
    ctx.fillStyle = '#201e26';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 15, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm dark-brown iris sheen
    ctx.fillStyle = '#4e3529';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 10, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Large primary catchlight + tiny sparkle
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 5, cy - 5, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 4, cy + 5, 2.3, 0, Math.PI * 2);
    ctx.fill();

    if (s.eyelashes) {
      ctx.strokeStyle = '#201e26';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy - 2, 17, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
  };

  drawEye(222, 128);
  drawEye(290, 128);

  // Expressive eyebrows
  ctx.strokeStyle = s.accessory === 'glasses' ? '#585c66' : '#261e1c';
  ctx.lineWidth = s.faceMood === 'gruff' ? 6 : 4.5;
  ctx.lineCap = 'round';
  if (s.faceMood === 'gruff') {
    ctx.beginPath();
    ctx.moveTo(205, 101);
    ctx.lineTo(238, 105);
    ctx.moveTo(307, 101);
    ctx.lineTo(274, 105);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(222, 110, 16, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(290, 110, 16, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  // Tiny soft button nose highlight
  ctx.fillStyle = 'rgba(180, 115, 82, 0.35)';
  ctx.beginPath();
  ctx.ellipse(256, 144, 5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Optional neat uncle mustache
  if (s.mustache) {
    ctx.fillStyle = '#6c707a';
    ctx.beginPath();
    ctx.ellipse(244, 157, 14, 5.5, -0.14, 0, Math.PI * 2);
    ctx.ellipse(268, 157, 14, 5.5, 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cheerful mouth
  ctx.strokeStyle = '#6c2d2c';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (s.faceMood === 'cheeky') {
    ctx.moveTo(240, 163);
    ctx.quadraticCurveTo(258, 179, 276, 159);
  } else if (s.faceMood === 'gruff') {
    ctx.moveTo(244, 167);
    ctx.quadraticCurveTo(256, 172, 268, 165);
  } else {
    ctx.moveTo(241, 162);
    ctx.quadraticCurveTo(256, 177, 271, 162);
  }
  ctx.stroke();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  faceTexCache.set(id, tex);
  return tex;
}

function getOutfitTexture(id: CharacterVisualId): CanvasTexture {
  const cached = outfitTexCache.get(id);
  if (cached) return cached;

  const s = CHARACTER_STYLES[id];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = s.shirtHex;
  ctx.fillRect(0, 0, 256, 256);

  if (s.outfitPattern === 'brocade') {
    // Subtle CNY golden diamond & blossom brocade pattern + front frog-button strip
    ctx.strokeStyle = 'rgba(245, 194, 66, 0.28)';
    ctx.lineWidth = 2;
    for (let y = 16; y < 256; y += 32) {
      for (let x = 16; x < 256; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, y - 9);
        ctx.lineTo(x + 9, y);
        ctx.lineTo(x, y + 9);
        ctx.lineTo(x - 9, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
    // Gold mandarin trim along top neckline & center placket (u = 0.5 -> x = 128)
    ctx.fillStyle = s.trimHex;
    ctx.fillRect(0, 0, 256, 22);
    ctx.fillRect(123, 22, 10, 155);
    for (let by = 48; by <= 136; by += 28) {
      ctx.fillRect(113, by, 30, 5);
    }
  } else if (s.outfitPattern === 'polo') {
    // Crisp kopitiam polo stripes & collar band
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let y = 36; y < 256; y += 26) {
      ctx.fillRect(0, y, 256, 6);
    }
    ctx.fillStyle = s.trimHex;
    ctx.fillRect(0, 0, 256, 28);
    // Little polo placket + buttons
    ctx.fillRect(121, 28, 14, 68);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(128, 50, 3.5, 0, Math.PI * 2);
    ctx.arc(128, 74, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Cozy streetwear CNY hoodie drawstrings & chest stripe
    ctx.fillStyle = s.trimHex;
    ctx.fillRect(0, 96, 256, 22);
    ctx.fillStyle = '#fff8ea';
    ctx.fillRect(114, 16, 5, 76);
    ctx.fillRect(137, 16, 5, 76);
    ctx.fillStyle = '#f5c242';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('88', 128, 107);
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  outfitTexCache.set(id, tex);
  return tex;
}

// --- Cohesive LatheGeometry Sculpted Torso Profile (continuous waist -> chest -> shoulders -> neck) ---

let cachedTorsoGeo: LatheGeometry | null = null;
function getTorsoGeometry(): LatheGeometry {
  if (cachedTorsoGeo) return cachedTorsoGeo;
  const pts = [
    new Vector2(0.01, 0.0),
    new Vector2(1.55, 0.05),
    new Vector2(1.82, 0.45),
    new Vector2(1.78, 1.35),
    new Vector2(1.66, 2.55),
    new Vector2(1.52, 3.45),
    new Vector2(1.08, 3.92),
    new Vector2(0.68, 4.18),
    new Vector2(0.62, 4.55),
    new Vector2(0.01, 4.6),
  ];
  const geo = new LatheGeometry(pts, 24);
  // Rotate so Lathe Y-up maps to Z-up in VoidDeckTable coordinates
  geo.rotateX(Math.PI / 2);
  cachedTorsoGeo = geo;
  return geo;
}

/**
 * Cohesive stylized vinyl/chibi 3D character built with LatheGeometry torso,
 * CapsuleGeometry limbs, spherical joint sockets, and painted CanvasTexture face & CNY outfit.
 * Used both on the Block 88 red stools AND in the interactive 3D Character Preview screen.
 */
export class SeatedCharacter {
  public readonly root = new Group();
  private readonly torsoGroup = new Group();
  private readonly headGroup = new Group();
  private readonly leftShoulder = new Group();
  private readonly leftElbow = new Group();
  private readonly rightShoulder = new Group();
  private readonly rightElbow = new Group();
  private readonly phaseOffset: number;

  private throwTimer = -1;
  private readonly throwDuration = 0.56;
  public talking = false;

  constructor(kind: CharacterVisualId, phaseOffset = 0) {
    this.phaseOffset = phaseOffset;
    this.root.add(this.torsoGroup);

    const s = CHARACTER_STYLES[kind];
    const ramp = getToonRamp();

    const outfitMat = new MeshToonMaterial({
      map: getOutfitTexture(kind),
      gradientMap: ramp,
    });
    const shirtSolidMat = new MeshToonMaterial({
      color: s.shirtNum,
      gradientMap: ramp,
    });
    const trimMat = new MeshToonMaterial({
      color: s.trimNum,
      gradientMap: ramp,
    });
    const pantsMat = new MeshToonMaterial({
      color: s.pantsNum,
      gradientMap: ramp,
    });
    const skinMat = new MeshToonMaterial({
      color: s.skinNum,
      gradientMap: ramp,
    });
    const faceMat = new MeshToonMaterial({
      map: getFaceTexture(kind),
      gradientMap: ramp,
    });
    const hairMat = new MeshToonMaterial({
      color: s.hairNum,
      gradientMap: ramp,
    });

    // Smooth seated hips & capsule thighs resting seamlessly on the stool top (z = 0)
    const hipBase = new Mesh(new SphereGeometry(1.58, 16, 12), pantsMat);
    hipBase.scale.set(1.05, 0.92, 0.58);
    hipBase.position.set(0, -0.05, 0.65);
    this.torsoGroup.add(hipBase);

    const thighGeo = new CapsuleGeometry(0.62, 1.45, 8, 14);
    for (const sx of [-0.78, 0.78]) {
      const thigh = new Mesh(thighGeo, pantsMat);
      thigh.position.set(sx, 1.0, 0.62);
      this.torsoGroup.add(thigh);
    }

    // Continuous LatheGeometry sculpted torso + neck
    const torso = new Mesh(getTorsoGeometry(), outfitMat);
    torso.position.set(0, -0.1, 0.8);
    // Align texture center (u=0.5) toward +Y (table center)
    torso.rotation.z = Math.PI / 2;
    this.torsoGroup.add(torso);

    // Seamless rounded collar ring hugging neck-shoulder junction
    const collar = new Mesh(new TorusGeometry(0.82, 0.24, 10, 20), trimMat);
    collar.position.set(0, -0.08, 4.78);
    this.torsoGroup.add(collar);

    // Smooth neck capsule connecting torso to head with zero gap
    const neck = new Mesh(new CapsuleGeometry(0.56, 0.6, 8, 14), skinMat);
    neck.rotation.x = Math.PI / 2;
    neck.position.set(0, -0.05, 5.15);
    this.torsoGroup.add(neck);

    // Head group with painted CanvasTexture face
    this.headGroup.position.set(0, -0.02, 6.45);
    this.torsoGroup.add(this.headGroup);

    const headGeo = new SphereGeometry(1.72, 28, 20);
    // Align SphereGeometry poles to Z-up and front face (u=0.5, at +X) squarely toward +Y
    headGeo.rotateX(Math.PI / 2);
    headGeo.rotateZ(Math.PI / 2);
    const head = new Mesh(headGeo, faceMat);
    head.scale.set(1.04, 0.96, 1.0);
    this.headGroup.add(head);

    // Cute soft ears nestled smoothly into the sides of the head
    const earGeo = new SphereGeometry(0.32, 10, 10);
    for (const sx of [-1.68, 1.68]) {
      const ear = new Mesh(earGeo, skinMat);
      ear.scale.set(0.65, 0.85, 1.0);
      ear.position.set(sx, -0.05, -0.12);
      this.headGroup.add(ear);
    }

    // Sculpted layered hair cap + bangs (hugs head seamlessly)
    const hairBack = new Mesh(new SphereGeometry(1.8, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hairBack.rotation.x = Math.PI / 2 + 0.14;
    hairBack.position.set(0, -0.14, 0.16);
    this.headGroup.add(hairBack);

    // Soft side bangs framing the temples
    const bangGeo = new CapsuleGeometry(0.36, 0.72, 6, 10);
    for (const sx of [-1.25, 1.25]) {
      const sideLock = new Mesh(bangGeo, hairMat);
      sideLock.rotation.x = Math.PI / 2;
      sideLock.rotation.y = sx * 0.25;
      sideLock.position.set(sx, 0.72, 0.62);
      this.headGroup.add(sideLock);
    }

    if (s.accessory === 'bun') {
      // Elegant CNY top chignon bun + golden hairpin + pearl earrings
      const bun = new Mesh(new SphereGeometry(0.76, 16, 14), hairMat);
      bun.scale.set(1.05, 1.0, 0.86);
      bun.position.set(0, -0.62, 1.72);
      this.headGroup.add(bun);

      const bunRing = new Mesh(new TorusGeometry(0.56, 0.1, 8, 16), trimMat);
      bunRing.position.set(0, -0.58, 1.35);
      bunRing.rotation.x = 0.35;
      this.headGroup.add(bunRing);

      const pin = new Mesh(new CylinderGeometry(0.055, 0.045, 2.0, 8), trimMat);
      pin.rotation.z = Math.PI / 2.25;
      pin.position.set(0, -0.62, 1.74);
      this.headGroup.add(pin);

      const pearlMat = new MeshStandardMaterial({ color: 0xfff8ea, roughness: 0.18, metalness: 0.25 });
      for (const sx of [-1.72, 1.72]) {
        const pearl = new Mesh(new SphereGeometry(0.18, 10, 10), pearlMat);
        pearl.position.set(sx, 0.0, -0.45);
        this.headGroup.add(pearl);
      }
    } else if (s.accessory === 'glasses') {
      // Kopitiam gold-wire round spectacles sitting cleanly on bridge of nose
      const glassMat = new MeshStandardMaterial({ color: 0xe2c478, metalness: 0.8, roughness: 0.22 });
      const rimGeo = new TorusGeometry(0.4, 0.045, 8, 20);
      for (const sx of [-0.56, 0.56]) {
        const rim = new Mesh(rimGeo, glassMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(sx, 1.66, 0.05);
        this.headGroup.add(rim);
      }
      const bridge = new Mesh(new CapsuleGeometry(0.04, 0.28, 4, 8), glassMat);
      bridge.rotation.z = Math.PI / 2;
      bridge.position.set(0, 1.66, 0.08);
      this.headGroup.add(bridge);
    } else if (s.accessory === 'cap') {
      // Smooth dome + curved backward red CNY cap
      const capMat = new MeshToonMaterial({ color: 0xd92626, gradientMap: ramp });
      const dome = new Mesh(new SphereGeometry(1.86, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.48), capMat);
      dome.rotation.x = Math.PI / 2;
      dome.position.set(0, -0.05, 0.28);
      this.headGroup.add(dome);

      const capBtn = new Mesh(new SphereGeometry(0.16, 10, 8), trimMat);
      capBtn.position.set(0, -0.05, 2.12);
      this.headGroup.add(capBtn);

      const brim = new Mesh(new CylinderGeometry(1.05, 1.12, 0.14, 16, 1, false, 0, Math.PI), capMat);
      brim.rotation.x = Math.PI / 2 + 0.14;
      brim.rotation.y = Math.PI;
      brim.position.set(0, -1.55, 0.52);
      this.headGroup.add(brim);
    } else if (s.accessory === 'side-part' || s.accessory === 'hoodie-tuft') {
      // Soft sculpted front hair fringe / tuft
      const tuft = new Mesh(new CapsuleGeometry(0.42, 0.85, 8, 12), hairMat);
      tuft.rotation.z = Math.PI / 2 - 0.25;
      tuft.position.set(0.25, 1.15, 1.25);
      this.headGroup.add(tuft);
    }

    // Articulated arms with spherical shoulder & elbow sockets (ZERO gaps during any rotation!)
    const buildArticulatedArm = (shoulderPivot: Group, elbowPivot: Group, side: -1 | 1) => {
      shoulderPivot.position.set(side * 1.62, 0.05, 4.15);
      this.torsoGroup.add(shoulderPivot);

      // Shoulder socket ball seamlessly blending torso into sleeve
      const shoulderBall = new Mesh(new SphereGeometry(0.58, 14, 12), shirtSolidMat);
      shoulderPivot.add(shoulderBall);

      // Upper sleeve capsule anchored at shoulder pivot extending forward (+Y) & slightly down
      const upperGeo = new CapsuleGeometry(0.48, 1.15, 8, 12);
      upperGeo.translate(0, 0.8, 0);
      const upperArm = new Mesh(upperGeo, shirtSolidMat);
      upperArm.rotation.x = -0.22;
      shoulderPivot.add(upperArm);

      // Cuff ring at elbow
      const cuffRing = new Mesh(new TorusGeometry(0.47, 0.1, 8, 16), trimMat);
      cuffRing.rotation.x = Math.PI / 2;
      cuffRing.position.set(0, 1.48, -0.34);
      shoulderPivot.add(cuffRing);

      // Elbow pivot nested inside shoulderPivot
      elbowPivot.position.set(0, 1.58, -0.36);
      shoulderPivot.add(elbowPivot);

      const elbowBall = new Mesh(new SphereGeometry(0.42, 12, 10), skinMat);
      elbowPivot.add(elbowBall);

      // Forearm capsule anchored at elbow pivot
      const foreGeo = new CapsuleGeometry(0.38, 1.15, 8, 12);
      foreGeo.translate(0, 0.72, 0);
      const forearm = new Mesh(foreGeo, skinMat);
      elbowPivot.add(forearm);

      // Smooth rounded mitten-toy hand + thumb tucked seamlessly at wrist
      const hand = new Mesh(new SphereGeometry(0.52, 14, 12), skinMat);
      hand.scale.set(1.0, 1.18, 0.72);
      hand.position.set(0, 1.56, 0.02);
      elbowPivot.add(hand);

      const thumb = new Mesh(new CapsuleGeometry(0.16, 0.34, 6, 8), skinMat);
      thumb.rotation.z = side * 0.55;
      thumb.position.set(-side * 0.38, 1.48, 0.12);
      elbowPivot.add(thumb);
    };

    buildArticulatedArm(this.leftShoulder, this.leftElbow, -1);
    buildArticulatedArm(this.rightShoulder, this.rightElbow, 1);
  }

  public triggerThrow(): void {
    this.throwTimer = 0;
  }

  public update(time: number, dt: number, reducedMotion: boolean): void {
    if (this.throwTimer >= 0) {
      this.throwTimer += dt;
      if (this.throwTimer >= this.throwDuration) {
        this.throwTimer = -1;
      }
    }

    const m = reducedMotion ? 0.2 : 1.0;
    const breath = Math.sin(time * 2.0 + this.phaseOffset) * 0.08 * m;
    const talkBounce = this.talking ? Math.abs(Math.sin(time * 7.6 + this.phaseOffset)) * 0.24 * m : 0;

    this.torsoGroup.position.z = breath + talkBounce;
    this.headGroup.rotation.z =
      Math.sin(time * 0.95 + this.phaseOffset) * 0.09 * m +
      (this.talking ? Math.sin(time * 6.4 + this.phaseOffset) * 0.15 * m : 0);
    this.headGroup.rotation.x = this.talking ? Math.sin(time * 8.0) * 0.09 * m : Math.sin(time * 1.3 + this.phaseOffset) * 0.04 * m;

    // Left arm lively talk gesture / relaxed rest
    this.leftShoulder.rotation.x = this.talking ? Math.sin(time * 6.2 + this.phaseOffset) * 0.22 * m : 0;
    this.leftElbow.rotation.x = this.talking ? 0.22 + Math.cos(time * 6.2 + this.phaseOffset) * 0.18 * m : 0.08;

    // Right arm articulated shoulder + elbow throw swing
    if (this.throwTimer >= 0) {
      const sample = sampleThrowCurve(this.throwTimer / this.throwDuration);
      const tScale = reducedMotion ? 0.45 : 1.0;
      this.rightShoulder.rotation.x = sample.lift * 0.55 * tScale - sample.reach * 0.25 * tScale;
      this.rightShoulder.rotation.z = sample.reach * 0.28 * tScale;
      this.rightElbow.rotation.x = -sample.flick * 0.65 * tScale;
    } else {
      this.rightShoulder.rotation.x = this.talking ? Math.cos(time * 6.6 + this.phaseOffset) * 0.24 * m : 0;
      this.rightShoulder.rotation.z = 0;
      this.rightElbow.rotation.x = this.talking ? 0.24 + Math.sin(time * 6.6 + this.phaseOffset) * 0.18 * m : 0.08;
    }
  }
}

// --- Sculpted First-Person Player Hand & Sleeve (Cohesive Vinyl-Toy Hand, Zero Detached Parts) ---

let cachedSleeveGeo: LatheGeometry | null = null;
function getFirstPersonSleeveGeometry(): LatheGeometry {
  if (cachedSleeveGeo) return cachedSleeveGeo;
  const pts = [
    new Vector2(0.01, -5.2),
    new Vector2(1.12, -5.15),
    new Vector2(0.95, -2.5),
    new Vector2(0.84, -1.95),
    new Vector2(0.76, -1.78),
    new Vector2(0.56, -1.74),
    new Vector2(0.01, -1.74),
  ];
  return (cachedSleeveGeo = new LatheGeometry(pts, 20));
}

export class PlayerHandRig {
  public readonly root = new Group();
  private readonly armPivot = new Group();
  private readonly sleeveMat: MeshToonMaterial;
  private readonly cuffMat: MeshToonMaterial;
  private readonly accessoryMat: MeshStandardMaterial;
  private readonly skinMat: MeshToonMaterial;
  private readonly fingerGroup = new Group();

  private restX = 7.2;
  private currentX = 7.2;
  private targetHoverX: number | null = null;

  private throwActive = false;
  private throwElapsed = 0;
  private readonly throwDuration = 0.48;
  private throwStart = new Vector3();
  private throwApexPos = new Vector3();

  constructor(avatarId: PlayerAvatarId = 'cny-cousin') {
    const spec = getPlayerAvatarSpec(avatarId);
    const ramp = getToonRamp();

    this.sleeveMat = new MeshToonMaterial({
      map: getOutfitTexture(spec.id),
      gradientMap: ramp,
    });
    this.cuffMat = new MeshToonMaterial({ color: spec.cuffColor, gradientMap: ramp });
    this.accessoryMat = new MeshStandardMaterial({
      color: spec.accessoryColor,
      roughness: 0.22,
      metalness: 0.35,
    });
    this.skinMat = new MeshToonMaterial({ color: spec.skinColor, gradientMap: ramp });

    // Smooth sculpted oval palm (flattened sphere — organic, zero box edges!)
    const palm = new Mesh(new SphereGeometry(0.92, 20, 14), this.skinMat);
    palm.scale.set(0.96, 1.02, 0.44);
    palm.position.set(0, 0.1, 0);
    this.armPivot.add(palm);

    // Smoothly joined thumb with spherical base pad
    const thumbPad = new Mesh(new SphereGeometry(0.36, 12, 10), this.skinMat);
    thumbPad.position.set(-0.68, -0.05, -0.02);
    this.armPivot.add(thumbPad);

    const thumb = new Mesh(new CapsuleGeometry(0.21, 0.62, 8, 10), this.skinMat);
    thumb.rotation.z = 0.48;
    thumb.position.set(-0.92, 0.38, -0.02);
    this.armPivot.add(thumb);

    // Rounded overlapping knuckle bridge + smooth capsule fingers
    this.fingerGroup.position.set(0, 0.68, 0.01);
    const fingerSpecs: Array<{ x: number; len: number; rad: number }> = [
      { x: -0.52, len: 0.66, rad: 0.175 },
      { x: -0.18, len: 0.78, rad: 0.185 },
      { x: 0.17, len: 0.74, rad: 0.18 },
      { x: 0.5, len: 0.58, rad: 0.165 },
    ];
    for (const fs of fingerSpecs) {
      const knuckle = new Mesh(new SphereGeometry(fs.rad * 1.08, 10, 8), this.skinMat);
      knuckle.position.set(fs.x, 0.02, 0);
      this.fingerGroup.add(knuckle);

      const fGeo = new CapsuleGeometry(fs.rad, fs.len, 8, 10);
      fGeo.translate(0, fs.len * 0.5 + fs.rad * 0.35, 0);
      const finger = new Mesh(fGeo, this.skinMat);
      finger.position.set(fs.x, 0.02, 0);
      this.fingerGroup.add(finger);
    }
    this.armPivot.add(this.fingerGroup);

    // Seamless wrist capsule bridging palm directly into the sculpted cuff/sleeve
    const wrist = new Mesh(new CapsuleGeometry(0.54, 1.25, 10, 14), this.skinMat);
    wrist.position.set(0, -1.05, -0.06);
    this.armPivot.add(wrist);

    // Lucky jade bangle / watch hugging the wrist
    const bangle = new Mesh(new TorusGeometry(0.62, 0.12, 10, 22), this.accessoryMat);
    bangle.rotation.x = Math.PI / 2;
    bangle.position.set(0, -1.35, -0.07);
    this.armPivot.add(bangle);

    // Smooth gold/trim cuff ring
    const cuff = new Mesh(new TorusGeometry(0.76, 0.17, 10, 22), this.cuffMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -1.86, -0.1);
    this.armPivot.add(cuff);

    // Continuous sculpted LatheGeometry sleeve with matching outfit texture
    const sleeve = new Mesh(getFirstPersonSleeveGeometry(), this.sleeveMat);
    sleeve.position.set(0, 0, -0.14);
    this.armPivot.add(sleeve);

    this.root.add(this.armPivot);
    this.root.position.set(this.restX, -22.0, 1.2);
  }

  public setAvatar(avatarId: PlayerAvatarId): void {
    const spec = getPlayerAvatarSpec(avatarId);
    this.sleeveMat.map = getOutfitTexture(spec.id);
    this.sleeveMat.needsUpdate = true;
    this.cuffMat.color.setHex(spec.cuffColor);
    this.accessoryMat.color.setHex(spec.accessoryColor);
    this.skinMat.color.setHex(spec.skinColor);
  }

  public setHoverX(x: number | null): void {
    this.targetHoverX = x;
  }

  public triggerThrow(fromWorld: Vector3, towardWorld: Vector3): void {
    this.throwActive = true;
    this.throwElapsed = 0;
    this.throwStart.set(fromWorld.x, Math.min(-16.2, fromWorld.y - 0.6), Math.max(1.8, fromWorld.z + 0.6));
    this.throwApexPos.set(
      fromWorld.x + (towardWorld.x - fromWorld.x) * 0.45,
      fromWorld.y + (towardWorld.y - fromWorld.y) * 0.45,
      Math.max(2.6, fromWorld.z + 1.8),
    );
  }

  public update(time: number, dt: number, reducedMotion: boolean): void {
    const k = 1 - Math.exp(-dt * 12);

    if (this.throwActive) {
      this.throwElapsed += dt;
      const u = this.throwElapsed / this.throwDuration;
      if (u >= 1) {
        this.throwActive = false;
      } else {
        const sample = sampleThrowCurve(u);
        const targetX = this.throwStart.x + (this.throwApexPos.x - this.throwStart.x) * sample.reach;
        const restY = -22.0;
        const targetY =
          u < 0.28
            ? restY + (this.throwStart.y - restY) * (sample.reach / 0.55)
            : u < 0.62
              ? this.throwStart.y + (this.throwApexPos.y - this.throwStart.y) * ((sample.reach - 0.55) / 0.45)
              : restY + (this.throwApexPos.y - restY) * sample.reach;
        const targetZ = 1.3 + sample.lift * (reducedMotion ? 1.2 : 2.8);

        this.root.position.set(targetX, targetY, targetZ);
        this.currentX = targetX;
        this.armPivot.rotation.x = -sample.flick * (reducedMotion ? 0.22 : 0.48);
        this.armPivot.rotation.z = (this.throwStart.x - this.throwApexPos.x) * 0.035;
        this.fingerGroup.rotation.x = sample.flick < 0.2 ? -0.38 : 0.14;
        return;
      }
    }

    const desiredX = this.targetHoverX !== null ? Math.max(-13.5, Math.min(13.5, this.targetHoverX + 1.1)) : this.restX;
    const desiredY = this.targetHoverX !== null ? -20.8 : -22.2;
    const desiredZ = (this.targetHoverX !== null ? 1.75 : 1.1) + (reducedMotion ? 0 : Math.sin(time * 2.1) * 0.1);

    this.currentX += (desiredX - this.currentX) * k;
    this.root.position.x = this.currentX;
    this.root.position.y += (desiredY - this.root.position.y) * k;
    this.root.position.z += (desiredZ - this.root.position.z) * k;
    this.armPivot.rotation.x += (0.06 - this.armPivot.rotation.x) * k;
    this.armPivot.rotation.z += ((this.targetHoverX !== null ? 0.1 : 0.16) - this.armPivot.rotation.z) * k;
    this.fingerGroup.rotation.x += (-0.1 - this.fingerGroup.rotation.x) * k;
  }
}
