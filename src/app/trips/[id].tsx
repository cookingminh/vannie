import * as Clipboard from 'expo-clipboard';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, Share, StyleSheet, View } from 'react-native';

import { Avatar, Banner, Button, Card, Field, Loading, T } from '@/components/ui';
import {
  deleteTrip,
  getTrip,
  inviteByEmail,
  listTripInvites,
  regenerateInviteCode,
  removeMember,
  revokeInvite,
  type TripWithMembers,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction, notify } from '@/lib/confirm';
import {
  formatDateRange,
  formatMoney,
  friendlyError,
  isValidEmail,
  phaseLabel,
  roleLabel,
  tripDays,
  tripPhase,
} from '@/lib/format';
import { colors, font, radius } from '@/lib/theme';
import type { TripInvite, TripRole } from '@/lib/types';

const roleOrder: Record<TripRole, number> = { owner: 0, editor: 1, viewer: 2 };

export default function TripDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const me = session!.user.id;

  const [trip, setTrip] = useState<TripWithMembers | null | undefined>(undefined);
  const [invites, setInvites] = useState<TripInvite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteOk, setInviteOk] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const load = useCallback(async () => {
    try {
      const t = await getTrip(id);
      setTrip(t);
      if (t) setInvites(await listTripInvites(id));
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
      setTrip((prev) => prev ?? null);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (trip === undefined) return <Loading />;
  if (trip === null) {
    return (
      <View style={{ flex: 1, padding: 20, gap: 12, backgroundColor: colors.bg }}>
        <Stack.Screen options={{ title: 'Chuyến đi' }} />
        <Banner tone="red">{error ?? 'Không tìm thấy chuyến đi, hoặc bạn không còn là thành viên.'}</Banner>
        <Button title="Về danh sách" kind="secondary" onPress={() => router.replace('/')} />
      </View>
    );
  }

  const t = trip;
  const myRole = t.members.find((m) => m.user_id === me)?.role ?? 'viewer';
  const canEdit = myRole === 'owner' || myRole === 'editor';
  const isOwner = myRole === 'owner';
  const members = [...t.members].sort((a, b) => roleOrder[a.role] - roleOrder[b.role]);
  const days = tripDays(t.start_date, t.end_date);
  const phase = tripPhase(t.start_date, t.end_date);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function sendInvite() {
    setInviteError(null);
    setInviteOk(null);
    const addr = email.trim().toLowerCase();
    if (!isValidEmail(addr)) return setInviteError('Email chưa đúng định dạng.');
    if (t.members.some((m) => m.profile?.email?.toLowerCase() === addr)) {
      return setInviteError('Người này đã ở trong nhóm.');
    }
    setInviting(true);
    try {
      await inviteByEmail(t.id, me, addr, inviteRole);
      setEmail('');
      setInviteOk(`Đã mời ${addr}. Khi họ đăng nhập bằng email này, lời mời sẽ hiện ở trang chủ.`);
      setInvites(await listTripInvites(t.id));
    } catch (e) {
      setInviteError(friendlyError(e));
    } finally {
      setInviting(false);
    }
  }

  async function onRevoke(inv: TripInvite) {
    if (!(await confirmAction('Thu hồi lời mời?', `${inv.email} sẽ không thể nhận lời mời này nữa.`, 'Thu hồi')))
      return;
    try {
      await revokeInvite(inv.id);
      setInvites(await listTripInvites(t.id));
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  const shareText = `Tham gia chuyến "${t.name}" trên Đi đâu đó: mở app, chọn "Có mã tham gia?" và nhập mã ${t.invite_code}`;

  async function shareCode() {
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(shareText);
      notify('Đã sao chép', 'Dán vào tin nhắn gửi cho bạn bè.');
    } else {
      await Share.share({ message: shareText });
    }
  }

  async function copyCode() {
    await Clipboard.setStringAsync(t.invite_code);
    notify('Đã sao chép mã', t.invite_code);
  }

  async function newCode() {
    if (!(await confirmAction('Đổi mã tham gia?', 'Mã cũ sẽ không dùng được nữa.', 'Đổi mã'))) return;
    try {
      const code = await regenerateInviteCode(t.id);
      setTrip({ ...t, invite_code: code });
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  async function onRemove(userId: string, name: string) {
    const self = userId === me;
    const ok = await confirmAction(
      self ? 'Rời chuyến đi?' : `Xoá ${name} khỏi nhóm?`,
      self ? 'Bạn sẽ không xem được chuyến này nữa, trừ khi được mời lại.' : 'Họ sẽ không xem được chuyến này nữa.',
      self ? 'Rời nhóm' : 'Xoá',
    );
    if (!ok) return;
    try {
      await removeMember(t.id, userId);
      if (self) router.replace('/');
      else await load();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  async function onDelete() {
    const ok = await confirmAction(
      'Xoá chuyến đi?',
      `"${t.name}" và mọi dữ liệu của nó sẽ bị xoá vĩnh viễn với tất cả thành viên. Không hoàn tác được.`,
      'Xoá vĩnh viễn',
    );
    if (!ok) return;
    try {
      await deleteTrip(t.id);
      router.replace('/');
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Stack.Screen options={{ title: t.name }} />

      <View style={[styles.cover, { backgroundColor: t.cover_color }]}>
        <T style={styles.phase}>{phaseLabel[phase]}</T>
        <T style={styles.coverTitle}>{t.name}</T>
        <T style={styles.coverSub}>
          {[
            t.destination,
            formatDateRange(t.start_date, t.end_date),
            days ? `${days} ngày` : null,
            `${t.members.length} người`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </T>
        <View style={{ flexDirection: 'row', paddingLeft: 8, marginTop: 10 }}>
          {members.slice(0, 6).map((m) => (
            <View key={m.user_id} style={{ marginLeft: -8 }}>
              <Avatar id={m.user_id} name={m.profile?.display_name ?? '?'} size={32} ring={t.cover_color} />
            </View>
          ))}
        </View>
      </View>

      {error ? <Banner tone="red">{error}</Banner> : null}

      <View style={styles.row2}>
        <Card dark style={styles.stat}>
          <T
            style={{
              fontFamily: font.semibold,
              fontSize: 12,
              color: colors.mutedOnDark,
            }}>
            Ngân sách dự kiến
          </T>
          <T style={{ fontFamily: font.extrabold, fontSize: 24, color: '#fff' }}>
            {t.budget_total ? formatMoney(t.budget_total, t.currency) : 'Chưa đặt'}
          </T>
          {t.budget_total && t.members.length > 1 ? (
            <T
              style={{
                fontFamily: font.semibold,
                fontSize: 12,
                color: '#5EE0B8',
              }}>
              khoảng {formatMoney(Math.round(t.budget_total / t.members.length), t.currency)} mỗi người
            </T>
          ) : null}
        </Card>
        {canEdit ? (
          <Button
            title="Sửa thông tin"
            kind="secondary"
            style={{ alignSelf: 'stretch', flexBasis: 160, flexGrow: 0 }}
            onPress={() => router.push({ pathname: '/trips/new', params: { id: t.id } })}
          />
        ) : null}
      </View>

      <Card>
        <T variant="h2">Thành viên ({t.members.length})</T>
        {members.map((m) => {
          const name = m.profile?.display_name || m.profile?.email || 'Thành viên';
          const canRemove = (isOwner && m.user_id !== me) || (m.user_id === me && m.role !== 'owner');
          return (
            <View key={m.user_id} style={styles.memberRow}>
              <Avatar id={m.user_id} name={name} size={40} ring="#fff" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={{ fontFamily: font.bold, fontSize: 15 }} numberOfLines={1}>
                  {name}
                  {m.user_id === me ? ' (bạn)' : ''}
                </T>
                <T variant="small" numberOfLines={1}>
                  {roleLabel[m.role]} · {m.profile?.email}
                </T>
              </View>
              {canRemove ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onRemove(m.user_id, name)}
                  hitSlop={8}
                  style={styles.linkBtn}>
                  <T
                    style={{
                      fontFamily: font.bold,
                      fontSize: 13,
                      color: colors.red,
                    }}>
                    {m.user_id === me ? 'Rời nhóm' : 'Xoá'}
                  </T>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </Card>

      {canEdit ? (
        <Card>
          <T variant="h2">Mời bạn bè</T>
          <T variant="eyebrow">Mời bằng email tài khoản của họ. Lời mời hiện ra khi họ đăng nhập.</T>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="ban.be@vidu.com"
            onSubmitEditing={sendInvite}
            error={inviteError}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['editor', 'viewer'] as const).map((r) => (
              <Pressable
                key={r}
                accessibilityRole="radio"
                accessibilityState={{ selected: inviteRole === r }}
                onPress={() => setInviteRole(r)}
                style={[styles.chip, inviteRole === r && styles.chipOn]}>
                <T
                  style={{
                    fontFamily: font.bold,
                    fontSize: 13,
                    color: inviteRole === r ? '#fff' : colors.ink,
                  }}>
                  {r === 'editor' ? 'Cùng lên kế hoạch' : 'Chỉ xem'}
                </T>
              </Pressable>
            ))}
          </View>
          {inviteOk ? <Banner tone="green">{inviteOk}</Banner> : null}
          <Button title="Gửi lời mời" onPress={sendInvite} loading={inviting} disabled={!email.trim()} />

          {invites.length > 0 ? (
            <View style={{ gap: 4, marginTop: 4 }}>
              <T variant="label">Đang chờ trả lời</T>
              {invites.map((inv) => (
                <View key={inv.id} style={styles.memberRow}>
                  <View style={styles.pendingDot} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={{ fontSize: 14 }} numberOfLines={1}>
                      {inv.email}
                    </T>
                    <T variant="small">{roleLabel[inv.role]}</T>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onRevoke(inv)}
                    hitSlop={8}
                    style={styles.linkBtn}>
                    <T
                      style={{
                        fontFamily: font.bold,
                        fontSize: 13,
                        color: colors.muted,
                      }}>
                      Thu hồi
                    </T>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </Card>
      ) : null}

      <Card>
        <T variant="h2">Mã tham gia</T>
        <T variant="eyebrow">Gửi mã này cho bạn bè. Họ nhập ở trang chủ để vào nhóm (với quyền cùng lên kế hoạch).</T>
        <Pressable accessibilityRole="button" accessibilityLabel="Sao chép mã" onPress={copyCode} style={styles.code}>
          <T
            style={{
              fontFamily: font.extrabold,
              fontSize: 28,
              letterSpacing: 4,
              color: colors.ink,
            }}>
            {t.invite_code}
          </T>
          <T variant="small">Chạm để sao chép</T>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button
            title={Platform.OS === 'web' ? 'Sao chép lời mời' : 'Chia sẻ'}
            kind="dark"
            style={{ flex: 1 }}
            onPress={shareCode}
          />
          {isOwner ? <Button title="Đổi mã" kind="secondary" onPress={newCode} /> : null}
        </View>
      </Card>

      <Card style={{ backgroundColor: '#EAF0FC' }}>
        <T variant="h2">Sắp có</T>
        <T variant="eyebrow">
          Chi tiêu dự kiến vs thực tế theo hạng mục, lịch trình ngày/tuần/tháng, bản đồ chỗ ở và nơi đã đến, chia tiền
          trong nhóm.
        </T>
      </Card>

      {isOwner ? <Button title="Xoá chuyến đi" kind="danger" onPress={onDelete} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 48,
    gap: 16,
  },
  cover: { borderRadius: radius.xl, padding: 20, paddingTop: 52, gap: 2 },
  phase: {
    position: 'absolute',
    top: 18,
    left: 20,
    fontFamily: font.bold,
    fontSize: 11,
    color: '#fff',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  coverTitle: {
    fontFamily: font.extrabold,
    fontSize: 28,
    lineHeight: 34,
    color: '#fff',
    letterSpacing: -0.5,
  },
  coverSub: {
    fontFamily: font.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.88)',
  },
  row2: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  stat: { flexGrow: 1, flexBasis: 220, gap: 4 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  linkBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  code: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 2,
  },
  pendingDot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
});
