import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWorkspace } from './access';
import { useAppearance } from './appearance';

export function WorkspacePage({
  title,
  header,
  children,
  transitionKey,
  floating,
}: {
  title?: string;
  header?: ReactNode;
  children: ReactNode;
  transitionKey?: string;
  floating?: ReactNode;
}) {
  const { offline } = useWorkspace();
  const { palette } = useAppearance();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  return (
    <View className="flex-1" style={{ backgroundColor: palette.background }}>
      <ScrollView
        key={transitionKey}
        style={{ backgroundColor: palette.background }}
        contentContainerStyle={{
          paddingTop: insets.top + 16,
          paddingHorizontal: 20,
          paddingBottom: floating ? 96 : 28,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          key={transitionKey}
          entering={transitionKey && !reducedMotion ? FadeIn.duration(170) : undefined}
        >
          {/* NativeWind classes are not applied to Animated.View on web. */}
          <View className="w-full max-w-3xl gap-4 self-center">
            {header ??
              (title && (
                <Text
                  accessibilityRole="header"
                  style={{ color: palette.text }}
                  className="text-[26px] font-bold tracking-tight"
                >
                  {title}
                </Text>
              ))}
            {offline && (
              <Text
                accessibilityLiveRegion="polite"
                style={{ color: palette.secondary }}
                className="text-sm"
              >
                Offline view. Changes stay on this device.
              </Text>
            )}
            {children}
          </View>
        </Animated.View>
      </ScrollView>
      {floating && <View className="absolute bottom-4 right-5">{floating}</View>}
    </View>
  );
}
