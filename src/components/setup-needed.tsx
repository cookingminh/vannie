import { Banner, Card, Screen, T } from './ui';

export function SetupNeeded() {
  return (
    <Screen>
      <T variant="h1">Chưa kết nối Supabase</T>
      <Card>
        <T>
          Tạo file <T style={{ fontFamily: 'BeVietnamPro_700Bold' }}>.env</T> ở thư mục gốc (copy từ .env.example) và
          điền EXPO_PUBLIC_SUPABASE_URL cùng EXPO_PUBLIC_SUPABASE_ANON_KEY, rồi khởi động lại `npx expo start`.
        </T>
        <Banner>Xem README.md, mục “Cài đặt Supabase”, để biết cách lấy hai giá trị này.</Banner>
      </Card>
    </Screen>
  );
}
