import { Platform, Text, View } from 'react-native';
import { SignInScreen } from '../src/auth/sign-in-screen';

export default function SignInRoute() {
  if (Platform.OS === 'web') return <SignInScreen />;
  return (
    <View className="flex-1 justify-center bg-flow-bg p-5">
      <Text className="text-flow-text">This preview supports browser sign-in only.</Text>
    </View>
  );
}
