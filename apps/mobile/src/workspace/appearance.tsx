import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ReactNode } from 'react';
import { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';

export const appearanceChoices = ['dark', 'light', 'system'] as const;
type Appearance = (typeof appearanceChoices)[number];
type Palette = {
  background: string;
  surface: string;
  border: string;
  text: string;
  secondary: string;
  accent: string;
  danger: string;
};

const palettes: Record<'dark' | 'light', Palette> = {
  dark: {
    background: '#061312',
    surface: '#122724',
    border: '#1C3530',
    text: '#F2F8F6',
    secondary: '#A0B8B2',
    accent: '#19D9B1',
    danger: '#F88B95',
  },
  light: {
    background: '#EDF6F3',
    surface: '#FFFFFF',
    border: '#C5DDD5',
    text: '#142B25',
    secondary: '#405D55',
    accent: '#085E4D',
    danger: '#9A2638',
  },
};

function readAppearance(value: string | null): Appearance {
  return appearanceChoices.find((choice) => choice === value) ?? 'dark';
}

const AppearanceContext = createContext<{
  appearance: Appearance;
  palette: Palette;
  choose: (mode: Appearance) => Promise<void>;
} | null>(null);

export function WorkspaceAppearance({
  tutorId,
  children,
}: {
  tutorId: string;
  children: ReactNode;
}) {
  const [appearance, setAppearance] = useState<Appearance>('dark');
  const system = useColorScheme();
  const key = 'tutorflow.workspace.appearance.' + encodeURIComponent(tutorId);

  useEffect(() => {
    let disposed = false;
    void AsyncStorage.getItem(key).then(
      (value) => {
        if (!disposed) setAppearance(readAppearance(value));
      },
      () => {},
    );
    return () => {
      disposed = true;
    };
  }, [key]);

  return (
    <AppearanceContext.Provider
      value={{
        appearance,
        palette:
          palettes[appearance === 'system' ? (system === 'light' ? 'light' : 'dark') : appearance],
        async choose(mode) {
          await AsyncStorage.setItem(key, mode);
          setAppearance(mode);
        },
      }}
    >
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error('The workspace appearance is not ready.');
  return value;
}
