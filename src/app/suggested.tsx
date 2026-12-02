/**
 * A suggested folder before it is made (`?key=`): the payments it would hold, with "Make a folder" and "Not now".
 * Nothing changes until one of those is tapped.
 */
import { useEffect, useMemo, useState } from 'react';
import { SectionList, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { MonthHeading, ReceiptRow, byMonth } from '@/components/receipt-row';
import { showToast } from '@/components/toast';
import { Button, EmptyState, Text, tabular } from '@/components/ui';
import { acceptSuggestion, dismissSuggestion, groupSuggestions, onVaultChange, suggestionReceipts, type GroupSuggestion, type Receipt } from '@/lib/db';
import { money, thisMonth } from '@/lib/format';
import { HERO_BASE, onHero, radius, space, useTheme } from '@/lib/theme';

export default function SuggestedScreen() {
  const t = useTheme();
  const { key } = useLocalSearchParams<{ key: string }>();
  const [suggestion, setSuggestion] = useState<GroupSuggestion | null | undefined>(undefined);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = async () => {
      const s = (await groupSuggestions()).find((x) => x.key === key) ?? null;
      setReceipts(s ? await suggestionReceipts(s.payeeKeys) : []);
      setSuggestion(s);
    };
    load().catch(() => setSuggestion(null));
    return onVaultChange(() => load().catch(() => {}));
  }, [key]);

  const sections = useMemo(() => byMonth(receipts), [receipts]);
  const totals = useMemo(() => {
    const month = thisMonth();
    let out = 0;
    let got = 0;
    let monthOut = 0;
    for (const r of receipts) {
      if (r.direction === 'in') got += r.amount;
      else {
        out += r.amount + r.fee;
        if (r.paid_at.startsWith(month)) monthOut += r.amount + r.fee;
      }
    }
    return { out, got, monthOut };
  }, [receipts]);

  async function make() {
    if (!suggestion) return;
    setBusy(true);
    try {
      const id = await acceptSuggestion(suggestion);
      showToast(`Made “${suggestion.name}”. New payments go there automatically`);
      router.replace({ pathname: '/group/[id]', params: { id: String(id) } });
    } finally {
      setBusy(false);
    }
  }

  function notNow() {
    if (!suggestion) return;
    dismissSuggestion(suggestion.key);
    showToast('Suggestion hidden');
    router.back();
  }

  if (suggestion === undefined) return null;
  if (suggestion === null) return <EmptyState icon="folder" title="No longer suggested" message="It was made into a folder or hidden." />;

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <View style={{ borderRadius: radius.xl, borderCurve: 'continuous', padding: 20, gap: 4, backgroundColor: HERO_BASE, backgroundImage: t.hero }}>
        <Text style={{ color: onHero.muted, fontSize: 14, fontWeight: '600' }}>This month</Text>
        <Text style={[tabular, { color: onHero.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 }]}>{money(totals.monthOut)}</Text>
        <Text style={{ color: onHero.muted, fontSize: 14 }}>
          {money(totals.out)} in all · {receipts.length} receipt{receipts.length === 1 ? '' : 's'}
          {totals.got ? <Text style={{ color: onHero.income }}> · {money(totals.got)} received</Text> : null}
        </Text>
      </View>
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, paddingHorizontal: space.xs }}>
        Suggested: {suggestion.why}. Not a folder yet. Make it one and these payments, and new ones, go in it.
      </Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button title="Make a folder" icon="newFolder" busy={busy} onPress={() => make().catch(() => {})} style={{ flex: 1 }} />
        <Button title="Not now" variant="secondary" onPress={notNow} style={{ flex: 1 }} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: suggestion.name }} />
      <SectionList
        sections={sections}
        keyExtractor={(r) => String(r.id)}
        ListHeaderComponent={header}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: space.xxl * 2 }}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <MonthHeading month={section.key} rows={section.data} />}
        renderItem={({ item, index, section }) => <ReceiptRow r={item} first={index === 0} last={index === section.data.length - 1} showDay />}
      />
    </View>
  );
}
