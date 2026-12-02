/** One folder: its totals, who it catches automatically, and its receipts by month. */
import { useEffect, useMemo, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, SectionList, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { HeaderButton } from '@/components/header-button';
import { MonthHeading, ReceiptRow, byMonth } from '@/components/receipt-row';
import { EmptyState, Text, tabular } from '@/components/ui';
import { deleteGroup, getGroup, groupPayees, groupReceipts, onVaultChange, type GroupSummary, type Receipt } from '@/lib/db';
import { money, thisMonth } from '@/lib/format';
import { HERO_BASE, onHero, radius, space, useTheme } from '@/lib/theme';

export default function GroupScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = Number(id);
  const [group, setGroup] = useState<GroupSummary | null | undefined>(undefined);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [payees, setPayees] = useState<string[]>([]);

  useEffect(() => {
    const load = () =>
      Promise.all([getGroup(groupId, thisMonth()), groupReceipts(groupId), groupPayees(groupId)])
        .then(([g, rows, who]) => {
          setGroup(g);
          setReceipts(rows);
          setPayees(who);
        })
        .catch(() => setGroup(null));
    load();
    return onVaultChange(load);
  }, [groupId]);

  const sections = useMemo(() => byMonth(receipts), [receipts]);

  function confirmDelete() {
    if (!group) return;
    Alert.alert(`Delete “${group.name}”?`, 'Only the folder is removed. Its receipts stay in Plik.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete folder',
        style: 'destructive',
        onPress: async () => {
          await deleteGroup(groupId);
          router.back();
        },
      },
    ]);
  }

  function openMenu() {
    const rename = () => router.push({ pathname: '/group-name', params: { group: String(groupId) } });
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: ['Rename', 'Delete folder', 'Cancel'], destructiveButtonIndex: 1, cancelButtonIndex: 2 }, (i) => {
        if (i === 0) rename();
        if (i === 1) confirmDelete();
      });
    } else {
      Alert.alert(group?.name ?? 'Folder', undefined, [
        { text: 'Rename', onPress: rename },
        { text: 'Delete folder', style: 'destructive', onPress: confirmDelete },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  }

  if (group === undefined) return null;
  if (group === null) return <EmptyState icon="error" title="Folder not found" message="It may have been deleted." />;

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <View style={{ borderRadius: radius.xl, borderCurve: 'continuous', padding: 20, gap: 4, backgroundColor: HERO_BASE, backgroundImage: t.hero }}>
        <Text style={{ color: onHero.muted, fontSize: 14, fontWeight: '600' }}>This month</Text>
        <Text style={[tabular, { color: onHero.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 }]}>{money(group.monthOut)}</Text>
        <Text style={{ color: onHero.muted, fontSize: 14 }}>
          {money(group.out)} in all · {group.count} receipt{group.count === 1 ? '' : 's'}
          {group.in ? <Text style={{ color: onHero.income }}> · {money(group.in)} received</Text> : null}
        </Text>
      </View>
      {payees.length ? (
        <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, paddingHorizontal: space.xs }}>
          New payments to {payees.join(', ')} are added here automatically.
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen
        options={{
          title: group.name,
          headerRight: () => <HeaderButton icon="more" label="Folder options" onPress={openMenu} />,
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(r) => String(r.id)}
        ListHeaderComponent={header}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: space.xxl * 2 }}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <MonthHeading month={section.key} rows={section.data} />}
        renderItem={({ item, index, section }) => <ReceiptRow r={item} first={index === 0} last={index === section.data.length - 1} showDay />}
        ListEmptyComponent={<EmptyState icon="folder" title="No receipts yet" message="Open a receipt and pick this folder to add it." />}
      />
    </View>
  );
}
