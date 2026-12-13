import {
  createWallClock,
  monthlyFinanceCsv,
  type outstandingByStudent,
  type monthlyFinancialReport,
} from '@tutorflow/validation';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { printFinanceReport } from '../../src/billing/finance-print';
import { downloadLocalFile } from '../../src/billing/receipt';
import { taka } from '../../src/billing/format-taka';
import { openStudentStore } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { Icon } from '../../src/workspace/icon';
import { WorkspacePage } from '../../src/workspace/page';
import { useGoBack } from '../../src/ui/use-go-back';

type Report = ReturnType<typeof monthlyFinancialReport>;

export default function FinanceReportScreen() {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const goBack = useGoBack();
  const [month, setMonth] = useState(() =>
    createWallClock(profile.timezone).dateAt(Date.now()).slice(0, 7),
  );
  const shown = new Date(month + '-01T12:00:00Z');
  const monthLabel = (value: string, style: 'long' | 'short') =>
    new Intl.DateTimeFormat('en', {
      month: style,
      ...(style === 'long' ? { year: 'numeric' as const } : {}),
      timeZone: 'UTC',
    }).format(new Date(value + '-01T12:00:00Z'));
  const step = (offset: number) =>
    setMonth(
      new Date(Date.UTC(shown.getUTCFullYear(), shown.getUTCMonth() + offset, 1))
        .toISOString()
        .slice(0, 7),
    );
  const [result, setResult] = useState<{
    month: string;
    report: Report;
    names: Map<string, string>;
    outstanding: ReturnType<typeof outstandingByStudent>;
    today: string;
    trend: { month: string; income: number; expense: number }[];
  }>();
  const [error, setError] = useState('');
  const [metric, setMetric] = useState<'income' | 'expense' | 'students'>('income');
  const card = { borderColor: palette.border, backgroundColor: palette.surface };
  const money = taka;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError('');
      void (async () => {
        try {
          const store = await openStudentStore(tutorId);
          const today = createWallClock(profile.timezone).dateAt(Date.now());
          const anchor = new Date(month + '-01T12:00:00Z');
          const months = Array.from({ length: 6 }, (_, i) =>
            new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - 5 + i, 1))
              .toISOString()
              .slice(0, 7),
          );
          const [reports, students, outstanding] = await Promise.all([
            store.readMonthlyFinancialReports(months),
            store.list(),
            store.readOutstandingBalances(today),
          ]);
          const report = reports[reports.length - 1]!;
          const trend = months.map((item, index) => ({
            month: item,
            income: reports[index]!.incomeMinor,
            expense: reports[index]!.expenseMinor,
          }));
          if (active)
            setResult({
              month,
              report,
              today,
              trend,
              outstanding,
              names: new Map(students.map((student) => [student.id, student.fullName])),
            });
        } catch {
          if (active) setError('Could not read the local financial report.');
        }
      })();
      return () => {
        active = false;
      };
    }, [month, tutorId, profile.timezone]),
  );
  const totals = result
    ? ([
        ['Payments received', result.report.incomeMinor],
        ['Expenses recorded', result.report.expenseMinor],
        ['Net received', result.report.netMinor],
      ] as const)
    : [];
  const trend =
    metric === 'students'
      ? []
      : (result?.trend.map((point) => ({
          ...point,
          value: point[metric],
        })) ?? []);
  const peak = Math.max(1, ...trend.map((point) => point.value));
  return (
    <WorkspacePage title="Reports & analytics" onBack={goBack}>
      <Text style={{ color: palette.secondary }}>
        Totals use recorded payment and expense dates. Corrections remove the original entry;
        invoice adjustments and advance allocations don’t move money.
      </Text>
      <View
        className="flex-row items-center justify-between rounded-xl px-1"
        style={{ backgroundColor: palette.surface }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous report month"
          onPress={() => step(-1)}
          className="h-12 w-12 items-center justify-center"
        >
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="chevron" color={palette.accent} size={16} />
          </View>
        </Pressable>
        <Text
          accessibilityLiveRegion="polite"
          className="font-bold"
          style={{ color: palette.text }}
        >
          {monthLabel(month, 'long')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next report month"
          onPress={() => step(1)}
          className="h-12 w-12 items-center justify-center"
        >
          <Icon name="chevron" color={palette.accent} size={16} />
        </Pressable>
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {error}
        </Text>
      ) : null}
      {!error && !result ? (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.secondary }}>
          Reading local records…
        </Text>
      ) : null}
      {result && (
        <>
          <Text
            accessibilityRole="header"
            className="text-lg font-semibold"
            style={{ color: palette.text }}
          >
            {monthLabel(result.month, 'long')} summary
          </Text>
          <View className="flex-row flex-wrap gap-3">
            {totals.map(([label, amount]) => (
              <View key={label} className="rounded-xl border p-4 gap-1" style={card}>
                <Text style={{ color: palette.secondary }}>{label}</Text>
                <Text className="font-semibold text-lg" style={{ color: palette.text }}>
                  {money(amount)}
                </Text>
              </View>
            ))}
          </View>
          <View className="flex-row gap-2">
            {(['income', 'expense', 'students'] as const).map((mode) => (
              <Pressable
                key={mode}
                accessibilityRole="button"
                accessibilityState={{ selected: metric === mode }}
                className="min-h-10 flex-1 items-center justify-center rounded-full"
                onPress={() => setMetric(mode)}
                style={{ backgroundColor: metric === mode ? palette.accent : palette.surface }}
              >
                <Text
                  className="capitalize text-sm font-bold"
                  style={{ color: metric === mode ? palette.background : palette.text }}
                >
                  {mode}
                </Text>
              </Pressable>
            ))}
          </View>
          {metric !== 'students' ? (
            <View className="gap-2 rounded-xl p-4" style={{ backgroundColor: palette.surface }}>
              <Text className="font-bold" style={{ color: palette.text }}>
                {metric === 'income' ? 'Payments received' : 'Expenses recorded'}
              </Text>
              <View className="h-[128px] flex-row items-end gap-2.5">
                {trend.map((point) => (
                  <View
                    key={point.month}
                    className="min-w-0 flex-1 items-center gap-2"
                    accessible
                    accessibilityLabel={point.month + ', ' + money(point.value)}
                  >
                    <View
                      className="w-full max-w-[28px] rounded-t"
                      style={{
                        height: point.value > 0 ? Math.max(5, (95 * point.value) / peak) : 2,
                        backgroundColor: point.value > 0 ? palette.accent : palette.border,
                      }}
                    />
                    <Text className="text-[11px]" style={{ color: palette.secondary }}>
                      {monthLabel(point.month, 'short')}
                    </Text>
                  </View>
                ))}
              </View>
              <Text className="text-xs" style={{ color: palette.secondary }}>
                Six months to {monthLabel(result.month, 'long')}
              </Text>
            </View>
          ) : (
            <View className="gap-2 rounded-xl p-4" style={{ backgroundColor: palette.surface }}>
              <Text className="font-bold" style={{ color: palette.text }}>
                Payments by student
              </Text>
              {result.report.students.length ? (
                result.report.students.map((item) => (
                  <Text key={item.studentId} style={{ color: palette.secondary }}>
                    {result.names.get(item.studentId) ?? 'Former student'} ·{' '}
                    {money(item.amountMinor)}
                  </Text>
                ))
              ) : (
                <Text style={{ color: palette.secondary }}>No payments in this month.</Text>
              )}
            </View>
          )}

          <View className="rounded-xl border gap-2 p-4" style={card}>
            <Text
              accessibilityRole="header"
              className="font-semibold text-lg"
              style={{ color: palette.text }}
            >
              Expenses by category
            </Text>
            {result.report.categories.map((item) => (
              <Text key={item.category} className="capitalize" style={{ color: palette.text }}>
                {item.category} · {money(item.amountMinor)}
              </Text>
            ))}
          </View>
          <View className="rounded-xl border gap-3 p-4" style={card}>
            <Text
              accessibilityRole="header"
              className="font-semibold text-lg"
              style={{ color: palette.text }}
            >
              Outstanding balances
            </Text>
            <Text style={{ color: palette.secondary }}>
              Issued invoices only, checked on {result.today}. This section is not filtered by the
              report month.
            </Text>
            {result.outstanding.length ? (
              result.outstanding.map((item) => (
                <View key={item.studentId} className="gap-1">
                  <Text style={{ color: palette.text }}>
                    {result.names.get(item.studentId) ?? 'Former student'} ·{' '}
                    {money(item.totalMinor)}
                  </Text>
                  <Text style={{ color: palette.secondary }}>
                    {money(item.overdueMinor)} overdue · {money(item.dueMinor)} due today ·{' '}
                    {money(item.upcomingMinor)} upcoming
                  </Text>
                </View>
              ))
            ) : (
              <Text style={{ color: palette.secondary }}>No outstanding issued invoices.</Text>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              try {
                void downloadLocalFile(
                  'tutorflow-finances-' + result.month + '.csv',
                  monthlyFinanceCsv(result.month, result.report, result.names),
                  'text/csv;charset=utf-8',
                ).catch(() => setError('Could not download this report.'));
              } catch {
                setError('Could not download this report.');
              }
            }}
            className="min-h-12 self-start justify-center rounded-xl border px-3"
            style={card}
          >
            <Text style={{ color: palette.accent }}>Download monthly CSV</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              try {
                setError('');
                void printFinanceReport(result).catch(() => setError('Could not export this PDF.'));
              } catch {
                setError('Could not export this PDF.');
              }
            }}
            className="min-h-12 self-start justify-center rounded-xl border px-3"
            style={card}
          >
            <Text style={{ color: palette.accent }}>
              {Platform.OS === 'web' ? 'Print / Save as PDF' : 'Export report (PDF)'}
            </Text>
          </Pressable>
        </>
      )}
    </WorkspacePage>
  );
}
