import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { billingPause, type BillingPause } from '@tutorflow/validation';
import { MainButton } from '../auth/auth-controls';
import { useAppearance } from '../workspace/appearance';
import { Choice, Field } from './controls';

export function PauseForm({
  studentId,
  today,
  save,
  close,
}: {
  studentId: string;
  today: string;
  save: (pause: BillingPause) => Promise<void>;
  close: () => void;
}) {
  const { palette } = useAppearance();
  const [id] = useState(() => randomUUID());
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(today);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  async function submit() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const parsed = billingPause.safeParse({
        id,
        studentId,
        startsOn: startsOn.trim(),
        endsOn: endsOn.trim(),
        reason,
      });
      if (!parsed.success) throw new Error('Enter valid start and end dates and a reason.');
      await save(parsed.data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this pause.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <View className="gap-3">
      <Text style={{ color: palette.secondary }}>
        A fully paused monthly cycle is skipped. Partially paused months keep the full fee unless
        you adjust the invoice. Classes on paused dates do not count toward class-based billing.
        Issued invoices stay unchanged.
      </Text>
      <Field
        label="Pause starts (YYYY-MM-DD)"
        value={startsOn}
        change={setStartsOn}
        disabled={busy}
      />
      <Field
        label="Pause ends (YYYY-MM-DD, inclusive)"
        value={endsOn}
        change={setEndsOn}
        disabled={busy}
      />
      <Field label="Reason for pause" value={reason} change={setReason} disabled={busy} />
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      <MainButton
        label={busy ? 'Saving…' : 'Save billing pause'}
        disabled={busy}
        onPress={() => void submit()}
      />
      <Choice title="Cancel" disabled={busy} onPress={close} />
    </View>
  );
}
