import { createWallClock } from '@tutorflow/validation';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { MainButton } from '../auth/auth-controls';
import { Choice, Field, taka } from '../billing/controls';
import { planNames } from '../billing/forms';
import { openStudentStore, type Tuition } from '../students/store';
import { DateField, readableDate } from '../ui/date-field';
import { formatClock } from '../ui/time-input';
import { useWorkspace } from '../workspace/access';
import { useAppearance } from '../workspace/appearance';
import type { LocalBatch } from './store';
import { discountMinorFrom, emptyStudy, enrollmentFrom, StudyFields } from './study-fields';
import { weekdayNames } from './terms-fields';

type Progress = { thisMonth: number; target: number; owed: number };
type Action = { kind: 'add' } | { kind: 'stop' | 'discount'; id: string };

function describe(item: Tuition) {
  const { payment, timing } = item.terms;
  const fee = payment.amountMinor - (item.discountMinor ?? 0);
  return [
    taka(fee) +
      (payment.kind === 'class-based' ? ' per ' + payment.classesPerCycle + ' classes' : ''),
    planNames[payment.kind],
    timing.type === 'flexible'
      ? 'Flexible time'
      : timing.weekdays.map((day) => weekdayNames[day]).join(', ') +
        ' ' +
        formatClock(timing.startTime),
  ].join(' · ');
}

/** Every tuition of one student, with its monthly class count. */
export function TuitionPanel({ studentId, locked }: { studentId: string; locked: boolean }) {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const today = createWallClock(profile.timezone).dateAt(Date.now());
  const [items, setItems] = useState<Tuition[]>([]);
  const [progress, setProgress] = useState<Map<string, Progress>>(new Map());
  const [batches, setBatches] = useState<LocalBatch[]>([]);
  const [action, setAction] = useState<Action>();
  const [study, setStudy] = useState(emptyStudy);
  const [on, setOn] = useState(today);
  const [discount, setDiscount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const store = await openStudentStore(tutorId);
    const [list, counts, groups] = await Promise.all([
      store.listTuitions(studentId),
      store.readClassProgress(studentId, today),
      store.listBatches(),
    ]);
    setItems(list);
    setProgress(counts);
    setBatches(groups);
  }, [tutorId, studentId, today]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : 'Could not load tuition.'),
      );
    }, [load]),
  );

  async function run(work: (store: Awaited<ReturnType<typeof openStudentStore>>) => unknown) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work(await openStudentStore(tutorId));
      setAction(undefined);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="gap-2">
      <Text
        accessibilityRole="header"
        className="text-lg font-bold"
        style={{ color: palette.text }}
      >
        Tuition
      </Text>
      {!items.length && (
        <Text style={{ color: palette.secondary }}>No tuition set up for this student yet.</Text>
      )}
      {items.map((item) => {
        const count = progress.get(item.id);
        return (
          <View
            key={item.id}
            className="gap-1.5 rounded-2xl p-4"
            style={{ backgroundColor: palette.surface }}
          >
            <Text className="font-bold" style={{ color: palette.text }}>
              {item.title} · {item.batchId ? 'Batch' : 'Single'}
            </Text>
            <Text className="text-xs" style={{ color: palette.secondary }}>
              {describe(item)}
            </Text>
            <Text className="text-xs" style={{ color: palette.secondary }}>
              From {readableDate(item.joinedOn)}
              {item.endedOn ? ' · stopped ' + readableDate(item.endedOn) : ''}
              {item.discountMinor ? ' · discount ' + taka(item.discountMinor) : ''}
            </Text>
            {count && (
              <Text className="font-semibold" style={{ color: palette.accent }}>
                This month {count.thisMonth}/{count.target} classes
                {count.owed ? ' · ' + count.owed + ' owed from earlier' : ''}
              </Text>
            )}
            {!item.endedOn && !locked && (
              <View className="flex-row flex-wrap gap-2 pt-1">
                <Choice
                  title="Change discount"
                  label={'Change discount of ' + item.title}
                  onPress={() => {
                    setError('');
                    // A new fee starts cleanly with the next month.
                    const [year, month] = today.split('-').map(Number) as [number, number];
                    setOn(new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10));
                    setDiscount('');
                    setAction({ kind: 'discount', id: item.id });
                  }}
                />
                <Choice
                  title="Stop"
                  label={'Stop ' + item.title}
                  onPress={() => {
                    setError('');
                    setOn(today);
                    setAction({ kind: 'stop', id: item.id });
                  }}
                />
              </View>
            )}
            {action && 'id' in action && action.id === item.id && (
              <View className="gap-3 pt-2">
                {action.kind === 'discount' && (
                  <Field
                    label="Discount (BDT, 0 removes it)"
                    value={discount}
                    change={setDiscount}
                    numeric
                  />
                )}
                <DateField
                  label={action.kind === 'stop' ? 'Last day' : 'From date'}
                  value={on}
                  change={setOn}
                />
                <MainButton
                  label={action.kind === 'stop' ? 'Stop this tuition' : 'Save discount'}
                  disabled={busy}
                  onPress={() =>
                    void run((store) =>
                      action.kind === 'stop'
                        ? store.endTuition(item.id, on)
                        : store.changeDiscount(item.id, discountMinorFrom(discount), on),
                    )
                  }
                />
                <Choice title="Cancel" onPress={() => setAction(undefined)} />
              </View>
            )}
          </View>
        );
      })}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      {!locked &&
        (action?.kind === 'add' ? (
          <View className="gap-3">
            <StudyFields value={study} change={setStudy} batches={batches} disabled={busy} />
            <MainButton
              label="Save tuition"
              disabled={busy}
              onPress={() =>
                void run((store) =>
                  store.enroll(studentId, enrollmentFrom(study), profile.timezone),
                )
              }
            />
            <Choice title="Cancel" onPress={() => setAction(undefined)} />
          </View>
        ) : (
          <Choice
            title="Add tuition"
            onPress={() => {
              setError('');
              setStudy({ ...emptyStudy, startsOn: today });
              setAction({ kind: 'add' });
            }}
          />
        ))}
    </View>
  );
}
