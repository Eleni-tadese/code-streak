import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  checkNow,
  cleanServer,
  fetchToday,
  loadConnection,
  saveConnection,
  type Connection,
  type Site,
  type TodayView,
} from './src/api';
import { MOOD_COLOR, SITE_COLOR, SITE_NAME, colors, fonts } from './src/theme';

/** How often the screen reads the server again while it is open. */
const REFRESH_MS = 5 * 60 * 1000;

const HEADINGS: Partial<Record<TodayView['state'], string>> = {
  done: 'Done for today',
  rest: 'Rest day',
  repair: 'Repair your streak',
  comeback: 'Welcome back',
  start: 'Start your streak',
};

export default function App() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    void loadConnection().then((saved) => {
      setConnection(saved);
      setLoaded(true);
    });
  }, []);

  if (!loaded) return <View style={styles.screen} />;
  if (!connection || editing) {
    return (
      <Setup
        initial={connection}
        onSaved={(saved) => {
          setConnection(saved);
          setEditing(false);
        }}
        onCancel={connection ? () => setEditing(false) : undefined}
      />
    );
  }
  return <Today connection={connection} onSettings={() => setEditing(true)} />;
}

function Today({ connection, onSettings }: { connection: Connection; onSettings: () => void }) {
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
        setView(check ? await checkNow(connection, next) : await fetchToday(connection, next));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [connection],
  );

  useEffect(() => {
    void load(false);
    const timer = setInterval(() => void load(false), REFRESH_MS);
    // Coming back to the app reads the latest day.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load(false);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load]);

  const mood = view ? MOOD_COLOR[view.mood] : colors.borderStrong;
  const sites = view ? (Object.keys(view.goals) as Site[]).filter((site) => view.goals[site] > 0) : [];

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <View style={[styles.band, { backgroundColor: mood }]} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void load(true)} />}
      >
        <Text style={styles.label}>CODE STREAK</Text>
        {view ? (
          <>
            <Text style={styles.title}>{HEADINGS[view.state] ?? view.message.title}</Text>
            <Text style={styles.body}>{view.message.body}</Text>
            <Text style={styles.streakLine}>
              {view.streak > 0 ? `Streak ${view.streak} ${view.streak === 1 ? 'day' : 'days'}` : 'No streak yet'}
              {view.best > 0 ? ` · best ${view.best}` : ''}
            </Text>

            <View style={styles.card}>
              {sites.map((site) => (
                <SiteRow key={site} site={site} count={view.counts[site]} goal={view.goals[site]} />
              ))}
            </View>
          </>
        ) : (
          !error && <Text style={styles.body}>Reading your day…</Text>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}
          disabled={busy}
          onPress={() => void load(true)}
        >
          <Text style={styles.buttonText}>{busy ? 'Checking…' : 'Check now'}</Text>
        </Pressable>
        <Pressable onPress={onSettings} hitSlop={12}>
          <Text style={styles.link}>Connection settings</Text>
        </Pressable>
        <Text style={styles.hint}>Pull down to check again. The server also checks every 15 minutes.</Text>
      </ScrollView>
    </View>
  );
}

function SiteRow({ site, count, goal }: { site: Site; count: number; goal: number }) {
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

function Setup({
  initial,
  onSaved,
  onCancel,
}: {
  initial: Connection | null;
  onSaved: (connection: Connection) => void;
  onCancel?: () => void;
}) {
  const [server, setServer] = useState(initial?.server ?? 'http://192.168.1.');
  const [userId, setUserId] = useState(initial?.userId ?? '');
  const [token, setToken] = useState(initial?.token ?? '');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    const address = cleanServer(server);
    if (!address) return setStatus('The server address should look like http://192.168.1.20:8787');
    if (!userId.trim() || !token.trim()) return setStatus('Fill in the user id and the token.');
    const connection = { server: address, userId: userId.trim(), token: token.trim() };
    setBusy(true);
    setStatus('Testing the connection…');
    try {
      await fetchToday(connection);
      await saveConnection(connection);
      onSaved(connection);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <View style={[styles.band, { backgroundColor: colors.ink }]} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>CODE STREAK</Text>
        <Text style={styles.title}>Connect to your server</Text>
        <Text style={styles.body}>
          For now the server runs on your computer. Keep the phone on the same Wi-Fi and copy these
          three values from the computer.
        </Text>
        <Field label="Server address" value={server} onChange={setServer} placeholder="http://192.168.1.20:8787" />
        <Field label="User id" value={userId} onChange={setUserId} />
        <Field label="Token (from server/.dev.vars)" value={token} onChange={setToken} secret />
        {status ? <Text style={styles.status}>{status}</Text> : null}
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}
          disabled={busy}
          onPress={() => void save()}
        >
          <Text style={styles.buttonText}>{busy ? 'Testing…' : 'Save and connect'}</Text>
        </Pressable>
        {onCancel && (
          <Pressable onPress={onCancel} hitSlop={12}>
            <Text style={styles.link}>Back</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; secret?: boolean }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{props.label.toUpperCase()}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChange}
        placeholder={props.placeholder}
        placeholderTextColor={colors.borderStrong}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={props.secret}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  band: { height: 6, marginTop: 44 },
  content: { padding: 24, paddingBottom: 48, gap: 12 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, color: colors.muted, textAlign: 'center', marginTop: 8 },
  title: { fontFamily: fonts.serif, fontSize: 32, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  body: { fontSize: 16, lineHeight: 24, color: colors.muted, textAlign: 'center' },
  streakLine: { fontFamily: fonts.mono, fontSize: 13, color: colors.muted, textAlign: 'center' },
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
  button: { marginTop: 12, backgroundColor: colors.ink, paddingVertical: 14, alignItems: 'center', borderRadius: 6 },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.6 },
  buttonText: { color: colors.paper, fontSize: 16, fontWeight: '700' },
  link: { textAlign: 'center', color: colors.ink, textDecorationLine: 'underline', fontSize: 14, marginTop: 4 },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 13 },
  error: { color: colors.error, fontSize: 14, textAlign: 'center' },
  status: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  field: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.ink,
  },
});
