import { dashboardAgenda, createWallClock, type DashboardClass } from '@tutorflow/validation';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Card, Choice, taka } from '../../src/billing/controls';
import { openStudentStore } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { formatDashboardDate } from '../../src/workspace/dashboard-date';
import { WorkspacePage } from '../../src/workspace/page';

type Summary = {
  names: Map<string, string>;
  activeStudents: number;
  agenda: DashboardClass[];
  balances: Awaited<
    ReturnType<Awaited<ReturnType<typeof openStudentStore>>['dashboardBalances']>
  > | null;
};
const statusLabels = {
  scheduled: 'Scheduled',
  'awaiting-result': 'Needs result',
  completed: 'Completed',
  absent: 'Absent',
  cancelled: 'Cancelled',
};

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  const { palette } = useAppearance();
  return (
    <View
      className="min-w-36 flex-1 gap-2 rounded-2xl border p-4"
      style={{ borderColor: palette.border, backgroundColor: palette.surface }}
    >
      <Text className="text-sm font-medium" style={{ color: palette.secondary }}>
        {label}
      </Text>
      <Text className="text-2xl font-bold" style={{ color: palette.text }}>
        {value}
      </Text>
      <Text className="text-sm" style={{ color: palette.secondary }}>
        {detail}
      </Text>
    </View>
  );
}

export default function WorkspaceHome() {
  const { profile, tutorId } = useWorkspace();
  const { palette } = useAppearance();
  const router = useRouter();
  const timezone = profile.timezone;
  const [summary, setSummary] = useState<Summary>();
  const [message, setMessage] = useState('');
  const [billingIssue, setBillingIssue] = useState('');
  const [retry, setRetry] = useState(0);
  const dateLabel = formatDashboardDate(new Date(), timezone);
  const timeFormatter = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-BD', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: timezone,
      });
    } catch {
      return undefined;
    }
  }, [timezone]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let unlisten: (() => void) | undefined;
      const now = Date.now();
      setMessage('');
      setBillingIssue('');
      void (async () => {
        const today = createWallClock(timezone).dateAt(now);
        const center = Date.parse(today + 'T00:00:00Z');
        const store = await openStudentStore(tutorId);
        if (!active) return;
        unlisten = store.onStorageIssue((issue) => {
          if (active) setMessage(issue);
        });
        const [students, rules, moves, results, billing] = await Promise.all([
          store.list(),
          store.listSchedules(),
          store.listReplacements(),
          store.listAttendance(center - 86_400_000, center + 2 * 86_400_000),
          store.dashboardBalances(today).then(
            (balances) => ({ balances, error: '' }),
            (error: unknown) => ({
              balances: null,
              error: error instanceof Error ? error.message : 'Could not load issued balances.',
            }),
          ),
        ]);
        if (!active) return;
        const activeIds = new Set(
          students.filter((student) => student.status === 'active').map((student) => student.id),
        );
        const agenda = dashboardAgenda(rules, moves, results, today, timezone, now).filter(
          (row) =>
            activeIds.has(row.studentId) ||
            (row.status !== 'scheduled' && row.status !== 'awaiting-result'),
        );
        setSummary({
          names: new Map(students.map((student) => [student.id, student.fullName])),
          activeStudents: activeIds.size,
          agenda,
          balances: billing.balances,
        });
        setBillingIssue(billing.error);
      })().catch((reason: unknown) => {
        if (active) {
          setSummary(undefined);
          setMessage(
            reason instanceof Error ? reason.message : 'Could not load this browser’s dashboard.',
          );
        }
      });
      return () => {
        active = false;
        unlisten?.();
      };
    }, [tutorId, timezone, retry]),
  );

  const classes = summary?.agenda.filter((row) => row.status !== 'cancelled').length ?? 0;
  const needResult = summary?.agenda.filter((row) => row.status === 'awaiting-result').length ?? 0;

  return (
    <WorkspacePage title={`Welcome, ${profile.displayName}`}>
      <Text style={{ color: palette.secondary }}>
        {dateLabel ? dateLabel + ' · ' : ''}
        {timezone}
      </Text>
      {!!message && (
        <View className="gap-2">
          <Text accessibilityRole="alert" style={{ color: palette.danger }}>
            {message}
          </Text>
          <Choice title="Reload dashboard" onPress={() => setRetry((previous) => previous + 1)} />
        </View>
      )}
      {!!billingIssue && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {billingIssue}
        </Text>
      )}
      <View className="flex-row flex-wrap gap-3">
        <Metric
          label="Today’s classes"
          value={summary ? String(classes) : '—'}
          detail={
            summary
              ? needResult
                ? String(needResult) + ' need a result'
                : 'Excludes cancellations'
              : 'From your saved routine'
          }
        />
        <Metric
          label="Active students"
          value={summary ? String(summary.activeStudents) : '—'}
          detail="In this workspace"
        />
        <Metric
          label="Outstanding invoices"
          value={summary?.balances ? taka(summary.balances.outstandingMinor) : '—'}
          detail={
            summary?.balances
              ? taka(summary.balances.overdueMinor) + ' overdue'
              : 'Issued invoices only'
          }
        />
      </View>
      <Card title="Today’s agenda">
        {!summary ? (
          <Text style={{ color: palette.secondary }}>
            {message ? 'Agenda unavailable.' : 'Loading the agenda…'}
          </Text>
        ) : !summary.agenda.length ? (
          <Text style={{ color: palette.secondary }}>No classes are scheduled for today.</Text>
        ) : (
          summary.agenda.map((row) => (
            <View
              key={row.key}
              className="flex-row flex-wrap items-center justify-between gap-2 border-t pt-3"
              style={{ borderColor: palette.border }}
            >
              <View className="min-w-36 flex-1 gap-1">
                <Text className="font-semibold" style={{ color: palette.text }}>
                  {row.title}
                </Text>
                <Text style={{ color: palette.secondary }}>
                  {summary.names.get(row.studentId) ?? 'Student'} ·{' '}
                  {timeFormatter?.format(row.startsAt) ?? 'Time unavailable'}
                </Text>
              </View>
              <Text
                style={{
                  color:
                    row.status === 'completed' || row.status === 'awaiting-result'
                      ? palette.accent
                      : palette.secondary,
                }}
              >
                {statusLabels[row.status]}
                {row.replacement
                  ? ' · ' + (row.replacement === 'makeup' ? 'Makeup' : 'Rescheduled')
                  : ''}
              </Text>
            </View>
          ))
        )}
        <View className="flex-row flex-wrap gap-2">
          <Choice title="Open schedule" onPress={() => router.push('/workspace/schedule')} />
          <Choice title="Open payments" onPress={() => router.push('/workspace/payments')} />
        </View>
      </Card>
    </WorkspacePage>
  );
}
