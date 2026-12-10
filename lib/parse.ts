// Readers for GitHub's public pages. Kept free of browser APIs so they can be
// run from Node by scripts/check-sites.mjs.

/** Activity count per day (YYYY-MM-DD). */
export type Calendar = Record<string, number>;

/** Today's work in one GitHub repo. */
export interface RepoWork {
  /** Full name, "owner/repo". */
  repo: string;
  /** Commits today. */
  count: number;
  /** False when the repo is on the leave-out list. */
  counted: boolean;
}

const LAYOUT_CHANGED = 'GitHub changed its page layout, so this could not be read';

/** The leave-out list as lower-case names. */
export function excludedRepos(list: string): string[] {
  return list
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * A year of contribution counts from github.com/users/<name>/contributions.
 * Each day is a table cell with an id and a date; its count lives in a tooltip that points at that id.
 */
export function parseGitHubCalendar(html: string): Calendar {
  const dateById = new Map<string, string>();
  for (const [cell] of html.matchAll(/<td[^>]*data-date="[^"]*"[^>]*>/g)) {
    const id = cell.match(/\sid="([^"]+)"/)?.[1];
    const date = cell.match(/data-date="([^"]+)"/)?.[1];
    if (id && date) dateById.set(id, date);
  }

  const calendar: Calendar = {};
  for (const tip of html.matchAll(/<tool-tip[^>]*\sfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const date = dateById.get(tip[1] ?? '');
    if (!date) continue;
    const count = (tip[2] ?? '').trim().match(/^([\d,]+) contribution/)?.[1];
    calendar[date] = Number(count?.replace(/,/g, '') ?? 0);
  }

  // A real calendar has about a year of days, each with a tooltip. Anything else
  // means the page changed, and an error is better than a silently empty map.
  if (dateById.size < 300 || Object.keys(calendar).length < 300) throw new Error(LAYOUT_CHANGED);
  return calendar;
}

/**
 * One day's commits per repo from github.com/<name>?tab=overview&from=..&to=...
 * Each repo worked on appears as a link to its commits with the text "13 commits".
 */
export function parseGitHubWork(html: string, exclude: string): RepoWork[] {
  if (!/contribution activity/i.test(html)) throw new Error(LAYOUT_CHANGED);

  const left = excludedRepos(exclude);
  const perRepo = new Map<string, number>();
  for (const link of html.matchAll(
    /href="\/([^"/]+\/[^"/]+)\/commits\?author=[^"]*"[^>]*>\s*([\d,]+) commits?\s*</g,
  )) {
    const repo = link[1] ?? '';
    const count = Number((link[2] ?? '0').replace(/,/g, ''));
    perRepo.set(repo, (perRepo.get(repo) ?? 0) + count);
  }

  // The page says commits were created, but none were found in the form we know.
  if (perRepo.size === 0 && /Created\s+[\d,]+\s+commits?/i.test(html)) {
    throw new Error(LAYOUT_CHANGED);
  }

  return [...perRepo]
    .map(([repo, count]) => {
      const name = repo.toLowerCase();
      const counted = !left.includes(name) && !left.includes(name.split('/')[1] ?? '');
      return { repo, count, counted };
    })
    .sort((x, y) => Number(y.counted) - Number(x.counted) || y.count - x.count);
}
