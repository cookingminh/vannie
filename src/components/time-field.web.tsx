import { createElement, useState } from 'react';
import { Text, View } from 'react-native';

import { colors, font, radius } from '@/lib/theme';

type Props = { label: string; value: string; onChange: (hhmm: string) => void };

/** Web: the browser's native time input, styled like the mockup. */
export function TimeField({ label, value, onChange }: Props) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.muted }}>{label}</Text>
      <View
        style={{
          borderWidth: 1.5,
          borderColor: focused ? colors.blue : '#E3D9CB',
          borderRadius: radius.sm,
          backgroundColor: '#fff',
          paddingHorizontal: 10,
          boxShadow: focused ? '0 0 0 4px rgba(31,79,216,0.12)' : undefined,
        }}>
        {createElement('input', {
          type: 'time',
          'aria-label': label,
          value,
          onFocus: () => setFocused(true),
          onBlur: () => setFocused(false),
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          style: {
            height: 44,
            border: 0,
            outline: 'none',
            background: 'transparent',
            fontFamily: `${font.bold}, system-ui, sans-serif`,
            fontSize: 15,
            color: value ? colors.ink : '#8E8BA8',
            width: '100%',
          },
        })}
      </View>
    </View>
  );
}
