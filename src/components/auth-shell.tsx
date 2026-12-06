import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { colors } from '@/lib/theme';

import { Screen, T } from './ui';

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View
          style={{
            width: '100%',
            maxWidth: 420,
            alignSelf: 'center',
            gap: 20,
            paddingTop: 32,
          }}>
          <View style={{ gap: 6 }}>
            <T
              style={{
                fontFamily: 'BeVietnamPro_800ExtraBold',
                fontSize: 18,
                color: colors.accent,
              }}>
              Đi đâu đó
            </T>
            <T variant="h1">{title}</T>
            <T variant="eyebrow">{subtitle}</T>
          </View>
          {children}
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
