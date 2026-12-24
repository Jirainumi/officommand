import { flushSync } from 'react-dom';
import { useOffice, useReducedMotion, useTexts } from '../client';
import { THEMES, type Theme } from '../client/themes';
import { commonTexts } from '../i18n/texts';
import { landingTexts } from './texts';
import styles from './ThemeRooms.module.css';

/** The main colours of `LOOKS` in the office: two walls, the edge along them, the floor and a sofa. */
const ROOMS: Record<Theme, readonly [left: string, right: string, edge: string, floor: string, sofa: string]> = {
  night: ['#3a3f86', '#343d66', '#3fe3ff', '#666a8e', '#ff58b0'],
  leather: ['#22355c', '#2c426f', '#efe3cb', '#a26c43', '#c9793a'],
  mediterranean: ['#f0e4cd', '#fffaf0', '#2f7cbd', '#cf7c4d', '#3a88c8'],
  nordic: ['#cfd8d8', '#e6eaea', '#2d3236', '#dfc8a3', '#4f6b6c'],
  pastel: ['#bfe8d6', '#ffd7df', '#ffffff', '#fff1b8', '#ff97b0'],
  classic: ['#d5cdbd', '#ebe5d8', '#8d7a64', '#7d8a99', '#2f7355'],
};

/** Six small corners of an office. Whichever is chosen, its colours run over the whole page from there. */
export function ThemeRooms() {
  const t = useTexts(landingTexts);
  const common = useTexts(commonTexts);
  const theme = useOffice((state) => state.settings.theme);
  const still = useReducedMotion();
  return (
    <fieldset className={styles.rooms}>
      <legend>{t('themes.label')}</legend>
      {THEMES.map((id) => (
        <label key={id}>
          <input
            type="radio"
            name="theme"
            checked={theme === id}
            onChange={(event) => repaint(id, event.target, still)}
          />
          <Room theme={id} />
          <span>{common(`theme.${id}`)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Room({ theme }: { theme: Theme }) {
  const [left, right, edge, floor, sofa] = ROOMS[theme];
  return (
    <svg viewBox="0 0 64 46" aria-hidden="true">
      <path d="M4 15l28-14v15l-28 14z" fill={left} />
      <path d="M32 1l28 14v15l-28-14z" fill={right} />
      <path d="M4 30l28-14l28 14l-28 14z" fill={floor} />
      <path d="M4 15l28-14l28 14" fill="none" stroke={edge} strokeWidth="2" strokeLinejoin="round" />
      <path d="M20 26l9-4.5l12 6l-9 4.5z" fill={sofa} />
      <path d="M20 26v4l12 6v-4zM41 27.500v4l-9 4.500v-4z" fill={`color-mix(in oklab, ${sofa} 72%, #000)`} />
    </svg>
  );
}

const PAINT_MS = 900;

/** The new colours spread in the shape of the office floor, two wide and one high. */
function repaint(theme: Theme, { parentElement }: HTMLElement, still: boolean) {
  const change = () => flushSync(() => useOffice.getState().change({ theme }));
  if (still || !document.startViewTransition || !parentElement) return change();
  const { left, top, width } = parentElement.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + 24];
  const reach = Math.max(x, innerWidth - x) + 2 * Math.max(y, innerHeight - y);
  const floor = (r: number) =>
    `polygon(${x - r}px ${y}px, ${x}px ${y - r / 2}px, ${x + r}px ${y}px, ${x}px ${y + r / 2}px)`;
  document
    .startViewTransition(change)
    .ready.then(() =>
      document.documentElement.animate(
        { clipPath: [floor(0), floor(reach)] },
        { duration: PAINT_MS, easing: 'cubic-bezier(0.45, 0, 0.3, 1)', pseudoElement: '::view-transition-new(root)' },
      ),
    )
    // Skipped, because the next room was chosen meanwhile. The colours have changed all the same.
    .catch(() => {});
}
