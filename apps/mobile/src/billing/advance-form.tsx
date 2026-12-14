import { randomUUID } from 'expo-crypto';
import { readableDate } from '../ui/date-field';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { LedgerCommand } from '@tutorflow/validation';
import { MainButton } from '../auth/auth-controls';
import { useAppearance } from '../workspace/appearance';
import { amountMinor, Choice, Field, taka } from './controls';

type Advance = { paymentId: string; on: string; method: string; remainingMinor: number };
type Allocation = Extract<LedgerCommand, { kind: 'advance-allocation' }>;

export function AdvanceForm({
  today,
  studentId,
  invoice,
  sources,
  save,
  close,
}: {
  today: string;
  studentId: string;
  invoice: { key: string; balanceMinor: number };
  sources: readonly Advance[];
  save: (entry: Allocation) => Promise<void>;
  close: () => void;
}) {
  const { palette } = useAppearance();
  const [id] = useState(() => randomUUID());
  const [sourceId, setSourceId] = useState('');
  const [amount, setAmount] = useState('');
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const source = sources.find((item) => item.paymentId === sourceId);

  async function apply() {
    if (!source || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const entered = amountMinor(amount);
      if (entered > source.remainingMinor || entered > invoice.balanceMinor)
        throw new Error('Use an amount no larger than the available advance or invoice balance.');
      await save({
        kind: 'advance-allocation',
        id,
        studentId,
        on: today,
        paymentId: source.paymentId,
        invoiceKey: invoice.key,
        amountMinor: entered,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not apply advance.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <View className="gap-3">
      <Text style={{ color: palette.secondary }}>
        Invoice balance: {taka(invoice.balanceMinor)}. Apply money already recorded by choosing its
        payment below.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {sources.map((item) => (
          <Choice
            key={item.paymentId}
            title={readableDate(item.on) + ' · ' + item.method + ' · ' + taka(item.remainingMinor)}
            selected={sourceId === item.paymentId}
            disabled={busy}
            onPress={() => setSourceId(item.paymentId)}
          />
        ))}
      </View>
      {source && (
        <Text selectable style={{ color: palette.secondary }}>
          Source receipt: TF-{source.paymentId}
        </Text>
      )}
      <Field
        label="Amount to apply (BDT)"
        value={amount}
        change={setAmount}
        numeric
        disabled={busy}
      />
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      <MainButton
        label={busy ? 'Saving…' : 'Apply existing advance'}
        disabled={busy || !source}
        onPress={() => void apply()}
      />
      <Choice title="Cancel" disabled={busy} onPress={close} />
    </View>
  );
}
