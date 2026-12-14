import { useState } from 'react';
import {
  SITE_KEYS,
  SITE_NAMES,
  dayKey,
  usernames,
  type Activity,
  type Settings,
  type SiteKey,
} from '@/lib/core';

type View = 'all' | SiteKey;

const WEEKS = 53;

interface Day {
  date: Date;
  counts: Record<SiteKey, number>;
}

/** Every day from the Sunday 52 weeks ago up to today, grouped into weeks. */
function buildWeeks(activity: Activity): Day[][] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cursor = new Date(today);
  cursor.setDate(cursor.getDate() - cursor.getDay() - (WEEKS - 1) * 7);

  const weeks: Day[][] = [];
  while (cursor <= today) {
    if (cursor.getDay() === 0) weeks.push([]);
    const key = dayKey(cursor);
    weeks.at(-1)!.push({
      date: new Date(cursor),
      counts: { lc: activity.lc[key] ?? 0, cf: activity.cf[key] ?? 0, gh: activity.gh[key] ?? 0 },
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return weeks;
}

/** Longest run of active days, and the run that is still alive (ending today or yesterday). */
function runs(active: boolean[]): { current: number; longest: number } {
  let longest = 0;
  let run = 0;
  for (const on of active) {
    run = on ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let end = active.length - 1;
  if (!active[end]) end--; // today not active yet: the streak is still alive until midnight
  let current = 0;
  while (end >= 0 && active[end]) {
    current++;
    end--;
  }
  return { current, longest };
}

/**
 * A year of activity on every connected site as one map of days.
 * "All" colors a day by how many sites were active; a single site colors it by how much was done.
 */
export function Consistency({ activity, settings }: { activity: Activity; settings: Settings }) {
  const [view, setView] = useState<View>('all');
  const names = usernames(settings);
  const sites = SITE_KEYS.filter((key) => names[key]);
  const shown: View = view !== 'all' && !sites.includes(view) ? 'all' : view;

  const weeks = buildWeeks(activity);
  const days = weeks.flat();
  const activeSites = (day: Day) => sites.filter((key) => day.counts[key] > 0).length;

  function level(day: Day): number {
    if (shown === 'all') {
      const active = activeSites(day);
      return active === 0 ? 0 : Math.ceil((active / sites.length) * 3);
    }
    const count = day.counts[shown];
    if (count === 0) return 0;
    if (count === 1) return 1;
    return count <= 4 ? 2 : 3;
  }

  const active = days.map((day) => level(day) > 0);
  const { current, longest } = runs(active);
  const stats = [
    { value: active.filter(Boolean).length, label: 'active days this year' },
    { value: current, label: 'day streak now' },
    { value: longest, label: 'longest streak' },
  ];
  if (shown === 'all' && sites.length > 1) {
    stats.push({
      value: days.filter((day) => activeSites(day) === sites.length).length,
      label: `days on all ${sites.length} sites`,
    });
  }

  return (
    <section className="panel" aria-label="Consistency over the last year">
      <header className="panel-head">
        <div>
          <span className="label">Consistency</span>
          <h2>The last 12 months</h2>
        </div>
        {sites.length > 1 && (
          <div className="tabs">
            {(['all', ...sites] as View[]).map((key) => (
              <button
                key={key}
                type="button"
                className="tab"
                aria-pressed={shown === key}
                onClick={() => setView(key)}
              >
                {key === 'all' ? 'All' : SITE_NAMES[key]}
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="heat-scroll">
        <div className={`heat-wrap view-${shown}`}>
          <div className="months" aria-hidden="true">
            {weeks.map((week, i) => {
              const first = week[0]!.date;
              // A month that starts in the last two columns has no room for its name.
              const changed =
                i === 0 ||
                (i < weeks.length - 2 && weeks[i - 1]![0]!.date.getMonth() !== first.getMonth());
              return (
                <span key={i}>
                  {changed ? first.toLocaleDateString([], { month: 'short' }) : ''}
                </span>
              );
            })}
          </div>
          <div className="heat">
            {weeks.map((week, i) => (
              <div key={i} className="week-col">
                {week.map((day) => {
                  const detail = sites
                    .map((key) => `${SITE_NAMES[key]} ${day.counts[key]}`)
                    .join(' · ');
                  const date = day.date.toLocaleDateString([], {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  });
                  return (
                    <i
                      key={day.date.getTime()}
                      data-level={level(day)}
                      title={`${date}: ${detail}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="panel-foot">
        <dl className="stats">
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.value}</dt>
              <dd>{stat.label}</dd>
            </div>
          ))}
        </dl>
        <div className={`legend view-${shown}`} aria-hidden="true">
          {shown === 'all' ? 'Fewer sites' : 'Less'}
          <i data-level="0" />
          <i data-level="1" />
          <i data-level="2" />
          <i data-level="3" />
          {shown === 'all' ? 'All sites' : 'More'}
        </div>
      </div>
    </section>
  );
}
