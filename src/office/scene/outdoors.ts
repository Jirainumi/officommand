import { MirroredRepeatWrapping, ShaderMaterial, type Texture } from 'three';
import { randomFrom } from '../plan/random';
import { canvas, textureOf, type Brush } from './canvas';
import type { Look } from './looks';

const WIDTH = 2048;
const HEIGHT = 1024;
/** The painting covers this many metres. */
const SPAN = 11;
const HORIZON = 560;

type Random = () => number;

/** What can be seen through the windows. */
export function viewTexture(view: Look['view']): Texture {
  const brush = canvas(WIDTH, HEIGHT);
  PAINTERS[view](brush, randomFrom(9));
  const texture = textureOf(brush);
  texture.wrapS = MirroredRepeatWrapping;
  return texture;
}

/** The painting hangs a little behind the wall, so it shifts against the window frame as one walks by. */
export const viewMaterial = (map: Texture) =>
  new ShaderMaterial({
    uniforms: { map: { value: map } },
    vertexShader: `
      varying vec3 vAt;
      varying vec3 vInward;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vAt = at.xyz;
        vInward = normal;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      uniform sampler2D map;
      varying vec3 vAt;
      varying vec3 vInward;
      void main() {
        vec3 ray = vAt - cameraPosition;
        vec3 along = vec3(vInward.z, 0.0, -vInward.x);
        float deep = max(0.15, -dot(ray, vInward));
        float x = dot(vAt, along) + dot(ray, along) / deep * 2.6;
        float y = vAt.y + ray.y / deep * 0.55;
        vec2 at = vec2(x / ${SPAN.toFixed(1)} + 0.37 * vInward.x, (y + 1.1) / ${(SPAN / 2).toFixed(1)});
        gl_FragColor = vec4(texture2D(map, at).rgb, 1.0);
        #include <colorspace_fragment>
      }`,
  });

function sky(brush: Brush, ...colors: string[]) {
  const gradient = brush.createLinearGradient(0, 0, 0, HORIZON);
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
  brush.fillStyle = gradient;
  brush.fillRect(0, 0, WIDTH, HEIGHT);
}
function disc(brush: Brush, x: number, y: number, r: number, color: string) {
  brush.fillStyle = color;
  brush.beginPath();
  brush.arc(x, y, r, 0, 7);
  brush.fill();
}
function glow(brush: Brush, x: number, y: number, r: number, color: string) {
  const light = brush.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, color);
  light.addColorStop(1, 'transparent');
  brush.fillStyle = light;
  brush.fillRect(x - r, y - r, r * 2, r * 2);
}
/** A band of land whose upper edge is a sum of waves. */
function land(brush: Brush, y: number, swing: number, wave: number, color: string, phase = 0) {
  brush.fillStyle = color;
  brush.beginPath();
  brush.moveTo(0, HEIGHT);
  for (let x = 0; x <= WIDTH; x += 8) {
    const h = Math.sin(x / wave + phase) + 0.45 * Math.sin((x / wave) * 2.3 + phase * 3);
    brush.lineTo(x, y - h * swing);
  }
  brush.lineTo(WIDTH, HEIGHT);
  brush.fill();
}
function cloud(brush: Brush, x: number, y: number, s: number, color: string) {
  for (const [dx, dy, r] of [[0, 0, 34], [38, 8, 26], [-38, 10, 24], [18, -16, 26], [-16, -10, 24]] as const) {
    disc(brush, x + dx * s, y + dy * s, r * s, color);
  }
  brush.fillStyle = color;
  brush.fillRect(x - 60 * s, y + 8 * s, 122 * s, 26 * s);
}
function tree(brush: Brush, x: number, y: number, s: number, trunk: string, crown: string[], random: Random) {
  brush.fillStyle = trunk;
  brush.fillRect(x - 5 * s, y - 70 * s, 10 * s, 75 * s);
  for (let i = 0; i < 16; i++) {
    const a = random() * 7;
    const r = Math.sqrt(random()) * 48 * s;
    disc(brush, x + Math.cos(a) * r, y - 105 * s + Math.sin(a) * r * 0.9, (16 + random() * 14) * s, crown[i % crown.length]!);
  }
}
function pine(brush: Brush, x: number, y: number, h: number, color: string, snow?: string) {
  for (let i = 0; i < 4; i++) {
    const top = y - h + (i * h) / 5;
    const w = h * (0.1 + i * 0.065);
    brush.fillStyle = color;
    brush.beginPath();
    brush.moveTo(x, top);
    brush.lineTo(x + w, top + h * 0.34);
    brush.lineTo(x - w, top + h * 0.34);
    brush.fill();
    if (!snow) continue;
    brush.fillStyle = snow;
    brush.beginPath();
    brush.moveTo(x, top);
    brush.lineTo(x + w * 0.42, top + h * 0.14);
    brush.lineTo(x - w * 0.1, top + h * 0.1);
    brush.lineTo(x - w * 0.42, top + h * 0.14);
    brush.fill();
  }
}

const PAINTERS: Record<Look['view'], (brush: Brush, random: Random) => void> = {
  city(brush, random) {
    sky(brush, '#1d2160', '#3d2f86', '#8a4a9e', '#e8718f', '#ffb97a');
    for (let i = 0; i < 130; i++) {
      disc(brush, random() * WIDTH, random() * 260, 0.6 + random() * 1.5, `rgb(255 255 255 / ${0.3 + random() * 0.6})`);
    }
    glow(brush, 620, HORIZON, 520, 'rgb(255 205 130 / 0.75)');
    disc(brush, 1480, 130, 36, '#fff3d6');
    disc(brush, 1466, 122, 32, '#3a2f80');
    const layers = [
      { color: '#7a4a96', top: 380, rise: 130, lit: 0.12, wide: 60 },
      { color: '#43357f', top: 430, rise: 220, lit: 0.3, wide: 84 },
      { color: '#1e2050', top: 590, rise: 230, lit: 0.42, wide: 118 },
    ];
    for (const { color, top, rise, lit, wide } of layers) {
      for (let x = -20; x < WIDTH; ) {
        const w = wide * (0.7 + random() * 0.7);
        const y = top + 60 - random() * rise;
        brush.fillStyle = color;
        brush.fillRect(x, y, w, HEIGHT);
        if (random() < 0.35) brush.fillRect(x + w * 0.45, y - 40, 5, 42);
        const cell = wide / 8;
        for (let wy = y + cell; wy < HEIGHT; wy += cell * 1.7) {
          for (let wx = x + cell * 0.8; wx < x + w - cell; wx += cell * 1.45) {
            if (random() > lit) continue;
            brush.fillStyle = random() < 0.75 ? '#ffd58a' : random() < 0.5 ? '#8fe8ff' : '#ff9fc6';
            brush.globalAlpha = 0.45 + random() * 0.55;
            brush.fillRect(wx, wy, cell * 0.7, cell * 0.95);
            brush.globalAlpha = 1;
          }
        }
        x += w + 3;
      }
    }
  },

  autumn(brush, random) {
    sky(brush, '#8fb0cf', '#d8c8b4', '#ffd9a0', '#ffc27a');
    glow(brush, 1500, 420, 560, 'rgb(255 240 200 / 0.9)');
    land(brush, 520, 18, 180, '#c99a78');
    const bricks = ['#9a5140', '#b0694c', '#84463c', '#c28a63', '#8d5b4a'];
    for (let x = -30, i = 0; x < WIDTH; i++) {
      const w = 170 + random() * 60;
      const y = 300 + random() * 70;
      brush.fillStyle = bricks[i % 5]!;
      brush.fillRect(x, y, w, HEIGHT);
      brush.fillStyle = '#e9d6b8';
      brush.fillRect(x - 3, y - 12, w + 6, 16);
      brush.fillStyle = '#5a3d33';
      brush.fillRect(x + w * 0.7, y - 48, 22, 40);
      for (let wy = y + 34; wy < 760; wy += 100) {
        for (let k = 0; k < 3; k++) {
          const wx = x + w * (0.14 + k * 0.29);
          brush.fillStyle = '#e9d6b8';
          brush.fillRect(wx - 4, wy - 5, w * 0.17 + 8, 66);
          brush.fillStyle = random() < 0.45 ? '#ffd98f' : '#54606e';
          brush.fillRect(wx, wy, w * 0.17, 56);
          brush.fillStyle = '#e9d6b8';
          brush.fillRect(wx, wy + 26, w * 0.17, 3);
        }
      }
      x += w + 2;
    }
    brush.fillStyle = '#a98a70';
    brush.fillRect(0, 800, WIDTH, 300);
    const crowns = [['#d9772b', '#e8973a', '#c25a26'], ['#c0392b', '#d9592f', '#e07b39'], ['#e5a93a', '#f0c050', '#d18b2a']];
    for (let x = 70, i = 0; x < WIDTH; x += 190 + random() * 90, i++) {
      tree(brush, x, 830, 1.9 + random() * 0.5, '#4f3629', crowns[i % 3]!, random);
    }
    for (let i = 0; i < 260; i++) {
      disc(brush, random() * WIDTH, 800 + random() * 220, 3 + random() * 4, crowns[i % 3]![i % 2]!);
    }
  },

  sea(brush, random) {
    sky(brush, '#3f9fe0', '#7cc4ee', '#cdeaf5', '#fdf3dc');
    glow(brush, 520, 210, 330, 'rgb(255 252 225 / 0.95)');
    disc(brush, 520, 210, 46, '#fffbe6');
    cloud(brush, 1150, 170, 1.4, 'rgb(255 255 255 / 0.85)');
    cloud(brush, 1780, 260, 1, 'rgb(255 255 255 / 0.75)');
    const water = brush.createLinearGradient(0, HORIZON - 60, 0, HEIGHT);
    water.addColorStop(0, '#5fb8d9');
    water.addColorStop(0.3, '#1f86bd');
    water.addColorStop(1, '#0f5f97');
    brush.fillStyle = water;
    brush.fillRect(0, HORIZON - 60, WIDTH, HEIGHT);
    brush.fillStyle = '#8fb3c4';
    brush.beginPath();
    brush.moveTo(860, HORIZON - 58);
    brush.quadraticCurveTo(1010, HORIZON - 170, 1160, HORIZON - 104);
    brush.quadraticCurveTo(1260, HORIZON - 130, 1390, HORIZON - 58);
    brush.fill();
    for (let i = 0; i < 240; i++) {
      const y = HORIZON - 52 + random() ** 1.6 * 330;
      const near = i % 3 === 0 ? 520 + (random() - 0.5) * 240 : random() * WIDTH;
      brush.fillStyle = `rgb(255 255 255 / ${0.12 + random() * 0.4})`;
      brush.fillRect(near, y, 12 + random() * 36, 2.5);
    }
    for (const [x, y, s] of [[340, 620, 1], [980, 590, 0.6], [1890, 640, 1.2]] as const) {
      brush.fillStyle = '#fff';
      brush.beginPath();
      brush.moveTo(x, y - 90 * s);
      brush.lineTo(x + 44 * s, y);
      brush.lineTo(x, y);
      brush.fill();
      brush.fillStyle = '#c9583a';
      brush.fillRect(x - 28 * s, y + 4 * s, 80 * s, 10 * s);
    }
    // A white village on the slope.
    land(brush, 830, 46, 330, '#d9b98a', 2);
    for (let i = 0; i < 46; i++) {
      const x = 1180 + random() * 860 - (i % 5 === 0 ? 1100 : 0);
      const y = 700 + random() * 190;
      const [w, h] = [58 + random() * 46, 50 + random() * 40];
      brush.fillStyle = i % 4 ? '#ffffff' : '#f7ead4';
      brush.fillRect(x, y, w, h + 60);
      brush.fillStyle = 'rgb(70 120 170 / 0.22)';
      brush.fillRect(x + w * 0.72, y, w * 0.28, h + 60);
      brush.fillStyle = '#2f7cbd';
      brush.fillRect(x + w * 0.2, y + h * 0.35, 11, 18);
      if (i % 6 === 0) {
        brush.beginPath();
        brush.arc(x + w / 2, y, w * 0.36, Math.PI, 0);
        brush.fill();
      }
    }
    for (let i = 0; i < 240; i++) {
      const x = (i % 3) * 720 + random() * 260;
      disc(brush, x, 940 + random() * 70, 8 + random() * 13, ['#e0478a', '#f06aa5', '#5f8f52', '#7daa62'][i % 4]!);
    }
  },

  snow(brush, random) {
    sky(brush, '#a9c6da', '#d3e2ea', '#f3efe9', '#fbe9dc');
    glow(brush, 1240, 430, 480, 'rgb(255 244 225 / 0.9)');
    const ridge = (y: number, color: string, shine: string, tall: number, step: number) => {
      for (let x = -100; x < WIDTH + 100; x += step * (0.7 + random() * 0.5)) {
        const h = tall * (0.65 + random() * 0.6);
        const w = h * 0.95;
        brush.fillStyle = color;
        brush.beginPath();
        brush.moveTo(x - w, y);
        brush.lineTo(x, y - h);
        brush.lineTo(x + w, y);
        brush.fill();
        brush.fillStyle = shine;
        brush.beginPath();
        brush.moveTo(x, y - h);
        brush.lineTo(x + w * 0.42, y - h * 0.58);
        brush.lineTo(x + w * 0.16, y - h * 0.66);
        brush.lineTo(x, y - h * 0.5);
        brush.lineTo(x - w * 0.18, y - h * 0.68);
        brush.lineTo(x - w * 0.36, y - h * 0.64);
        brush.fill();
      }
    };
    ridge(560, '#a5b9c8', '#ffffff', 270, 230);
    ridge(590, '#8da5b7', '#f4f8fa', 170, 170);
    brush.fillStyle = '#eef4f7';
    brush.fillRect(0, 570, WIDTH, HEIGHT);
    for (let x = 0; x < WIDTH; x += 15) pine(brush, x + random() * 12, 600 + random() * 14, 70 + random() * 46, '#5f7f83');
    brush.fillStyle = '#cfe2ec';
    brush.beginPath();
    brush.ellipse(900, 690, 560, 46, 0, 0, 7);
    brush.fill();
    land(brush, 790, 22, 260, '#f7fafb', 1);
    brush.fillStyle = '#b5402f';
    brush.fillRect(1430, 640, 170, 110);
    brush.fillStyle = '#ffffff';
    brush.beginPath();
    brush.moveTo(1405, 646);
    brush.lineTo(1515, 560);
    brush.lineTo(1625, 646);
    brush.fill();
    for (const x of [1455, 1545]) {
      brush.fillStyle = '#ffffff';
      brush.fillRect(x - 5, 670, 42, 46);
      brush.fillStyle = '#ffd98f';
      brush.fillRect(x, 675, 32, 36);
    }
    for (let i = 0; i < 26; i++) {
      const x = random() * WIDTH;
      if (x > 1340 && x < 1690) continue;
      pine(brush, x, 830 + random() * 130, 230 + random() * 120, '#3f6460', '#f7fafb');
    }
    for (let i = 0; i < 260; i++) disc(brush, random() * WIDTH, random() * HEIGHT, 1.5 + random() * 2.5, 'rgb(255 255 255 / 0.85)');
  },

  hills(brush, random) {
    sky(brush, '#a9c9ff', '#d3d0ff', '#ffd9ea', '#fff0d8');
    ['#ff9fb4', '#ffc58f', '#ffe58f', '#a8e6c0', '#a5d4ff', '#c9b0f5'].forEach((color, i) => {
      brush.strokeStyle = color;
      brush.globalAlpha = 0.75;
      brush.lineWidth = 19;
      brush.beginPath();
      brush.arc(720, 720, 560 - i * 18, Math.PI, 0);
      brush.stroke();
      brush.globalAlpha = 1;
    });
    for (const [x, y, s] of [[260, 200, 1.5], [1180, 130, 1.2], [1760, 260, 1.7]] as const) cloud(brush, x, y, s, '#ffffff');
    const balloons = [['#ff97b0', '#fff0d8'], ['#8fd6c0', '#ffe184'], ['#a996ee', '#ffd0e0']] as const;
    [[480, 330, 1.2], [1420, 300, 1.5], [1960, 400, 0.9]].forEach(([x, y, s], i) => {
      const [a, b] = balloons[i]!;
      disc(brush, x!, y!, 62 * s!, a);
      brush.fillStyle = b;
      for (const [w, alpha] of [[34, 1], [11, 0]] as const) {
        brush.fillStyle = alpha ? b : a;
        brush.beginPath();
        brush.ellipse(x!, y!, w * s!, 62 * s!, 0, 0, 7);
        brush.fill();
      }
      brush.fillStyle = '#c98f66';
      brush.fillRect(x! - 13 * s!, y! + 84 * s!, 26 * s!, 20 * s!);
    });
    land(brush, 560, 40, 210, '#c4ecd2');
    land(brush, 640, 42, 280, '#a5dfbd', 2);
    for (let i = 0; i < 9; i++) {
      const x = 120 + i * 225 + random() * 60;
      brush.fillStyle = '#fff6ec';
      brush.fillRect(x, 640, 62, 50);
      brush.fillStyle = ['#ff97b0', '#a996ee', '#ffbf85'][i % 3]!;
      brush.beginPath();
      brush.moveTo(x - 9, 642);
      brush.lineTo(x + 31, 602);
      brush.lineTo(x + 71, 642);
      brush.fill();
    }
    land(brush, 760, 36, 340, '#86d3a6', 4);
    for (let i = 0; i < 26; i++) {
      const x = random() * WIDTH;
      tree(brush, x, 800 + random() * 90, 0.7 + random() * 0.4, '#d9a877', ['#ffb0c8', '#ffc9da', '#ff9fbb'], random);
    }
    for (let i = 0; i < 300; i++) disc(brush, random() * WIDTH, 850 + random() * 170, 3 + random() * 3, ['#fff', '#ffe184', '#ff97b0'][i % 3]!);
  },

  park(brush, random) {
    sky(brush, '#6fb1e6', '#a9d3f0', '#e0f0f7', '#f5f5ec');
    for (const [x, y, s] of [[200, 160, 1.7], [820, 240, 1.2], [1380, 130, 1.8], [1900, 280, 1.2]] as const) cloud(brush, x, y, s, 'rgb(255 255 255 / 0.92)');
    for (let x = 0; x < WIDTH; ) {
      const w = 80 + random() * 90;
      const y = 330 + random() * 170;
      brush.fillStyle = ['#aebfcd', '#bccad4', '#9fb4c6', '#c9d2d6'][Math.floor(random() * 4)]!;
      brush.fillRect(x, y, w, HEIGHT);
      brush.fillStyle = 'rgb(255 255 255 / 0.4)';
      for (let wy = y + 16; wy < 640; wy += 22) brush.fillRect(x + 9, wy, w - 18, 8);
      x += w + random() * 70;
    }
    land(brush, 610, 12, 90, '#6fa267');
    for (let x = 0; x < WIDTH; x += 46) disc(brush, x + random() * 24, 600 + random() * 24, 34 + random() * 18, ['#5f9659', '#76a868', '#528a50'][Math.floor(random() * 3)]!);
    brush.fillStyle = '#8fc077';
    brush.fillRect(0, 650, WIDTH, HEIGHT);
    brush.strokeStyle = '#e6d8b8';
    brush.lineWidth = 46;
    brush.beginPath();
    brush.moveTo(-20, 880);
    brush.bezierCurveTo(600, 680, 1100, 980, WIDTH + 20, 760);
    brush.stroke();
    for (let i = 0; i < 13; i++) {
      tree(brush, 60 + i * 165 + random() * 60, 780 + (i % 3) * 70, 1.3 + random() * 0.5, '#6f5138', ['#4f9150', '#69a95c', '#82bd6b'], random);
    }
  },
};
