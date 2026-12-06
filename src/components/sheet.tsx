import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, SlideInDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, font, radius, shadow } from '@/lib/theme';

import { IconButton } from './ui';

/** Bottom sheet on phones, centered dialog on wide web screens. */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Pinned below the scrolling content (primary actions). */
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const centered = width >= 720;
  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {visible ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.root, centered && { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
          <Animated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, styles.backdrop]}>
            <Pressable accessibilityLabel="Đóng" style={StyleSheet.absoluteFill} onPress={onClose} />
          </Animated.View>
          <Animated.View
            entering={centered ? ZoomIn.springify().damping(20) : SlideInDown.springify().damping(22).stiffness(200)}
            style={[
              styles.sheet,
              centered ? styles.centered : { paddingBottom: insets.bottom + 16 },
              { maxHeight: height * 0.9 },
            ]}>
            {!centered ? <View style={styles.grabber} /> : null}
            <View style={styles.head}>
              <Text style={styles.title}>{title}</Text>
              <IconButton icon="x" label="Đóng" onPress={onClose} bg={colors.bg} size={40} />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 8 }}>
              {children}
            </ScrollView>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(18,33,58,0.45)' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
    ...shadow.raised,
  },
  centered: { width: '100%', maxWidth: 520, borderRadius: radius.xl, padding: 24 },
  footer: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12, gap: 8 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 99, backgroundColor: '#D5DAE3', marginBottom: 4 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: font.extrabold, fontSize: 20, color: colors.ink },
});
