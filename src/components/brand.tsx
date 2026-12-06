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
    <View accessibilityRole="header" accessibilityLabel="vannie">
      <Text
        style={{
          fontFamily: font.logo,
          fontSize: size,
          lineHeight: size * 1.1,
          color,
          paddingHorizontal: size * 0.08,
        }}>
        vannie
      </Text>
      <Svg
        width={w}
        height={size * 0.32}
        viewBox="0 0 96 14"
        // Sacramento sits high in its line box: the baseline is about 0.8em down.
        style={{ position: 'absolute', left: size * 0.14, top: size * 0.78 }}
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
 * A small folded paper plane trailing a dashed flight path. It glides in once, then the
 * dashes keep streaming behind it while the plane rides a very slight swell. Decorative only.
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
  const enter = useSharedValue(0);
  const bob = useSharedValue(0);
  const dash = useSharedValue(0);
  useEffect(() => {
    enter.set(withDelay(delay, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })));
    bob.set(
      withDelay(
        delay + 900,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 2600, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
        ),
      ),
    );
    dash.set(withRepeat(withTiming(-16, { duration: 1400, easing: Easing.linear }), -1));
  }, [enter, bob, dash, delay]);
  const planeStyle = useAnimatedStyle(() => ({
    opacity: enter.get(),
    transform: [{ translateX: (1 - enter.get()) * -size * 0.6 }, { translateY: -2.5 * bob.get() }],
  }));
  const trailStyle = useAnimatedStyle(() => ({ opacity: enter.get() }));
  const trailProps = useAnimatedProps(() => ({ strokeDashoffset: dash.get() }));
  const w = trail ? size * 2.5 : size;
  return (
    <View
      pointerEvents="none"
      aria-hidden
      style={[
        { width: w, height: size, flexDirection: 'row', alignItems: 'center' },
        flip && { transform: [{ scaleX: -1 }] },
        style,
      ]}>
      {trail ? (
        <Animated.View style={trailStyle}>
          <Svg width={size * 1.5} height={size} viewBox="0 0 48 32">
            <AnimatedPath
              d="M1 25 C 12 30, 24 12, 47 17"
              fill="none"
              stroke={trailColor ?? color}
              strokeOpacity={0.45}
              strokeWidth={2}
              strokeLinecap="round"
              strokeDasharray="1 7"
              animatedProps={trailProps}
            />
          </Svg>
        </Animated.View>
      ) : null}
      <Animated.View style={planeStyle}>
        <Svg width={size} height={size} viewBox="0 0 32 32">
          {/* Top wing, the folded body below it, and the small keel. */}
          <Path d="M2 16.5 L30 5 L13 19.5 Z" fill={color} />
          <Path d="M13 19.5 L30 5 L20 27 Z" fill={color} />
          <Path d="M13 19.5 L30 5 L20 27 Z" fill="#000" fillOpacity={0.16} />
          <Path d="M13 19.5 L15 26 L17.6 22.4 Z" fill="#000" fillOpacity={0.3} />
          <Path d="M13 19.5 L15 26 L17.6 22.4 Z" fill={color} fillOpacity={0.55} />
        </Svg>
      </Animated.View>
    </View>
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
