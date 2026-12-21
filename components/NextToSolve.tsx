import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { SITE_NAMES, type Settings } from '@/lib/core';
import { PATHS, ROUNDS, isCounted, moveToEnd, nextTopic, topicName, type PathSite } from '@/lib/path';
import { currentPick, loadPath } from '@/lib/path-build';
import type { Pick } from '@/lib/recap';

type Loaded = Awaited<ReturnType<typeof loadPath>>;

function askForPath(): void {
  browser.runtime.sendMessage({ type: 'build-path' }).catch(() => {});
}

/** The stored suggestions, kept up to date while the page is open. */
export function usePath(settings: Settings | undefined): Loaded | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!settings) return;
    const load = () => void loadPath(settings).then(setLoaded);
    load();
    browser.storage.onChanged.addListener(load);
    return () => browser.storage.onChanged.removeListener(load);
  }, [settings?.leetcode, settings?.codeforces]);
  return loaded;
}

export function level(pick: Pick): string {
  return pick.difficulty ?? (pick.rating ? `rated ${pick.rating}` : '');
}

/** One unsolved problem per site, from a topic that follows the path or that the user chose. */
export function NextToSolve({ settings }: { settings: Settings }) {
  const loaded = usePath(settings);
  useEffect(askForPath, [settings.leetcode, settings.codeforces]);
  const sites = ([['lc', settings.leetcode], ['cf', settings.codeforces]] as const).filter(([, name]) => name);
  if (!loaded || !sites.length) return null;

  return (
    <section className="panel" aria-label="Next to solve">
      <header className="panel-head">
        <div>
          <span className="label">Next to solve</span>
          <h2>One unsolved problem at your level</h2>
        </div>
      </header>
      <div className="path-sites">
        {sites.map(([site, username]) => (
          <SiteNext key={site} site={site} username={username} loaded={loaded} />
        ))}
      </div>
      <p className="form-note">
        Topics go from basic to advanced, and move on after {ROUNDS[0]} solved problems in each. Problems
        far above your level are left out.
      </p>
    </section>
  );
}

function SiteNext({ site, username, loaded }: { site: PathSite; username: string; loaded: Loaded }) {
  const { path, choices, solved } = loaded;
  const part = path[site]?.username === username ? path[site] : undefined;
  const choice = choices[site] ?? '';
  const waiting = !part || part.choice !== choice;
  const error = path.errors?.[site];
  const pick = currentPick(loaded, site, username);
  const counts = part?.counts ?? {};
  const auto = nextTopic(site, counts);
  const topic = part?.topic ?? '';
  const count = counts[topic] ?? 0;
  const utcToday = new Date().toISOString().slice(0, 10);
  const daily =
    site === 'lc' && part && path.daily?.date === utcToday && !solved.has(path.daily.pick.key) && path.daily.pick.key !== pick?.key
      ? path.daily.pick
      : null;

  async function choose(id: string) {
    await browser.storage.local.set({ pathChoice: { ...choices, [site]: id } });
    askForPath();
  }

  async function another() {
    if (!pick) return;
    const latest = (await loadPath({ leetcode: username } as Settings)).path;
    const now = latest[site];
    if (now) await browser.storage.local.set({ path: { ...latest, [site]: { ...now, queue: moveToEnd(now.queue, pick.key) } } });
  }

  async function alreadySolved(key: string) {
    const { recapSkipped } = await browser.storage.local.get('recapSkipped');
    const marked = Array.isArray(recapSkipped) ? (recapSkipped as string[]) : [];
    await browser.storage.local.set({ recapSkipped: [...new Set([...marked, key])] });
    // When that was the last suggestion, new ones are read.
    askForPath();
  }

  return (
    <article className={`path-site ${site}`}>
      <div className="path-head">
        <span className="label">{SITE_NAMES[site]}</span>
        <label>
          <span className="label">Topic</span>
          <select value={choice} onChange={(event) => void choose(event.target.value)}>
            <option value="">{part ? `In order: ${topicName(site, auto.id)}` : 'In order'}</option>
            {PATHS[site].map(({ id, name }, i) => (
              <option key={id} value={id}>
                {i + 1}. {name}
                {part && isCounted(site, id) ? ` (${counts[id] ?? 0} solved)` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {pick ? (
        <>
          <a className="path-title" href={pick.url} target="_blank" rel="noreferrer">
            {pick.title}
          </a>
          <p className="path-meta">
            {topicName(site, topic)} · {level(pick)}
            {isCounted(site, topic) ? ` · ${count} solved in this topic` : ''}
          </p>
          <div className="path-actions">
            <a className="btn solid" href={pick.url} target="_blank" rel="noreferrer">
              Solve →
            </a>
            <button type="button" className="text-button" onClick={() => void another()}>
              Another one
            </button>
            {site === 'lc' && (
              <button type="button" className="text-button" onClick={() => void alreadySolved(pick.key)}>
                Already solved
              </button>
            )}
          </div>
        </>
      ) : (
        !error && (
          <p className="note">
            {waiting || part.queue.length > 0
              ? 'Looking for unsolved problems…'
              : 'No unsolved problem near your level in this topic. Choose another topic.'}
          </p>
        )
      )}
      {error && (
        <p className="note error" role="alert">
          Could not read {SITE_NAMES[site]}: {error}.{' '}
          <button type="button" className="text-button" onClick={askForPath}>
            Try again
          </button>
        </p>
      )}
      {daily && (
        <p className="path-meta">
          Today&apos;s LeetCode challenge:{' '}
          <a href={daily.url} target="_blank" rel="noreferrer">
            {daily.title}
          </a>{' '}
          ({daily.difficulty})
        </p>
      )}
    </article>
  );
}
