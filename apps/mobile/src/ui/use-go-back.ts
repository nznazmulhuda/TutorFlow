import { useRouter } from 'expo-router';
import { useCallback } from 'react';

/** Back to wherever a More screen was opened from, or to More after a direct load. */
export function useGoBack() {
  const router = useRouter();
  return useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.navigate('/workspace/more');
  }, [router]);
}
