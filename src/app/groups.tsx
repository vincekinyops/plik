/**
 * Folders: the user's own folders of receipts, plus suggestions (someone paid again and again, several bills).
 * The vault list still shows every receipt; this is another way to look at them.
 */
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { HeaderButton } from '@/components/header-button';
import { Icon } from '@/components/icon';
import { showToast } from '@/components/toast';
import { Button, Card, EmptyState, Group, ListRow, SectionTitle, Tap, Text } from '@/components/ui';
import {
  acceptSuggestion,
  dismissSuggestion,
  groupSuggestions,
  hiddenSuggestionCount,
  listGroups,
  onVaultChange,
  resetFolders,
  restoreSuggestions,
  type GroupSuggestion,
  type GroupSummary,
} from '@/lib/db';
import { formatWhen, money, thisMonth } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function Groups() {
  const t = useTheme();
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [suggestions, setSuggestions] = useState<GroupSuggestion[]>([]);
  const [hidden, setHidden] = useState(0);

  useEffect(() => {
    const load = () =>
      Promise.all([listGroups(thisMonth()), groupSuggestions()])
        .then(([g, s]) => {
          setGroups(g);
          setSuggestions(s);
          setHidden(hiddenSuggestionCount());
        })
        .catch(() => {});
    load();
    return onVaultChange(load);
  }, []);

  async function accept(s: GroupSuggestion) {
    const id = await acceptSuggestion(s);
    showToast(`Made “${s.name}”. New payments go there automatically`);
    router.push({ pathname: '/group/[id]', params: { id: String(id) } });
  }

  function startOver() {
    const count = groups?.length ?? 0;
    Alert.alert('Start over?', 'Suggestions are worked out again from all your receipts. Receipts, names, categories and notes stay.', [
      ...(hidden
        ? [{ text: `Show ${plural(hidden, 'hidden suggestion')} again`, onPress: () => (restoreSuggestions(), showToast('Hidden suggestions are back')) }]
        : []),
      ...(count
        ? [
            {
              text: count === 1 ? 'Delete the folder' : `Delete all ${count} folders`,
              style: 'destructive' as const,
              onPress: () => resetFolders().then(() => showToast('Folders cleared. Suggestions are fresh')),
            },
          ]
        : []),
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  if (groups === null) return null;
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl * 2 }}
      style={{ backgroundColor: t.bg }}
    >
      <Stack.Screen
        options={{
          headerRight: () => <HeaderButton icon="newFolder" label="New folder" onPress={() => router.push('/group-name')} />,
        }}
      />

      {groups.length ? (
        <Group inset={58}>
          {groups.map((g) => (
            <ListRow
              key={g.id}
              icon="folder"
              title={g.name}
              subtitle={
                g.count
                  ? `${plural(g.count, 'receipt')} · last ${formatWhen(g.last!, false)}${g.monthOut ? ` · ${money(g.monthOut)} this month` : ''}`
                  : 'Empty'
              }
              onPress={() => router.push({ pathname: '/group/[id]', params: { id: String(g.id) } })}
            />
          ))}
        </Group>
      ) : !suggestions.length ? (
        <EmptyState
          icon="folder"
          title="No folders yet"
          message="Open a receipt and pick “New folder”. Later payments to the same person or store go there by themselves."
        />
      ) : null}

      {suggestions.length ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle>Suggested</SectionTitle>
          {suggestions.map((s) => (
            <Card key={s.key} style={{ gap: space.md }}>
              <Tap
                accessibilityRole="button"
                accessibilityHint="See its payments"
                onPress={() => router.push({ pathname: '/suggested', params: { key: s.key } })}
                scaleTo={0.98}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: t.text, fontSize: 17, fontWeight: '700' }}>{s.name}</Text>
                  <Text style={{ color: t.muted, fontSize: 14 }}>{s.why}</Text>
                  <Text style={{ color: t.primary, fontSize: 14, fontWeight: '600' }}>See payments</Text>
                </View>
                <Icon name="forward" size={13} color={t.muted} />
              </Tap>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button title="Make a folder" icon="newFolder" onPress={() => accept(s).catch(() => {})} style={{ flex: 1 }} />
                <Button
                  title="Not now"
                  variant="secondary"
                  onPress={() => {
                    dismissSuggestion(s.key);
                    showToast('Suggestion hidden');
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {groups.length ? (
        <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, paddingHorizontal: space.xs }}>
          To add a receipt, open it and pick a folder. Later payments to the same person or store go there by themselves.
        </Text>
      ) : null}

      {groups.length || hidden ? <Button title="Start over…" variant="plain" onPress={startOver} /> : null}
    </ScrollView>
  );
}
