import { DOOR, OBSTACLES, ROOM, type Point, type Rect } from './layout';

/** Half a person's width. */
export const BODY = 0.23;

const CELL = 0.2;
/** The grid also covers the landing outside the door. */
const X0 = ROOM.west - 1.6;
const Z0 = ROOM.north;
const COLUMNS = Math.ceil((ROOM.east - X0) / CELL);
const ROWS = Math.ceil((ROOM.south - Z0) / CELL);
const LANDING: Rect = {
  x0: X0,
  x1: ROOM.west,
  z0: DOOR.z - DOOR.width / 2,
  z1: DOOR.z + DOOR.width / 2,
};

const nearest = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const touches = (r: Rect, x: number, z: number, radius: number) =>
  Math.hypot(x - nearest(x, r.x0, r.x1), z - nearest(z, r.z0, r.z1)) < radius;

export function isFree({ x, z }: Point, radius = BODY): boolean {
  const outside = x < ROOM.west - 0.2;
  if (outside && (x < LANDING.x0 || z - radius < LANDING.z0 || z + radius > LANDING.z1)) return false;
  return !OBSTACLES.some((rect) => touches(rect, x, z, radius));
}

const cellX = (column: number) => X0 + (column + 0.5) * CELL;
const cellZ = (row: number) => Z0 + (row + 0.5) * CELL;
const cellPoint = (cell: number): Point => ({
  x: cellX(cell % COLUMNS),
  z: cellZ(Math.floor(cell / COLUMNS)),
});
const FREE = Uint8Array.from({ length: COLUMNS * ROWS }, (_, cell) =>
  isFree(cellPoint(cell)) ? 1 : 0,
);

/** Room to stand in for the unlikely day when every seat is taken: wide enough for others to pass. */
export function openFloor(spacing: number, avoid: readonly Point[]): Point[] {
  const found: Point[] = [];
  FREE.forEach((free, cell) => {
    const point = cellPoint(cell);
    const apart = (other: Point) => Math.hypot(other.x - point.x, other.z - point.z) >= spacing;
    const inDoorway = Math.hypot(point.x - ROOM.west, point.z - DOOR.z) < 2.3;
    if (free && !inDoorway && isFree(point, 0.62) && found.every(apart) && avoid.every(apart)) found.push(point);
  });
  return found;
}

function closestCell({ x, z }: Point): number {
  const column = Math.floor(nearest((x - X0) / CELL, 0, COLUMNS - 1));
  const row = Math.floor(nearest((z - Z0) / CELL, 0, ROWS - 1));
  const start = row * COLUMNS + column;
  if (FREE[start]) return start;
  let best = start;
  let distance = Infinity;
  FREE.forEach((free, cell) => {
    if (!free) return;
    const point = cellPoint(cell);
    const d = Math.hypot(point.x - x, point.z - z);
    if (d < distance) [best, distance] = [cell, d];
  });
  return best;
}

/** Answers already given, in cells of 4 cm: checking lines asks for the same spots over and over. */
const FINE = 0.04;
const FINE_COLUMNS = Math.ceil((ROOM.east - X0) / FINE) + 1;
const known = new Int8Array(FINE_COLUMNS * (Math.ceil((ROOM.south - Z0) / FINE) + 1));

function isClear(from: Point, to: Point): boolean {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.08);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const column = Math.round((from.x + (to.x - from.x) * t - X0) / FINE);
    const row = Math.round((from.z + (to.z - from.z) * t - Z0) / FINE);
    const spot = row * FINE_COLUMNS + column;
    known[spot] ||= isFree({ x: X0 + column * FINE, z: Z0 + row * FINE }) ? 1 : -1;
    if (known[spot] < 0) return false;
  }
  return true;
}

const NEIGHBOURS = [-1, 0, 1].flatMap((dz) =>
  [-1, 0, 1].filter((dx) => dx || dz).map((dx) => ({ dx, dz, cost: Math.hypot(dx, dz) })),
);
/** How many cells of detour it is worth to stay clear of somebody who is standing still. */
const CROWDED = 8;

/** A* over the grid, then pulled tight. The result ends at `to`; `people` are walked around where possible. */
export function findPath(from: Point, to: Point, people: readonly Point[] = []): Point[] {
  const start = closestCell(from);
  const goal = closestCell(to);
  const target = cellPoint(goal);

  const extra = new Map<number, number>();
  for (const person of people) {
    for (let row = -3; row <= 3; row++) {
      for (let column = -3; column <= 3; column++) {
        const c = Math.floor((person.x - X0) / CELL) + column;
        const r = Math.floor((person.z - Z0) / CELL) + row;
        if (c < 0 || r < 0 || c >= COLUMNS || r >= ROWS) continue;
        if (Math.hypot(cellX(c) - person.x, cellZ(r) - person.z) < BODY * 2.2) {
          extra.set(r * COLUMNS + c, CROWDED);
        }
      }
    }
  }

  const cost = new Float32Array(FREE.length).fill(Infinity);
  const previous = new Int32Array(FREE.length).fill(-1);
  const guess = (cell: number) => {
    const p = cellPoint(cell);
    return Math.hypot(p.x - target.x, p.z - target.z) / CELL;
  };
  const open = new Heap();
  cost[start] = 0;
  open.push(start, guess(start));
  for (let cell = open.pop(); cell !== undefined && cell !== goal; cell = open.pop()) {
    const column = cell % COLUMNS;
    const row = Math.floor(cell / COLUMNS);
    for (const { dx, dz, cost: step } of NEIGHBOURS) {
      const c = column + dx;
      const r = row + dz;
      if (c < 0 || r < 0 || c >= COLUMNS || r >= ROWS) continue;
      const next = r * COLUMNS + c;
      if (!FREE[next] || !FREE[row * COLUMNS + c] || !FREE[r * COLUMNS + column]) continue;
      const total = cost[cell]! + step + (extra.get(next) ?? 0);
      if (total >= cost[next]!) continue;
      cost[next] = total;
      previous[next] = cell;
      open.push(next, total + guess(next));
    }
  }

  const cells: number[] = [];
  for (let cell = goal; cell !== -1; cell = previous[cell]!) cells.unshift(cell);
  const isCrowded = (index: number) => extra.has(cells[index]!);
  const points = cells.map(cellPoint);
  points[0] = { x: from.x, z: from.z };
  points.push({ x: to.x, z: to.z });

  const path: Point[] = [];
  for (let i = 0; i < points.length - 1; ) {
    let next = i + 1;
    while (
      next + 1 < points.length &&
      !isCrowded(next) &&
      isClear(points[i]!, points[next + 1]!) &&
      people.every((person) => distanceToLine(person, points[i]!, points[next + 1]!) > BODY * 2)
    ) {
      next++;
    }
    path.push(points[next]!);
    i = next;
  }
  return path;
}

function distanceToLine(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = nearest(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

/** Moves a round body and lets it slide along whatever is in the way. */
export function slide(from: Point, to: Point, radius = BODY): Point {
  if (isFree(to, radius)) return to;
  const alongX = { x: to.x, z: from.z };
  if (isFree(alongX, radius)) return alongX;
  const alongZ = { x: from.x, z: to.z };
  return isFree(alongZ, radius) ? alongZ : from;
}

class Heap {
  #items: { cell: number; rank: number }[] = [];

  push(cell: number, rank: number) {
    const items = this.#items;
    let i = items.push({ cell, rank }) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (items[up]!.rank <= rank) break;
      [items[i], items[up]] = [items[up]!, items[i]!];
      i = up;
    }
  }

  pop(): number | undefined {
    const items = this.#items;
    const first = items[0];
    const last = items.pop();
    if (!first || !last || items.length === 0) return first?.cell;
    items[0] = last;
    for (let i = 0; ; ) {
      let least = i;
      for (const child of [2 * i + 1, 2 * i + 2]) {
        if (child < items.length && items[child]!.rank < items[least]!.rank) least = child;
      }
      if (least === i) return first.cell;
      [items[i], items[least]] = [items[least]!, items[i]!];
      i = least;
    }
  }
}
