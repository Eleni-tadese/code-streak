import { useEffect, useState, type FormEvent } from 'react';
import { browser } from 'wxt/browser';
import { SITE_KEYS, SITE_NAMES, counts, type SiteKey, type Snapshot } from '@/lib/core';
import {
  MAX_FRIENDS,
  activeWeek,
  chaseLine,
  lastWeek,
  rankBoard,
  type Board,
  loadFriends,
  saveFriends,
  validUsername,
  type Friend,
  type FriendToday,
  type FriendsToday,
} from '@/lib/friends';

const EMPTY = { name: '', leetcode: '', codeforces: '', github: '' };

const FIELDS: Record<SiteKey, 'leetcode' | 'codeforces' | 'github'> = {
  lc: 'leetcode',
  cf: 'codeforces',
  gh: 'github',
};

function check(force: boolean): void {
  browser.runtime.sendMessage({ type: 'refresh-friends', force }).catch(() => {});
}

interface Row {
  id: string;
  name: string;
  you: boolean;
  /** One cell per site: a number, or a mark with an explanation. */
  cells: Record<SiteKey, { text: string; title?: string; value: number }>;
  total: number;
  /** The last 7 days with any activity, oldest first; missing while unknown. */
  week?: boolean[];
}

/** Seven small squares, filled for each day with activity on any site. */
export function WeekStrip({ week }: { week?: boolean[] }) {
  if (!week) {
    return (
      <span className="mini-week unknown" title="Not known until every site can be read">
        ?
      </span>
    );
  }
  const days = lastWeek();
  const active = week.filter(Boolean).length;
  return (
    <span className="mini-week" title={`Active on ${active} of the last 7 days`}>
      {week.map((on, i) => {
        const name = new Date(`${days[i]}T12:00`).toLocaleDateString([], { weekday: 'long' });
        return <i key={i} className={on ? 'on' : undefined} title={`${name}: ${on ? 'active' : 'no activity'}`} />;
      })}
      <span className="mono">{active}/7</span>
    </span>
  );
}

function friendRow(friend: Friend, today: FriendToday | undefined): Row {
  const cells = {} as Row['cells'];
  for (const key of SITE_KEYS) {
    const site = SITE_NAMES[key];
    if (!friend[FIELDS[key]]) cells[key] = { text: '–', title: `No ${site} username`, value: 0 };
    else if (!today) cells[key] = { text: '…', title: 'Checking', value: 0 };
    else if (today.errors[key]) {
      cells[key] = { text: '?', title: `Could not check: ${today.errors[key]}`, value: 0 };
    } else cells[key] = { text: String(today[key] ?? 0), value: today[key] ?? 0 };
  }
  const total = SITE_KEYS.reduce((sum, key) => sum + cells[key].value, 0);
  return { id: friend.id, name: friend.name, you: false, cells, total, week: today?.week };
}

/**
 * Today's numbers for the user and their friends, most active first.
 * Friends are added by username and read from the same public pages as the user's own activity.
 */
export function Friends({ snapshot }: { snapshot: Snapshot }) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [today, setToday] = useState<FriendsToday | null>(null);
  const [draft, setDraft] = useState(EMPTY);
  const [problem, setProblem] = useState('');
  const [board, setBoard] = useState<Board>('week');

  useEffect(() => {
    const load = () =>
      void loadFriends().then((loaded) => {
        setFriends(loaded.friends);
        setToday(loaded.today);
      });
    load();
    browser.storage.onChanged.addListener(load);
    check(false);
    return () => browser.storage.onChanged.removeListener(load);
  }, []);

  if (!today) return null;

  const mine = counts(snapshot.progress);
  const you: Row = {
    id: 'you',
    name: 'You',
    you: true,
    cells: {
      lc: { text: snapshot.settings.leetcode ? String(mine.lc) : '–', value: mine.lc },
      cf: { text: snapshot.settings.codeforces ? String(mine.cf) : '–', value: mine.cf },
      gh: { text: snapshot.settings.github ? String(mine.gh) : '–', value: mine.gh },
    },
    total: mine.lc + mine.cf + mine.gh,
    week: activeWeek([snapshot.activity.lc, snapshot.activity.cf, snapshot.activity.gh]),
  };
  const rows = rankBoard([you, ...friends.map((friend) => friendRow(friend, today.rows[friend.id]))], board);
  const line = chaseLine(rows, board);

  async function add(event: FormEvent) {
    event.preventDefault();
    const next = {
      name: draft.name.trim(),
      leetcode: draft.leetcode.trim(),
      codeforces: draft.codeforces.trim(),
      github: draft.github.trim(),
    };
    const given = [next.leetcode, next.codeforces, next.github].filter(Boolean);
    if (!next.name) return setProblem('Give your friend a name.');
    if (given.length === 0) return setProblem('Add at least one username.');
    if (!given.every(validUsername)) {
      return setProblem('A username can only have letters, digits, dots, dashes and underscores.');
    }
    if (friends.length >= MAX_FRIENDS) return setProblem(`You can add up to ${MAX_FRIENDS} friends.`);

    await saveFriends([...friends, { id: crypto.randomUUID(), ...next }]);
    setDraft(EMPTY);
    setProblem('');
    check(false);
  }

  async function remove(id: string) {
    await saveFriends(friends.filter((friend) => friend.id !== id));
    check(false);
  }

  const field = (label: string, key: keyof typeof EMPTY) => (
    <label>
      <span className="label">{label}</span>
      <input
        type="text"
        value={draft[key]}
        maxLength={40}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      />
    </label>
  );

  return (
    <section className="panel" aria-label="Friends today">
      <header className="panel-head">
        <div>
          <span className="label">Friends</span>
          <h2>{board === 'week' ? 'Most consistent this week' : 'Today, side by side'}</h2>
        </div>
        {friends.length > 0 && (
          <div className="board-actions">
            <div className="board-switch" role="group" aria-label="Order the board by">
              <button type="button" aria-pressed={board === 'week'} onClick={() => setBoard('week')}>
                This week
              </button>
              <button type="button" aria-pressed={board === 'today'} onClick={() => setBoard('today')}>
                Today
              </button>
            </div>
            <button type="button" className="text-button" onClick={() => check(true)}>
              Check friends again
            </button>
          </div>
        )}
      </header>
      {friends.length > 0 && line && <p className="chase">{line}</p>}

      {friends.length === 0 ? (
        <p className="note">
          Add a friend by username to see their day next to yours. Practising is easier when
          someone else is showing up too.
        </p>
      ) : (
        <div className="friends-scroll">
          <table className="friends">
            <thead>
              <tr>
                <th scope="col" className="num">
                  #
                </th>
                <th scope="col">Name</th>
                {SITE_KEYS.map((key) => (
                  <th key={key} scope="col" className="num">
                    {SITE_NAMES[key]}
                  </th>
                ))}
                <th scope="col" className="num">
                  Total
                </th>
                <th scope="col">Last 7 days</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className={row.you ? 'you' : undefined}>
                  <td className={`num mono place${row.place === 1 ? ' first' : ''}`}>{row.place}</td>
                  <th scope="row">{row.name}</th>
                  {SITE_KEYS.map((key) => (
                    <td key={key} className="num mono" title={row.cells[key].title}>
                      {row.cells[key].text}
                    </td>
                  ))}
                  <td className="num total">{row.total}</td>
                  <td>
                    <WeekStrip week={row.week} />
                  </td>
                  <td className="num">
                    {!row.you && (
                      <button
                        type="button"
                        className="text-button"
                        aria-label={`Remove ${row.name}`}
                        onClick={() => remove(row.id)}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form className="friend-form" onSubmit={add}>
        {field('Friend’s name', 'name')}
        {field('LeetCode username', 'leetcode')}
        {field('Codeforces handle', 'codeforces')}
        {field('GitHub username', 'github')}
        <button className="btn" type="submit">
          Add friend
        </button>
        <p className={problem ? 'form-note error' : 'form-note'}>
          {problem ||
            'Only public activity is read, and the list stays in this browser. A friend’s GitHub number counts commits in all their public repos.'}
        </p>
      </form>
    </section>
  );
}
