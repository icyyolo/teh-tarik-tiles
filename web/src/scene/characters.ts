import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';

export type BotCharacterId = 'auntie-mei' | 'uncle-lim' | 'ah-boy';
export type PlayerAvatarId = 'cny-cousin' | 'kopi-uncle' | 'void-deck-auntie' | 'ah-ma-apprentice';

export const PLAYER_AVATAR_STORAGE_KEY = 'ttt-player-avatar';

export interface PlayerAvatarSpec {
  id: PlayerAvatarId;
  name: string;
  tagline: string;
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
    tagline: 'Crimson mandarin sleeve & jade beads',
    sleeveColor: 0xc81e2b,
    cuffColor: 0xf5c242,
    accessoryColor: 0x1a9966,
    skinColor: 0xebb892,
    swatchHex: '#c81e2b',
    accentHex: '#f5c242',
  },
  {
    id: 'kopi-uncle',
    name: 'Kopi Uncle',
    tagline: 'Sky-blue kopitiam polo & silver watch',
    sleeveColor: 0x6f9ec2,
    cuffColor: 0xf3ecd8,
    accessoryColor: 0xd8dde6,
    skinColor: 0xdfaa82,
    swatchHex: '#6f9ec2',
    accentHex: '#f3ecd8',
  },
  {
    id: 'void-deck-auntie',
    name: 'CNY Auntie',
    tagline: 'Festive red-gold blouse & jade bangle',
    sleeveColor: 0xd9343a,
    cuffColor: 0xffd166,
    accessoryColor: 0x26b27c,
    skinColor: 0xf0c19e,
    swatchHex: '#d9343a',
    accentHex: '#26b27c',
  },
  {
    id: 'ah-ma-apprentice',
    name: 'Block 88 Youth',
    tagline: 'Emerald hoodie & red lucky band',
    sleeveColor: 0x187550,
    cuffColor: 0xf5c242,
    accessoryColor: 0xe32626,
    skinColor: 0xe8b48e,
    swatchHex: '#187550',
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
  reach: number; // 0..1 forward reach toward throw target
  lift: number; // 0..1 vertical arc lift
  flick: number; // -1..1 wrist snap angle factor
}

/** Pure animation curve for a crisp grab-flick-return tile throw over normalized progress u in [0, 1]. */
export function sampleThrowCurve(u: number): ThrowPoseSample {
  const t = Math.max(0, Math.min(1, u));
  if (t < 0.28) {
    // Reach cleanly to pick up the tile
    const p = t / 0.28;
    const ease = 1 - (1 - p) * (1 - p);
    return { reach: ease * 0.55, lift: ease * 0.65, flick: -ease * 0.35 };
  }
  if (t < 0.62) {
    // Drive forward and snap wrist to toss tile onto the felt
    const p = (t - 0.28) / 0.34;
    const ease = 1 - Math.pow(1 - p, 3);
    return {
      reach: 0.55 + ease * 0.45,
      lift: 0.65 + Math.sin(p * Math.PI) * 0.35 - p * 0.25,
      flick: -0.35 + ease * 1.35,
    };
  }
  // Smoothly return arm to rest
  const p = (t - 0.62) / 0.38;
  const ease = p * p * (3 - 2 * p);
  return {
    reach: 1 - ease,
    lift: (1 - ease) * 0.4,
    flick: (1 - ease) * 1.0,
  };
}

/** Cute stylized 3D procedural character sitting on a Block 88 red plastic stool. */
export class SeatedCharacter {
  public readonly root = new Group();
  private readonly torsoGroup = new Group();
  private readonly headGroup = new Group();
  private readonly leftArm = new Group();
  private readonly rightArm = new Group();
  private readonly phaseOffset: number;

  private throwTimer = -1;
  private readonly throwDuration = 0.54;
  public talking = false;

  constructor(kind: BotCharacterId, phaseOffset = 0) {
    this.phaseOffset = phaseOffset;
    this.root.add(this.torsoGroup);

    const palette =
      kind === 'auntie-mei'
        ? {
            shirt: 0xc91f2c,
            trim: 0xf5c242,
            pants: 0x262938,
            skin: 0xf0c29e,
            hair: 0x1c1718,
          }
        : kind === 'uncle-lim'
          ? {
              shirt: 0x7aa6c8,
              trim: 0xf3ecd8,
              pants: 0x3b3d46,
              skin: 0xdfaa82,
              hair: 0x80858e,
            }
          : {
              shirt: 0xe6aa28,
              trim: 0x156b49,
              pants: 0x232d3b,
              skin: 0xebb892,
              hair: 0x18171c,
            };

    const shirtMat = new MeshStandardMaterial({ color: palette.shirt, roughness: 0.65 });
    const trimMat = new MeshStandardMaterial({ color: palette.trim, roughness: 0.45, metalness: 0.15 });
    const pantsMat = new MeshStandardMaterial({ color: palette.pants, roughness: 0.78 });
    const skinMat = new MeshStandardMaterial({ color: palette.skin, roughness: 0.58 });
    const hairMat = new MeshStandardMaterial({ color: palette.hair, roughness: 0.72 });
    const eyeMat = new MeshStandardMaterial({ color: 0x151518, roughness: 0.25 });
    const blushMat = new MeshStandardMaterial({ color: 0xe87b7b, roughness: 0.7 });

    // Seated thighs on top of stool (z = 0 is stool seat top)
    const thighGeo = new CylinderGeometry(0.68, 0.72, 2.3, 10);
    for (const sx of [-0.82, 0.82]) {
      const thigh = new Mesh(thighGeo, pantsMat);
      thigh.position.set(sx, 0.9, 0.55);
      this.torsoGroup.add(thigh);
    }

    // Rounded chibi torso
    const body = new Mesh(new CylinderGeometry(1.48, 1.82, 3.6, 14), shirtMat);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, -0.1, 2.6);
    this.torsoGroup.add(body);

    // Collar / festive CNY trim
    const collar = new Mesh(new TorusGeometry(1.18, 0.2, 8, 18), trimMat);
    collar.position.set(0, 0.0, 4.35);
    this.torsoGroup.add(collar);

    if (kind === 'auntie-mei') {
      // Gold mandarin frog-button placket
      const placket = new Mesh(new BoxGeometry(0.28, 0.18, 2.2), trimMat);
      placket.position.set(0, 1.56, 3.1);
      this.torsoGroup.add(placket);
    } else if (kind === 'ah-boy') {
      // Hoodie front pocket band
      const pocket = new Mesh(new BoxGeometry(1.6, 0.22, 0.8), trimMat);
      pocket.position.set(0, 1.68, 1.9);
      this.torsoGroup.add(pocket);
    }

    // Head group
    this.headGroup.position.set(0, 0.05, 5.75);
    this.torsoGroup.add(this.headGroup);

    const head = new Mesh(new SphereGeometry(1.62, 16, 14), skinMat);
    head.scale.set(1.0, 0.96, 1.04);
    this.headGroup.add(head);

    // Cute eyes + rosy cheeks facing +Y toward table center
    const eyeGeo = new SphereGeometry(0.17, 10, 8);
    const blushGeo = new SphereGeometry(0.24, 8, 8);
    for (const sx of [-0.56, 0.56]) {
      const eye = new Mesh(eyeGeo, eyeMat);
      eye.position.set(sx, 1.44, 0.16);
      this.headGroup.add(eye);

      const blush = new Mesh(blushGeo, blushMat);
      blush.scale.set(1.1, 0.45, 0.7);
      blush.position.set(sx * 1.45, 1.32, -0.22);
      this.headGroup.add(blush);
    }

    // Warm little smile
    const smile = new Mesh(new TorusGeometry(0.26, 0.055, 6, 12, Math.PI), eyeMat);
    smile.rotation.x = Math.PI / 2;
    smile.rotation.z = Math.PI;
    smile.position.set(0, 1.48, -0.34);
    this.headGroup.add(smile);

    // Character-specific hair & signature Singapore accessories
    const hairCap = new Mesh(new SphereGeometry(1.68, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    hairCap.rotation.x = Math.PI / 2;
    hairCap.position.set(0, -0.1, 0.16);
    this.headGroup.add(hairCap);

    if (kind === 'auntie-mei') {
      // High CNY bun + gold hairpin + pearl earrings
      const bun = new Mesh(new SphereGeometry(0.68, 12, 10), hairMat);
      bun.position.set(0, -0.55, 1.62);
      this.headGroup.add(bun);

      const pin = new Mesh(new CylinderGeometry(0.05, 0.05, 1.8, 8), trimMat);
      pin.rotation.z = Math.PI / 2.2;
      pin.position.set(0, -0.55, 1.68);
      this.headGroup.add(pin);

      const pearlMat = new MeshStandardMaterial({ color: 0xfff8ea, roughness: 0.2, metalness: 0.25 });
      const pearlGeo = new SphereGeometry(0.18, 8, 8);
      for (const sx of [-1.58, 1.58]) {
        const ear = new Mesh(pearlGeo, pearlMat);
        ear.position.set(sx, 0.0, -0.35);
        this.headGroup.add(ear);
      }
    } else if (kind === 'uncle-lim') {
      // Iconic round kopitiam wire glasses + slight grey mustache
      const glassMat = new MeshStandardMaterial({ color: 0xd9c28a, metalness: 0.75, roughness: 0.25 });
      const rimGeo = new TorusGeometry(0.36, 0.045, 8, 16);
      for (const sx of [-0.56, 0.56]) {
        const rim = new Mesh(rimGeo, glassMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(sx, 1.56, 0.16);
        this.headGroup.add(rim);
      }
      const bridge = new Mesh(new BoxGeometry(0.38, 0.06, 0.06), glassMat);
      bridge.position.set(0, 1.56, 0.16);
      this.headGroup.add(bridge);
    } else if (kind === 'ah-boy') {
      // Cheeky backward red CNY cap
      const capMat = new MeshStandardMaterial({ color: 0xd92626, roughness: 0.5 });
      const cap = new Mesh(new SphereGeometry(1.74, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), capMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(0, -0.05, 0.22);
      this.headGroup.add(cap);

      const brim = new Mesh(new BoxGeometry(1.8, 1.25, 0.14), capMat);
      brim.position.set(0, -1.65, 0.42);
      brim.rotation.x = 0.18;
      this.headGroup.add(brim);
    }

    // Left & Right arms reaching comfortably toward table edge
    const buildArm = (pivot: Group, side: -1 | 1) => {
      pivot.position.set(side * 1.85, 0.25, 3.85);
      const sleeve = new Mesh(new CylinderGeometry(0.45, 0.52, 1.9, 10), shirtMat);
      sleeve.position.set(0, 0.85, -0.2);
      sleeve.rotation.x = 0.22;
      pivot.add(sleeve);

      const forearm = new Mesh(new CylinderGeometry(0.36, 0.42, 1.65, 10), skinMat);
      forearm.position.set(0, 2.2, -0.35);
      forearm.rotation.x = 0.08;
      pivot.add(forearm);

      const hand = new Mesh(new SphereGeometry(0.48, 12, 10), skinMat);
      hand.scale.set(1.0, 1.15, 0.72);
      hand.position.set(0, 3.05, -0.38);
      pivot.add(hand);
      this.torsoGroup.add(pivot);
    };

    buildArm(this.leftArm, -1);
    buildArm(this.rightArm, 1);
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

    const motionScale = reducedMotion ? 0.2 : 1.0;
    const breath = Math.sin(time * 1.9 + this.phaseOffset) * 0.09 * motionScale;
    const talkBounce = this.talking ? Math.abs(Math.sin(time * 7.8 + this.phaseOffset)) * 0.26 * motionScale : 0;

    this.torsoGroup.position.z = breath + talkBounce;
    this.headGroup.rotation.z =
      Math.sin(time * 0.9 + this.phaseOffset) * 0.08 * motionScale +
      (this.talking ? Math.sin(time * 6.5 + this.phaseOffset) * 0.14 * motionScale : 0);
    this.headGroup.rotation.x = this.talking ? Math.sin(time * 8.2) * 0.09 * motionScale : 0;

    // Left arm gentle talk gesture
    const leftGesture = this.talking ? Math.sin(time * 6.4 + this.phaseOffset) * 0.18 * motionScale : 0;
    this.leftArm.rotation.x = leftGesture;
    this.leftArm.position.y = 0.25 + (this.talking ? 0.25 * motionScale : 0);

    // Right arm throw animation or talk gesture
    if (this.throwTimer >= 0) {
      const sample = sampleThrowCurve(this.throwTimer / this.throwDuration);
      this.rightArm.position.y = 0.25 + sample.reach * 2.9 * (reducedMotion ? 0.45 : 1.0);
      this.rightArm.position.z = 3.85 + sample.lift * 1.45 * (reducedMotion ? 0.45 : 1.0);
      this.rightArm.rotation.x = -sample.flick * 0.52 * (reducedMotion ? 0.35 : 1.0);
    } else {
      const rightGesture = this.talking ? Math.cos(time * 6.8 + this.phaseOffset) * 0.22 * motionScale : 0;
      this.rightArm.position.y = 0.25 + (this.talking ? 0.3 * motionScale : 0);
      this.rightArm.position.z = 3.85;
      this.rightArm.rotation.x = rightGesture;
    }
  }
}

/**
 * First-person stylized 3D player hand & sleeve that tracks hovered tiles along the lower rim
 * and smoothly reaches in to flick-throw tiles when you discard or claim.
 */
export class PlayerHandRig {
  public readonly root = new Group();
  private readonly armPivot = new Group();
  private readonly sleeveMat: MeshStandardMaterial;
  private readonly cuffMat: MeshStandardMaterial;
  private readonly accessoryMat: MeshStandardMaterial;
  private readonly skinMat: MeshStandardMaterial;
  private readonly fingerGroup = new Group();

  private restX = 6.5;
  private currentX = 6.5;
  private targetHoverX: number | null = null;

  private throwActive = false;
  private throwElapsed = 0;
  private readonly throwDuration = 0.46;
  private throwStart = new Vector3();
  private throwApexPos = new Vector3();

  constructor(avatarId: PlayerAvatarId = 'cny-cousin') {
    const spec = getPlayerAvatarSpec(avatarId);
    this.sleeveMat = new MeshStandardMaterial({ color: spec.sleeveColor, roughness: 0.62 });
    this.cuffMat = new MeshStandardMaterial({ color: spec.cuffColor, roughness: 0.42, metalness: 0.18 });
    this.accessoryMat = new MeshStandardMaterial({ color: spec.accessoryColor, roughness: 0.32, metalness: 0.28 });
    this.skinMat = new MeshStandardMaterial({ color: spec.skinColor, roughness: 0.56 });

    // Local coordinates: wrist/palm near (0, 0, 0), sleeve extending back along -Y toward the player
    const palm = new Mesh(new BoxGeometry(1.45, 1.55, 0.58), this.skinMat);
    palm.position.set(0, 0.1, 0);
    this.armPivot.add(palm);

    // Rounded thumb on the left (-X)
    const thumb = new Mesh(new CylinderGeometry(0.22, 0.25, 0.95, 10), this.skinMat);
    thumb.rotation.z = 0.45;
    thumb.position.set(-0.82, 0.35, -0.04);
    this.armPivot.add(thumb);

    // Four cute stylized fingers at +Y (curl slightly when holding a tile, open on release)
    this.fingerGroup.position.set(0, 0.85, 0.02);
    const fingerGeo = new CylinderGeometry(0.16, 0.19, 0.95, 8);
    const xs = [-0.48, -0.16, 0.16, 0.48];
    xs.forEach((fx, idx) => {
      const f = new Mesh(fingerGeo, this.skinMat);
      f.position.set(fx, 0.44 + (idx === 1 || idx === 2 ? 0.08 : 0), 0);
      this.fingerGroup.add(f);
    });
    this.armPivot.add(this.fingerGroup);

    // Wrist & lucky CNY bracelet / watch
    const wrist = new Mesh(new CylinderGeometry(0.56, 0.64, 1.5, 12), this.skinMat);
    wrist.position.set(0, -1.2, -0.08);
    this.armPivot.add(wrist);

    const bangle = new Mesh(new TorusGeometry(0.64, 0.12, 8, 18), this.accessoryMat);
    bangle.rotation.x = Math.PI / 2;
    bangle.position.set(0, -1.35, -0.08);
    this.armPivot.add(bangle);

    // Decorative cuff + CNY sleeve extending toward camera bottom
    const cuff = new Mesh(new CylinderGeometry(0.76, 0.82, 0.55, 14), this.cuffMat);
    cuff.position.set(0, -2.05, -0.14);
    this.armPivot.add(cuff);

    const sleeve = new Mesh(new CylinderGeometry(0.84, 1.08, 4.8, 14), this.sleeveMat);
    sleeve.position.set(0, -4.6, -0.35);
    this.armPivot.add(sleeve);

    this.root.add(this.armPivot);
    this.root.position.set(this.restX, -21.8, 1.4);
  }

  public setAvatar(avatarId: PlayerAvatarId): void {
    const spec = getPlayerAvatarSpec(avatarId);
    this.sleeveMat.color.setHex(spec.sleeveColor);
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
        const restY = -21.8;
        const targetY =
          u < 0.28
            ? restY + (this.throwStart.y - restY) * (sample.reach / 0.55)
            : u < 0.62
              ? this.throwStart.y + (this.throwApexPos.y - this.throwStart.y) * ((sample.reach - 0.55) / 0.45)
              : restY + (this.throwApexPos.y - restY) * sample.reach;
        const targetZ = 1.4 + sample.lift * (reducedMotion ? 1.2 : 2.8);

        this.root.position.set(targetX, targetY, targetZ);
        this.currentX = targetX;
        this.armPivot.rotation.x = -sample.flick * (reducedMotion ? 0.22 : 0.48);
        this.armPivot.rotation.z = (this.throwStart.x - this.throwApexPos.x) * 0.035;
        // Fingers curl while grabbing, open crisply on flick release
        this.fingerGroup.rotation.x = sample.flick < 0.2 ? -0.42 : 0.14;
        return;
      }
    }

    // Idle / hover tracking along the lower edge — never covers any standing tile
    const desiredX = this.targetHoverX !== null ? Math.max(-13.5, Math.min(13.5, this.targetHoverX + 1.2)) : this.restX;
    const desiredY = this.targetHoverX !== null ? -20.6 : -22.2;
    const desiredZ = (this.targetHoverX !== null ? 1.85 : 1.15) + (reducedMotion ? 0 : Math.sin(time * 2.1) * 0.12);

    this.currentX += (desiredX - this.currentX) * k;
    this.root.position.x = this.currentX;
    this.root.position.y += (desiredY - this.root.position.y) * k;
    this.root.position.z += (desiredZ - this.root.position.z) * k;
    this.armPivot.rotation.x += (0.06 - this.armPivot.rotation.x) * k;
    this.armPivot.rotation.z += ((this.targetHoverX !== null ? 0.12 : 0.18) - this.armPivot.rotation.z) * k;
    this.fingerGroup.rotation.x += (-0.12 - this.fingerGroup.rotation.x) * k;
  }
}
