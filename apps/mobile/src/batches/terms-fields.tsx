import { teachingTerms, type TeachingTerms } from '@tutorflow/validation';
import { Pressable, Text, View } from 'react-native';
import { amountMinor, Choice, Field } from '../billing/controls';
import { planNames } from '../billing/forms';
import { Group, Segmented, ToggleRow } from '../ui/kit';
import { TimeField } from '../ui/time-field';
import { useAppearance } from '../workspace/appearance';

export const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type TermsDraft = {
  kind: TeachingTerms['payment']['kind'];
  amount: string;
  classes: string;
  timing: TeachingTerms['timing']['type'];
  days: number[];
  startTime: string;
  duration: string;
  target: string;
  countAbsent: boolean;
};

export const emptyTerms: TermsDraft = {
  kind: 'calendar-month',
  amount: '',
  classes: '12',
  timing: 'fixed',
  days: [],
  startTime: '',
  duration: '60',
  target: '',
  countAbsent: true,
};

export function termsFromDraft(draft: TermsDraft): TeachingTerms {
  const parsed = teachingTerms.safeParse({
    ...(draft.target.trim() ? { classesPerMonth: Number(draft.target) } : {}),
    countAbsent: draft.countAbsent,
    payment: {
      kind: draft.kind,
      amountMinor: amountMinor(draft.amount),
      ...(draft.kind === 'class-based' ? { classesPerCycle: Number(draft.classes) } : {}),
    },
    timing:
      draft.timing === 'flexible'
        ? { type: 'flexible' }
        : {
            type: 'fixed',
            weekdays: draft.days,
            startTime: draft.startTime,
            durationMinutes: Number(draft.duration),
          },
  });
  if (parsed.success) return parsed.data;
  const field = parsed.error.issues[0]?.path.at(-1);
  throw new Error(
    field === 'weekdays'
      ? 'Choose at least one class day.'
      : field === 'classesPerMonth'
        ? 'Classes per month must be 1 to 62.'
        : field === 'startTime'
          ? 'Enter the class start time.'
          : field === 'durationMinutes'
            ? 'Class duration must be 5 to 360 minutes.'
            : field === 'classesPerCycle'
              ? 'Classes per payment must be 1 to 366.'
              : 'Check the payment and class time.',
  );
}

export function draftFromTerms(terms: TeachingTerms): TermsDraft {
  const { payment, timing } = terms;
  return {
    ...emptyTerms,
    kind: payment.kind,
    amount: String(payment.amountMinor / 100),
    classes: payment.kind === 'class-based' ? String(payment.classesPerCycle) : emptyTerms.classes,
    timing: timing.type,
    ...(timing.type === 'fixed'
      ? {
          days: timing.weekdays,
          startTime: timing.startTime,
          duration: String(timing.durationMinutes),
        }
      : {}),
    target: terms.classesPerMonth ? String(terms.classesPerMonth) : '',
    countAbsent: terms.countAbsent,
  };
}

export function TermsFields({
  value,
  change,
  disabled = false,
}: {
  value: TermsDraft;
  change: (next: TermsDraft) => void;
  disabled?: boolean;
}) {
  const { palette } = useAppearance();
  const set = (part: Partial<TermsDraft>) => change({ ...value, ...part });
  const heading = (text: string) => (
    <Text className="text-sm font-semibold" style={{ color: palette.secondary }}>
      {text}
    </Text>
  );
  return (
    <View className="gap-3">
      {heading('Payment type')}
      <View className="flex-row flex-wrap gap-2">
        {(Object.keys(planNames) as TermsDraft['kind'][]).map((kind) => (
          <Choice
            key={kind}
            title={planNames[kind]}
            selected={value.kind === kind}
            disabled={disabled}
            onPress={() => set({ kind })}
          />
        ))}
      </View>
      <Field
        label={value.kind === 'class-based' ? 'Fee for those classes (BDT)' : 'Monthly fee (BDT)'}
        value={value.amount}
        change={(amount) => set({ amount })}
        numeric
        disabled={disabled}
      />
      {value.kind === 'class-based' && (
        <Field
          label="Classes per payment"
          value={value.classes}
          change={(classes) => set({ classes })}
          numeric
          disabled={disabled}
        />
      )}
      <Field
        label="Classes promised per month (optional)"
        value={value.target}
        change={(target) => set({ target })}
        numeric
        disabled={disabled}
      />
      <Group>
        <ToggleRow
          title="Count missed classes"
          detail="When the student is absent. You can change it for any class."
          label="Count missed classes"
          value={value.countAbsent}
          onChange={(countAbsent) => set({ countAbsent })}
          disabled={disabled}
        />
      </Group>
      {heading('Class time')}
      <Segmented
        value={value.timing}
        onChange={(timing) => set({ timing })}
        options={[
          { value: 'fixed', label: 'Fixed' },
          { value: 'flexible', label: 'Flexible' },
        ]}
      />
      {value.timing === 'flexible' ? (
        <Text className="text-xs" style={{ color: palette.secondary }}>
          No weekly routine. Add each class from Schedule when you take it.
        </Text>
      ) : (
        <>
          <View className="flex-row gap-1">
            {weekdayNames.map((day, index) => {
              const chosen = value.days.includes(index);
              return (
                <Pressable
                  key={day}
                  accessibilityRole="checkbox"
                  accessibilityLabel={day}
                  accessibilityState={{ checked: chosen, disabled }}
                  disabled={disabled}
                  onPress={() =>
                    set({
                      days: chosen
                        ? value.days.filter((item) => item !== index)
                        : [...value.days, index],
                    })
                  }
                  className="min-h-12 flex-1 items-center justify-center rounded-lg border"
                  style={{ borderColor: chosen ? palette.accent : palette.border }}
                >
                  <Text style={{ color: chosen ? palette.accent : palette.text }}>{day}</Text>
                </Pressable>
              );
            })}
          </View>
          <TimeField
            label="Start time"
            value={value.startTime}
            change={(startTime) => set({ startTime })}
            disabled={disabled}
          />
          <Field
            label="Class duration (minutes)"
            value={value.duration}
            change={(duration) => set({ duration })}
            numeric
            disabled={disabled}
          />
        </>
      )}
    </View>
  );
}
