import type { Agent } from '../../core/agent';
import {
  ahead,
  DOOR,
  FURNITURE,
  OUTSIDE,
  ROOM,
  SEATS,
  SPOTS,
  TENNIS_ENDS,
  type Place,
  type Point,
} from './layout';
import { pick, randomFrom } from './random';
import { playAt, TennisTable, type Play } from './tennis';
import { BODY, findPath, openFloor, slide } from './walkways';

export type Guest = Pick<Agent, 'id' | 'parentId' | 'project' | 'status'>;

export interface Person extends Point {
  readonly id: string;
  guest: Guest;
  heading: number;
  /** Metres per second. */
  speed: number;
  /** Where the person wants to be. Reserved for them alone from the moment they set off. */
  goal: Place;
  /** Where the person is; `null` while walking. */
  at: Place | null;
  /** 0 has just arrived at the access of the place, 1 sits or stands in it. */
  settled: number;
  /** 1 stands up in front of the seat without giving it up. */
  risen: number;
  /** No longer in the office as far as the agents are concerned; on the way out. */
  leaving: boolean;
  /** The work seat to come back to. */
  desk: Place | null;
  entry: Point;
  path: Point[] | null;
  /** Seconds left in the present place before looking for something else to do. */
  patience: number;
  idleSince: number;
  nearest: number;
  stuckSince: number;
}

export interface Chair {
  readonly place: Place;
  heading: number;
  /** How far it was pushed back by somebody getting up. */
  back: number;
}

export interface Surroundings {
  /** Where the user looks from; agents turn that way to get attention or to talk. */
  viewer: Point | null;
  talkingTo: string | null;
  /** The user on foot, for others to walk around. */
  walker: Point | null;
  /** Reduced motion: everybody is where they want to be at once, and stays there. */
  still: boolean;
}

const STROLL = 1.05;
const HURRY = 1.75;
const TURN = 9;
/** Fractions of settling: turn the back to the seat, move onto it, swivel to the desk. */
const TURNED = 0.25;
const SEATED = 0.6;
const SIT_SECONDS = 1.3;
const STAND_SECONDS = 0.3;
const PUSH_BACK = 0.32;
/** From the middle of a player to their bat, sideways. */
const ARM = 0.06;
/** How long somebody stays idle before the table tennis starts to look attractive. */
const TENNIS_AFTER = 4;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const headingTo = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z);
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const approach = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);
const angleBetween = (a: number, b: number) => {
  const d = (b - a) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};
const turnTo = (heading: number, target: number, step: number) => {
  const d = angleBetween(heading, target);
  return heading + Math.min(step, Math.max(-step, d));
};

/** Everybody in the office: who goes where, and how they get there. Knows nothing about drawing. */
export class Crowd {
  readonly people = new Map<string, Person>();
  readonly chairs: readonly Chair[] = SEATS.filter(
    ({ kind }) => kind === 'desk' || kind === 'meeting',
  ).map((place) => ({ place, heading: place.heading, back: 0 }));
  /** The game that is being played right now. */
  play: Play | null = null;

  readonly #tennis = new TennisTable();
  readonly #taken = new Map<Place, string>();
  readonly #random = randomFrom(20);
  #arrivals: Guest[] = [];
  #overflow: Place[] | null = null;
  #opened = false;
  #now = 0;

  /** Call when the list of agents changed. Those present the first time are already in their places. */
  sync(guests: readonly Guest[]): void {
    const listed = new Set(guests.map(({ id }) => id));
    this.#arrivals = this.#arrivals.filter(({ id }) => listed.has(id));

    for (const guest of guests) {
      const person = this.people.get(guest.id);
      if (person) {
        const before = person.guest.status;
        person.guest = guest;
        const back = person.leaving;
        person.leaving = guest.status === 'offline';
        if (before !== guest.status || back !== person.leaving) this.#decide(person);
      } else if (guest.status !== 'offline') {
        const queued = this.#arrivals.findIndex(({ id }) => id === guest.id);
        if (queued >= 0) this.#arrivals[queued] = guest;
        else this.#arrivals.push(guest);
      }
    }
    for (const person of this.people.values()) {
      if (listed.has(person.id) || person.leaving) continue;
      person.leaving = true;
      this.#decide(person);
    }
    if (!this.#opened && guests.length > 0) {
      this.#opened = true;
      for (const guest of this.#arrivals.splice(0)) this.#place(this.#admit(guest));
    }
  }

  update(dt: number, surroundings: Surroundings): void {
    this.#now += dt;
    this.#letIn(surroundings.still);
    this.#updateTennis(surroundings);

    for (const person of this.people.values()) {
      if (surroundings.still) this.#place(person);
      else if (person.at === person.goal && person.settled === 1) {
        person.patience -= dt;
        if (person.patience <= 0) this.#decide(person);
      }

      if (person.at === null) {
        if (person.id === surroundings.talkingTo && surroundings.viewer) {
          person.speed = 0;
          person.heading = turnTo(person.heading, headingTo(person, surroundings.viewer), TURN * dt);
        } else {
          this.#walk(person, dt, surroundings.walker);
        }
      } else if (person.at !== person.goal) {
        this.#getUp(person, dt);
      } else {
        this.#settle(person, dt, surroundings);
      }
      if (person.leaving && person.at === OUTSIDE) this.people.delete(person.id);
    }
    this.#keepApart(surroundings.walker);
    this.#moveChairs(dt);
  }

  isDoorBusy(): boolean {
    const door = { x: ROOM.west, z: DOOR.z };
    return [...this.people.values()].some((p) => p.at !== OUTSIDE && distance(p, door) < 1.5);
  }

  #letIn(still: boolean) {
    while (this.#arrivals.length > 0) {
      const blocked = [...this.people.values()].some((p) => distance(p, OUTSIDE) < BODY * 2.4);
      if (blocked && !still) return;
      this.#admit(this.#arrivals.shift()!);
    }
  }

  #admit(guest: Guest): Person {
    const person: Person = {
      id: guest.id,
      guest,
      x: OUTSIDE.x,
      z: OUTSIDE.z,
      heading: OUTSIDE.heading + Math.PI,
      speed: 0,
      goal: OUTSIDE,
      at: null,
      settled: 0,
      risen: 0,
      leaving: false,
      desk: null,
      entry: OUTSIDE,
      path: null,
      patience: Infinity,
      idleSince: this.#now,
      nearest: Infinity,
      stuckSince: this.#now,
    };
    this.people.set(person.id, person);
    this.#decide(person);
    return person;
  }

  /** Puts somebody straight into the place they are heading for. */
  #place(person: Person) {
    const { goal } = person;
    if (person.at === goal) return;
    if (person.at) this.#taken.delete(person.at);
    Object.assign(person, { x: goal.x, z: goal.z, heading: goal.heading, at: goal, settled: 1 });
    person.entry = goal.access;
    person.speed = 0;
    person.risen = 0;
  }

  // Deciding

  #decide(person: Person) {
    const { status } = person.guest;
    person.patience = Infinity;
    if (person.leaving) {
      this.#send(person, OUTSIDE);
    } else if (status !== 'idle') {
      person.idleSince = Infinity;
      person.desk = this.#workPlace(person);
      this.#send(person, person.desk);
    } else {
      if (person.idleSince === Infinity) {
        // Just became free: a moment to breathe before getting up.
        person.idleSince = this.#now;
        person.patience = 1.5 + this.#random() * 3;
        if (person.at) return;
      }
      const place = this.#leisurePlace(person);
      const seconds = place.seat > 0 ? 25 : 11;
      person.patience = seconds * (1 + this.#random() * 1.4);
      this.#send(person, place);
    }
  }

  #send(person: Person, place: Place) {
    if (person.goal === place) return;
    if (person.goal !== person.at) this.#release(person.goal, person);
    person.goal = place;
    person.path = null;
    if (place !== OUTSIDE) this.#taken.set(place, person.id);
  }

  #release(place: Place, person: Person) {
    if (this.#taken.get(place) === person.id) this.#taken.delete(place);
  }

  #isFree(place: Place, person: Person): boolean {
    const owner = this.#taken.get(place);
    return owner === undefined || owner === person.id;
  }

  /** The old desk, otherwise one near the parent or a colleague of the same project. */
  #workPlace(person: Person): Place {
    if (person.desk && this.#isFree(person.desk, person)) return person.desk;
    const free = SEATS.filter((seat) => this.#isFree(seat, person));
    const kind = free[0]?.kind;
    if (!kind) return this.#standingPlace(person);

    const others = [...this.people.values()].filter((other) => other !== person && other.desk);
    const { parentId, project } = person.guest;
    const company =
      others.find(({ id }) => id === parentId) ??
      others.find(({ guest }) => project !== null && guest.project === project);
    const rank = (seat: Place) => (company?.desk ? distance(seat, company.desk) : 0);
    return free.filter((seat) => seat.kind === kind).reduce((a, b) => (rank(b) < rank(a) ? b : a));
  }

  #leisurePlace(person: Person): Place {
    const seats = SEATS.filter(({ kind }) => kind === 'lounge' || kind === 'bar');
    const free = [...seats, ...SPOTS].filter(
      (place) => place !== person.at && this.#isFree(place, person),
    );
    if (free.length > 0) return pick(this.#random, free);
    return person.at && person.at.kind !== 'tennis' ? person.at : this.#standingPlace(person);
  }

  #standingPlace(person: Person): Place {
    this.#overflow ??= openFloor(0.95, [...SPOTS, ...TENNIS_ENDS]).map((at, i) => ({
      ...at,
      id: `stand-${i}`,
      kind: 'stand',
      heading: 0.6,
      access: at,
      seat: 0,
      rise: at,
    }));
    // shortcut: beyond roughly a hundred people two of them share a spot; more floors would solve it.
    return this.#overflow.find((p) => this.#isFree(p, person)) ?? pick(this.#random, this.#overflow);
  }

  #updateTennis({ talkingTo, still }: Surroundings) {
    const available = still
      ? []
      : [...this.people.values()]
          .filter((p) => !p.leaving && p.id !== talkingTo && this.#now - p.idleSince >= TENNIS_AFTER)
          .map(({ id }) => id);
    const standsAt = (id: string) => {
      const person = this.people.get(id);
      return person?.at === TENNIS_ENDS[this.#tennis.sideOf(id)] && person?.settled === 1;
    };
    this.#tennis.update(this.#now, available, standsAt);

    for (const person of this.people.values()) {
      const end = TENNIS_ENDS[this.#tennis.sideOf(person.id)];
      if (end) {
        person.patience = Infinity;
        this.#send(person, end);
      } else if (person.goal.kind === 'tennis') {
        this.#decide(person);
      }
    }
    const { match } = this.#tennis;
    this.play =
      match?.startedAt == null ? null : playAt(match.shots, this.#now - match.startedAt);
  }

  // Moving

  #getUp(person: Person, dt: number) {
    const place = person.at!;
    person.speed = 0;
    person.risen = approach(person.risen, 0, dt * 4);
    if (person.risen > 0 && place.seat > 0) return;
    if (place.seat > 0) {
      person.settled = approach(person.settled, 0, dt / SIT_SECONDS);
      this.#takePosition(person, place, dt);
      if (person.settled > TURNED) return;
    }
    this.#release(place, person);
    person.at = null;
    person.settled = 0;
  }

  #settle(person: Person, dt: number, { viewer, talkingTo }: Surroundings) {
    const place = person.at!;
    const talking = person.id === talkingTo;
    const calling = person.guest.status === 'waiting' && person.settled === 1;
    person.speed = 0;
    person.settled = approach(person.settled, 1, dt / (place.seat > 0 ? SIT_SECONDS : STAND_SECONDS));
    const upright = person.settled === 1 && (calling || (talking && place.kind === 'lounge'));
    person.risen = approach(person.risen, upright ? 1 : 0, dt * 2.2);

    const attends = person.settled === 1 && viewer && (calling || talking);
    this.#takePosition(person, place, dt, attends ? headingTo(person, viewer) : place.heading);
    const side = this.#tennis.sideOf(person.id);
    // The bat meets the ball, not the player: they stand to the left of it.
    if (this.play && side >= 0) person.x = place.x + this.play.players[side]!.x + (side === 0 ? ARM : -ARM);
  }

  #takePosition(person: Person, place: Place, dt: number, facing = place.heading) {
    const { settled, entry, risen } = person;
    const turnedAway = headingTo(place, place.access);
    const forward = clamp01((settled - TURNED) / (SEATED - TURNED));
    const share = place.seat > 0 ? forward * forward * (3 - 2 * forward) : settled;
    person.x = entry.x + (place.x - entry.x) * share + (place.rise.x - place.x) * risen;
    person.z = entry.z + (place.z - entry.z) * share + (place.rise.z - place.z) * risen;
    const heading = place.seat > 0 && settled < SEATED ? turnedAway : facing;
    person.heading = turnTo(person.heading, heading, TURN * dt);
  }

  #walk(person: Person, dt: number, walker: Point | null) {
    const { goal } = person;
    const standing = (p: Person) => p !== person && p.speed === 0 && !isSeated(p);
    person.path ??= this.#route(person, standing, walker);

    let next = person.path[0]!;
    while (person.path.length > 1 && distance(person, next) < 0.12) {
      person.path.shift();
      next = person.path[0]!;
    }
    const left = distance(person, next);
    // Jostled by others right in front of the seat, one simply sits down from there.
    const closeEnough = this.#now - person.stuckSince > 0.4 ? 0.35 : 0.07;
    if (person.path.length === 1 && left < closeEnough) {
      person.at = goal;
      person.entry = { x: person.x, z: person.z };
      person.settled = 0;
      person.speed = 0;
      return;
    }

    let dx = (next.x - person.x) / left;
    let dz = (next.z - person.z) / left;
    let pace = person.guest.status === 'idle' ? STROLL : HURRY;
    if (person.path.length === 1) pace = Math.min(pace, 0.35 + left * 2.5);
    pace *= Math.max(0.2, Math.cos(angleBetween(person.heading, Math.atan2(dx, dz)) * 0.8));

    // Meeting others: keep to the right, and do not run into the back of somebody.
    let aside = 0;
    for (const other of this.people.values()) {
      if (other === person || isSeated(other)) continue;
      const apart = distance(person, other);
      const inFront = ((other.x - person.x) * dx + (other.z - person.z) * dz) / (apart || 1);
      if (apart > 1 || inFront < 0.35) continue;
      const sameWay = other.speed > 0 && Math.cos(angleBetween(person.heading, other.heading)) > 0.5;
      if (sameWay) pace = Math.min(pace, Math.max(0.1, (apart - BODY * 2.1) * 3));
      else aside = Math.max(aside, (1 - apart) * 1.6);
    }
    if (left > 0.25) [dx, dz] = [dx - dz * aside, dz + dx * aside];

    person.speed += (pace - person.speed) * Math.min(1, dt * 8);
    const length = Math.hypot(dx, dz);
    const step = Math.min(left, person.speed * dt) / length;
    const moved = slide(person, { x: person.x + dx * step, z: person.z + dz * step }, BODY * 0.9);
    person.x = moved.x;
    person.z = moved.z;
    person.heading = turnTo(person.heading, Math.atan2(dx, dz), TURN * dt);

    this.#noticeBeingStuck(person);
  }

  #route(person: Person, standing: (p: Person) => boolean, walker: Point | null): Point[] {
    const inTheWay: Point[] = [...this.people.values()].filter(standing);
    if (walker) inTheWay.push(walker);
    person.nearest = Infinity;
    person.stuckSince = this.#now;
    return findPath(person, person.goal.access, inTheWay);
  }

  #noticeBeingStuck(person: Person) {
    const path = person.path!;
    const remaining = path.reduce(
      (sum, point, i) => sum + distance(i === 0 ? person : path[i - 1]!, point),
      0,
    );
    if (remaining < person.nearest - 0.05) {
      person.nearest = remaining;
      person.stuckSince = this.#now;
    } else if (this.#now - person.stuckSince > 1.2) {
      person.path = null;
    }
  }

  /** Nobody stands inside somebody else. Those who walk give way to those who do not. */
  #keepApart(walker: Point | null) {
    const people = [...this.people.values()].filter((p) => !isSeated(p));
    people.forEach((a, i) => {
      for (const b of people.slice(i + 1)) push(a, b);
      if (walker && a.at === null) push(a, { ...walker, at: OUTSIDE });
    });
  }

  #moveChairs(dt: number) {
    for (const chair of this.chairs) {
      const { place } = chair;
      const person = this.people.get(this.#taken.get(place) ?? '');
      const near = person?.at === place && person.settled > 0;
      let heading = place.heading;
      if (near && person.risen === 0) {
        heading = person.settled < SEATED ? headingTo(place, place.access) : person.heading;
      }
      chair.heading = turnTo(chair.heading, heading, TURN * dt);
      chair.back = near ? person.risen * PUSH_BACK : approach(chair.back, 0, dt);
    }
  }
}

/** Seated people are part of the furniture: others walk around the chair. */
export const isSeated = (p: Person): boolean =>
  p.at !== null && p.at.seat > 0 && p.settled > TURNED;

/** How far somebody is on the way from standing to sitting. */
export const sitting = (p: Person): number =>
  p.at && p.at.seat > 0 ? clamp01((p.settled - 0.35) / 0.25) * (1 - p.risen) : 0;

export const isWorkplace = (p: Person): boolean => p.at !== null && p.at === p.desk;

function push(a: Pick<Person, 'x' | 'z' | 'at'>, b: Pick<Person, 'x' | 'z' | 'at'>) {
  const apart = distance(a, b);
  const overlap = BODY * 2 - apart;
  if (overlap <= 0) return;
  const heading = apart > 0.001 ? headingTo(b, a) : 1;
  const moveA = a.at === null;
  const moveB = b.at === null;
  const share = moveA && moveB ? overlap / 2 : overlap;
  if (moveA) Object.assign(a, slide(a, ahead(a, heading, share), BODY * 0.9));
  if (moveB) Object.assign(b, slide(b, ahead(b, heading, -share), BODY * 0.9));
}

/** The ball in the room, or `null` when nobody plays. */
export const ballPosition = (play: Play | null) =>
  play && {
    x: FURNITURE.tennis.x + play.ball.x,
    y: play.ball.y,
    z: FURNITURE.tennis.z + play.ball.z,
  };
