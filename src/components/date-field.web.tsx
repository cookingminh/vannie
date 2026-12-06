import { createElement } from 'react';
import { Text, View } from 'react-native';

import { colors, font } from '@/lib/theme';

type Props = {
  label: string;
  value: string | null;
  onChange: (iso: string | null) => void;
  error?: string | null;
};

export function DateField({ label, value, onChange, error }: Props) {
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <Text style={{ fontFamily: font.bold, fontSize: 13, color: colors.ink }}>{label}</Text>
      {createElement('input', {
        type: 'date',
        'aria-label': label,
        value: value ?? '',
        onChange: (e: { target: { value: string } }) => onChange(e.target.value || null),
        style: {
          minHeight: 48,
          boxSizing: 'border-box',
          border: `1.5px solid ${error ? colors.red : colors.border}`,
          borderRadius: 12,
          padding: '0 14px',
          fontFamily: `${font.regular}, system-ui, sans-serif`,
          fontSize: 15,
          color: colors.ink,
          background: '#fff',
        },
      })}
      {error ? <Text style={{ fontFamily: font.medium, fontSize: 12, color: colors.red }}>{error}</Text> : null}
    </View>
  );
}
