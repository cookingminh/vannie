import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, font } from '@/lib/theme';

import { Icon, type IconName } from './icon';
import { MapArt } from './illustrations';
import { T } from './ui';

const features: { icon: IconName; text: string }[] = [
  { icon: 'calendar', text: 'Lịch trình từng ngày cho cả nhóm' },
  { icon: 'wallet', text: 'Ngân sách dự kiến so với thực tế' },
  { icon: 'users', text: 'Mời bạn bè, cùng lên kế hoạch' },
];

function Brand({ light }: { light?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={[styles.logo, light && { backgroundColor: '#fff' }]}>
        <Icon name="mapPin" size={18} color={light ? colors.accent : '#fff'} strokeWidth={2.4} />
      </View>
      <T style={{ fontFamily: font.extrabold, fontSize: 18, color: light ? '#fff' : colors.ink }}>Đi đâu đó</T>
    </View>
  );
}

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const wide = width >= 920;

  const form = (
    <View style={styles.formCol}>
      <Animated.View entering={FadeInDown.duration(450)} style={{ gap: 6 }}>
        <T variant="display">{title}</T>
        <T variant="eyebrow" style={{ fontSize: 15, lineHeight: 22 }}>
          {subtitle}
        </T>
      </Animated.View>
      <Animated.View entering={FadeInDown.duration(450).delay(90)} style={{ gap: 16 }}>
        {children}
      </Animated.View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {wide ? (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <Animated.View entering={FadeIn.duration(600)} style={styles.heroSide}>
            <View style={styles.heroArt}>
              <MapArt width="100%" height={360} dark />
            </View>
            <Brand light />
            <View style={{ gap: 18, maxWidth: 440 }}>
              <T style={styles.heroTitle}>Đi cùng nhau,{'\n'}tính toán nhẹ nhàng.</T>
              {features.map((f, i) => (
                <Animated.View key={f.icon} entering={FadeInDown.delay(200 + i * 90)} style={styles.feature}>
                  <View style={styles.featureIcon}>
                    <Icon name={f.icon} size={18} color="#fff" />
                  </View>
                  <T style={{ fontFamily: font.semibold, fontSize: 15, color: '#DDE3EE' }}>{f.text}</T>
                </Animated.View>
              ))}
            </View>
            <T style={{ fontFamily: font.medium, fontSize: 12, color: colors.mutedOnDark }}>
              Cho chuyến đi sắp tới của bạn và hội bạn.
            </T>
          </Animated.View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.wideForm} keyboardShouldPersistTaps="handled">
            {form}
          </ScrollView>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={styles.heroTop}>
            <View style={StyleSheet.absoluteFill}>
              <MapArt width="100%" height={300} dark pins={false} />
            </View>
            <SafeAreaView edges={['top']}>
              <View style={{ padding: 24, paddingBottom: 64, gap: 28 }}>
                <Brand light />
                <Animated.View entering={FadeInDown.duration(500)}>
                  <T style={[styles.heroTitle, { fontSize: 28, lineHeight: 35 }]}>
                    Đi cùng nhau,{'\n'}tính toán nhẹ nhàng.
                  </T>
                </Animated.View>
              </View>
            </SafeAreaView>
          </View>
          <View style={styles.sheet}>{form}</View>
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSide: {
    width: '44%',
    maxWidth: 620,
    backgroundColor: colors.ink,
    padding: 48,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  heroArt: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 360, opacity: 0.45 },
  heroTitle: { fontFamily: font.extrabold, fontSize: 40, lineHeight: 48, letterSpacing: -1, color: '#fff' },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wideForm: { flexGrow: 1, justifyContent: 'center', padding: 48 },
  formCol: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 24 },
  heroTop: { backgroundColor: colors.ink, overflow: 'hidden' },
  sheet: {
    flex: 1,
    marginTop: -28,
    backgroundColor: colors.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 40,
  },
});
