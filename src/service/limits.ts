/** Allows `count` uses in any `windowMs`. Time is passed in. */
export function rateLimit(count: number, windowMs: number): (now: number) => boolean {
  let used: number[] = [];
  return (now) => {
    used = used.filter((time) => now - time < windowMs);
    if (used.length >= count) return false;
    used.push(now);
    return true;
  };
}
