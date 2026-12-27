import { useEffect } from 'react';
import { useRouter } from 'expo-router';

import { useAuth, type AuthStatus } from '@/context/AuthContext';

export function useAuthGuard(): AuthStatus {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/onboarding');
    }
  }, [router, status]);

  return status;
}
