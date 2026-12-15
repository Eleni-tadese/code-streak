import { describe, expect, it } from 'vitest';
import { excludedRepos, parseGitHubCalendar, parseGitHubWork } from './parse';

/** A contribution calendar in the form GitHub serves it: a cell per day, and a tooltip pointing at each cell. */
function calendarPage(days: { date: string; text: string }[]): string {
  const cells = days
    .map(
      (day, i) =>
        `<td tabindex="0" data-ix="${i}" data-date="${day.date}" id="contribution-day-component-${i}" data-level="0" class="ContributionCalendar-day"></td>`,
    )
    .join('\n');
  const tips = days
    .map(
      (day, i) =>
        `<tool-tip id="tooltip-${i}" for="contribution-day-component-${i}" popover="manual" class="sr-only">${day.text}</tool-tip>`,
    )
    .join('\n');
  return `<table>${cells}</table>${tips}`;
}

/** A year of days starting 2026-01-01, with no contributions unless given. */
function year(texts: Record<number, string> = {}): { date: string; text: string }[] {
  return Array.from({ length: 365 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    return { date, text: texts[i] ?? `No contributions on ${date}.` };
  });
}

function workPage(links: string[]): string {
  return `<h2>Contribution activity</h2><div>${links.join('\n')}</div>`;
}

function commitLink(repo: string, text: string): string {
  return `<a href="/${repo}/commits?author=someone&amp;since=2026-12-10&amp;until=2026-12-11" class="Link--muted">\n  ${text}\n</a>`;
}

describe('parseGitHubCalendar', () => {
  it('reads the count for every day', () => {
    const calendar = parseGitHubCalendar(
      calendarPage(year({ 0: '3 contributions on January 1st.', 1: '1 contribution on January 2nd.' })),
    );
    expect(Object.keys(calendar)).toHaveLength(365);
    expect(calendar['2026-01-01']).toBe(3);
    expect(calendar['2026-01-02']).toBe(1);
    expect(calendar['2026-01-03']).toBe(0);
  });

  it('reads counts with a thousands separator', () => {
    const calendar = parseGitHubCalendar(calendarPage(year({ 5: '1,024 contributions on January 6th.' })));
    expect(calendar['2026-01-06']).toBe(1024);
  });

  it('refuses a page that is not a full calendar', () => {
    expect(() => parseGitHubCalendar(calendarPage(year().slice(0, 30)))).toThrow(/layout/);
    expect(() => parseGitHubCalendar('<html>Not found</html>')).toThrow(/layout/);
  });
});

describe('parseGitHubWork', () => {
  it('counts commits per repo, most first', () => {
    const repos = parseGitHubWork(
      workPage([
        commitLink('me/small', '1 commit'),
        commitLink('me/big', '12 commits'),
      ]),
      '',
    );
    expect(repos).toEqual([
      { repo: 'me/big', count: 12, counted: true },
      { repo: 'me/small', count: 1, counted: true },
    ]);
  });

  it('adds up a repo that appears twice', () => {
    const repos = parseGitHubWork(
      workPage([commitLink('me/app', '2 commits'), commitLink('me/app', '3 commits')]),
      '',
    );
    expect(repos).toEqual([{ repo: 'me/app', count: 5, counted: true }]);
  });

  it('reads counts with a thousands separator', () => {
    const repos = parseGitHubWork(workPage([commitLink('me/app', '1,200 commits')]), '');
    expect(repos[0]?.count).toBe(1200);
  });

  it('leaves out repos by name or full name, ignoring case, and lists them last', () => {
    const repos = parseGitHubWork(
      workPage([
        commitLink('me/Solutions', '13 commits'),
        commitLink('other/notes', '4 commits'),
        commitLink('me/app', '2 commits'),
      ]),
      'solutions, Other/Notes',
    );
    expect(repos).toEqual([
      { repo: 'me/app', count: 2, counted: true },
      { repo: 'me/Solutions', count: 13, counted: false },
      { repo: 'other/notes', count: 4, counted: false },
    ]);
  });

  it('returns nothing on a day without commits', () => {
    expect(parseGitHubWork(workPage([]), '')).toEqual([]);
  });

  it('refuses a page without the activity section', () => {
    expect(() => parseGitHubWork('<html>Sign in</html>', '')).toThrow(/layout/);
  });

  it('refuses a page that mentions commits it cannot read', () => {
    expect(() => parseGitHubWork(workPage(['Created 4 commits in 1 repository']), '')).toThrow(
      /layout/,
    );
  });
});

describe('excludedRepos', () => {
  it('splits, trims and lower-cases the list', () => {
    expect(excludedRepos(' A2SV_Solved_Questions , me/Notes,, ')).toEqual([
      'a2sv_solved_questions',
      'me/notes',
    ]);
    expect(excludedRepos('')).toEqual([]);
  });
});
