import { useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';

import { normalizeTime } from '@/lib/dates';
import { colors, font, palette, radius } from '@/lib/theme';

type Props = { label: string; value: string; onChange: (hhmm: string) => void };

/**
 * Type a time the way you'd say it: 9:30, 930, 9h30, 21.15. The parent gets a clean HH:MM as soon as
 * the text makes sense (so saving without leaving the field still keeps it), and the field tidies
 * itself on blur. Used on web too: the browser's time input loses half-typed times in 12-hour locales.
 */
export function TimeField({ label, value, onChange }: Props) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    if (normalizeTime(text) !== value) setText(value);
  }
  const parsed = normalizeTime(text);
  const bad = !!text.trim() && !parsed;
  const preview = parsed && parsed !== text.trim() ? parsed : null;

  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.muted }}>{label}</Text>
      <View>
        <TextInput
          accessibilityLabel={label}
          value={text}
          placeholder="VD: 9:30"
          placeholderTextColor="#8E8BA8"
          inputMode="numeric"
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
          maxLength={6}
          onFocus={() => setFocused(true)}
          onChangeText={(s) => {
            setText(s);
            const t = normalizeTime(s);
            if (t) {
              setPrev(t);
              onChange(t);
            } else if (!s.trim()) {
              setPrev('');
              onChange('');
            }
          }}
          onBlur={() => {
            setFocused(false);
            if (parsed) setText(parsed);
          }}
          style={[
            {
              height: 48,
              borderWidth: 1.5,
              borderColor: bad ? palette.coral : focused ? colors.blue : '#E3D9CB',
              borderRadius: radius.sm,
              paddingHorizontal: 12,
              paddingRight: preview ? 64 : 12,
              fontFamily: font.bold,
              fontSize: 15,
              color: colors.ink,
              backgroundColor: '#fff',
            },
            Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
          ]}
        />
        {preview && focused ? (
          <Text
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: 12,
              top: 14,
              fontFamily: font.bold,
              fontSize: 13,
              color: palette.mintDark,
            }}>
            → {preview}
          </Text>
        ) : null}
      </View>
      {bad ? (
        <Text style={{ fontFamily: font.medium, fontSize: 11, color: palette.coralDark }}>
          Chưa hiểu giờ này. Gõ kiểu 9:30, 930 hoặc 21h15.
        </Text>
      ) : null}
    </View>
  );
}
