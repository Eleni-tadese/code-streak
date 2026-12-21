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
  type SiteKey,
  type Snapshot,
} from '@/lib/core';
import { currentPick } from '@/lib/path-build';
import { todayMessage, todayView } from '@/lib/view';
import { level, usePath } from './NextToSolve';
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

  const path = usePath(snapshot?.settings);

  if (!snapshot) return null;
  const { settings, progress } = snapshot;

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
  const next = done ? undefined : rows.find((row) => row.count < row.goal);
  const site = next?.key;
  const pick =
    path && (site === 'lc' || site === 'cf')
      ? currentPick(path, site, site === 'lc' ? settings.leetcode : settings.codeforces)
      : null;
  const now = new Date();
  const view = todayView(snapshot, now);
  const words = todayMessage(snapshot, view, now.getDate(), now);
  const days = view.streak;
  const dayCount = `${days} day${days === 1 ? '' : 's'}`;

  const headings: Record<string, string> = {
    done: 'Done for today',
    rest: 'Rest day',
    comeback: 'Welcome back',
    repair: 'Repair your streak',
    urgent: `${left} left before midnight`,
  };

  return (
    <main className="popup" data-mood={view.mood}>
      <span className="label">{reminder ? 'Code Streak · Reminder' : 'Code Streak'}</span>
      <h1>{headings[view.state] ?? `${left} left today`}</h1>
      <p className="sub">
        {words.body}
      </p>
      <p className="streak-line mono">
        {view.state === 'repair' ? `${view.atStake} days at stake` : `Streak ${dayCount}`} · best{' '}
        {view.best}
        {view.freezes > 0 ? ` · ${view.freezes} freeze${view.freezes === 1 ? '' : 's'}` : ''}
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

      {pick && (
        <p className="next-problem">
          {pick.title} <span>· {pick.why}, {level(pick)}</span>
        </p>
      )}
      {next ? (
        <a className="btn solid" href={pick?.url ?? next.link} target="_blank" rel="noreferrer">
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
        {!reminder && (
          <button
            type="button"
            className="text-button"
            onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/recap.html') })}
          >
            Your week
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
