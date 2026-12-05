import { CanvasTexture, SRGBColorSpace } from 'three';
import { Tile, tileKey } from '../engine/index.js';
import type { TileBackId } from '../progression/battlePass.js';

const textureCache = new Map<string, CanvasTexture>();

const SERIF_STACK = '"KaiTi", "STKaiti", "Songti SC", "Noto Serif SC", "PingFang SC", Georgia, serif';
const UI_STACK = 'system-ui, -apple-system, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';

const BACK_SIDE_HEX: Record<TileBackId, { main: string; light: string; dark: string; trim: string }> = {
  jade: { main: '#137a52', light: '#22a874', dark: '#0b5236', trim: '#2dc288' },
  'peranakan-teal': { main: '#146975', light: '#2493a3', dark: '#0c464f', trim: '#f5c242' },
  'imperial-ruby': { main: '#9e1b2b', light: '#c93042', dark: '#690f1a', trim: '#ffd166' },
};

export function getTileTexture(tile: Tile): CanvasTexture {
  const key = tileKey(tile);
  if (textureCache.has(key)) {
    return textureCache.get(key)!;
  }

  // High-res 256x340 canvas drawn in logical 128x170 coordinates for crisp retina-quality engraving
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);

  // Polished warm bone-ivory face with soft radial acrylic sheen
  const faceGrad = ctx.createRadialGradient(54, 62, 10, 64, 85, 110);
  faceGrad.addColorStop(0, '#fffef9');
  faceGrad.addColorStop(0.68, '#faf3e2');
  faceGrad.addColorStop(1, '#ede0c4');
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 0, 128, 170);

  // Soft outer rim bevel & recessed inner carved border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(4.5, 4.5, 119, 161, 9);
  ctx.stroke();

  ctx.strokeStyle = '#d7c6a3';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(7.5, 7.5, 113, 155, 7);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 253, 245, 0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(9.2, 9.2, 109.6, 151.6, 6);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const INK_BLACK = '#1a1e26';
  const INK_RED = '#c41922';
  const INK_GREEN = '#11783c';
  const INK_BLUE = '#135596';
  const INK_AMBER = '#b85600';

  const drawEngravedChar = (
    char: string,
    color: string,
    size: number,
    yOffset = 0,
    xOffset = 0,
    fontStack = SERIF_STACK,
  ) => {
    ctx.save();
    ctx.font = `700 ${size}px ${fontStack}`;
    // Subtle top-left highlight & bottom-right engraved shadow
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillText(char, 64 + xOffset + 0.6, 85 + yOffset + 0.9);
    ctx.fillStyle = color;
    ctx.shadowColor = 'rgba(30, 20, 10, 0.16)';
    ctx.shadowBlur = 1.2;
    ctx.shadowOffsetY = 0.8;
    ctx.fillText(char, 64 + xOffset, 85 + yOffset);
    ctx.restore();
  };

  const drawCornerIndex = (label: string, color: string) => {
    ctx.save();
    ctx.font = `800 13px ${UI_STACK}`;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.78;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(label, 13, 12);
    ctx.restore();
  };

  if (tile.suit === 'chars') {
    const chars = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
    drawCornerIndex(String(tile.rank), INK_BLACK);
    drawEngravedChar(chars[tile.rank - 1], INK_BLACK, 46, -28);
    drawEngravedChar('萬', INK_RED, 46, 30);
  } else if (tile.suit === 'wind') {
    const winds = ['東', '南', '西', '北'];
    const labels = ['E', 'S', 'W', 'N'];
    drawCornerIndex(labels[tile.rank - 1], INK_BLUE);
    // Subtle corner brackets framing the honor calligraphy
    ctx.strokeStyle = 'rgba(19, 85, 150, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(18, 28, 92, 114, 10);
    ctx.stroke();
    drawEngravedChar(winds[tile.rank - 1], INK_BLACK, 68, 2);
  } else if (tile.suit === 'dragon') {
    if (tile.rank === 1) {
      drawCornerIndex('C', INK_RED);
      drawEngravedChar('中', INK_RED, 72, 2);
    } else if (tile.rank === 2) {
      drawCornerIndex('F', INK_GREEN);
      drawEngravedChar('發', INK_GREEN, 68, 2);
    } else {
      // Ornate traditional Singapore White Dragon (白板) double-notched blue frame
      drawCornerIndex('P', INK_BLUE);
      ctx.save();
      ctx.strokeStyle = INK_BLUE;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.roundRect(26, 34, 76, 102, 7);
      ctx.stroke();

      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(33, 41, 62, 88, 4);
      ctx.stroke();

      // Delicate corner bead accents inside the frame
      ctx.fillStyle = INK_BLUE;
      for (const [cx, cy] of [
        [37, 45],
        [91, 45],
        [37, 125],
        [91, 125],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  } else if (tile.suit === 'dots') {
    drawCornerIndex(String(tile.rank), INK_BLUE);

    const drawPearlDot = (x: number, y: number, r: number, color: string) => {
      ctx.save();
      // Engraved drop rim
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y + 0.9, r + 0.4, 0, Math.PI * 2);
      ctx.fill();

      // Main ring
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      // Crisp ivory concentric ring
      ctx.strokeStyle = '#fffdf5';
      ctx.lineWidth = Math.max(1.6, r * 0.18);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();

      // Inner jewel dot + glossy specular glint
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(x - r * 0.28, y - r * 0.28, Math.max(1.2, r * 0.16), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    if (tile.rank === 1) {
      // Classic ornate 1-Dot floral medallion with scalloped petal dots
      ctx.save();
      ctx.fillStyle = INK_BLUE;
      ctx.beginPath();
      ctx.arc(64, 86, 36, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fffdf5';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(64, 86, 31, 0, Math.PI * 2);
      ctx.stroke();

      // 8 petal notches around the outer medallion
      ctx.fillStyle = INK_GREEN;
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.arc(64 + Math.cos(ang) * 23, 86 + Math.sin(ang) * 23, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = INK_RED;
      ctx.beginPath();
      ctx.arc(64, 86, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fffdf5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(64, 86, 10, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fffdf5';
      ctx.beginPath();
      ctx.arc(64, 86, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const dots: [number, number, string][] = [];
      if (tile.rank === 2) dots.push([64, 52, INK_GREEN], [64, 122, INK_BLUE]);
      else if (tile.rank === 3) dots.push([36, 46, INK_BLUE], [64, 87, INK_RED], [92, 128, INK_GREEN]);
      else if (tile.rank === 4) dots.push([39, 50, INK_BLUE], [89, 50, INK_GREEN], [39, 124, INK_GREEN], [89, 124, INK_BLUE]);
      else if (tile.rank === 5) dots.push([37, 46, INK_BLUE], [91, 46, INK_GREEN], [64, 87, INK_RED], [37, 128, INK_GREEN], [91, 128, INK_BLUE]);
      else if (tile.rank === 6) dots.push([39, 39, INK_GREEN], [89, 39, INK_GREEN], [39, 87, INK_RED], [89, 87, INK_RED], [39, 135, INK_RED], [89, 135, INK_RED]);
      else if (tile.rank === 7) dots.push([36, 38, INK_GREEN], [64, 49, INK_GREEN], [92, 60, INK_GREEN], [39, 98, INK_RED], [89, 98, INK_RED], [39, 136, INK_RED], [89, 136, INK_RED]);
      else if (tile.rank === 8) dots.push([39, 35, INK_BLUE], [89, 35, INK_BLUE], [39, 70, INK_BLUE], [89, 70, INK_BLUE], [39, 105, INK_BLUE], [89, 105, INK_BLUE], [39, 140, INK_BLUE], [89, 140, INK_BLUE]);
      else if (tile.rank === 9) dots.push([35, 37, INK_GREEN], [64, 37, INK_GREEN], [93, 37, INK_GREEN], [35, 87, INK_RED], [64, 87, INK_RED], [93, 87, INK_RED], [35, 137, INK_BLUE], [64, 137, INK_BLUE], [93, 137, INK_BLUE]);

      const r = tile.rank >= 8 ? 11.2 : 13;
      for (const [cx, cy, color] of dots) {
        drawPearlDot(cx, cy, r, color);
      }
    }
  } else if (tile.suit === 'bamboo') {
    drawCornerIndex(String(tile.rank), INK_GREEN);

    const drawBambooStalk = (x: number, y: number, color: string, h = 34) => {
      ctx.save();
      const half = h / 2;
      // Soft shadow
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      ctx.roundRect(x - 4.8, y - half + 1, 9.6, h, 3);
      ctx.fill();

      // Main rounded bamboo shaft
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x - 4.8, y - half, 9.6, h, 3);
      ctx.fill();

      // Flared top, middle, and bottom bamboo nodes
      ctx.beginPath();
      ctx.roundRect(x - 6.2, y - half, 12.4, 4.4, 2);
      ctx.roundRect(x - 6.2, y + half - 4.4, 12.4, 4.4, 2);
      ctx.roundRect(x - 5.8, y - 2.2, 11.6, 4.4, 2);
      ctx.fill();

      // Ivory highlight groove down the center + crisp middle ring
      ctx.fillStyle = '#fffdf5';
      ctx.fillRect(x - 1.1, y - half + 4.5, 2.2, h - 9);
      ctx.fillRect(x - 5.2, y - 1.0, 10.4, 2.0);
      ctx.restore();
    };

    if (tile.rank === 1) {
      // Illustrated traditional 1-Bamboo emerald & crimson peacock/sparrow!
      ctx.save();
      // Decorative tail plumes
      ctx.fillStyle = INK_GREEN;
      for (const [dx, dy, rot] of [
        [-14, 22, -0.45],
        [0, 26, 0],
        [14, 22, 0.45],
      ]) {
        ctx.save();
        ctx.translate(64 + dx, 104 + dy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK_RED;
        ctx.beginPath();
        ctx.arc(0, 8, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK_GREEN;
        ctx.restore();
      }
      // Body & wing
      ctx.fillStyle = INK_GREEN;
      ctx.beginPath();
      ctx.ellipse(64, 92, 19, 25, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = INK_RED;
      ctx.beginPath();
      ctx.ellipse(64, 94, 10, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Head, crest & beak
      ctx.fillStyle = INK_BLUE;
      ctx.beginPath();
      ctx.arc(64, 58, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fffdf5';
      ctx.beginPath();
      ctx.arc(60, 56, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK_BLACK;
      ctx.beginPath();
      ctx.arc(59.5, 56, 1.7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d98a12';
      ctx.beginPath();
      ctx.moveTo(52, 57);
      ctx.lineTo(42, 60);
      ctx.lineTo(52, 63);
      ctx.closePath();
      ctx.fill();

      // Crown feather
      ctx.strokeStyle = INK_RED;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(66, 47);
      ctx.quadraticCurveTo(76, 36, 82, 41);
      ctx.stroke();
      ctx.restore();
    } else {
      const sticks: [number, number, string, number?][] = [];
      if (tile.rank === 2) sticks.push([64, 54, INK_BLUE, 40], [64, 120, INK_GREEN, 40]);
      else if (tile.rank === 3) sticks.push([64, 52, INK_BLUE, 38], [39, 120, INK_GREEN, 38], [89, 120, INK_GREEN, 38]);
      else if (tile.rank === 4) sticks.push([41, 54, INK_BLUE, 38], [87, 54, INK_GREEN, 38], [41, 120, INK_GREEN, 38], [87, 120, INK_BLUE, 38]);
      else if (tile.rank === 5) sticks.push([37, 50, INK_GREEN, 36], [91, 50, INK_BLUE, 36], [64, 87, INK_RED, 36], [37, 124, INK_BLUE, 36], [91, 124, INK_GREEN, 36]);
      else if (tile.rank === 6) sticks.push([37, 54, INK_GREEN, 38], [64, 54, INK_GREEN, 38], [91, 54, INK_GREEN, 38], [37, 120, INK_BLUE, 38], [64, 120, INK_BLUE, 38], [91, 120, INK_BLUE, 38]);
      else if (tile.rank === 7) sticks.push([64, 37, INK_RED, 30], [37, 87, INK_GREEN, 30], [64, 87, INK_BLUE, 30], [91, 87, INK_GREEN, 30], [37, 135, INK_GREEN, 30], [64, 135, INK_BLUE, 30], [91, 135, INK_GREEN, 30]);
      else if (tile.rank === 8) sticks.push([37, 38, INK_GREEN, 28], [91, 38, INK_GREEN, 28], [64, 56, INK_GREEN, 28], [37, 87, INK_RED, 28], [91, 87, INK_RED, 28], [64, 118, INK_BLUE, 28], [37, 136, INK_BLUE, 28], [91, 136, INK_BLUE, 28]);
      else if (tile.rank === 9) sticks.push([37, 37, INK_RED, 28], [64, 37, INK_BLUE, 28], [91, 37, INK_GREEN, 28], [37, 87, INK_RED, 28], [64, 87, INK_BLUE, 28], [91, 87, INK_GREEN, 28], [37, 137, INK_RED, 28], [64, 137, INK_BLUE, 28], [91, 137, INK_GREEN, 28]);

      for (const [cx, cy, color, h] of sticks) {
        drawBambooStalk(cx, cy, color, h);
      }
    }
  } else if (tile.suit === 'flower' || tile.suit === 'season' || tile.suit === 'animal') {
    const color = tile.suit === 'flower' ? INK_RED : tile.suit === 'season' ? INK_BLUE : INK_AMBER;
    const glyphs =
      tile.suit === 'flower'
        ? ['梅', '蘭', '菊', '竹']
        : tile.suit === 'season'
          ? ['春', '夏', '秋', '冬']
          : ['貓', '鼠', '雞', '蜈'];
    const labels =
      tile.suit === 'flower'
        ? ['F1', 'F2', 'F3', 'F4']
        : tile.suit === 'season'
          ? ['S1', 'S2', 'S3', 'S4']
          : ['CAT', 'RAT', 'CHK', 'CEN'];

    // Soft celebratory medallion ring behind bonus glyph
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(64, 88, 38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawCornerIndex(labels[tile.rank - 1], color);
    drawEngravedChar(glyphs[tile.rank - 1], color, 58, 2);

    // Number pill at bottom-right
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(88, 134, 24, 20, 6);
    ctx.fill();
    ctx.fillStyle = '#fffdf5';
    ctx.font = `800 13px ${UI_STACK}`;
    ctx.fillText(String(tile.rank), 100, 144.5);
    ctx.restore();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  textureCache.set(key, texture);
  return texture;
}

// --- High-Res Procedural Tile Back & Two-Tone Laminated Acrylic Side Seam ---

const backCanvas = document.createElement('canvas');
backCanvas.width = 128;
backCanvas.height = 168;
const bctx = backCanvas.getContext('2d')!;

const sideCanvas = document.createElement('canvas');
sideCanvas.width = 64;
sideCanvas.height = 64;
const sctx = sideCanvas.getContext('2d')!;

function paintTileBackAndSides(style: TileBackId) {
  const pal = BACK_SIDE_HEX[style];

  // 1. Rich acrylic tile back
  const grad = bctx.createLinearGradient(0, 0, 128, 168);
  grad.addColorStop(0, pal.light);
  grad.addColorStop(0.5, pal.main);
  grad.addColorStop(1, pal.dark);
  bctx.fillStyle = grad;
  bctx.fillRect(0, 0, 128, 168);

  // Subtle corner acrylic gloss highlight
  const gloss = bctx.createRadialGradient(26, 26, 4, 26, 26, 95);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  bctx.fillStyle = gloss;
  bctx.fillRect(0, 0, 128, 168);

  bctx.strokeStyle = pal.trim;
  bctx.lineWidth = 3;
  bctx.beginPath();
  bctx.roundRect(9, 9, 110, 150, 10);
  bctx.stroke();

  if (style === 'peranakan-teal') {
    bctx.strokeStyle = 'rgba(245, 194, 66, 0.72)';
    bctx.lineWidth = 2.5;
    bctx.beginPath();
    bctx.moveTo(64, 28);
    bctx.lineTo(98, 84);
    bctx.lineTo(64, 140);
    bctx.lineTo(30, 84);
    bctx.closePath();
    bctx.stroke();
    bctx.fillStyle = '#ffd866';
    bctx.beginPath();
    bctx.arc(64, 84, 8.5, 0, Math.PI * 2);
    bctx.fill();
  } else if (style === 'imperial-ruby') {
    bctx.strokeStyle = 'rgba(255, 216, 102, 0.65)';
    bctx.lineWidth = 2.5;
    bctx.beginPath();
    bctx.roundRect(19, 19, 90, 130, 6);
    bctx.stroke();
    bctx.fillStyle = 'rgba(255, 216, 102, 0.16)';
    bctx.beginPath();
    bctx.roundRect(30, 34, 68, 100, 5);
    bctx.fill();
  } else {
    bctx.strokeStyle = 'rgba(10, 68, 44, 0.65)';
    bctx.lineWidth = 2.5;
    bctx.beginPath();
    bctx.roundRect(19, 19, 90, 130, 6);
    bctx.stroke();
  }

  // 2. Iconic Singapore mahjong two-tone laminated side seam:
  // Top/front 64% warm cream ivory, bottom/back 36% rich jade/teal/ruby acrylic!
  // On BoxGeometry:
  // - +X / -X faces map Z along U (0 -> +Z face, 1 -> -Z back) or vice versa depending on face,
  //   so we provide dedicated horizontal (for +-X) and vertical (for +-Y) laminated textures!
  sctx.fillStyle = '#f5ecd9';
  sctx.fillRect(0, 0, 64, 64);
  sctx.fillStyle = pal.main;
  sctx.fillRect(0, 41, 64, 23);
  // Crisp thin bevel seam line between ivory & coloured acrylic
  sctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  sctx.fillRect(0, 40, 64, 1.5);
  sctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  sctx.fillRect(0, 38.5, 64, 1.5);
}

const sideCanvasX = document.createElement('canvas');
sideCanvasX.width = 64;
sideCanvasX.height = 64;
const sctxX = sideCanvasX.getContext('2d')!;

function paintSideX(style: TileBackId) {
  const pal = BACK_SIDE_HEX[style];
  sctxX.fillStyle = '#f5ecd9';
  sctxX.fillRect(0, 0, 64, 64);
  sctxX.fillStyle = pal.main;
  sctxX.fillRect(41, 0, 23, 64);
  sctxX.fillStyle = 'rgba(0, 0, 0, 0.12)';
  sctxX.fillRect(40, 0, 1.5, 64);
  sctxX.fillStyle = 'rgba(255, 255, 255, 0.35)';
  sctxX.fillRect(38.5, 0, 1.5, 64);
}

const sideCanvasNegX = document.createElement('canvas');
sideCanvasNegX.width = 64;
sideCanvasNegX.height = 64;
const sctxNegX = sideCanvasNegX.getContext('2d')!;

function paintSideNegX(style: TileBackId) {
  const pal = BACK_SIDE_HEX[style];
  sctxNegX.fillStyle = '#f5ecd9';
  sctxNegX.fillRect(0, 0, 64, 64);
  sctxNegX.fillStyle = pal.main;
  sctxNegX.fillRect(0, 0, 23, 64);
  sctxNegX.fillStyle = 'rgba(0, 0, 0, 0.12)';
  sctxNegX.fillRect(23, 0, 1.5, 64);
}

const sideCanvasPosY = document.createElement('canvas');
sideCanvasPosY.width = 64;
sideCanvasPosY.height = 64;
const sctxPosY = sideCanvasPosY.getContext('2d')!;

function paintSidePosY(style: TileBackId) {
  const pal = BACK_SIDE_HEX[style];
  sctxPosY.fillStyle = '#f5ecd9';
  sctxPosY.fillRect(0, 0, 64, 64);
  sctxPosY.fillStyle = pal.main;
  sctxPosY.fillRect(0, 0, 64, 23);
  sctxPosY.fillStyle = 'rgba(0, 0, 0, 0.12)';
  sctxPosY.fillRect(0, 23, 64, 1.5);
}

paintTileBackAndSides('jade');
paintSideX('jade');
paintSideNegX('jade');
paintSidePosY('jade');

export const tileBackTexture = new CanvasTexture(backCanvas);
tileBackTexture.colorSpace = SRGBColorSpace;
tileBackTexture.anisotropy = 4;

export const tileSidePosXTexture = new CanvasTexture(sideCanvasX);
tileSidePosXTexture.colorSpace = SRGBColorSpace;

export const tileSideNegXTexture = new CanvasTexture(sideCanvasNegX);
tileSideNegXTexture.colorSpace = SRGBColorSpace;

export const tileSidePosYTexture = new CanvasTexture(sideCanvasPosY);
tileSidePosYTexture.colorSpace = SRGBColorSpace;

export const tileSideNegYTexture = new CanvasTexture(sideCanvas);
tileSideNegYTexture.colorSpace = SRGBColorSpace;

export function setTileBackStyle(style: TileBackId): void {
  paintTileBackAndSides(style);
  paintSideX(style);
  paintSideNegX(style);
  paintSidePosY(style);
  tileBackTexture.needsUpdate = true;
  tileSidePosXTexture.needsUpdate = true;
  tileSideNegXTexture.needsUpdate = true;
  tileSidePosYTexture.needsUpdate = true;
  tileSideNegYTexture.needsUpdate = true;
}
