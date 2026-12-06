import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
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
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colorFor, initials } from '@/lib/format';
import { colors, font, radius, shadow, textOn } from '@/lib/theme';

import { Icon, type IconName } from './icon';

/* ---------------------------------------------------------------- Layout */

export function Screen({
  children,
  scroll = true,
  maxWidth = 760,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  maxWidth?: number;
  footer?: ReactNode;
}) {
  const inner = <View style={[styles.screenInner, { maxWidth }]}>{children}</View>;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
      {footer ? (
        <SafeAreaView edges={['bottom']} style={styles.footer}>
          <View style={{ width: '100%', maxWidth, alignSelf: 'center' }}>{footer}</View>
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  );
}

/** Fades in from below, staggered by index. */
export function Appear({
  children,
  index = 0,
  style,
}: {
  children: ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Animated.View entering={FadeInDown.duration(420).delay(Math.min(index, 8) * 55)} style={style}>
      {children}
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- Text */

type Variant = 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'label' | 'small' | 'eyebrow' | 'caps';

export function T({
  variant = 'body',
  style,
  ...rest
}: TextProps & { variant?: Variant; style?: StyleProp<TextStyle> }) {
  return <Text {...rest} style={[styles[variant], style]} />;
}

/* ---------------------------------------------------------------- Surfaces */

export function Card({
  children,
  style,
  dark,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  dark?: boolean;
  padded?: boolean;
}) {
  return <View style={[styles.card, !padded && { padding: 0 }, dark && styles.cardDark, style]}>{children}</View>;
}

export function SectionTitle({ title, right, icon }: { title: string; right?: ReactNode; icon?: IconName }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon ? <Icon name={icon} size={18} color={colors.ink} /> : null}
        <T variant="h2">{title}</T>
      </View>
      {right}
    </View>
  );
}

export function IconBubble({
  name,
  color = colors.blue,
  bg = '#EEEBFF',
  size = 40,
}: {
  name: IconName;
  color?: string;
  bg?: string;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Icon name={name} size={size * 0.5} color={color} />
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'onDark';
  icon?: IconName;
}) {
  const map = {
    neutral: ['#EFE7DB', colors.inkSoft],
    blue: ['#EEEBFF', '#4326D9'],
    green: ['#DCF7EE', '#0A5E47'],
    amber: [colors.amberBg, '#7A5200'],
    red: ['#FFE8E1', '#A42E14'],
    onDark: ['rgba(255,255,255,0.18)', '#fff'],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderRadius: 99,
        paddingHorizontal: 9,
        paddingVertical: 4,
      }}>
      {icon ? <Icon name={icon} size={12} color={fg} strokeWidth={2.4} /> : null}
      <Text style={{ fontFamily: font.bold, fontSize: 11, color: fg }}>{label}</Text>
    </View>
  );
}

/* ---------------------------------------------------------------- Buttons */

type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  title: string;
  kind?: 'primary' | 'secondary' | 'dark' | 'ghost' | 'danger' | 'light' | 'coral';
  size?: 'md' | 'sm';
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

const textColor = {
  primary: '#fff',
  dark: '#fff',
  secondary: colors.ink,
  ghost: colors.blue,
  danger: colors.red,
  light: colors.ink,
  coral: colors.ink,
};

// Hover: a step darker (filled) or a warm tint (light), plus a lift.
const lift = { transform: [{ translateY: -1 }] } as const;
const BTN_HOVER: Partial<Record<string, object>> = {
  primary: { backgroundColor: '#4A2EE0', boxShadow: '0 10px 20px -8px rgba(91,61,245,0.6)', ...lift },
  dark: { backgroundColor: '#2C2752', boxShadow: '0 10px 20px -8px rgba(28,24,56,0.5)', ...lift },
  coral: { backgroundColor: '#FF5A36', boxShadow: '0 10px 20px -8px rgba(255,107,74,0.65)', ...lift },
  secondary: { backgroundColor: '#FFF8EF', borderColor: '#D9CBB6', ...lift },
  light: { backgroundColor: '#FFF8EF', ...lift },
  ghost: { backgroundColor: 'rgba(91,61,245,0.06)' },
  danger: { backgroundColor: '#FFF3EF' },
};

export function Button({
  title,
  kind = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading,
  disabled,
  style,
  onPressIn,
  onPressOut,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const fg = textColor[kind];
  return (
    <Animated.View style={[anim, style, isDisabled && { opacity: 0.5 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
        disabled={isDisabled}
        onPressIn={(e) => {
          scale.set(withSpring(0.96, { damping: 20, stiffness: 400 }));
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          scale.set(withSpring(1, { damping: 14, stiffness: 300 }));
          onPressOut?.(e);
        }}
        style={({ hovered }) => [
          styles.btn,
          size === 'sm' && styles.btnSm,
          styles[`btn_${kind}`],
          hovered && !isDisabled && (BTN_HOVER[kind] ?? null),
        ]}
        {...rest}>
        {loading ? (
          <ActivityIndicator color={fg} />
        ) : (
          <>
            {icon ? <Icon name={icon} size={size === 'sm' ? 16 : 18} color={fg} strokeWidth={2.4} /> : null}
            <Text style={[styles.btnText, size === 'sm' && { fontSize: 13 }, { color: fg }]}>{title}</Text>
            {iconRight ? <Icon name={iconRight} size={size === 'sm' ? 16 : 18} color={fg} strokeWidth={2.4} /> : null}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color = colors.ink,
  bg = '#fff',
  size = 44,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  bg?: string;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}>
      <Icon name={icon} size={size * 0.45} color={color} />
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Inputs */

type FieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
  icon?: IconName;
  right?: ReactNode;
};

export function Field({
  label,
  hint,
  error,
  icon,
  right,
  style,
  onFocus,
  onBlur,
  secureTextEntry,
  ...rest
}: FieldProps) {
  const [focused, setFocused] = useState(false);
  const [reveal, setReveal] = useState(false);
  const borderColor = error ? colors.red : focused ? colors.blue : colors.border;
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputWrap,
          { borderColor },
          focused && !error && { boxShadow: '0 0 0 4px rgba(31,79,216,0.12)' },
        ]}>
        {icon ? <Icon name={icon} size={18} color={focused ? colors.blue : colors.muted} /> : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor="#8E8BA8"
          secureTextEntry={secureTextEntry && !reveal}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object), style]}
          {...rest}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={reveal ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            onPress={() => setReveal((v) => !v)}
            hitSlop={10}
            style={{ padding: 4 }}>
            <Icon name={reveal ? 'eyeOff' : 'eye'} size={18} color={colors.muted} />
          </Pressable>
        ) : null}
        {right}
      </View>
      {error ? (
        <Animated.View
          entering={FadeInDown.duration(200)}
          style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Icon name="alert" size={14} color={colors.red} />
          <Text style={[styles.small, { color: colors.red, flex: 1 }]}>{error}</Text>
        </Animated.View>
      ) : hint ? (
        <Text style={styles.small}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: V; label: string; icon?: IconName }[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <View style={styles.segment}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, on && styles.segmentOn]}>
            {o.icon ? <Icon name={o.icon} size={15} color={on ? colors.ink : colors.muted} /> : null}
            <Text
              numberOfLines={1}
              style={{ fontFamily: font.bold, fontSize: 13, color: on ? colors.ink : colors.muted }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------------------------------------------------------------- Feedback */

export function Banner({
  children,
  tone = 'amber',
  icon,
  action,
}: {
  children: ReactNode;
  tone?: 'amber' | 'red' | 'green' | 'blue';
  icon?: IconName;
  action?: ReactNode;
}) {
  const map = {
    red: ['#FFE8E1', '#A42E14', 'alert'],
    green: ['#DCF7EE', '#0A5E47', 'check'],
    amber: [colors.amberBg, colors.amberInk, 'sparkle'],
    blue: ['#EEEBFF', '#4326D9', 'sparkle'],
  } as const;
  const [bg, fg, defIcon] = map[tone];
  return (
    <Animated.View
      entering={FadeInDown.duration(260)}
      style={{ backgroundColor: bg, borderRadius: radius.md, padding: 12, flexDirection: 'row', gap: 10 }}>
      <View style={{ paddingTop: 1 }}>
        <Icon name={icon ?? defIcon} size={18} color={fg} />
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={[styles.body, { color: fg, fontSize: 13, lineHeight: 19 }]}>{children}</Text>
        {action}
      </View>
    </Animated.View>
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
      <Text style={{ color: textOn(colorFor(id)), fontFamily: font.extrabold, fontSize: size * 0.4 }}>
        {initials(name)}
      </Text>
    </View>
  );
}

export function AvatarStack({
  people,
  size = 28,
  ring = '#fff',
  max = 4,
}: {
  people: { id: string; name: string }[];
  size?: number;
  ring?: string;
  max?: number;
}) {
  const extra = people.length - max;
  return (
    <View style={{ flexDirection: 'row', paddingLeft: 8 }}>
      {people.slice(0, max).map((p) => (
        <View key={p.id} style={{ marginLeft: -8 }}>
          <Avatar id={p.id} name={p.name} size={size} ring={ring} />
        </View>
      ))}
      {extra > 0 ? (
        <View
          style={{
            marginLeft: -8,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: '#EFE7DB',
            borderWidth: 2,
            borderColor: ring,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text style={{ fontFamily: font.bold, fontSize: size * 0.36, color: colors.inkSoft }}>+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Pulsing grey block shown while loading. */
export function Skeleton({
  width = '100%',
  height = 16,
  r = 8,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  r?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const o = useSharedValue(0.5);
  useEffect(() => {
    o.set(withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.5, { duration: 700 })), -1));
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: '#E8E6F2' }, anim, style]} />;
}

export function EmptyState({
  art,
  title,
  body,
  action,
}: {
  art?: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, gap: 10 }}>
      {art}
      <T variant="h3" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T variant="eyebrow" style={{ textAlign: 'center', maxWidth: 360, lineHeight: 20 }}>
        {body}
      </T>
      {action ? <View style={{ marginTop: 6, alignSelf: 'stretch', alignItems: 'center' }}>{action}</View> : null}
    </Card>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 28, gap: 10 }}>
      <IconBubble name="alert" color={colors.red} bg="#FFE8E1" size={48} />
      <T variant="h3">Có lỗi xảy ra</T>
      <T variant="eyebrow" style={{ textAlign: 'center' }}>
        {message}
      </T>
      {onRetry ? <Button title="Thử lại" icon="refresh" kind="secondary" size="sm" onPress={onRetry} /> : null}
    </Card>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 40 }}>
      <ActivityIndicator color={colors.ink} />
    </View>
  );
}

/* ---------------------------------------------------------------- Styles */

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1 },
  screenInner: { width: '100%', alignSelf: 'center', padding: 20, paddingBottom: 40, gap: 16 },
  footer: {
    backgroundColor: 'rgba(243,245,249,0.96)',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
  },
  display: { fontFamily: font.display, fontSize: 34, letterSpacing: -0.8, lineHeight: 40, color: colors.ink },
  h1: { fontFamily: font.display, fontSize: 32, letterSpacing: -1, lineHeight: 38, color: colors.ink },
  h2: { fontFamily: font.display, fontSize: 20, letterSpacing: -0.4, color: colors.ink },
  h3: { fontFamily: font.bold, fontSize: 16, color: colors.ink },
  body: { fontFamily: font.regular, fontSize: 15, color: colors.ink },
  label: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  small: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  eyebrow: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  caps: { fontFamily: font.bold, fontSize: 11, letterSpacing: 0.8, color: colors.muted, textTransform: 'uppercase' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12, ...shadow.card },
  cardDark: { backgroundColor: colors.ink },
  inputWrap: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderRadius: radius.sm,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    minHeight: 46,
    fontFamily: font.regular,
    fontSize: 15,
    color: colors.ink,
  },
  segment: { flexDirection: 'row', backgroundColor: '#EFE7DB', borderRadius: 12, padding: 3, gap: 3 },
  segmentItem: {
    flexGrow: 1,
    flexBasis: 'auto',
    minHeight: 40,
    borderRadius: 10,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  segmentOn: { backgroundColor: '#fff', ...shadow.card },
  btn: {
    minHeight: 50,
    borderRadius: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSm: { minHeight: 44, paddingHorizontal: 14 },
  btn_primary: { backgroundColor: colors.accent },
  btn_dark: { backgroundColor: colors.ink },
  btn_secondary: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.border },
  btn_ghost: { backgroundColor: 'transparent' },
  btn_danger: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: '#FFCDBF' },
  btn_light: { backgroundColor: '#fff' },
  btn_coral: { backgroundColor: colors.coral },
  btnText: { fontFamily: font.bold, fontSize: 15 },
});
