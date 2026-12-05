import { CanvasTexture, SRGBColorSpace } from 'three';
import { Tile, tileKey } from '../engine/index.js';

const textureCache = new Map<string, CanvasTexture>();

export function getTileTexture(tile: Tile): CanvasTexture {
  const key = tileKey(tile);
  if (textureCache.has(key)) {
    return textureCache.get(key)!;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 170;
  const ctx = canvas.getContext('2d')!;

  // Background color (ivory)
  ctx.fillStyle = '#f5f5dc';
  ctx.fillRect(0, 0, 128, 170);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const drawChar = (char: string, color: string, size: number, yOffset: number = 0) => {
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText(char, 64, 85 + yOffset);
  };

  const suitColors = {
    dots: '#0b6fa8',
    bamboo: '#13843a',
    chars: '#c4124f',
    wind: '#1d1340',
    dragon: '#1d1340',
    flower: '#7a1fb8',
    season: '#7a1fb8',
    animal: '#7a1fb8'
  };

  if (tile.suit === 'chars') {
    const chars = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
    drawChar(chars[tile.rank - 1], suitColors.chars, 40, -30);
    drawChar('萬', suitColors.chars, 40, 30);
  } else if (tile.suit === 'wind') {
    const winds = ['東', '南', '西', '北'];
    drawChar(winds[tile.rank - 1], suitColors.wind, 60);
  } else if (tile.suit === 'dragon') {
    if (tile.rank === 1) drawChar('中', '#d01020', 64);
    else if (tile.rank === 2) drawChar('發', '#13843a', 64);
    else if (tile.rank === 3) {
      ctx.strokeStyle = '#1a4fd0';
      ctx.lineWidth = 4;
      ctx.strokeRect(34, 45, 60, 80);
    }
  } else if (tile.suit === 'dots') {
    ctx.fillStyle = suitColors.dots;
    const drawDot = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    const centers = [];
    if (tile.rank === 1) centers.push([64, 85]);
    else if (tile.rank === 2) centers.push([64, 50], [64, 120]);
    else if (tile.rank === 3) centers.push([34, 45], [64, 85], [94, 125]);
    else if (tile.rank === 4) centers.push([34, 45], [94, 45], [34, 125], [94, 125]);
    else if (tile.rank === 5) centers.push([34, 45], [94, 45], [64, 85], [34, 125], [94, 125]);
    else if (tile.rank === 6) centers.push([34, 30], [94, 30], [34, 85], [94, 85], [34, 140], [94, 140]);
    else if (tile.rank === 7) centers.push([34, 30], [94, 30], [34, 85], [94, 85], [34, 140], [94, 140], [64, 57]);
    else if (tile.rank === 8) centers.push([34, 30], [94, 30], [34, 85], [94, 85], [34, 140], [94, 140], [34, 57], [94, 57]);
    else if (tile.rank === 9) centers.push([34, 30], [64, 30], [94, 30], [34, 85], [64, 85], [94, 85], [34, 140], [64, 140], [94, 140]);

    for (const [cx, cy] of centers) {
      drawDot(cx, cy, tile.rank === 1 ? 25 : 12);
    }
  } else if (tile.suit === 'bamboo') {
    ctx.fillStyle = suitColors.bamboo;
    const drawStick = (x: number, y: number) => {
      ctx.fillRect(x - 4, y - 15, 8, 30);
    };
    if (tile.rank === 1) {
      drawChar('雀', suitColors.bamboo, 60); // Simple bird substitute
    } else {
      const centers = [];
      if (tile.rank === 2) centers.push([64, 50], [64, 120]);
      else if (tile.rank === 3) centers.push([34, 120], [64, 120], [94, 120], [64, 50]);
      else if (tile.rank === 4) centers.push([40, 50], [88, 50], [40, 120], [88, 120]);
      else if (tile.rank === 5) centers.push([34, 45], [94, 45], [64, 85], [34, 125], [94, 125]);
      else if (tile.rank === 6) centers.push([34, 50], [64, 50], [94, 50], [34, 120], [64, 120], [94, 120]);
      else if (tile.rank === 7) centers.push([64, 25], [34, 85], [64, 85], [94, 85], [34, 140], [64, 140], [94, 140]);
      else if (tile.rank === 8) centers.push([34, 30], [94, 30], [64, 50], [34, 85], [94, 85], [64, 105], [34, 140], [94, 140]);
      else if (tile.rank === 9) centers.push([34, 30], [64, 30], [94, 30], [34, 85], [64, 85], [94, 85], [34, 140], [64, 140], [94, 140]);
      for (const [cx, cy] of centers) {
        drawStick(cx, cy);
      }
    }
  } else if (tile.suit === 'flower') {
    const flowers = ['梅', '蘭', '菊', '竹'];
    drawChar(flowers[tile.rank - 1], suitColors.flower, 50, -10);
    drawChar(tile.rank.toString(), '#ff00ff', 20, 40);
  } else if (tile.suit === 'season') {
    const seasons = ['春', '夏', '秋', '冬'];
    drawChar(seasons[tile.rank - 1], suitColors.season, 50, -10);
    drawChar(tile.rank.toString(), '#ff00ff', 20, 40);
  } else if (tile.suit === 'animal') {
    const animals = ['貓', '鼠', '雞', '蜈'];
    drawChar(animals[tile.rank - 1], suitColors.animal, 50, -10);
    drawChar(tile.rank.toString(), '#ff00ff', 20, 40);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  textureCache.set(key, texture);
  return texture;
}

const backCanvas = document.createElement('canvas');
backCanvas.width = 64;
backCanvas.height = 64;
const bctx = backCanvas.getContext('2d')!;
bctx.fillStyle = '#1a0b2e';
bctx.fillRect(0, 0, 64, 64);
bctx.strokeStyle = '#00ffff';
bctx.lineWidth = 2;
bctx.strokeRect(10, 10, 44, 44);
bctx.beginPath();
bctx.moveTo(10, 10);
bctx.lineTo(54, 54);
bctx.moveTo(54, 10);
bctx.lineTo(10, 54);
bctx.stroke();

export const tileBackTexture = new CanvasTexture(backCanvas);
tileBackTexture.colorSpace = SRGBColorSpace;
