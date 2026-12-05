import { BoxGeometry, Mesh, MeshStandardMaterial, Group, EdgesGeometry, LineSegments, LineBasicMaterial, Color, Quaternion, Vector3 } from 'three';
import { Tile } from '../engine/index.js';
import { getTileTexture, tileBackTexture } from './tileTextures.js';
import { FlightKind, HoverSpringState } from './motion.js';

const TILE_WIDTH = 2;
const TILE_HEIGHT = 2.7;
const TILE_DEPTH = 1.5;

const tileGeometry = new BoxGeometry(TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH);
const tileEdgesGeometry = new EdgesGeometry(tileGeometry);

export const suitGlowColors: Record<Tile['suit'], number> = {
  dots: 0xffd166,
  bamboo: 0xffd166,
  chars: 0xffd166,
  wind: 0xffd166,
  dragon: 0xffd166,
  flower: 0xffd166,
  season: 0xffd166,
  animal: 0xffd166,
};

// Shared materials: warm ivory body and deep jade back; face uses shared CanvasTexture with per-tile material for hover emissive lift.
const bodyMaterial = new MeshStandardMaterial({ color: 0xf5efe0, roughness: 0.32, metalness: 0.05 });
const backMaterial = new MeshStandardMaterial({ map: tileBackTexture, roughness: 0.3, metalness: 0.08 });

const GOLD_HIGHLIGHT = new Color(0xffd166);
const WARM_FACE_EMISSIVE = new Color(0xffca66);

export interface TileFlight {
  kind: FlightKind;
  startPos: Vector3;
  endPos: Vector3;
  startQuat: Quaternion;
  endQuat: Quaternion;
  startScale: number;
  endScale: number;
  elapsed: number;
  duration: number;
  apex: number;
  spinRad: number;
}

export class TileMesh extends Group {
  public tile: Tile;
  public mesh: Mesh;
  public edges: LineSegments;
  /** Where the tile wants to be; render() eases towards it. */
  public targetPos = new Vector3();
  public targetQuat = new Quaternion();
  public targetScale = 1;
  public glow = 1;

  /** Base resting height and scale tracked separately from spring hover & bounce offsets. */
  public restZ = 0;
  public restScale = 1;
  public hoverSpring: HoverSpringState = { value: 0, velocity: 0 };
  public flight: TileFlight | null = null;
  public settleTimer = -1;

  private faceMat: MeshStandardMaterial;
  private faceEmissive = 0;

  constructor(tile: Tile) {
    super();
    this.tile = tile;
    this.faceMat = new MeshStandardMaterial({
      map: getTileTexture(tile),
      roughness: 0.42,
      metalness: 0.0,
      emissive: WARM_FACE_EMISSIVE.clone(),
      emissiveIntensity: 0,
    });
    // BoxGeometry groups: +x, -x, +y, -y, +z (face), -z (back)
    this.mesh = new Mesh(tileGeometry, [bodyMaterial, bodyMaterial, bodyMaterial, bodyMaterial, this.faceMat, backMaterial]);
    this.add(this.mesh);

    const mat = new LineBasicMaterial({
      color: GOLD_HIGHLIGHT.clone(),
      transparent: true,
      opacity: 0,
      toneMapped: false,
    });
    this.edges = new LineSegments(tileEdgesGeometry, mat);
    this.edges.scale.setScalar(1.012);
    this.edges.visible = false;
    this.add(this.edges);
  }

  /** mult <= 1 = outline hidden, > 1 = warm-gold outline shown (hover / last discard). */
  setGlow(mult: number) {
    if (Math.abs(mult - this.glow) < 0.005) return;
    this.glow = mult;
    const mat = this.edges.material as LineBasicMaterial;
    if (mult <= 1) {
      this.edges.visible = false;
      mat.opacity = 0;
    } else {
      this.edges.visible = true;
      mat.opacity = Math.min(1, 0.45 + (mult - 1) * 0.45);
      mat.color.copy(GOLD_HIGHLIGHT).multiplyScalar(Math.min(1.4, 0.9 + (mult - 1) * 0.35));
    }
  }

  /** Faint warm emissive lift on the tile face when hovered. */
  setFaceEmissive(intensity: number) {
    const clamped = Math.max(0, intensity);
    if (Math.abs(clamped - this.faceEmissive) < 0.002) return;
    this.faceEmissive = clamped;
    this.faceMat.emissiveIntensity = clamped;
  }

  /** Release per-tile materials while preserving shared geometry and cached face textures. */
  dispose() {
    this.faceMat.dispose();
    (this.edges.material as LineBasicMaterial).dispose();
  }
}

export { TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH };
