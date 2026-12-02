/**
 * Find receipts by date. A month of days in a sheet: days with receipts have a dot and can be tapped (shows just
 * that day); "Whole month" shows the month. Tap the month's name for the year, with each month's count, to jump
 * further back. Days and months after today are greyed out.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Button, IconButton, Sheet, Tap, Text, tabular } from '@/components/ui';
import { dayCounts, monthCounts } from '@/lib/db';
import { SHORT_MONTHS, formatMonth, shiftMonth, thisMonth, today } from '@/lib/format';
import { radius, space, useTheme } from '@/lib/theme';

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const pad = (n: number) => String(n).padStart(2, '0');

export function CalendarSheet({
  visible,
  month,
  day,
  onPick,
  onClose,
}: {
  visible: boolean;
  month: string;
  day: string | null;
  onPick: (pick: { month: string; day: string | null }) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const [view, setView] = useState(month);
  const [years, setYears] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const [days, setDays] = useState<Record<string, number>>({});
  const [months, setMonths] = useState<Record<string, number>>({});
  const [shownFor, setShownFor] = useState(visible);

  // Each time it opens, start on the month being shown.
  if (visible !== shownFor) {
    setShownFor(visible);
    if (visible) {
      setView(month);
      setYear(Number(month.slice(0, 4)));
      setYears(false);
    }
  }

  useEffect(() => {
    if (!visible) return;
    let live = true;
    dayCounts(view)
      .then((c) => live && setDays(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [view, visible]);

  useEffect(() => {
    if (!visible || !years) return;
    let live = true;
    monthCounts(year)
      .then((c) => live && setMonths(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [year, years, visible]);

  const latest = thisMonth();
  const now = today();

  // The month's days, padded with blanks so the 1st lands on its weekday.
  const [y, m] = view.split('-').map(Number);
  const blanks = new Date(y, m - 1, 1).getDay();
  const length = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [...Array(blanks).fill(null), ...Array.from({ length }, (_, i) => `${view}-${pad(i + 1)}`)];

  return (
    <Sheet visible={visible} onClose={onClose}>
      {years ? (
        <>
          <View style={styles.head}>
            <IconButton icon="back" label="Previous year" onPress={() => setYear(year - 1)} />
            <Text accessibilityRole="header" style={[tabular, { color: t.text, fontSize: 20, fontWeight: '800' }]}>
              {year}
            </Text>
            <IconButton icon="forward" label="Next year" disabled={year >= Number(latest.slice(0, 4))} onPress={() => setYear(year + 1)} />
          </View>
          <View style={styles.grid}>
            {SHORT_MONTHS.map((name, i) => {
              const key = `${year}-${pad(i + 1)}`;
              const future = key > latest;
              const on = key === view;
              const count = months[key] ?? 0;
              return (
                <Tap
                  key={key}
                  accessibilityLabel={`${formatMonth(key)}, ${count} receipt${count === 1 ? '' : 's'}`}
                  accessibilityState={{ selected: on, disabled: future }}
                  disabled={future}
                  dim={future}
                  haptic="select"
                  onPress={() => {
                    setView(key);
                    setYears(false);
                  }}
                  style={[styles.monthCell, { backgroundColor: on ? t.primary : t.fill, minHeight: 54 * t.scale }]}
                >
                  <Text style={{ color: on ? t.onPrimary : t.text, fontWeight: on ? '700' : '600', fontSize: 15 }}>{name}</Text>
                  <Text style={[tabular, { color: on ? t.onPrimary : t.muted, fontSize: 11 }]}>{count ? count : '–'}</Text>
                </Tap>
              );
            })}
          </View>
        </>
      ) : (
        <>
          <View style={styles.head}>
            <IconButton icon="back" label="Previous month" onPress={() => setView(shiftMonth(view, -1))} />
            <Tap
              accessibilityHint="Pick another month or year"
              onPress={() => {
                setYear(Number(view.slice(0, 4)));
                setYears(true);
              }}
              style={styles.title}
            >
              <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '800' }}>
                {formatMonth(view)}
              </Text>
              <Icon name="down" size={11} color={t.muted} weight="bold" />
            </Tap>
            <IconButton icon="forward" label="Next month" disabled={view >= latest} onPress={() => setView(shiftMonth(view, 1))} />
          </View>

          <View>
            <View style={styles.week}>
              {WEEK.map((d, i) => (
                <Text key={i} style={{ width: `${100 / 7}%`, textAlign: 'center', color: t.muted, fontSize: 12, fontWeight: '600' }}>
                  {d}
                </Text>
              ))}
            </View>
            <View style={styles.days}>
              {cells.map((key, i) => {
                if (!key) return <View key={`blank-${i}`} style={styles.dayCell} />;
                const count = days[key] ?? 0;
                const on = key === day;
                const isToday = key === now;
                const usable = count > 0 && key <= now;
                return (
                  <View key={key} style={styles.dayCell}>
                    <Tap
                      accessibilityLabel={`${Number(key.slice(8))} ${formatMonth(view)}, ${count ? `${count} receipt${count === 1 ? '' : 's'}` : 'no receipts'}`}
                      accessibilityState={{ selected: on, disabled: !usable }}
                      disabled={!usable}
                      haptic="select"
                      scaleTo={0.9}
                      onPress={() => onPick({ month: view, day: key })}
                      style={[
                        styles.day,
                        { width: 40 * t.scale, height: 40 * t.scale, borderRadius: 20 * t.scale },
                        on && { backgroundColor: t.primary },
                        !on && isToday && { borderWidth: 1.5, borderColor: t.primary },
                      ]}
                    >
                      <Text
                        style={[
                          tabular,
                          {
                            fontSize: 15,
                            fontWeight: count ? '700' : '400',
                            color: on ? t.onPrimary : count ? t.text : t.muted,
                            opacity: key > now ? 0.4 : 1,
                          },
                        ]}
                      >
                        {Number(key.slice(8))}
                      </Text>
                      {count ? <View style={[styles.dot, { backgroundColor: on ? t.onPrimary : t.primary }]} /> : null}
                    </Tap>
                  </View>
                );
              })}
            </View>
          </View>

          <Text style={{ color: t.muted, fontSize: 13, textAlign: 'center' }}>Days with a dot have receipts. Tap one to see that day.</Text>
          <Button
            title={`All of ${formatMonth(view).split(' ')[0]}`}
            variant={day || view !== month ? 'primary' : 'secondary'}
            icon="calendar"
            onPress={() => onPick({ month: view, day: null })}
          />
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthCell: { width: '23%', flexGrow: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderCurve: 'continuous', gap: 2 },
  week: { flexDirection: 'row', paddingBottom: space.xs },
  days: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 },
  dayCell: { width: `${100 / 7}%`, alignItems: 'center' },
  day: { alignItems: 'center', justifyContent: 'center', gap: 1 },
  dot: { width: 4, height: 4, borderRadius: 2 },
});
