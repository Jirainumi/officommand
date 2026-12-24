import { InstancedBufferAttribute, InstancedMesh, PlaneGeometry, ShaderMaterial } from 'three';
import type { Agent } from '../../core/agent';
import { STATUS_COLORS } from '../colors';
import { randomFrom } from '../plan/random';
import { canvas, textureOf, type Brush } from './canvas';

/** What a screen shows from a distance. Every picture is one cell of a single texture. */
const PICTURES = [
  'off', 'code', 'text', 'search', 'web', 'tests', 'progress', 'terminal',
  'branches', 'board', 'thinking', 'team', 'waiting', 'done', 'error',
] as const;
type Picture = (typeof PICTURES)[number];

export function pictureOf(agent: Agent | undefined): Picture {
  if (!agent) return 'off';
  if (agent.status === 'waiting') return 'waiting';
  if (agent.status === 'done' || agent.status === 'error') return agent.status;
  if (agent.status !== 'working') return 'off';
  switch (agent.doing) {
    case 'writing':
      return 'code';
    case 'reading':
      return 'text';
    case 'searching':
      return 'search';
    case 'browsing':
      return 'web';
    case 'testing':
    case 'checking':
      return 'tests';
    case 'building':
    case 'installing':
    case 'compacting':
      return 'progress';
    case 'running':
    case 'usingTool':
      return 'terminal';
    case 'versioning':
      return 'branches';
    case 'planning':
      return 'board';
    case 'delegating':
    case 'awaitingAgents':
      return 'team';
    default:
      return 'thinking';
  }
}

const COLUMNS = 4;
const ROWS = 4;
const W = 256;
const H = 160;
/** These scroll, so they are drawn to repeat from bottom to top. */
const SCROLLING: readonly Picture[] = ['code', 'text', 'terminal'];

const PAINTERS: Record<Picture, (b: Brush, random: () => number) => void> = {
  off(b) {
    b.fillStyle = '#1a2033';
    b.fillRect(0, 0, W, H);
    b.fillStyle = '#2b3553';
    b.beginPath();
    b.arc(W / 2, H / 2, 16, 0, 7);
    b.fill();
  },
  code(b, random) {
    fill(b, '#131a2c');
    const colors = ['#7fd1ff', '#ffb86b', '#9be88f', '#d9a2ff', '#e8edf8'];
    let indent = 0;
    for (let row = 0; row < 10; row++) {
      indent = Math.max(0, Math.min(3, indent + Math.floor(random() * 3) - 1));
      let x = 16 + indent * 18;
      for (let i = 0; i < 2 + random() * 3; i++) {
        const w = 16 + random() * 40;
        bar(b, colors[Math.floor(random() * 5)]!, x, row * 16 + 4, w, 7);
        x += w + 7;
      }
    }
  },
  text(b, random) {
    fill(b, '#f4f1e8');
    for (let row = 0; row < 10; row++) {
      const heading = row % 5 === 0;
      bar(b, heading ? '#3f5f96' : '#a9a9b2', 34, row * 16 + 5, heading ? 90 : 150 + random() * 40, heading ? 8 : 5);
    }
  },
  search(b, random) {
    fill(b, '#eaf0fa');
    b.fillStyle = '#ffffff';
    b.fillRect(20, 14, W - 40, 24);
    b.strokeStyle = '#4f7fd8';
    b.lineWidth = 4;
    b.beginPath();
    b.arc(38, 25, 6, 0, 7);
    b.stroke();
    for (let row = 0; row < 5; row++) {
      bar(b, '#8a97b0', 24, 52 + row * 20, 190, 6);
      bar(b, '#ffcf4a', 40 + random() * 110, 50 + row * 20, 34, 10);
    }
  },
  web(b) {
    fill(b, '#ffffff');
    b.fillStyle = '#dfe5f0';
    b.fillRect(0, 0, W, 22);
    ['#ff6b60', '#ffc24a', '#4fcb6b'].forEach((color, i) => dot(b, color, 14 + i * 14, 11, 4));
    b.fillStyle = '#8bb8f2';
    b.fillRect(18, 36, W - 36, 50);
    for (let i = 0; i < 3; i++) {
      b.fillStyle = '#ccd6e6';
      b.fillRect(18 + i * 76, 100, 66, 40);
    }
  },
  tests(b) {
    fill(b, '#10231d');
    for (let row = 0; row < 6; row++) {
      dot(b, row === 4 ? '#ffb224' : '#45d483', 30, 24 + row * 22, 7);
      bar(b, '#a8cdbd', 48, 20 + row * 22, 90 + ((row * 37) % 70), 7);
    }
  },
  progress(b) {
    fill(b, '#182238');
    for (let i = 0; i < 3; i++) {
      bar(b, '#2d3d5f', 28, 36 + i * 36, 200, 14);
      bar(b, ['#4f9dff', '#45d483', '#ffb86b'][i]!, 28, 36 + i * 36, [170, 200, 96][i]!, 14);
    }
  },
  terminal(b, random) {
    fill(b, '#0d1117');
    for (let row = 0; row < 10; row++) {
      if (row % 3 === 0) bar(b, '#45d483', 14, row * 16 + 5, 8, 6);
      bar(b, row % 3 === 0 ? '#f0f4fa' : '#6f7b90', 28, row * 16 + 5, 50 + random() * 130, 6);
    }
  },
  branches(b) {
    fill(b, '#1b1f33');
    b.lineWidth = 6;
    for (const [color, y, from, to] of [['#4f9dff', 80, 10, 246], ['#ffb86b', 40, 60, 150], ['#e77fd0', 122, 110, 216]] as const) {
      b.strokeStyle = color;
      b.beginPath();
      b.moveTo(from, 80);
      b.bezierCurveTo(from + 24, y, from + 24, y, from + 40, y);
      b.lineTo(to - 40, y);
      b.bezierCurveTo(to - 24, y, to - 24, 80, to, 80);
      b.stroke();
      for (let x = from + 44; x < to - 30; x += 34) dot(b, color, x, y, 9);
    }
  },
  board(b) {
    fill(b, '#f2efe9');
    const notes = ['#ffd76a', '#8fd0f5', '#ffa8b8', '#a8e0b0'];
    for (let column = 0; column < 3; column++) {
      bar(b, '#8a8f9c', 22 + column * 76, 14, 50, 7);
      for (let i = 0; i < 3 - column; i++) {
        b.fillStyle = notes[(column + i) % 4]!;
        b.fillRect(20 + column * 76, 32 + i * 40, 62, 32);
      }
    }
  },
  thinking(b) {
    fill(b, '#1c2140');
    ['#8f9dff', '#b8a2ff', '#e3a8ff'].forEach((color, i) => dot(b, color, 84 + i * 44, 80, 14));
  },
  team(b) {
    fill(b, '#1a2440');
    b.strokeStyle = '#5d76b8';
    b.lineWidth = 5;
    for (const x of [58, 128, 198]) {
      b.beginPath();
      b.moveTo(128, 46);
      b.lineTo(x, 118);
      b.stroke();
      dot(b, '#6fcfa8', x, 118, 15);
    }
    dot(b, '#ffb86b', 128, 46, 19);
  },
  waiting(b) {
    fill(b, STATUS_COLORS.waiting);
    glyph(b, '?', '#3a2500');
  },
  done(b) {
    fill(b, STATUS_COLORS.done);
    b.strokeStyle = '#ffffff';
    b.lineWidth = 18;
    b.lineCap = b.lineJoin = 'round';
    b.beginPath();
    b.moveTo(94, 84);
    b.lineTo(118, 108);
    b.lineTo(166, 54);
    b.stroke();
  },
  error(b) {
    fill(b, STATUS_COLORS.error);
    glyph(b, '!', '#ffffff');
  },
};

const fill = (b: Brush, color: string) => {
  b.fillStyle = color;
  b.fillRect(0, 0, W, H);
};
const bar = (b: Brush, color: string, x: number, y: number, w: number, h: number) => {
  b.fillStyle = color;
  b.beginPath();
  b.roundRect(x, y, w, h, Math.min(h / 2, 4));
  b.fill();
};
const dot = (b: Brush, color: string, x: number, y: number, r: number) => {
  b.fillStyle = color;
  b.beginPath();
  b.arc(x, y, r, 0, 7);
  b.fill();
};
const glyph = (b: Brush, text: string, color: string) => {
  b.fillStyle = color;
  b.font = '800 120px system-ui, sans-serif';
  b.textAlign = 'center';
  b.textBaseline = 'middle';
  b.fillText(text, W / 2, H / 2 + 8);
};

/** All screens of the office in one draw call. Set `picture` for each and then its matrix. */
export function createScreens(most: number) {
  const brush = canvas(W * COLUMNS, H * ROWS);
  PICTURES.forEach((name, i) => {
    brush.save();
    brush.translate((i % COLUMNS) * W, Math.floor(i / COLUMNS) * H);
    brush.beginPath();
    brush.rect(0, 0, W, H);
    brush.clip();
    PAINTERS[name](brush, randomFrom(i + 2));
    brush.restore();
  });
  const map = textureOf(brush);
  const geometry = new PlaneGeometry(1, 1);
  const cells = new InstancedBufferAttribute(new Float32Array(most * 3), 3);
  geometry.setAttribute('cell', cells);
  const material = new ShaderMaterial({
    uniforms: { map: { value: map }, time: { value: 0 } },
    vertexShader: `
      attribute vec3 cell;
      varying vec2 vAt;
      varying vec3 vCell;
      void main() {
        vAt = uv;
        vCell = cell;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D map;
      uniform float time;
      varying vec2 vAt;
      varying vec3 vCell;
      void main() {
        vec2 at = vec2(vAt.x, vCell.z > 0.0 ? fract(vAt.y - time * vCell.z) : vAt.y);
        vec2 size = vec2(${(1 / COLUMNS).toFixed(4)}, ${(1 / ROWS).toFixed(4)});
        vec2 inCell = clamp(at, 0.012, 0.988);
        // Gradients of the unwrapped position, or a seam would show where the picture starts over.
        vec4 color = textureGrad(map, vec2(vCell.x, 1.0 - vCell.y - size.y) + inCell * size, dFdx(vAt * size), dFdy(vAt * size));
        gl_FragColor = vec4(color.rgb * 1.08, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new InstancedMesh(geometry, material, most);
  mesh.frustumCulled = false;

  return {
    mesh,
    show(index: number, picture: Picture) {
      const i = PICTURES.indexOf(picture);
      const scroll = SCROLLING.includes(picture) ? 0.1 : 0;
      cells.setXYZ(index, (i % COLUMNS) / COLUMNS, Math.floor(i / COLUMNS) / ROWS, scroll);
    },
    commit(count: number, time: number) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      cells.needsUpdate = true;
      material.uniforms.time!.value = time;
    },
    dispose() {
      map.dispose();
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
