/** Settings: appearance and text size (like the KMC Ledger app), gallery scans and Photos access, and privacy. */
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Linking, ScrollView, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Logo } from '@/components/logo';
import { showToast } from '@/components/toast';
import { Group, IconTile, ListRow, Segmented, Text, tabular } from '@/components/ui';
import { galleryAccess, type Access } from '@/lib/gallery';
import { startScan } from '@/lib/scan-actions';
import { resetTips } from '@/lib/tips';
import { rereadAll, useReread } from '@/lib/vault';
import { space, useAppearance, type Appearance, type TextSize } from '@/lib/theme';

/** Icon tile colours, like the phone's own Settings. */
const TINT = { appearance: '#5b5bd6', text: '#334eac', scan: '#0a84ff', all: '#2f9e44', photos: '#f08c00', groups: '#4a6fd1', tips: '#5b5bd6', privacy: '#2f9e44' };

const ACCESS_TEXT: Record<Access, string> = {
  all: 'Full access',
  limited: 'Only some photos',
  denied: 'Not allowed',
};

export default function Settings() {
  const { theme: t, appearance, setAppearance, textSize, setTextSize } = useAppearance();
  const [access, setAccess] = useState<Access | null>(null);
  const reread = useReread();
  const inset = space.lg + 30 * t.scale + space.md;

  useEffect(() => {
    galleryAccess(false)
      .then(setAccess)
      .catch(() => {});
  }, []);

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.xl, paddingBottom: 48 }}>
      <Group header="Display" footer="System follows the phone’s light or dark setting." inset={inset}>
        <Setting icon="appearance" tint={TINT.appearance} title="Appearance">
          <Segmented<Appearance>
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={appearance}
            onChange={setAppearance}
          />
        </Setting>
        <Setting icon="textSize" tint={TINT.text} title="Text size">
          <Segmented<TextSize>
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'large', label: 'Large' },
              { value: 'xlarge', label: 'Extra large' },
            ]}
            value={textSize}
            onChange={setTextSize}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 14, borderCurve: 'continuous', backgroundColor: t.fill }}>
            <IconTile name="send" color={t.expense} bg={t.expenseSoft} size={36} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: t.text, fontWeight: '600', fontSize: 16 }}>Mang Inasal</Text>
              <Text style={{ color: t.muted, fontSize: 13 }}>This is how big the writing will be.</Text>
            </View>
            {t.large ? null : <Text style={[tabular, { color: t.expense, fontWeight: '700', fontSize: 16 }]}>−₱145.00</Text>}
          </View>
        </Setting>
      </Group>

      <Group header="Gallery" inset={inset} footer="Screenshots already read are skipped, so scanning again is quick.">
        <ListRow icon="scan" tint={TINT.scan} title="Scan new screenshots" onPress={() => void startScan(false)} />
        <ListRow icon="refresh" tint={TINT.all} title="Scan all screenshots" subtitle="Goes back to your oldest screenshot" onPress={() => void startScan(true)} />
        <ListRow
          icon="library"
          tint={TINT.photos}
          title="Photos access"
          value={access ? ACCESS_TEXT[access] : undefined}
          onPress={access && access !== 'all' ? () => void Linking.openSettings() : undefined}
        />
      </Group>

      <Group
        header="Receipts"
        inset={inset}
        footer="Reads each saved screenshot again with the latest version of the app. Use it after an update that reads receipts better."
      >
        <ListRow
          icon="refresh"
          tint={TINT.scan}
          title="Read all receipts again"
          subtitle={
            reread.running
              ? `Reading ${reread.done} of ${reread.total}…`
              : reread.total
                ? `Done: ${reread.changed} of ${reread.total} read again`
                : undefined
          }
          chevron={false}
          onPress={
            reread.running
              ? undefined
              : () =>
                  Alert.alert(
                    'Read all receipts again?',
                    'Your names, categories, notes and folders stay. Amounts you fixed by hand are replaced by the new reading.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Read again', onPress: () => void rereadAll() },
                    ],
                  )
          }
        />
      </Group>

      <Group inset={inset}>
        <ListRow icon="folder" tint={TINT.groups} title="Folders" onPress={() => router.push('/groups')} />
        <ListRow
          icon="info"
          tint={TINT.tips}
          title="Show tips again"
          subtitle="Popups that point out the main buttons"
          onPress={() => {
            resetTips();
            showToast('Tips will show on the main screen and on receipts', 'info');
            router.back();
          }}
        />
      </Group>

      <Group header="Privacy" inset={inset}>
        <ListRow
          icon="shield"
          tint={TINT.privacy}
          title="Everything stays on this phone"
          subtitle="Screenshots are read on the phone. No account, no server, nothing uploaded."
        />
      </Group>

      <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.md }}>
        <Logo word size={28} />
        <Text style={[tabular, { color: t.muted, fontSize: 12 }]}>Version {Constants.expoConfig?.version ?? ''}</Text>
      </View>
    </ScrollView>
  );
}

/** A setting with its control under the title. */
function Setting({ icon, tint, title, children }: { icon: 'appearance' | 'textSize'; tint: string; title: string; children: ReactNode }) {
  const { theme: t } = useAppearance();
  return (
    <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <IconTile name={icon} color="#ffffff" bg={tint} size={30} />
        <Text style={{ color: t.text, fontSize: 16 }}>{title}</Text>
      </View>
      {children}
    </View>
  );
}
