/**
 * Board ranking shared by the extension's friends panel and the server's group and
 * global boards. Pure: no browser or server code, so both sides can import it.
 */

/** How a board is ordered: today's numbers, or active days this week. */
export type Board = 'today' | 'week';

export interface Standing {
  id: string;
  name: string;
  you: boolean;
  /** Problems and commits today. */
  total: number;
  /** The last 7 days with activity; missing while unknown. */
  week?: boolean[];
}

/** Days with activity in the last 7, or -1 while unknown (those go last). */
export function activeDays(standing: Standing): number {
  return standing.week ? standing.week.filter(Boolean).length : -1;
}

/**
 * Orders the board and gives each row its place. Rows that score the same share
 * a place (1, 2, 2, 4). This week: active days first, then today's total.
 */
export function rankBoard<T extends Standing>(rows: T[], board: Board): (T & { place: number })[] {
  const score = (row: T): [number, number] =>
    board === 'week' ? [activeDays(row), row.total] : [row.total, Math.max(activeDays(row), 0)];
  const sorted = [...rows].sort((a, b) => {
    const [a1, a2] = score(a);
    const [b1, b2] = score(b);
    return b1 - a1 || b2 - a2 || Number(b.you) - Number(a.you);
  });
  return sorted.map((row, i) => {
    let place = i + 1;
    for (let j = i - 1; j >= 0; j--) {
      const [x1, x2] = score(sorted[j]!);
      const [y1, y2] = score(row);
      if (x1 === y1 && x2 === y2) place = j + 1;
      else break;
    }
    return { ...row, place };
  });
}

function nth(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/**
 * One encouraging line about the user's place: who is just ahead and what closes
 * the gap. Never points at anyone behind.
 */
export function chaseLine(ranked: (Standing & { place: number })[], board: Board): string {
  const youAt = ranked.findIndex((row) => row.you);
  const you = ranked[youAt];
  if (!you || ranked.length < 2) return '';
  if (you.place === 1) {
    const shared = ranked.filter((row) => row.place === 1).length;
    if (shared > 1) return `You share 1st place ${board === 'week' ? 'this week' : 'today'}. One more and it is yours.`;
    return board === 'week' ? 'You lead this week. Keep showing up.' : 'You lead today. Nice work.';
  }
  const ahead = ranked.slice(0, youAt).reverse().find((row) => row.place < you.place)!;
  if (board === 'week') {
    const gap = activeDays(ahead) - Math.max(activeDays(you), 0);
    if (gap <= 0) return `You are ${nth(you.place)} this week. Practise today to move up.`;
    const days = `${gap} active day${gap === 1 ? '' : 's'}`;
    return `You are ${nth(you.place)} this week. ${ahead.name} is ${days} ahead. ${
      gap === 1 ? 'One more day of practice this week catches up.' : 'Every day you practise closes the gap.'
    }`;
  }
  const gap = ahead.total - you.total;
  if (gap <= 0) return `You are ${nth(you.place)} today.`;
  return `You are ${nth(you.place)} today. ${gap} more problem${gap === 1 ? '' : 's'} or commit${gap === 1 ? '' : 's'} passes ${ahead.name}.`;
}
