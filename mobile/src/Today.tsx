/** The main screen: today's goal, streak and message, like the extension popup. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SignedOut, checkNow, fetchToday, type Session, type Site, type TodayView } from './api';
import { refreshReminders } from './localReminders';
import { MOOD_COLOR, SITE_COLOR, SITE_NAME, colors, fonts } from './theme';
import { Button, Link, Screen, ui } from './ui';

/** How often the screen reads the server again while it is open. */
const REFRESH_MS = 5 * 60 * 1000;

const HEADINGS: Partial<Record<TodayView['state'], string>> = {
  done: 'Done for today',
  rest: 'Rest day',
  repair: 'Repair your streak',
  comeback: 'Welcome back',
  start: 'Start your streak',
  setup: 'Add your usernames',
};

export function Today({
  session,
  onSettings,
  onBoards,
  onSignedOut,
}: {
  session: Session;
  onSettings: () => void;
  onBoards: () => void;
  onSignedOut: () => void;
}) {
  const [view, setView] = useState<TodayView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Each read uses the next wording, so the message changes like the reminders do.
  const variant = useRef(0);

  const load = useCallback(
    async (check: boolean) => {
      setBusy(true);
      setError('');
      try {
        const next = variant.current++;
        setView(check ? await checkNow(session, next) : await fetchToday(session, next));
        // A check may show the goal met: then today's reminders on the phone are dropped.
        if (check) void refreshReminders(session);
      } catch (e) {
        if (e instanceof SignedOut) return onSignedOut();
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [session, onSignedOut],
  );

  useEffect(() => {
    void load(false);
    const timer = setInterval(() => void load(false), REFRESH_MS);
    // Coming back to the app, for example from a reminder, reads the latest day.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load(false);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load]);

  const sites = view ? (Object.keys(view.goals) as Site[]).filter((site) => view.goals[site] > 0) : [];
  const setup = view?.state === 'setup';

  return (
    <Screen
      band={view ? MOOD_COLOR[view.mood] : colors.borderStrong}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void load(true)} />}
    >
      {view ? (
        <>
          <Text style={ui.title}>{HEADINGS[view.state] ?? view.message.title}</Text>
          <Text style={ui.body}>{view.message.body}</Text>
          {!setup && (
            <>
              <Text style={ui.mono}>
                {view.streak > 0 ? `Streak ${view.streak} ${view.streak === 1 ? 'day' : 'days'}` : 'No streak yet'}
                {view.best > 0 ? ` · best ${view.best}` : ''}
              </Text>
              <View style={styles.card}>
                {sites.map((site) => (
                  <SiteRow key={site} site={site} count={view.counts[site]} goal={view.goals[site]} />
                ))}
              </View>
            </>
          )}
        </>
      ) : (
        !error && <Text style={ui.body}>Reading your day…</Text>
      )}

      {error ? <Text style={ui.error}>{error}</Text> : null}

      {setup ? (
        <Button title="Open settings" onPress={onSettings} />
      ) : (
        <>
          <Button title={busy ? 'Checking…' : 'Check now'} busy={busy} onPress={() => void load(true)} />
          <Button title="Boards" quiet onPress={onBoards} />
          <Link title="Settings and reminders" onPress={onSettings} />
          <Text style={[ui.small, { textAlign: 'center' }]}>
            Pull down to check again. The server also checks every few minutes.
          </Text>
        </>
      )}
    </Screen>
  );
}

export function SiteRow({ site, count, goal }: { site: Site; count: number; goal: number }) {
  // One square per problem of the goal, like the popup; a large goal becomes one bar.
  const squares = goal <= 6 ? goal : 1;
  const filled = goal <= 6 ? Math.min(count, goal) : count >= goal ? 1 : 0;
  return (
    <View style={styles.row}>
      <Text style={styles.siteName}>{SITE_NAME[site]}</Text>
      <View style={styles.squares}>
        {Array.from({ length: squares }, (_, i) => (
          <View
            key={i}
            style={[styles.square, i < filled ? { backgroundColor: SITE_COLOR[site], borderColor: SITE_COLOR[site] } : null]}
          />
        ))}
      </View>
      <Text style={styles.count}>
        {count}/{goal}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 12,
  },
  siteName: { width: 96, fontSize: 15, fontWeight: '700', color: colors.ink },
  squares: { flex: 1, flexDirection: 'row', gap: 6 },
  square: { flex: 1, height: 12, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.paper },
  count: { width: 44, textAlign: 'right', fontFamily: fonts.serif, fontSize: 20, fontWeight: '600', color: colors.ink },
});
