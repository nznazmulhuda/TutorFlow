import { ActivityIndicator, Image, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import waves from '../../assets/ui/waves.png';
import { Icon } from '../workspace/icon';

const accent = '#12E0B4';

/** The one startup screen, from the approved design. */
export function Splash() {
  const insets = useSafeAreaInsets();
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
        accessibilityLabel="Opening TutorFlow"
        style={{ position: 'absolute', bottom: insets.bottom + 44 }}
      />
    </View>
  );
}
