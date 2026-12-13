import { randomUUID } from 'expo-crypto';
import {
  billingPlan,
  decimalBdt,
  ledgerCommand,
  paymentMethods,
  type BillingPlan,
  type LedgerCommand,
} from '@tutorflow/validation';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { MainButton } from '../auth/auth-controls';
import { useAppearance } from '../workspace/appearance';
import { DateField } from '../ui/date-field';
import { amountMinor, Choice, Field, taka } from './controls';

export const planNames = {
  'calendar-month': 'Calendar month',
  'joining-month': 'Monthly from joining date',
  'class-based': 'After a set number of classes',
} as const;

function useSubmit() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { palette } = useAppearance();
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save. Try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return {
    busy,
    run,
    alert: error ? (
      <Text accessibilityRole="alert" style={{ color: palette.danger }}>
        {error}
      </Text>
    ) : null,
  };
}

export function PlanForm({
  today,
  save,
  close,
}: {
  today: string;
  save: (plan: BillingPlan) => Promise<void>;
  close: () => void;
}) {
  const { busy, run, alert } = useSubmit();
  const [id] = useState(() => randomUUID());
  const [kind, setKind] = useState<BillingPlan['kind']>('calendar-month');
  const [startsOn, setStart] = useState(today);
  const [amount, setAmount] = useState('');
  const [delay, setDelay] = useState('0');
  const [classes, setClasses] = useState('12');
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap gap-2">
        {(Object.keys(planNames) as BillingPlan['kind'][]).map((item) => (
          <Choice
            key={item}
            title={planNames[item]}
            selected={kind === item}
            disabled={busy}
            onPress={() => setKind(item)}
          />
        ))}
      </View>
      <DateField label="Effective date" value={startsOn} change={setStart} disabled={busy} />
      <Field
        label="Fee per cycle (BDT)"
        value={amount}
        change={setAmount}
        numeric
        disabled={busy}
      />
      <Field
        label="Days after cycle closes before payment is due"
        value={delay}
        change={setDelay}
        numeric
        disabled={busy}
      />
      {kind === 'class-based' && (
        <Field
          label="Classes per cycle"
          value={classes}
          change={setClasses}
          numeric
          disabled={busy}
        />
      )}
      {alert}
      <MainButton
        label={busy ? 'Saving…' : 'Save billing plan'}
        disabled={busy}
        onPress={() =>
          void run(async () => {
            const parsed = billingPlan.safeParse({
              kind,
              versionId: id,
              startsOn: startsOn.trim(),
              amountMinor: amountMinor(amount),
              dueAfterDays: Number(delay),
              ...(kind === 'class-based' ? { classesPerCycle: Number(classes) } : {}),
            });
            if (!parsed.success)
              throw new Error('Check the effective date, due days and class count.');
            await save(parsed.data);
          })
        }
      />
      <Choice title="Cancel" disabled={busy} onPress={close} />
    </View>
  );
}

export function PaymentForm({
  today,
  studentId,
  invoice,
  paymentId,
  save,
  close,
}: {
  today: string;
  studentId: string;
  invoice?: { key: string; balanceMinor: number };
  paymentId?: string;
  save: (input: LedgerCommand) => Promise<void>;
  close: () => void;
}) {
  const { palette } = useAppearance();
  const { busy, run, alert } = useSubmit();
  const [id] = useState(() => randomUUID());
  const [amount, setAmount] = useState(() => (invoice ? decimalBdt(invoice.balanceMinor) : ''));
  const [on, setOn] = useState(today);
  const [reason, setReason] = useState('');
  const [method, setMethod] = useState<(typeof paymentMethods)[number]>('Cash');
  return (
    <View className="gap-3">
      <Text style={{ color: palette.secondary }}>
        {paymentId
          ? 'This adds a reversal and keeps the original payment in history.'
          : invoice
            ? 'Remaining on this invoice: ' +
              taka(invoice.balanceMinor) +
              '. Any excess becomes an advance.'
            : 'Record money already received. This does not send or charge money.'}
      </Text>
      {!paymentId && (
        <>
          <Field
            label="Amount received (BDT)"
            value={amount}
            change={setAmount}
            numeric
            disabled={busy}
          />
          <View className="flex-row flex-wrap gap-2">
            {paymentMethods.map((item) => (
              <Choice
                key={item}
                title={item}
                selected={method === item}
                disabled={busy}
                onPress={() => setMethod(item)}
              />
            ))}
          </View>
        </>
      )}
      <DateField label="Date" value={on} change={setOn} disabled={busy} />
      <Field
        label={paymentId ? 'Reason for reversal' : 'Note (optional)'}
        value={reason}
        change={setReason}
        disabled={busy}
      />
      {alert}
      <MainButton
        label={busy ? 'Saving…' : paymentId ? 'Confirm reversal' : 'Save payment record'}
        disabled={busy}
        onPress={() =>
          void run(async () => {
            const base = { id, studentId, on: on.trim() };
            let command: LedgerCommand;
            if (paymentId) {
              command = { ...base, kind: 'reversal', paymentId, reason };
            } else {
              const value = amountMinor(amount);
              command = {
                ...base,
                kind: 'payment',
                amountMinor: value,
                method,
                note: reason,
                allocations: invoice
                  ? [
                      {
                        invoiceKey: invoice.key,
                        amountMinor: Math.min(invoice.balanceMinor, value),
                      },
                    ]
                  : [],
              };
            }
            const parsed = ledgerCommand.safeParse(command);
            if (!parsed.success) throw new Error('Check the date, amount and note or reason.');
            if (parsed.data.on > today) throw new Error('Use today or an earlier date.');
            await save(parsed.data);
          })
        }
      />
      <Choice title="Cancel" disabled={busy} onPress={close} />
    </View>
  );
}
