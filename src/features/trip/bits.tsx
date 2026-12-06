import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { CATEGORIES } from '@/lib/categories';
import { colorFor, initials } from '@/lib/format';
import { colors, font, radius, shadow, textOn } from '@/lib/theme';
import type { Category } from '@/lib/types';

/** Rounded progress bar that grows in on mount and animates on change. */
export function Bar({
  pct,
  color,
  track = '#EFE7DB',
  height = 8,
  delay = 0,
}: {
  pct: number;
  color: string;
  track?: string;
  height?: number;
  delay?: number;
}) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.set(withDelay(delay, withTiming(Math.max(0, Math.min(100, pct)), { duration: 700 })));
  }, [pct, delay, w]);
  const anim = useAnimatedStyle(() => ({ width: `${w.get()}%` }));
  return (
    <View style={{ height, borderRadius: 99, backgroundColor: track, overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', borderRadius: 99, backgroundColor: color }, anim]} />
    </View>
  );
}

export function CatBubble({ cat, size = 40 }: { cat: Category; size?: number }) {
  const c = CATEGORIES[cat];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: c.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Icon name={c.icon} size={size * 0.5} color={c.color} />
    </View>
  );
}

/** Category chip used in forms (pill or tile). */
export function CatChip({
  cat,
  on,
  onPress,
  tile,
}: {
  cat: Category;
  on: boolean;
  onPress: () => void;
  tile?: boolean;
}) {
  const c = CATEGORIES[cat];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={c.name}
      onPress={onPress}
      style={[
        tile ? styles.catTile : styles.catPill,
        { borderColor: on ? c.color : '#E3D9CB', backgroundColor: on ? c.bg : '#fff' },
      ]}>
      <Icon name={c.icon} size={tile ? 20 : 15} color={c.color} strokeWidth={2.2} />
      <Text style={styles.catText}>{c.name}</Text>
    </Pressable>
  );
}

export function StatBox({ label, value, tone, grow }: { label: string; value: string; tone?: string; grow?: number }) {
  return (
    <View style={[styles.stat, grow ? { flex: grow } : null]}>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.statValue, tone ? { color: tone } : null]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/** Round initial avatar that can be selected (payer / split pickers). */
export function PersonChip({
  id,
  name,
  on,
  onPress,
  size = 40,
  showName,
}: {
  id: string;
  name: string;
  on: boolean;
  onPress: () => void;
  size?: number;
  showName?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={name}
      onPress={onPress}
      style={{ alignItems: 'center', gap: 4 }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colorFor(id),
          alignItems: 'center',
          justifyContent: 'center',
          opacity: on ? 1 : 0.35,
          boxShadow: on ? `0 0 0 3px #fff, 0 0 0 5px ${colorFor(id)}` : undefined,
        }}>
        <Text style={{ color: textOn(colorFor(id)), fontFamily: font.extrabold, fontSize: size * 0.36 }}>
          {initials(name)}
        </Text>
      </View>
      {showName ? (
        <Text
          numberOfLines={1}
          style={{ fontFamily: font.semibold, fontSize: 11, color: on ? colors.ink : colors.muted, maxWidth: 60 }}>
          {name}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function PageTitle({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}>
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 160 }}>
        <Text style={styles.h1} numberOfLines={1}>
          {title}
        </Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** White rounded row/card that can be pressed. */
export function PressCard({
  children,
  onPress,
  style,
  label,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.pressCard,
        hovered && onPress && !pressed ? { ...shadow.hover, transform: [{ translateY: -2 }] } : null,
        pressed && { transform: [{ scale: 0.985 }], opacity: 0.92 },
        style,
      ]}>
      {children}
    </Pressable>
  );
}

/** Dashed "add something" button from the mockup. */
export function DashedButton({
  title,
  onPress,
  icon = 'plus',
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.dashed, pressed && { backgroundColor: '#EFE7DB' }]}>
      <Icon name={icon} size={18} color={colors.ink} strokeWidth={2.4} />
      <Text style={{ fontFamily: font.bold, fontSize: 14, color: colors.ink }}>{title}</Text>
    </Pressable>
  );
}

export function SmallLabel({ children }: { children: ReactNode }) {
  return <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.muted }}>{children}</Text>;
}

const styles = StyleSheet.create({
  catPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 99,
    minHeight: 38,
    paddingHorizontal: 12,
  },
  catTile: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 4,
    minWidth: 66,
  },
  catText: { fontFamily: font.bold, fontSize: 12, color: colors.ink },
  stat: { flex: 1, backgroundColor: colors.bg, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, gap: 1 },
  statLabel: { fontFamily: font.semibold, fontSize: 11, color: colors.muted },
  statValue: { fontFamily: font.extrabold, fontSize: 14, color: colors.ink },
  h1: { fontFamily: font.display, fontSize: 32, letterSpacing: -1, lineHeight: 38, color: colors.ink },
  sub: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  pressCard: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 16,
    ...shadow.card,
    transitionDuration: '180ms',
  } as object,
  dashed: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#9C99B5',
    borderRadius: radius.md,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
