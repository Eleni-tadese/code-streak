/** Small building blocks shared by the screens, in the paper planner look. */
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewProps } from 'react-native';
import { colors, fonts } from './theme';

export function Screen({
  band = colors.ink,
  children,
  refreshControl,
}: {
  band?: string;
  children: ReactNode;
  refreshControl?: ScrollViewProps['refreshControl'];
}) {
  return (
    <View style={ui.screen}>
      <StatusBar style="dark" />
      <View style={[ui.band, { backgroundColor: band }]} />
      <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
        <Text style={ui.label}>CODE STREAK</Text>
        {children}
      </ScrollView>
    </View>
  );
}

export function Button({ title, onPress, busy, quiet }: { title: string; onPress: () => void; busy?: boolean; quiet?: boolean }) {
  return (
    <Pressable
      style={({ pressed }) => [quiet ? ui.quietButton : ui.button, pressed && ui.pressed, busy && ui.disabled]}
      disabled={busy}
      onPress={onPress}
    >
      <Text style={quiet ? ui.quietButtonText : ui.buttonText}>{title}</Text>
    </Pressable>
  );
}

export function Link({ title, onPress, danger }: { title: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={12}>
      <Text style={[ui.link, danger && { color: colors.error }]}>{title}</Text>
    </Pressable>
  );
}

export function Field(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  numeric?: boolean;
}) {
  return (
    <View style={ui.field}>
      <Text style={ui.fieldLabel}>{props.label.toUpperCase()}</Text>
      <TextInput
        style={ui.input}
        value={props.value}
        onChangeText={props.onChange}
        placeholder={props.placeholder}
        placeholderTextColor={colors.borderStrong}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={props.numeric ? 'numbers-and-punctuation' : 'default'}
      />
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={ui.card}>
      <Text style={ui.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  band: { height: 6, marginTop: 44 },
  content: { padding: 24, paddingBottom: 48, gap: 12 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, color: colors.muted, textAlign: 'center', marginTop: 8 },
  title: { fontFamily: fonts.serif, fontSize: 32, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  body: { fontSize: 16, lineHeight: 24, color: colors.muted, textAlign: 'center' },
  small: { fontSize: 13, lineHeight: 19, color: colors.muted },
  mono: { fontFamily: fonts.mono, fontSize: 13, color: colors.muted, textAlign: 'center' },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12 },
  cardTitle: { fontFamily: fonts.serif, fontSize: 20, fontWeight: '600', color: colors.ink },
  button: { marginTop: 4, backgroundColor: colors.ink, paddingVertical: 14, alignItems: 'center', borderRadius: 6 },
  quietButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.6 },
  buttonText: { color: colors.paper, fontSize: 16, fontWeight: '700' },
  quietButtonText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  link: { textAlign: 'center', color: colors.ink, textDecorationLine: 'underline', fontSize: 14, marginTop: 4 },
  error: { color: colors.error, fontSize: 14, textAlign: 'center' },
  status: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  field: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.paper,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.ink,
  },
});
