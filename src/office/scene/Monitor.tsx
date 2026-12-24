import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { MeshBasicMaterial, type Mesh } from 'three';
import { useOffice } from '../../client';
import type { Agent, Move } from '../../core/agent';
import type { Language } from '../../core/language';
import { personaName } from '../../core/persona';
import { translator } from '../../i18n';
import { commonTexts } from '../../i18n/texts';
import { STATUS_COLORS } from '../colors';
import { ahead } from '../plan/layout';
import { officeTexts } from '../texts';
import type { World } from '../world';
import { canvas, shorten, TEXT_FONT, textureOf, TITLE_FONT, wrap, type Brush } from './canvas';
import { MONITOR, screenOf } from './Equipment';
import { useFonts } from './useFonts';

const WIDTH = 1200;
const HEIGHT = 700;

/** The screen of the one agent who is looked at closely: what the store knows about them, in words. */
export function Monitor({ world }: { world: World }) {
  const mesh = useRef<Mesh>(null);
  const fonts = useFonts();
  const { brush, material } = useMemo(() => {
    const context = canvas(WIDTH, HEIGHT);
    const map = textureOf(context);
    return { brush: context, material: new MeshBasicMaterial({ map, toneMapped: false }) };
  }, []);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );

  const drawn = useRef<unknown[]>([]);
  useFrame(() => {
    if (!mesh.current) return;
    const agent = world.reading === null ? undefined : world.agents.get(world.reading);
    const person = agent && world.crowd.people.get(agent.id);
    const screen = person ? screenOf(person) : null;
    mesh.current.visible = screen !== null;
    if (!agent || !screen) return;

    const front = ahead(screen, screen.heading, 0.005);
    mesh.current.position.set(front.x, screen.y, front.z);
    mesh.current.rotation.y = screen.heading;
    mesh.current.scale.setScalar(screen.portable ? 0.53 : 1);

    const { moves, settings } = useOffice.getState();
    const now = Date.now();
    const state = [agent, moves, settings.language, fonts, Math.floor(now / 5000)];
    if (state.every((value, i) => value === drawn.current[i])) return;
    drawn.current = state;
    draw(brush, agent, moves.filter((move) => move.agentId === agent.id), settings.language, now);
    material.map!.needsUpdate = true;
  });

  return (
    <mesh ref={mesh} visible={false} material={material}>
      <planeGeometry args={[MONITOR.width, MONITOR.height]} />
    </mesh>
  );
}

function draw(brush: Brush, agent: Agent, moves: Move[], language: Language, now: number) {
  const t = translator(officeTexts, language);
  const common = translator(commonTexts, language);
  const color = STATUS_COLORS[agent.status];
  const ago = (at: number) => {
    const seconds = Math.max(0, Math.round((now - at) / 1000));
    if (seconds < 5) return t('screen.now');
    if (seconds < 60) return t('screen.seconds', { n: seconds });
    if (seconds < 3600) return t('screen.minutes', { n: Math.floor(seconds / 60) });
    return t('screen.hours', { n: Math.floor(seconds / 3600) });
  };
  const text = (value: string, x: number, y: number, font: string, fill: string) => {
    brush.font = font;
    brush.fillStyle = fill;
    brush.fillText(value, x, y);
  };

  brush.fillStyle = '#12172a';
  brush.fillRect(0, 0, WIDTH, HEIGHT);
  brush.fillStyle = '#1c2340';
  brush.fillRect(0, 0, WIDTH, 96);
  text(personaName(agent.persona, language), 48, 64, `700 44px ${TITLE_FONT}`, '#f4f6ff');
  brush.font = `500 30px ${TEXT_FONT}`;
  brush.textAlign = 'right';
  brush.fillStyle = '#9aa5c8';
  brush.fillText(shorten(brush, agent.project ?? '', 480), WIDTH - 48, 60);
  brush.textAlign = 'left';

  brush.fillStyle = color;
  brush.beginPath();
  brush.arc(64, 156, 14, 0, 7);
  brush.fill();
  text(common(`status.${agent.status}`), 94, 168, `600 34px ${TEXT_FONT}`, color);

  const doing = agent.error ? common(`error.${agent.error}`) : agent.doing ? common(`does.${agent.doing}`) : null;
  let y = 250;
  if (doing) {
    text(doing, 48, y, `700 66px ${TITLE_FONT}`, '#ffffff');
    y += 56;
  }
  const about = [agent.file, agent.task ?? agent.title].filter((value) => value !== null).join(' · ');
  if (about) {
    brush.font = `500 32px ${TEXT_FONT}`;
    for (const line of wrap(brush, about, WIDTH - 96, 1)) {
      text(line, 48, y, `500 32px ${TEXT_FONT}`, '#b9c3e2');
      y += 40;
    }
  }

  y = Math.max(y + 20, 340);
  brush.fillStyle = '#2b3560';
  brush.fillRect(48, y, WIDTH - 96, 3);
  text(t('screen.recent'), 48, y + 54, `600 28px ${TEXT_FONT}`, '#8f9bc4');
  const room = Math.floor((HEIGHT - y - 80) / 48);
  moves.slice(0, room).forEach((move, i) => {
    const line = y + 108 + i * 48;
    const bright = i === 0 ? '#ffffff' : '#c3cbe6';
    text(common(`does.${move.kind}`), 48, line, `500 33px ${TEXT_FONT}`, bright);
    brush.textAlign = 'right';
    text(ago(move.at), WIDTH - 48, line, `400 28px ${TEXT_FONT}`, '#8f9bc4');
    brush.textAlign = 'left';
  });
  if (moves.length === 0) text(t('screen.nothing'), 48, y + 108, `400 33px ${TEXT_FONT}`, '#8f9bc4');
}
