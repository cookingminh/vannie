import { createElement, useState } from 'react';
import { Text, View } from 'react-native';

import { colors, font, radius } from '@/lib/theme';

import { Icon } from './icon';

type Props = { label: string; value: string | null; onChange: (iso: string | null) => void; error?: string | null };

/** Web: dùng ô chọn ngày của trình duyệt, khoác giao diện giống Field. */
export function DateField({ label, value, onChange, error }: Props) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.red : focused ? colors.blue : colors.border;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: font.bold, fontSize: 13, color: colors.ink }}>{label}</Text>
      <View
        style={{
          minHeight: 50,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          borderWidth: 1.5,
          borderColor,
          borderRadius: radius.sm,
          backgroundColor: '#fff',
          paddingLeft: 14,
          paddingRight: 8,
          boxShadow: focused && !error ? '0 0 0 4px rgba(31,79,216,0.12)' : undefined,
        }}>
        <Icon name="calendar" size={18} color={focused ? colors.blue : colors.muted} />
        {createElement('input', {
          type: 'date',
          'aria-label': label,
          value: value ?? '',
          onFocus: () => setFocused(true),
          onBlur: () => setFocused(false),
          onChange: (e: { target: { value: string } }) => onChange(e.target.value || null),
          style: {
            flex: 1,
            minWidth: 0,
            height: 46,
            border: 0,
            outline: 'none',
            background: 'transparent',
            fontFamily: `${font.medium}, system-ui, sans-serif`,
            fontSize: 15,
            color: value ? colors.ink : '#8C95A6',
          },
        })}
      </View>
      {error ? <Text style={{ fontFamily: font.medium, fontSize: 12, color: colors.red }}>{error}</Text> : null}
    </View>
  );
}
