import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp, FadeOut, FadeOutUp, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, font, radius, shadow } from '@/lib/theme';

import { Icon, type IconName } from './icon';
import { Button, IconBubble } from './ui';

/* ----------------------------------------------------------------- Toast */

type ToastAction = { label: string; run: () => void };
type Toast = { id: number; message: string; tone: 'success' | 'error' | 'info'; action?: ToastAction };
type ConfirmOpts = {
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'default';
  icon?: IconName;
};
type Ctx = {
  /** With an action (such as undo) the toast stays a little longer and shows a button. */
  toast: (message: string, tone?: Toast['tone'], action?: ToastAction) => void;
  confirm: (opts: ConfirmOpts) => Promise<boolean>;
};

const FeedbackContext = createContext<Ctx>({
  toast: () => {},
  confirm: async () => false,
});

export function useFeedback() {
  return useContext(FeedbackContext);
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<ConfirmOpts | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (message: string, tone: Toast['tone'] = 'success', action?: ToastAction) => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-2), { id, message, tone, action }]);
      setTimeout(() => dismiss(id), action ? 6000 : 2800);
    },
    [dismiss],
  );

  const confirm = useCallback((opts: ConfirmOpts) => {
    setDialog(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  function close(ok: boolean) {
    resolver.current?.(ok);
    resolver.current = null;
    setDialog(null);
  }

  const danger = dialog?.tone !== 'default';

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      <View pointerEvents="box-none" style={[styles.toastLayer, { top: insets.top + 12 }]}>
        {toasts.map((t) => (
          <Animated.View
            key={t.id}
            entering={FadeInUp.springify().damping(18)}
            exiting={FadeOutUp.duration(200)}
            accessibilityLiveRegion="polite"
            style={styles.toast}>
            <Icon
              name={t.tone === 'error' ? 'alert' : t.tone === 'info' ? 'sparkle' : 'check'}
              size={18}
              color={t.tone === 'error' ? '#FF9B8A' : '#5BE3BC'}
              strokeWidth={2.4}
            />
            <Text style={styles.toastText}>{t.message}</Text>
            {t.action ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  dismiss(t.id);
                  t.action!.run();
                }}
                hitSlop={8}
                style={({ pressed }) => [styles.toastBtn, pressed && { opacity: 0.7 }]}>
                <Text style={styles.toastBtnText}>{t.action.label}</Text>
              </Pressable>
            ) : null}
          </Animated.View>
        ))}
      </View>

      {/* Mount only while open: on web each Modal portals in mount order, so mounting late keeps the
          dialog above any sheet that is already open. */}
      {dialog ? (
        <Modal transparent visible animationType="none" onRequestClose={() => close(false)}>
          {dialog ? (
            <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={styles.backdrop}>
              <Pressable accessibilityLabel="Đóng" style={StyleSheet.absoluteFill} onPress={() => close(false)} />
              <Animated.View entering={ZoomIn.springify().damping(18).stiffness(220)} style={styles.dialog}>
                <IconBubble
                  name={dialog.icon ?? (danger ? 'alert' : 'sparkle')}
                  color={danger ? colors.red : colors.blue}
                  bg={danger ? '#FFE8E1' : '#EEEBFF'}
                  size={48}
                />
                <Animated.View entering={FadeInDown.delay(60)} style={{ gap: 6 }}>
                  <Text style={styles.dialogTitle}>{dialog.title}</Text>
                  <Text style={styles.dialogBody}>{dialog.message}</Text>
                </Animated.View>
                <View style={styles.dialogActions}>
                  <Button title="Huỷ" kind="secondary" style={{ flex: 1 }} onPress={() => close(false)} />
                  <Button
                    title={dialog.confirmLabel ?? 'Đồng ý'}
                    kind={danger ? 'primary' : 'dark'}
                    style={{ flex: 1 }}
                    onPress={() => close(true)}
                  />
                </View>
              </Animated.View>
            </Animated.View>
          ) : null}
        </Modal>
      ) : null}
    </FeedbackContext.Provider>
  );
}

const styles = StyleSheet.create({
  toastLayer: { position: 'absolute', left: 16, right: 16, alignItems: 'center', gap: 8, zIndex: 1000 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 440,
    backgroundColor: colors.ink,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    ...shadow.raised,
  },
  toastText: { fontFamily: font.semibold, fontSize: 14, color: '#fff', flexShrink: 1 },
  toastBtn: {
    marginLeft: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: '#ffffff22',
  },
  toastBtnText: { fontFamily: font.extrabold, fontSize: 13, color: '#FFC93C' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(28,24,56,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    padding: 22,
    gap: 14,
    ...shadow.raised,
  },
  dialogTitle: { fontFamily: font.display, fontSize: 19, color: colors.ink },
  dialogBody: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.muted },
  dialogActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
