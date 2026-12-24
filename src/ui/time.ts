const MINUTE = 60_000;

/** How long something has lasted, in the coarse steps a person cares about. Values fit the texts `time.<unit>`. */
export function duration(from: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - from) / MINUTE));
  if (minutes === 0) return { unit: 'now' } as const;
  if (minutes < 60) return { unit: 'minutes', minutes } as const;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 === 0
    ? ({ unit: 'hours', hours } as const)
    : ({ unit: 'hoursMinutes', hours, minutes: minutes % 60 } as const);
}
