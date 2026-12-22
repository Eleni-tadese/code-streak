/**
 * Proving that the usernames are yours, needed only for the global board.
 * GitHub is proven by signing in; LeetCode by a code in the profile summary;
 * Codeforces by one submission that does not compile.
 */
import { useState, type ReactNode } from 'react';
import { Linking, Share, StyleSheet, Text, View } from 'react-native';
import { SignedOut, checkProof, startProof, type Me, type Proof, type Session } from './api';
import { colors, fonts } from './theme';
import { Button, Section, ui } from './ui';

const LEETCODE_PROFILE = 'https://leetcode.com/profile/';
const CODEFORCES_PROBLEM = 'https://codeforces.com/problemset/problem/4/A';

export function ProveUsernames({
  session,
  me,
  edited,
  onChange,
  onSignedOut,
}: {
  session: Session;
  me: Me;
  /** True while usernames on this screen differ from the saved ones. */
  edited: boolean;
  onChange: (me: Me) => void;
  onSignedOut: () => void;
}) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const proof = me.proof && Date.parse(me.proof.until) > Date.now() ? me.proof : null;

  async function act(work: () => Promise<void>) {
    setBusy(true);
    setStatus('');
    try {
      await work();
    } catch (e) {
      if (e instanceof SignedOut) onSignedOut();
      else setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const start = (site: Proof['site']) =>
    act(async () => {
      const { proof: next } = await startProof(session, site);
      onChange({ ...me, proof: next });
    });

  const check = () =>
    act(async () => {
      const result = await checkProof(session);
      onChange(result.user);
      setStatus(result.proven ? 'Proven. Thank you.' : (result.problem ?? 'Not found yet.'));
    });

  return (
    <Section title="Prove your usernames">
      <Text style={ui.small}>
        Needed only for the global board, so nobody can show someone else's work there. Your own streak works
        without it.
      </Text>
      {edited ? <Text style={ui.small}>Save your new usernames first, then prove them.</Text> : null}

      {me.github ? (
        <SiteLine name="GitHub" username={me.github} proven={me.proven.gh}>
          <Text style={ui.small}>
            Proven by signing in with GitHub. If you signed in with another account, sign out and sign in with{' '}
            {me.github}, or change the GitHub username to the account you signed in with.
          </Text>
        </SiteLine>
      ) : null}

      {me.leetcode ? (
        <SiteLine name="LeetCode" username={me.leetcode} proven={me.proven.lc}>
          {proof?.site === 'lc' ? (
            <View style={styles.steps}>
              <Text style={ui.small}>1. Copy this code:</Text>
              <Text selectable style={styles.code}>
                {proof.code}
              </Text>
              <Button title="Copy or share the code" quiet onPress={() => void Share.share({ message: proof.code })} />
              <Text style={ui.small}>2. On LeetCode, open your profile, paste it into Summary, and save.</Text>
              <Button title="Open LeetCode profile" quiet onPress={() => void Linking.openURL(LEETCODE_PROFILE)} />
              <Text style={ui.small}>3. Come back and tap Check. You can remove the code afterwards.</Text>
              <Button title={busy ? 'Checking…' : 'Check'} busy={busy} onPress={() => void check()} />
            </View>
          ) : (
            <Button title="Prove LeetCode" quiet busy={busy || edited} onPress={() => void start('lc')} />
          )}
        </SiteLine>
      ) : null}

      {me.codeforces ? (
        <SiteLine name="Codeforces" username={me.codeforces} proven={me.proven.cf}>
          {proof?.site === 'cf' ? (
            <View style={styles.steps}>
              <Text style={ui.small}>
                1. Signed in to Codeforces as {me.codeforces}, submit any text that does not compile, for example
                the word "proof", to any problem. It does not count against you.
              </Text>
              <Button title="Open a Codeforces problem" quiet onPress={() => void Linking.openURL(CODEFORCES_PROBLEM)} />
              <Text style={ui.small}>2. When it shows "Compilation error", come back and tap Check.</Text>
              <Button title={busy ? 'Checking…' : 'Check'} busy={busy} onPress={() => void check()} />
            </View>
          ) : (
            <Button title="Prove Codeforces" quiet busy={busy || edited} onPress={() => void start('cf')} />
          )}
        </SiteLine>
      ) : null}

      {proof ? (
        <Text style={ui.small}>
          The code works until {new Date(proof.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.
        </Text>
      ) : null}
      {status ? <Text style={ui.status}>{status}</Text> : null}
    </Section>
  );
}

function SiteLine({
  name,
  username,
  proven,
  children,
}: {
  name: string;
  username: string;
  proven: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.site}>
      <View style={styles.head}>
        <Text style={styles.name}>
          {name} <Text style={styles.username}>{username}</Text>
        </Text>
        <Text style={[styles.mark, proven && styles.proven]}>{proven ? 'Proven' : 'Not proven'}</Text>
      </View>
      {proven ? null : children}
    </View>
  );
}

const styles = StyleSheet.create({
  site: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  username: { fontFamily: fonts.mono, fontSize: 13, fontWeight: '400', color: colors.muted },
  mark: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.muted },
  proven: { color: colors.ink },
  steps: { gap: 8 },
  code: {
    fontFamily: fonts.mono,
    fontSize: 22,
    color: colors.ink,
    textAlign: 'center',
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.paper,
  },
});
