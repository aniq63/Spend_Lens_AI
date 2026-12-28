import React from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { BrandHeader } from '@/components/BrandHeader';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, fonts, radius } from '@/constants/theme';

interface Feature {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  highlight?: boolean;
}

const FEATURES: Feature[] = [
  { label: 'AI Scan', icon: 'camera-outline' },
  { label: 'Clear Budgets', icon: 'stats-chart-outline', highlight: true },
  { label: 'Restock Alerts', icon: 'file-tray-stacked-outline' },
];

export default function OnboardingScreen() {
  const router = useRouter();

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
          <View style={styles.heroCard}>
            <Image
              source={require('../../assets/images/onboarding-hero.png')}
              style={styles.heroImage}
              resizeMode="cover"
              accessibilityLabel="Smartphone scanning a paper grocery receipt with organized spending category icons"
            />
          </View>

          <View style={styles.headingBlock}>
            <Text style={styles.title}>
              Snap receipts. Master your spending.
            </Text>
            <Text style={styles.subtitle}>
              Turn paper receipts into organized records, smart budgets, and
              grocery restock reminders in seconds.
            </Text>
          </View>

          <View style={styles.featuresRow}>
            {FEATURES.map((feature) => (
              <View key={feature.label} style={styles.featureCard}>
                <Ionicons
                  name={feature.icon}
                  size={20}
                  color={feature.highlight ? colors.warmGold : colors.deepNavy}
                />
                <Text style={styles.featureLabel}>{feature.label}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.footer}>
          <PrimaryButton
            label="Get Started"
            onPress={() => router.push('/sign-up')}
          />

          <View style={styles.hintRow}>
            <Text style={styles.hintText}>Already have an account? </Text>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push('/sign-in')}
              hitSlop={8}
            >
              <Text style={styles.hintLink}>Sign in</Text>
            </Pressable>
          </View>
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
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  main: {
    flex: 1,
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 12,
  },
  heroCard: {
    padding: 12,
    borderRadius: radius.xl,
    backgroundColor: colors.softBlueGrey,
    overflow: 'hidden',
  },
  heroImage: {
    width: '100%',
    height: 192,
    borderRadius: radius.lg,
  },
  headingBlock: {
    gap: 6,
  },
  title: {
    fontFamily: fonts.headingExtraBold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.5,
    color: colors.deepNavy,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  featuresRow: {
    flexDirection: 'row',
    gap: 8,
  },
  featureCard: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: radius.md,
    backgroundColor: colors.softBlueGrey,
    alignItems: 'center',
    gap: 4,
  },
  featureLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  footer: {
    paddingTop: 24,
    gap: 12,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  hintLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.deepNavy,
    textDecorationLine: 'underline',
  },
});
