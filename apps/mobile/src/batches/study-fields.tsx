import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import type { Enrollment } from '../students/store';
import { amountMinor, Choice, Field } from '../billing/controls';
import { DateField } from '../ui/date-field';
import { Segmented } from '../ui/kit';
import { useAppearance } from '../workspace/appearance';
import type { LocalBatch } from './store';
import { emptyTerms, TermsFields, termsFromDraft } from './terms-fields';

/** How a student studies: in a batch, or alone on their own terms. */
export const emptyStudy = {
  mode: 'single' as 'single' | 'batch',
  batchId: '',
  startsOn: '',
  endsOn: '',
  subject: '',
  discount: '',
  terms: emptyTerms,
};
export type StudyDraft = typeof emptyStudy;

export const discountMinorFrom = (value: string) =>
  value.trim() && value.trim() !== '0' ? amountMinor(value) : 0;

export function enrollmentFrom(study: StudyDraft): Enrollment {
  if (study.mode === 'batch') {
    if (!study.batchId) throw new Error('Choose a batch.');
    const discountMinor = discountMinorFrom(study.discount);
    return {
      batchId: study.batchId,
      joinedOn: study.startsOn,
      ...(discountMinor ? { discountMinor } : {}),
    };
  }
  return {
    terms: termsFromDraft(study.terms),
    title: study.subject.trim() || 'Tuition',
    startsOn: study.startsOn,
    endsOn: study.endsOn || null,
  };
}

export function StudyFields({
  value,
  change,
  batches,
  disabled = false,
}: {
  value: StudyDraft;
  change: (next: StudyDraft) => void;
  batches: LocalBatch[];
  disabled?: boolean;
}) {
  const { palette } = useAppearance();
  const router = useRouter();
  const set = (part: Partial<StudyDraft>) => change({ ...value, ...part });
  return (
    <View className="gap-3">
      <Segmented
        value={value.mode}
        onChange={(mode) => set({ mode })}
        options={[
          { value: 'single', label: 'Single' },
          { value: 'batch', label: 'Batch' },
        ]}
      />
      {value.mode === 'batch' &&
        (batches.length ? (
          <View className="flex-row flex-wrap gap-2">
            {batches.map((batch) => (
              <Choice
                key={batch.id}
                title={batch.name}
                selected={value.batchId === batch.id}
                disabled={disabled}
                onPress={() => set({ batchId: batch.id })}
              />
            ))}
          </View>
        ) : (
          <>
            <Text style={{ color: palette.secondary }}>No batches yet.</Text>
            <Choice title="Create a batch" onPress={() => router.navigate('/workspace/batches')} />
          </>
        ))}
      <DateField
        label={value.mode === 'batch' ? 'Joining date' : 'First date'}
        value={value.startsOn}
        disabled={disabled}
        change={(startsOn) => set({ startsOn })}
      />
      {value.mode === 'batch' ? (
        <>
          <Field
            label="Discount for this student (BDT, optional)"
            value={value.discount}
            change={(discount) => set({ discount })}
            numeric
            disabled={disabled}
          />
          <Text className="text-xs" style={{ color: palette.secondary }}>
            Fee, payment type and class time come from the batch.
          </Text>
        </>
      ) : (
        <>
          <DateField
            label="Last date (optional)"
            value={value.endsOn}
            optional
            disabled={disabled}
            change={(endsOn) => set({ endsOn })}
          />
          <Field
            label="Subject (optional)"
            value={value.subject}
            disabled={disabled}
            change={(subject) => set({ subject })}
          />
          <TermsFields value={value.terms} disabled={disabled} change={(terms) => set({ terms })} />
        </>
      )}
    </View>
  );
}
