const PATHS = {
  theme: 'M10 3a7 7 0 1 0 0 14zM10 3a7 7 0 0 1 0 14',
  language: 'M10 3a7 7 0 1 0 0 14a7 7 0 0 0 0-14M3 10h14M10 3c-4.5 4.5-4.5 9.5 0 14c4.5-4.5 4.5-9.5 0-14',
  filter: 'M3.5 5.5h13M6 10h8M8.5 14.5h3',
  open: 'M6.5 8.5l3.5 3.5l3.5-3.5',
  settings: 'M3 6.5h8M15 6.5h2M3 13.5h2M9 13.5h8M13 4.5v4M7 11.5v4',
  enlarge: 'M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4',
  shrink: 'M7.5 3.5v4h-4M16.5 7.5h-4v-4M12.5 16.5v-4h4M3.5 12.5h4v4',
  close: 'M5 5l10 10M15 5l-10 10',
  back: 'M16 10h-12M8.5 5.5l-4.5 4.5l4.5 4.5',
  out: 'M8 5h7v7M15 5l-10 10',
  send: 'M10 16.5v-13M5 8.5l5-5l5 5',
  focus: 'M10 6.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2',
  follow: 'M3 14.5c3 0 3-8 7-8h6M12.5 3l3.5 3.5l-3.5 3.5',
  eyes: 'M2.5 10c3.5-6 11.5-6 15 0c-3.5 6-11.5 6-15 0M10 7.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 0 0 0-4.4',
  talk: 'M3.5 4.5h13v9h-7l-3.5 3v-3h-2.5z',
  home: 'M3.5 4.5h13v11h-13zM3.5 9.5h6M9.5 4.5v5M13 15.5v-4',
  up: 'M5 12.5l5-5l5 5',
  down: 'M5 7.5l5 5l5-5',
  left: 'M12.5 5l-5 5l5 5',
  right: 'M7.5 5l5 5l-5 5',
  closer: 'M10 4.5v11M4.5 10h11',
  farther: 'M4.5 10h11',
  // Seen from above at an angle, like the office: the near side goes where the arrow points.
  turnLeft: 'M3.7 11.2a7.5 4 0 1 1 3.5 1.5M9.7 10.2l-2.5 2.5l2.5 2.5',
  turnRight: 'M16.3 11.2a7.5 4 0 1 0-3.5 1.5M10.3 10.2l2.5 2.5l-2.5 2.5',
  walk: 'M5 17v-13.5h10v13.5M2.5 17h15M12 10v1',
} as const;

/** Decoration only: the control around it carries the name. */
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
