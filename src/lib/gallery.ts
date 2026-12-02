/**
 * Finds payment screenshots in the photo gallery and imports them.
 *
 * - First run: the last 3 months, so the first receipts show up fast. After that, only photos newer than the last
 *   finished scan, checked each time the app comes to the front (no background watcher: both phones kill those).
 * - "All screenshots" goes back to the oldest photo. Photos already read are skipped, so it only reads the older ones.
 * - Cheap filter first (screenshot flag, PNG, tall phone-shaped image, wallet names in the file name), so
 *   camera photos never reach OCR. OCR + parser then throw out memes and chats.
 * - Every photo read is remembered (seen_assets), so stopping halfway or rescanning never redoes work.
 */
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { Asset, AssetField, MediaSubtype, MediaType, Query, getPermissionsAsync, requestPermissionsAsync, type AssetMetadata } from 'expo-media-library';
import Storage from 'expo-sqlite/kv-store';
import { markSeen, seenAssets } from './db';
import { importImage, type ImportResult } from './vault';

const LAST_SCAN = 'gallery.lastScan';
const ONBOARDED = 'onboarded';
const DAY = 24 * 60 * 60 * 1000;
export const FIRST_SCAN_DAYS = 90;

export const isOnboarded = () => Storage.getItemSync(ONBOARDED) === '1';
export const setOnboarded = () => Storage.setItemSync(ONBOARDED, '1');
const lastScan = () => Number(Storage.getItemSync(LAST_SCAN) ?? 0) || 0;

export type Access = 'all' | 'limited' | 'denied';

export async function galleryAccess(ask: boolean): Promise<Access> {
  const res = ask ? await requestPermissionsAsync(false, ['photo']) : await getPermissionsAsync(false, ['photo']);
  if (!res.granted) return 'denied';
  return res.accessPrivileges === 'limited' ? 'limited' : 'all';
}

/* ------------------------------------------------------------------ progress, shared with the screens */

export interface ScanState {
  running: boolean;
  /** Photos to read, and how many are done. */
  total: number;
  done: number;
  saved: number;
  duplicates: number;
  /** The newest saved receipt, for the "Saved ₱145.00 to Mang Inasal" line. */
  last: ImportResult | null;
  finishedAt: number | null;
}

let state: ScanState = { running: false, total: 0, done: 0, saved: 0, duplicates: 0, last: null, finishedAt: null };
const subs = new Set<() => void>();
const set = (patch: Partial<ScanState>) => {
  state = { ...state, ...patch };
  subs.forEach((fn) => fn());
};

export const getScanState = () => state;

export const useScan = () =>
  useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    () => state,
  );

let stopRequested = false;
export const stopScan = () => {
  stopRequested = true;
};

/* ------------------------------------------------------------------ finding candidates */

const WALLET_FILE = /screenshot|screen_shot|gcash|maya|receipt|instapay|gotyme|seabank|bpi|bdo|unionbank|transfer/i;

/** Before any OCR: could this photo be a payment screenshot? */
function maybeReceipt(m: AssetMetadata): boolean {
  if (m.mediaSubtypes?.includes(MediaSubtype.SCREENSHOT)) return true;
  const name = m.filename ?? '';
  if (WALLET_FILE.test(name) || /\.png$/i.test(name)) return true;
  // Phones are ~2:1 tall; camera photos are 4:3 or 16:9 (1.78).
  if (m.width && m.height && m.height / m.width >= 1.9) return true;
  return false;
}

// Android screenshots often have no "date taken", so Android goes by date modified.
const TIME_FIELD = Platform.OS === 'android' ? AssetField.MODIFICATION_TIME : AssetField.CREATION_TIME;
const timeOf = (m: AssetMetadata) => (Platform.OS === 'android' ? (m.modificationTime ?? m.creationTime) : (m.creationTime ?? m.modificationTime)) ?? 0;

/** Newest first, stopping at `since`. Sorting and comparing in JS avoids the platforms' different time units. */
async function photosSince(since: number, cap: number): Promise<AssetMetadata[]> {
  const out: AssetMetadata[] = [];
  const page = 200;
  for (let offset = 0; offset < cap; offset += page) {
    const batch = await new Query()
      .eq(AssetField.MEDIA_TYPE, MediaType.IMAGE)
      .orderBy({ key: TIME_FIELD, ascending: false })
      .limit(page)
      .offset(offset)
      .exeForMetadata();
    for (const m of batch) {
      if (timeOf(m) <= since) return out;
      out.push(m);
    }
    if (batch.length < page) break;
  }
  return out;
}

/* ------------------------------------------------------------------ the scan */

/**
 * Imports payment screenshots newer than the last finished scan (or 3 months back the first time).
 * `all` reads every screenshot on the phone instead.
 * Only one scan runs at a time; a second call while one runs does nothing.
 */
export async function scanGallery(opts: { all?: boolean } = {}) {
  if (state.running) return;
  stopRequested = false;
  const since = opts.all ? 0 : lastScan() || Date.now() - FIRST_SCAN_DAYS * DAY;
  set({ running: true, total: 0, done: 0, saved: 0, duplicates: 0, last: null, finishedAt: null });

  try {
    const photos = await photosSince(since, opts.all ? 200_000 : 5000);
    const newest = photos.length ? timeOf(photos[0]) : 0;
    const candidates = photos.filter(maybeReceipt);
    const seen = await seenAssets(candidates.map((m) => m.id));
    const todo = candidates.filter((m) => !seen.has(m.id));
    set({ total: todo.length });

    let { saved, duplicates } = state;
    for (const [i, m] of todo.entries()) {
      if (stopRequested) break;
      let uri: string;
      try {
        uri = await new Asset(m.id).getUri();
      } catch {
        // iCloud-only photo that can't be fetched right now: try again next scan.
        set({ done: i + 1 });
        continue;
      }
      const res = await importImage({ uri, source: 'gallery', assetId: m.id, takenAt: timeOf(m) || null });
      if (res.status !== 'error') await markSeen(m.id, res.status === 'saved' ? res.receipt.id : res.status === 'duplicate' ? res.id : null);
      if (res.status === 'saved') saved++;
      if (res.status === 'duplicate') duplicates++;
      set({ done: i + 1, saved, duplicates, ...(res.status === 'saved' && { last: res }) });
    }

    // Only move the mark forward after a full pass; a stopped scan picks up where it left off.
    if (!stopRequested && newest > lastScan()) Storage.setItemSync(LAST_SCAN, String(newest));
  } finally {
    set({ running: false, finishedAt: Date.now() });
  }
}

/** Catch-up scan each time the app comes to the front, once the user has said yes to the gallery. */
export function startForegroundScans() {
  const run = async () => {
    if (!isOnboarded()) return;
    if ((await galleryAccess(false)) === 'denied') return;
    scanGallery().catch(() => {});
  };
  run();
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active') run();
  });
  return () => sub.remove();
}
