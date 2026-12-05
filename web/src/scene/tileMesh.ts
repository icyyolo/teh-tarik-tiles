import { BoxGeometry, Mesh, MeshStandardMaterial, Group, EdgesGeometry, LineSegments, LineBasicMaterial, Color, Quaternion, Vector3 } from 'three';
import { Tile } from '../engine/index.js';
import { getTileTexture, tileBackTexture } from './tileTextures.js';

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

// Shared materials: warm ivory body, deep jade back, crisp ivory face per tile key.
const bodyMaterial = new MeshStandardMaterial({ color: 0xf5efe0, roughness: 0.32, metalness: 0.05 });
const backMaterial = new MeshStandardMaterial({ map: tileBackTexture, roughness: 0.3, metalness: 0.08 });
const faceMaterials = new Map<string, MeshStandardMaterial>();
function faceMaterial(tile: Tile): MeshStandardMaterial {
  const key = `${tile.suit}-${tile.rank}`;
  let m = faceMaterials.get(key);
  if (!m) {
    m = new MeshStandardMaterial({ map: getTileTexture(tile), roughness: 0.42, metalness: 0.0 });
    faceMaterials.set(key, m);
  }
  return m;
}

const GOLD_HIGHLIGHT = new Color(0xffd166);

export class TileMesh extends Group {
  public tile: Tile;
  public mesh: Mesh;
  public edges: LineSegments;
  /** Where the tile wants to be; render() eases towards it. */
  public targetPos = new Vector3();
  public targetQuat = new Quaternion();
  public targetScale = 1;
  public glow = 1;

  constructor(tile: Tile) {
    super();
    this.tile = tile;
    // BoxGeometry groups: +x, -x, +y, -y, +z (face), -z (back)
    this.mesh = new Mesh(tileGeometry, [bodyMaterial, bodyMaterial, bodyMaterial, bodyMaterial, faceMaterial(tile), backMaterial]);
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
    if (mult === this.glow) return;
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
}

export { TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH };
