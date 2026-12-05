/**
 * The vault, laid out like the KMC Ledger app. At the top, the month on the blue gradient: money sent and spent,
 * money received, the split between them, and the top recipients. Tap the month (or the calendar) to find a
 * month or a single day; the arrows step a month. Then Folders, search, and the receipts grouped by day.
 * Search looks through every month. The floating bar at the bottom scans the gallery or adds screenshots.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Alert, Platform, RefreshControl, SectionList, StyleSheet, View, type ViewInstance } from 'react-native';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Asset } from 'expo-media-library';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { CalendarSheet } from '@/components/calendar';
import { HeaderButton } from '@/components/header-button';
import { Icon } from '@/components/icon';
import { Logo } from '@/components/logo';
import { ProgressBar } from '@/components/progress';
import { DayHeading, ReceiptRow, byDay } from '@/components/receipt-row';
import { showToast } from '@/components/toast';
import { Tour, useTips, type Tip } from '@/components/tour';
import { Button, Card, EmptyState, IconButton, IconTile, SearchField, Tap, Text, raised, tabular } from '@/components/ui';
import { pickAndImport } from '@/lib/capture';
import { cleanupCandidates, groupSuggestions, listGroups, listReceipts, markAssetsGone, onVaultChange, titleOf, type Receipt } from '@/lib/db';
import { formatMonth, formatWeekday, money, shiftMonth, thisMonth } from '@/lib/format';
import { FIRST_SCAN_DAYS, isOnboarded, scanGallery, setOnboarded, useScan } from '@/lib/gallery';
import { askScan, startScan } from '@/lib/scan-actions';
import { HERO_BASE, onHero, radius, space, useTheme } from '@/lib/theme';

const GLASS = isLiquidGlassAvailable();

interface Totals {
  out: number;
  in: number;
  count: number;
  top: { who: string; total: number; count: number }[];
}

/** Money out (fees included), money in, and the three people or stores paid the most. */
function totalsOf(rows: Receipt[]): Totals {
  const byWho = new Map<string, { who: string; total: number; count: number }>();
  let out = 0;
  let income = 0;
  for (const r of rows) {
    if (r.direction === 'in') {
      income += r.amount;
      continue;
    }
    out += r.amount + r.fee;
    const key = r.payee_key ?? titleOf(r);
    const cur = byWho.get(key) ?? { who: titleOf(r), total: 0, count: 0 };
    byWho.set(key, { ...cur, total: cur.total + r.amount + r.fee, count: cur.count + 1 });
  }
  const top = [...byWho.values()].sort((a, b) => b.total - a.total).slice(0, 3);
  return { out, in: income, count: rows.length, top };
}

export default function Vault() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const scan = useScan();
  const latest = thisMonth();
  const [month, setMonth] = useState(latest);
  const [day, setDay] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(false);
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [cleanup, setCleanup] = useState<string[]>([]);
  const [groupInfo, setGroupInfo] = useState({ groups: 0, suggested: 0 });
  const [onboarded, setOnboardedState] = useState(isOnboarded);
  const [barHeight, setBarHeight] = useState(0);

  // First visit: tips pointing at the main buttons. The scan card waits until they're done.
  const scanRef = useRef<ViewInstance>(null);
  const addRef = useRef<ViewInstance>(null);
  const monthRef = useRef<ViewInstance>(null);
  const searchRef = useRef<ViewInstance>(null);
  const foldersRef = useRef<ViewInstance>(null);
  const settingsRef = useRef<ViewInstance>(null);
  const tips = useTips('home', receipts !== null);
  const tour = useMemo<Tip[]>(
    () => [
      {
        target: scanRef,
        title: 'Scan your gallery',
        text: 'Finds GCash and Maya receipts already in your Photos and reads them for you. Memes and chats are skipped.',
      },
      {
        target: addRef,
        title: 'Add one screenshot',
        text: `Pick a screenshot yourself. Even faster: in GCash or Maya, tap Share, then ${Platform.OS === 'ios' ? 'Save to Plik' : 'Plik'}.`,
      },
      { target: monthRef, title: 'Change the month', text: 'Tap the month to jump to any month or day. The arrows go one month back or forward.' },
      { target: searchRef, title: 'Search everything', text: 'Type a name, an amount like 2500, part of a ref no. or a month like dec 2026.' },
      { target: foldersRef, title: 'Folders', text: 'Keep rent, bills or one person’s receipts together. New payments to them go in by themselves.' },
      { target: settingsRef, title: 'Settings', text: 'Text size, dark mode, scanning old screenshots, and these tips again.' },
    ],
    [],
  );

  const search = query.trim();
  const load = useCallback(async () => {
    const [rows, gone, groups, suggested] = await Promise.all([
      listReceipts(search ? { query: search } : { month, day: day ?? undefined }),
      cleanupCandidates(),
      listGroups(latest),
      groupSuggestions(),
    ]);
    setReceipts(rows);
    setCleanup(gone.map((g) => g.asset_id));
    setGroupInfo({ groups: groups.length, suggested: suggested.length });
  }, [search, month, day, latest]);

  useEffect(() => {
    const timer = setTimeout(() => load().catch(() => {}), search ? 120 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);
  useEffect(() => onVaultChange(() => load().catch(() => {})), [load]);

  const totals = useMemo(() => totalsOf(receipts ?? []), [receipts]);
  const sections = useMemo(() => byDay(receipts ?? []), [receipts]);

  const goMonth = (m: string) => {
    setMonth(m);
    setDay(null);
  };

  function confirmCleanup() {
    Alert.alert(
      'Delete original screenshots?',
      `${cleanup.length} receipt screenshot${cleanup.length === 1 ? ' is' : 's are'} safely copied in Plik. Delete the originals from your gallery to free up space? Your phone will ask you to confirm.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete originals',
          style: 'destructive',
          onPress: async () => {
            try {
              await Asset.delete(cleanup.map((id) => new Asset(id)));
              await markAssetsGone(cleanup);
              showToast(`Deleted ${cleanup.length} screenshot${cleanup.length === 1 ? '' : 's'} from your gallery`);
            } catch {
              showToast('Nothing was deleted', 'info');
            }
          },
        },
      ],
    );
  }

  const header = (
    <View style={{ gap: space.lg, paddingBottom: space.xs }}>
      <Summary
        monthRef={monthRef}
        month={month}
        day={day}
        latest={latest}
        search={search}
        totals={receipts ? totals : null}
        cleanup={search ? 0 : cleanup.length}
        onMonth={goMonth}
        onPick={() => setPicking(true)}
        onWholeMonth={() => setDay(null)}
        onCleanup={confirmCleanup}
      />

      {scan.running ? (
        <Tap onPress={() => router.push('/scan')} scaleTo={0.98} style={[styles.card, raised(t), { backgroundColor: t.card, flexDirection: 'column', alignItems: 'stretch' }]}>
          <Text style={[tabular, { color: t.text, fontWeight: '600' }]}>
            Reading screenshots… {scan.done} of {scan.total || '…'}
          </Text>
          <ProgressBar value={scan.total ? scan.done / scan.total : 0} />
        </Tap>
      ) : null}

      {!search && !onboarded && !tips.showing ? (
        <Card style={{ gap: space.md }}>
          <IconTile name="scan" color={t.primary} bg={t.primarySoft} size={44} />
          <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>Scan your gallery for GCash & Maya receipts?</Text>
          <Text style={{ color: t.body, fontSize: 15, lineHeight: 21 }}>
            Reads your screenshots from the last {FIRST_SCAN_DAYS / 30} months on this phone. Older ones can be scanned later with Scan gallery
            below. Nothing is uploaded, and there’s no account.
          </Text>
          <Button title="Scan my screenshots" icon="scan" onPress={() => startScan().then(() => setOnboardedState(true))} />
          <Button
            title="Not now"
            variant="plain"
            onPress={() => {
              setOnboarded();
              setOnboardedState(true);
            }}
          />
        </Card>
      ) : null}

      {!search ? (
        <View ref={foldersRef} collapsable={false}>
          <GroupsCard groups={groupInfo.groups} suggested={groupInfo.suggested} />
        </View>
      ) : null}

      <View ref={searchRef} collapsable={false}>
        <SearchField value={query} onChangeText={setQuery} placeholder="Search name, amount, ref no., folder" />
      </View>
    </View>
  );

  const Bar = GLASS ? GlassView : View;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen
        options={{
          headerTitle: () => <Logo word size={24} />,
          headerRight: () => (
            <View ref={settingsRef} collapsable={false}>
              <HeaderButton icon="settings" label="Settings" onPress={() => router.push('/settings')} />
            </View>
          ),
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(r) => String(r.id)}
        ListHeaderComponent={header}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: barHeight + space.xl }}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            tintColor={t.primary}
            refreshing={false}
            onRefresh={() => {
              // Pull down: look for new screenshots (only after the user said yes to the gallery).
              if (isOnboarded()) scanGallery().catch(() => {});
              load().catch(() => {});
            }}
          />
        }
        renderSectionHeader={({ section }) => <DayHeading day={section.key} rows={section.data} />}
        renderItem={({ item, index, section }) => <ReceiptRow r={item} first={index === 0} last={index === section.data.length - 1} />}
        ListEmptyComponent={
          receipts === null ? undefined : search ? (
            <EmptyState icon="search" title="No matches" message={`No receipt matches “${search}”.`} />
          ) : (
            <EmptyState
              icon="calendar"
              title={day ? `No receipts on ${formatWeekday(day)}` : `No receipts in ${formatMonth(month)}`}
              message="Pick another date with the calendar, share a receipt from GCash or Maya, or scan your gallery."
            />
          )
        }
      />

      <CalendarSheet
        visible={picking}
        month={month}
        day={day}
        onClose={() => setPicking(false)}
        onPick={(p) => {
          setPicking(false);
          setQuery('');
          setMonth(p.month);
          setDay(p.day);
        }}
      />

      {/* Floats over the list; the list leaves room for it at the end. */}
      <View
        pointerEvents="box-none"
        onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
        style={[styles.barWrap, { paddingBottom: Math.max(insets.bottom, space.md) + space.xs }]}
      >
        <Bar
          {...(GLASS ? { glassEffectStyle: 'regular' as const } : {})}
          style={[styles.bar, t.scale >= 1.4 && { flexDirection: 'column' }, !GLASS && [raised(t), { backgroundColor: t.card }]]}
        >
          <View ref={scanRef} collapsable={false} style={t.scale >= 1.4 ? undefined : { flex: 1 }}>
            <Button title="Scan gallery" icon="scan" variant="secondary" onPress={() => askScan(() => setOnboardedState(true))} />
          </View>
          <View ref={addRef} collapsable={false} style={t.scale >= 1.4 ? undefined : { flex: 1.2 }}>
            <Button title="Add screenshot" icon="plus" onPress={() => pickAndImport().catch(() => {})} />
          </View>
        </Bar>
      </View>

      <Tour tips={tour} visible={tips.showing} onDone={tips.done} />
    </View>
  );
}

/** The month (or day, or search) on the brand gradient, with the date switcher. */
function Summary({
  monthRef,
  month,
  day,
  latest,
  search,
  totals,
  cleanup,
  onMonth,
  onPick,
  onWholeMonth,
  onCleanup,
}: {
  monthRef: RefObject<ViewInstance | null>;
  month: string;
  day: string | null;
  latest: string;
  search: string;
  totals: Totals | null;
  cleanup: number;
  onMonth: (m: string) => void;
  onPick: () => void;
  onWholeMonth: () => void;
  onCleanup: () => void;
}) {
  const t = useTheme();
  const label = search
    ? `Sent & spent · matches for “${search}”`
    : day
      ? 'Sent & spent this day'
      : month === latest
        ? 'Sent & spent this month'
        : `Sent & spent in ${formatMonth(month).split(' ')[0]}`;
  return (
    <View style={[styles.hero, { backgroundColor: HERO_BASE, backgroundImage: t.hero }, !t.dark && { boxShadow: '0 18px 36px -18px rgba(8, 31, 92, 0.65)' }]}>
      {search ? (
        <View style={[styles.monthRow, { justifyContent: 'center', minHeight: 36, gap: 6 }]}>
          <Icon name="search" size={14} color={onHero.muted} />
          <Text style={{ color: onHero.text, fontSize: 17, fontWeight: '700' }}>All months</Text>
        </View>
      ) : (
        <View ref={monthRef} collapsable={false} style={styles.monthRow}>
          <IconButton icon="back" label="Previous month" color={onHero.text} bg={onHero.glass} onPress={() => onMonth(shiftMonth(month, -1))} />
          <Tap accessibilityHint="Find a month or a day" onPress={onPick} style={styles.monthButton}>
            <Icon name="calendar" size={14} color={onHero.muted} />
            <Text style={{ color: onHero.text, fontSize: 17, fontWeight: '700' }} numberOfLines={1}>
              {day ? formatWeekday(day) : formatMonth(month)}
            </Text>
            <Icon name="down" size={11} color={onHero.muted} weight="bold" />
          </Tap>
          <IconButton icon="forward" label="Next month" color={onHero.text} bg={onHero.glass} disabled={month >= latest} onPress={() => onMonth(shiftMonth(month, 1))} />
        </View>
      )}

      <View style={{ alignItems: 'center', gap: 2 }}>
        <Text style={{ color: onHero.muted, fontSize: 13, fontWeight: '500' }} numberOfLines={1}>
          {label}
        </Text>
        <Text selectable style={[tabular, { color: onHero.text, fontSize: 38, fontWeight: '800', letterSpacing: -0.8 }]} numberOfLines={1} adjustsFontSizeToFit>
          {totals ? money(totals.out) : '—'}
        </Text>
      </View>

      <Split income={totals?.in ?? 0} expense={totals?.out ?? 0} />

      <View style={[{ flexDirection: 'row', gap: 10 }, t.large && { flexDirection: 'column' }]}>
        <Stat icon="income" label="Received" value={totals ? money(totals.in) : '—'} color={onHero.income} />
        <Stat icon="doc" label="Receipts" value={totals ? String(totals.count) : '—'} color={onHero.text} />
      </View>

      {totals?.top.length && !day ? (
        <View style={{ gap: space.sm }}>
          <Text style={{ color: onHero.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 }}>Top recipients</Text>
          {totals.top.map((p) => (
            <View key={p.who} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Text numberOfLines={1} style={{ color: onHero.text, fontSize: 15, flex: 1 }}>
                {p.who}
                <Text style={{ color: onHero.muted, fontSize: 13 }}> ×{p.count}</Text>
              </Text>
              <Text style={[tabular, { color: onHero.text, fontSize: 15, fontWeight: '600' }]}>{money(p.total)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {day && !search ? (
        <Tap onPress={onWholeMonth} scaleTo={0.97} style={[styles.heroAction, { backgroundColor: onHero.glass }]}>
          <Icon name="calendar" size={14} color={onHero.text} />
          <Text style={{ color: onHero.text, fontSize: 14, fontWeight: '600', flex: 1 }}>Show all of {formatMonth(month)}</Text>
          <Icon name="forward" size={12} color={onHero.muted} />
        </Tap>
      ) : null}

      {cleanup > 0 && !day ? (
        <Tap onPress={onCleanup} scaleTo={0.97} style={[styles.heroAction, { backgroundColor: 'rgba(0, 0, 0, 0.16)' }]}>
          <Icon name="cleanup" size={14} color={onHero.warn} />
          <Text style={{ color: onHero.text, fontSize: 13, flex: 1, lineHeight: 18 }}>
            {cleanup} receipt{cleanup === 1 ? '' : 's'} safely in Plik. Delete the original screenshots?
          </Text>
          <Icon name="forward" size={12} color={onHero.muted} />
        </Tap>
      ) : null}
    </View>
  );
}

/** A thin bar showing money in against money out. */
function Split({ income, expense }: { income: number; expense: number }) {
  const total = income + expense;
  return (
    <View
      accessible
      accessibilityLabel={total ? `Money received is ${Math.round((income / total) * 100)} percent of the money moved` : 'Nothing moved yet'}
      style={styles.split}
    >
      {total ? (
        <>
          <View style={{ flex: income, backgroundColor: onHero.income, borderRadius: 3 }} />
          <View style={{ flex: expense, backgroundColor: onHero.expense, borderRadius: 3 }} />
        </>
      ) : null}
    </View>
  );
}

function Stat({ icon, label, value, color }: { icon: 'income' | 'doc'; label: string; value: string; color: string }) {
  return (
    <View style={styles.stat}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={[styles.statIcon, { backgroundColor: `${color}33` }]}>
          <Icon name={icon} size={10} color={color} weight="bold" />
        </View>
        <Text style={{ color: onHero.muted, fontSize: 12, fontWeight: '500' }}>{label}</Text>
      </View>
      <Text selectable style={[tabular, { color: onHero.text, fontSize: 16, fontWeight: '700' }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

/** Folders: how many, how many suggested, and the way to the list. */
function GroupsCard({ groups, suggested }: { groups: number; suggested: number }) {
  const t = useTheme();
  const summary =
    [groups ? `${groups} folder${groups === 1 ? '' : 's'}` : '', suggested ? `${suggested} suggested` : ''].filter(Boolean).join(' · ') ||
    'Keep receipts for the same person or bill together';
  return (
    <Tap onPress={() => router.push('/groups')} scaleTo={0.98} style={[styles.card, raised(t), { backgroundColor: t.card }]}>
      <IconTile name="folder" color={t.primary} bg={t.primarySoft} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.text, fontWeight: '600', fontSize: 16 }}>Folders</Text>
        <Text style={{ color: t.muted, fontSize: 13 }}>{summary}</Text>
      </View>
      {suggested ? (
        <View style={[styles.count, { backgroundColor: t.primary }]}>
          <Text style={{ color: t.onPrimary, fontSize: 12, fontWeight: '700' }}>{suggested}</Text>
        </View>
      ) : null}
      <Icon name="forward" size={13} color={t.muted} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 28, borderCurve: 'continuous', padding: 18, gap: 18 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, flexShrink: 1 },
  split: { flexDirection: 'row', gap: 3, height: 6, borderRadius: 3, backgroundColor: 'rgba(255, 255, 255, 0.16)', overflow: 'hidden' },
  stat: { flex: 1, gap: 6, padding: 12, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: onHero.glass },
  statIcon: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  heroAction: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md, borderCurve: 'continuous' },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 14, borderRadius: radius.xl, borderCurve: 'continuous' },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  barWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg },
  bar: { flexDirection: 'row', gap: 8, padding: 8, borderRadius: 34, borderCurve: 'continuous' },
});
