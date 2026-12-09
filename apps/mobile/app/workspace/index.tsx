import { Text, View } from 'react-native';
import { useWorkspace } from '../../src/workspace/access';
import { useAppearance } from '../../src/workspace/appearance';
import { WorkspacePage } from '../../src/workspace/page';

export default function WorkspaceHome() {
  const { profile } = useWorkspace();
  const { palette } = useAppearance();
  const date = new Intl.DateTimeFormat('en', {
    dateStyle: 'full',
    timeZone: profile.timezone,
  }).format(new Date());
  return (
    <WorkspacePage title={`Welcome, ${profile.displayName}`}>
      <Text style={{ color: palette.secondary }} className="text-base">
        {date}
      </Text>
      <View
        className="gap-2 rounded-xl border p-5"
        style={{ borderColor: palette.border, backgroundColor: palette.surface }}
      >
        <Text
          accessibilityRole="header"
          style={{ color: palette.text }}
          className="text-lg font-semibold"
        >
          Your tutoring workspace
        </Text>
        <Text style={{ color: palette.secondary }} className="text-base leading-6">
          Use Students to manage records saved on this device. Class schedules and payments are not
          available in this preview yet.
        </Text>
      </View>
    </WorkspacePage>
  );
}
