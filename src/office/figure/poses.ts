import type { Doing } from '../../core/activity';
import type { Status } from '../../core/agent';
import { JOINT } from './body';

/**
 * A pose in radians, all of them 0 for somebody standing with the arms hanging down. Positive means forward,
 * outwards or bent. Right and left are those of the figure itself.
 */
export interface Pose {
  /** Hips above their normal height, in metres. */
  lift: number;
  lean: number;
  sway: number;
  bend: number;
  twist: number;
  nod: number;
  look: number;
  tip: number;
  armL: number;
  outL: number;
  inL: number;
  elbowL: number;
  armR: number;
  outR: number;
  inR: number;
  elbowR: number;
  legL: number;
  kneeL: number;
  footL: number;
  legR: number;
  kneeR: number;
  footR: number;
  apart: number;
}

export const REST: Pose = {
  lift: 0, lean: 0, sway: 0, bend: 0, twist: 0, nod: 0, look: 0, tip: 0,
  armL: 0, outL: 0.1, inL: 0, elbowL: 0.1, armR: 0, outR: 0.1, inR: 0, elbowR: 0.1,
  legL: 0, kneeL: 0, footL: 0, legR: 0, kneeR: 0, footR: 0, apart: 0.02,
};

export interface Situation {
  /** Seconds; everybody has a different offset, so nobody moves in step. */
  time: number;
  speed: number;
  /** Position in the walk cycle, in radians. */
  stride: number;
  /** 0 stands, 1 sits on a seat of this height. */
  sitting: number;
  seat: number;
  status: Status;
  doing: Doing | null;
  /** How somebody works here: at a keyboard, with a laptop on the knees, or standing with it in the arms. */
  desk: 'keyboard' | 'lap' | 'arms' | null;
  talking: boolean;
  /** Table tennis: how far the stroke is, or `null`. */
  swing: number | null;
  still: boolean;
}

const THIGH = JOINT.hip - JOINT.knee;
/** Height of the hip joint above the seat. */
const HIP_ABOVE_SEAT = 0.085;
const wave = Math.sin;

export function poseFor(s: Situation): Pose {
  const pose = { ...REST };
  const t = s.still ? 0 : s.time;

  if (s.speed > 0.05) {
    walk(pose, s);
    return pose;
  }
  breathe(pose, t);
  if (s.sitting > 0) sit(pose, s);

  if (s.swing !== null) play(pose, s.swing, t);
  else if (s.status === 'waiting' && s.sitting < 0.5) callForHelp(pose, t);
  else if (s.status === 'error') slump(pose, s, t);
  else if (s.status === 'done') celebrate(pose, t);
  else if (s.status === 'unknown') doze(pose, t);
  else if (s.status === 'working' && s.desk && !s.talking) work(pose, s, t);
  if (s.talking) {
    pose.nod += 0.07 * wave(t * 3.1);
    pose.tip += 0.06 * wave(t * 1.3);
  }
  return pose;
}

function breathe(pose: Pose, t: number) {
  pose.bend = 0.012 * wave(t * 1.7);
  pose.sway = 0.018 * wave(t * 0.55);
  pose.look = 0.3 * wave(t * 0.31) * Math.max(0, wave(t * 0.13));
  pose.armL = pose.armR = 0.03 * wave(t * 1.7);
}

function walk(pose: Pose, { stride, speed }: Situation) {
  const reach = reachAt(speed);
  const step = wave(stride);
  pose.legL = reach * step;
  pose.legR = -reach * step;
  pose.kneeL = 0.12 + 0.85 * Math.max(0, Math.cos(stride)) ** 1.4;
  pose.kneeR = 0.12 + 0.85 * Math.max(0, -Math.cos(stride)) ** 1.4;
  pose.footL = 0.3 * step;
  pose.footR = -0.3 * step;
  // The hips sink while both feet are on the ground, so that they stay there.
  pose.lift = -(THIGH + JOINT.knee) * (1 - Math.cos(reach * Math.abs(step))) * 0.85 - 0.008;
  pose.armL = -reach * 0.95 * step;
  pose.armR = reach * 0.95 * step;
  pose.elbowL = 0.28 + 0.2 * Math.max(0, -step);
  pose.elbowR = 0.28 + 0.2 * Math.max(0, step);
  pose.twist = -0.1 * step;
  pose.sway = 0.035 * Math.cos(stride);
  pose.bend = 0.04 + speed * 0.025;
}
/** How far the legs swing, and from that how many metres one cycle covers: the feet must not slide. */
const reachAt = (speed: number) => 0.26 + 0.13 * Math.min(2, speed);
export const strideLength = (speed: number) => 4 * JOINT.hip * Math.sin(reachAt(speed));

function sit(pose: Pose, { sitting, seat, desk }: Situation) {
  const hip = seat + HIP_ABOVE_SEAT;
  const rest = seat > 0.5 ? 0.24 : 0;
  const drop = Math.max(-0.2, Math.min(0.25, hip - rest - JOINT.knee));
  const leg = Math.PI / 2 - Math.asin(drop / THIGH);
  const to = (from: number, target: number) => from + (target - from) * sitting;
  pose.lift = to(pose.lift, hip - JOINT.hip);
  pose.legL = to(0, leg);
  pose.legR = to(0, leg - 0.04);
  pose.kneeL = to(0, leg);
  pose.kneeR = to(0, leg - 0.1);
  pose.apart = to(pose.apart, 0.1);
  // Hands in the lap.
  pose.bend += to(0, desk === 'keyboard' ? 0.02 : -0.1);
  pose.armL = pose.armR = to(pose.armL, 0.38);
  pose.elbowL = pose.elbowR = to(0.1, 0.72);
  pose.inL = pose.inR = to(0, 0.28);
}

function work(pose: Pose, { doing, desk, time }: Situation, t: number) {
  const typing = doing !== 'reading' && doing !== 'thinking' && doing !== 'awaitingAgents';
  // Bursts of typing with short breaks in between.
  const effort = typing ? Math.min(1, Math.max(0, wave(time * 0.9) * 3 + 1.8)) : 0;
  const tap = (offset: number) => effort * 0.055 * wave(t * 19 + offset);
  if (desk === 'keyboard') {
    pose.armL = pose.armR = 0.56;
    pose.elbowL = 1.05 + tap(0);
    pose.elbowR = 1.05 + tap(2.4);
    pose.inL = pose.inR = 0.2;
    pose.bend = 0.09 + 0.01 * wave(t * 1.7);
  } else if (desk === 'lap') {
    pose.armL = pose.armR = 0.42;
    pose.elbowL = 0.98 + tap(0);
    pose.elbowR = 0.98 + tap(2.4);
    pose.inL = pose.inR = 0.26;
    pose.nod = 0.22;
  } else {
    pose.armL = 0.3;
    pose.elbowL = 1.32;
    pose.inL = 0.5;
    pose.armR = 0.42;
    pose.elbowR = 1.22 + tap(0);
    pose.inR = 0.35;
    pose.nod = 0.25;
  }
  pose.look = 0.05 * wave(t * 0.8);
  pose.nod += 0.03 + 0.03 * wave(t * 0.7);
  if (doing === 'reading') pose.look = 0.16 * wave(t * 1.4);
  if (doing === 'thinking') {
    pose.tip = 0.14 * wave(t * 0.5);
    pose.nod -= 0.1;
  }
}

/** One arm straight up, waving: the only pose in the office with a hand above the head. */
function callForHelp(pose: Pose, t: number) {
  pose.outR = 2.72 + 0.14 * wave(t * 6.5);
  pose.elbowR = 0.1;
  pose.inR = 0;
  pose.armR = 0.12;
  pose.sway = -0.07 + 0.03 * wave(t * 6.5);
  pose.lift += 0.012 * Math.abs(wave(t * 3.2));
  pose.tip = 0.08 * wave(t * 1.6);
  pose.look = 0;
}

function slump(pose: Pose, { sitting }: Situation, t: number) {
  const bend = 0.3 + 0.16 * sitting;
  pose.bend = bend + 0.015 * wave(t * 1.3);
  pose.nod = 0.42;
  pose.look = 0.2 * wave(t * 1.9) * Math.max(0, wave(t * 0.6));
  pose.armL = pose.armR = bend + 0.05;
  pose.elbowL = pose.elbowR = 0.08;
  pose.inL = pose.inR = 0;
  pose.outL = pose.outR = 0.14 + 0.12 * sitting;
}

function celebrate(pose: Pose, t: number) {
  // Two pumps with the fist, then a content rest, again and again.
  const beat = t % 4.5;
  const on = Math.min(1, Math.max(0, 1.6 - Math.abs(beat - 1) * 1.6));
  const pump = on * (0.5 + 0.5 * wave(beat * 9));
  pose.armR += on * (0.75 - pose.armR) + pump * 0.25;
  pose.elbowR += on * (1.95 - pose.elbowR) + pump * 0.25;
  pose.inR *= 1 - on;
  pose.bend -= 0.05 * on;
  pose.nod = -0.08 * on + 0.05 * wave(t * 2);
  pose.tip = 0.1 * on;
}

function doze(pose: Pose, t: number) {
  pose.nod = 0.4 + 0.05 * wave(t * 1.1);
  pose.tip = 0.16;
  pose.bend += 0.06 + 0.02 * wave(t * 1.1);
  pose.look = 0;
}

function play(pose: Pose, swing: number, t: number) {
  pose.lift = -0.055 + 0.012 * wave(t * 7);
  pose.legL = pose.legR = 0.36;
  pose.kneeL = pose.kneeR = 0.62;
  pose.footL = pose.footR = 0.26;
  pose.apart = 0.2;
  pose.bend = 0.24;
  pose.nod = -0.12;
  pose.armR = 0.35 + swing * 0.75;
  pose.elbowR = 1.05 + swing * 0.3;
  pose.outR = 0.42 - swing * 0.3;
  pose.inR = -0.35 + swing * 0.95;
  pose.twist = -0.28 + swing * 0.5;
  pose.armL = 0.35;
  pose.elbowL = 1;
  pose.outL = 0.3;
}

/** Moves a pose towards another one; joints never jump. */
export function ease(pose: Pose, target: Pose, share: number): void {
  for (const joint of Object.keys(pose) as (keyof Pose)[]) {
    pose[joint] += (target[joint] - pose[joint]) * share;
  }
}
