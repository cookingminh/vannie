import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colorFor, initials } from '@/lib/format';
import { colors, font, radius } from '@/lib/theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const inner = <View style={styles.screenInner}>{children}</View>;
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

type Variant = 'h1' | 'h2' | 'body' | 'label' | 'small' | 'eyebrow';

export function T({
  variant = 'body',
  style,
  ...rest
}: TextProps & { variant?: Variant; style?: StyleProp<TextStyle> }) {
  return <Text {...rest} style={[styles[variant], style]} />;
}

export function Card({ children, style, dark }: { children: ReactNode; style?: StyleProp<ViewStyle>; dark?: boolean }) {
  return <View style={[styles.card, dark && styles.cardDark, style]}>{children}</View>;
}

type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  title: string;
  kind?: 'primary' | 'secondary' | 'dark' | 'ghost' | 'danger';
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, kind = 'primary', loading, disabled, style, ...rest }: ButtonProps) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.btn,
        styles[`btn_${kind}`],
        pressed && { transform: [{ scale: 0.97 }] },
        isDisabled && { opacity: 0.55 },
        style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={kind === 'secondary' || kind === 'ghost' ? colors.ink : '#fff'} />
      ) : (
        <Text style={[styles.btnText, styles[`btnText_${kind}`]]}>{title}</Text>
      )}
    </Pressable>
  );
}

type FieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
};

export function Field({ label, hint, error, style, ...rest }: FieldProps) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#8C95A6"
        style={[styles.input, error ? { borderColor: colors.red } : null, style]}
        {...rest}
      />
      {error ? (
        <Text style={[styles.small, { color: colors.red }]}>{error}</Text>
      ) : hint ? (
        <Text style={styles.small}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Banner({ children, tone = 'amber' }: { children: ReactNode; tone?: 'amber' | 'red' | 'green' }) {
  const bg = tone === 'red' ? '#FDE7E2' : tone === 'green' ? '#E1F4EE' : colors.amberBg;
  const fg = tone === 'red' ? '#8E1B12' : tone === 'green' ? '#0A5C4D' : colors.amberInk;
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.md, padding: 12 }}>
      <Text style={[styles.body, { color: fg, fontSize: 13, lineHeight: 19 }]}>{children}</Text>
    </View>
  );
}

export function Avatar({
  id,
  name,
  size = 32,
  ring = colors.bg,
}: {
  id: string;
  name: string;
  size?: number;
  ring?: string;
}) {
  return (
    <View
      accessibilityLabel={name}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colorFor(id),
        borderWidth: 2,
        borderColor: ring,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: '#fff', fontFamily: font.bold, fontSize: size * 0.4 }}>{initials(name)}</Text>
    </View>
  );
}

export function Loading() {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.bg,
        padding: 40,
      }}>
      <ActivityIndicator color={colors.ink} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1 },
  screenInner: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 40,
    gap: 16,
  },
  h1: {
    fontFamily: font.extrabold,
    fontSize: 26,
    letterSpacing: -0.5,
    lineHeight: 32,
    color: colors.ink,
  },
  h2: { fontFamily: font.extrabold, fontSize: 17, color: colors.ink },
  body: { fontFamily: font.regular, fontSize: 15, color: colors.ink },
  label: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  small: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  eyebrow: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 16,
    gap: 12,
    shadowColor: colors.ink,
    shadowOpacity: 0.06,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  cardDark: { backgroundColor: colors.ink },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    fontFamily: font.regular,
    fontSize: 15,
    color: colors.ink,
  },
  btn: {
    minHeight: 48,
    borderRadius: radius.sm,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btn_primary: { backgroundColor: colors.accent },
  btn_dark: { backgroundColor: colors.ink },
  btn_secondary: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  btn_ghost: { backgroundColor: 'transparent' },
  btn_danger: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#F2C4BC',
  },
  btnText: { fontFamily: font.bold, fontSize: 15 },
  btnText_primary: { color: '#fff' },
  btnText_dark: { color: '#fff' },
  btnText_secondary: { color: colors.ink },
  btnText_ghost: { color: colors.blue },
  btnText_danger: { color: colors.red },
});
