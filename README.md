# Đi đâu đó (vannie)

App lên kế hoạch du lịch theo nhóm. Một mã nguồn chạy trên **web, iOS và Android** (Expo + React Native), backend là **Supabase**.

## Đã có trong MVP

- Đăng ký / đăng nhập bằng email + mật khẩu.
- Tạo chuyến đi: tên, điểm đến, ngày đi/về, ngân sách dự kiến, màu bìa. Sửa và xoá chuyến.
- Mời bạn bè theo 2 cách:
  - **Email**: lời mời hiện ở trang chủ khi người đó đăng nhập bằng đúng email ấy (bấm Tham gia / Từ chối). Có thể chọn quyền "Cùng lên kế hoạch" hoặc "Chỉ xem", thu hồi lời mời đang chờ.
  - **Mã tham gia 8 ký tự**: gửi qua tin nhắn, người nhận nhập ở trang chủ. Trưởng nhóm đổi được mã.
- Danh sách thành viên, rời nhóm, trưởng nhóm xoá thành viên.

Chưa có (theo mockup, làm sau): chi tiêu dự kiến vs thực tế theo hạng mục, lịch trình ngày/tuần/tháng, bản đồ + ảnh, chia tiền.

## Chạy thử trên máy

Cần Node 20+, Docker (cho Supabase local) và [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm install
npm run db:start          # chạy Supabase local, tự áp migration
npx expo start            # bấm w để mở web, hoặc quét QR bằng Expo Go
```

`.env.local` (không commit) trỏ app vào Supabase local ở cổng 55321. Supabase local dùng cổng 553xx để không đụng project Supabase local khác.
Kiểm tra quyền truy cập (RLS) và luồng mời: `npm run test:db`. Studio local: http://127.0.0.1:55323. Email gửi đi (nếu bật xác nhận) xem ở http://127.0.0.1:55324.

## Cài đặt Supabase thật (cloud)

1. Tạo project ở https://supabase.com/dashboard.
2. Áp schema: `supabase link --project-ref <ref>` rồi `supabase db push` (hoặc dán file trong `supabase/migrations/` vào SQL Editor).
3. Copy `.env.example` thành `.env`, điền `EXPO_PUBLIC_SUPABASE_URL` và `EXPO_PUBLIC_SUPABASE_ANON_KEY` (Project Settings › API). Khoá anon/publishable được phép nằm trong app; **không bao giờ** đặt service_role key vào app.
4. Supabase cloud mặc định bắt xác nhận email khi đăng ký. App đã xử lý (hiện thông báo "kiểm tra hộp thư"). Muốn tắt khi thử nghiệm: Authentication › Providers › Email › Confirm email.

## Cấu trúc

```
src/app/                 màn hình (Expo Router)
  sign-in.tsx, sign-up.tsx
  index.tsx              danh sách chuyến đi, lời mời, nhập mã
  trips/new.tsx          tạo / sửa chuyến (?id=)
  trips/[id].tsx         chi tiết, thành viên, mời
src/lib/                 supabase client, auth, api, định dạng, theme
src/components/          UI dùng chung (theo mockup: Be Vietnam Pro, navy #12213A, cam #E8492F)
supabase/migrations/     schema + RLS + RPC
scripts/smoke-test.mjs   kiểm tra luồng + RLS trên Supabase local
```

## Thiết kế dữ liệu

- `profiles` (1-1 với `auth.users`, tạo tự động khi đăng ký; email lưu chữ thường, không sửa tay được).
- `trips` + `trip_members` (vai trò `owner` / `editor` / `viewer`) + `trip_invites` (email, trạng thái `pending/accepted/declined/revoked`).
- Mọi bảng mở rộng sau này (chi tiêu, hạng mục ngân sách, hoạt động theo lịch, địa điểm/ảnh, chia tiền) chỉ cần cột `trip_id` và dùng lại hàm `is_trip_member()` / `can_edit_trip()` trong policy RLS.
- Thao tác cần nhiều bước chạy qua RPC `security definer`: `create_trip`, `accept_invite`, `decline_invite`, `join_trip_by_code`, `regenerate_invite_code`, `my_pending_invites`.
- Tiền lưu dạng `bigint` theo đơn vị nhỏ nhất (VND không có xu), có cột `currency` để hỗ trợ ngoại tệ sau.
