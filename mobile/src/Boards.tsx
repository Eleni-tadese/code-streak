/**
 * Group boards and the global board. A group is joined with its invite code;
 * the global board shows only people who turned it on in Settings.
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, Share, StyleSheet, Text, View } from 'react-native';
import {
  SignedOut,
  createGroup,
  globalBoard,
  groupBoard,
  joinGroup,
  leaveGroup,
  listGroups,
  newInviteCode,
  removeMember,
  type Board,
  type BoardAnswer,
  type BoardRow,
  type Group,
  type Session,
} from './api';
import { MOOD_COLOR, colors, fonts } from './theme';
import { Button, Field, Link, Screen, Section, ui } from './ui';

const GLOBAL = 'global';

export function Boards({ session, onBack, onSignedOut }: { session: Session; onBack: () => void; onSignedOut: () => void }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  // '' until the first load: then your first group, or the global board if you have none.
  const [picked, setPicked] = useState<string>('');
  const [board, setBoard] = useState<Board>('week');
  const [answer, setAnswer] = useState<(BoardAnswer & { onBoard?: boolean; needsProof?: boolean }) | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const [code, setCode] = useState('');

  const failed = useCallback(
    (e: unknown) => {
      if (e instanceof SignedOut) onSignedOut();
      else setError((e as Error).message);
    },
    [onSignedOut],
  );

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const mine = await listGroups(session);
      setGroups(mine);
      // A group that is gone (left, removed) falls back to the first one, or the global board.
      const target = picked === GLOBAL || mine.some((g) => g.id === picked) ? picked : (mine[0]?.id ?? GLOBAL);
      if (target !== picked) setPicked(target);
      setAnswer(target === GLOBAL ? await globalBoard(session, board) : await groupBoard(session, target, board));
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  }, [session, picked, board, failed]);

  useEffect(() => {
    void load();
  }, [load]);

  const group = groups?.find((g) => g.id === picked) ?? null;

  async function act(work: () => Promise<unknown>, after?: (result: unknown) => void) {
    setError('');
    try {
      const result = await work();
      after?.(result);
      await load();
    } catch (e) {
      failed(e);
    }
  }

  function confirm(title: string, text: string, yes: string, work: () => void) {
    Alert.alert(title, text, [
      { text: 'Cancel', style: 'cancel' },
      { text: yes, style: 'destructive', onPress: work },
    ]);
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void load()} />}>
      <Text style={ui.title}>Boards</Text>

      <View style={styles.tabs}>
        {(groups ?? []).map((g) => (
          <Tab key={g.id} title={g.name} on={picked === g.id} onPress={() => setPicked(g.id)} />
        ))}
        <Tab title="Global" on={picked === GLOBAL} onPress={() => setPicked(GLOBAL)} />
      </View>

      <View style={styles.switch}>
        <Tab title="This week" on={board === 'week'} onPress={() => setBoard('week')} wide />
        <Tab title="Today" on={board === 'today'} onPress={() => setBoard('today')} wide />
      </View>

      {error ? <Text style={ui.error}>{error}</Text> : null}

      {answer && (
        <BoardTable
          rows={answer.rows}
          board={board}
          canRemove={Boolean(group?.owner)}
          onRemove={(row) =>
            confirm(`Remove ${row.name}?`, 'They can join again only with a new invite code.', 'Remove', () =>
              void act(() => removeMember(session, group!.id, row.id)),
            )
          }
        />
      )}
      {answer?.line ? <Text style={[ui.body, styles.line]}>{answer.line}</Text> : null}
      {picked === GLOBAL && answer && !answer.onBoard && (
        <Text style={[ui.small, { textAlign: 'center' }]}>
          {answer.needsProof
            ? 'You turned the global board on. Prove your usernames in Settings to appear here.'
            : 'You are not on the global board. Turn it on in Settings to appear here.'}
        </Text>
      )}
      {picked === GLOBAL && answer?.rows.length === 0 && (
        <Text style={[ui.small, { textAlign: 'center' }]}>Nobody is on the global board yet.</Text>
      )}

      {group && (
        <Section title={group.name}>
          <Text style={ui.small}>
            {group.members} {group.members === 1 ? 'member' : 'members'}. Anyone with the invite code can join.
          </Text>
          <View style={styles.codeRow}>
            <Text style={styles.code}>{group.code.slice(0, 5)}-{group.code.slice(5)}</Text>
            <Button
              title="Share"
              quiet
              onPress={() =>
                void Share.share({
                  message: `Join my Code Streak group "${group.name}" with the invite code ${group.code}`,
                })
              }
            />
          </View>
          {group.owner && (
            <Link
              title="Make a new invite code"
              onPress={() =>
                confirm('Make a new invite code?', 'The old code stops working. People already in the group stay.', 'New code', () =>
                  void act(() => newInviteCode(session, group.id)),
                )
              }
            />
          )}
          <Link
            title="Leave this group"
            danger
            onPress={() =>
              confirm(
                `Leave ${group.name}?`,
                group.members === 1 ? 'You are the last member, so the group is deleted.' : 'You can join again with the invite code.',
                'Leave',
                () => void act(() => leaveGroup(session, group.id)),
              )
            }
          />
        </Section>
      )}

      <Section title="Join a group">
        <Field label="Invite code" value={code} onChange={setCode} placeholder="ABCDE-FGH23" />
        <Button
          title="Join"
          quiet
          onPress={() =>
            void act(
              () => joinGroup(session, code),
              (joined) => {
                setCode('');
                setPicked((joined as Group).id);
              },
            )
          }
        />
      </Section>

      <Section title="Start a group">
        <Field label="Group name" value={newName} onChange={setNewName} placeholder="A2SV friends" />
        <Button
          title="Create"
          quiet
          onPress={() =>
            void act(
              () => createGroup(session, newName),
              (made) => {
                setNewName('');
                setPicked((made as Group).id);
              },
            )
          }
        />
      </Section>

      <Link title="Back" onPress={onBack} />
    </Screen>
  );
}

function Tab({ title, on, onPress, wide }: { title: string; on: boolean; onPress: () => void; wide?: boolean }) {
  return (
    <Pressable style={[styles.tab, wide && { flex: 1 }, on && styles.tabOn]} onPress={onPress}>
      <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
}

function BoardTable({
  rows,
  board,
  canRemove,
  onRemove,
}: {
  rows: BoardRow[];
  board: Board;
  canRemove: boolean;
  onRemove: (row: BoardRow) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.head]}>
        <Text style={[styles.place, styles.headText]}>#</Text>
        <Text style={[styles.name, styles.headText]}>NAME</Text>
        <Text style={[styles.score, styles.headText]}>{board === 'week' ? 'DAYS' : 'TODAY'}</Text>
      </View>
      {rows.map((row) => (
        <View key={row.id} style={[styles.row, row.you && styles.you]}>
          <Text style={styles.place}>{row.place}</Text>
          <View style={styles.name}>
            <Text style={styles.nameText} numberOfLines={1}>
              {row.name}
              {row.you ? ' (you)' : ''}
            </Text>
            <Text style={styles.detail}>{detail(row)}</Text>
            {canRemove && !row.you && (
              <Pressable onPress={() => onRemove(row)} hitSlop={8}>
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.scoreBox}>
            {row.done && <View style={styles.doneMark} />}
            <Text style={styles.score}>{board === 'week' ? `${row.activeDays}/7` : row.total}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Today's counts for the sites the person uses, like "LC 2 · CF 1 · GH 3". */
function detail(row: BoardRow): string {
  const parts = [
    row.lc === null ? '' : `LC ${row.lc}`,
    row.cf === null ? '' : `CF ${row.cf}`,
    row.gh === null ? '' : `GH ${row.gh}`,
  ].filter(Boolean);
  return `Today: ${parts.join(' · ')}${row.done ? ' · goal met' : ''}`;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  switch: { flexDirection: 'row', gap: 8 },
  tab: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, maxWidth: 200 },
  tabOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  tabText: { fontSize: 14, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  tabTextOn: { color: colors.paper },
  table: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  head: { paddingVertical: 8 },
  headText: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 10,
  },
  you: { backgroundColor: colors.paper },
  place: { width: 26, fontFamily: fonts.serif, fontSize: 20, fontWeight: '600', color: colors.ink },
  name: { flex: 1, gap: 2 },
  nameText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  detail: { fontFamily: fonts.mono, fontSize: 12, color: colors.muted },
  remove: { fontSize: 12, color: colors.error, textDecorationLine: 'underline', marginTop: 2 },
  scoreBox: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doneMark: { width: 10, height: 10, backgroundColor: MOOD_COLOR.green },
  score: { minWidth: 40, textAlign: 'right', fontFamily: fonts.serif, fontSize: 20, fontWeight: '600', color: colors.ink },
  line: { fontSize: 15 },
  codeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  code: { fontFamily: fonts.mono, fontSize: 20, letterSpacing: 2, color: colors.ink },
});
