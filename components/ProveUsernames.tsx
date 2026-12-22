import { useEffect, useState, type ReactNode } from 'react';
import { SignedOut } from '@/lib/account';
import { checkProof, proofState, startProof, type Proof, type ProofState } from '@/lib/server-boards';

const LEETCODE_PROFILE = 'https://leetcode.com/profile/';
const CODEFORCES_PROBLEM = 'https://codeforces.com/problemset/problem/4/A';

/**
 * Proving that the usernames are yours, needed only for the global board.
 * GitHub is proven by signing in; LeetCode by a code in the profile summary;
 * Codeforces by one submission that does not compile. The same steps as the phone app.
 */
export function ProveUsernames() {
  const [state, setState] = useState<ProofState | null>(null);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void proofState().then(setState, () => undefined);
  }, []);

  async function act(work: () => Promise<void>) {
    setBusy(true);
    setStatus(null);
    try {
      await work();
    } catch (error) {
      if (!(error instanceof SignedOut)) setStatus({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  if (!state) return null;
  const proof = state.proof && Date.parse(state.proof.until) > Date.now() ? state.proof : null;
  const begin = (site: Proof['site']) =>
    act(async () => setState({ ...state, proof: await startProof(site) }));
  const check = () =>
    act(async () => {
      const result = await checkProof();
      setState(result.user);
      setStatus(result.proven ? { text: 'Proven. Thank you.' } : { text: result.problem ?? 'Not found yet.', error: true });
    });

  const checkButton = (
    <button className="btn solid" type="button" disabled={busy} onClick={() => void check()}>
      {busy ? 'Checking…' : 'Check'}
    </button>
  );

  return (
    <div className="proof">
      <span className="label">Prove your usernames</span>
      <p className="form-note">
        Needed only for the global board, so nobody can show someone else's work there. Your own streak and group
        boards work without it.
      </p>
      <ul className="proof-list">
        {state.github && (
          <Site name="GitHub" username={state.github} proven={state.proven.gh}>
            Proven by signing in with GitHub. If you signed in with another account, sign out and sign in with{' '}
            {state.github}, or set your GitHub username in Settings to the account you signed in with.
          </Site>
        )}
        {state.leetcode && (
          <Site name="LeetCode" username={state.leetcode} proven={state.proven.lc}>
            {proof?.site === 'lc' ? (
              <ol className="proof-steps">
                <li>
                  Copy this code: <code className="proof-code">{proof.code}</code>
                </li>
                <li>
                  Paste it into Summary on your{' '}
                  <a href={LEETCODE_PROFILE} target="_blank" rel="noreferrer">
                    LeetCode profile
                  </a>{' '}
                  and save. You can remove it afterwards.
                </li>
                <li>{checkButton}</li>
              </ol>
            ) : (
              <button className="btn" type="button" disabled={busy} onClick={() => void begin('lc')}>
                Prove LeetCode
              </button>
            )}
          </Site>
        )}
        {state.codeforces && (
          <Site name="Codeforces" username={state.codeforces} proven={state.proven.cf}>
            {proof?.site === 'cf' ? (
              <ol className="proof-steps">
                <li>
                  Signed in to Codeforces as {state.codeforces}, submit any text that does not compile, such as the
                  word "proof", to{' '}
                  <a href={CODEFORCES_PROBLEM} target="_blank" rel="noreferrer">
                    any problem
                  </a>
                  . It does not count against you.
                </li>
                <li>When it shows "Compilation error", check: {checkButton}</li>
              </ol>
            ) : (
              <button className="btn" type="button" disabled={busy} onClick={() => void begin('cf')}>
                Prove Codeforces
              </button>
            )}
          </Site>
        )}
      </ul>
      {proof && (
        <p className="form-note">
          The code works until {new Date(proof.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.
        </p>
      )}
      {status && (
        <p className={status.error ? 'form-note error' : 'form-note'} role="status">
          {status.text}
        </p>
      )}
    </div>
  );
}

function Site({ name, username, proven, children }: { name: string; username: string; proven: boolean; children: ReactNode }) {
  return (
    <li className="proof-site">
      <div className="proof-head">
        <strong>{name}</strong> <span className="mono">{username}</span>
        <span className={proven ? 'proof-mark proven' : 'proof-mark'}>{proven ? 'Proven' : 'Not proven'}</span>
      </div>
      {!proven && <div className="proof-body">{children}</div>}
    </li>
  );
}
