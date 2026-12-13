import { createWallClock } from '@tutorflow/validation';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { ExpensesPanel } from '../../src/billing/expenses-panel';
import { openStudentStore } from '../../src/students/store';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';
import { useGoBack } from '../../src/ui/use-go-back';

export default function Expenses() {
  const { tutorId, profile } = useWorkspace();
  const { palette } = useAppearance();
  const goBack = useGoBack();
  const [store, setStore] = useState<Awaited<ReturnType<typeof openStudentStore>>>();
  const [issue, setIssue] = useState('');
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let stop: (() => void) | undefined;
      setIssue('');
      void openStudentStore(tutorId)
        .then((value) => {
          if (!active) return;
          stop = value.onStorageIssue(setIssue);
          setStore(value);
        })
        .catch(() => {
          if (active) setIssue('Could not read your local expense records.');
        });
      return () => {
        active = false;
        stop?.();
      };
    }, [tutorId]),
  );
  return (
    <WorkspacePage title="Expenses" onBack={goBack}>
      {!!issue && (
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>
          {issue}
        </Text>
      )}
      {store ? (
        <ExpensesPanel
          today={createWallClock(profile.timezone).dateAt(Date.now())}
          disabled={!!issue}
          list={store.listExpenses}
          append={store.appendExpense}
          correct={store.correctExpense}
        />
      ) : (
        !issue && <Text style={{ color: palette.secondary }}>Loading expenses…</Text>
      )}
    </WorkspacePage>
  );
}
