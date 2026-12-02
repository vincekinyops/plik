/**
 * Icon buttons for the top bar. Each gets its own 44×44 touch area (Apple's minimum) instead of a small icon
 * plus hitSlop, so buttons side by side never steal each other's taps.
 */
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { useTheme } from '@/lib/theme';

export function HeaderButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.4 : 1 })}
    >
      <Icon name={icon} size={22} color={t.primary} />
    </Pressable>
  );
}

export function HeaderButtons({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{children}</View>;
}
