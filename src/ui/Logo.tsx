/** An office front, as in public/icon.svg. One window is lit, but only while somebody is waiting for you. */
export function Logo({ lit = true, size = 28 }: { lit?: boolean; size?: number }) {
  return (
    <svg width={(size * 20) / 28} height={size} viewBox="6 2 20 28" aria-hidden="true">
      <path
        d="M6 10h12v-6h8v24h-8v-4h-4v4h-8zM20 6v4h4v-4zM8 12v4h10v-4zM20 12v4h4v-4zM8 18v4h4v-4zM14 18v4h10v-4z"
        fill="currentColor"
        fillRule="evenodd"
      />
      {lit && <path d="M8 12h10v4h-10z" fill="var(--note)" />}
    </svg>
  );
}
