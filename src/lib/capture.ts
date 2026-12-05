/**
 * The two ways in besides the gallery scan: the share sheet ("Share → Plik" from GCash/Maya) and
 * "Add from Photos". Both import right away and say what happened in a toast.
 */
import { useEffect, useRef } from 'react';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useShareIntentContext } from 'expo-share-intent';
import { showToast } from '@/components/toast';
import { money } from './format';
import { PROVIDER_NAMES } from './parse';
import { importImage, type ImportResult } from './vault';

export function describe(res: ImportResult): string {
  switch (res.status) {
    case 'saved': {
      const r = res.receipt;
      const who = r.name ?? r.counterparty;
      const verb = r.direction === 'in' ? 'from' : 'to';
      const saved = who ? `Saved ${money(r.amount)} ${verb} ${who}` : `Saved ${money(r.amount)} (${PROVIDER_NAMES[r.provider]})`;
      return r.group_name ? `${saved} · in ${r.group_name}` : saved;
    }
    case 'duplicate':
      return 'Already in Plik';
    case 'not-receipt':
      return "That doesn't look like a payment receipt";
    case 'error':
      return `Couldn't read it: ${res.message}`;
  }
}

const tone = (res: ImportResult) => (res.status === 'saved' ? 'success' : res.status === 'duplicate' ? 'info' : 'warn');

async function importMany(items: { uri: string }[], source: 'share' | 'pick') {
  const results: ImportResult[] = [];
  for (const item of items) results.push(await importImage({ uri: item.uri, source }));

  if (results.length === 1) {
    const [res] = results;
    showToast(describe(res), tone(res));
    if (res.status === 'saved') router.push({ pathname: '/receipt/[id]', params: { id: String(res.receipt.id) } });
    if (res.status === 'duplicate') router.push({ pathname: '/receipt/[id]', params: { id: String(res.id) } });
    return;
  }
  const saved = results.filter((r) => r.status === 'saved').length;
  const dupes = results.filter((r) => r.status === 'duplicate').length;
  const skipped = results.length - saved - dupes;
  const parts = [`Saved ${saved} receipt${saved === 1 ? '' : 's'}`, dupes ? `${dupes} already in Plik` : '', skipped ? `${skipped} not receipts` : ''];
  showToast(parts.filter(Boolean).join(' · '), saved ? 'success' : 'info');
}

/** Whether something was shared into Plik since it started (an update then waits, see app-updates.tsx). */
let shared = false;
export const shareReceived = () => shared;

const asUri = (path: string) => (path.includes('://') ? path : `file://${path}`);

/** Lives in the root layout: picks up images shared to the app, also when the share started the app. */
export function useShareCapture() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const busy = useRef(false);

  useEffect(() => {
    if (!hasShareIntent || busy.current) return;
    shared = true;
    const images = (shareIntent.files ?? []).filter((f) => f.mimeType?.startsWith('image/'));
    busy.current = true;
    (async () => {
      try {
        if (!images.length) showToast('Share a screenshot of the receipt', 'warn');
        else await importMany(images.map((f) => ({ uri: asUri(f.path) })), 'share');
      } finally {
        resetShareIntent();
        busy.current = false;
      }
    })();
  }, [hasShareIntent, shareIntent, resetShareIntent]);
}

/** "Add from Photos": pick one or more screenshots by hand. */
export async function pickAndImport() {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 20, quality: 1 });
  if (res.canceled || !res.assets.length) return;
  await importMany(res.assets, 'pick');
}
