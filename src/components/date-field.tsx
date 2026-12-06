import { useState } from 'react';

import { isoToViDate, viDateToISO } from '@/lib/format';

import { Field } from './ui';

type Props = {
  label: string;
  value: string | null;
  onChange: (iso: string | null) => void;
  error?: string | null;
};

/** Điện thoại: nhập DD/MM/YYYY. (Bản web dùng ô chọn ngày của trình duyệt: date-field.web.tsx) */
export function DateField({ label, value, onChange, error }: Props) {
  const [text, setText] = useState(isoToViDate(value));
  const [localError, setLocalError] = useState<string | null>(null);
  return (
    <Field
      label={label}
      value={text}
      icon="calendar"
      placeholder="DD/MM/YYYY"
      keyboardType="numbers-and-punctuation"
      maxLength={10}
      error={error ?? localError}
      onChangeText={(t) => {
        setText(t);
        if (!t.trim()) {
          setLocalError(null);
          onChange(null);
          return;
        }
        const iso = viDateToISO(t);
        setLocalError(iso || t.length < 10 ? null : 'Ngày không hợp lệ');
        onChange(iso);
      }}
    />
  );
}
