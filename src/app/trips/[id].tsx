import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, Share, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFeedback } from '@/components/feedback';
import { Icon, type IconName } from '@/components/icon';
import { MapArt } from '@/components/illustrations';
import { Sheet } from '@/components/sheet';
import { TopBar } from '@/components/top-bar';
import {
  Appear,
  Avatar,
  AvatarStack,
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  IconBubble,
  IconButton,
  SectionTitle,
  Segmented,
  Skeleton,
  T,
} from '@/components/ui';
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
import {
  formatDateRange,
  formatMoneyShort,
  friendlyError,
  isValidEmail,
  roleLabel,
  tripDays,
  tripPhase,
  tripStatusLine,
} from '@/lib/format';
import { colors, font, radius, shadow } from '@/lib/theme';
import type { TripInvite, TripRole } from '@/lib/types';

const roleOrder: Record<TripRole, number> = { owner: 0, editor: 1, viewer: 2 };
const roleIcon: Record<TripRole, IconName> = { owner: 'crown', editor: 'edit', viewer: 'eye' };
const roleTone = { owner: 'amber', editor: 'blue', viewer: 'neutral' } as const;

const upcoming: { icon: IconName; title: string; body: string; color: string; bg: string }[] = [
  { icon: 'wallet', title: 'Chi tiêu', body: 'Dự kiến vs thực tế theo hạng mục', color: '#1F4FD8', bg: '#EAF0FC' },
  { icon: 'calendar', title: 'Lịch trình', body: 'Theo ngày, tuần, tháng', color: '#C2410C', bg: '#FDEDE4' },
  { icon: 'mapPin', title: 'Bản đồ & ảnh', body: 'Chỗ ở, nơi đã đến', color: '#0B7A66', bg: '#E1F4EE' },
  { icon: 'users', title: 'Chia tiền', body: 'Ai nợ ai, gọn gàng', color: '#6D3FD6', bg: '#EFE9FC' },
];

export default function TripDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { toast, confirm } = useFeedback();
  const insets = useSafeAreaInsets();
  const me = session!.user.id;

  const [trip, setTrip] = useState<TripWithMembers | null | undefined>(undefined);
  const [invites, setInvites] = useState<TripInvite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [tab, setTab] = useState<'email' | 'code'>('email');

  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [copied, setCopied] = useState(false);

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

  if (trip === undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar />
        <View style={styles.containerStatic}>
          <Skeleton height={260} r={radius.xl} />
          <Skeleton height={56} r={radius.md} />
          <Skeleton height={200} r={radius.lg} />
        </View>
      </View>
    );
  }

  if (trip === null) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Chuyến đi" />
        <View style={styles.containerStatic}>
          <ErrorState message={error ?? 'Không tìm thấy chuyến đi, hoặc bạn không còn là thành viên.'} onRetry={load} />
          <Button title="Về danh sách chuyến đi" kind="secondary" onPress={() => router.replace('/')} />
        </View>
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
  const alone = t.members.length === 1 && invites.length === 0;

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function openInvite(which: 'email' | 'code' = 'email') {
    setTab(canEdit ? which : 'code');
    setInviteError(null);
    setSheet(true);
  }

  async function sendInvite() {
    setInviteError(null);
    const addr = email.trim().toLowerCase();
    if (!isValidEmail(addr)) return setInviteError('Email chưa đúng định dạng.');
    if (t.members.some((m) => m.profile?.email?.toLowerCase() === addr)) {
      return setInviteError('Người này đã ở trong nhóm.');
    }
    setInviting(true);
    try {
      await inviteByEmail(t.id, me, addr, inviteRole);
      setEmail('');
      toast(`Đã mời ${addr}`);
      setInvites(await listTripInvites(t.id));
    } catch (e) {
      setInviteError(friendlyError(e));
    } finally {
      setInviting(false);
    }
  }

  async function onRevoke(inv: TripInvite) {
    const ok = await confirm({
      title: 'Thu hồi lời mời?',
      message: `${inv.email} sẽ không thể nhận lời mời này nữa.`,
      confirmLabel: 'Thu hồi',
    });
    if (!ok) return;
    try {
      await revokeInvite(inv.id);
      setInvites((list) => list.filter((x) => x.id !== inv.id));
      toast('Đã thu hồi lời mời', 'info');
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  const shareText = `Vào nhóm "${t.name}" trên Đi đâu đó nhé! Mở app, chọn "Có mã tham gia?" và nhập mã: ${t.invite_code}`;

  async function copyCode() {
    await Clipboard.setStringAsync(t.invite_code);
    setCopied(true);
    toast('Đã sao chép mã');
    setTimeout(() => setCopied(false), 1800);
  }

  async function shareCode() {
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(shareText);
      toast('Đã sao chép lời mời, dán vào tin nhắn nhé');
    } else {
      await Share.share({ message: shareText });
    }
  }

  async function newCode() {
    const ok = await confirm({
      title: 'Đổi mã tham gia?',
      message: 'Mã cũ sẽ không dùng được nữa. Người đã vào nhóm không bị ảnh hưởng.',
      confirmLabel: 'Đổi mã',
      tone: 'default',
      icon: 'refresh',
    });
    if (!ok) return;
    try {
      const code = await regenerateInviteCode(t.id);
      setTrip({ ...t, invite_code: code });
      toast('Đã tạo mã mới');
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  async function onRemove(userId: string, name: string) {
    const self = userId === me;
    const ok = await confirm({
      title: self ? 'Rời chuyến đi?' : `Xoá ${name} khỏi nhóm?`,
      message: self
        ? 'Bạn sẽ không xem được chuyến này nữa, trừ khi được mời lại.'
        : 'Họ sẽ không xem được chuyến này nữa.',
      confirmLabel: self ? 'Rời nhóm' : 'Xoá',
      icon: self ? 'door' : 'trash',
    });
    if (!ok) return;
    try {
      await removeMember(t.id, userId);
      if (self) {
        toast('Đã rời chuyến đi', 'info');
        router.replace('/');
      } else {
        toast(`Đã xoá ${name} khỏi nhóm`, 'info');
        await load();
      }
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  async function onDelete() {
    const ok = await confirm({
      title: 'Xoá chuyến đi?',
      message: `"${t.name}" và mọi dữ liệu của nó sẽ bị xoá vĩnh viễn với tất cả thành viên. Không hoàn tác được.`,
      confirmLabel: 'Xoá vĩnh viễn',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await deleteTrip(t.id);
      toast('Đã xoá chuyến đi', 'info');
      router.replace('/');
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  const stats = [
    { label: 'Thời gian', value: days ? `${days} ngày` : '—' },
    { label: 'Thành viên', value: `${t.members.length} người` },
    { label: 'Ngân sách', value: t.budget_total ? formatMoneyShort(t.budget_total, t.currency) : 'Chưa đặt' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title={t.name}
        right={
          canEdit ? (
            <IconButton
              icon="edit"
              label="Sửa thông tin chuyến"
              onPress={() => router.push({ pathname: '/trips/new', params: { id: t.id } })}
            />
          ) : null
        }
      />
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: 48 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} />}>
        {/* Cover */}
        <Appear>
          <View style={[styles.hero, { backgroundColor: t.cover_color }]}>
            <View style={[StyleSheet.absoluteFill, { opacity: 0.55 }]}>
              <MapArt width="100%" height={300} dark pins={false} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Badge
                label={tripStatusLine(t.start_date, t.end_date)}
                tone="onDark"
                icon={phase === 'ongoing' ? 'route' : phase === 'done' ? 'check' : 'clock'}
              />
              <AvatarStack
                people={members.map((m) => ({ id: m.user_id, name: m.profile?.display_name ?? '?' }))}
                size={32}
                ring="#fff"
                max={5}
              />
            </View>
            <View style={{ gap: 6 }}>
              <T style={styles.heroTitle}>{t.name}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                {t.destination ? (
                  <View style={styles.heroMeta}>
                    <Icon name="mapPin" size={15} color="rgba(255,255,255,0.9)" />
                    <T style={styles.heroSub}>{t.destination}</T>
                  </View>
                ) : null}
                <View style={styles.heroMeta}>
                  <Icon name="calendar" size={15} color="rgba(255,255,255,0.9)" />
                  <T style={styles.heroSub}>{formatDateRange(t.start_date, t.end_date)}</T>
                </View>
              </View>
            </View>
            <View style={styles.statRow}>
              {stats.map((s) => (
                <View key={s.label} style={styles.stat}>
                  <T style={styles.statLabel}>{s.label}</T>
                  <T style={styles.statValue} numberOfLines={1}>
                    {s.value}
                  </T>
                </View>
              ))}
            </View>
          </View>
        </Appear>

        {/* Quick actions */}
        <Appear index={1} style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Mời bạn bè" icon="users" style={{ flex: 1 }} onPress={() => openInvite('email')} />
          <Button
            title="Mã tham gia"
            icon="ticket"
            kind="secondary"
            style={{ flex: 1 }}
            onPress={() => openInvite('code')}
          />
        </Appear>

        {alone ? (
          <Appear index={2}>
            <View style={styles.nudge}>
              <Animated.View entering={ZoomIn.delay(250).springify()}>
                <IconBubble name="sparkle" color={colors.accent} bg="#FDE7E2" size={44} />
              </Animated.View>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="h3">Chuyến đi đã sẵn sàng!</T>
                <T variant="small">Mời hội bạn vào để cùng lên lịch trình và chia chi phí.</T>
              </View>
            </View>
          </Appear>
        ) : null}

        {error ? <ErrorState message={error} onRetry={load} /> : null}

        {/* Members */}
        <Appear index={3}>
          <Card>
            <SectionTitle
              title="Thành viên"
              icon="users"
              right={<Badge label={`${t.members.length}`} tone="neutral" />}
            />
            <Animated.View layout={LinearTransition} style={{ gap: 2 }}>
              {members.map((m) => {
                const name = m.profile?.display_name || m.profile?.email || 'Thành viên';
                const isMe = m.user_id === me;
                const canRemove = isOwner && !isMe;
                return (
                  <Animated.View key={m.user_id} exiting={FadeOut} layout={LinearTransition} style={styles.row}>
                    <Avatar id={m.user_id} name={name} size={44} ring="#fff" />
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <T style={{ fontFamily: font.bold, fontSize: 15 }} numberOfLines={1}>
                        {name}
                        {isMe ? <T style={{ fontFamily: font.medium, color: colors.muted }}> (bạn)</T> : null}
                      </T>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Badge label={roleLabel[m.role]} tone={roleTone[m.role]} icon={roleIcon[m.role]} />
                        <T variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>
                          {m.profile?.email}
                        </T>
                      </View>
                    </View>
                    {canRemove ? (
                      <IconButton
                        icon={isMe ? 'door' : 'x'}
                        label={isMe ? 'Rời nhóm' : `Xoá ${name}`}
                        color={colors.muted}
                        bg={colors.bg}
                        size={40}
                        onPress={() => onRemove(m.user_id, name)}
                      />
                    ) : null}
                  </Animated.View>
                );
              })}
              {invites.map((inv) => (
                <Animated.View
                  key={inv.id}
                  entering={FadeInDown}
                  exiting={FadeOut}
                  layout={LinearTransition}
                  style={styles.row}>
                  <View style={styles.pendingAvatar}>
                    <Icon name="mail" size={18} color={colors.muted} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <T style={{ fontSize: 15, color: colors.inkSoft }} numberOfLines={1}>
                      {inv.email}
                    </T>
                    <Badge label="Đang chờ trả lời" tone="amber" icon="clock" />
                  </View>
                  {canEdit ? (
                    <IconButton
                      icon="x"
                      label={`Thu hồi lời mời ${inv.email}`}
                      color={colors.muted}
                      bg={colors.bg}
                      size={40}
                      onPress={() => onRevoke(inv)}
                    />
                  ) : null}
                </Animated.View>
              ))}
            </Animated.View>
            <Pressable accessibilityRole="button" onPress={() => openInvite('email')} style={styles.addRow}>
              <View style={styles.addIcon}>
                <Icon name="plus" size={20} color={colors.blue} strokeWidth={2.4} />
              </View>
              <T style={{ fontFamily: font.bold, fontSize: 15, color: colors.blue }}>Mời thêm bạn</T>
            </Pressable>
          </Card>
        </Appear>

        {/* Coming soon */}
        <Appear index={4}>
          <Card>
            <SectionTitle title="Sắp có trong chuyến này" icon="sparkle" />
            <View style={styles.tiles}>
              {upcoming.map((u) => (
                <View key={u.title} style={styles.tile}>
                  <IconBubble name={u.icon} color={u.color} bg={u.bg} size={40} />
                  <T variant="h3" style={{ fontSize: 15 }}>
                    {u.title}
                  </T>
                  <T variant="small">{u.body}</T>
                </View>
              ))}
            </View>
          </Card>
        </Appear>

        {isOwner ? (
          <Appear index={5}>
            <Button title="Xoá chuyến đi" icon="trash" kind="danger" onPress={onDelete} />
          </Appear>
        ) : (
          <Appear index={5}>
            <Button title="Rời chuyến đi" icon="door" kind="danger" onPress={() => onRemove(me, '')} />
          </Appear>
        )}
      </ScrollView>

      {/* Invite sheet */}
      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Mời vào chuyến đi">
        {canEdit ? (
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'email', label: 'Qua email', icon: 'mail' },
              { value: 'code', label: 'Mã tham gia', icon: 'ticket' },
            ]}
          />
        ) : null}

        {tab === 'email' && canEdit ? (
          <Animated.View key="email" entering={FadeInDown.duration(220)} style={{ gap: 14 }}>
            <T variant="eyebrow" style={{ lineHeight: 20 }}>
              Nhập email tài khoản của bạn bè. Lời mời sẽ hiện ở trang chủ khi họ đăng nhập.
            </T>
            <Field
              label="Email"
              icon="mail"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                setInviteError(null);
              }}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholder="ban.be@vidu.com"
              onSubmitEditing={sendInvite}
              error={inviteError}
              autoFocus={Platform.OS === 'web'}
            />
            <View style={{ gap: 8 }}>
              <T variant="label">Quyền</T>
              <Segmented
                value={inviteRole}
                onChange={setInviteRole}
                options={[
                  { value: 'editor', label: 'Cùng lên kế hoạch', icon: 'edit' },
                  { value: 'viewer', label: 'Chỉ xem', icon: 'eye' },
                ]}
              />
            </View>
            <Button title="Gửi lời mời" icon="send" onPress={sendInvite} loading={inviting} disabled={!email.trim()} />
            {invites.length > 0 ? (
              <View style={{ gap: 4 }}>
                <T variant="caps">Đang chờ ({invites.length})</T>
                {invites.map((inv) => (
                  <Animated.View key={inv.id} entering={FadeInDown} exiting={FadeOut} style={styles.row}>
                    <Icon name="clock" size={16} color="#B45309" />
                    <T style={{ flex: 1, fontSize: 14 }} numberOfLines={1}>
                      {inv.email}
                    </T>
                    <Button title="Thu hồi" kind="ghost" size="sm" onPress={() => onRevoke(inv)} />
                  </Animated.View>
                ))}
              </View>
            ) : null}
          </Animated.View>
        ) : (
          <Animated.View key="code" entering={FadeInDown.duration(220)} style={{ gap: 14 }}>
            <T variant="eyebrow" style={{ lineHeight: 20 }}>
              Gửi mã này qua tin nhắn. Bạn bè mở app, chọn “Có mã tham gia?” và nhập mã để vào nhóm.
            </T>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sao chép mã"
              onPress={copyCode}
              style={styles.code}>
              <View style={[StyleSheet.absoluteFill, { opacity: 0.4 }]}>
                <MapArt width="100%" height={140} dark pins={false} />
              </View>
              <T style={styles.codeText}>{t.invite_code}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={copied ? 'check' : 'copy'} size={14} color={copied ? '#5EE0B8' : colors.mutedOnDark} />
                <T style={{ fontFamily: font.semibold, fontSize: 12, color: copied ? '#5EE0B8' : colors.mutedOnDark }}>
                  {copied ? 'Đã sao chép' : 'Chạm để sao chép'}
                </T>
              </View>
            </Pressable>
            <Button
              title={Platform.OS === 'web' ? 'Sao chép lời mời' : 'Chia sẻ lời mời'}
              icon="share"
              kind="dark"
              onPress={shareCode}
            />
            {isOwner ? <Button title="Đổi mã mới" icon="refresh" kind="ghost" onPress={newCode} /> : null}
          </Animated.View>
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 4, gap: 16 },
  containerStatic: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 20, gap: 16 },
  hero: { borderRadius: radius.xl, padding: 20, gap: 20, overflow: 'hidden', ...shadow.raised },
  heroTitle: { fontFamily: font.extrabold, fontSize: 30, lineHeight: 36, color: '#fff', letterSpacing: -0.7 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroSub: { fontFamily: font.semibold, fontSize: 14, color: 'rgba(255,255,255,0.92)' },
  statRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(18,33,58,0.28)',
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
  },
  stat: { flex: 1, gap: 2 },
  statLabel: { fontFamily: font.medium, fontSize: 11, color: 'rgba(255,255,255,0.75)' },
  statValue: { fontFamily: font.extrabold, fontSize: 15, color: '#fff' },
  nudge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#F8D3CB',
    borderStyle: 'dashed',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  pendingAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    minHeight: 56,
  },
  addIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EAF0FC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: 130, backgroundColor: colors.bg, borderRadius: radius.md, padding: 14, gap: 6 },
  code: {
    backgroundColor: colors.ink,
    borderRadius: radius.lg,
    paddingVertical: 24,
    alignItems: 'center',
    gap: 6,
    overflow: 'hidden',
  },
  codeText: { fontFamily: font.extrabold, fontSize: 36, letterSpacing: 6, color: '#fff' },
});
