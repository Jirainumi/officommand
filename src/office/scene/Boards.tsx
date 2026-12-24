import { useEffect, useMemo } from 'react';
import { MeshStandardMaterial } from 'three';
import { useOffice } from '../../client';
import type { Theme } from '../../client/themes';
import type { Language } from '../../core/language';
import { translator } from '../../i18n';
import { commonTexts, ROADMAP_NEXT } from '../../i18n/texts';
import { BOARD, ROOM, SIGN } from '../plan/layout';
import { officeTexts } from '../texts';
import { type Brush, canvas, TEXT_FONT, textureOf, TITLE_FONT, wrap } from './canvas';
import { LOOKS } from './looks';
import { drawName } from './sign';
import { useFonts } from './useFonts';

const PER_METRE = 512;

/** On the north wall: the name of the program, legible from everywhere, and the road map for those who walk up to it. */
export function Boards({ theme }: { theme: Theme }) {
  const language = useOffice((state) => state.settings.language);
  return (
    <>
      <Panel at={SIGN} theme={theme} draw={drawName} />
      <Panel at={BOARD} theme={theme} draw={drawPlans} language={language} />
    </>
  );
}

export interface Sheet {
  brush: Brush;
  /** In pixels. */
  width: number;
  height: number;
  ink: string;
}

interface PanelProps {
  at: typeof SIGN | typeof BOARD;
  theme: Theme;
  draw: (sheet: Sheet, theme: Theme, language: Language) => void;
  /** Only for panels that are translated. */
  language?: Language;
}

function Panel({ at, theme, draw, language = 'en' }: PanelProps) {
  const fonts = useFonts();
  const material = useMemo(() => {
    void fonts;
    const [width, height] = [at.width * PER_METRE, at.height * PER_METRE];
    const isDark = theme === 'night' || theme === 'leather';
    const brush = canvas(width, height);
    brush.fillStyle = theme === 'night' ? '#1b2247' : theme === 'leather' ? '#1f4638' : '#fdfbf5';
    brush.fillRect(0, 0, width, height);
    draw({ brush, width, height, ink: isDark ? '#f7f2e6' : '#262b38' }, theme, language);
    const map = textureOf(brush);
    // A little light of its own keeps it legible in the evening; paper that catches the sun needs less, not more.
    const isNight = theme === 'night';
    return new MeshStandardMaterial({
      map,
      color: isNight ? '#ffffff' : '#dcdcdc',
      roughness: 0.9,
      emissive: isNight ? '#ffffff' : '#000000',
      emissiveMap: map,
      emissiveIntensity: 0.55,
    });
  }, [at, theme, draw, language, fonts]);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );
  return (
    <mesh position={[at.x, at.y, ROOM.north + 0.068]} material={material} receiveShadow>
      <planeGeometry args={[at.width, at.height]} />
    </mesh>
  );
}

/** One strip for every plan. */
function drawPlans({ brush, width, ink }: Sheet, theme: Theme, language: Language) {
  const t = translator(officeTexts, language);
  const common = translator(commonTexts, language);
  const { palette } = LOOKS[theme];
  const isDark = theme === 'night' || theme === 'leather';
  const margin = 40;

  brush.fillStyle = ink;
  brush.font = `700 104px ${TITLE_FONT}`;
  brush.fillText(t('board.title'), margin, 124);
  const end = margin + brush.measureText(t('board.title')).width;
  brush.font = `500 36px ${TEXT_FONT}`;
  brush.globalAlpha = 0.7;
  brush.textAlign = 'right';
  brush.fillText(t('board.subtitle'), width - margin, 118);
  brush.textAlign = 'left';
  brush.globalAlpha = 1;
  brush.strokeStyle = palette.neon[0];
  brush.lineWidth = 10;
  brush.lineCap = 'round';
  brush.beginPath();
  brush.moveTo(margin + 4, 160);
  brush.quadraticCurveTo((margin + 4 + end) / 2, 148, end, 158);
  brush.stroke();

  // The leather theme has a dark board, on which its dark books would not show.
  const slots = theme === 'leather' ? (['bookC', 'leafAlt', 'bookD'] as const) : (['bookA', 'bookB', 'leafAlt'] as const);
  const gap = 24;
  const [x, w] = [margin, width - margin * 2];
  const h = (552 + gap) / ROADMAP_NEXT.length - gap;
  // One size for all: with few plans large enough for several lines each, with many as large as one line allows.
  brush.font = `600 100px ${TEXT_FONT}`;
  const longest = Math.max(...ROADMAP_NEXT.map((key) => brush.measureText(common(key)).width));
  const oneLine = Math.floor(((w - 54) / longest) * 100);
  const size = Math.min(72, Math.max(h * 0.35, Math.min(oneLine, h * 0.6)));
  ROADMAP_NEXT.forEach((key, i) => {
    const y = 182 + i * (h + gap);
    brush.fillStyle = isDark ? 'rgb(255 255 255 / 0.09)' : '#ffffff';
    brush.shadowColor = 'rgb(0 0 0 / 0.22)';
    brush.shadowBlur = 18;
    brush.shadowOffsetY = 6;
    brush.beginPath();
    brush.roundRect(x, y, w, h, 22);
    brush.fill();
    brush.shadowColor = 'transparent';
    brush.fillStyle = palette[slots[i % slots.length]!][0];
    brush.beginPath();
    brush.roundRect(x, y, 20, h, [22, 0, 0, 22]);
    brush.fill();
    brush.fillStyle = ink;
    brush.font = `600 ${size}px ${TEXT_FONT}`;
    const lines = balance(brush, common(key), w - 54);
    lines.forEach((line, n) =>
      brush.fillText(line, x + 42, y + h / 2 + size * (0.36 + (n - (lines.length - 1) / 2) * 1.1)),
    );
  });
}

/** Up to three lines of similar length: as narrow as the text gets without another line. */
function balance(brush: Brush, text: string, width: number) {
  const { length } = wrap(brush, text, width, 3);
  let narrow = width;
  while (narrow > width / 2 && wrap(brush, text, narrow - 24, 4).length === length) narrow -= 24;
  return wrap(brush, text, narrow, 3);
}
