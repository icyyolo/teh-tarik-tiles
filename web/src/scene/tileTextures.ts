import { CanvasTexture, SRGBColorSpace } from 'three';
import { Tile, tileKey } from '../engine/index.js';
import type { TileBackId } from '../progression/battlePass.js';

const textureCache = new Map<string, CanvasTexture>();

const FONT_STACK = 'system-ui, -apple-system, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';

export function getTileTexture(tile: Tile): CanvasTexture {
  const key = tileKey(tile);
  if (textureCache.has(key)) {
    return textureCache.get(key)!;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 170;
  const ctx = canvas.getContext('2d')!;

  // Warm ivory face with subtle rounded inner bevel border
  ctx.fillStyle = '#fbf7ea';
  ctx.fillRect(0, 0, 128, 170);

  ctx.strokeStyle = '#dfd2b5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(7, 7, 114, 156, 8);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const drawChar = (char: string, color: string, size: number, yOffset: number = 0, xOffset: number = 0) => {
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px ${FONT_STACK}`;
    ctx.fillText(char, 64 + xOffset, 85 + yOffset);
  };

  const INK_BLACK = '#1c1e24';
  const INK_RED = '#c81d25';
  const INK_GREEN = '#127a3a';
  const INK_BLUE = '#145c9e';

  if (tile.suit === 'chars') {
    const chars = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
    drawChar(chars[tile.rank - 1], INK_BLACK, 44, -30);
    drawChar('萬', INK_RED, 42, 30);
  } else if (tile.suit === 'wind') {
    const winds = ['東', '南', '西', '北'];
    drawChar(winds[tile.rank - 1], INK_BLACK, 64);
  } else if (tile.suit === 'dragon') {
    if (tile.rank === 1) {
      drawChar('中', INK_RED, 68);
    } else if (tile.rank === 2) {
      drawChar('發', INK_GREEN, 66);
    } else {
      ctx.strokeStyle = INK_BLUE;
      ctx.lineWidth = 5;
      ctx.strokeRect(32, 42, 64, 86);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(38, 48, 52, 74);
    }
  } else if (tile.suit === 'dots') {
    const drawCircle = (x: number, y: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fbf7ea';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    };

    if (tile.rank === 1) {
      // Classic ornate 1-dot medallion
      ctx.fillStyle = INK_BLUE;
      ctx.beginPath();
      ctx.arc(64, 85, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK_GREEN;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(64, 85, 25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = INK_RED;
      ctx.beginPath();
      ctx.arc(64, 85, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fbf7ea';
      ctx.beginPath();
      ctx.arc(64, 85, 5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const dots: [number, number, string][] = [];
      if (tile.rank === 2) dots.push([64, 50, INK_GREEN], [64, 120, INK_BLUE]);
      else if (tile.rank === 3) dots.push([35, 44, INK_BLUE], [64, 85, INK_RED], [93, 126, INK_GREEN]);
      else if (tile.rank === 4) dots.push([38, 48, INK_BLUE], [90, 48, INK_GREEN], [38, 122, INK_GREEN], [90, 122, INK_BLUE]);
      else if (tile.rank === 5) dots.push([36, 44, INK_BLUE], [92, 44, INK_GREEN], [64, 85, INK_RED], [36, 126, INK_GREEN], [92, 126, INK_BLUE]);
      else if (tile.rank === 6) dots.push([38, 36, INK_GREEN], [90, 36, INK_GREEN], [38, 85, INK_RED], [90, 85, INK_RED], [38, 134, INK_RED], [90, 134, INK_RED]);
      else if (tile.rank === 7) dots.push([36, 36, INK_GREEN], [64, 48, INK_GREEN], [92, 60, INK_GREEN], [38, 96, INK_RED], [90, 96, INK_RED], [38, 136, INK_RED], [90, 136, INK_RED]);
      else if (tile.rank === 8) dots.push([38, 32, INK_BLUE], [90, 32, INK_BLUE], [38, 67, INK_BLUE], [90, 67, INK_BLUE], [38, 103, INK_BLUE], [90, 103, INK_BLUE], [38, 138, INK_BLUE], [90, 138, INK_BLUE]);
      else if (tile.rank === 9) dots.push([34, 34, INK_GREEN], [64, 34, INK_GREEN], [94, 34, INK_GREEN], [34, 85, INK_RED], [64, 85, INK_RED], [94, 85, INK_RED], [34, 136, INK_BLUE], [64, 136, INK_BLUE], [94, 136, INK_BLUE]);

      const r = tile.rank >= 8 ? 11 : 12.5;
      for (const [cx, cy, color] of dots) {
        drawCircle(cx, cy, r, color);
      }
    }
  } else if (tile.suit === 'bamboo') {
    const drawStick = (x: number, y: number, color: string, h: number = 32) => {
      ctx.fillStyle = color;
      ctx.fillRect(x - 4.5, y - h / 2, 9, h);
      ctx.fillStyle = '#fbf7ea';
      ctx.fillRect(x - 5.5, y - 1.5, 11, 3);
      ctx.fillStyle = color;
      ctx.fillRect(x - 6, y - h / 2, 12, 3.5);
      ctx.fillRect(x - 6, y + h / 2 - 3.5, 12, 3.5);
    };

    if (tile.rank === 1) {
      drawChar('雀', INK_GREEN, 58, -4);
      ctx.fillStyle = INK_RED;
      ctx.beginPath();
      ctx.arc(64, 125, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sticks: [number, number, string, number?][] = [];
      if (tile.rank === 2) sticks.push([64, 52, INK_BLUE, 38], [64, 118, INK_GREEN, 38]);
      else if (tile.rank === 3) sticks.push([64, 50, INK_GREEN, 36], [38, 118, INK_GREEN, 36], [90, 118, INK_GREEN, 36]);
      else if (tile.rank === 4) sticks.push([40, 52, INK_BLUE, 36], [88, 52, INK_GREEN, 36], [40, 118, INK_GREEN, 36], [88, 118, INK_BLUE, 36]);
      else if (tile.rank === 5) sticks.push([36, 48, INK_GREEN, 34], [92, 48, INK_BLUE, 34], [64, 85, INK_RED, 34], [36, 122, INK_BLUE, 34], [92, 122, INK_GREEN, 34]);
      else if (tile.rank === 6) sticks.push([36, 52, INK_GREEN, 36], [64, 52, INK_GREEN, 36], [92, 52, INK_GREEN, 36], [36, 118, INK_GREEN, 36], [64, 118, INK_GREEN, 36], [92, 118, INK_GREEN, 36]);
      else if (tile.rank === 7) sticks.push([64, 34, INK_RED, 28], [36, 85, INK_GREEN, 28], [64, 85, INK_BLUE, 28], [92, 85, INK_GREEN, 28], [36, 134, INK_GREEN, 28], [64, 134, INK_BLUE, 28], [92, 134, INK_GREEN, 28]);
      else if (tile.rank === 8) sticks.push([36, 36, INK_GREEN, 26], [92, 36, INK_GREEN, 26], [64, 54, INK_GREEN, 26], [36, 85, INK_RED, 26], [92, 85, INK_RED, 26], [64, 116, INK_BLUE, 26], [36, 134, INK_BLUE, 26], [92, 134, INK_BLUE, 26]);
      else if (tile.rank === 9) sticks.push([36, 34, INK_RED, 26], [64, 34, INK_BLUE, 26], [92, 34, INK_GREEN, 26], [36, 85, INK_RED, 26], [64, 85, INK_BLUE, 26], [92, 85, INK_GREEN, 26], [36, 136, INK_RED, 26], [64, 136, INK_BLUE, 26], [92, 136, INK_GREEN, 26]);

      for (const [cx, cy, color, h] of sticks) {
        drawStick(cx, cy, color, h);
      }
    }
  } else if (tile.suit === 'flower') {
    const flowers = ['梅', '蘭', '菊', '竹'];
    drawChar(flowers[tile.rank - 1], INK_RED, 54, -8);
    drawChar(tile.rank.toString(), INK_RED, 22, 46, 26);
  } else if (tile.suit === 'season') {
    const seasons = ['春', '夏', '秋', '冬'];
    drawChar(seasons[tile.rank - 1], INK_BLUE, 54, -8);
    drawChar(tile.rank.toString(), INK_BLUE, 22, 46, 26);
  } else if (tile.suit === 'animal') {
    const animals = ['貓', '鼠', '雞', '蜈'];
    drawChar(animals[tile.rank - 1], '#a64d00', 54, -8);
    drawChar(tile.rank.toString(), '#a64d00', 22, 46, 26);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  textureCache.set(key, texture);
  return texture;
}

const backCanvas = document.createElement('canvas');
backCanvas.width = 64;
backCanvas.height = 84;
const bctx = backCanvas.getContext('2d')!;

function paintTileBack(style: TileBackId) {
  if (style === 'peranakan-teal') {
    bctx.fillStyle = '#146975';
    bctx.fillRect(0, 0, 64, 84);
    bctx.strokeStyle = '#f5c242';
    bctx.lineWidth = 2;
    bctx.strokeRect(5, 5, 54, 74);
    bctx.strokeStyle = 'rgba(245, 194, 66, 0.55)';
    bctx.lineWidth = 1.5;
    bctx.beginPath();
    bctx.moveTo(32, 16);
    bctx.lineTo(48, 42);
    bctx.lineTo(32, 68);
    bctx.lineTo(16, 42);
    bctx.closePath();
    bctx.stroke();
    bctx.fillStyle = '#ffd866';
    bctx.beginPath();
    bctx.arc(32, 42, 4.5, 0, Math.PI * 2);
    bctx.fill();
    return;
  }

  if (style === 'imperial-ruby') {
    bctx.fillStyle = '#9e1b2b';
    bctx.fillRect(0, 0, 64, 84);
    bctx.strokeStyle = '#ffd166';
    bctx.lineWidth = 2.5;
    bctx.strokeRect(5, 5, 54, 74);
    bctx.strokeStyle = '#d48b28';
    bctx.lineWidth = 1.5;
    bctx.strokeRect(11, 11, 42, 62);
    bctx.fillStyle = 'rgba(255, 216, 102, 0.25)';
    bctx.fillRect(18, 22, 28, 40);
    return;
  }

  // Default: Classic Jade
  bctx.fillStyle = '#137a52';
  bctx.fillRect(0, 0, 64, 84);
  bctx.strokeStyle = '#1e9c6b';
  bctx.lineWidth = 2;
  bctx.strokeRect(5, 5, 54, 74);
  bctx.strokeStyle = '#0d593a';
  bctx.lineWidth = 1.5;
  bctx.strokeRect(10, 10, 44, 64);
}

paintTileBack('jade');

export const tileBackTexture = new CanvasTexture(backCanvas);
tileBackTexture.colorSpace = SRGBColorSpace;

export function setTileBackStyle(style: TileBackId): void {
  paintTileBack(style);
  tileBackTexture.needsUpdate = true;
}
