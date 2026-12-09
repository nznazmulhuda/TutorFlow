import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useWorkspace } from './access';
import { useAppearance } from './appearance';

export function WorkspacePage({ title, children }: { title: string; children: ReactNode }) {
  const { offline } = useWorkspace();
  const { palette } = useAppearance();
  return (
    <ScrollView
      style={{ backgroundColor: palette.background }}
      contentContainerClassName="px-5 py-12"
    >
      <View className="w-full max-w-3xl gap-5 self-center">
        <Text style={{ color: palette.accent }} className="text-lg font-bold tracking-tight">
          TutorFlow
        </Text>
        <Text
          accessibilityRole="header"
          style={{ color: palette.text }}
          className="text-3xl font-bold tracking-tight"
        >
          {title}
        </Text>
        {offline && (
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: palette.secondary }}
            className="text-sm"
          >
            Offline view. Changes stay in this browser.
          </Text>
        )}
        {children}
      </View>
    </ScrollView>
  );
}
