/**
 * Over-the-air updates (EAS Update, `eas update --channel production`), like the KMC Ledger app.
 *
 * - Cold start: asks for a newer update. If there is one, it shows "Updating Plik…", downloads it and restarts
 *   into it (giving up after 20 seconds on a slow connection; it then applies on the next start).
 * - Not when a receipt was shared into Plik on this launch: restarting could lose it, so the update just
 *   downloads and applies next time.
 * - Back from the background: downloads quietly, never restarts, so nothing typed is lost.
 *
 * The gallery scan and the tips wait for the check (`useUpdatePhase() === 'done'`). Skipped while developing
 * (`expo start`). Any error just lets the app carry on.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, StyleSheet } from 'react-native';
import * as Updates from 'expo-updates';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Text } from '@/components/ui';
import { shareReceived } from './capture';
import { useTheme } from './theme';

const DOWNLOAD_LIMIT_MS = 20_000;
/** Checks again when the app comes back after this long in the background. */
const RECHECK_MS = 30 * 60_000;

type Phase = 'checking' | 'updating' | 'done';

const otaEnabled = () => !__DEV__ && Updates.isEnabled;

let phase: Phase = otaEnabled() ? 'checking' : 'done';
const listeners = new Set<() => void>();
const setPhase = (p: Phase) => {
  if (phase === 'done') return;
  phase = p;
  listeners.forEach((l) => l());
};

export const useUpdatePhase = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => phase,
  );

const timeout = (ms: number) => new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

async function coldStart() {
  if (!otaEnabled()) return setPhase('done');
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return setPhase('done');
    if (shareReceived()) {
      setPhase('done');
      await Updates.fetchUpdateAsync();
      return;
    }
    setPhase('updating');
    const fetched = await Promise.race([Updates.fetchUpdateAsync(), timeout(DOWNLOAD_LIMIT_MS)]);
    // A share can arrive while it downloads: keep it, restart next time.
    if (fetched.isNew && !shareReceived()) await Updates.reloadAsync();
    else setPhase('done');
  } catch {
    setPhase('done');
  }
}

/** Lives once in the root layout. Covers the app with "Updating Plik…" while a new update loads. */
export function UpdateGate() {
  const current = useUpdatePhase();

  useEffect(() => {
    let lastCheck = Date.now();
    coldStart();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !otaEnabled() || Date.now() - lastCheck < RECHECK_MS) return;
      lastCheck = Date.now();
      Updates.checkForUpdateAsync()
        .then((check) => (check.isAvailable ? Updates.fetchUpdateAsync() : null))
        .catch(() => {});
    });
    return () => sub.remove();
  }, []);

  return current === 'updating' ? <Updating /> : null;
}

function Updating() {
  const t = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, styles.screen, { backgroundColor: t.bg }]}>
      <ActivityIndicator size="large" color={t.primary} />
      <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>Updating Plik…</Text>
      <Text style={{ color: t.muted, fontSize: 14, textAlign: 'center' }}>Getting the newest version. This takes a few seconds.</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { alignItems: 'center', justifyContent: 'center', gap: 20, padding: 32, zIndex: 20 },
});
