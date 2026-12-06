import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/auth-shell';
import { Banner, Button, Card, Field, T } from '@/components/ui';
import { friendlyError, isValidEmail } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (!name.trim()) return setError('Hãy nhập tên để bạn bè nhận ra bạn.');
    if (!isValidEmail(email)) return setError('Email chưa đúng định dạng.');
    if (password.length < 6) return setError('Mật khẩu cần ít nhất 6 ký tự.');
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: name.trim() } },
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    // Nếu Supabase bật xác nhận email thì chưa có session.
    if (!data.session) setCheckEmail(true);
  }

  return (
    <AuthShell title="Tạo tài khoản" subtitle="Lên kế hoạch và đi cùng hội bạn, chỉ mất một phút.">
      {checkEmail ? (
        <Card>
          <Banner tone="green">
            Đã gửi email xác nhận tới {email.trim()}. Mở email, bấm vào liên kết, rồi quay lại đăng nhập.
          </Banner>
          <Link href="/sign-in" replace asChild>
            <Button title="Về trang đăng nhập" kind="dark" />
          </Link>
        </Card>
      ) : (
        <Card style={{ gap: 14 }}>
          <Field
            label="Tên của bạn"
            value={name}
            onChangeText={setName}
            autoComplete="name"
            placeholder="Ví dụ: Minh"
          />
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="ban@vidu.com"
            hint="Bạn bè mời bạn vào chuyến đi bằng email này."
          />
          <Field
            label="Mật khẩu"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            hint="Ít nhất 6 ký tự."
            onSubmitEditing={submit}
          />
          {error ? <Banner tone="red">{error}</Banner> : null}
          <Button title="Tạo tài khoản" onPress={submit} loading={busy} />
        </Card>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
        <T variant="eyebrow">Đã có tài khoản?</T>
        <Link href="/sign-in" replace>
          <T
            style={{
              fontFamily: 'BeVietnamPro_700Bold',
              fontSize: 13,
              color: colors.blue,
            }}>
            Đăng nhập
          </T>
        </Link>
      </View>
    </AuthShell>
  );
}
