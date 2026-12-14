import { dashboardAgenda, createWallClock, type DashboardClass } from '@tutorflow/validation';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Choice, taka } from '../../src/billing/controls';
import { openStudentStore } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { formatDashboardDate } from '../../src/workspace/dashboard-date';
import { Icon, type IconName } from '../../src/workspace/icon';
import { WorkspacePage } from '../../src/workspace/page';

type Summary = {
  names: Map<string, string>;
  activeStudents: number;
  incomeMinor: number | null;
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

function Metric({
  label,
  value,
  detail,
  featured,
}: {
  label: string;
  value: string;
  detail: string;
  featured?: boolean;
}) {
  const { palette } = useAppearance();
  return (
    <View
      className="min-w-0 flex-1 gap-1 rounded-[14px] p-3.5"
      style={{
        backgroundColor: featured ? palette.accent + '23' : palette.surface,
      }}
    >
      <Text className="text-xs font-medium" style={{ color: palette.secondary }}>
        {label}
      </Text>
      <Text
        selectable
        numberOfLines={1}
        adjustsFontSizeToFit
        className="text-[23px] font-bold tracking-tight"
        style={{ color: palette.text, fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
      <Text className="text-xs" style={{ color: featured ? palette.accent : palette.secondary }}>
        {detail}
      </Text>
    </View>
  );
}

function Shortcut({
  label,
  icon,
  detail,
  onPress,
}: {
  label: string;
  icon: IconName;
  detail?: string;
  onPress: () => void;
}) {
  const { palette } = useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ backgroundColor: palette.surface }}
      className="min-h-[74px] min-w-0 flex-1 items-center justify-center gap-1 rounded-xl px-1 py-2 active:opacity-75"
    >
      <Icon name={icon} color={icon === 'due' ? palette.danger : palette.accent} size={22} />
      <Text className="text-center text-[11px] font-medium" style={{ color: palette.text }}>
        {label}
      </Text>
      {detail !== undefined && (
        <Text className="text-xs font-bold" style={{ color: palette.text }}>
          {detail}
        </Text>
      )}
    </Pressable>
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
        const [students, rules, moves, results, billing, incomeMinor] = await Promise.all([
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
          store.readMonthlyFinancialReport(today.slice(0, 7)).then(
            (report) => report.incomeMinor,
            () => null,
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
          incomeMinor,
          agenda,
          balances: billing.balances,
        });
        setBillingIssue(billing.error);
      })().catch((reason: unknown) => {
        if (active) {
          setSummary(undefined);
          setMessage(reason instanceof Error ? reason.message : 'Could not load the dashboard.');
        }
      });
      return () => {
        active = false;
        unlisten?.();
      };
    }, [tutorId, timezone, retry]),
  );

  const classes = summary?.agenda.filter((row) => row.status !== 'cancelled').length ?? 0;
  const initials = profile.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const hour = Number(
    new Intl.DateTimeFormat('en', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: timeFormatter?.resolvedOptions().timeZone,
    }).format(new Date()),
  );
  const greeting = hour < 12 ? 'Good morning,' : hour < 17 ? 'Good afternoon,' : 'Good evening,';

  return (
    <WorkspacePage
      floating={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a weekly class"
          className="h-14 w-14 items-center justify-center rounded-full active:opacity-75"
          style={{ backgroundColor: palette.accent }}
          onPress={() =>
            router.navigate({ pathname: '/workspace/schedule', params: { compose: '1' } })
          }
        >
          <Icon name="plus" color={palette.background} size={24} />
        </Pressable>
      }
      header={
        <View className="gap-1">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1">
              <Text style={{ color: palette.secondary }} className="text-[15px]">
                {greeting}
              </Text>
              <Text
                accessibilityRole="header"
                style={{ color: palette.text }}
                className="text-[25px] font-bold tracking-tight"
              >
                {profile.displayName}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              onPress={() => router.navigate('/workspace/notifications')}
              className="h-12 w-11 items-center justify-center"
            >
              <Icon name="bell" color={palette.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile settings"
              onPress={() => router.navigate('/workspace/more')}
              className="h-11 w-11 items-center justify-center rounded-full"
              style={{ backgroundColor: palette.accent + '32' }}
            >
              <Text className="text-sm font-bold" style={{ color: palette.accent }}>
                {initials}
              </Text>
            </Pressable>
          </View>
          <Text className="text-xs" style={{ color: palette.secondary }}>
            Let’s manage your tuition. · {dateLabel || timezone}
          </Text>
        </View>
      }
    >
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
      <View className="flex-row gap-2.5">
        <Metric
          featured
          label="This month"
          value={summary?.incomeMinor == null ? '—' : taka(summary.incomeMinor)}
          detail="Payments received"
        />
        <Metric
          label="Pending"
          value={summary?.balances ? taka(summary.balances.outstandingMinor) : '—'}
          detail={
            summary?.balances ? taka(summary.balances.overdueMinor) + ' overdue' : 'Issued invoices'
          }
        />
      </View>
      <View className="flex-row gap-2">
        <Shortcut
          label="Students"
          icon="students"
          detail={summary ? String(summary.activeStudents) : '—'}
          onPress={() => router.navigate('/workspace/students')}
        />
        <Shortcut
          label="Classes"
          icon="calendar"
          detail={summary ? String(classes) : '—'}
          onPress={() => router.navigate('/workspace/schedule')}
        />
        <Shortcut
          label="Due"
          icon="due"
          onPress={() =>
            router.navigate({ pathname: '/workspace/payments', params: { filter: 'due' } })
          }
        />
        <Shortcut
          label="Income"
          icon="chart"
          onPress={() => router.navigate('/workspace/finance-report')}
        />
      </View>
      <View className="gap-2">
        <View className="flex-row items-center justify-between">
          <Text
            accessibilityRole="header"
            className="text-lg font-bold"
            style={{ color: palette.text }}
          >
            Today's classes
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="See all classes"
            onPress={() => router.navigate('/workspace/schedule')}
            className="min-h-11 justify-center"
          >
            <Text className="text-sm font-bold" style={{ color: palette.accent }}>
              See all
            </Text>
          </Pressable>
        </View>
        {!summary || !summary.agenda.length ? (
          <View className="rounded-xl p-4" style={{ backgroundColor: palette.surface }}>
            <Text style={{ color: palette.secondary }}>
              {!summary
                ? message
                  ? 'Agenda unavailable.'
                  : 'Loading your class schedule…'
                : 'No classes are scheduled for today.'}
            </Text>
          </View>
        ) : (
          summary.agenda.map((row) => (
            <Pressable
              key={row.key}
              accessibilityRole="button"
              accessibilityLabel={
                'Open ' + (summary.names.get(row.studentId) ?? 'Student') + ', ' + row.title
              }
              onPress={() =>
                router.navigate({ pathname: '/workspace/schedule', params: { session: row.key } })
              }
              className="flex-row items-center gap-2.5 rounded-xl p-3 active:opacity-75"
              style={{ backgroundColor: palette.surface }}
            >
              <Text
                className="w-[76px] text-xs font-bold"
                style={{ color: palette.text, fontVariant: ['tabular-nums'] }}
              >
                {timeFormatter?.format(row.startsAt) ?? '—'}
              </Text>
              <View className="min-w-0 flex-1 gap-1">
                <Text className="font-bold" style={{ color: palette.text }}>
                  {summary.names.get(row.studentId) ?? 'Student'}
                </Text>
                <Text className="text-xs" style={{ color: palette.secondary }}>
                  {row.title} · {statusLabels[row.status]}
                  {row.replacement
                    ? ' · ' + (row.replacement === 'makeup' ? 'Makeup' : 'Rescheduled')
                    : ''}
                </Text>
              </View>
              {row.status === 'completed' && (
                <View
                  className="h-6 w-6 items-center justify-center rounded-full"
                  style={{ backgroundColor: palette.accent + '25' }}
                >
                  <Icon name="check" color={palette.accent} size={14} />
                </View>
              )}
              <Icon name="chevron" color={palette.secondary} size={14} />
            </Pressable>
          ))
        )}
      </View>
    </WorkspacePage>
  );
}
