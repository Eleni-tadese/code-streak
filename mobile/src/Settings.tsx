/** Usernames, daily goals, reminder times, sign-out and account delete. */
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  SignedOut,
  deleteAccount,
  readTime,
  saveMe,
  setPushAddress,
  signOut,
  type Me,
  type Session,
  type Settings as SettingsInput,
} from './api';
import { ProveUsernames } from './Proof';
import { getRepeat, refreshReminders, remindersOn, setRemindersOn, setRepeat } from './localReminders';
import { REPEAT_CHOICES } from './reminderPlan';
import { allowNotifications } from './reminders';
import { SITE_COLOR, colors, fonts } from './theme';
import { Button, Field, Link, Screen, Section, ui } from './ui';

const MAX_REMINDERS = 6;

export function Settings({
  session,
  me,
  first,
  onSaved,
  onAccount,
  onBack,
  onSignedOut,
}: {
  session: Session;
  me: Me;
  /** Just signed in for the first time: no back link, and a welcome line. */
  first: boolean;
  onSaved: (me: Me) => void;
  /** The account changed without leaving the screen, for example a username was proven. */
  onAccount: (me: Me) => void;
  onBack: () => void;
  onSignedOut: () => void;
}) {
  const [leetcode, setLeetcode] = useState(me.leetcode);
  const [codeforces, setCodeforces] = useState(me.codeforces);
  const [github, setGithub] = useState(me.github);
  const [ghExclude, setGhExclude] = useState(me.ghExclude);
  const [boardName, setBoardName] = useState(me.boardName);
  const [onGlobal, setOnGlobal] = useState(me.onGlobal);
  const [goals, setGoals] = useState({ lcGoal: me.lcGoal, cfGoal: me.cfGoal, ghGoal: me.ghGoal });
  const [times, setTimes] = useState(me.reminderTimes);
  const [newTime, setNewTime] = useState('');
  const [push, setPush] = useState(false);
  // "Every few hours": 0 is off. Kept on this phone, not on the server.
  const [every, setEvery] = useState(0);
  const [from, setFrom] = useState('09:00');
  const [until, setUntil] = useState('22:00');
  useEffect(() => {
    void remindersOn().then(setPush);
    void getRepeat().then((repeat) => {
      if (!repeat) return;
      setEvery(repeat.every);
      setFrom(repeat.from);
      setUntil(repeat.until);
    });
  }, []);
  const [pushNote, setPushNote] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  // The saved account, kept up to date as usernames are proven on this screen.
  const [account, setAccount] = useState(me);
  const edited = leetcode.trim() !== account.leetcode || codeforces.trim() !== account.codeforces || github.trim() !== account.github;

  function failed(e: unknown) {
    if (e instanceof SignedOut) onSignedOut();
    else setStatus((e as Error).message);
  }

  async function save() {
    if (!leetcode.trim() && !codeforces.trim() && !github.trim()) {
      return setStatus('Add at least one username.');
    }
    const start = readTime(from);
    const end = readTime(until);
    if (every && (!start || !end)) return setStatus('Write the repeat times like 09:00 and 22:00, with a 24-hour clock.');
    if (every && start && end && start >= end) return setStatus('The repeat should start before it ends.');
    const changes: Partial<SettingsInput> = {
      leetcode: leetcode.trim(),
      codeforces: codeforces.trim(),
      github: github.trim(),
      ghExclude: ghExclude.trim(),
      ...goals,
      reminderTimes: times,
      boardName: boardName.trim(),
      onGlobal,
    };
    setBusy(true);
    setStatus('Saving…');
    try {
      const saved = await saveMe(session, changes);
      await setRepeat(every && start && end ? { every, from: start, until: end } : null);
      // New times or goals change the reminders scheduled on the phone.
      await refreshReminders(session);
      setStatus('');
      onSaved(saved);
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  }

  function addTime() {
    const time = readTime(newTime);
    if (!time) return setStatus('Write the time like 20:30, with a 24-hour clock.');
    if (times.length >= MAX_REMINDERS) return setStatus(`Up to ${MAX_REMINDERS} reminder times.`);
    setTimes([...new Set([...times, time])].sort());
    setNewTime('');
    setStatus('');
  }

  async function togglePush(on: boolean) {
    setPushNote('');
    if (on) {
      const problem = await allowNotifications();
      if (problem) return setPushNote(problem);
    }
    await setRemindersOn(on, session);
    setPush(on);
    // Reminders now come from the phone; an address left by an older app version would send them twice.
    if (me.pushReminders) await setPushAddress(session, '').catch(() => undefined);
    if (on) setPushNote('Reminders are set on this phone, and come even without internet.');
  }

  function confirmDelete() {
    Alert.alert(
      'Delete your account?',
      'This deletes your usernames, goals, saved days, reminders and sign-ins from the server. It cannot be undone.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteAccount(session).then(onSignedOut, failed);
          },
        },
      ],
    );
  }


  return (
    <Screen>
      <Text style={ui.title}>{first ? 'Welcome' : 'Settings'}</Text>
      {first && (
        <Text style={ui.body}>Add the usernames you practise with. Only public activity is read; no passwords.</Text>
      )}

      <Section title="Usernames">
        <Field label="LeetCode" value={leetcode} onChange={setLeetcode} placeholder="Leave empty to skip" />
        <Field label="Codeforces" value={codeforces} onChange={setCodeforces} placeholder="Leave empty to skip" />
        <Field label="GitHub" value={github} onChange={setGithub} placeholder="Leave empty to skip" />
        <Field label="GitHub repo to leave out (optional)" value={ghExclude} onChange={setGhExclude} />
      </Section>

      <Section title="Daily goal">
        <Stepper label="LeetCode problems" color={SITE_COLOR.lc} value={goals.lcGoal} onChange={(lcGoal) => setGoals({ ...goals, lcGoal })} />
        <Stepper label="Codeforces problems" color={SITE_COLOR.cf} value={goals.cfGoal} onChange={(cfGoal) => setGoals({ ...goals, cfGoal })} />
        <Stepper label="GitHub contributions" color={SITE_COLOR.gh} value={goals.ghGoal} onChange={(ghGoal) => setGoals({ ...goals, ghGoal })} />
      </Section>

      <Section title="Reminders">
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Remind me on this phone</Text>
          <Switch
            value={push}
            onValueChange={(on) => void togglePush(on)}
            trackColor={{ true: colors.ink, false: colors.borderStrong }}
          />
        </View>
        {pushNote ? <Text style={ui.small}>{pushNote}</Text> : null}
        <Text style={ui.small}>
          At these times, if the day's goal is still open, you get a reminder. Times are in {me.timeZone.replace(/_/g, ' ')}.
        </Text>
        <View style={styles.times}>
          {times.map((time) => (
            <Pressable key={time} style={styles.time} onPress={() => setTimes(times.filter((t) => t !== time))}>
              <Text style={styles.timeText}>{time}</Text>
              <Text style={styles.remove}>Remove</Text>
            </Pressable>
          ))}
          {times.length === 0 && <Text style={ui.small}>No reminder times.</Text>}
        </View>
        <View style={styles.addRow}>
          <View style={{ flex: 1 }}>
            <Field label="Add a time" value={newTime} onChange={setNewTime} placeholder="20:30" numeric />
          </View>
          <Button title="Add" quiet onPress={addTime} />
        </View>
        <Text style={styles.switchLabel}>Also remind me every</Text>
        <View style={styles.times}>
          {[0, ...REPEAT_CHOICES].map((hours) => (
            <Pressable
              key={hours}
              style={[styles.choice, every === hours && styles.chosen]}
              onPress={() => setEvery(hours)}
              accessibilityRole="radio"
              accessibilityState={{ selected: every === hours }}
            >
              <Text style={[styles.choiceText, every === hours && styles.chosenText]}>
                {hours === 0 ? 'Off' : hours === 1 ? '1 hour' : `${hours} hours`}
              </Text>
            </Pressable>
          ))}
        </View>
        {every > 0 && (
          <>
            <View style={styles.addRow}>
              <View style={{ flex: 1 }}>
                <Field label="From" value={from} onChange={setFrom} placeholder="09:00" numeric />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Until" value={until} onChange={setUntil} placeholder="22:00" numeric />
              </View>
            </View>
            <Text style={ui.small}>
              Use a 24-hour clock: 09:00 is 9 in the morning, 22:00 is 10 at night. The reminders stop for the day once
              your goal is done.
            </Text>
          </>
        )}
      </Section>

      <Section title="Boards">
        <Field label="Name on boards" value={boardName} onChange={setBoardName} placeholder={github.trim() || leetcode.trim() || codeforces.trim()} />
        <Text style={ui.small}>Empty shows your username. Group boards show you only to people in the group.</Text>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Show me on the global board</Text>
          <Switch value={onGlobal} onValueChange={setOnGlobal} trackColor={{ true: colors.ink, false: colors.borderStrong }} />
        </View>
        <Text style={ui.small}>
          Off unless you turn it on. Everyone signed in can then see your board name, active days this week and
          today's counts. Saved when you tap Save.
        </Text>
      </Section>

      {status ? <Text style={ui.status}>{status}</Text> : null}
      <Button title={busy ? 'Saving…' : 'Save'} busy={busy} onPress={() => void save()} />

      {!first && (
        <ProveUsernames session={session} me={account} edited={edited} onChange={(next) => {
            setAccount(next);
            onAccount(next);
          }}
          onSignedOut={onSignedOut}
        />
      )}
      {!first && <Link title="Back" onPress={onBack} />}

      <View style={styles.account}>
        <Link title="Sign out" onPress={() => void signOut(session).then(onSignedOut)} />
        <Link title="Delete my account" danger onPress={confirmDelete} />
      </View>
    </Screen>
  );
}

function Stepper({ label, color, value, onChange }: { label: string; color: string; value: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.stepper}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.stepLabel}>{label}</Text>
      <Pressable style={styles.stepButton} hitSlop={6} onPress={() => onChange(Math.max(1, value - 1))}>
        <Text style={styles.stepSign}>{'\u2212'}</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable style={styles.stepButton} hitSlop={6} onPress={() => onChange(Math.min(20, value + 1))}>
        <Text style={styles.stepSign}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10 },
  stepLabel: { flex: 1, fontSize: 15, color: colors.ink },
  stepButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 6,
  },
  stepSign: { fontSize: 20, color: colors.ink, fontWeight: '700' },
  stepValue: { width: 28, textAlign: 'center', fontFamily: fonts.serif, fontSize: 20, fontWeight: '600', color: colors.ink },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 15, fontWeight: '700', color: colors.ink },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  timeText: { fontFamily: fonts.mono, fontSize: 15, color: colors.ink },
  choice: { borderWidth: 1, borderColor: colors.borderStrong, paddingHorizontal: 12, paddingVertical: 6 },
  chosen: { backgroundColor: colors.ink, borderColor: colors.ink },
  choiceText: { fontSize: 14, color: colors.ink },
  chosenText: { color: colors.paper, fontWeight: '700' },
  remove: { fontSize: 12, color: colors.muted, textDecorationLine: 'underline' },
  addRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  account: { marginTop: 24, gap: 12 },
});
