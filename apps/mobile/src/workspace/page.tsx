import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHardwareBack } from '../ui/use-hardware-back';
import { useWorkspace } from './access';
import { useAppearance } from './appearance';
import { Icon } from './icon';

export function WorkspacePage({
  title,
  header,
  children,
  transitionKey,
  floating,
  onBack,
  backLabel = 'Back',
  headerRight,
  footer,
}: {
  title?: string;
  header?: ReactNode;
  /** Shows a back arrow beside the title and handles the Android back button. */
  onBack?: () => void;
  backLabel?: string;
  /** A small action at the far end of the title row. */
  headerRight?: ReactNode;
  /** Main action, pinned above the tabs so it never needs scrolling. */
  footer?: ReactNode;
  children: ReactNode;
  transitionKey?: string;
  floating?: ReactNode;
}) {
  const { offline } = useWorkspace();
  const { palette } = useAppearance();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  useHardwareBack(onBack);
  const heading = title && (
    <Text
      accessibilityRole="header"
      style={{ color: palette.text }}
      className="shrink text-[26px] font-bold tracking-tight"
    >
      {title}
    </Text>
  );
  return (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={Platform.OS === 'web' ? undefined : 'padding'}
      // The top inset sits outside the scroll view, so text never runs under the clock.
      style={{ backgroundColor: palette.background, paddingTop: insets.top }}
    >
      <ScrollView
        key={transitionKey}
        style={{ backgroundColor: palette.background }}
        contentContainerStyle={{
          paddingTop: 16,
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
              (onBack ? (
                <View className="flex-row items-center gap-2">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={backLabel}
                    onPress={onBack}
                    className="h-11 w-11 items-center justify-center"
                  >
                    <Icon name="back" color={palette.text} />
                  </Pressable>
                  <View className="flex-1">{heading}</View>
                  {headerRight}
                </View>
              ) : (
                heading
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
      {footer && (
        <View className="w-full max-w-3xl gap-2 self-center px-5 pb-3 pt-2">{footer}</View>
      )}
      {floating && <View className="absolute bottom-4 right-5">{floating}</View>}
    </KeyboardAvoidingView>
  );
}
