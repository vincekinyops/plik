/** Gallery scan progress. The scan keeps going if this sheet is closed; Stop ends it (it resumes next time). */
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { ProgressBar } from '@/components/progress';
import { Button, IconTile, Notice, Text, tabular } from '@/components/ui';
import { describe } from '@/lib/capture';
import { galleryAccess, stopScan, useScan, type Access } from '@/lib/gallery';
import { space, useTheme } from '@/lib/theme';

export default function Scan() {
  const t = useTheme();
  const scan = useScan();
  const [access, setAccess] = useState<Access | null>(null);

  useEffect(() => {
    galleryAccess(false).then(setAccess).catch(() => {});
  }, []);

  const finished = !scan.running && scan.finishedAt !== null;
  const progress = scan.total ? scan.done / scan.total : 0;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.xl, gap: space.xl }} style={{ backgroundColor: t.bg }}>
      <View style={{ alignItems: 'center', gap: space.md, paddingTop: space.lg }}>
        <IconTile name={finished ? 'done' : 'scan'} color={finished ? t.income : t.primary} bg={finished ? t.incomeSoft : t.primarySoft} size={64} />
        <Text style={{ color: t.text, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>
          {finished ? 'All done' : scan.total ? 'Reading your screenshots' : 'Looking for screenshots…'}
        </Text>
        <Text style={{ color: t.muted, fontSize: 15, textAlign: 'center', lineHeight: 21 }}>
          Everything is read on this phone. Nothing is uploaded.
        </Text>
      </View>

      <View style={{ gap: space.sm }}>
        <ProgressBar value={finished ? 1 : progress} />
        <Text style={[tabular, { color: t.body, fontSize: 15, textAlign: 'center' }]}>
          {scan.total ? `${scan.done} of ${scan.total} screenshots` : finished ? 'No new screenshots' : ' '}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Stat label="Receipts saved" value={scan.saved} color={t.income} />
        <Stat label="Already in Plik" value={scan.duplicates} color={t.muted} />
      </View>

      {scan.last ? <Notice tone="success" icon="done">{describe(scan.last)}</Notice> : null}

      {access === 'limited' ? (
        <Notice tone="warn">
          You let the app see only some photos. To find all receipts, allow Full Access in Settings → Privacy → Photos.
        </Notice>
      ) : null}

      {scan.running ? (
        <Button title="Stop" variant="secondary" onPress={stopScan} />
      ) : (
        <Button title="Done" onPress={() => router.back()} />
      )}
    </ScrollView>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2, padding: space.lg, borderRadius: 18, backgroundColor: t.card }}>
      <Text style={[tabular, { color, fontSize: 28, fontWeight: '800' }]}>{value}</Text>
      <Text style={{ color: t.muted, fontSize: 13 }}>{label}</Text>
    </View>
  );
}
