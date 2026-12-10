import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import waves from '../../assets/ui/waves.png';
import { Icon, type IconName } from '../workspace/icon';
import { MainButton } from './auth-controls';

const onboardingKey = 'tutorflow.welcome.seen.v1';
const accent = '#12E0B4';
const slides: { icon: IconName; title: string; description: string }[] = [
  {
    icon: 'calendar',
    title: 'Organize your tuition life',
    description: 'Schedule classes, track attendance and keep every lesson in one place.',
  },
  {
    icon: 'students',
    title: 'Keep track of your students',
    description: 'Find student details, review homework and see how each learner is progressing.',
  },
  {
    icon: 'wallet',
    title: 'Know what you’re owed',
    description: 'Track paid and outstanding fees, record expenses and review your monthly income.',
  },
];

export function NativeWelcome() {
  const [seen, setSeen] = useState<boolean>();
  const [index, setIndex] = useState(0);
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(onboardingKey).then(
      (value) => {
        if (active) setSeen(value === '1');
      },
      () => {
        if (active) setSeen(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  if (seen) return <Redirect href="/workspace" />;
  const finish = () => {
    setSeen(true);
    void AsyncStorage.setItem(onboardingKey, '1').catch(() => {});
  };
  if (seen === undefined)
    return (
      <View className="flex-1 items-center justify-center bg-flow-bg">
        <Image
          source={waves}
          accessible={false}
          resizeMode="stretch"
          style={{ position: 'absolute', width: '100%', height: '36%', bottom: 0 }}
        />
        <Icon name="cap" size={92} color={accent} />
        <Text
          accessibilityRole="header"
          className="mt-3 text-[38px] font-bold tracking-tight text-flow-text"
        >
          TutorFlow
        </Text>
        <Text className="mt-6 max-w-[248px] text-center text-sm leading-6 text-flow-secondary">
          Manage your students, classes and payments, all in one place.
        </Text>
        <ActivityIndicator
          color={accent}
          style={{ position: 'absolute', bottom: insets.bottom + 44 }}
        />
      </View>
    );
  const slide = slides[index];
  return (
    <View
      className="flex-1 bg-flow-bg px-6"
      style={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 18 }}
    >
      <Animated.View
        key={index}
        entering={reducedMotion ? undefined : FadeIn.duration(220)}
        className="flex-1 items-center justify-center gap-6"
      >
        <View className="h-[116px] w-[116px] items-center justify-center rounded-[28px] bg-flow-muted">
          <Icon name={slide.icon} color={accent} size={72} />
        </View>
        <Text
          accessibilityRole="header"
          className="max-w-[290px] text-center text-[30px] font-bold leading-[34px] text-flow-text"
        >
          {slide.title}
        </Text>
        <Text className="max-w-[270px] text-center text-sm leading-6 text-flow-secondary">
          {slide.description}
        </Text>
        <View
          className="flex-row gap-2"
          accessibilityLabel={'Page ' + (index + 1) + ' of ' + slides.length}
        >
          {slides.map((item, n) => (
            <View
              key={item.icon}
              className={
                n === index
                  ? 'h-2 w-2 rounded-full bg-flow-primary'
                  : 'h-2 w-2 rounded-full bg-flow-line'
              }
            />
          ))}
        </View>
      </Animated.View>
      <MainButton
        label={index === slides.length - 1 ? 'Get started' : 'Next'}
        onPress={index === slides.length - 1 ? finish : () => setIndex(index + 1)}
      />
      <Pressable
        accessibilityRole="button"
        onPress={finish}
        className="min-h-12 items-center justify-center"
      >
        <Text className="font-semibold text-flow-primary">Skip</Text>
      </Pressable>
    </View>
  );
}
