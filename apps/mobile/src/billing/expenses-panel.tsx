import { randomUUID } from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import {
  decimalBdt,
  expenseCategories,
  type ExpenseCorrection,
  expenseTotals,
  type ExpenseEvent,
  type ExpenseInput,
} from '@tutorflow/validation';
import { MainButton } from '../auth/auth-controls';
import { useAppearance } from '../workspace/appearance';
import { Card, Choice, Field, amountMinor, taka } from './controls';

const labels = {
  travel: 'Travel',
  materials: 'Materials',
  printing: 'Printing',
  other: 'Other',
} as const;

export function ExpensesPanel({
  today,
  list,
  append,
  correct,
  disabled,
}: {
  today: string;
  disabled: boolean;
  list: () => Promise<ExpenseEvent[]>;
  correct: (input: ExpenseCorrection, today: string) => Promise<boolean>;
  append: (input: ExpenseInput, today: string) => Promise<boolean>;
}) {
  const { palette } = useAppearance();
  const [events, setEvents] = useState<ExpenseEvent[]>([]);
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [form, setForm] = useState<{ id: string; expenseId?: string; correcting?: boolean }>();
  const [on, setDate] = useState(today);
  const [category, setCategory] = useState<(typeof expenseCategories)[number]>('travel');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void list()
        .then((saved) => {
          if (active) {
            setEvents(saved);
            setReady(true);
          }
        })
        .catch((reason: unknown) => {
          if (active)
            setError(reason instanceof Error ? reason.message : 'Could not load expenses.');
        });
      return () => {
        active = false;
      };
    }, [list]),
  );
  const { totalMinor, reversed } = expenseTotals(events, today.slice(0, 7));

  function begin(expenseId?: string, original?: Extract<ExpenseEvent, { kind: 'expense' }>) {
    setMessage('');
    setError('');
    setDate(original?.on ?? today);
    setCategory(original?.category ?? 'travel');
    setAmount(original ? decimalBdt(original.amountMinor) : '');
    setNote(original?.note ?? '');
    setReason('');
    setExpanded(true);
    setForm({ id: randomUUID(), expenseId, correcting: !!original });
  }

  async function save() {
    if (!form || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const base = { id: form.id, on: on.trim() };
      if (form.correcting && form.expenseId) {
        await correct(
          {
            id: form.id,
            originalId: form.expenseId,
            reason,
            replacement: { on: base.on, amountMinor: amountMinor(amount), category, note },
          },
          today,
        );
      } else
        await append(
          form.expenseId
            ? { ...base, kind: 'reversal', expenseId: form.expenseId, reason: note }
            : { ...base, kind: 'expense', amountMinor: amountMinor(amount), category, note },
          today,
        );
      setForm(undefined);
      setMessage(
        form.correcting
          ? 'Expense corrected.'
          : form.expenseId
            ? 'Expense reversed.'
            : 'Expense recorded.',
      );
      setEvents(await list());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this expense.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Card title="Tutor expenses">
      <Text style={{ color: palette.text }}>
        {ready
          ? 'This month: ' + taka(totalMinor)
          : error
            ? 'Expenses unavailable.'
            : 'Loading expenses…'}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Choice
          title="Record expense"
          disabled={!ready || disabled || !!form}
          onPress={() => begin()}
        />
        <Choice
          title={expanded ? 'Hide history' : 'Show history'}
          disabled={!!form}
          onPress={() => setExpanded(!expanded)}
        />
      </View>
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.accent }}>
          {message}
        </Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      {form && (
        <View className="gap-2">
          <Field
            label={
              form.expenseId && !form.correcting
                ? 'Reversal date (YYYY-MM-DD)'
                : 'Expense date (YYYY-MM-DD)'
            }
            value={on}
            change={setDate}
            disabled={busy}
          />
          {(!form.expenseId || form.correcting) && (
            <>
              <View className="flex-row flex-wrap gap-2">
                {expenseCategories.map((item) => (
                  <Choice
                    key={item}
                    title={labels[item]}
                    selected={item === category}
                    disabled={busy}
                    onPress={() => setCategory(item)}
                  />
                ))}
              </View>
              <Field
                label="Expense amount (BDT)"
                value={amount}
                change={setAmount}
                numeric
                disabled={busy}
              />
            </>
          )}
          <Field
            label={
              form.expenseId && !form.correcting ? 'Reason for reversal' : 'Expense note (optional)'
            }
            value={note}
            change={setNote}
            disabled={busy}
          />
          {form.correcting && (
            <>
              <Text style={{ color: palette.secondary }}>
                The original entry stays in history. Totals use the corrected entry.
              </Text>
              <Field
                label="Reason for correction"
                value={reason}
                change={setReason}
                disabled={busy}
              />
            </>
          )}
          <MainButton
            label={
              busy
                ? 'Saving…'
                : form.correcting
                  ? 'Save expense correction'
                  : form.expenseId
                    ? 'Confirm expense reversal'
                    : 'Save expense'
            }
            disabled={busy || disabled}
            onPress={() => void save()}
          />
          <Choice title="Cancel" disabled={busy} onPress={() => setForm(undefined)} />
        </View>
      )}
      {expanded && !events.length && (
        <Text style={{ color: palette.secondary }}>No expenses recorded.</Text>
      )}
      {expanded &&
        events.map((event) => (
          <View
            key={event.id}
            className="gap-2 border-t pt-2"
            style={{ borderColor: palette.border }}
          >
            <Text style={{ color: palette.text }}>
              {event.on} ·{' '}
              {event.kind === 'expense'
                ? labels[event.category] +
                  ' · ' +
                  taka(event.amountMinor) +
                  (reversed.has(event.id) ? ' · Reversed' : '')
                : 'Expense reversal'}
            </Text>
            {event.kind === 'reversal' ? (
              <Text style={{ color: palette.secondary }}>{event.reason}</Text>
            ) : (
              !!event.note && <Text style={{ color: palette.secondary }}>{event.note}</Text>
            )}
            {event.kind === 'expense' && !reversed.has(event.id) && (
              <View className="flex-row flex-wrap gap-2">
                <Choice
                  title={'Correct expense on ' + event.on}
                  disabled={disabled || !!form}
                  onPress={() => begin(event.id, event)}
                />
                <Choice
                  title={'Reverse expense on ' + event.on}
                  disabled={disabled || !!form}
                  onPress={() => begin(event.id)}
                />
              </View>
            )}
          </View>
        ))}
    </Card>
  );
}
