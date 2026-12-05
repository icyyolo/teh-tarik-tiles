import { BoxGeometry, Mesh, MeshStandardMaterial, Group, EdgesGeometry, LineSegments, LineBasicMaterial, Color, Quaternion, Vector3 } from 'three';
import { Tile } from '../engine/index.js';
import { getTileTexture, tileBackTexture } from './tileTextures.js';

const TILE_WIDTH = 2;
const TILE_HEIGHT = 2.7;
const TILE_DEPTH = 1.5;

const tileGeometry = new BoxGeometry(TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH);
const tileEdgesGeometry = new EdgesGeometry(tileGeometry);

export const suitGlowColors: Record<Tile['suit'], number> = {
  dots: 0x00e5ff,
  bamboo: 0x39ff14,
  chars: 0xff2bd6,
  wind: 0xffc400,
  dragon: 0xffc400,
  flower: 0xb026ff,
  season: 0xb026ff,
  animal: 0xb026ff,
};

// Shared materials: one face material per tile key, one body material for everything.
const bodyMaterial = new MeshStandardMaterial({ color: 0x1a0f2e, roughness: 0.35, metalness: 0.6 });
const backMaterial = new MeshStandardMaterial({ map: tileBackTexture, roughness: 0.3, metalness: 0.4 });
const faceMaterials = new Map<string, MeshStandardMaterial>();
function faceMaterial(tile: Tile): MeshStandardMaterial {
  const key = `${tile.suit}-${tile.rank}`;
  let m = faceMaterials.get(key);
  if (!m) {
    m = new MeshStandardMaterial({ map: getTileTexture(tile), roughness: 0.5, metalness: 0.0 });
    faceMaterials.set(key, m);
  }
  return m;
}

/** Edge glow above 1.0 so only the edges cross the bloom threshold. */
const GLOW_BASE = 2.0;

export class TileMesh extends Group {
  public tile: Tile;
  public mesh: Mesh;
  public edges: LineSegments;
  /** Where the tile wants to be; render() eases towards it. */
  public targetPos = new Vector3();
  public targetQuat = new Quaternion();
  public targetScale = 1;
  public glow = 1;
  private baseColor: Color;

  constructor(tile: Tile) {
    super();
    this.tile = tile;
    // BoxGeometry groups: +x, -x, +y, -y, +z (face), -z (back)
    this.mesh = new Mesh(tileGeometry, [bodyMaterial, bodyMaterial, bodyMaterial, bodyMaterial, faceMaterial(tile), backMaterial]);
    this.add(this.mesh);

    this.baseColor = new Color(suitGlowColors[tile.suit]);
    const mat = new LineBasicMaterial({ color: this.baseColor.clone().multiplyScalar(GLOW_BASE), toneMapped: false });
    this.edges = new LineSegments(tileEdgesGeometry, mat);
    this.edges.scale.setScalar(1.01);
    this.add(this.edges);
  }

  /** mult 1 = normal glow, >1 brighter (hover / last discard). */
  setGlow(mult: number) {
    if (mult === this.glow) return;
    this.glow = mult;
    (this.edges.material as LineBasicMaterial).color.copy(this.baseColor).multiplyScalar(GLOW_BASE * mult);
  }
}

export { TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH };
