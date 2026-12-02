/**
 * Receipts in a list, styled like the KMC Ledger app: rows in rounded blocks, one block per day (the vault) or
 * per month (a group), each under a heading with that day's or month's money out.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { IconName } from '@/components/icon';
import { Hairline, IconTile, Pill, SectionTitle, Text, tabular } from '@/components/ui';
import { titleOf, type Receipt } from '@/lib/db';
import { formatMonth, formatRef, formatTime, formatWeekday, formatWhen, money } from '@/lib/format';
import { PROVIDER_NAMES } from '@/lib/parse';
import { radius, space, useTheme } from '@/lib/theme';

const KIND_ICONS: Record<string, IconName> = {
  'Send money': 'send',
  'QR payment': 'qr',
  'Bank transfer': 'bank',
  Bills: 'bills',
  Load: 'phone',
  'Cash in': 'income',
};

function sections(receipts: Receipt[], size: 7 | 10) {
  const out = new Map<string, Receipt[]>();
  for (const r of receipts) {
    const key = r.paid_at.slice(0, size);
    out.set(key, [...(out.get(key) ?? []), r]);
  }
  return [...out].map(([key, data]) => ({ key, data }));
}

/** Receipts newest first → one section per day. */
export const byDay = (receipts: Receipt[]) => sections(receipts, 10);
/** Receipts newest first → one section per month. */
export const byMonth = (receipts: Receipt[]) => sections(receipts, 7);

const outOf = (rows: Receipt[]) => rows.reduce((sum, r) => sum + (r.direction === 'out' ? r.amount + r.fee : 0), 0);

function Heading({ title, rows }: { title: string; rows: Receipt[] }) {
  const t = useTheme();
  const out = outOf(rows);
  return (
    <View style={{ paddingTop: space.xl, paddingBottom: space.sm }}>
      <SectionTitle aside={out ? <Text style={[tabular, { color: t.muted, fontSize: 13, fontWeight: '600' }]}>−{money(out)}</Text> : null}>{title}</SectionTitle>
    </View>
  );
}

/** 'Tue, 6 Oct' and the day's money out. */
export const DayHeading = ({ day, rows }: { day: string; rows: Receipt[] }) => <Heading title={formatWeekday(day)} rows={rows} />;
/** 'October 2026' and the month's money out. */
export const MonthHeading = ({ month, rows }: { month: string; rows: Receipt[] }) => <Heading title={formatMonth(month)} rows={rows} />;

/** One receipt. The block's first and last rows carry its rounded corners. `showDay` adds the date (search results). */
export function ReceiptRow({ r, first, last, showDay = false }: { r: Receipt; first: boolean; last: boolean; showDay?: boolean }) {
  const t = useTheme();
  const incoming = r.direction === 'in';
  const when = showDay ? formatWhen(r.paid_at) : formatTime(r.paid_at);
  const amount = (
    <Text style={[tabular, { color: incoming ? t.income : t.expense, fontSize: 16, fontWeight: '700' }]}>
      {incoming ? '+' : '−'}
      {money(r.amount)}
    </Text>
  );
  const pills =
    r.category || r.group_name ? (
      <View style={styles.meta}>
        {r.group_name ? <Pill text={r.group_name} tone="primary" icon="folder" /> : null}
        {r.category ? <Pill text={r.category} tone="muted" /> : null}
      </View>
    ) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${titleOf(r)}, ${incoming ? 'received' : 'sent'} ${money(r.amount)}, ${formatWhen(r.paid_at)}`}
      onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: String(r.id) } })}
      style={({ pressed }) => [
        { backgroundColor: pressed ? t.fill : t.card },
        first && { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
        last && { borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
      ]}
    >
      {first ? null : <Hairline inset={space.lg + 40 * t.scale + space.md} />}
      <View style={styles.row}>
        <IconTile name={KIND_ICONS[r.kind ?? ''] ?? 'wallet'} color={incoming ? t.income : t.expense} bg={incoming ? t.incomeSoft : t.expenseSoft} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: t.text, fontWeight: '600', fontSize: 16 }} numberOfLines={t.large ? 2 : 1}>
            {titleOf(r)}
          </Text>
          <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={t.large ? 2 : 1}>
            {[PROVIDER_NAMES[r.provider], r.kind, when].filter(Boolean).join(' · ')}
          </Text>
          {r.ref ? (
            <Text style={[tabular, { color: t.muted, fontSize: 12 }]} numberOfLines={1}>
              Ref {formatRef(r.ref)}
            </Text>
          ) : null}
          {t.large ? (
            <View style={{ gap: 4, marginTop: 2 }}>
              {amount}
              {pills}
            </View>
          ) : null}
        </View>
        {t.large ? null : (
          <View style={{ alignItems: 'flex-end', gap: 5, maxWidth: '45%' }}>
            {amount}
            {pills}
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' },
});
