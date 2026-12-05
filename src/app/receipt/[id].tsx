/**
 * One receipt: the screenshot, Copy ref / Send proof, the details, and the user's corrections.
 * A name, category or group set here becomes the payee's rule (applied to their other and future receipts).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/icon';
import { showToast } from '@/components/toast';
import { Tour, useTips, type Tip } from '@/components/tour';
import { Button, Chips, DetailRow, EmptyState, Field, Group, Input, ListRow, Notice, Text, tabular } from '@/components/ui';
import { CATEGORIES, getReceipt, listGroups, onVaultChange, setReceiptGroup, titleOf, updateReceipt, type GroupSummary, type Receipt } from '@/lib/db';
import { formatRef, formatWhen, money, parsePesos, thisMonth } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { PROVIDER_NAMES } from '@/lib/parse';
import { radius, space, useTheme } from '@/lib/theme';
import { deleteReceipt, imageFile, rereadReceipt } from '@/lib/vault';

export default function ReceiptScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [r, setR] = useState<Receipt | null | undefined>(undefined);
  const [zoom, setZoom] = useState(false);
  const [showText, setShowText] = useState(false);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [rereading, setRereading] = useState(false);

  // Edit form
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  // First receipt opened: tips for Send proof, the name and the folder. The page scrolls to each one.
  const scroll = useRef<ScrollViewInstance>(null);
  const proofRef = useRef<ViewInstance>(null);
  const nameRef = useRef<ViewInstance>(null);
  const folderRef = useRef<ViewInstance>(null);
  const formY = useRef(0);
  const folderY = useRef(0);
  const tips = useTips('receipt', !!r);
  const tour = useMemo<Tip[]>(() => {
    const scrollTo = (y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - 160), animated: true });
    return [
      {
        target: proofRef,
        title: 'Send proof fast',
        text: 'Send proof shares this receipt to Messenger, Viber or any app. Copy Ref # copies just the reference number.',
      },
      {
        target: nameRef,
        title: 'Give them a name',
        text: 'GCash hides names like JU*N D*LA CR*Z. Type a name like Kuya Ben once and every receipt to them changes.',
        prepare: () => scrollTo(formY.current),
      },
      {
        target: folderRef,
        title: 'Put them in a folder',
        text: 'Pick a folder and every payment to them goes there, now and later. Tap Save changes when you’re done.',
        prepare: () => scrollTo(formY.current + folderY.current),
      },
    ];
  }, []);
  const endTips = () => {
    tips.done();
    scroll.current?.scrollTo({ y: 0, animated: true });
  };

  // Load, and reload after edits elsewhere (e.g. a rule from another receipt filled in this one's category).
  useEffect(() => {
    let live = true;
    const fetch = () => {
      listGroups(thisMonth())
        .then((g) => live && setGroups(g))
        .catch(() => {});
      return getReceipt(Number(id))
        .then((row) => {
          if (!live) return;
          setR(row);
          if (row) {
            setName(row.name ?? '');
            setCategory(row.category);
            setNote(row.note ?? '');
            setAmount((row.amount / 100).toFixed(2));
          }
        })
        .catch(() => live && setR(null));
    };
    fetch();
    const off = onVaultChange(fetch);
    return () => {
      live = false;
      off();
    };
  }, [id]);

  if (r === undefined) return null;
  if (r === null) return <EmptyState icon="error" title="Receipt not found" message="It may have been deleted." />;

  const uri = imageFile(r.image).uri;
  const incoming = r.direction === 'in';
  const amountValue = parsePesos(amount);
  const dirty =
    (name.trim() || null) !== r.name || category !== r.category || (note.trim() || null) !== r.note || (amountValue !== null && amountValue !== r.amount);

  async function save() {
    if (!r) return;
    if (amountValue === null || amountValue <= 0) {
      showToast('Enter the amount like 1,500.00', 'warn');
      return;
    }
    setSaving(true);
    try {
      await updateReceipt(r.id, { name: name.trim() || null, category, note: note.trim() || null, amount: amountValue });
      showToast(name.trim() || category ? 'Saved. Future payments to them are tagged too' : 'Saved');
    } finally {
      setSaving(false);
    }
  }

  const NEW_GROUP = '+ New folder';
  async function pickGroup(label: string) {
    if (!r) return;
    if (label === NEW_GROUP) {
      router.push({ pathname: '/group-name', params: { receipt: String(r.id) } });
      return;
    }
    const g = groups.find((x) => x.name === label);
    if (!g) return;
    const leaving = g.id === r.group_id;
    await setReceiptGroup(r.id, leaving ? null : g.id);
    if (leaving) showToast(`Removed from ${g.name}`);
    else showToast(r.payee_key ? `Added. New payments to ${titleOf(r)} go to ${g.name} too` : `Added to ${g.name}`);
  }

  async function readAgain() {
    if (!r || rereading) return;
    setRereading(true);
    try {
      const ok = await rereadReceipt(r);
      showToast(ok ? 'Read again' : 'No receipt found in the screenshot. Nothing changed', ok ? 'success' : 'warn');
    } catch {
      showToast('Could not read the screenshot', 'warn');
    } finally {
      setRereading(false);
    }
  }

  async function copyRef() {
    if (!r?.ref) return;
    await Clipboard.setStringAsync(r.ref);
    haptic.success();
    showToast('Reference number copied');
  }

  async function sendProof() {
    if (!(await Sharing.isAvailableAsync())) {
      showToast('Sharing is not available on this phone', 'warn');
      return;
    }
    // The phone's share sheet: Messenger, Viber, Telegram, email…
    await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Send proof of payment' });
  }

  function confirmDelete() {
    if (!r) return;
    Alert.alert('Delete this receipt?', 'It is removed from Plik. The screenshot in your gallery (if still there) is not touched.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteReceipt(r);
          router.back();
        },
      },
    ]);
  }

  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: PROVIDER_NAMES[r.provider] }} />
      <ScrollView
        ref={scroll}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: insets.bottom + space.xxl }}
      >
        {/* Amount and who */}
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text style={[tabular, { color: incoming ? t.income : t.expense, fontSize: 36, fontWeight: '800', letterSpacing: -0.6 }]}>
            {incoming ? '+' : '−'}
            {money(r.amount)}
          </Text>
          <Text style={{ color: t.text, fontSize: 17, fontWeight: '600', textAlign: 'center' }}>
            {incoming ? 'From ' : 'To '}
            {titleOf(r)}
          </Text>
          <Text style={{ color: t.muted, fontSize: 14 }}>{formatWhen(r.paid_at)}</Text>
        </View>

        <View ref={proofRef} collapsable={false} style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Copy Ref #" icon="copy" variant="secondary" onPress={copyRef} disabled={!r.ref} style={{ flex: 1 }} />
          <Button title="Send proof" icon="share" onPress={sendProof} style={{ flex: 1 }} />
        </View>

        <Pressable accessibilityRole="imagebutton" accessibilityLabel="Show the receipt full screen" onPress={() => setZoom(true)}>
          <Image source={{ uri }} style={[styles.shot, { backgroundColor: t.fill }]} contentFit="contain" transition={150} />
        </Pressable>

        <Group header="Details">
          {r.ref ? <DetailRow icon="number" label="Reference no." value={formatRef(r.ref)} /> : <DetailRow icon="number" label="Reference no." value="Not found" />}
          <DetailRow icon="calendar" label={r.date_read ? 'Date' : 'Date (screenshot time)'} value={formatWhen(r.paid_at)} />
          {r.counterparty ? <DetailRow icon="person" label={incoming ? 'From' : 'Sent to'} value={r.counterparty} /> : null}
          {r.account ? <DetailRow icon="card" label="Account" value={r.account} /> : null}
          <DetailRow icon="wallet" label="Wallet" value={PROVIDER_NAMES[r.provider]} />
          {r.kind ? <DetailRow icon="doc" label="Type" value={r.kind} /> : null}
          {r.fee ? <DetailRow icon="info" label="Fee" value={money(r.fee)} /> : null}
        </Group>

        <View style={{ gap: space.lg }} onLayout={(e) => (formY.current = e.nativeEvent.layout.y)}>
          <View ref={nameRef} collapsable={false}>
            <Field label="Your name for them" hint={r.counterparty ? `Shown instead of “${r.counterparty}”, on this and every payment to them.` : undefined}>
              <Input value={name} onChangeText={setName} placeholder={r.counterparty ?? 'e.g. Kuya Ben, Landlady'} autoCapitalize="words" returnKeyType="done" />
            </Field>
          </View>
          <Field label="Category">
            <Chips items={[...CATEGORIES]} selected={category ?? undefined} onPick={(c) => setCategory(c === category ? null : c)} />
          </Field>
          <View ref={folderRef} collapsable={false} onLayout={(e) => (folderY.current = e.nativeEvent.layout.y)}>
            <Field
              label="Folder"
              hint={r.payee_key ? `Every payment to ${titleOf(r)} goes in the folder, now and later.` : 'Only this receipt. The name on it could not be read.'}
            >
              <Chips items={[...groups.map((g) => g.name), NEW_GROUP]} selected={r.group_name ?? undefined} onPick={(g) => pickGroup(g).catch(() => {})} />
            </Field>
          </View>
          <Field label="Amount" hint="Fix it here if the screenshot was read wrong.">
            <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={amountValue === null} style={tabular} />
          </Field>
          <Field label="Note">
            <Input value={note} onChangeText={setNote} placeholder="e.g. December rent" multiline style={{ minHeight: 72, paddingTop: 12 }} />
          </Field>
          {dirty ? <Button title="Save changes" icon="check" busy={saving} onPress={save} /> : null}
        </View>

        <Group>
          <ListRow icon="scan" tint={t.muted} title={showText ? 'Hide text read from the screenshot' : 'Show text read from the screenshot'} onPress={() => setShowText((v) => !v)} chevron={false} />
          <ListRow
            icon="refresh"
            tint={t.muted}
            title={rereading ? 'Reading…' : 'Read the screenshot again'}
            subtitle="After an app update reads receipts better. Your name, category, note and folder stay."
            onPress={readAgain}
            chevron={false}
          />
          {showText ? (
            <View style={{ padding: space.lg }}>
              <Text selectable style={[tabular, { color: t.body, fontSize: 13, lineHeight: 19 }]}>
                {r.raw_text}
              </Text>
            </View>
          ) : null}
        </Group>

        {r.asset_gone ? <Notice tone="muted" icon="info">The original screenshot was deleted from your gallery. This copy is the only one.</Notice> : null}

        <Button title="Delete receipt" icon="trash" variant="danger" onPress={confirmDelete} />
      </ScrollView>

      <Tour tips={tour} visible={tips.showing} onDone={endTips} />

      <Modal visible={zoom} animationType="fade" onRequestClose={() => setZoom(false)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={() => setZoom(false)}
            hitSlop={12}
            style={[styles.close, { top: insets.top + space.md }]}
          >
            <Icon name="close" size={18} color="#ffffff" />
          </Pressable>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  shot: { width: '100%', aspectRatio: 9 / 16, borderRadius: radius.xl, borderCurve: 'continuous' },
  close: { position: 'absolute', right: space.lg, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
});
