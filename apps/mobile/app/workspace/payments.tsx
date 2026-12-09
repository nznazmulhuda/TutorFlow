import { confirmLocalSave } from '../../src/device/save-feedback';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { createWallClock, studentBillingCsv } from '@tutorflow/validation';
import { AdvanceForm } from '../../src/billing/advance-form';
import { AdjustmentForm, adjustmentLabels } from '../../src/billing/adjustment-form';
import { Card, Choice, taka } from '../../src/billing/controls';
import { PaymentForm, PlanForm, planNames } from '../../src/billing/forms';
import { ExpensesPanel } from '../../src/billing/expenses-panel';
import { PauseForm } from '../../src/billing/pause-form';
import { downloadLocalFile, Receipt } from '../../src/billing/receipt';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

type Store = Awaited<ReturnType<typeof openStudentStore>>;
type Statement = Awaited<ReturnType<Store['readBillingStatement']>>;
type Invoice = Statement['invoices'][number];
type Form =
  | { kind: 'plan' }
  | { kind: 'pause' }
  | { kind: 'payment'; invoice?: Invoice }
  | { kind: 'reversal'; paymentId: string }
  | { kind: 'adjustment'; invoice: Invoice }
  | { kind: 'advance'; invoice: Invoice };

function StudentBilling({
  student,
  store,
  storageIssue,
}: {
  student: LocalStudent;
  store: Store;
  storageIssue: string;
}) {
  const { profile } = useWorkspace();
  const { palette } = useAppearance();
  const today = createWallClock(profile.timezone).dateAt(Date.now());
  const [plans, setPlans] = useState<Awaited<ReturnType<Store['listBillingPlans']>>>([]);
  const [pauses, setPauses] = useState<Awaited<ReturnType<Store['listBillingPauses']>>>([]);
  const [statement, setStatement] = useState<Statement>();
  const [form, setForm] = useState<Form>();
  const [status, setStatus] = useState('');
  const [receiptId, setReceiptId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (student.status !== 'archived' && !storageIssue)
      await store.catchUpInvoices(student.id, today);
    return Promise.all([
      store.listBillingPlans(student.id),
      store.readBillingStatement(student.id, today),
      store.listBillingPauses(student.id),
    ]);
  }, [store, student.id, student.status, storageIssue, today]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError('');
      void load()
        .then(([savedPlans, savedStatement, savedPauses]) => {
          if (active) {
            setPlans(savedPlans);
            setStatement(savedStatement);
            setPauses(savedPauses);
          }
        })
        .catch((reason: unknown) => {
          if (active)
            setError(reason instanceof Error ? reason.message : 'Could not open this statement.');
        });
      return () => {
        active = false;
      };
    }, [load]),
  );

  async function refresh(message: string) {
    setForm(undefined);
    setStatus(message);
    try {
      const [savedPlans, savedStatement, savedPauses] = await load();
      setPlans(savedPlans);
      setStatement(savedStatement);
      setPauses(savedPauses);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Saved, but could not refresh this statement.',
      );
    }
  }

  const activePlan = plans.find((item) => item.startsOn <= today);
  const futurePlans = plans.filter((item) => item.startsOn > today);
  const events = [...(statement?.events ?? [])].sort((a, b) => b.on.localeCompare(a.on));
  const reversals = new Set(
    events.flatMap((event) => (event.kind === 'reversal' ? [event.paymentId] : [])),
  );
  const blocked = !!storageIssue || !!form || !statement;

  return (
    <>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      )}
      {!!status && (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.accent }}>
          {status}
        </Text>
      )}
      <Card title={student.fullName}>
        <Text style={{ color: palette.text }}>
          {activePlan
            ? planNames[activePlan.kind] + ' · ' + taka(activePlan.amountMinor) + ' per cycle'
            : 'No billing plan is active today.'}
        </Text>
        {futurePlans.map((item) => (
          <Text key={item.versionId} style={{ color: palette.secondary }}>
            From {item.startsOn}: {planNames[item.kind]} · {taka(item.amountMinor)}
          </Text>
        ))}
        {pauses.map((pause) => (
          <Text key={pause.id} style={{ color: palette.secondary }}>
            Billing pause · {pause.startsOn} to {pause.endsOn} · {pause.reason}
          </Text>
        ))}
        {statement && (
          <Text style={{ color: palette.secondary }}>
            Unallocated advance: {taka(statement.advanceMinor)}
          </Text>
        )}
        <View className="flex-row flex-wrap gap-2">
          {student.status !== 'archived' && (
            <Choice
              title={plans.length ? 'Add plan version' : 'Set up billing plan'}
              disabled={blocked}
              onPress={() => {
                setStatus('');
                setForm({ kind: 'plan' });
              }}
            />
          )}
          {student.status !== 'archived' && !!plans.length && (
            <Choice
              title="Add billing pause"
              disabled={blocked}
              onPress={() => {
                setStatus('');
                setForm({ kind: 'pause' });
              }}
            />
          )}
          <Choice
            title="Record advance"
            disabled={blocked}
            onPress={() => {
              setStatus('');
              setForm({ kind: 'payment' });
            }}
          />
        </View>
      </Card>
      {form && (
        <Card
          title={
            form.kind === 'plan'
              ? 'Billing plan'
              : form.kind === 'pause'
                ? 'Pause billing'
                : form.kind === 'reversal'
                  ? 'Reverse payment record'
                  : form.kind === 'adjustment'
                    ? 'Adjust invoice'
                    : form.kind === 'advance'
                      ? 'Apply existing advance'
                      : form.invoice
                        ? 'Record invoice payment'
                        : 'Record advance'
          }
        >
          {form.kind === 'plan' ? (
            <PlanForm
              today={today}
              close={() => setForm(undefined)}
              save={async (plan) => {
                await store.addBillingPlan(student.id, plan);
                await refresh('Billing plan saved.');
              }}
            />
          ) : form.kind === 'pause' ? (
            <PauseForm
              today={today}
              studentId={student.id}
              close={() => setForm(undefined)}
              save={async (pause) => {
                await store.addBillingPause(pause);
                await refresh('Billing pause saved.');
              }}
            />
          ) : form.kind === 'advance' ? (
            <AdvanceForm
              today={today}
              studentId={student.id}
              invoice={form.invoice}
              sources={statement?.advanceSources ?? []}
              close={() => setForm(undefined)}
              save={async (entry) => {
                await store.appendPayment(entry);
                await refresh('Advance applied to the invoice.');
              }}
            />
          ) : form.kind === 'adjustment' ? (
            <AdjustmentForm
              today={today}
              studentId={student.id}
              invoice={form.invoice}
              close={() => setForm(undefined)}
              save={async (entry) => {
                await store.appendPayment(entry);
                await refresh('Invoice adjustment recorded.');
              }}
            />
          ) : (
            <PaymentForm
              today={today}
              studentId={student.id}
              invoice={form.kind === 'payment' ? form.invoice : undefined}
              paymentId={form.kind === 'reversal' ? form.paymentId : undefined}
              close={() => setForm(undefined)}
              save={async (entry) => {
                if (await store.appendPayment(entry)) confirmLocalSave();
                await refresh(
                  entry.kind === 'payment' ? 'Payment record saved.' : 'Reversal saved.',
                );
              }}
            />
          )}
        </Card>
      )}
      <Card title="Invoices">
        {!statement ? (
          <Text style={{ color: palette.secondary }}>
            {error ? 'Statement unavailable.' : 'Loading invoices…'}
          </Text>
        ) : !statement.invoices.length ? (
          <Text style={{ color: palette.secondary }}>
            Invoices appear once a billing cycle is complete.
          </Text>
        ) : (
          statement.invoices.map((invoice) => (
            <View
              key={invoice.key}
              className="gap-2 border-t pt-3"
              style={{ borderColor: palette.border }}
            >
              <Text className="font-semibold" style={{ color: palette.text }}>
                {invoice.opensOn} to {invoice.closesOn}
              </Text>
              <Text
                style={{
                  color: invoice.dueStatus === 'overdue' ? palette.danger : palette.secondary,
                }}
              >
                {invoice.paymentStatus === 'waived'
                  ? 'Waived'
                  : invoice.paymentStatus === 'paid'
                    ? 'Paid'
                    : invoice.paymentStatus === 'partial'
                      ? 'Partially paid'
                      : 'Unpaid'}{' '}
                ·{' '}
                {invoice.dueStatus === 'settled'
                  ? 'Settled'
                  : invoice.dueStatus === 'due'
                    ? 'Due today'
                    : invoice.dueStatus === 'overdue'
                      ? 'Overdue'
                      : 'Upcoming'}{' '}
                · Due {invoice.dueOn}
              </Text>
              <Text style={{ color: palette.text }}>
                {taka(invoice.balanceMinor)} remaining of {taka(invoice.totalMinor)}
              </Text>
              {!!invoice.adjustmentMinor && (
                <Text style={{ color: palette.secondary }}>
                  Original invoice: {taka(invoice.amountMinor)} ·{' '}
                  {invoice.adjustmentMinor > 0 ? 'Added ' : 'Reduced by '}
                  {taka(Math.abs(invoice.adjustmentMinor))}
                </Text>
              )}
              <Choice
                title={'Adjust invoice for ' + invoice.closesOn}
                disabled={blocked}
                onPress={() => {
                  setStatus('');
                  setForm({ kind: 'adjustment', invoice });
                }}
              />
              {!!invoice.balanceMinor && !!statement.advanceMinor && (
                <Choice
                  title={'Apply advance to invoice for ' + invoice.closesOn}
                  disabled={blocked}
                  onPress={() => {
                    setStatus('');
                    setForm({ kind: 'advance', invoice });
                  }}
                />
              )}
              {!!invoice.balanceMinor && (
                <Choice
                  title={'Record payment for ' + invoice.closesOn}
                  disabled={blocked}
                  onPress={() => {
                    setStatus('');
                    setForm({ kind: 'payment', invoice });
                  }}
                />
              )}
            </View>
          ))
        )}
      </Card>
      <Card title="Payment history">
        {!!statement && (!!events.length || !!statement.invoices.length) && (
          <Choice
            title="Download this student's statement (CSV)"
            onPress={() => {
              const csv = studentBillingCsv(
                { id: student.id, name: student.fullName },
                statement.invoices,
                statement.events,
              );
              void downloadLocalFile(
                'TutorFlow-statement-' + today + '.csv',
                '\uFEFF' + csv,
                'text/csv;charset=utf-8',
              ).catch(() => setStatus('Could not export this statement.'));
            }}
          />
        )}
        {!events.length && (
          <Text style={{ color: palette.secondary }}>No payment records yet.</Text>
        )}
        {events.map((event) => (
          <View
            key={event.id}
            className="gap-2 border-t pt-3"
            style={{ borderColor: palette.border }}
          >
            <Text className="font-semibold" style={{ color: palette.text }}>
              {event.on} ·{' '}
              {event.kind === 'payment'
                ? taka(event.amountMinor) + ' · ' + event.method
                : event.kind === 'adjustment'
                  ? adjustmentLabels[event.adjustmentType] + ' · ' + taka(event.amountMinor)
                  : event.kind === 'advance-allocation'
                    ? 'Advance applied · ' +
                      taka(event.amountMinor) +
                      (reversals.has(event.paymentId) ? ' · Source reversed' : '')
                    : 'Reversal'}
              {event.kind === 'payment' && reversals.has(event.id) ? ' · Reversed' : ''}
            </Text>
            {event.kind === 'advance-allocation' && (
              <Text selectable style={{ color: palette.secondary }}>
                From receipt TF-{event.paymentId}
              </Text>
            )}
            {(event.kind === 'reversal' || event.kind === 'adjustment') && (
              <Text style={{ color: palette.secondary }}>{event.reason}</Text>
            )}
            {event.kind === 'payment' && !!event.note && (
              <Text style={{ color: palette.secondary }}>{event.note}</Text>
            )}
            {event.kind === 'payment' && (
              <>
                <Choice
                  title={receiptId === event.id ? 'Hide receipt' : 'View receipt for ' + event.on}
                  selected={receiptId === event.id}
                  onPress={() => setReceiptId((current) => (current === event.id ? '' : event.id))}
                />
                {receiptId === event.id && (
                  <Receipt
                    studentName={student.fullName}
                    tutorName={profile.displayName}
                    payment={event}
                    events={events}
                  />
                )}
              </>
            )}
            {event.kind === 'payment' && !reversals.has(event.id) && (
              <Choice
                title={'Reverse payment on ' + event.on}
                disabled={blocked}
                onPress={() => {
                  setStatus('');
                  setForm({ kind: 'reversal', paymentId: event.id });
                }}
              />
            )}
          </View>
        ))}
      </Card>
    </>
  );
}

export default function PaymentsScreen() {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const [students, setStudents] = useState<LocalStudent[]>([]);
  const [selected, setSelected] = useState('');
  const [store, setStore] = useState<Store>();
  const [issue, setIssue] = useState('');
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let remove: (() => void) | undefined;
      void openStudentStore(tutorId)
        .then(async (opened) => {
          if (!active) return;
          remove = opened.onStorageIssue((message) => {
            if (active) setIssue(message);
          });
          const rows = await opened.list();
          if (active) {
            setStore(opened);
            setStudents(rows);
          }
        })
        .catch((reason: unknown) => {
          if (active)
            setIssue(reason instanceof Error ? reason.message : 'Could not open billing storage.');
        });
      return () => {
        active = false;
        remove?.();
      };
    }, [tutorId]),
  );
  const student = students.find((item) => item.id === selected);
  return (
    <WorkspacePage title="Payments">
      <Text style={{ color: palette.secondary }}>
        Track tuition invoices and payments in this browser. No money is sent from TutorFlow.
      </Text>
      {!!issue && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {issue}
        </Text>
      )}
      <Card title="Choose a student">
        <View className="flex-row flex-wrap gap-2">
          {students.map((item) => (
            <Choice
              key={item.id}
              title={item.fullName + (item.status === 'archived' ? ' (archived)' : '')}
              selected={selected === item.id}
              onPress={() => setSelected(item.id)}
            />
          ))}
        </View>
        {!students.length && (
          <Text style={{ color: palette.secondary }}>
            {store ? 'Add a student before setting up billing.' : 'Loading students…'}
          </Text>
        )}
      </Card>
      {student && store && (
        <StudentBilling key={student.id} student={student} store={store} storageIssue={issue} />
      )}
      {store && (
        <ExpensesPanel
          today={createWallClock(profile.timezone).dateAt(Date.now())}
          disabled={!!issue}
          list={store.listExpenses}
          append={store.appendExpense}
          correct={store.correctExpense}
        />
      )}
    </WorkspacePage>
  );
}
