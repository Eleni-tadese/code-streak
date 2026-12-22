import { useCallback, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { AppState, Text, View } from 'react-native';
import { refreshReminders, setRemindersOn } from './src/localReminders';
import { SignIn } from './src/SignIn';
import { Settings } from './src/Settings';
import { Today } from './src/Today';
import { Boards } from './src/Boards';
import {
  BUILT_IN_SERVER,
  SignedOut,
  forgetSession,
  getMe,
  loadSession,
  phoneTimeZone,
  returnAddress,
  saveMe,
  saveSession,
  tokenFrom,
  type Me,
  type Session,
} from './src/api';
import { Button, Screen, ui } from './src/ui';

type Page = 'today' | 'settings' | 'welcome' | 'boards';

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [lastServer, setLastServer] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [page, setPage] = useState<Page>('today');
  const [error, setError] = useState('');

  const signedOut = useCallback(() => {
    void forgetSession();
    // Reminders belong to the account; signing out cancels them.
    void setRemindersOn(false, null);
    setSession((old) => {
      if (old) setLastServer(old.server);
      return null;
    });
    setMe(null);
    setPage('today');
  }, []);

  const loadMe = useCallback(
    async (current: Session, justSignedIn: boolean) => {
      setError('');
      try {
        let account = await getMe(current);
        // Reminders and the day boundary follow the phone's time zone.
        const zone = phoneTimeZone();
        if (zone && zone !== account.timeZone) account = await saveMe(current, { timeZone: zone }).catch(() => account);
        setMe(account);
        if (justSignedIn && !account.leetcode && !account.codeforces) setPage('welcome');
      } catch (e) {
        if (e instanceof SignedOut) signedOut();
        else setError((e as Error).message);
      }
    },
    [signedOut],
  );

  // Opening the app (or coming back to it) brings the phone's reminders up to date.
  useEffect(() => {
    if (!session) return;
    void refreshReminders(session);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshReminders(session);
    });
    return () => sub.remove();
  }, [session]);

  useEffect(() => {
    void loadSession().then(async (saved) => {
      // If Android closed the app while GitHub was open, the app starts again from the
      // return address, which still carries the new session.
      if (!saved && BUILT_IN_SERVER) {
        const opened = await Linking.getInitialURL().catch(() => null);
        const token = opened?.startsWith(returnAddress()) ? tokenFrom(opened) : null;
        if (token) {
          const next = { server: BUILT_IN_SERVER, token };
          await saveSession(next);
          setSession(next);
          setLoaded(true);
          return void loadMe(next, true);
        }
      }
      setSession(saved);
      setLoaded(true);
      if (saved) void loadMe(saved, false);
    });
  }, [loadMe]);

  if (!loaded) return <View style={ui.screen} />;

  if (!session) {
    return (
      <SignIn
        lastServer={lastServer}
        onSignedIn={(next) => {
          void saveSession(next);
          setSession(next);
          void loadMe(next, true);
        }}
      />
    );
  }

  if (!me) {
    return (
      <Screen>
        {error ? (
          <>
            <Text style={ui.error}>{error}</Text>
            <Button title="Try again" onPress={() => void loadMe(session, false)} />
          </>
        ) : (
          <Text style={ui.body}>Loading…</Text>
        )}
      </Screen>
    );
  }

  if (page === 'settings' || page === 'welcome') {
    return (
      <Settings
        session={session}
        me={me}
        first={page === 'welcome'}
        onSaved={(saved) => {
          setMe(saved);
          setPage('today');
        }}
        onAccount={setMe}
        onBack={() => setPage('today')}
        onSignedOut={signedOut}
      />
    );
  }

  if (page === 'boards') {
    return <Boards session={session} onBack={() => setPage('today')} onSignedOut={signedOut} />;
  }

  return (
    <Today
      session={session}
      onSettings={() => setPage('settings')}
      onBoards={() => setPage('boards')}
      onSignedOut={signedOut}
    />
  );
}
