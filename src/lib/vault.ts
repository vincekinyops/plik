/**
 * Getting a screenshot into the vault: OCR → parse → skip duplicates → keep a compressed copy in the app's own
 * folder → save the row. Used by the gallery scan, the share sheet and "Add from Photos".
 *
 * The copy lives in the app's private documents folder, so the receipt survives the user deleting the
 * original from the gallery.
 */
import { useSyncExternalStore } from 'react';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import Ocr from '../../modules/receipt-ocr/src/ReceiptOcrModule';
import { allReceiptImages, deleteReceiptRow, findByKey, insertReceipt, linkAsset, saveReread, vaultChanged, type Receipt } from './db';
import { dedupeKey, joinRows, parseReceipt } from './parse';

export type ImportResult =
  | { status: 'saved'; receipt: Receipt }
  | { status: 'duplicate'; id: number }
  | { status: 'not-receipt' }
  | { status: 'error'; message: string };

export interface ImportSource {
  uri: string;
  source: Receipt['source'];
  /** Gallery photo id, for the cleanup offer. */
  assetId?: string | null;
  /** When the photo was taken (ms). Used when the receipt's own date can't be read. */
  takenAt?: number | null;
}

const vaultDir = () => {
  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
};

export const imageFile = (name: string) => new File(vaultDir(), name);

const pad = (n: number) => String(n).padStart(2, '0');
export function localStamp(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Text of an image. Falls back to a re-encoded copy when the OCR can't open the original (iOS ph:// links). */
async function readText(uri: string) {
  try {
    return await Ocr.recognize(uri);
  } catch {
    const copy = await (await ImageManipulator.manipulate(uri).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
    try {
      return await Ocr.recognize(copy.uri);
    } finally {
      new File(copy.uri).delete();
    }
  }
}

/** Screenshots are 1–3 MB PNGs; a 0.7 JPEG at full size is ~300 KB and still sharp enough to show as proof. */
async function keepCopy(uri: string): Promise<string> {
  const saved = await (await ImageManipulator.manipulate(uri).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  const name = `${randomUUID()}.jpg`;
  await new File(saved.uri).move(imageFile(name));
  return name;
}

export async function importImage({ uri, source, assetId = null, takenAt = null }: ImportSource): Promise<ImportResult> {
  try {
    const ocr = await readText(uri);
    const rows = joinRows(ocr.lines);
    const parsed = parseReceipt(rows);
    if (!parsed) return { status: 'not-receipt' };

    const key = dedupeKey(parsed, assetId ?? randomUUID());
    const existing = await findByKey(key);
    if (existing) {
      if (assetId && !existing.asset_id) await linkAsset(existing.id, assetId);
      return { status: 'duplicate', id: existing.id };
    }

    const image = await keepCopy(uri);
    const receipt = await insertReceipt({
      ...parsed,
      dedupe_key: key,
      paid_at: parsed.paidAt ?? localStamp(takenAt ?? Date.now()),
      date_read: parsed.paidAt ? 1 : 0,
      image,
      asset_id: assetId,
      source,
      raw_text: rows.map((l) => l.text).join('\n'),
    });
    if (!receipt) {
      // Saved by another import a moment ago (share sheet and gallery scan at once).
      imageFile(image).delete();
      const again = await findByKey(key);
      return again ? { status: 'duplicate', id: again.id } : { status: 'error', message: 'Could not save the receipt.' };
    }
    vaultChanged();
    return { status: 'saved', receipt };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/** Reads the vault's copy again with the current parser (after a parser fix). False when no receipt is found in it. */
export async function rereadReceipt(r: Pick<Receipt, 'id' | 'image'>): Promise<boolean> {
  const ocr = await readText(imageFile(r.image).uri);
  const rows = joinRows(ocr.lines);
  const parsed = parseReceipt(rows);
  if (!parsed) return false;
  await saveReread(r.id, parsed, rows.map((l) => l.text).join('\n'), dedupeKey(parsed, `receipt:${r.id}`));
  return true;
}

/** Progress of "Read all receipts again", shared with the screens. */
let rereadState = { running: false, done: 0, total: 0, changed: 0 };
const rereadSubs = new Set<() => void>();
const setReread = (patch: Partial<typeof rereadState>) => {
  rereadState = { ...rereadState, ...patch };
  rereadSubs.forEach((fn) => fn());
};
export const useReread = () =>
  useSyncExternalStore(
    (fn) => {
      rereadSubs.add(fn);
      return () => void rereadSubs.delete(fn);
    },
    () => rereadState,
  );

/** Reads every receipt's saved copy again with the current parser. Keeps going if the screen is closed. */
export async function rereadAll() {
  if (rereadState.running) return;
  const rows = await allReceiptImages();
  setReread({ running: true, done: 0, total: rows.length, changed: 0 });
  let changed = 0;
  try {
    for (const [i, r] of rows.entries()) {
      try {
        if (await rereadReceipt(r)) changed++;
      } catch {
        /* image missing or unreadable: leave the receipt as it is */
      }
      setReread({ done: i + 1, changed });
    }
  } finally {
    setReread({ running: false });
  }
}

export async function deleteReceipt(r: Pick<Receipt, 'id' | 'image'>) {
  await deleteReceiptRow(r.id);
  try {
    const f = imageFile(r.image);
    if (f.exists) f.delete();
  } catch {
    /* already gone */
  }
  vaultChanged();
}
