import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { BrandHeader } from '@/components/BrandHeader';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';

export default function DashboardScreen() {
  const router = useRouter();
  const { status, user, signOut } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/onboarding');
    }
  }, [router, status]);

  const handleLogout = useCallback(async () => {
    if (loggingOut) {
      return;
    }

    setLoggingOut(true);

    try {
      await signOut();
    } finally {
      setLoggingOut(false);
    }
  }, [loggingOut, signOut]);

  if (status === 'loading') {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color={colors.deepNavy} />
      </View>
    );
  }

  const greetingName =
    user?.full_name?.trim() || user?.email?.split('@')[0] || '';

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <BrandHeader />

        <View style={styles.main}>
          <Text style={styles.welcome}>
            {greetingName ? `Welcome, ${greetingName}` : 'Welcome'}
          </Text>
          {user?.email ? <Text style={styles.email}>{user.email}</Text> : null}

          <Text style={styles.heading}>SpendLens AI Dashboard</Text>

          <View style={styles.card}>
            <View style={styles.iconBadge}>
              <Ionicons
                name="sparkles-outline"
                size={24}
                color={colors.warmGold}
              />
            </View>
            <Text style={styles.cardTitle}>
              Expense intelligence is coming soon
            </Text>
            <Text style={styles.cardBody}>
              This is your home base for receipt scanning, spending insights,
              smart budgets, and restock reminders. We&apos;re building those
              features next.
            </Text>
          </View>
        </View>

        <View style={styles.footer}>
          <PrimaryButton
            label="Log Out"
            variant="outline"
            onPress={() => {
              void handleLogout();
            }}
            loading={loggingOut}
            disabled={loggingOut}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  main: {
    flex: 1,
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 24,
  },
  welcome: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  email: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: colors.outlineStrong,
    textAlign: 'center',
  },
  heading: {
    marginTop: 4,
    fontFamily: fonts.heading,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.25,
    color: colors.deepNavy,
    textAlign: 'center',
  },
  card: {
    marginTop: 12,
    padding: 20,
    borderRadius: radius.xl,
    backgroundColor: colors.softBlueGrey,
    alignItems: 'center',
    gap: 8,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  cardTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  cardBody: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  footer: {
    paddingTop: 16,
  },
});
