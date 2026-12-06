import { useEffect, useId } from 'react';
import { Platform } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .35 0 0 0 0 .22 0 0 0 0 .1 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/**
 * Web only: a fine paper grain over the whole app so flat colour fields don't
 * look sterile, smooth scrolling, and a visible keyboard focus ring.
 */
export function useWebSurface() {
  useEffect(() => {
    if (Platform.OS !== 'web' || document.getElementById('vannie-surface')) return;
    const s = document.createElement('style');
    s.id = 'vannie-surface';
    s.textContent = `
      html { scroll-behavior: smooth; }
      body::after { content: ''; position: fixed; inset: 0; pointer-events: none; z-index: 2147483000;
        background-image: ${GRAIN}; opacity: .045; mix-blend-mode: multiply; }
      :focus-visible { outline: 2.5px solid #FF6B4A; outline-offset: 2px; border-radius: 10px; }
      * { font-variant-numeric: tabular-nums; }
    `;
    document.head.appendChild(s);
  }, []);
}

/**
 * Soft light blobs for coloured hero cards, so a block of colour has depth
 * (sun glow top right, a cooler bounce bottom left). Place it first inside a
 * card with overflow hidden.
 */
export function Glow({
  warm = '#FFC93C',
  cool = '#FF6B4A',
  strength = 0.55,
}: {
  warm?: string;
  cool?: string;
  strength?: number;
}) {
  const id = useId().replace(/:/g, '');
  return (
    <Svg
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      width="100%"
      height="100%"
      viewBox="0 0 400 240"
      preserveAspectRatio="none">
      <Defs>
        <RadialGradient id={`w${id}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={warm} stopOpacity={strength} />
          <Stop offset="1" stopColor={warm} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={`c${id}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={cool} stopOpacity={strength * 0.75} />
          <Stop offset="1" stopColor={cool} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={370} cy={10} r={190} fill={`url(#w${id})`} />
      <Circle cx={30} cy={250} r={170} fill={`url(#c${id})`} />
    </Svg>
  );
}
