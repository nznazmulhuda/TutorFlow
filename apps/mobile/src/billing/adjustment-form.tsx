import { randomUUID } from 'expo-crypto';
import { adjustmentTypes, ledgerCommand, type LedgerCommand } from '@tutorflow/validation';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { MainButton } from '../auth/auth-controls';
import { useAppearance } from '../workspace/appearance';
import { amountMinor, Choice, Field, taka } from './controls';

export const adjustmentLabels = {
  discount: 'Discount',
  credit: 'Credit adjustment',
  debit: 'Debit adjustment',
} as const;
type Adjustment = Extract<LedgerCommand, { kind: 'adjustment' }>;

export function AdjustmentForm({
  today,
  studentId,
  invoice,
  save,
  close,
}: {
  today: string;
  studentId: string;
  invoice: { key: string; balanceMinor: number };
  save: (entry: Adjustment) => Promise<void>;
  close: () => void;
}) {
  const { palette } = useAppearance();
  const pending = useRef(false);
  const [id] = useState(() => randomUUID());
  const [kind, setKind] = useState<Adjustment['adjustmentType']>(
    invoice.balanceMinor ? 'discount' : 'debit',
  );
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const parsed = ledgerCommand.safeParse({
        kind: 'adjustment',
        id,
        studentId,
        on: today,
        invoiceKey: invoice.key,
        adjustmentType: kind,
        amountMinor: amountMinor(amount),
        reason,
      });
      if (!parsed.success || parsed.data.kind !== 'adjustment')
        throw new Error('Enter an amount and a reason for the adjustment.');
      await save(parsed.data);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save this adjustment.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <View className="gap-3">
      <Text style={{ color: palette.secondary }}>
        Outstanding: {taka(invoice.balanceMinor)}. The original invoice stays unchanged.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {adjustmentTypes.map((item) => (
          <Choice
            key={item}
            title={adjustmentLabels[item]}
            selected={item === kind}
            disabled={busy || (item !== 'debit' && !invoice.balanceMinor)}
            onPress={() => setKind(item)}
          />
        ))}
      </View>
      <Text style={{ color: palette.secondary }}>
        {kind === 'debit'
          ? 'Adds to the amount due. No money is charged.'
          : 'Reduces the amount still owed. Payments already recorded are not affected.'}
      </Text>
      <Field
        label="Adjustment amount (BDT)"
        value={amount}
        change={setAmount}
        numeric
        disabled={busy}
      />
      <Field label="Reason" value={reason} change={setReason} disabled={busy} />
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      <MainButton
        label={busy ? 'Saving…' : 'Save adjustment'}
        disabled={busy}
        onPress={() => void submit()}
      />
      <Choice title="Cancel" disabled={busy} onPress={close} />
    </View>
  );
}
