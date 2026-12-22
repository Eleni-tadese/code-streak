import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { browser } from 'wxt/browser';
import { loadAccount, SignedOut, type Account } from '@/lib/account';
import type { Board } from '@/lib/board';
import { SITE_KEYS, SITE_NAMES } from '@/lib/core';
import {
  boardSettings,
  createGroup,
  globalBoard,
  groupBoard,
  joinGroup,
  leaveGroup,
  listGroups,
  saveBoardSettings,
  showCode,
  type BoardSettings,
  type Group,
  type ServerBoard,
} from '@/lib/server-boards';
import { ProveUsernames } from './ProveUsernames';
import { WeekStrip } from './WeekStrip';

const GLOBAL = 'global';

/**
 * Group boards and the global board from the Code Streak server. Shown only
 * while signed in (Settings, "Phone and boards"); the same boards as the phone app.
 */
export function ServerBoards() {
  const [account, setAccount] = useState<Account | null>(null);

  useEffect(() => {
    void loadAccount().then(setAccount);
    const listener = (changes: Record<string, { newValue?: unknown }>) => {
      if (changes.account) setAccount((changes.account.newValue as Account | undefined) ?? null);
    };
    browser.storage.local.onChanged.addListener(listener);
    return () => browser.storage.local.onChanged.removeListener(listener);
  }, []);

  // Keyed by session, so signing in again starts fresh.
  return account ? <BoardsPanel key={account.token} /> : null;
}

function BoardsPanel() {
  const [groups, setGroups] = useState<Group[] | null>(null);
  // '' until the first load: then the first group, or the global board if there is none.
  const [picked, setPicked] = useState('');
  const [board, setBoard] = useState<Board>('week');
  const [answer, setAnswer] = useState<ServerBoard | null>(null);
  const [mine, setMine] = useState<BoardSettings | null>(null);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [newName, setNewName] = useState('');
  // Only the newest load may show its answer, so a slow one cannot undo a later tab switch.
  const latest = useRef(0);

  const failed = (error: unknown) => {
    if (error instanceof SignedOut) return; // the account listener hides the panel
    setStatus({ text: (error as Error).message, error: true });
  };

  const load = useCallback(async () => {
    const mineNow = ++latest.current;
    setBusy(true);
    try {
      const list = await listGroups();
      if (mineNow !== latest.current) return;
      setGroups(list);
      const target = picked === GLOBAL || list.some((g) => g.id === picked) ? picked : (list[0]?.id ?? GLOBAL);
      if (target !== picked) setPicked(target);
      const shown = target === GLOBAL ? await globalBoard(board) : await groupBoard(target, board);
      if (mineNow === latest.current) setAnswer(shown);
    } catch (error) {
      if (mineNow === latest.current) failed(error);
    } finally {
      if (mineNow === latest.current) setBusy(false);
    }
  }, [picked, board]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void boardSettings().then(setMine, failed);
  }, []);

  async function act(work: () => Promise<unknown>, done: string, then?: (result: unknown) => void) {
    setStatus(null);
    try {
      const result = await work();
      then?.(result);
      setStatus({ text: done });
      await load();
    } catch (error) {
      failed(error);
    }
  }

  const group = groups?.find((g) => g.id === picked) ?? null;

  function join(event: FormEvent) {
    event.preventDefault();
    void act(() => joinGroup(code), 'Joined.', (joined) => {
      setCode('');
      setPicked((joined as Group).id);
    });
  }

  function start(event: FormEvent) {
    event.preventDefault();
    void act(() => createGroup(newName), 'Group made. Share its invite code.', (made) => {
      setNewName('');
      setPicked((made as Group).id);
    });
  }

  function leave() {
    if (!group) return;
    const last = group.members === 1 ? ' You are the last member, so the group is deleted.' : '';
    if (!confirm(`Leave ${group.name}?${last}`)) return;
    void act(() => leaveGroup(group.id), `You left ${group.name}.`);
  }

  async function copyCode() {
    if (!group) return;
    await navigator.clipboard.writeText(group.code).catch(() => undefined);
    setStatus({ text: `Invite code ${showCode(group.code)} copied.` });
  }

  function saveMine(next: BoardSettings) {
    setMine(next);
    void act(() => saveBoardSettings(next.boardName.trim(), next.onGlobal), 'Saved.');
  }

  return (
    <section className="panel" aria-label="Group boards">
      <header className="panel-head">
        <div>
          <span className="label">Boards</span>
          <h2>{picked === GLOBAL ? 'Everyone on the global board' : (group?.name ?? 'Your groups')}</h2>
        </div>
        <div className="board-actions">
          <div className="board-switch" role="group" aria-label="Order the board by">
            <button type="button" aria-pressed={board === 'week'} onClick={() => setBoard('week')}>
              This week
            </button>
            <button type="button" aria-pressed={board === 'today'} onClick={() => setBoard('today')}>
              Today
            </button>
          </div>
          <button type="button" className="text-button" disabled={busy} onClick={() => void load()}>
            {busy ? 'Loading…' : 'Load again'}
          </button>
        </div>
      </header>

      <div className="board-tabs board-switch" role="group" aria-label="Board">
        {(groups ?? []).map((g) => (
          <button key={g.id} type="button" aria-pressed={picked === g.id} onClick={() => setPicked(g.id)}>
            {g.name}
          </button>
        ))}
        <button type="button" aria-pressed={picked === GLOBAL} onClick={() => setPicked(GLOBAL)}>
          Global
        </button>
      </div>

      {answer?.line && <p className="chase">{answer.line}</p>}
      {picked === GLOBAL && answer && !answer.onBoard && (
        <p className="note">
          {answer.needsProof
            ? 'You turned the global board on. Prove your usernames below to appear here.'
            : 'You are not on the global board. Turn it on below to appear here.'}
        </p>
      )}
      {answer && answer.rows.length === 0 && <p className="note">Nobody is on this board yet.</p>}

      {answer && answer.rows.length > 0 && (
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
              </tr>
            </thead>
            <tbody>
              {answer.rows.map((row) => (
                <tr key={row.id} className={row.you ? 'you' : undefined}>
                  <td className={`num mono place${row.place === 1 ? ' first' : ''}`}>{row.place}</td>
                  <th scope="row">
                    {row.name}
                    {row.you ? ' (you)' : ''}
                    {row.done && <i className="met-mark" title="Today's goal met" />}
                  </th>
                  {SITE_KEYS.map((key) => (
                    <td key={key} className="num mono" title={row[key] === null ? `No ${SITE_NAMES[key]} username` : undefined}>
                      {row[key] === null ? '–' : row[key]}
                    </td>
                  ))}
                  <td className="num total">{row.total}</td>
                  <td>
                    <WeekStrip week={row.week} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {group && (
        <div className="group-info">
          <span className="form-note">
            {group.members} {group.members === 1 ? 'member' : 'members'}. Anyone with the invite code can join:{' '}
            <span className="mono invite-code">{showCode(group.code)}</span>
          </span>
          <button type="button" className="btn" onClick={() => void copyCode()}>
            Copy code
          </button>
          <button type="button" className="text-button" onClick={leave}>
            Leave group
          </button>
        </div>
      )}

      <div className="board-forms">
        <form className="friend-form" onSubmit={join}>
          <label>
            <span className="label">Invite code</span>
            <input type="text" value={code} maxLength={14} placeholder="ABCDE-FGH23" onChange={(e) => setCode(e.target.value)} />
          </label>
          <button className="btn" type="submit">
            Join group
          </button>
        </form>
        <form className="friend-form" onSubmit={start}>
          <label>
            <span className="label">New group name</span>
            <input type="text" value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} />
          </label>
          <button className="btn" type="submit">
            Start a group
          </button>
        </form>
        {mine && (
          <form
            className="friend-form"
            onSubmit={(event) => {
              event.preventDefault();
              saveMine(mine);
            }}
          >
            <label>
              <span className="label">Name on boards</span>
              <input
                type="text"
                value={mine.boardName}
                maxLength={30}
                placeholder={mine.username}
                onChange={(e) => setMine({ ...mine, boardName: e.target.value })}
              />
            </label>
            <button className="btn" type="submit">
              Save name
            </button>
          </form>
        )}
        {mine && (
          <label className="check global-check">
            <input type="checkbox" checked={mine.onGlobal} onChange={(e) => saveMine({ ...mine, onGlobal: e.target.checked })} />
            Show me on the global board
          </label>
        )}
      </div>
      <p className={status?.error ? 'form-note error' : 'form-note'} role="status">
        {status?.text ??
          'Group boards show you only to people in the group. The global board is off unless you turn it on.'}
      </p>
      <ProveUsernames />
    </section>
  );
}
