export { version as VERSION } from '../../package.json';

const FORM = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

export const isVersion = (text: string) => FORM.test(text);

/** Compares number by number. Whatever is no plain version, such as a preview, is neither newer nor older. */
export function isNewer(version: string, than: string): boolean {
  const [ours, theirs] = [version, than].map((text) => FORM.exec(text)?.slice(1).map(Number));
  if (!ours || !theirs) return false;
  const at = ours.findIndex((number, i) => number !== theirs[i]);
  return at >= 0 && ours[at]! > theirs[at]!;
}
