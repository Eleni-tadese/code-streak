/** Times in a person's own time zone. The server itself always runs on UTC. */

/** True when the name is a time zone this runtime knows, for example "Africa/Addis_Ababa". */
export function validTimeZone(name: string): boolean {
  if (!name || name.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

function parts(timeZone: string, at: Date): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at)) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

/** The calendar day in that time zone, as YYYY-MM-DD. */
export function dayIn(timeZone: string, at = new Date()): string {
  const p = parts(timeZone, at);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** The hour (0–23) in that time zone. */
export function hourIn(timeZone: string, at = new Date()): number {
  return parts(timeZone, at).hour ?? 0;
}

/** The clock in that time zone, as "HH:MM". */
export function clockIn(timeZone: string, at = new Date()): string {
  const p = parts(timeZone, at);
  return `${String(p.hour ?? 0).padStart(2, '0')}:${String(p.minute ?? 0).padStart(2, '0')}`;
}

/** How far that time zone is ahead of UTC at that moment, in milliseconds. */
function offsetMs(timeZone: string, at: Date): number {
  const p = parts(timeZone, at);
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The moment today began in that time zone, in seconds since 1970. */
export function startOfDaySeconds(timeZone: string, at = new Date()): number {
  const [year, month, day] = dayIn(timeZone, at).split('-').map(Number) as [number, number, number];
  const midnightAsUtc = Date.UTC(year, month - 1, day);
  // Use the offset at the guessed moment, then correct once more for days when clocks change.
  let guess = midnightAsUtc - offsetMs(timeZone, new Date(midnightAsUtc));
  guess = midnightAsUtc - offsetMs(timeZone, new Date(guess));
  return Math.floor(guess / 1000);
}
