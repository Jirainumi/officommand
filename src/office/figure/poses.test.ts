import { describe, expect, it } from 'vitest';
import { STATUSES } from '../../core/agent';
import { SEATS } from '../plan/layout';
import { poseFor, type Situation } from './poses';

const IDLE: Situation = {
  time: 0,
  speed: 0,
  stride: 0,
  sitting: 0,
  seat: 0.4,
  status: 'idle',
  doing: null,
  desk: null,
  talking: false,
  swing: null,
  still: false,
};
const times = Array.from({ length: 200 }, (_, i) => i * 0.37);

describe('poses', () => {
  it('lets the arms hang down at the sides of everybody who stands idle', () => {
    for (const time of times) {
      const pose = poseFor({ ...IDLE, time });
      for (const swing of [pose.armL, pose.armR]) expect(Math.abs(swing)).toBeLessThan(0.1);
      for (const angle of [pose.outL, pose.outR, pose.elbowL, pose.elbowR]) {
        expect(angle).toBeGreaterThanOrEqual(0);
        expect(angle).toBeLessThan(0.2);
      }
    }
  });

  it('raises a hand above the shoulder only while waiting for the user', () => {
    for (const status of STATUSES) {
      for (const sitting of [0, 1]) {
        for (const desk of ['keyboard', 'lap', 'arms', null] as const) {
          const highest = Math.max(
            ...times.map((time) => {
              const pose = poseFor({ ...IDLE, time, status, sitting, desk });
              return Math.max(pose.outL, pose.outR, pose.armL, pose.armR);
            }),
          );
          const calls = status === 'waiting' && sitting === 0;
          if (calls) expect(highest).toBeGreaterThan(2.4);
          else expect(highest, `${status} ${desk}`).toBeLessThan(1.2);
        }
      }
    }
  });

  it('keeps the feet on the floor on every normal seat', () => {
    for (const { seat, kind } of SEATS) {
      if (kind === 'bar') continue;
      const { lift, legL } = poseFor({ ...IDLE, sitting: 1, seat });
      const knee = 0.78 + lift - 0.35 * Math.cos(legL);
      expect(knee - 0.43).toBeCloseTo(0, 1);
    }
  });
});
