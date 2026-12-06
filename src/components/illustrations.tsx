import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

/** Bản đồ cách điệu như trong mockup: đường trắng, hồ xanh, ghim địa điểm. */
export function MapArt({
  width = 320,
  height = 200,
  dark = false,
  pins = true,
}: {
  width?: number | string;
  height?: number;
  dark?: boolean;
  /** false: chỉ vẽ đường và hồ, kéo giãn để phủ kín (dùng cho bìa rộng). */
  pins?: boolean;
}) {
  const road = dark ? 'rgba(255,255,255,0.10)' : '#fff';
  const land = dark ? 'transparent' : '#E4EDE0';
  return (
    <Svg
      width={width}
      height={height}
      viewBox="0 0 320 200"
      preserveAspectRatio={pins ? 'xMidYMid slice' : 'none'}
      aria-hidden>
      <Rect width="320" height="200" fill={land} />
      <Path d="M-10 50 C 70 75, 130 20, 190 55 S 300 40, 330 70" fill="none" stroke={road} strokeWidth={9} />
      <Path d="M60 -10 C 80 70, 40 130, 100 210" fill="none" stroke={road} strokeWidth={11} />
      <Path d="M-10 150 C 90 130, 210 175, 330 140" fill="none" stroke={road} strokeWidth={7} />
      <Path
        d="M140 85 C 152 66, 204 63, 212 85 C 221 106, 180 120, 160 114 C 140 108, 132 99, 140 85 Z"
        fill={dark ? 'rgba(157,186,243,0.22)' : '#B9D7EF'}
      />
      <Ellipse cx="275" cy="172" rx="56" ry="30" fill={dark ? 'rgba(94,224,184,0.14)' : '#CFE3C5'} />
      {pins ? (
        <>
          <Circle cx="176" cy="88" r="9" fill="#0B7A66" stroke="#fff" strokeWidth={3} />
          <Circle cx="104" cy="120" r="8" fill="#fff" stroke="#E8492F" strokeWidth={3} />
          <Circle cx="250" cy="48" r="8" fill="#fff" stroke="#E8492F" strokeWidth={3} />
          <Rect x="214" y="122" width="18" height="18" rx="5" fill="#6D3FD6" stroke="#fff" strokeWidth={3} />
          <Circle cx="40" cy="168" r="7" fill="#0B7A66" stroke="#fff" strokeWidth={3} />
        </>
      ) : null}
    </Svg>
  );
}

/** Hình minh hoạ trạng thái trống: vali + ghim. */
export function SuitcaseArt({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" aria-hidden>
      <Circle cx="60" cy="60" r="56" fill="#EAF0FC" />
      <Rect x="44" y="26" width="32" height="16" rx="6" fill="none" stroke="#12213A" strokeWidth={5} />
      <Rect x="26" y="38" width="68" height="54" rx="12" fill="#1F4FD8" />
      <Rect x="26" y="58" width="68" height="8" fill="#163A9E" />
      <Rect x="40" y="38" width="7" height="54" fill="#E8492F" />
      <Rect x="73" y="38" width="7" height="54" fill="#E8492F" />
      <Circle cx="40" cy="96" r="4" fill="#12213A" />
      <Circle cx="80" cy="96" r="4" fill="#12213A" />
      <Path d="M96 16c-6 0-10 4.6-10 10 0 7.3 10 16 10 16s10-8.7 10-16c0-5.4-4-10-10-10z" fill="#E8492F" />
      <Circle cx="96" cy="26" r="3.5" fill="#fff" />
    </Svg>
  );
}
