import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  Mulish_600SemiBold,
  Mulish_700Bold,
  Mulish_800ExtraBold,
} from '@expo-google-fonts/mulish';
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from '@expo-google-fonts/instrument-sans';

import { colors } from '@/constants/theme';
import { AuthProvider } from '@/context/AuthContext';
import { ReceiptDraftProvider } from '@/context/ReceiptDraftContext';

void SplashScreen.preventAutoHideAsync().catch(() => {
  // The native splash may already be hidden during fast refresh.
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Mulish_600SemiBold,
    Mulish_700Bold,
    Mulish_800ExtraBold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
  });

  const ready = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync().catch(() => {
        // Ignore hide errors if the splash is already gone.
      });
    }
  }, [ready]);

  if (!ready) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ReceiptDraftProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
              animation: 'fade',
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="onboarding" />
            <Stack.Screen name="sign-up" />
            <Stack.Screen name="sign-in" />
            <Stack.Screen name="preferences" />
            <Stack.Screen name="dashboard" />
            <Stack.Screen name="home" />
            <Stack.Screen name="transactions" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="insights" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="profile" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen
              name="add-expense"
              options={{ presentation: 'transparentModal', animation: 'fade' }}
            />
            <Stack.Screen
              name="receipt-camera"
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen
              name="receipt-review"
              options={{ animation: 'slide_from_right' }}
            />
            <Stack.Screen
              name="transaction/[id]"
              options={{ animation: 'slide_from_right' }}
            />
            <Stack.Screen
              name="transaction/edit/[id]"
              options={{ animation: 'slide_from_right' }}
            />
            <Stack.Screen
              name="assistant"
              options={{ animation: 'slide_from_right' }}
            />
            <Stack.Screen
              name="report"
              options={{ animation: 'slide_from_right' }}
            />
            <Stack.Screen
              name="notifications"
              options={{ animation: 'slide_from_right' }}
            />
          </Stack>
        </ReceiptDraftProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
