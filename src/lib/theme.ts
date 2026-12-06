// "Hè rực rỡ" palette and type from the approved mockup (Brand page).
export const palette = {
  purple: '#5B3DF5',
  purpleLight: '#EEEBFF',
  purpleDark: '#4326D9',
  purpleMist: '#E4DEFF',
  coral: '#FF6B4A',
  coralLight: '#FFE8E1',
  coralDark: '#C2391C',
  sun: '#FFC93C',
  sunLight: '#FFF5D6',
  sunDark: '#7A5200',
  mint: '#22C79A',
  mintLight: '#DCF7EE',
  mintDark: '#0A7A5C',
  sky: '#3BA8FF',
  skyLight: '#E2F2FF',
  skyDark: '#0B63B0',
};

export const colors = {
  /** Warm sand, like a beach in the afternoon (was a cool lavender grey). */
  bg: '#FBF5EC',
  card: '#FFFFFF',
  ink: '#1C1838',
  inkSoft: '#2E2950',
  muted: '#625C74',
  mutedOnDark: '#C9C6E0',
  line: '#F0E8DC',
  border: '#E3D9CB',
  /** Main action colour (buttons, links, highlights). */
  accent: palette.purple,
  /** Secondary highlight: the tilted + button, logo underline, overspend. */
  coral: palette.coral,
  blue: palette.purpleDark,
  green: palette.mintDark,
  red: palette.coralDark,
  amberBg: palette.sunLight,
  amberInk: palette.sunDark,
};

/** Trip cover choices. Stored on the trip as the main hex. */
export const tripColors = [palette.purple, palette.coral, palette.mint, palette.sky, palette.sun, '#1C1838'];

export const avatarColors = [palette.sun, palette.coral, palette.mint, palette.sky, palette.purple, '#B9ACFF'];

const covers: Record<string, { main: string; light: string; dark: string; sun: string }> = {
  [palette.purple]: { main: palette.purple, light: palette.purpleLight, dark: palette.purpleDark, sun: palette.sun },
  [palette.coral]: { main: palette.coral, light: palette.coralLight, dark: palette.coralDark, sun: palette.purple },
  [palette.mint]: { main: palette.mint, light: palette.mintLight, dark: palette.mintDark, sun: palette.sun },
  [palette.sky]: { main: palette.sky, light: palette.skyLight, dark: palette.skyDark, sun: palette.coral },
  [palette.sun]: { main: palette.sun, light: palette.sunLight, dark: palette.sunDark, sun: palette.coral },
  '#1C1838': { main: '#1C1838', light: '#EFE7DB', dark: '#1C1838', sun: palette.sun },
};

// Trips created before the palette change keep working.
const legacy: Record<string, string> = {
  '#1F4FD8': palette.sky,
  '#6D3FD6': palette.purple,
  '#0B7A66': palette.mint,
  '#C2410C': palette.coral,
  '#B8326F': palette.coral,
  '#12213A': '#1C1838',
};

/** Colours to draw a trip cover with, from its stored cover colour. */
export function coverTheme(hex: string | null | undefined) {
  const key = (hex ?? '').toUpperCase();
  const main = covers[key] ? key : (legacy[key] ?? palette.purple);
  const c = covers[main];
  return { ...c, on: textOn(c.main) };
}

/** Readable text colour on a filled background from the palette. */
export function textOn(bg: string) {
  const light = [palette.coral, palette.sun, palette.mint, palette.sky, '#B9ACFF'];
  return light.includes(bg.toUpperCase()) ? '#1C1838' : '#FFFFFF';
}

export const font = {
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  semibold: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
  extrabold: 'BeVietnamPro_800ExtraBold',
  /** Headlines and big numbers: a grotesque with some character. */
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  displaySemi: 'BricolageGrotesque_600SemiBold',
  logo: 'Sacramento_400Regular',
};

export const radius = { sm: 12, md: 16, lg: 22, xl: 28 };

// Shadows carry a warm tint (light from the top left), never flat grey.
export const shadow = {
  card: { boxShadow: '0 1px 0 rgba(120,84,40,0.06), 0 6px 18px -6px rgba(120,84,40,0.16)' },
  hover: { boxShadow: '0 2px 0 rgba(120,84,40,0.06), 0 16px 30px -10px rgba(120,84,40,0.26)' },
  raised: { boxShadow: '0 14px 34px -8px rgba(60,36,30,0.22)' },
  purple: { boxShadow: '0 18px 36px rgba(91,61,245,0.35)' },
  coral: { boxShadow: '0 12px 24px rgba(255,107,74,0.45)' },
} as const;
