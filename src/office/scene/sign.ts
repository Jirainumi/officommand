import type { Sheet } from './Boards';
import { TITLE_FONT } from './canvas';

/** The mark of the program, as in public/icon.svg without its ground: an office front with one lit window. */
const FRONT = 'M6 10h12v-6h8v24h-8v-4h-4v4h-8zM20 6v4h4v-4zM8 12v4h10v-4zM20 12v4h4v-4zM8 18v4h4v-4zM14 18v4h10v-4z';
const WINDOW = 'M8 12h10v4h-10z';
const MARK = { left: 6, top: 4, width: 20, height: 24 };

/** The logo and the name in one line, as large as the sign allows: it is read from across the office. */
export function drawName({ brush, width, height, ink }: Sheet) {
  const margin = 80;
  // Fonts draw small letters wider apart; from afar these are small, and a little of that keeps "mm" legible.
  brush.font = `800 64px ${TITLE_FONT}`;
  const name = brush.measureText('Officommand');
  const capital = brush.measureText('O').actualBoundingBoxAscent;
  const mark = (capital * 1.3) / MARK.height;
  const start = MARK.width * mark + capital * 0.5;
  const scale = (width - margin * 2) / (start + name.actualBoundingBoxLeft + name.actualBoundingBoxRight);

  // From here on in pixels of the font, from the left end of the line both stand on.
  brush.translate(margin, (height + name.actualBoundingBoxAscent * scale) / 2);
  brush.scale(scale, scale);
  brush.fillStyle = ink;
  brush.fillText('Officommand', start + name.actualBoundingBoxLeft, 0);
  brush.scale(mark, mark);
  brush.translate(-MARK.left, -MARK.top - MARK.height);
  brush.fill(new Path2D(FRONT), 'evenodd');
  brush.fillStyle = '#ffcd2e';
  brush.fill(new Path2D(WINDOW));
}
