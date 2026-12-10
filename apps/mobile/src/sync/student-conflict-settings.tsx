import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { openStudentStore } from '../students/store';
import { useWorkspace } from '../workspace/access';
import { useAppearance } from '../workspace/appearance';
import type { StudentSyncConflict } from './student-conflicts';

function format(value: string | number | null, field: string) {
  if (value === null || value === '') return 'Not set';
  if (field === 'monthly_fee_minor' && typeof value === 'number')
    return new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' }).format(
      value / 100,
    );
  return String(value);
}

export function StudentConflictSettings({ onResolved }: { onResolved: () => void }) {
  const { tutorId } = useWorkspace();
  const { palette } = useAppearance();
  const [items, setItems] = useState<StudentSyncConflict[]>([]);
  const [selection, setSelection] = useState<{
    item: StudentSyncConflict;
    choice: 'local' | 'cloud';
  }>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void openStudentStore(tutorId)
      .then((store) => {
        if (!active) return;
        const refresh = () => {
          void store
            .listStudentSyncConflicts()
            .then((rows) => {
              if (active) setItems(rows);
            })
            .catch(() => {});
        };
        unsubscribe = store.observeStudentSyncConflicts(refresh);
        refresh();
      })
      .catch(() => {});
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [tutorId]);

  async function confirm() {
    if (!selection || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const store = await openStudentStore(tutorId);
      if (await store.resolveStudentSyncConflict(selection.item, selection.choice)) {
        setMessage('Choice saved on this device. It will sync when online.');
        onResolved();
      } else {
        setMessage('This record changed again. Review the latest values before choosing.');
      }
      setSelection(undefined);
    } catch {
      setMessage('Could not save your choice. Your local changes were kept.');
    } finally {
      setBusy(false);
    }
  }

  if (!items.length && !message) return null;
  return (
    <View
      className="gap-3 rounded-xl border p-4"
      style={{ borderColor: palette.border, backgroundColor: palette.surface }}
    >
      <Text
        accessibilityRole="header"
        className="text-base font-semibold"
        style={{ color: palette.text }}
      >
        Profile sync conflicts
      </Text>
      {!!items.length && (
        <Text style={{ color: palette.secondary }}>
          These student or guardian profiles have different values on this phone and in the cloud.
          Other records can still sync.
        </Text>
      )}
      {items.map((item) => (
        <View
          key={`${item.table}:${item.id}`}
          className="gap-2 rounded-lg border p-3"
          style={{ borderColor: palette.border }}
        >
          <Text className="font-semibold" style={{ color: palette.text }}>
            {item.table === 'guardians' ? 'Guardian: ' : 'Student: '}
            {item.name}
          </Text>
          {item.differences.map((part) => (
            <View key={part.field}>
              <Text className="font-medium" style={{ color: palette.text }}>
                {part.label}
              </Text>
              <Text style={{ color: palette.secondary }}>
                This phone: {format(part.local, part.field)}
              </Text>
              <Text style={{ color: palette.secondary }}>
                Cloud: {format(part.cloud, part.field)}
              </Text>
            </View>
          ))}
          {selection?.item.table === item.table && selection.item.id === item.id ? (
            <View className="gap-2">
              <Text style={{ color: palette.text }}>
                {selection.choice === 'local'
                  ? 'Sync this phone’s values to the cloud?'
                  : 'Use the cloud values for these fields?'}
              </Text>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void confirm()}>
                <Text style={{ color: palette.accent }}>Confirm choice</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => setSelection(undefined)}
              >
                <Text style={{ color: palette.secondary }}>Cancel</Text>
              </Pressable>
            </View>
          ) : (
            <View className="flex-row flex-wrap gap-3">
              {(['local', 'cloud'] as const).map((choice) => (
                <Pressable
                  key={choice}
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    setMessage('');
                    setSelection({ item, choice });
                  }}
                  className="min-h-12 justify-center"
                >
                  <Text style={{ color: palette.accent }}>
                    {choice === 'local' ? 'Use this phone' : 'Use cloud'}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      ))}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.secondary }}>
          {message}
        </Text>
      )}
    </View>
  );
}
