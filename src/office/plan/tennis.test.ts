import { describe, expect, it } from 'vitest';
import { FURNITURE } from './layout';
import { duration, PAUSE_BETWEEN_MATCHES, planShots, playAt, TennisTable } from './tennis';

describe('TennisTable', () => {
  it('never invites a single person', () => {
    const table = new TennisTable();
    for (let now = 0; now < 500; now++) table.update(now, ['a'], () => true);
    expect(table.match).toBeNull();
  });

  it('starts when both have arrived and ends for both', () => {
    const table = new TennisTable();
    table.update(0, ['a', 'b', 'c'], () => false);
    const [first, second] = table.match!.players;
    expect(first).not.toBe(second);
    table.update(5, ['a', 'b', 'c'], (id) => id === first);
    expect(table.match!.startedAt).toBeNull();
    table.update(9, ['a', 'b', 'c'], () => true);
    expect(table.match!.startedAt).toBe(9);

    const over = 9 + duration(table.match!.shots);
    table.update(over - 1, ['a', 'b', 'c'], () => true);
    expect(table.match).not.toBeNull();
    table.update(over, ['a', 'b', 'c'], () => true);
    expect(table.match).toBeNull();
    table.update(over + PAUSE_BETWEEN_MATCHES - 1, ['a', 'b', 'c'], () => true);
    expect(table.match).toBeNull();
  });

  it('is over as soon as one of them has something else to do', () => {
    const table = new TennisTable();
    table.update(0, ['a', 'b'], () => true);
    table.update(1, ['b', 'c'], () => true);
    expect(table.match).toBeNull();
  });
});

describe('the ball', () => {
  const shots = planShots(3);

  it('flies back and forth over the net and never through the table', () => {
    let crossings = 0;
    let before = playAt(shots, 0).ball;
    for (let t = 0; t < duration(shots); t += 0.01) {
      const { ball } = playAt(shots, t);
      expect(Math.hypot(ball.x - before.x, ball.z - before.z)).toBeLessThan(2.4);
      const overTable =
        Math.abs(ball.x) < FURNITURE.tennis.width / 2 && Math.abs(ball.z) < FURNITURE.tennis.depth / 2;
      if (overTable) expect(ball.y).toBeGreaterThanOrEqual(FURNITURE.tennis.height);
      if (Math.sign(ball.z) !== Math.sign(before.z) && overTable) {
        crossings++;
        expect(ball.y).toBeGreaterThan(FURNITURE.tennis.height + 0.15);
      }
      before = ball;
    }
    expect(crossings).toBeGreaterThan(30);
  });

  it('is where the player is when it is hit', () => {
    for (const { at, side } of shots) {
      const { ball, players } = playAt(shots, at);
      expect(players[side].x).toBeCloseTo(ball.x, 1);
      expect(players[side].swing).toBeCloseTo(1);
    }
  });
});
