import { useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';

import { normalizeTime } from '@/lib/dates';
import { colors, font, radius } from '@/lib/theme';

type Props = { label: string; value: string; onChange: (hhmm: string) => void };

/** Native: type a time like 7:30 or 1930; it is tidied to HH:MM on blur. (Web: time-field.web.tsx) */
export function TimeField({ label, value, onChange }: Props) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    setText(value);
  }
  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.muted }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={text}
        placeholder="HH:MM"
        placeholderTextColor="#8E8BA8"
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric'}
        maxLength={5}
        onFocus={() => setFocused(true)}
        onChangeText={setText}
        onBlur={() => {
          setFocused(false);
          const t = normalizeTime(text);
          setText(t ?? '');
          onChange(t ?? '');
        }}
        style={{
          height: 48,
          borderWidth: 1.5,
          borderColor: focused ? colors.blue : '#E3D9CB',
          borderRadius: radius.sm,
          paddingHorizontal: 12,
          fontFamily: font.bold,
          fontSize: 15,
          color: colors.ink,
        }}
      />
    </View>
  );
}
