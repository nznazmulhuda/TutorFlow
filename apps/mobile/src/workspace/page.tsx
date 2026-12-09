import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useAppearance } from './appearance';

export function WorkspacePage({ title, children }: { title: string; children: ReactNode }) {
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
        {children}
      </View>
    </ScrollView>
  );
}
