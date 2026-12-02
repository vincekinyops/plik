/**
 * The building blocks every screen is made of. Every screen uses this file's Text (not React Native's), so the
 * Settings → Text size choice reaches all of the app's writing.
 *
 * - Tap: anything pressable. It shrinks a little under the finger and springs back.
 * - Button, Field + Input, SearchField, Segmented, Chips: actions and form parts.
 * - Card, Group + ListRow: surfaces. A Group is one rounded block of rows split by hairlines (no box per row).
 * - DetailRow: a label and its value, for an entry's or a bill's details inside a Group.
 * - IconTile, Pill, SectionTitle, Notice, EmptyState, Skeleton: small pieces.
 * - Sheet: a panel that slides up from the bottom (month and date pickers). Drag it down or tap outside to close.
 */
import { Children, Fragment, createContext, use, useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text as RNText,
  StyleSheet,
  TextInput,
  View,
  type ColorValue,
  type PressableProps,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '@/lib/haptics';
import { motion, radius, space, useTheme, type Theme } from '@/lib/theme';
import { Icon, type IconName } from './icon';

/** The phone's own text size setting can add up to this much on top of the app's (more breaks the layouts). */
const MAX_PHONE_SCALE = 1.3;
const DEFAULT_SIZE = 14;

/** Figures line up in columns. */
export const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

/** Sizes `style` by the text size setting: font size (14 when unset) and line height. */
function scaled(style: TextProps['style'], scale: number, inherit: boolean): TextStyle[] {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const fontSize = flat.fontSize !== undefined ? flat.fontSize * scale : inherit ? undefined : DEFAULT_SIZE * scale;
  const lineHeight = flat.lineHeight !== undefined ? flat.lineHeight * scale : undefined;
  return [flat, { ...(fontSize !== undefined && { fontSize }), ...(lineHeight !== undefined && { lineHeight }) }];
}

/* Text inside Text keeps its parent's size unless it sets its own. */
const InText = createContext(false);

export function Text({ style, ...props }: TextProps) {
  const t = useTheme();
  const nested = use(InText);
  return (
    <InText value>
      <RNText maxFontSizeMultiplier={MAX_PHONE_SCALE} {...props} style={scaled(style, t.scale, nested)} />
    </InText>
  );
}

/** Shadow under raised surfaces. Dark mode uses a hairline border instead (shadows don't show on navy). */
export const raised = (t: Theme): ViewStyle =>
  t.dark ? { borderWidth: StyleSheet.hairlineWidth, borderColor: t.line } : { boxShadow: `0 1px 2px ${t.shadow}, 0 10px 28px -14px ${t.shadow}` };

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that shrinks slightly while held. `dim` greys it out (disabled look). */
export function Tap({
  style,
  scaleTo = 0.97,
  dim,
  haptic: feel,
  onPress,
  onPressIn,
  onPressOut,
  children,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  dim?: boolean;
  haptic?: 'tap' | 'select';
  children?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const pressed = useSharedValue(0);
  const base = dim ? 0.45 : 1;
  const anim = useAnimatedStyle(() => ({
    opacity: base - pressed.get() * 0.12,
    transform: [{ scale: reduce ? 1 : 1 - pressed.get() * (1 - scaleTo) }],
  }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      onPressIn={(e) => {
        pressed.set(withTiming(1, { duration: 90 }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.set(withSpring(0, motion.spring));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (feel) haptic[feel]();
        onPress?.(e);
      }}
      style={[style, anim]}
    >
      {children}
    </AnimatedPressable>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'plain';

export function Button({
  title,
  onPress,
  busy,
  busyText,
  disabled,
  variant = 'primary',
  size = 'md',
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  /** Shown next to the spinner while busy, e.g. 'Uploading 40%'. */
  busyText?: string;
  disabled?: boolean;
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const look: Record<ButtonVariant, { bg: ColorValue; fg: string }> = {
    primary: { bg: t.primary, fg: t.onPrimary },
    secondary: { bg: t.primarySoft, fg: t.primary },
    danger: { bg: t.expenseSoft, fg: t.danger },
    plain: { bg: 'transparent', fg: t.primary },
  };
  const { bg, fg } = look[variant];
  const off = disabled || busy;
  const sm = size === 'sm';
  return (
    <Tap
      accessibilityLabel={busy && busyText ? busyText : title}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      onPress={onPress}
      disabled={off}
      dim={disabled && !busy}
      haptic={variant === 'primary' ? 'tap' : undefined}
      style={[
        styles.button,
        { minHeight: (sm ? 38 : 52) * t.scale, backgroundColor: bg, paddingHorizontal: sm ? 14 : 20 },
        variant === 'primary' && !t.dark && { boxShadow: `0 8px 20px -8px ${t.primary}` },
        style,
      ]}
    >
      {busy ? (
        <>
          <ActivityIndicator color={fg} />
          {busyText ? <Text style={[styles.buttonText, tabular, { color: fg }]}>{busyText}</Text> : null}
        </>
      ) : (
        <>
          {icon ? <Icon name={icon} size={sm ? 14 : 17} color={fg} /> : null}
          <Text style={[styles.buttonText, { color: fg, fontSize: sm ? 14 : 16 }]} numberOfLines={2}>
            {title}
          </Text>
        </>
      )}
    </Tap>
  );
}

/** A round icon-only button (e.g. the month arrows). Needs a label for screen readers. */
export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  color,
  bg,
  size = 36,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: ColorValue;
  bg?: ColorValue;
  size?: number;
}) {
  const t = useTheme();
  const s = size * t.scale;
  return (
    <Tap
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      dim={disabled}
      hitSlop={8}
      scaleTo={0.9}
      style={{ width: s, height: s, borderRadius: s / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg ?? t.primarySoft }}
    >
      <Icon name={icon} size={size * 0.45} color={color ?? t.primary} />
    </Tap>
  );
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: t.muted }]}>{label}</Text>
      {children}
      {error ? (
        <View style={styles.inline}>
          <Icon name="error" size={13} color={t.danger} />
          <Text selectable style={[styles.small, { color: t.danger, flex: 1 }]}>
            {error}
          </Text>
        </View>
      ) : hint ? (
        <Text style={[styles.small, { color: t.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** A filled text box. Its edge turns blue while typing in it, red when it has an error. */
export function Input({ error, style, ref, onFocus, onBlur, ...props }: TextInputProps & { error?: boolean; ref?: Ref<TextInputInstance> }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={t.muted}
      selectionColor={t.primary}
      maxFontSizeMultiplier={MAX_PHONE_SCALE}
      {...props}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[
        ...scaled([styles.input, style], t.scale, false),
        {
          minHeight: Number(StyleSheet.flatten([styles.input, style])?.minHeight ?? 48) * t.scale,
          backgroundColor: t.fill,
          color: t.text,
          borderColor: error ? t.danger : focused ? t.primary : 'transparent',
        },
      ]}
    />
  );
}

/** Search box with a magnifying glass and a clear button. */
export function SearchField({ value, onChangeText, placeholder }: { value: string; onChangeText: (v: string) => void; placeholder: string }) {
  const t = useTheme();
  return (
    <View style={[styles.search, raised(t), { backgroundColor: t.card, minHeight: 46 * t.scale }]}>
      <Icon name="search" size={16} color={t.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        selectionColor={t.primary}
        returnKeyType="search"
        autoCorrect={false}
        maxFontSizeMultiplier={MAX_PHONE_SCALE}
        accessibilityLabel="Search"
        style={{ flex: 1, color: t.text, fontSize: 16 * t.scale, paddingVertical: 10 }}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => onChangeText('')}>
          <Icon name="clear" size={17} color={t.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** One choice out of a few, side by side. The white highlight slides to the picked one. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const seg = width ? (width - 6) / options.length : 0;
  const x = useSharedValue(0);
  const placed = useRef(false);

  useEffect(() => {
    if (!seg) return;
    // The first time it is measured it jumps into place; after that it slides.
    if (placed.current) x.set(withSpring(index * seg, motion.spring));
    else x.set(index * seg);
    placed.current = true;
  }, [index, seg, x]);

  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View accessibilityRole="tablist" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={[styles.segmented, { backgroundColor: t.chip }]}>
      {seg ? (
        <Animated.View
          style={[styles.thumb, { width: seg, backgroundColor: t.dark ? t.line : t.card }, !t.dark && { boxShadow: '0 1px 3px rgba(8, 31, 92, 0.16)' }, thumb]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              haptic.select();
              onChange(o.value);
            }}
            style={[styles.segment, { minHeight: 36 * t.scale }]}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? t.text : t.muted, fontWeight: on ? '700' : '500', textAlign: 'center' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Tappable suggestions under a text box. The picked one is filled in blue with a tick. */
export function Chips({ items, onPick, selected }: { items: string[]; onPick: (v: string) => void; selected?: string }) {
  const t = useTheme();
  if (!items.length) return null;
  return (
    <View style={styles.chips}>
      {items.map((item) => {
        const on = selected?.toLowerCase() === item.toLowerCase();
        return (
          <Tap
            key={item}
            accessibilityState={{ selected: on }}
            haptic="select"
            scaleTo={0.94}
            onPress={() => onPick(item)}
            style={[styles.chip, { backgroundColor: on ? t.primary : t.fill }]}
          >
            {on ? <Icon name="check" size={11} color={t.onPrimary} weight="bold" /> : null}
            <Text style={{ color: on ? t.onPrimary : t.body, fontSize: 13, fontWeight: on ? '600' : '500' }}>{item}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[styles.card, raised(t), { backgroundColor: t.card }, style]}>{children}</View>;
}

/** A thin line between rows, starting `inset` from the left. */
export function Hairline({ inset = space.lg }: { inset?: number }) {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.line, marginLeft: inset }} />;
}

/**
 * One rounded block of rows with hairlines between them. `inset` lines the hairlines up with the row text
 * (past the icons).
 */
export function Group({ children, header, footer, inset = space.lg, style }: { children: ReactNode; header?: string; footer?: ReactNode; inset?: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const rows = Children.toArray(children);
  return (
    <View style={{ gap: space.sm }}>
      {header ? <SectionTitle>{header}</SectionTitle> : null}
      <View style={[styles.group, raised(t), { backgroundColor: t.card }, style]}>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 ? <Hairline inset={inset} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {typeof footer === 'string' ? <Text style={[styles.footer, { color: t.muted }]}>{footer}</Text> : footer}
    </View>
  );
}

/**
 * A row in a Group: icon tile, title and subtitle, then a value, a control or a chevron on the right. `center`
 * makes it a plain blue action row (e.g. 'Send a test notification').
 */
export function ListRow({
  icon,
  tint,
  title,
  subtitle,
  value,
  right,
  onPress,
  chevron = !!onPress,
  destructive,
  center,
}: {
  icon?: IconName;
  /** The icon tile's colour; the tile is filled with it (like the phone's own Settings). */
  tint?: string;
  title: string;
  subtitle?: string;
  value?: string;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  center?: boolean;
}) {
  const t = useTheme();
  const body = (
    <>
      {icon ? <IconTile name={icon} color="#ffffff" bg={tint ?? t.primary} size={30} /> : null}
      <View style={{ flex: 1, gap: 2, alignItems: center ? 'center' : 'stretch' }}>
        <Text style={{ color: destructive ? t.danger : center ? t.primary : t.text, fontSize: 16, fontWeight: destructive || center ? '600' : '400' }}>{title}</Text>
        {subtitle ? <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18 }}>{subtitle}</Text> : null}
        {value && t.large ? <Text style={{ color: t.muted, fontSize: 15 }}>{value}</Text> : null}
      </View>
      {value && !t.large ? (
        <Text selectable style={{ color: t.muted, fontSize: 15, maxWidth: '55%', textAlign: 'right' }}>
          {value}
        </Text>
      ) : null}
      {right}
      {chevron ? <Icon name="forward" size={13} color={t.muted} /> : null}
    </>
  );
  const rowStyle = [styles.listRow, { minHeight: 52 * t.scale }];
  if (!onPress) return <View style={rowStyle}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [rowStyle, pressed && { backgroundColor: t.fill }]}>
      {body}
    </Pressable>
  );
}

/** A label and its value. Long values (descriptions, notes) wrap under the label. */
export function DetailRow({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const t = useTheme();
  const long = t.large || value.length > 28;
  return (
    <View style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12, alignItems: long ? 'flex-start' : 'center' }}>
      <View style={{ width: 30 * t.scale, alignItems: 'center', paddingTop: long ? 2 : 0 }}>
        <Icon name={icon} size={16} color={t.primary} />
      </View>
      <View style={[{ flex: 1, gap: 2 }, !long && { flexDirection: 'row', justifyContent: 'space-between', gap: space.md }]}>
        <Text style={{ color: t.muted, fontSize: long ? 13 : 15 }}>{label}</Text>
        <Text selectable style={{ color: t.text, fontSize: 15, fontWeight: '500', textAlign: long ? 'left' : 'right', flexShrink: 1 }}>
          {value}
        </Text>
      </View>
    </View>
  );
}

/** A rounded square holding an icon. */
export function IconTile({ name, color, bg, size = 40 }: { name: IconName; color: ColorValue; bg: ColorValue; size?: number }) {
  const t = useTheme();
  const s = size * t.scale;
  return (
    <View style={{ width: s, height: s, borderRadius: s * 0.3, borderCurve: 'continuous', backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={size * 0.48} color={color} />
    </View>
  );
}

export type Tone = 'warn' | 'danger' | 'success' | 'muted' | 'primary';

export function toneColors(t: Theme, tone: Tone) {
  return {
    warn: { bg: t.warnBg, fg: t.warn },
    danger: { bg: t.expenseSoft, fg: t.danger },
    success: { bg: t.incomeSoft, fg: t.income },
    muted: { bg: t.fill, fg: t.muted },
    primary: { bg: t.primarySoft, fg: t.primary },
  }[tone];
}

/** A small rounded label, e.g. 'Not paid' or 'Due tomorrow'. */
export function Pill({ text, tone, icon }: { text: string; tone: Tone; icon?: IconName }) {
  const t = useTheme();
  const { bg, fg } = toneColors(t, tone);
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={10} color={fg} weight="bold" /> : null}
      <Text style={{ color: fg, fontSize: 12, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

/** A heading over a block, with an optional figure on the right. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.sectionTitle}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
        {children}
      </Text>
      {aside}
    </View>
  );
}

/** A coloured note with an icon: an error, a warning or a tip. */
export function Notice({ tone = 'danger', icon, children }: { tone?: Tone; icon?: IconName; children: ReactNode }) {
  const t = useTheme();
  const { bg, fg } = toneColors(t, tone);
  return (
    <View style={[styles.notice, { backgroundColor: bg }]}>
      <Icon name={icon ?? (tone === 'danger' ? 'error' : tone === 'warn' ? 'warning' : 'info')} size={16} color={fg} />
      <Text selectable style={{ color: tone === 'muted' ? t.body : fg, fontSize: 14, lineHeight: 20, flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/** Shown when a list has nothing in it. */
export function EmptyState({ icon = 'empty', title, message, action }: { icon?: IconName; title: string; message?: string; action?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.empty}>
      <View style={{ width: 64 * t.scale, height: 64 * t.scale, borderRadius: 32 * t.scale, backgroundColor: t.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={28} color={t.primary} />
      </View>
      <Text style={{ color: t.text, fontSize: 17, fontWeight: '700', textAlign: 'center' }}>{title}</Text>
      {message ? <Text style={{ color: t.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>{message}</Text> : null}
      {action}
    </View>
  );
}

/** A grey placeholder block that gently pulses while the real thing loads. */
export function Skeleton({ width, height = 12, round }: { width: number | `${number}%`; height?: number; round?: boolean }) {
  const t = useTheme();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!reduce) pulse.set(withRepeat(withTiming(0.45, { duration: 800 }), -1, true));
  }, [pulse, reduce]);
  const anim = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  return <Animated.View style={[{ width, height, borderRadius: round ? height / 2 : 6, backgroundColor: t.line }, anim]} />;
}

/** Placeholder rows in the shape of the ledger list. */
export function SkeletonRows({ count = 5 }: { count?: number }) {
  const t = useTheme();
  return (
    <View accessibilityLabel="Loading" style={[styles.group, raised(t), { backgroundColor: t.card }]}>
      {Array.from({ length: count }, (_, i) => (
        <Fragment key={i}>
          {i > 0 ? <Hairline inset={68} /> : null}
          <View style={[styles.listRow, { paddingVertical: 14 }]}>
            <Skeleton width={40} height={40} round />
            <View style={{ flex: 1, gap: 8 }}>
              <Skeleton width={i % 2 ? '45%' : '60%'} />
              <Skeleton width={i % 2 ? '70%' : '35%'} height={10} />
            </View>
            <Skeleton width={72} />
          </View>
        </Fragment>
      ))}
    </View>
  );
}

/**
 * A panel that slides up from the bottom over a dimmed screen. It closes by tapping outside, dragging it down,
 * or the phone's back button; each calls `onClose`, and the parent sets `visible` to false.
 */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const height = useSharedValue(800);

  // Rendering while hidden only happens when it opens, so this is the "just opened" moment.
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      drag.set(0);
      progress.set(withSpring(1, { damping: 26, stiffness: 240, mass: 0.9 }));
    } else {
      progress.set(
        withTiming(0, { duration: motion.base }, (done) => {
          if (done) scheduleOnRN(setMounted, false);
        }),
      );
    }
  }, [visible, mounted, progress, drag]);

  const pan = usePanGesture({
    activeOffsetY: 8,
    // Sideways swipes (the calendar's months) stay with the content.
    failOffsetX: [-20, 20],
    onUpdate: (e) => {
      'worklet';
      drag.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 900) scheduleOnRN(onClose);
      else drag.set(withSpring(0, motion.spring));
    },
  });

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - progress.get()) * height.get() + drag.get() }] }));

  if (!mounted) return null;
  return (
    <Modal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* A Modal is outside the app's gesture root on Android, so it needs its own. */}
      <GestureHandlerRootView style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(4, 15, 48, 0.5)' }, backdrop]}>
          <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View
            onLayout={(e) => height.set(e.nativeEvent.layout.height)}
            style={[styles.sheet, { backgroundColor: t.card, paddingBottom: Math.max(insets.bottom, space.lg) + space.sm }, panel]}
          >
            <View style={[styles.grabber, { backgroundColor: t.line }]} />
            {title ? (
              <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
                {title}
              </Text>
            ) : null}
            {children}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

export const styles = StyleSheet.create({
  button: { borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space.sm, paddingVertical: 10 },
  buttonText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600' },
  small: { fontSize: 12, lineHeight: 16 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: radius.md, borderCurve: 'continuous', paddingHorizontal: 14, fontSize: 16 },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, borderCurve: 'continuous', paddingHorizontal: 14 },
  segmented: { flexDirection: 'row', borderRadius: radius.md, borderCurve: 'continuous', padding: 3 },
  thumb: { position: 'absolute', top: 3, bottom: 3, left: 3, borderRadius: 9, borderCurve: 'continuous' },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.full },
  card: { borderRadius: radius.xl, borderCurve: 'continuous', padding: space.lg },
  group: { borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10 },
  footer: { fontSize: 13, lineHeight: 18, paddingHorizontal: space.lg },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, alignSelf: 'flex-start' },
  sectionTitle: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, paddingHorizontal: space.xs },
  notice: { flexDirection: 'row', gap: 10, padding: space.md, borderRadius: radius.md, borderCurve: 'continuous', alignItems: 'flex-start' },
  empty: { alignItems: 'center', gap: 10, paddingVertical: space.xxl, paddingHorizontal: space.xl },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous', paddingHorizontal: 20, paddingTop: 10, gap: space.lg },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3 },
});
