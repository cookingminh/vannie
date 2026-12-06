import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { CATEGORIES } from '@/lib/categories';
import { fromMin, hhmm, nowMinutes, todayISO, toMin } from '@/lib/dates';
import { colors, font, palette } from '@/lib/theme';

import { useTrip } from './trip-context';

/**
 * The "+" menu: log a purchase right now (a spending diary), plan something,
 * or add an expense for another day.
 */
export function AddMenu({
  open,
  onClose,
  anchor,
}: {
  open: boolean;
  onClose: () => void;
  /** Phone: above the bottom "+" button. Wide: under the top bar's button. */
  anchor: { bottom: number } | { top: number; right: number };
}) {
  const t = useTrip();
  const go = (fn: () => void) => {
    onClose();
    fn();
  };
  // Something on the plan right now: offer to log straight against it.
  const now = nowMinutes();
  const today = todayISO();
  const live = t.activities.find((a) => {
    if (a.day !== today || !a.start_time) return false;
    const s = toMin(a.start_time)!;
    return now >= s && now < (toMin(a.end_time) ?? s + 60);
  });
  const items: {
    key: string;
    icon: IconName;
    title: string;
    sub: string;
    bg: string;
    fg: string;
    run: () => void;
    kbd?: string;
  }[] = [
    ...(live
      ? [
          {
            key: 'live',
            icon: CATEGORIES[live.category].icon,
            title: `Ghi cho ${live.title}`,
            sub: `Đang diễn ra · ${hhmm(live.start_time)}${live.end_time ? `–${hhmm(live.end_time)}` : ''}`,
            bg: palette.sun,
            fg: palette.sunDark,
            run: () => t.openEditor({ kind: 'expense', activity: live, time: fromMin(now) }),
          },
        ]
      : []),
    {
      key: 'now',
      icon: 'wallet',
      title: 'Ghi chi tiêu ngay',
      sub: `Vừa mua gì đó? Ghi lúc ${fromMin(nowMinutes())} hôm nay`,
      bg: palette.coral,
      fg: '#fff',
      run: () => t.openEditor({ kind: 'expense', now: true }),
      kbd: 'N',
    },
    {
      key: 'plan',
      icon: 'calendar',
      title: 'Lên kế hoạch',
      sub: 'Thêm hoạt động vào lịch trình',
      bg: palette.purple,
      fg: '#fff',
      run: () => t.openEditor({ kind: 'activity', day: t.focusDay ?? undefined }),
    },
    {
      key: 'stay',
      icon: 'catStay',
      title: 'Thêm chỗ ở',
      sub: 'Khách sạn, homestay cho những đêm nào',
      bg: palette.mintLight,
      fg: palette.mintDark,
      run: () => t.openEditor({ kind: 'stay' }),
    },
    {
      key: 'other',
      icon: 'plus',
      title: 'Khoản chi khác',
      sub: 'Chọn ngày, người trả, chia cho ai',
      bg: palette.purpleLight,
      fg: palette.purpleDark,
      run: () => t.openEditor({ kind: 'expense' }),
    },
  ];
  const top = 'top' in anchor;
  return (
    <Modal transparent visible={open} animationType="none" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Đóng" style={StyleSheet.absoluteFill} onPress={onClose}>
        <Animated.View entering={FadeIn.duration(150)} style={[StyleSheet.absoluteFill, styles.backdrop]} />
      </Pressable>
      <Animated.View
        entering={(top ? FadeInDown : FadeInUp).duration(200)}
        style={[
          styles.menu,
          top
            ? { top: anchor.top, right: anchor.right, width: 320 }
            : { bottom: (anchor as { bottom: number }).bottom, left: 16, right: 16 },
        ]}>
        {items.map((x) => (
          <Pressable
            key={x.key}
            accessibilityRole="button"
            onPress={() => go(x.run)}
            style={({ pressed, hovered }) => [styles.item, (pressed || hovered) && { backgroundColor: colors.bg }]}>
            <View style={[styles.icon, { backgroundColor: x.bg }]}>
              <Icon name={x.icon} size={20} color={x.fg} strokeWidth={2.4} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title}>{x.title}</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {x.sub}
              </Text>
            </View>
            {x.kbd && top ? (
              <View style={styles.kbd}>
                <Text style={styles.kbdText}>{x.kbd}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(28,24,56,0.28)' },
  menu: {
    position: 'absolute',
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 8,
    gap: 2,
    boxShadow: '0 18px 40px rgba(28,24,56,0.25)',
    maxWidth: 420,
    alignSelf: 'center',
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  kbd: {
    minWidth: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: '#DED6CA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kbdText: { fontFamily: font.bold, fontSize: 12, color: colors.muted },
  title: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
});
