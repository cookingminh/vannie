import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, font } from '@/lib/theme';

import { IconButton } from './ui';

/** Thanh trên cùng: nút quay lại, tiêu đề, hành động bên phải. */
export function TopBar({
  title,
  right,
  close,
  tone = 'light',
}: {
  title?: string;
  right?: ReactNode;
  close?: boolean;
  tone?: 'light' | 'clear';
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 8 }, tone === 'light' && { backgroundColor: colors.bg }]}>
      <View style={styles.inner}>
        <IconButton
          icon={close ? 'x' : 'arrowLeft'}
          label={close ? 'Đóng' : 'Quay lại'}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingHorizontal: 16, paddingBottom: 8, zIndex: 10 },
  inner: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center' },
  title: { flex: 1, fontFamily: font.bold, fontSize: 16, color: colors.ink, textAlign: 'center' },
});
