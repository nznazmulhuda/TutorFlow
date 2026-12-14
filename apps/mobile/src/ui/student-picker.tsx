import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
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
  // The chosen name must stay visible, or the teacher cannot tell whose records these are.
  const row = useRef<ScrollView>(null);
  const offsets = useRef(new Map<string, number>());
  const reveal = (id: string) => {
    const x = offsets.current.get(id);
    if (x !== undefined) row.current?.scrollTo({ x: Math.max(0, x - 8), animated: false });
  };
  useEffect(() => reveal(selected), [selected]);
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
      ref={row}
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
            onLayout={(event) => {
              offsets.current.set(item.id, event.nativeEvent.layout.x);
              if (active) reveal(item.id);
            }}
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
