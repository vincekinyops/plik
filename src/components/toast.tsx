/**
 * A short message that drops in at the top ("Saved ₱145.00 to Mang Inasal") and leaves after a few seconds.
 * Call `showToast()` from anywhere; `<Toaster />` sits once in the root layout.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '@/lib/haptics';
import { radius, space, useTheme } from '@/lib/theme';
import { Icon, type IconName } from './icon';
import { Text, raised } from './ui';

type Tone = 'success' | 'info' | 'warn';
interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

let next = 1;
let push: ((t: Toast) => void) | null = null;

export function showToast(text: string, tone: Tone = 'success') {
  if (tone === 'success') haptic.success();
  if (tone === 'warn') haptic.warning();
  push?.({ id: next++, text, tone });
}

export function Toaster() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    push = setToast;
    return () => {
      push = null;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  const look: Record<Tone, { icon: IconName; color: string }> = {
    success: { icon: 'done', color: t.income },
    info: { icon: 'info', color: t.primary },
    warn: { icon: 'warning', color: t.warn },
  };
  const { icon, color } = look[toast.tone];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top + space.sm, alignItems: 'center' }]}>
      <Animated.View
        key={toast.id}
        entering={FadeInUp.springify().damping(18)}
        exiting={FadeOutUp.duration(180)}
        accessibilityLiveRegion="polite"
        style={[styles.toast, raised(t), { backgroundColor: t.card }]}
      >
        <Icon name={icon} size={18} color={color} />
        <Text style={{ color: t.text, fontSize: 15, fontWeight: '600', flexShrink: 1 }}>{toast.text}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.full,
    maxWidth: '92%',
  },
});
