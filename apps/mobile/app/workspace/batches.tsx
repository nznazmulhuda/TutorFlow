import { createWallClock } from '@tutorflow/validation';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MainButton } from '../../src/auth/auth-controls';
import type { BatchMember, LocalBatch } from '../../src/batches/store';
import {
  emptyTerms,
  TermsFields,
  termsFromDraft,
  weekdayNames,
} from '../../src/batches/terms-fields';
import { Choice, Field, taka } from '../../src/billing/controls';
import { planNames } from '../../src/billing/forms';
import { openStudentStore, type LocalStudent } from '../../src/students/store';
import { DateField, readableDate } from '../../src/ui/date-field';
import { Avatar, Group, NavRow } from '../../src/ui/kit';
import { formatClock } from '../../src/ui/time-input';
import { useGoBack } from '../../src/ui/use-go-back';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { Icon } from '../../src/workspace/icon';
import { WorkspacePage } from '../../src/workspace/page';

function summary(batch: LocalBatch) {
  const { payment, timing } = batch.terms;
  const time =
    timing.type === 'flexible'
      ? 'Flexible time'
      : timing.weekdays.map((day) => weekdayNames[day]).join(', ') +
        ' · ' +
        formatClock(timing.startTime);
  return time + ' · ' + taka(payment.amountMinor);
}

export default function BatchesScreen() {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const router = useRouter();
  const goBack = useGoBack();
  const today = createWallClock(profile.timezone).dateAt(Date.now());
  const [batches, setBatches] = useState<LocalBatch[]>([]);
  const [members, setMembers] = useState<BatchMember[]>([]);
  const [students, setStudents] = useState<LocalStudent[]>([]);
  const [openId, setOpenId] = useState('');
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState('');
  const [terms, setTerms] = useState(emptyTerms);
  const [joinedOn, setJoinedOn] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const store = await openStudentStore(tutorId);
    const [list, joined, people] = await Promise.all([
      store.listBatches(),
      store.listBatchMembers(),
      store.list(),
    ]);
    setBatches(list);
    setMembers(joined);
    setStudents(people);
  }, [tutorId]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : 'Could not load batches.'),
      );
    }, [load]),
  );

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const open = batches.find((batch) => batch.id === openId);
  const inOpen = members.filter((member) => member.batchId === openId);
  const taken = new Set(members.map((member) => member.studentId));
  const available = students.filter((row) => row.status === 'active' && !taken.has(row.id));
  const byId = new Map(students.map((row) => [row.id, row]));
  const alert = !!error && (
    <Text accessibilityRole="alert" style={{ color: palette.danger }}>
      {error}
    </Text>
  );

  return (
    <WorkspacePage
      title={creating ? 'New batch' : (open?.name ?? 'Batches')}
      onBack={() => {
        setError('');
        if (creating) setCreating(false);
        else if (adding) setAdding(false);
        else if (open) setOpenId('');
        else goBack();
      }}
      transitionKey={creating ? 'new' : openId || 'list'}
      floating={
        !creating &&
        !open && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add batch"
            onPress={() => {
              setError('');
              setName('');
              setStartsOn(today);
              setEndsOn('');
              setTerms(emptyTerms);
              setCreating(true);
            }}
            className="h-14 w-14 items-center justify-center rounded-full active:opacity-75"
            style={{ backgroundColor: palette.accent }}
          >
            <Icon name="plus" color={palette.background} size={25} />
          </Pressable>
        )
      }
      footer={
        creating ? (
          <>
            {alert}
            <MainButton
              label={busy ? 'Saving…' : 'Save batch'}
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  if (!name.trim()) throw new Error('Enter the batch name.');
                  const store = await openStudentStore(tutorId);
                  const saved = await store.createBatch(
                    { name, startsOn, endsOn: endsOn || null, terms: termsFromDraft(terms) },
                    profile.timezone,
                  );
                  setCreating(false);
                  setOpenId(saved.id);
                })
              }
            />
          </>
        ) : undefined
      }
    >
      {creating ? (
        <View className="gap-3">
          <Field label="Batch name" value={name} change={setName} disabled={busy} />
          <DateField label="First date" value={startsOn} change={setStartsOn} disabled={busy} />
          <DateField
            label="Last date (optional)"
            value={endsOn}
            change={setEndsOn}
            optional
            disabled={busy}
          />
          <TermsFields value={terms} change={setTerms} disabled={busy} />
        </View>
      ) : open ? (
        <>
          <Group>
            <NavRow
              icon="calendar"
              title={summary(open)}
              detail={planNames[open.terms.payment.kind]}
            />
            <NavRow
              icon="check"
              title={'From ' + readableDate(open.startsOn)}
              detail={open.endsOn ? 'Until ' + readableDate(open.endsOn) : 'No last date'}
            />
          </Group>
          <Text
            accessibilityRole="header"
            className="text-lg font-bold"
            style={{ color: palette.text }}
          >
            Students ({inOpen.length})
          </Text>
          {!inOpen.length && (
            <Text style={{ color: palette.secondary }}>No students in this batch yet.</Text>
          )}
          {!!inOpen.length && (
            <Group>
              {inOpen.map((member) => (
                <NavRow
                  key={member.studentId}
                  title={byId.get(member.studentId)?.fullName ?? 'Student'}
                  detail={'Joined ' + readableDate(member.joinedOn)}
                />
              ))}
            </Group>
          )}
          {alert}
          {adding ? (
            <View className="gap-3">
              <DateField
                label="Joining date"
                value={joinedOn}
                change={setJoinedOn}
                disabled={busy}
              />
              {!available.length && (
                <Text style={{ color: palette.secondary }}>
                  Every active student is already in a batch.
                </Text>
              )}
              {available.map((student) => (
                <Pressable
                  key={student.id}
                  accessibilityRole="button"
                  accessibilityLabel={'Add ' + student.fullName + ' to batch'}
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      const store = await openStudentStore(tutorId);
                      await store.enroll(
                        student.id,
                        { batchId: open.id, joinedOn },
                        profile.timezone,
                      );
                      setAdding(false);
                    })
                  }
                  className="min-h-[56px] flex-row items-center gap-3 rounded-xl px-3 active:opacity-75"
                  style={{ backgroundColor: palette.surface }}
                >
                  <Avatar name={student.fullName} />
                  <Text className="min-w-0 flex-1 font-bold" style={{ color: palette.text }}>
                    {student.fullName}
                  </Text>
                  <Icon name="plus" size={18} color={palette.accent} />
                </Pressable>
              ))}
              <Choice title="Cancel" disabled={busy} onPress={() => setAdding(false)} />
            </View>
          ) : (
            <>
              <MainButton
                label="Add existing student"
                onPress={() => {
                  setError('');
                  setJoinedOn(today);
                  setAdding(true);
                }}
              />
              <Choice
                title="New student in this batch"
                onPress={() =>
                  router.navigate({ pathname: '/workspace/students', params: { batch: open.id } })
                }
              />
            </>
          )}
        </>
      ) : (
        <>
          {alert}
          {!batches.length && (
            <Text style={{ color: palette.secondary }}>
              No batches yet. A batch gives all its students the same fee and class time.
            </Text>
          )}
          {!!batches.length && (
            <Group>
              {batches.map((batch) => (
                <NavRow
                  key={batch.id}
                  icon="students"
                  title={batch.name}
                  detail={summary(batch)}
                  value={String(members.filter((member) => member.batchId === batch.id).length)}
                  label={'Open batch ' + batch.name}
                  onPress={() => {
                    setError('');
                    setAdding(false);
                    setOpenId(batch.id);
                  }}
                />
              ))}
            </Group>
          )}
        </>
      )}
    </WorkspacePage>
  );
}
