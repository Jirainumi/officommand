import { create } from 'zustand';
import type { Agent, Move } from '../core/agent';
import { MAX_QUESTION_LENGTH, type FailureCode, type ServiceInfo } from '../core/protocol';
import { loadSettings, saveSettings, type OpenStorage, type Settings } from './settings';
import { Refusal, type Link, type Source } from './source';

export type Mode = 'live' | 'demo';

/**
 * What the camera should do. Every request is a new object, so asking twice for the same thing works twice.
 * `home` and `focus` are one flight; the office answers `free` as soon as the user takes over the camera.
 */
export type CameraRequest =
  | { kind: 'free' | 'home' | 'walk' }
  | { kind: 'focus' | 'follow' | 'eyes'; agentId: string };

/** Whether the user is in the office, walking or behind somebody's eyes, instead of looking at it from above. */
export const isInside = ({ kind }: CameraRequest) => kind === 'walk' || kind === 'eyes';

/** The first four pan. */
export const CAMERA_MOVES = [
  'left',
  'right',
  'up',
  'down',
  'closer',
  'farther',
  'turnLeft',
  'turnRight',
] as const;
export type CameraMove = (typeof CAMERA_MOVES)[number];
const isPan = (move: CameraMove) => CAMERA_MOVES.indexOf(move) < 4;

export interface Chat {
  agentId: string;
  /** The last line grows while the agent is answering. */
  lines: { from: 'user' | 'agent'; text: string }[];
  answering: boolean;
  failure: FailureCode | null;
}

export interface OfficeState {
  mode: Mode;
  link: Link;
  /** `null` until the first message arrives. */
  service: ServiceInfo | null;
  /** Oldest first. An agent that did not change keeps its object from one update to the next. */
  agents: Agent[];
  /** Newest first. */
  moves: Move[];
  selectedId: string | null;
  camera: CameraRequest;
  /** The latest step of the camera, a new object every time. The office subscribes to it. */
  step: { move: CameraMove } | null;
  /** The open conversation, shown in the panel and in the bubble above the agent. */
  chat: Chat | null;
  settings: Settings;

  /** Starts over with the given source. Nothing of the previous one survives. */
  connect(mode: Mode): void;
  disconnect(): void;
  select(agentId: string | null): void;
  aim(camera: CameraRequest): void;
  /** One step of the camera. Turning and zooming go on following an agent, panning lets go. Nothing inside. */
  nudge(move: CameraMove): void;
  /** Out of the office, back to the view from before `walk` or `eyes`. */
  leave(): void;
  openChat(agentId: string): void;
  closeChat(): void;
  ask(question: string): Promise<void>;
  /** Rejects with a `Refusal`. */
  openConversation(sessionId: string): Promise<void>;
  /** Both reject with a `Refusal`. What comes of it is in `service.updates`. */
  allowUpdates(allowed: boolean): Promise<void>;
  update(version: string): Promise<void>;
  change(settings: Partial<Settings>): void;
}

interface Environment {
  sources: Record<Mode, Source>;
  storage: OpenStorage;
  browserLanguage: string;
}

const EMPTY = {
  link: 'connecting',
  service: null,
  agents: [],
  moves: [],
  selectedId: null,
  camera: { kind: 'home' },
  step: null,
  chat: null,
} satisfies Partial<OfficeState>;

export function createOfficeStore({ sources, storage, browserLanguage }: Environment) {
  let stop: (() => void) | null = null;
  let answer: AbortController | null = null;
  let beforeEntering: CameraRequest = EMPTY.camera;

  return create<OfficeState>()((set, get) => {
    const endAnswer = () => {
      answer?.abort();
      answer = null;
    };
    const updateChat = (change: (chat: Chat) => Partial<Chat>) =>
      set(({ chat }) => (chat ? { chat: { ...chat, ...change(chat) } } : {}));

    return {
      ...EMPTY,
      mode: 'live',
      settings: loadSettings(storage, browserLanguage),

      connect(mode) {
        get().disconnect();
        set({ mode });
        // A source may still have something in flight after it was stopped; `current` keeps that out.
        let current = true;
        const close = sources[mode].open({
          link: (link) => current && set({ link }),
          office: ({ service, agents, moves }) => {
            if (!current) return;
            set((state) => {
              const next = reuse(state.agents, agents);
              const present = (id: string | null) => next.some((agent) => agent.id === id);
              const { camera, selectedId } = state;
              return {
                service,
                agents: next,
                moves: reuse(state.moves, moves),
                selectedId: present(selectedId) ? selectedId : null,
                camera: 'agentId' in camera && !present(camera.agentId) ? { kind: 'free' } : camera,
              };
            });
          },
        });
        stop = () => {
          current = false;
          close();
        };
      },

      disconnect() {
        stop?.();
        stop = null;
        endAnswer();
        set(EMPTY);
      },

      select: (selectedId) => set({ selectedId }),
      aim(next) {
        const { camera } = get();
        if (isInside(next) && !isInside(camera)) beforeEntering = camera;
        set({ camera: { ...next } });
      },

      nudge(move) {
        const { camera } = get();
        if (isInside(camera)) return;
        const goesOn = camera.kind === 'free' || (camera.kind === 'follow' && !isPan(move));
        set({ step: { move }, camera: goesOn ? camera : { kind: 'free' } });
      },

      leave() {
        const { camera, agents } = get();
        if (!isInside(camera)) return;
        const back = beforeEntering;
        const isGone = 'agentId' in back && !agents.some(({ id }) => id === back.agentId);
        // The very same object: that is how the office knows that nothing new was asked for.
        set({ camera: isGone ? { kind: 'free' } : back });
      },

      openChat(agentId) {
        if (get().chat?.agentId === agentId) return;
        endAnswer();
        set({ chat: { agentId, lines: [], answering: false, failure: null } });
      },

      closeChat() {
        endAnswer();
        set({ chat: null });
      },

      async ask(question) {
        const { chat, mode, settings } = get();
        const trimmed = question.trim().slice(0, MAX_QUESTION_LENGTH);
        if (!chat || chat.answering || !trimmed) return;

        const { signal } = (answer = new AbortController());
        updateChat(({ lines }) => ({
          lines: [...lines, { from: 'user', text: trimmed }, { from: 'agent', text: '' }],
          answering: true,
          failure: null,
        }));
        const request = { agentId: chat.agentId, question: trimmed, language: settings.language };
        let failure: FailureCode | null = null;
        try {
          await sources[mode].ask(
            request,
            (text) => {
              if (signal.aborted) return;
              updateChat(({ lines }) => {
                const last = lines.at(-1)!;
                return { lines: [...lines.slice(0, -1), { ...last, text: last.text + text }] };
              });
            },
            signal,
          );
        } catch (error) {
          failure = error instanceof Refusal ? error.code : 'failed';
        }
        if (signal.aborted) return;
        updateChat(({ lines }) => ({
          lines: lines.at(-1)!.text ? lines : lines.slice(0, -1),
          answering: false,
          failure,
        }));
      },

      openConversation: (sessionId) => sources[get().mode].openConversation(sessionId),
      allowUpdates: (allowed) => sources[get().mode].allowUpdates(allowed),
      update: (version) => sources[get().mode].update(version),

      change(settings) {
        const next = { ...get().settings, ...settings };
        set({ settings: next });
        saveSettings(storage, next);
      },
    };
  });
}

/** Keeps the previous object for every item that did not change, so that only real changes are drawn again. */
function reuse<T extends { id: string }>(previous: T[], next: T[]): T[] {
  const known = new Map(previous.map((item) => [item.id, item]));
  const merged = next.map((item) => {
    const old = known.get(item.id);
    return old && JSON.stringify(old) === JSON.stringify(item) ? old : item;
  });
  const same = merged.length === previous.length && merged.every((item, i) => item === previous[i]);
  return same ? previous : merged;
}
