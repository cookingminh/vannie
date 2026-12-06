import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/auth-shell';
import { Banner, Button, Card, Field, T } from '@/components/ui';
import { friendlyError } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) setError(friendlyError(error));
    // Thành công: Stack.Protected tự chuyển sang danh sách chuyến đi.
  }

  return (
    <AuthShell title="Chào mừng trở lại" subtitle="Đăng nhập để xem các chuyến đi của bạn và nhóm.">
      <Card style={{ gap: 14 }}>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="ban@vidu.com"
        />
        <Field
          label="Mật khẩu"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          onSubmitEditing={submit}
        />
        {error ? <Banner tone="red">{error}</Banner> : null}
        <Button title="Đăng nhập" onPress={submit} loading={busy} disabled={!email || !password} />
      </Card>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
        <T variant="eyebrow">Chưa có tài khoản?</T>
        <Link href="/sign-up" replace>
          <T
            style={{
              fontFamily: 'BeVietnamPro_700Bold',
              fontSize: 13,
              color: colors.blue,
            }}>
            Tạo tài khoản
          </T>
        </Link>
      </View>
    </AuthShell>
  );
}
