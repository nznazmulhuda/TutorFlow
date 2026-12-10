import { Link } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { NativeWelcome } from '../src/auth/welcome';
import { Button } from '../src/button';
import { db } from '../src/db';
import { ProbeEvent } from '../src/db/schema';
import { probeLabel } from '../src/probe';

const events = () => db.get<ProbeEvent>('probe_events');

export default function HomeRoute() {
  return Platform.OS === 'web' ? <CompatibilityScreen /> : <NativeWelcome />;
}

function CompatibilityScreen() {
  const [rows, setRows] = useState<ProbeEvent[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  const run = useCallback(async (write: () => Promise<unknown>) => {
    setPending(true);
    setError(false);
    try {
      await db.write(write);
      setRows(await events().query().fetch());
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    events()
      .query()
      .fetch()
      .then(
        (value) => {
          if (alive) setRows(value);
        },
        () => {
          if (alive) setError(true);
        },
      );
    return () => {
      alive = false;
    };
  }, []);

  const current = rows?.[0];
  return (
    <View className="flex-1 justify-center bg-emerald-950 p-8">
      <View className="w-full max-w-lg gap-5 self-center rounded-3xl border border-emerald-800 bg-emerald-900 p-6">
        <Text accessibilityRole="header" className="text-4xl font-bold text-emerald-50">
          TutorFlow
        </Text>
        <Text className="text-lg text-emerald-100">Milestone 0 · Compatibility check</Text>
        <Text className="text-emerald-100">
          {Platform.OS === 'web' ? 'LokiJS / IndexedDB' : 'Native SQLite'}
        </Text>
        <Text accessibilityLiveRegion="polite" className="text-emerald-50">
          {rows ? probeLabel(rows.length) : 'Opening storage…'}
        </Text>
        {Platform.OS === 'web' && (
          <Link
            href="/sign-in"
            className="self-start py-3 text-base font-semibold text-emerald-200 underline"
          >
            Preview sign-in
          </Link>
        )}
        {current && <Text className="text-emerald-50">{current.label}</Text>}
        {error && (
          <Text accessibilityRole="alert" className="text-red-200">
            Could not use local storage.
          </Text>
        )}
        <View className="flex-row flex-wrap gap-3">
          <Button
            label="Save test sample"
            disabled={pending || !rows || !!current}
            onPress={() =>
              void run(() => events().create((event) => event.setLabel('Compatibility sample')))
            }
          />
          {current && (
            <>
              <Button
                label="Rename sample"
                disabled={pending}
                onPress={() =>
                  void run(() => current.update((event) => event.setLabel('Renamed sample')))
                }
              />
              <Button
                label="Delete sample"
                disabled={pending}
                onPress={() => void run(() => current.markAsDeleted())}
              />
            </>
          )}
        </View>
      </View>
    </View>
  );
}
