/**
 * First screen: what Code Streak does, an example day, and GitHub sign-in.
 * The server address field shows only when the app has no server built in.
 */
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { BUILT_IN_SERVER, cleanServer, signIn, type Session } from './api';
import { MOOD_COLOR, colors, fonts } from './theme';
import { SiteRow } from './Today';
import { Button, Field, Screen, ui } from './ui';

const STEPS = [
  ['Sign in with GitHub', 'No password to make. Code Streak asks GitHub for no permissions.'],
  ['Add your usernames', 'Your LeetCode, Codeforces and GitHub names, and how much counts as a day.'],
  ['Practise', 'Code Streak checks your public profiles every few minutes and marks the day done.'],
];

const FEATURES = [
  ['Reminders that stop', 'Pick the times. A reminder comes only while today is still open.'],
  ['A streak that forgives', 'Rest days keep it safe. Missed a day? Do twice the goal the next day to repair it.'],
  ['Boards with friends', 'Make a group, share its invite code, and see who kept the day.'],
  ['One streak everywhere', 'The Code Streak browser extension shows the same days when you sign in there.'],
];

export function SignIn({ lastServer, onSignedIn }: { lastServer: string; onSignedIn: (session: Session) => void }) {
  const [server, setServer] = useState(lastServer || BUILT_IN_SERVER || 'http://192.168.1.');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function start() {
    const address = cleanServer(server);
    if (!address) return setStatus('The server address should look like http://192.168.1.20:8787');
    setBusy(true);
    setStatus('');
    try {
      const session = await signIn(address);
      if (session) onSignedIn(session);
      else setStatus('The GitHub page closed before sign-in finished. Tap the button to try again.');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const signInBlock = (
    <>
      {!BUILT_IN_SERVER && (
        <Field label="Server address" value={server} onChange={setServer} placeholder="http://192.168.1.20:8787" />
      )}
      <Button title={busy ? 'Opening GitHub…' : 'Sign in with GitHub'} busy={busy} onPress={() => void start()} />
      {status ? <Text style={ui.error}>{status}</Text> : null}
    </>
  );

  return (
    <Screen band={MOOD_COLOR.amber}>
      <Image source={require('../assets/flame.png')} style={styles.flame} accessibilityIgnoresInvertColors />
      <Text style={ui.title}>A little every day</Text>
      <Text style={ui.body}>
        Set a small daily goal for LeetCode, Codeforces and GitHub. Code Streak checks your real public activity and
        tells you when the day is done.
      </Text>

      <Text style={styles.caption}>AN EXAMPLE DAY</Text>
      <View style={styles.example}>
        <View style={styles.exampleHead}>
          <Text style={styles.exampleTitle}>1 left today</Text>
          <Text style={styles.exampleStreak}>Streak 12 days</Text>
        </View>
        <SiteRow site="lc" count={2} goal={2} />
        <SiteRow site="cf" count={0} goal={1} />
        <SiteRow site="gh" count={3} goal={3} />
      </View>

      {signInBlock}

      <Text style={[styles.caption, styles.gap]}>HOW IT WORKS</Text>
      {STEPS.map(([title, body], i) => (
        <View key={title} style={styles.step}>
          <Text style={styles.number}>{i + 1}</Text>
          <View style={styles.stepText}>
            <Text style={styles.itemTitle}>{title}</Text>
            <Text style={ui.small}>{body}</Text>
          </View>
        </View>
      ))}

      <Text style={[styles.caption, styles.gap]}>WHAT YOU GET</Text>
      <View style={styles.features}>
        {FEATURES.map(([title, body]) => (
          <View key={title} style={styles.feature}>
            <Text style={styles.itemTitle}>{title}</Text>
            <Text style={ui.small}>{body}</Text>
          </View>
        ))}
      </View>

      <Text style={[ui.small, styles.privacy]}>
        GitHub only tells Code Streak your account number and username. It gets no access to your repositories,
        email or anything else. Your goals and days are kept until you delete your account in Settings.
      </Text>
      <Button title={busy ? 'Opening GitHub…' : 'Sign in with GitHub'} busy={busy} onPress={() => void start()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flame: { width: 72, height: 72, alignSelf: 'center', marginTop: 4 },
  caption: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, color: colors.muted, marginTop: 8 },
  gap: { marginTop: 20 },
  example: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  exampleHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    borderLeftWidth: 4,
    borderLeftColor: MOOD_COLOR.amber,
  },
  exampleTitle: { fontFamily: fonts.serif, fontSize: 20, fontWeight: '600', color: colors.ink },
  exampleStreak: { fontFamily: fonts.mono, fontSize: 13, color: colors.muted },
  step: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  number: {
    width: 30,
    height: 30,
    lineHeight: 28,
    textAlign: 'center',
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: 15,
    fontFamily: fonts.serif,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  stepText: { flex: 1, gap: 2 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  features: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  feature: { padding: 16, gap: 4, borderBottomWidth: 1, borderBottomColor: colors.border },
  privacy: { textAlign: 'center', marginTop: 12 },
});
