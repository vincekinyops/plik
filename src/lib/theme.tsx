/**
 * The KMC Ledger app's look: a six-step blue palette (navy #081F5C, royal #334EAC, sky #7096D1, ice #D0E3FF,
 * frost #E7F1FF, snow #F9FCFF). Light uses the pale steps for the page and borders, navy for headings and royal
 * for actions. Dark uses navy for cards and sky for actions. Money in, money out and warnings keep their own
 * green, red and amber so they still read at a glance.
 *
 * `fill` is the inside of text boxes, the `*Soft` colours tint the round icon tiles, and `hero` is the gradient
 * behind the month summary (white text on it in both modes).
 *
 * Settings → Appearance picks System, Light or Dark, and the text size (Normal, Large, Extra large); both are
 * kept on the phone. The text size is `theme.scale`, applied by the Text and Input components in
 * components/ui.tsx, and `theme.large` switches cramped rows to a stacked layout.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import Storage from 'expo-sqlite/kv-store';

const light = {
  dark: false,
  bg: '#e7f1ff', // page background (frost)
  card: '#f9fcff', // cards, form fields (snow)
  text: '#081f5c', // headings (navy)
  body: '#2b3f73', // body text, a softer navy
  muted: '#4d6799', // muted text, a darker sky so it stays readable
  line: '#d0e3ff', // hairline borders (ice)
  primary: '#334eac', // actions (royal)
  onPrimary: '#ffffff',
  income: '#08805a',
  expense: '#c0392b',
  warn: '#a85a00',
  warnBg: '#fff4e0',
  chip: '#d0e3ff', // tinted band (ice)
  danger: '#c0392b',
  fill: '#edf3fd', // inside of text boxes, on a card
  primarySoft: '#dfe9fc',
  incomeSoft: '#e0f3ea',
  expenseSoft: '#fbe5e2',
  shadow: 'rgba(8, 31, 92, 0.08)',
  hero: 'linear-gradient(135deg, #081f5c 0%, #1c3a8f 55%, #334eac 100%)',
};

type Palette = typeof light;
export type Theme = Palette & {
  /** Text size multiplier: 1, 1.2 or 1.4. */
  scale: number;
  /** Large or Extra large text: rows that sit side by side stack instead. */
  large: boolean;
};

const dark: Palette = {
  dark: true,
  bg: '#040f30', // page background, below navy
  card: '#081f5c', // cards, form fields (navy)
  text: '#f9fcff', // headings (snow)
  body: '#d0e3ff', // body text (ice)
  muted: '#93b0dd', // muted text, a lighter sky
  line: '#1d3a85', // hairline borders
  primary: '#7096d1', // actions (sky)
  onPrimary: '#081f5c', // navy on sky buttons
  income: '#3ddc97',
  expense: '#f07167',
  warn: '#f0b45a',
  warnBg: '#2e2414',
  chip: '#122d78', // tinted band
  danger: '#f07167',
  fill: '#0d2770',
  primarySoft: '#14307a',
  incomeSoft: 'rgba(61, 220, 151, 0.14)',
  expenseSoft: 'rgba(240, 113, 103, 0.15)',
  shadow: 'rgba(0, 0, 0, 0.35)',
  hero: 'linear-gradient(135deg, #0b2668 0%, #1d3a85 60%, #2f4fa8 100%)',
};

/** Text on the `hero` gradient, the same in light and dark. */
export const onHero = {
  text: '#ffffff',
  muted: 'rgba(255, 255, 255, 0.72)',
  glass: 'rgba(255, 255, 255, 0.14)',
  income: '#6ff0b4',
  expense: '#ffa59c',
  warn: '#ffd18a',
};

/** Spacing on a 4-point grid, corner radii, and animation timings. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, full: 999 } as const;
export const motion = { fast: 150, base: 240, spring: { damping: 20, stiffness: 260, mass: 0.8 } } as const;

/** The hero's solid colour, under the gradient (and where gradients don't draw). */
export const HERO_BASE = '#1c3a8f';

export type Appearance = 'system' | 'light' | 'dark';
const KEY = 'appearance';
const isAppearance = (v: unknown): v is Appearance => v === 'system' || v === 'light' || v === 'dark';

export type TextSize = 'normal' | 'large' | 'xlarge';
const SIZE_KEY = 'textSize';
export const TEXT_SCALE: Record<TextSize, number> = { normal: 1, large: 1.2, xlarge: 1.4 };
const isTextSize = (v: unknown): v is TextSize => v === 'normal' || v === 'large' || v === 'xlarge';

// Read once, synchronously, so the first frame already has the right colours.
const saved = (key: string) => {
  try {
    return Storage.getItemSync(key);
  } catch {
    return null;
  }
};

interface ThemeState {
  theme: Theme;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  textSize: TextSize;
  setTextSize: (s: TextSize) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [appearance, setChoice] = useState<Appearance>(() => {
    const v = saved(KEY);
    return isAppearance(v) ? v : 'system';
  });
  const [textSize, setSize] = useState<TextSize>(() => {
    const v = saved(SIZE_KEY);
    return isTextSize(v) ? v : 'normal';
  });

  const setAppearance = useCallback((a: Appearance) => {
    setChoice(a);
    Storage.setItemSync(KEY, a);
  }, []);
  const setTextSize = useCallback((s: TextSize) => {
    setSize(s);
    Storage.setItemSync(SIZE_KEY, s);
  }, []);

  const resolved = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance;
  const value = useMemo(() => {
    const scale = TEXT_SCALE[textSize];
    const theme: Theme = { ...(resolved === 'dark' ? dark : light), scale, large: scale > 1 };
    return { theme, appearance, setAppearance, textSize, setTextSize };
  }, [resolved, appearance, setAppearance, textSize, setTextSize]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppearance() {
  const state = useContext(ThemeContext);
  if (!state) throw new Error('useAppearance must be used inside ThemeProvider');
  return state;
}

export const useTheme = (): Theme => useAppearance().theme;
