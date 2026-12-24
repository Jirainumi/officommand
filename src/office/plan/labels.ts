export interface Tag {
  id: string;
  /** Middle of the lower edge, in pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Lower comes first and keeps its place. */
  rank: number;
  wasSmall: boolean;
}
export interface Spot {
  /** Pixels to move up. */
  up: number;
  /** No room: only the dot is shown. */
  small: boolean;
}

const GAP = 2;
const DOT = 12;

/** Finds a place for every label so that none covers another: first above its owner, then a little higher. */
export function arrange(tags: readonly Tag[]): Map<string, Spot> {
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  const spots = new Map<string, Spot>();
  // Those who had room keep it, or labels would flicker while people walk by.
  const order = [...tags].sort(
    (a, b) => a.rank - b.rank || Number(a.wasSmall) - Number(b.wasSmall) || (a.id < b.id ? -1 : 1),
  );
  for (const { id, x, y, width, height, rank } of order) {
    const box = (up: number, w: number, h: number) => ({
      left: x - w / 2 - GAP,
      right: x + w / 2 + GAP,
      top: y - up - h - GAP,
      bottom: y - up,
    });
    const hits = (b: ReturnType<typeof box>) =>
      placed.find((p) => b.left < p.right && b.right > p.left && b.top < p.bottom && b.bottom > p.top);

    let up = 0;
    let hit = hits(box(0, width, height));
    const reach = height * (rank === 0 ? 8 : 2.2);
    while (hit && up <= reach) {
      up = y - hit.top + GAP;
      hit = hits(box(up, width, height));
    }
    const small = hit !== undefined || up > reach;
    placed.push(small ? box(0, DOT, DOT) : box(up, width, height));
    spots.set(id, { up: small ? 0 : up, small });
  }
  return spots;
}
