import { Link, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { AuthShell } from '@/components/auth-shell';
import { Banner, Button, Card, Field, IconBubble, T } from '@/components/ui';
import { friendlyError, isValidEmail } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font } from '@/lib/theme';

function strength(pw: string): { level: 0 | 1 | 2 | 3; label: string; color: string } {
  if (!pw) return { level: 0, label: '', color: colors.line };
  let s = 0;
  if (pw.length >= 6) s++;
  if (pw.length >= 10) s++;
  if (/\d/.test(pw) && /[a-zA-Z]/.test(pw)) s++;
  if (pw.length < 6) return { level: 1, label: 'Quá ngắn', color: colors.red };
  if (s <= 1) return { level: 1, label: 'Tạm được', color: '#E0A800' };
  if (s === 2) return { level: 2, label: 'Khá', color: '#E0A800' };
  return { level: 3, label: 'Mạnh', color: colors.green };
}

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const st = strength(password);

  async function submit() {
    setError(null);
    const next: typeof errors = {};
    if (!name.trim()) next.name = 'Nhập tên để bạn bè nhận ra bạn.';
    if (!isValidEmail(email)) next.email = 'Email chưa đúng định dạng.';
    if (password.length < 6) next.password = 'Mật khẩu cần ít nhất 6 ký tự.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: name.trim() } },
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    // With email confirmation enabled there is no session yet.
    if (!data.session) setCheckEmail(true);
  }

  if (checkEmail) {
    return (
      <AuthShell title="Kiểm tra hộp thư" subtitle="Còn một bước nữa thôi.">
        <Card style={{ alignItems: 'center', gap: 14, paddingVertical: 28 }}>
          <Animated.View entering={ZoomIn.springify()}>
            <IconBubble name="mail" color={colors.green} bg="#DCF7EE" size={64} />
          </Animated.View>
          <T variant="h3" style={{ textAlign: 'center' }}>
            Đã gửi email xác nhận tới
          </T>
          <T style={{ fontFamily: font.bold, color: colors.blue }}>{email.trim()}</T>
          <T variant="eyebrow" style={{ textAlign: 'center', lineHeight: 20 }}>
            Mở email, bấm vào liên kết xác nhận, rồi quay lại đăng nhập.
          </T>
        </Card>
        <Button title="Về trang đăng nhập" kind="dark" onPress={() => router.replace('/sign-in')} />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Tạo tài khoản" subtitle="Lên kế hoạch và đi cùng hội bạn, chỉ mất một phút.">
      <Field
        label="Tên của bạn"
        icon="user"
        value={name}
        onChangeText={(t) => {
          setName(t);
          setErrors((e) => ({ ...e, name: undefined }));
        }}
        error={errors.name}
        autoComplete="name"
        placeholder="Ví dụ: Minh"
      />
      <Field
        label="Email"
        icon="mail"
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          setErrors((e) => ({ ...e, email: undefined }));
        }}
        error={errors.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        placeholder="ban@vidu.com"
        hint="Bạn bè mời bạn vào chuyến đi bằng email này."
      />
      <View style={{ gap: 8 }}>
        <Field
          label="Mật khẩu"
          icon="lock"
          value={password}
          onChangeText={(t) => {
            setPassword(t);
            setErrors((e) => ({ ...e, password: undefined }));
          }}
          error={errors.password}
          secureTextEntry
          autoComplete="new-password"
          placeholder="Ít nhất 6 ký tự"
          onSubmitEditing={submit}
        />
        {password && !errors.password ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
              {[1, 2, 3].map((i) => (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    height: 5,
                    borderRadius: 99,
                    backgroundColor: i <= st.level ? st.color : '#E8E6F2',
                  }}
                />
              ))}
            </View>
            <T variant="small" style={{ color: st.color, minWidth: 56, textAlign: 'right' }}>
              {st.label}
            </T>
          </View>
        ) : null}
      </View>
      {error ? <Banner tone="red">{error}</Banner> : null}
      <Button title="Tạo tài khoản" iconRight="arrowRight" onPress={submit} loading={busy} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 4 }}>
        <T variant="eyebrow">Đã có tài khoản?</T>
        <Link href="/sign-in" replace>
          <T style={{ fontFamily: font.bold, fontSize: 13, color: colors.blue }}>Đăng nhập</T>
        </Link>
      </View>
    </AuthShell>
  );
}
