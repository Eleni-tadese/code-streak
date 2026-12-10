import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import {
  SITE_KEYS,
  SITE_NAMES,
  counts,
  goals,
  isConfigured,
  isDone,
  loadSnapshot,
  streak,
  type SiteKey,
  type Snapshot,
} from '@/lib/core';
import '@fontsource/crimson-pro/latin-600.css';
import '@fontsource/lato/latin-400.css';
import '@fontsource/lato/latin-700.css';
import './app.css';
import './popup.css';

function requestRefresh(): void {
  browser.runtime.sendMessage({ type: 'refresh' }).catch(() => {});
}

function openDashboard(): void {
  void browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
}

/** The toolbar popup: one glance tells you what is left today. Details live on the dashboard. */
export function Popup({ reminder = false }: { reminder?: boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    const load = () => void loadSnapshot().then(setSnapshot);
    load();
    browser.storage.onChanged.addListener(load);
    requestRefresh();
    return () => browser.storage.onChanged.removeListener(load);
  }, []);

  if (!snapshot) return null;
  const { settings, progress, history } = snapshot;

  if (!isConfigured(settings)) {
    return (
      <main className="popup">
        <span className="label">Code Streak</span>
        <h1>Set your daily goal</h1>
        <p className="sub">Add your LeetCode, Codeforces and GitHub usernames to start.</p>
        <button type="button" className="btn solid" onClick={openDashboard}>
          Set up →
        </button>
      </main>
    );
  }

  const links: Record<SiteKey, string> = {
    lc: 'https://leetcode.com/problemset/',
    cf: 'https://codeforces.com/problemset',
    gh: `https://github.com/${settings.github}`,
  };
  const errors: Record<SiteKey, string | undefined> = {
    lc: progress.lcError,
    cf: progress.cfError,
    gh: progress.ghError,
  };
  const goal = goals(settings);
  const count = counts(progress);
  const rows = SITE_KEYS.filter((key) => goal[key] > 0).map((key) => ({
    key,
    name: SITE_NAMES[key],
    link: links[key],
    error: errors[key],
    count: count[key],
    goal: goal[key],
  }));

  const done = isDone(progress, settings);
  const left = rows.reduce((sum, row) => sum + Math.max(row.goal - row.count, 0), 0);
  const next = rows.find((row) => row.count < row.goal);
  const days = streak(history);
  const dayCount = `${days} day${days === 1 ? '' : 's'}`;

  return (
    <main className="popup">
      <span className="label">{reminder ? 'Code Streak · Reminder' : 'Code Streak'}</span>
      <h1>{done ? 'Done for today' : `${left} left today`}</h1>
      <p className="sub">
        {done
          ? `Streak: ${dayCount}. See you tomorrow.`
          : days > 0
            ? `Streak: ${dayCount}. Keep it alive.`
            : 'Finish today to start your streak.'}
      </p>

      <div className="rows">
        {rows.map((row) => (
          <a
            key={row.key}
            className={`row ${row.key}`}
            href={row.link}
            target="_blank"
            rel="noreferrer"
            title={row.error ? `Could not check: ${row.error}` : `Open ${row.name}`}
          >
            <span className="name">{row.name}</span>
            <span
              className="segments"
              style={{ gridTemplateColumns: `repeat(${row.goal}, 1fr)` }}
            >
              {Array.from({ length: row.goal }, (_, i) => (
                <div key={i} className={i < row.count ? 'filled' : undefined} />
              ))}
            </span>
            <span className="count">
              {row.count}/{row.goal}
            </span>
          </a>
        ))}
      </div>

      {next ? (
        <a className="btn solid" href={next.link} target="_blank" rel="noreferrer">
          {next.key === 'gh' ? 'Open GitHub →' : `Solve on ${next.name} →`}
        </a>
      ) : (
        <button type="button" className="btn" onClick={openDashboard}>
          Open dashboard →
        </button>
      )}

      <footer className="popup-links">
        <button type="button" className="text-button" onClick={requestRefresh}>
          Check again
        </button>
        {next && (
          <button type="button" className="text-button" onClick={openDashboard}>
            Dashboard
          </button>
        )}
        {reminder && (
          <button type="button" className="text-button" onClick={() => window.close()}>
            Not now
          </button>
        )}
      </footer>
    </main>
  );
}
