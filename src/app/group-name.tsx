/**
 * Name a group. Opened three ways:
 * - `?receipt=ID`: from a receipt. Makes the group and puts the receipt (and its payee) in it.
 * - `?group=ID`: rename.
 * - no params: an empty group, filled later from receipts.
 */
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { showToast } from '@/components/toast';
import { Button, Field, Input, Text } from '@/components/ui';
import { createGroup, getGroup, getReceipt, renameGroup, setReceiptGroup, titleOf, type Receipt } from '@/lib/db';
import { thisMonth } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';

export default function GroupName() {
  const t = useTheme();
  const params = useLocalSearchParams<{ receipt?: string; group?: string }>();
  const groupId = params.group ? Number(params.group) : null;
  const receiptId = params.receipt ? Number(params.receipt) : null;
  const [name, setName] = useState('');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (groupId) getGroup(groupId, thisMonth()).then((g) => g && setName(g.name)).catch(() => {});
    if (receiptId) getReceipt(receiptId).then(setReceipt).catch(() => {});
  }, [groupId, receiptId]);

  async function save() {
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    try {
      if (groupId) {
        await renameGroup(groupId, clean);
        router.back();
        return;
      }
      const id = await createGroup(clean);
      if (receiptId) {
        await setReceiptGroup(receiptId, id);
        showToast(receipt?.payee_key ? `Added. New payments to ${titleOf(receipt)} go to ${clean} too` : `Added to ${clean}`);
        router.back();
      } else {
        router.replace({ pathname: '/group/[id]', params: { id: String(id) } });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.xl, gap: space.lg }} style={{ backgroundColor: t.bg }}>
      <Field label="Name">
        <Input value={name} onChangeText={setName} placeholder="e.g. Rent, Bills, Kuya Ben" autoCapitalize="words" autoFocus returnKeyType="done" onSubmitEditing={save} />
      </Field>
      {receipt ? (
        <View>
          <Text style={{ color: t.muted, fontSize: 14, lineHeight: 20 }}>
            {receipt.payee_key
              ? `This receipt and every payment to ${titleOf(receipt)}, now and later, goes in this folder.`
              : 'Only this receipt goes in. The name on it could not be read, so later ones can’t be matched.'}
          </Text>
        </View>
      ) : null}
      <Button title={groupId ? 'Save' : 'Make folder'} icon="check" busy={busy} disabled={!name.trim()} onPress={save} />
    </ScrollView>
  );
}
