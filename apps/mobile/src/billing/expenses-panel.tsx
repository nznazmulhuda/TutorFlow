import { randomUUID } from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from '../workspace/icon';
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
import { DateField, readableDate } from '../ui/date-field';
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
  const [expanded, setExpanded] = useState(true);
  const [month, setMonth] = useState(today.slice(0, 7));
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
  const { totalMinor, reversed } = expenseTotals(events, month);
  const period = new Date(month + '-01T12:00:00Z');
  const periodName = new Intl.DateTimeFormat('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(period);
  const matching = events.filter((event) => event.on.startsWith(month + '-'));
  const categoryTotals = expenseCategories.map((category) => ({
    category,
    amount: matching.reduce(
      (sum, event) =>
        event.kind === 'expense' && event.category === category && !reversed.has(event.id)
          ? sum + event.amountMinor
          : sum,
      0,
    ),
  }));
  const peak = Math.max(1, ...categoryTotals.map((item) => item.amount));
  function changeMonth(step: number) {
    setMonth(
      new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + step, 1))
        .toISOString()
        .slice(0, 7),
    );
  }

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
      setMonth(on.slice(0, 7));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this expense.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Card title="Tutor expenses">
      <View
        className="flex-row items-center justify-between rounded-xl px-1"
        style={{ backgroundColor: palette.background }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous expense month"
          onPress={() => changeMonth(-1)}
          className="h-11 w-11 items-center justify-center"
        >
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="chevron" color={palette.accent} size={16} />
          </View>
        </Pressable>
        <Text className="font-bold" style={{ color: palette.text }}>
          {periodName}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next expense month"
          onPress={() => changeMonth(1)}
          className="h-11 w-11 items-center justify-center"
        >
          <Icon name="chevron" color={palette.accent} size={16} />
        </Pressable>
      </View>
      <View
        className="flex-row items-center justify-between gap-3 rounded-xl p-3"
        style={{ backgroundColor: palette.accent + '21' }}
      >
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-xs" style={{ color: palette.secondary }}>
            Total expenses
          </Text>
          <Text className="text-2xl font-bold" style={{ color: palette.text }}>
            {ready ? taka(totalMinor) : error ? 'Unavailable' : 'Loading…'}
          </Text>
        </View>
        <View className="h-10 flex-row items-end gap-1.5">
          {categoryTotals.map(({ category, amount }) => (
            <View
              key={category}
              accessible
              accessibilityLabel={labels[category] + ': ' + taka(amount)}
              className="w-2.5 rounded-t"
              style={{
                height: amount ? Math.max(4, (36 * amount) / peak) : 2,
                backgroundColor: amount ? palette.accent : palette.border,
              }}
            />
          ))}
        </View>
      </View>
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
          <DateField
            label={form.expenseId && !form.correcting ? 'Reversal date' : 'Expense date'}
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
      {expanded && ready && !matching.length && (
        <Text style={{ color: palette.secondary }}>No expenses recorded.</Text>
      )}
      {expanded &&
        matching.map((event) => (
          <View
            key={event.id}
            className="gap-2 border-t pt-2"
            style={{ borderColor: palette.border }}
          >
            <Text style={{ color: palette.text }}>
              {readableDate(event.on)} ·{' '}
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
                  title="Correct"
                  label={'Correct expense on ' + event.on}
                  disabled={disabled || !!form}
                  onPress={() => begin(event.id, event)}
                />
                <Choice
                  title="Reverse"
                  label={'Reverse expense on ' + event.on}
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
