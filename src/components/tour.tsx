/**
 * Step-by-step tips that point at real buttons: the screen dims, the button stays lit, and a small popup with an
 * arrow says what it does. Next (or a tap anywhere) moves on; Skip tips ends it. Each screen's tips show once
 * (lib/tips.ts).
 *
 * A tip's target is a plain View with a ref (wrap the button in one; `collapsable={false}` so Android keeps it).
 * `prepare` runs first, e.g. to scroll the target into view. A target that can't be found or is off screen gets
 * the popup in the middle, with no arrow.
 */
import { useCallback, useEffect, useState, type RefObject } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions, type ViewInstance } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Button, Tap, Text, tabular } from '@/components/ui';
import { useUpdatePhase } from '@/lib/app-updates';
import { haptic } from '@/lib/haptics';
import { setTipsSeen, tipsSeen, type TipSet } from '@/lib/tips';
import { radius, space, useTheme } from '@/lib/theme';

export interface Tip {
  target: RefObject<ViewInstance | null>;
  title: string;
  text: string;
  prepare?: () => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SHADE = 'rgba(4, 15, 48, 0.72)';
/** Room around the lit button, the arrow's size, and the popup's distance from the screen edge. */
const PAD = 6;
const ARROW = 9;
const EDGE = 16;

/** Shows the `set` tips once, a moment after the screen is shown and `ready` (and any app update is in). */
export function useTips(set: TipSet, screenReady: boolean) {
  const [on, setOn] = useState(false);
  const updated = useUpdatePhase() === 'done';
  const ready = screenReady && updated;
  useFocusEffect(
    useCallback(() => {
      if (!ready || tipsSeen(set)) return;
      const timer = setTimeout(() => setOn(true), 700);
      return () => clearTimeout(timer);
    }, [set, ready]),
  );
  const done = useCallback(() => {
    setTipsSeen(set);
    setOn(false);
  }, [set]);
  return { showing: on, done };
}

/** A rounded rectangle, for the hole in the shade. */
function rounded({ x, y, w, h }: Rect, r: number) {
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

export function Tour({ tips, visible, onDone }: { tips: Tip[]; visible: boolean; onDone: () => void }) {
  const t = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const [step, setStep] = useState(0);
  // Where the current tip's button is (null: can't be shown). Kept with its step so an old one is ignored.
  const [found, setFound] = useState<{ step: number; rect: Rect | null } | null>(null);
  const tip = tips[step];
  const last = step === tips.length - 1;

  useEffect(() => {
    if (!visible || !tip) return;
    tip.prepare?.();
    const timer = setTimeout(
      () => {
        const node = tip.target.current;
        if (!node) return setFound({ step, rect: null });
        node.measureInWindow((x, y, w, h) => {
          const onScreen = w > 0 && h > 0 && y >= 0 && y + h <= H;
          setFound({ step, rect: onScreen ? { x, y, w, h } : null });
        });
      },
      tip.prepare ? 350 : 60,
    );
    return () => clearTimeout(timer);
  }, [visible, tip, step, H]);

  const finish = () => {
    onDone();
    setStep(0);
    setFound(null);
  };
  const next = () => {
    if (last) return finish();
    haptic.select();
    setStep(step + 1);
  };

  if (!tip) return null;
  const ready = found?.step === step;
  const target = ready ? found.rect : null;
  const hole = target ? { x: target.x - PAD, y: target.y - PAD, w: target.w + PAD * 2, h: target.h + PAD * 2 } : null;
  const r = hole ? Math.min(20, hole.h / 2) : 0;

  // The popup goes under the button when the button is in the top half of the screen, else above it.
  const bw = Math.min(W - EDGE * 2, 360);
  const cx = hole ? hole.x + hole.w / 2 : W / 2;
  const left = Math.min(Math.max(cx - bw / 2, EDGE), W - EDGE - bw);
  const below = hole ? hole.y + hole.h / 2 < H / 2 : false;
  const place = hole ? (below ? { top: hole.y + hole.h + ARROW + 4 } : { bottom: H - hole.y + ARROW + 4 }) : { top: H / 2 - 110 };
  const arrowLeft = Math.min(Math.max(cx - left - ARROW, radius.lg), bw - radius.lg - ARROW * 2);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={finish}>
      <Pressable style={StyleSheet.absoluteFill} onPress={next} accessibilityLabel={last ? 'Close tips' : 'Next tip'}>
        <Svg width={W} height={H}>
          <Path d={`M0 0H${W}V${H}H0Z${hole ? rounded(hole, r) : ''}`} fill={SHADE} fillRule="evenodd" />
        </Svg>
      </Pressable>
      {hole ? <View pointerEvents="none" style={[styles.ring, { left: hole.x, top: hole.y, width: hole.w, height: hole.h, borderRadius: r }]} /> : null}

      {ready ? (
        <Animated.View key={step} entering={FadeIn.duration(180)} accessibilityViewIsModal style={[styles.bubble, place, { left, width: bw, backgroundColor: t.card }]}>
          {hole ? <View style={[styles.arrow, { left: arrowLeft, backgroundColor: t.card }, below ? { top: -ARROW + 1 } : { bottom: -ARROW + 1 }]} /> : null}
          <Text style={[tabular, { color: t.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4 }]}>
            TIP {step + 1} OF {tips.length}
          </Text>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 17, fontWeight: '700' }}>
            {tip.title}
          </Text>
          <Text style={{ color: t.body, fontSize: 15, lineHeight: 21 }}>{tip.text}</Text>
          <View style={[styles.actions, last && { justifyContent: 'flex-end' }]}>
            {last ? null : (
              <Tap onPress={finish} hitSlop={10} style={styles.skip}>
                <Text style={{ color: t.muted, fontSize: 15, fontWeight: '600' }}>Skip tips</Text>
              </Tap>
            )}
            <Button size="sm" title={last ? 'Got it' : 'Next'} onPress={next} />
          </View>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 2, borderColor: 'rgba(255, 255, 255, 0.9)' },
  bubble: { position: 'absolute', gap: space.sm, padding: space.lg, borderRadius: radius.xl, borderCurve: 'continuous', boxShadow: '0 12px 32px rgba(0, 0, 0, 0.35)' },
  arrow: { position: 'absolute', width: ARROW * 2, height: ARROW * 2, transform: [{ rotate: '45deg' }], borderRadius: 3 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.xs },
  skip: { minHeight: 38, justifyContent: 'center' },
});
