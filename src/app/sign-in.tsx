import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/auth-shell';
import { Banner, Button, Field, T } from '@/components/ui';
import { friendlyError, isValidEmail } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font } from '@/lib/theme';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (!isValidEmail(email)) return setEmailError('Email chưa đúng định dạng.');
    if (!password) return setError('Nhập mật khẩu của bạn.');
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(friendlyError(error));
    // Thành công: Stack.Protected tự chuyển sang danh sách chuyến đi.
  }

  return (
    <AuthShell title="Chào mừng trở lại" subtitle="Đăng nhập để xem các chuyến đi của bạn và cả nhóm.">
      <Field
        label="Email"
        icon="mail"
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          setEmailError(null);
        }}
        onBlur={() => email && !isValidEmail(email) && setEmailError('Email chưa đúng định dạng.')}
        error={emailError}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        placeholder="ban@vidu.com"
        returnKeyType="next"
      />
      <Field
        label="Mật khẩu"
        icon="lock"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        placeholder="Mật khẩu của bạn"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      {error ? <Banner tone="red">{error}</Banner> : null}
      <Button title="Đăng nhập" iconRight="arrowRight" onPress={submit} loading={busy} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 4 }}>
        <T variant="eyebrow">Chưa có tài khoản?</T>
        <Link href="/sign-up" replace>
          <T style={{ fontFamily: font.bold, fontSize: 13, color: colors.blue }}>Tạo tài khoản</T>
        </Link>
      </View>
    </AuthShell>
  );
}
