// One college network can serve an entire exam. Keep account protection independent
// of the shared network and leave database capacity for active exam saves.
const recent = new Map<string, number[]>();
const waiting: Array<() => void> = [];
let active = 0;
let sweepAt = 0;
const period = 10_000;

function pause(seconds: number, status: 429 | 503) {
  return Response.json({ message: status === 429
    ? `Please wait ${seconds} seconds before signing in again with this username.`
    : "Sign-in is busy. Please try again in 10 seconds." },
    { status, headers: { "Retry-After": String(seconds), "Cache-Control": "no-store" } });
}

export async function campusSignIn(username: string, work: () => Promise<Response>) {
  const now = Date.now();
  if (now >= sweepAt) {
    for (const [key, entries] of recent)
      if (entries[entries.length - 1] <= now - period) recent.delete(key);
    sweepAt = now + period;
  }
  const key = username.trim().toLowerCase();
  const attempts = (recent.get(key) ?? []).filter((t) => t > now - period);
  if (attempts.length >= 3)
    return pause(Math.ceil((attempts[0] + period - now) / 1000), 429);
  if (waiting.length >= 1024 || (!recent.has(key) && recent.size >= 16384))
    return pause(10, 503);
  attempts.push(now);
  recent.set(key, attempts);
  if (active < 32) active++;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}
