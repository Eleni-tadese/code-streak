import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { browser } from 'wxt/browser';
import {
  SITE_NAMES,
  clampMinutes,
  dayKey,
  describeLeft,
  excludedRepos,
  goals,
  isConfigured,
  loadSnapshot,
  saveSettings,
  type RepoWork,
  type Settings,
  type SiteKey,
  type Snapshot,
  type Solved,
} from '@/lib/core';
import { backupFileName, makeBackup, readBackup, restoreBackup } from '@/lib/backup';
import { cleanServer, loadAccount, signIn, signOut, type Account } from '@/lib/account';
import { RECAP_DAYS } from '@/lib/recap';
import { FREEZE_EVERY, MAX_FREEZES, type DayState, type Keep } from '@/lib/streak';
import { todayMessage, todayView, type TodayView } from '@/lib/view';
import { Consistency } from './Consistency';
import { Friends } from './Friends';
import { NextToSolve } from './NextToSolve';
import { ServerBoards } from './ServerBoards';
import '@fontsource/crimson-pro/latin-600.css';
import '@fontsource/lato/latin-400.css';
import '@fontsource/lato/latin-700.css';
import '@fontsource/source-code-pro/latin-400.css';
import './app.css';

/** A short label beside the headline, for days that are not ordinary. */
const STAMPS: Partial<Record<DayState, string>> = {
  done: 'Done today',
  repair: 'Repair today',
  rest: 'Rest day',
  comeback: 'Comeback day',
  urgent: 'Ends at midnight',
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function clock(time: number | Date): string {
  return new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function send(type: 'refresh' | 'test-alert'): void {
  browser.runtime.sendMessage({ type }).catch(() => {});
}

/** The full-page dashboard shown when the browser starts. */
export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [stale, setStale] = useState(false);

  // This page is read fresh from disk, but the background script only updates when the
  // extension is reloaded. If the two come from different builds, say so.
  useEffect(() => {
    browser.runtime
      .sendMessage({ type: 'build' })
      .then((build) => setStale(build !== __BUILD__))
      .catch(() => setStale(true));
  }, []);

  useEffect(() => {
    const load = () => void loadSnapshot().then(setSnapshot);
    load();
    browser.storage.onChanged.addListener(load);
    send('refresh');
    return () => browser.storage.onChanged.removeListener(load);
  }, []);

  if (!snapshot) return null;
  const { settings, progress, activity } = snapshot;
  const configured = isConfigured(settings);
  const goal = goals(settings);
  const now = new Date();
  const view = todayView(snapshot, now);
  // The same wording all day on this page; reminders rotate through the others.
  const headline = configured
    ? todayMessage(snapshot, view, now.getDate(), now)
    : { title: 'Set your daily goal.', body: 'Add your usernames below to start your streak.' };
  const stamp = STAMPS[view.state];
  const date = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <main className="app" data-mood={view.mood}>
      <div className="mood-band" aria-hidden="true" />
      {stale && (
        <p className="banner" role="alert">
          Code Streak was updated, but the browser is still running the old background part, so
          reminders and new data will not work yet.{' '}
          {import.meta.env.FIREFOX ? (
            <>
              Open <b>about:debugging#/runtime/this-firefox</b> and click Reload on Code Streak,
            </>
          ) : (
            <>
              Open <b>chrome://extensions</b> and click the reload icon on Code Streak,
            </>
          )}{' '}
          then open this page again.
        </p>
      )}
      <header className="head">
        <span className="brand">
          <img src="/icon/48.png" alt="" width={24} height={24} />
          <span className="label">Code Streak · {date}</span>
          {configured && (
            <a className="text-button week-link" href="/recap.html">
              Your week →
            </a>
          )}
        </span>
        <div className="title-row">
          <h1>{headline.title}</h1>
          {stamp && <span className="stamp">{stamp}</span>}
        </div>
        <p className="lede">{headline.body}</p>
      </header>

      {configured && (
        <>
          <section className="cards" aria-label="Daily progress">
            {goal.lc > 0 && (
              <SiteCard
                kind="lc"
                count={progress.lc.length}
                goal={goal.lc}
                error={progress.lcError}
                link="https://leetcode.com/problemset/"
              >
                <SolvedList solved={progress.lc} />
              </SiteCard>
            )}
            {goal.cf > 0 && (
              <SiteCard
                kind="cf"
                count={progress.cf.length}
                goal={goal.cf}
                error={progress.cfError}
                link="https://codeforces.com/problemset"
              >
                <SolvedList solved={progress.cf} />
              </SiteCard>
            )}
            {goal.gh > 0 && (
              <SiteCard
                kind="gh"
                count={progress.gh}
                goal={goal.gh}
                error={progress.ghError}
                link={`https://github.com/${settings.github}`}
              >
                <RepoList repos={progress.ghRepos} settings={settings} />
              </SiteCard>
            )}
            <StreakCard snapshot={snapshot} view={view} />
          </section>

          <NextToSolve settings={settings} />
          <Consistency activity={activity} settings={settings} />
          <Friends snapshot={snapshot} />
          <ServerBoards />
        </>
      )}

      <footer className="page-foot">
        {configured && (
          <p className="checked">
            Checked against your real public activity
            {progress.checkedAt ? (
              <>
                {' at '}
                <span className="mono">{clock(progress.checkedAt)}</span>
              </>
            ) : null}
            .{' '}
            <button type="button" className="text-button" onClick={() => send('refresh')}>
              Check again
            </button>
          </p>
        )}
        <SettingsForm settings={settings} open={!configured} />
      </footer>
    </main>
  );
}

function SiteCard(props: {
  kind: SiteKey;
  count: number;
  goal: number;
  error?: string;
  link: string;
  children: ReactNode;
}) {
  const { kind, count, goal, error, link, children } = props;
  const name = SITE_NAMES[kind];
  const left = goal - count;
  const action =
    kind === 'gh'
      ? 'Open GitHub →'
      : left > 0
        ? `Solve ${left} more →`
        : 'Practice more →';

  return (
    <article className={`card ${kind}`}>
      <div className="card-body">
        <header className="card-head">
          <span className="label">{name}</span>
          <span className="count">
            {count}/{goal}
          </span>
        </header>
        <div
          className="segments"
          style={{ gridTemplateColumns: `repeat(${goal}, 1fr)` }}
          role="progressbar"
          aria-valuenow={Math.min(count, goal)}
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-label={`${name} daily progress: ${count} of ${goal}`}
        >
          {Array.from({ length: goal }, (_, i) => (
            <div key={i} className={i < count ? 'filled' : undefined} />
          ))}
        </div>
        {error ? <p className="note error">Could not check: {error}</p> : children}
      </div>
      <a className="btn" href={link} target="_blank" rel="noreferrer">
        {action}
      </a>
    </article>
  );
}

function SolvedList({ solved }: { solved: Solved[] }) {
  if (solved.length === 0) {
    return <p className="note">Nothing accepted yet today. The first one is the hardest.</p>;
  }
  const sorted = [...solved].sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  return (
    <ul className="solved">
      {sorted.map((problem) => (
        <li key={problem.id}>
          <a href={problem.url} target="_blank" rel="noreferrer">
            {problem.title}
          </a>
          {problem.time ? <span className="mono">{clock(problem.time * 1000)}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** Repos pushed to today. Each can be left out of the goal, for example a repo of practice solutions. */
function RepoList({ repos, settings }: { repos: RepoWork[]; settings: Settings }) {
  async function toggle(repo: RepoWork) {
    const name = repo.repo.toLowerCase();
    const list = excludedRepos(settings.ghExclude);
    const next = repo.counted
      ? [...list, name]
      : list.filter((item) => item !== name && item !== name.split('/')[1]);
    await saveSettings({ ...settings, ghExclude: next.join(', ') });
    send('refresh');
  }

  if (repos.length === 0) {
    return <p className="note">No commits yet today. One small commit to a project counts.</p>;
  }
  return (
    <ul className="solved repos">
      {repos.map((repo) => (
        <li key={repo.repo} className={repo.counted ? undefined : 'left-out'}>
          <a href={`https://github.com/${repo.repo}`} target="_blank" rel="noreferrer" title={repo.repo}>
            {repo.repo.split('/')[1] ?? repo.repo}
          </a>
          <span className="mono">{repo.count}</span>
          <button type="button" className="text-button" onClick={() => toggle(repo)}>
            {repo.counted ? "Don't count" : 'Count'}
          </button>
        </li>
      ))}
    </ul>
  );
}

function StreakCard({ snapshot, view }: { snapshot: Snapshot; view: TodayView }) {
  const { settings, progress, history, book } = snapshot;
  const days = view.streak;
  const today = new Date().toLocaleDateString([], { weekday: 'long' });
  const left = describeLeft(progress, settings);

  const notes: Record<DayState, string> = {
    done: `${today} is locked in. Rest well and come back tomorrow.`,
    open: `Still open: ${left}. Finish them to lock in ${today}.`,
    urgent: `Still open: ${left}. The streak resets at midnight.`,
    start: `Do ${left} today and this becomes day one.`,
    repair: `You missed yesterday. Do ${view.repairLeft} more today and your streak comes back.`,
    comeback: 'Welcome back. Meet today\'s goal and a new streak starts.',
    rest: `${today} is a rest day. Your streak is safe.`,
    setup: '',
  };

  return (
    <article className={view.state === 'done' ? 'card streak met' : 'card streak'}>
      <div className="card-body">
        <header className="streak-head">
          <span className="label">Goal streak</span>
          <h2>
            {view.state === 'repair'
              ? `${view.atStake} day${view.atStake === 1 ? '' : 's'} at stake`
              : `${days} day${days === 1 ? '' : 's'} in a row`}
          </h2>
        </header>
        <p className="note">{notes[view.state]}</p>
        <dl className="streak-facts">
          <div>
            <dt>Best</dt>
            <dd className="mono">{view.best}</dd>
          </div>
          <div title={`A freeze covers one missed day. You earn one for every ${FREEZE_EVERY} days in a row, up to ${MAX_FREEZES}.`}>
            <dt>Freezes</dt>
            <dd className="freezes" aria-label={`${view.freezes} of ${MAX_FREEZES}`}>
              {Array.from({ length: MAX_FREEZES }, (_, i) => (
                <i key={i} className={i < view.freezes ? 'on' : undefined} />
              ))}
            </dd>
          </div>
        </dl>
      </div>
      <Week history={history} kept={book.kept} />
    </article>
  );
}

const KEPT_LABEL: Record<Keep, string> = {
  freeze: 'Kept by a freeze',
  rest: 'Rest day',
  repair: 'Repaired',
};

/**
 * The last seven days, oldest first: filled for each day the goal was met,
 * outlined in a different way for days a freeze, rest or repair kept alive.
 */
function Week({ history, kept }: { history: Record<string, boolean>; kept: Record<string, Keep> }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - i));
    return date;
  });

  return (
    <div className="week" aria-label="Last 7 days">
      {days.map((date, i) => {
        const met = Boolean(history[dayKey(date)]);
        const why = kept[dayKey(date)];
        const isToday = i === 6;
        const classes = ['day', met && 'met', !met && why && `kept ${why}`, isToday && 'today']
          .filter(Boolean)
          .join(' ');
        const name = date.toLocaleDateString([], { weekday: 'long' });
        const status = met
          ? 'Goal met'
          : why
            ? KEPT_LABEL[why]
            : isToday
              ? 'In progress'
              : 'Goal not met';
        return (
          <div key={i} className={classes}>
            <i title={`${name}${isToday ? ' (Today)' : ''}: ${status}`} />
            <span className="label">{date.toLocaleDateString([], { weekday: 'narrow' })}</span>
          </div>
        );
      })}
    </div>
  );
}

function SettingsForm({ settings, open }: { settings: Settings; open: boolean }) {
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);

  // The GitHub card can change the leave-out list while this form is open.
  useEffect(() => {
    setDraft((current) => ({ ...current, ghExclude: settings.ghExclude }));
  }, [settings.ghExclude]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const goal = (value: number) => Math.max(1, value || 1);
    await saveSettings({
      ...draft,
      leetcode: draft.leetcode.trim(),
      codeforces: draft.codeforces.trim(),
      github: draft.github.trim(),
      lcGoal: goal(draft.lcGoal),
      cfGoal: goal(draft.cfGoal),
      ghGoal: goal(draft.ghGoal),
      remindMinutes: clampMinutes(draft.remindMinutes),
    });
    send('refresh');
    setSaved(true);
  }

  const change = (patch: Partial<Settings>) => {
    setDraft({ ...draft, ...patch });
    setSaved(false);
  };

  const account = (label: string, key: 'leetcode' | 'codeforces' | 'github') => (
    <label>
      <span className="label">{label}</span>
      <input type="text" value={draft[key]} onChange={(e) => change({ [key]: e.target.value })} />
    </label>
  );
  const target = (label: string, key: 'lcGoal' | 'cfGoal' | 'ghGoal') => (
    <label>
      <span className="label">{label}</span>
      <input
        type="number"
        min={1}
        max={20}
        value={draft[key]}
        onChange={(e) => change({ [key]: Number(e.target.value) })}
      />
    </label>
  );

  return (
    <details className="settings" open={open}>
      <summary>
        <span>{open ? 'Set up your daily goal' : 'Settings'}</span>
        <span className="hint">Accounts, daily goals &amp; reminders</span>
      </summary>
      <form onSubmit={submit}>
        {account('LeetCode username', 'leetcode')}
        {target('LeetCode problems per day', 'lcGoal')}
        {account('Codeforces handle', 'codeforces')}
        {target('Codeforces problems per day', 'cfGoal')}
        {account('GitHub username', 'github')}
        {target('GitHub commits per day', 'ghGoal')}
        <label className="wide">
          <span className="label">GitHub repos to leave out of the goal</span>
          <input
            type="text"
            placeholder="for example your solutions repo, comma separated"
            value={draft.ghExclude}
            onChange={(e) => change({ ghExclude: e.target.value })}
          />
        </label>
        <p className="form-note">Leave a username empty to leave that site out of your goal.</p>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.remind}
            onChange={(e) => change({ remind: e.target.checked })}
          />
          <span>
            Remind me every{' '}
            <input
              type="number"
              className="inline"
              min={5}
              max={240}
              step={5}
              value={draft.remindMinutes}
              aria-label="Minutes between reminders"
              onChange={(e) => change({ remindMinutes: Number(e.target.value) })}
            />{' '}
            minutes until today's goal is done
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.window}
            onChange={(e) => change({ window: e.target.checked })}
          />
          Open a small reminder window in front of the browser
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.sound}
            onChange={(e) => change({ sound: e.target.checked })}
          />
          Play a sound with each reminder
        </label>
        <fieldset className="wide choice">
          <legend className="label">Rest days: no goal, and the streak stays safe</legend>
          <div className="rest-days">
            {WEEKDAYS.map((name, day) => (
              <label key={name} className="check">
                <input
                  type="checkbox"
                  checked={draft.restDays.includes(day)}
                  onChange={(e) =>
                    change({
                      restDays: e.target.checked
                        ? [...draft.restDays, day].sort()
                        : draft.restDays.filter((d) => d !== day),
                    })
                  }
                />
                {name.slice(0, 3)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="wide choice">
          <legend className="label">Weekly recap opens on</legend>
          <div className="rest-days">
            {RECAP_DAYS.map((option) => (
              <label key={option.value} className="check">
                <input
                  type="radio"
                  name="recapDay"
                  checked={draft.recapDay === option.value}
                  onChange={() => change({ recapDay: option.value })}
                />
                {option.label} evening
              </label>
            ))}
          </div>
        </fieldset>
        <p className="form-note">
          Code Streak reads only your public profiles, using these usernames. It never asks for a
          password, and everything it stores stays in this browser, unless you choose to sign in to a
          server below.
        </p>
        <div className="form-actions">
          <button className="btn solid" type="submit">
            Save
          </button>
          <button className="btn" type="button" onClick={() => send('test-alert')}>
            Test reminder
          </button>
          {saved && <span className="saved">Saved</span>}
        </div>
      </form>
      <BackupRow />
      <AccountRow />
    </details>
  );
}

/**
 * Optional sign-in to the Code Streak server, for the phone app and the boards.
 * Without it the extension talks to no server.
 */
function AccountRow() {
  const [account, setAccount] = useState<Account | null>(null);
  const [server, setServer] = useState('https://');
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadAccount().then((saved) => {
      setAccount(saved);
      if (saved) setServer(saved.server);
    });
    // The background script updates the account after each sync.
    const listener = (changes: Record<string, { newValue?: unknown }>) => {
      if (changes.account) setAccount((changes.account.newValue as Account | undefined) ?? null);
    };
    browser.storage.local.onChanged.addListener(listener);
    return () => browser.storage.local.onChanged.removeListener(listener);
  }, []);

  async function syncNow(): Promise<Account | null> {
    return (await browser.runtime.sendMessage({ type: 'sync-account', force: true })) as Account | null;
  }

  async function start() {
    const address = cleanServer(server);
    if (!address) return setStatus({ text: 'The server address should look like https://code-streak.example.workers.dev', error: true });
    setBusy(true);
    setStatus(null);
    try {
      setAccount(await signIn(address));
      setStatus({ text: 'Signed in. Sending your settings and streak…' });
      const synced = await syncNow();
      setStatus(synced?.problem ? { text: synced.problem, error: true } : { text: 'Signed in and synced.' });
    } catch (error) {
      setStatus({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function sync() {
    setBusy(true);
    const synced = await syncNow().catch(() => null);
    setBusy(false);
    if (!synced) return setStatus({ text: 'Signed out. Sign in again to sync.', error: true });
    setStatus(synced.problem ? { text: synced.problem, error: true } : { text: 'Synced.' });
  }

  async function leave() {
    setBusy(true);
    await signOut();
    setAccount(null);
    setBusy(false);
    setStatus({ text: 'Signed out. Code Streak talks to no server now.' });
  }

  return (
    <div className="backup account-row">
      <span className="label">Phone and boards (optional)</span>
      {account ? (
        <>
          <p className="form-note">
            Signed in as <strong>{account.login}</strong> on {new URL(account.server).host}. Your usernames, goals,
            rest days and goal-met days are sent there, so the phone app and group boards show the same streak.
            {account.syncedAt ? ` Last synced at ${new Date(account.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : ''}
          </p>
          {account.problem && <p className="form-note error-note">{account.problem}</p>}
          <div className="form-actions">
            <button className="btn" type="button" disabled={busy} onClick={() => void sync()}>
              Sync now
            </button>
            <button className="btn" type="button" disabled={busy} onClick={() => void leave()}>
              Sign out
            </button>
            {status && (
              <span className={status.error ? 'saved error' : 'saved'} role="status">
                {status.text}
              </span>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="form-note">
            Sign in to a Code Streak server to get reminders on your phone and join group boards. The browser will
            ask for two permissions first: the GitHub sign-in window and this server address. GitHub shares only
            your username and account number.
          </p>
          <label className="wide">
            <span className="label">Server address</span>
            <input type="url" value={server} onChange={(e) => setServer(e.target.value)} placeholder="https://code-streak.example.workers.dev" />
          </label>
          <div className="form-actions">
            <button className="btn solid" type="button" disabled={busy} onClick={() => void start()}>
              {busy ? 'Signing in…' : 'Sign in with GitHub'}
            </button>
            {status && (
              <span className={status.error ? 'saved error' : 'saved'} role="status">
                {status.text}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Saves settings, goal-met days and friends to a file, and restores them from one. */
function BackupRow() {
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);

  async function save() {
    const blob = new Blob([JSON.stringify(await makeBackup(), null, 2)], {
      type: 'application/json',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = backupFileName();
    link.click();
    URL.revokeObjectURL(link.href);
    setStatus({ text: 'Backup saved to your downloads.' });
  }

  async function restore(file: File | undefined) {
    if (!file) return;
    try {
      const days = await restoreBackup(readBackup(await file.text()));
      setStatus({ text: `Restored, with ${days} goal-met day${days === 1 ? '' : 's'}.` });
      send('refresh');
      // The settings form above still shows the old values; reload to show the restored ones.
      setTimeout(() => location.reload(), 1200);
    } catch (error) {
      setStatus({ text: (error as Error).message, error: true });
    }
  }

  return (
    <div className="backup">
      <span className="label">Backup</span>
      <p className="form-note">
        Uninstalling removes your streak history. Save a backup file to keep it; it holds your
        usernames, goals, goal-met days and friends, and stays on your computer.
      </p>
      <div className="form-actions">
        <button className="btn" type="button" onClick={save}>
          Save a backup
        </button>
        <label className="btn file-button">
          Restore from a backup
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              void restore(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {status && (
          <span className={status.error ? 'saved error' : 'saved'} role="status">
            {status.text}
          </span>
        )}
      </div>
    </div>
  );
}
