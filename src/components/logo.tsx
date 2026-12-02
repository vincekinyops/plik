/**
 * The Plik logo: one paperclip wire bent into a p, then "lik" in the same wire. Drawn from the masters in
 * design/logo (build.py); copy CLIP and LIK from there (plik-logo.svg) if the drawing changes.
 */
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '@/lib/theme';

const CLIP = 'M63 215V93A65 65 0 0 1 193 93V135A46 46 0 0 1 101 135V85A13 13 0 0 1 127 85V135A20 20 0 0 0 167 135V93A39 39 0 0 0 89 93V215A13 13 0 0 1 63 215Z';
const LIK = 'M223 -20L223 168A13 13 0 0 0 249 168L249 -20A13 13 0 0 0 223 -20ZM277 41L277 168A13 13 0 0 0 303 168L303 41A13 13 0 0 0 277 41ZM331 -20L331 168A13 13 0 0 0 357 168L357 -20A13 13 0 0 0 331 -20ZM354.47 135.7L418.47 48.7A13 13 0 0 0 397.53 33.3L333.53 120.3A13 13 0 0 0 354.47 135.7ZM355.14 105.14L401.14 175.14A13 13 0 0 0 422.86 160.86L376.86 90.86A13 13 0 0 0 355.14 105.14Z';

/** The clip alone (`size` = height), or the full "plik" wordmark with `word`. Brand blue unless `color` is given. */
export function Logo({ size = 32, color, word }: { size?: number; color?: string; word?: boolean }) {
  const t = useTheme();
  const fill = color ?? t.primary;
  if (!word) {
    return (
      <Svg width={(size * 130) / 200} height={size} viewBox="63 28 130 200" accessibilityLabel="Plik">
        <Path d={CLIP} fill={fill} />
      </Svg>
    );
  }
  return (
    <Svg width={(size * 400) / 296} height={size} viewBox="40 -50 400 296" accessibilityLabel="Plik">
      <Path d={CLIP + LIK} fill={fill} />
      <Circle cx={290} cy={-4} r={17} fill={fill} />
    </Svg>
  );
}
