import { SphereGeometry } from 'three';
import type { Kit } from './kit';
import type { Look } from './looks';

type Random = () => number;

/** A flattened leaf that starts at the origin and points along +z. */
const leaf = (length: number, width: number) =>
  new SphereGeometry(0.5, 8, 6).scale(width, length * 0.035, length).translate(0, 0, length / 2);

/** Every theme has its own kind of plant. `size` is roughly its height in units of 1.4 m. */
export function plant(kit: Kit, { plants }: Look, size: number, random: Random): void {
  const s = size;
  const potted = (r: number, h: number) => {
    kit.lathe('pot', [[0.001, 0], [r * 0.72, 0], [r, h], [r * 0.88, h], [r * 0.85, h - 0.04], [0.001, h - 0.04]], [0, 0, 0]);
    kit.cylinder('bark', [r * 0.86, r * 0.86, 0.01], [0, h - 0.045, 0]);
    return h - 0.05;
  };
  const spread = (count: number, each: (angle: number, i: number) => void) => {
    for (let i = 0; i < count; i++) each(i * 2.4 + random() * 0.5, i);
  };

  switch (plants) {
    case 'monstera': {
      const y = potted(0.2 * s, 0.32 * s);
      spread(11, (angle, i) => {
        const tall = (0.35 + (i / 11) * 0.75) * s;
        const out = (0.34 - (i / 11) * 0.2) * s;
        const [x, z] = [Math.sin(angle) * out, Math.cos(angle) * out];
        kit.pipe('leaf', [[0, y, 0], [x * 0.4, y + tall * 0.7, z * 0.4], [x, y + tall, z]], 0.008 * s);
        kit.add(i % 3 ? 'leaf' : 'leafAlt', leaf(0.36 * s, 0.27 * s), [x, y + tall, z], [0.45 - (i / 11) * 0.7, angle, 0.2]);
      });
      break;
    }
    case 'ficus': {
      const y = potted(0.2 * s, 0.3 * s);
      kit.pipe('bark', [[0, y, 0], [0.03 * s, y + 0.35 * s, 0.02 * s], [-0.02 * s, y + 0.75 * s, 0]], 0.024 * s);
      spread(13, (angle, i) => {
        const out = (0.12 + random() * 0.17) * s;
        const at = [Math.sin(angle) * out, y + (0.68 + (i / 13) * 0.52) * s, Math.cos(angle) * out] as const;
        kit.ball(i % 3 ? 'leaf' : 'leafAlt', at, (0.12 + random() * 0.05) * s, [1, 0.8, 1]);
      });
      break;
    }
    case 'olive': {
      const y = potted(0.22 * s, 0.34 * s);
      kit.pipe('bark', [[0, y, 0], [0.05 * s, y + 0.25 * s, 0], [-0.03 * s, y + 0.5 * s, 0.03 * s], [0.04 * s, y + 0.75 * s, 0]], 0.03 * s);
      kit.pipe('bark', [[0, y + 0.42 * s, 0], [-0.14 * s, y + 0.62 * s, 0.05 * s], [-0.2 * s, y + 0.8 * s, 0.05 * s]], 0.017 * s);
      spread(46, (angle, i) => {
        const p = i / 46;
        const out = (0.1 + random() * 0.24) * s;
        const at = [Math.sin(angle) * out - 0.04 * s, y + (0.6 + p * 0.55) * s, Math.cos(angle) * out] as const;
        kit.add(i % 2 ? 'leaf' : 'leafAlt', leaf(0.17 * s, 0.05 * s), at, [random() * 1.6 - 0.8, angle, random()]);
      });
      break;
    }
    case 'palm': {
      const y = potted(0.19 * s, 0.3 * s);
      kit.pipe('bark', [[0, y, 0], [0.02 * s, y + 0.3 * s, 0], [0, y + 0.55 * s, 0.02 * s]], 0.03 * s);
      spread(12, (angle, i) => {
        const lift = 0.45 - (i / 12) * 1.05;
        for (const [reach, bend] of [[0.03, 0], [0.24, 0.3], [0.42, 0.75]] as const) {
          const drop = -Math.sin(bend) * 0.12;
          const at = [
            Math.sin(angle) * reach * s,
            y + (0.55 + reach * Math.sin(-lift + 0.35) * 1.3 + drop) * s,
            Math.cos(angle) * reach * s,
          ] as const;
          kit.add(i % 3 ? 'leaf' : 'leafAlt', leaf(0.27 * s, 0.085 * s), at, [lift - 0.5 + bend, angle, 0]);
        }
      });
      break;
    }
    case 'cactus': {
      const y = potted(0.19 * s, 0.26 * s);
      const column = (x: number, z: number, from: number, h: number, r: number) => {
        kit.cylinder('leaf', [r, r, h], [x, from, z], { sides: 14 });
        kit.ball('leaf', [x, from + h, z], r);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          kit.box('leafAlt', [0.012 * s, h, 0.012 * s], [x + Math.sin(a) * r, from, z + Math.cos(a) * r]);
        }
      };
      column(0, 0, y, 0.72 * s, 0.1 * s);
      for (const [side, from, h] of [[-1, 0.28, 0.22], [1, 0.42, 0.18]] as const) {
        kit.pipe('leaf', [[0, y + from * s, 0], [side * 0.15 * s, y + from * s, 0], [side * 0.2 * s, y + (from + 0.08) * s, 0]], 0.055 * s);
        column(side * 0.2 * s, 0, y + (from + 0.06) * s, h * s, 0.055 * s);
      }
      kit.ball('cushion', [0, y + 0.84 * s, 0], 0.05 * s, [1, 0.7, 1]);
      break;
    }
    case 'bush': {
      const y = potted(0.21 * s, 0.34 * s);
      spread(15, (angle, i) => {
        const h = (0.45 + random() * 0.5) * s;
        const lean = 0.06 + (i / 15) * 0.22;
        const at = [Math.sin(angle) * 0.07 * s, y, Math.cos(angle) * 0.07 * s] as const;
        kit.add(i % 3 ? 'leaf' : 'leafAlt', leaf(h, 0.085 * s), at, [lean - Math.PI / 2, angle, 0]);
      });
      break;
    }
  }
}

export function smallPlant(kit: Kit, look: Look, x: number, y: number, z: number, random: Random): void {
  kit.lathe('pot', [[0.001, 0], [0.035, 0], [0.05, 0.07], [0.042, 0.07], [0.001, 0.05]], [x, y, z]);
  const spiky = look.plants === 'cactus' || look.plants === 'bush';
  if (spiky) {
    kit.ball('leaf', [x, y + 0.1, z], 0.045, [1, 1.25, 1]);
    kit.ball('cushion', [x, y + 0.158, z], 0.014);
    return;
  }
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4;
    kit.add(i % 2 ? 'leaf' : 'leafAlt', leaf(0.12, 0.05), [x, y + 0.06, z], [-0.35 - random() * 0.9, angle, 0]);
  }
}
