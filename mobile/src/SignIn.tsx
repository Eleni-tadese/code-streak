/** First screen: the server address (only when the app has none built in) and GitHub sign-in. */
import { useState } from 'react';
import { Text } from 'react-native';
import { BUILT_IN_SERVER, cleanServer, signIn, type Session } from './api';
import { Button, Field, Screen, ui } from './ui';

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
      else setStatus('Sign-in was closed before it finished.');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={ui.title}>Your daily practice</Text>
      <Text style={ui.body}>
        A daily goal for LeetCode, Codeforces and GitHub, checked against your public activity, with a reminder
        when the day is still open.
      </Text>
      {!BUILT_IN_SERVER && (
        <Field label="Server address" value={server} onChange={setServer} placeholder="http://192.168.1.20:8787" />
      )}
      <Button title={busy ? 'Opening GitHub…' : 'Sign in with GitHub'} busy={busy} onPress={() => void start()} />
      {status ? <Text style={ui.error}>{status}</Text> : null}
      <Text style={[ui.small, { textAlign: 'center' }]}>
        GitHub only tells Code Streak your account number and username. It gets no access to your repositories,
        email or anything else.
      </Text>
    </Screen>
  );
}
