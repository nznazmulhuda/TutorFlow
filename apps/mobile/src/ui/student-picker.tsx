import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import type { LocalStudent } from '../students/store';
import { useAppearance } from '../workspace/appearance';

/** One swipeable row of students; picks the only (or requested) student by itself. */
export function StudentPicker({
  students,
  selected,
  requested,
  disabled = false,
  onChoose,
}: {
  students: LocalStudent[];
  selected: string;
  requested?: string;
  disabled?: boolean;
  onChoose: (id: string) => void;
}) {
  const { palette } = useAppearance();
  const router = useRouter();
  useEffect(() => {
    if (requested) {
      if (!students.some((item) => item.id === requested)) return;
      if (requested !== selected) onChoose(requested);
      // Cleared so the same link works again later.
      router.setParams({ student: '' });
    } else if (!selected && students.length === 1) {
      onChoose(students[0]!.id);
    }
  }, [students, selected, requested, onChoose, router]);
  if (!students.length) return null;
  return (
    <ScrollView
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
    >
      {students.map((item) => {
        const active = selected === item.id;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => onChoose(item.id)}
            className="min-h-12 justify-center rounded-xl border px-3"
            style={{
              backgroundColor: palette.surface,
              borderColor: active ? palette.accent : palette.border,
            }}
          >
            <Text style={{ color: active ? palette.accent : palette.text }}>{item.fullName}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
