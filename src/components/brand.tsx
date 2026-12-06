import { useEffect } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { font, palette } from '@/lib/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The "vannie" wordmark: Sacramento script in purple with a coral flight-path underline. */
export function Logo({ size = 44, color = palette.purple }: { size?: number; color?: string }) {
  const dash = useSharedValue(130);
  useEffect(() => {
    dash.set(withDelay(300, withTiming(0, { duration: 1100, easing: Easing.bezier(0.6, 0.1, 0.2, 1) })));
  }, [dash]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: dash.get() }));
  const w = size * 2.3;
  return (
    <View accessibilityRole="header" accessibilityLabel="vannie" style={{ paddingBottom: size * 0.12 }}>
      <Text
        style={{
          fontFamily: font.logo,
          fontSize: size,
          lineHeight: size * 1.15,
          color,
          paddingHorizontal: size * 0.08,
        }}>
        vannie
      </Text>
      <Svg
        width={w}
        height={size * 0.32}
        viewBox="0 0 96 14"
        style={{ position: 'absolute', left: size * 0.18, bottom: -size * 0.04 }}
        aria-hidden>
        <AnimatedPath
          d="M2 9 C 24 2, 50 14, 72 6 S 92 4, 94 5"
          fill="none"
          stroke={palette.coral}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={130}
          animatedProps={props}
        />
      </Svg>
    </View>
  );
}

/**
 * A small paper plane with a dashed trail, drifting gently. Purely decorative:
 * place it absolutely over cards and headers.
 */
export function PaperPlane({
  size = 28,
  color = palette.purple,
  trail = true,
  trailColor,
  flip = false,
  delay = 0,
  style,
}: {
  size?: number;
  color?: string;
  trail?: boolean;
  trailColor?: string;
  /** Fly to the left instead of the right. */
  flip?: boolean;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(
      withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
        ),
      ),
    );
  }, [t, delay]);
  const anim = useAnimatedStyle(() => ({
    transform: [
      { translateY: -6 * t.get() },
      { translateX: 4 * t.get() * (flip ? -1 : 1) },
      { rotate: `${(flip ? 1 : -1) * (4 + 6 * t.get())}deg` },
    ],
  }));
  const w = trail ? size * 2.6 : size;
  return (
    <Animated.View
      pointerEvents="none"
      aria-hidden
      style={[{ width: w, height: size, transform: flip ? [{ scaleX: -1 }] : undefined }, style]}>
      <Animated.View style={[{ flexDirection: 'row', alignItems: 'center' }, anim]}>
        {trail ? (
          <Svg width={size * 1.6} height={size} viewBox="0 0 48 30">
            <Path
              d="M2 24 C 14 30, 24 6, 46 14"
              fill="none"
              stroke={trailColor ?? color}
              strokeOpacity={0.5}
              strokeWidth={2}
              strokeLinecap="round"
              strokeDasharray="3 5"
            />
          </Svg>
        ) : null}
        <Svg width={size} height={size} viewBox="0 0 32 32">
          {/* Body, with the folded underside a shade darker. */}
          <Path d="M2 15 L30 3 L20 29 L15 19 Z" fill={color} />
          <Path d="M15 19 L30 3 L12 27 Z" fill="#000" fillOpacity={0.18} />
          <Path
            d="M2 15 L30 3 L15 19"
            fill="none"
            stroke="#fff"
            strokeOpacity={0.55}
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

export const MOTIFS = {
  hills: 'M0 44V26c8-6 14-10 22-4s12 4 18-4 16-6 28 2v24z',
  sea: 'M0 44V28c6 4 11 4 17 0s11-4 17 0 11 4 17 0 11-4 17 0v16z',
  city: 'M4 44V22h8v-8h8v14h6V10h10v18h6v-10h10v8h8v18z',
};

/** Picks a landscape for a trip from its destination text. */
export function motifFor(destination: string | null | undefined): keyof typeof MOTIFS {
  const d = (destination ?? '').toLowerCase();
  if (/(biển|đảo|phú quốc|nha trang|vũng tàu|hội an|đà nẵng|quy nhơn|côn đảo|beach|island|bay|vịnh)/.test(d))
    return 'sea';
  if (/(bangkok|sài gòn|hồ chí minh|hà nội|singapore|tokyo|seoul|sydney|city|thành phố)/.test(d)) return 'city';
  return 'hills';
}

/** Trip cover art: soft background, landscape silhouette and a sun dot. */
export function TripMotif({
  motif,
  light,
  main,
  sun,
  width,
  height,
}: {
  motif: keyof typeof MOTIFS;
  light: string;
  main: string;
  sun: string;
  width: number | `${number}%`;
  height: number;
}) {
  return (
    <View style={{ width, height, backgroundColor: light, overflow: 'hidden', justifyContent: 'flex-end' }}>
      <Svg width="100%" height={height * 0.66} viewBox="0 0 68 44" preserveAspectRatio="none" aria-hidden>
        <Path d={MOTIFS[motif]} fill={main} />
      </Svg>
      <View
        style={{
          position: 'absolute',
          top: height * 0.14,
          right: height * 0.16,
          width: height * 0.18,
          height: height * 0.18,
          borderRadius: height,
          backgroundColor: sun,
        }}
      />
    </View>
  );
}
