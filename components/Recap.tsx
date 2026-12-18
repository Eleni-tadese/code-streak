import { useEffect, useState, type ReactNode } from 'react';
import { browser } from 'wxt/browser';
import { loadSnapshot, type Snapshot } from '@/lib/core';
import { compare, opening, type Pick, type Problem, type Recap as RecapData } from '@/lib/recap';
import '@fontsource/crimson-pro/latin-600.css';
import '@fontsource/lato/latin-400.css';
import '@fontsource/lato/latin-700.css';
import '@fontsource/source-code-pro/latin-400.css';
import './app.css';
import './recap.css';

/** The accent of each card: the site colours, green only for days on goal. */
type Accent = 'ink' | 'amber' | 'blue' | 'green';

interface Card {
  key: string;
  accent: Accent;
  label: string;
  body: ReactNode;
}

const SHORT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const PICKS_PER_SITE = 3;

function dateLabel(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function siteName(site: 'lc' | 'cf'): string {
  return site === 'lc' ? 'LeetCode' : 'Codeforces';
}

function level(problem: Problem | Pick): string {
  return problem.difficulty ?? (problem.rating ? String(problem.rating) : '');
}

/** The harder of two problems on the same site: Hard over Medium over Easy, or the higher rating. */
function hardest(problems: Problem[], site: 'lc' | 'cf'): Problem | undefined {
  const rank = (p: Problem) => (site === 'lc' ? ['Easy', 'Medium', 'Hard'].indexOf(p.difficulty ?? '') : (p.rating ?? 0));
  return problems.filter((p) => p.site === site).sort((a, b) => rank(b) - rank(a))[0];
}

/** The weekly recap, one card at a time. */
export function Recap() {
  const [recap, setRecap] = useState<RecapData | null>(null);
  const [building, setBuilding] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const load = async () => {
      const stored = await browser.storage.local.get(['recap', 'recapBuilding', 'recapSkipped']);
      setRecap((stored.recap as RecapData | undefined) ?? null);
      setBuilding(Boolean(stored.recapBuilding));
      setSkipped(Array.isArray(stored.recapSkipped) ? (stored.recapSkipped as string[]) : []);
      setSnapshot(await loadSnapshot());
      setLoaded(true);
    };
    void load().then(async () => {
      // No recap yet (for example the first week): ask for one.
      const { recap: existing } = await browser.storage.local.get('recap');
      if (!existing) browser.runtime.sendMessage({ type: 'build-recap' }).catch(() => {});
    });
    const onChange = () => void load();
    browser.storage.onChanged.addListener(onChange);
    return () => browser.storage.onChanged.removeListener(onChange);
  }, []);

  const cards = recap && snapshot ? makeCards(recap, snapshot, skipped, skip) : [];
  const last = Math.max(cards.length - 1, 0);
  const at = Math.min(index, last);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, last));
      if (event.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);

  async function skip(key: string) {
    const next = [...new Set([...skipped, key])];
    setSkipped(next);
    await browser.storage.local.set({ recapSkipped: next });
  }

  function rebuild() {
    setBuilding(true);
    browser.runtime.sendMessage({ type: 'build-recap' }).catch(() => {});
  }

  if (!loaded) return null;

  if (!recap) {
    return (
      <main className="recap">
        <section className="recap-card accent-ink">
          <p className="recap-label">Weekly recap</p>
          <h1>{building ? 'Putting your week together…' : 'Your first recap is on its way.'}</h1>
          <p className="recap-line">
            {building
              ? 'Reading your public activity on LeetCode and Codeforces. This takes a few seconds.'
              : 'It opens on your recap day in the evening. Make sure your usernames are set in the dashboard.'}
          </p>
        </section>
      </main>
    );
  }

  const card = cards[at]!;
  return (
    <main className="recap">
      <header className="recap-head">
        <span>
          Code Streak · {dateLabel(recap.start)} – {dateLabel(recap.end)}
        </span>
        <button type="button" className="text-button" onClick={rebuild} disabled={building}>
          {building ? 'Updating…' : 'Update'}
        </button>
      </header>
      <ol className="recap-steps" aria-label="Cards">
        {cards.map((c, i) => (
          <li key={c.key}>
            <button
              type="button"
              className={i <= at ? 'seen' : ''}
              aria-label={`Card ${i + 1}: ${c.label}`}
              aria-current={i === at}
              onClick={() => setIndex(i)}
            />
          </li>
        ))}
      </ol>
      <section className={`recap-card accent-${card.accent}`} aria-live="polite">
        <p className="recap-label">{card.label}</p>
        {card.body}
      </section>
      <nav className="recap-nav">
        <button type="button" className="btn" onClick={() => setIndex(at - 1)} disabled={at === 0}>
          ← Back
        </button>
        <span className="recap-count">
          {at + 1} / {cards.length}
        </span>
        {at < last ? (
          <button type="button" className="btn solid" onClick={() => setIndex(at + 1)}>
            Next →
          </button>
        ) : (
          <a className="btn solid" href={browser.runtime.getURL('/welcome.html')}>
            Dashboard
          </a>
        )}
      </nav>
      {recap.errors.length > 0 && (
        <p className="recap-errors">
          Part of the week could not be read ({recap.errors.join('; ')}). Press Update to try again.
        </p>
      )}
    </main>
  );
}

function makeCards(recap: RecapData, snapshot: Snapshot, skipped: string[], skip: (key: string) => void): Card[] {
  const cards: Card[] = [];
  const { settings } = snapshot;
  const total = recap.problems.length;
  const open = opening(recap.daysMet, total);

  cards.push({
    key: 'open',
    accent: 'ink',
    label: 'Your week',
    body: (
      <>
        <h1>{open.title}</h1>
        <p className="recap-line">{open.line}</p>
        <p className="recap-big">{plural(total, 'problem')}</p>
        <p className="recap-line">solved between {dateLabel(recap.start)} and {dateLabel(recap.end)}.</p>
      </>
    ),
  });

  const daysCompare = compare(recap.daysMet, recap.lastWeekDaysMet, 'day');
  cards.push({
    key: 'days',
    accent: 'green',
    label: 'Days on goal',
    body: (
      <>
        <p className="recap-big">
          {recap.daysMet}
          <small> of 7</small>
        </p>
        <ol className="recap-week">
          {recap.days.map((d) => (
            <li key={d.day} className={d.met ? 'met' : d.kept ? `kept ${d.kept}` : ''} title={d.kept ? `Kept by a ${d.kept}` : undefined}>
              <span />
              {SHORT_DAYS[new Date(`${d.day}T12:00:00`).getDay()]}
            </li>
          ))}
        </ol>
        {daysCompare && <p className="recap-line">{daysCompare}.</p>}
        {recap.daysMet === 7 && <p className="recap-stamp">Perfect week</p>}
      </>
    ),
  });

  if (total > 0) {
    const lc = recap.problems.filter((p) => p.site === 'lc');
    const cf = recap.problems.filter((p) => p.site === 'cf');
    const byDifficulty = (['Easy', 'Medium', 'Hard'] as const)
      .map((d) => [d, lc.filter((p) => p.difficulty === d).length] as const)
      .filter(([, n]) => n > 0);
    const problemsCompare = compare(total, recap.lastWeekCount, 'problem');
    cards.push({
      key: 'problems',
      accent: 'amber',
      label: 'Problems solved',
      body: (
        <>
          <p className="recap-big">{total}</p>
          {problemsCompare && <p className="recap-line">{problemsCompare}.</p>}
          <dl className="recap-split">
            {settings.leetcode && (
              <div>
                <dt>LeetCode</dt>
                <dd>
                  <strong>{lc.length}</strong>
                  {byDifficulty.map(([d, n]) => (
                    <span key={d} className={`level ${d.toLowerCase()}`}>
                      {n} {d}
                    </span>
                  ))}
                </dd>
              </div>
            )}
            {settings.codeforces && (
              <div>
                <dt>Codeforces</dt>
                <dd>
                  <strong>{cf.length}</strong>
                  {cf.some((p) => p.rating) && (
                    <span className="level">
                      rated {Math.min(...cf.filter((p) => p.rating).map((p) => p.rating!))}–
                      {Math.max(...cf.filter((p) => p.rating).map((p) => p.rating!))}
                    </span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        </>
      ),
    });

    const tops = (['lc', 'cf'] as const).map((site) => hardest(recap.problems, site)).filter((p): p is Problem => Boolean(p));
    cards.push({
      key: 'hardest',
      accent: 'blue',
      label: 'Hardest this week',
      body: (
        <>
          <h1>You took on real problems.</h1>
          <ul className="recap-list">
            {tops.map((p) => (
              <li key={p.id}>
                <a href={p.url} target="_blank" rel="noreferrer">
                  {p.title}
                </a>
                <span className="meta">
                  {siteName(p.site)} · {level(p)}
                </span>
              </li>
            ))}
          </ul>
          <p className="recap-line">Try one of them again next week without looking at your old code.</p>
        </>
      ),
    });
  }

  if (recap.topics.length > 0) {
    const max = recap.topics[0]!.count;
    const fresh = recap.topics.filter((t) => t.isNew);
    cards.push({
      key: 'topics',
      accent: 'amber',
      label: 'Topics covered',
      body: (
        <>
          <h1>{plural(recap.topics.length, 'topic')} this week.</h1>
          {fresh.length > 0 && (
            <p className="recap-line">
              New for you: <strong>{fresh.map((t) => t.name).join(', ')}</strong>. That is how range grows.
            </p>
          )}
          <ul className="recap-bars">
            {recap.topics.slice(0, 8).map((t) => (
              <li key={t.name}>
                <span className="name">
                  {t.name}
                  {t.isNew && <em> new</em>}
                </span>
                <span className="bar">
                  <span style={{ width: `${(t.count / max) * 100}%` }} />
                </span>
                <span className="n">{t.count}</span>
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }

  if (recap.rhythm) {
    const names = ['Morning', 'Afternoon', 'Evening', 'Night'];
    const max = Math.max(...recap.rhythm.buckets);
    cards.push({
      key: 'rhythm',
      accent: 'ink',
      label: 'Your rhythm',
      body: (
        <>
          <h1>{recap.rhythm.label}.</h1>
          <p className="recap-line">When your problems were accepted this week.</p>
          <ul className="recap-bars">
            {recap.rhythm.buckets.map((n, i) => (
              <li key={names[i]}>
                <span className="name">{names[i]}</span>
                <span className="bar">
                  <span style={{ width: `${max ? (n / max) * 100 : 0}%` }} />
                </span>
                <span className="n">{n}</span>
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }

  if (recap.github) {
    cards.push({
      key: 'github',
      accent: 'ink',
      label: 'GitHub',
      body: (
        <>
          <p className="recap-big">{recap.github.commits}</p>
          <p className="recap-line">
            public contributions, on {plural(recap.github.activeDays, 'day')} of 7.
            {recap.github.activeDays >= 5 ? ' Shipping steadily.' : recap.github.commits ? ' Every commit moves something forward.' : ' A small commit next week is a good start.'}
          </p>
        </>
      ),
    });
  }

  if (total > 0) {
    cards.push({
      key: 'review',
      accent: 'blue',
      label: 'Review',
      body: (
        <>
          <h1>Look back before moving on.</h1>
          <p className="recap-line">For each one, can you say the idea in one sentence? Open any you cannot.</p>
          <ul className="recap-list scroll">
            {recap.problems.map((p) => (
              <li key={`${p.site}:${p.id}`}>
                <a href={p.url} target="_blank" rel="noreferrer">
                  {p.title}
                </a>
                <span className="meta">
                  {siteName(p.site)}
                  {level(p) && ` · ${level(p)}`}
                  {p.tags.length > 0 && ` · ${p.tags.slice(0, 3).join(', ')}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }

  const visible = (['lc', 'cf'] as const).flatMap((site) =>
    recap.picks.filter((p) => p.site === site && !skipped.includes(p.key)).slice(0, PICKS_PER_SITE),
  );
  cards.push({
    key: 'next',
    accent: 'green',
    label: 'For next week',
    body: (
      <>
        <h1>Problems picked for you.</h1>
        {visible.length > 0 ? (
          <ul className="recap-list picks">
            {visible.map((p) => (
              <li key={p.key}>
                <a href={p.url} target="_blank" rel="noreferrer">
                  {p.title}
                </a>
                <span className="meta">
                  {siteName(p.site)}
                  {level(p) && ` · ${level(p)}`} · {p.why}
                </span>
                <button type="button" className="text-button" onClick={() => skip(p.key)}>
                  Already solved
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="recap-line">No picks this time. Press Update to look again.</p>
        )}
        {recap.grow.length > 0 && (
          <p className="recap-line grow">
            Topic to grow:{' '}
            {recap.grow.map((g, i) => (
              <span key={g.site}>
                {i > 0 && ' and '}
                <a href={g.url} target="_blank" rel="noreferrer">
                  {g.name}
                </a>{' '}
                on {siteName(g.site)} ({g.solved} solved)
              </span>
            ))}
            .
          </p>
        )}
      </>
    ),
  });

  cards.push({
    key: 'close',
    accent: 'ink',
    label: 'See you next week',
    body: (
      <>
        {recap.streak > 0 ? (
          <p className="recap-big">
            {recap.streak}
            <small> day streak</small>
          </p>
        ) : (
          <h1>A fresh streak starts with your next problem.</h1>
        )}
        <p className="recap-line">
          Best so far: {plural(recap.best, 'day')}.{' '}
          {recap.freezes > 0
            ? `${plural(recap.freezes, 'freeze')} ready if a day goes wrong.`
            : 'Keep a full week to earn a freeze.'}
        </p>
        <h1>{recap.streak > 0 && recap.daysMet >= 5 ? 'Keep the rhythm going.' : 'One problem tomorrow is enough to begin.'}</h1>
      </>
    ),
  });

  return cards;
}
