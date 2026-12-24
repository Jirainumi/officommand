import { DataTexture, LinearFilter, RepeatWrapping, RGBAFormat, type Texture } from 'three';
import { OBSTACLES, ROOM } from '../plan/layout';
import { randomFrom } from '../plan/random';
import { canvas, textureOf } from './canvas';
import type { Look } from './looks';

const SIZE = 1024;
/** Metres covered by one repetition. */
const COVERS: Record<Look['floor'], number> = {
  concrete: 5,
  herringbone: 2,
  terracotta: 2,
  planks: 4,
  checker: 2,
  carpet: 2,
};

export function floorTexture({ floor, floorColors }: Look): Texture {
  const brush = canvas(SIZE, SIZE);
  const random = randomFrom(5);
  const [base, second, joint] = floorColors;
  brush.fillStyle = base;
  brush.fillRect(0, 0, SIZE, SIZE);

  /** Every board or tile is a little lighter or darker than the next. */
  const piece = (x: number, y: number, w: number, h: number, color: string, gap: number) => {
    brush.fillStyle = joint;
    brush.fillRect(x, y, w, h);
    brush.fillStyle = color;
    brush.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
    brush.fillStyle = random() < 0.5 ? '#000' : '#fff';
    brush.globalAlpha = random() * 0.09;
    brush.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
    brush.globalAlpha = 1;
  };
  const grain = (x: number, y: number, w: number, h: number) => {
    brush.fillStyle = joint;
    brush.globalAlpha = 0.09;
    const along = w > h;
    for (let i = 0; i < 5; i++) {
      const at = random();
      if (along) brush.fillRect(x, y + h * at, w, 1.5);
      else brush.fillRect(x + w * at, y, 1.5, h);
    }
    brush.globalAlpha = 1;
  };

  switch (floor) {
    case 'concrete':
      for (let i = 0; i < 260; i++) {
        const [x, y, r] = [random() * SIZE, random() * SIZE, 30 + random() * 120];
        const cloud = brush.createRadialGradient(x, y, 0, x, y, r);
        cloud.addColorStop(0, i % 2 ? second : joint);
        cloud.addColorStop(1, 'transparent');
        brush.globalAlpha = 0.12;
        brush.fillStyle = cloud;
        for (const dx of [-SIZE, 0, SIZE]) {
          for (const dy of [-SIZE, 0, SIZE]) {
            brush.setTransform(1, 0, 0, 1, dx, dy);
            brush.fillRect(x - r, y - r, r * 2, r * 2);
          }
        }
        brush.setTransform(1, 0, 0, 1, 0, 0);
      }
      brush.globalAlpha = 0.8;
      brush.fillStyle = joint;
      for (const at of [0, SIZE / 2]) {
        brush.fillRect(at, 0, 3, SIZE);
        brush.fillRect(0, at, SIZE, 3);
      }
      brush.globalAlpha = 1;
      break;
    case 'herringbone': {
      const w = SIZE / 16;
      for (let k = -24; k < 40; k++) {
        for (let m = -4; m <= 4; m++) {
          const [x, y] = [(k + 4 * m) * w, (k - 4 * m) * w];
          if (x < -8 * w || y < -8 * w || x > SIZE + 4 * w || y > SIZE + 4 * w) continue;
          // The tile repeats every 8 boards, so the tone may only depend on the position within it.
          const tone = randomFrom((((k % 8) + 8) % 8) * 8 + ((((k + 4 * m) % 8) + 8) % 8) + 1);
          for (const [bx, by, bw, bh] of [[x, y, 4 * w, w], [x + 4 * w, y - 3 * w, w, 4 * w]] as const) {
            brush.fillStyle = joint;
            brush.fillRect(bx, by, bw, bh);
            brush.fillStyle = tone() < 0.5 ? base : second;
            brush.fillRect(bx + 1.5, by + 1.5, bw - 3, bh - 3);
            brush.globalAlpha = tone() * 0.16;
            brush.fillStyle = joint;
            brush.fillRect(bx + 1.5, by + 1.5, bw - 3, bh - 3);
            brush.globalAlpha = 1;
          }
        }
      }
      break;
    }
    case 'terracotta': {
      const w = SIZE / 6;
      for (let x = 0; x < 6; x++) {
        for (let y = 0; y < 6; y++) {
          piece(x * w, y * w, w, w, random() < 0.6 ? base : second, 4);
          const glow = brush.createRadialGradient((x + 0.5) * w, (y + 0.45) * w, 0, (x + 0.5) * w, (y + 0.5) * w, w * 0.7);
          glow.addColorStop(0, 'rgb(255 220 180 / 0.16)');
          glow.addColorStop(1, 'rgb(90 30 10 / 0.12)');
          brush.fillStyle = glow;
          brush.fillRect(x * w + 4, y * w + 4, w - 8, w - 8);
        }
      }
      break;
    }
    case 'planks': {
      const h = SIZE / 24;
      for (let row = 0; row < 24; row++) {
        const seam = random() * SIZE;
        const cut = SIZE * (0.4 + random() * 0.2);
        for (const [from, length] of [[seam, cut], [seam + cut, SIZE - cut]] as const) {
          const color = random() < 0.55 ? base : second;
          const start = from % SIZE;
          const state = [start, start - SIZE] as const;
          const tone = random() * 0.12;
          for (const x of state) {
            brush.fillStyle = joint;
            brush.fillRect(x, row * h, length, h);
            brush.fillStyle = color;
            brush.fillRect(x + 1, row * h + 1, length - 2, h - 2);
            brush.globalAlpha = tone;
            brush.fillStyle = joint;
            brush.fillRect(x + 1, row * h + 1, length - 2, h - 2);
            brush.globalAlpha = 1;
          }
        }
        grain(0, row * h, SIZE, h);
      }
      break;
    }
    case 'checker': {
      const w = SIZE / 4;
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) piece(x * w, y * w, w, w, (x + y) % 2 ? second : base, 2);
      }
      for (let i = 0; i < 420; i++) {
        brush.fillStyle = [joint, '#ffffff', '#c9b6f2', '#ffd9a0'][i % 4]!;
        brush.beginPath();
        brush.ellipse(random() * SIZE, random() * SIZE, 2 + random() * 5, 2 + random() * 3, random() * 3, 0, 7);
        brush.fill();
      }
      break;
    }
    case 'carpet': {
      const w = SIZE / 4;
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
          piece(x * w, y * w, w, w, (x * 3 + y) % 4 === 0 ? second : base, 1);
          brush.globalAlpha = 0.14;
          for (let i = 0; i < 260; i++) {
            brush.fillStyle = i % 2 ? '#fff' : '#000';
            const [px, py] = [x * w + random() * (w - 14), y * w + random() * (w - 14)];
            if ((x + y) % 2) brush.fillRect(px, py, 12, 2);
            else brush.fillRect(px, py, 2, 12);
          }
          brush.globalAlpha = 1;
        }
      }
      break;
    }
  }

  const texture = textureOf(brush);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  const covers = COVERS[floor];
  texture.repeat.set((ROOM.east - ROOM.west) / covers, (ROOM.south - ROOM.north) / covers);
  if (floor === 'herringbone') texture.rotation = Math.PI / 4;
  return texture;
}

export interface Pool {
  x: number;
  z: number;
  radius: number;
  color: string;
  strength: number;
}

/**
 * What the lights and the furniture do to the floor, painted once: soft shade underneath things, pools of light
 * below lamps. Premultiplied, so one layer can darken and brighten.
 */
export function floorLight(pools: readonly Pool[], shade: number): DataTexture {
  const perMetre = 48;
  const width = Math.round((ROOM.east - ROOM.west) * perMetre);
  const height = Math.round((ROOM.south - ROOM.north) * perMetre);
  const toX = (x: number) => (x - ROOM.west) * perMetre;
  const toY = (z: number) => (z - ROOM.north) * perMetre;

  const dark = canvas(width, height);
  const FAR = 5000;
  dark.shadowColor = '#000';
  dark.shadowOffsetX = FAR;
  const soft = (blur: number, x: number, z: number, w: number, d: number) => {
    dark.shadowBlur = blur * perMetre;
    dark.fillRect(toX(x) - FAR, toY(z), w * perMetre, d * perMetre);
  };
  dark.globalAlpha = 0.75;
  for (const { x0, z0, x1, z1 } of OBSTACLES) {
    const isWall = x1 - x0 > 4 || z1 - z0 > 4 || x0 < ROOM.west;
    soft(isWall ? 0.9 : 0.35, x0 + 0.04, z0 + 0.04, x1 - x0 - 0.08, z1 - z0 - 0.08);
  }

  const light = canvas(width, height);
  light.fillStyle = '#000';
  light.fillRect(0, 0, width, height);
  light.globalCompositeOperation = 'lighter';
  for (const { x, z, radius, color, strength } of pools) {
    const r = radius * perMetre;
    const pool = light.createRadialGradient(toX(x), toY(z), 0, toX(x), toY(z), r);
    // Falls off like a bell curve, so that no edge shows.
    for (let i = 0; i <= 8; i++) {
      const alpha = Math.round(255 * Math.cos((i / 16) * Math.PI) ** 3);
      pool.addColorStop(i / 8, color + alpha.toString(16).padStart(2, '0'));
    }
    light.globalAlpha = strength;
    light.fillStyle = pool;
    light.fillRect(toX(x) - r, toY(z) - r, r * 2, r * 2);
  }
  // Every gradient is dithered the same way; where many overlap, that adds up to a visible weave.
  light.globalAlpha = 1;
  light.globalCompositeOperation = 'copy';
  light.filter = 'blur(4px)';
  light.drawImage(light.canvas, 0, 0);

  const shadow = dark.getImageData(0, 0, width, height).data;
  const { data } = light.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) data[i] = shadow[i]! * shade;
  const texture = new DataTexture(new Uint8Array(data.buffer), width, height, RGBAFormat);
  texture.flipY = true;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
