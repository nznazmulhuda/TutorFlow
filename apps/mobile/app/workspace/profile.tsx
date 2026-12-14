import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { MainButton } from '../../src/auth/auth-controls';
import { useGoBack } from '../../src/ui/use-go-back';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';
import { teacherFields, type TeacherDetails } from '../../src/workspace/teacher-details';

export default function TeacherProfileScreen() {
  const { profile, details, saveDetails } = useWorkspace();
  const { palette } = useAppearance();
  const goBack = useGoBack();
  const [draft, setDraft] = useState<TeacherDetails>({});
  const [message, setMessage] = useState('');
  useEffect(() => {
    setDraft({ name: profile.displayName, ...details });
  }, [details, profile.displayName]);

  return (
    <WorkspacePage
      title="Teacher profile"
      onBack={() => {
        setMessage('');
        goBack();
      }}
      footer={
        <MainButton
          label="Save profile"
          onPress={() => {
            if (!draft.name?.trim()) return setMessage('Enter your name.');
            void saveDetails(draft).then(
              () => setMessage('Profile saved on this device.'),
              () => setMessage('Could not save the profile.'),
            );
          }}
        />
      }
    >
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.accent }}>
          {message}
        </Text>
      )}
      {teacherFields.map(([name, label]) => (
        <View key={name} className="gap-1.5">
          <Text className="text-sm font-semibold" style={{ color: palette.secondary }}>
            {label}
          </Text>
          <TextInput
            accessibilityLabel={label}
            value={draft[name] ?? ''}
            maxLength={200}
            keyboardType={name === 'phone' ? 'phone-pad' : 'default'}
            onChangeText={(value) => setDraft((previous) => ({ ...previous, [name]: value }))}
            className="min-h-12 rounded-xl border px-4 py-3 text-base"
            style={{
              color: palette.text,
              borderColor: palette.border,
              backgroundColor: palette.surface,
            }}
          />
        </View>
      ))}
    </WorkspacePage>
  );
}
