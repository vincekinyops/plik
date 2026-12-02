/** Starting a gallery scan from a button (home screen bar, Settings): asks which scan, then shows its progress. */
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { showToast } from '@/components/toast';
import { galleryAccess, getScanState, scanGallery, setOnboarded } from './gallery';

/** New screenshots only, or `all` of them. False when Photos access was refused. */
export async function startScan(all = false): Promise<boolean> {
  const access = await galleryAccess(true);
  setOnboarded();
  if (access === 'denied') {
    showToast('Allow Photos access in Settings to scan', 'warn');
    return false;
  }
  router.push('/scan');
  scanGallery({ all }).catch(() => {});
  return true;
}

/** The scan button: new screenshots only, or go back through every screenshot on the phone. */
export function askScan(onStarted?: () => void) {
  if (getScanState().running) {
    router.push('/scan');
    return;
  }
  const go = (all: boolean) => startScan(all).then((ok) => ok && onStarted?.());
  Alert.alert('Scan your gallery', 'Screenshots already read are skipped.', [
    { text: 'New screenshots', onPress: () => void go(false) },
    { text: 'All screenshots, even old ones', onPress: () => void go(true) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
