import { View } from 'react-native';
import { onHero, useTheme } from '@/lib/theme';

/** A thin bar filled to `value` (0–1). `onDark` for use on the hero gradient. */
export function ProgressBar({ value, onDark }: { value: number; onDark?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: onDark ? onHero.glass : t.fill, overflow: 'hidden' }}>
      <View style={{ width: `${Math.round(Math.min(1, value) * 100)}%`, height: '100%', backgroundColor: onDark ? onHero.text : t.primary }} />
    </View>
  );
}
