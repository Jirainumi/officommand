import { CanvasTexture, SRGBColorSpace } from 'three';

export function canvas(width: number, height: number) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element.getContext('2d')!;
}
export type Brush = CanvasRenderingContext2D;

export function textureOf(brush: Brush): CanvasTexture {
  const texture = new CanvasTexture(brush.canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The fonts of the pages, if they have them; the office works without. */
export const TEXT_FONT = '"Onest Variable", system-ui, sans-serif';
export const TITLE_FONT = '"Bricolage Grotesque Variable", "Onest Variable", system-ui, sans-serif';

/** Breaks a text into lines no wider than `width`; the last allowed line is cut with an ellipsis. */
export function wrap(brush: Brush, text: string, width: number, most: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && brush.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  lines.push(line);
  const kept = lines.slice(0, most);
  if (lines.length > most) kept[most - 1] += '…';
  return kept.map((each) => shorten(brush, each, width));
}

export function shorten(brush: Brush, text: string, width: number): string {
  if (brush.measureText(text).width <= width) return text;
  let end = text.length;
  while (end > 1 && brush.measureText(`${text.slice(0, end)}…`).width > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}
