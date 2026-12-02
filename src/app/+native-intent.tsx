import { getShareExtensionKey } from 'expo-share-intent';

/**
 * The share sheet opens the app with a link like `receiptvault://dataUrl=…`. That isn't a screen, so send it
 * to the vault; useShareCapture (root layout) picks up the shared image from there.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return '/';
    return path;
  } catch {
    return '/';
  }
}
