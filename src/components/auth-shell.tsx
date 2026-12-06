import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, font, palette } from '@/lib/theme';

import { Logo, PaperPlane } from './brand';

import { Icon, type IconName } from './icon';
import { MapArt } from './illustrations';
import { T } from './ui';

const features: { icon: IconName; text: string }[] = [
  { icon: 'calendar', text: 'Lịch trình từng ngày cho cả nhóm' },
  { icon: 'wallet', text: 'Ngân sách dự kiến so với thực tế' },
  { icon: 'users', text: 'Mời bạn bè, cùng lên kế hoạch' },
];

function Brand({ light }: { light?: boolean }) {
  return <Logo size={44} color={light ? '#fff' : palette.purple} />;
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
            <View style={[styles.sun, { width: 260, height: 260, right: -70, top: -80 }]} />
            <View style={[styles.coralDot, { width: 54, height: 54, right: 190, top: 70 }]} />
            <PaperPlane size={34} color="#fff" delay={300} style={{ position: 'absolute', right: 60, top: 230 }} />
            <PaperPlane
              size={22}
              color={palette.sun}
              flip
              delay={1200}
              style={{ position: 'absolute', left: 40, bottom: 150 }}
            />
            <Brand light />
            <View style={{ gap: 18, maxWidth: 440 }}>
              <T style={styles.heroTitle}>Đi cùng nhau,{'\n'}tính toán nhẹ nhàng.</T>
              {features.map((f, i) => (
                <Animated.View key={f.icon} entering={FadeInDown.delay(200 + i * 90)} style={styles.feature}>
                  <View style={styles.featureIcon}>
                    <Icon name={f.icon} size={18} color="#fff" />
                  </View>
                  <T style={{ fontFamily: font.semibold, fontSize: 15, color: '#E4DEFF' }}>{f.text}</T>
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
            <View style={[styles.sun, { width: 150, height: 150, right: -40, top: -40 }]} />
            <View style={[styles.coralDot, { width: 34, height: 34, right: 96, top: 60 }]} />
            <PaperPlane size={26} color="#fff" delay={300} style={{ position: 'absolute', right: 150, top: 40 }} />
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
  heroSide: {
    width: '44%',
    maxWidth: 620,
    backgroundColor: palette.purple,
    padding: 48,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  sun: { position: 'absolute', borderRadius: 999, backgroundColor: palette.sun },
  coralDot: { position: 'absolute', borderRadius: 999, backgroundColor: palette.coral },
  heroArt: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 360, opacity: 0.45 },
  heroTitle: { fontFamily: font.extrabold, fontSize: 40, lineHeight: 48, letterSpacing: -1, color: '#fff' },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wideForm: { flexGrow: 1, justifyContent: 'center', padding: 48 },
  formCol: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 24 },
  heroTop: { backgroundColor: palette.purple, overflow: 'hidden' },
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
