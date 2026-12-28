import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';

import { colors, fonts } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAppFontScale } from '@/utils/accessibility';

export default function Index() {
  const router = useRouter();
  const { status } = useAuth();
  const fontScale = useAppFontScale();

  const [introComplete, setIntroComplete] = useState(false);
  const [logoOpacity] = useState(() => new Animated.Value(0));
  const [logoScale] = useState(() => new Animated.Value(0.9));
  const [brandOpacity] = useState(() => new Animated.Value(0));
  const [screenOpacity] = useState(() => new Animated.Value(1));
  const navigatingRef = useRef(false);

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 400,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 6,
          tension: 60,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(brandOpacity, {
        toValue: 1,
        duration: 250,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.delay(300),
    ]);

    animation.start(({ finished }) => {
      if (finished) {
        setIntroComplete(true);
      }
    });

    return () => {
      animation.stop();
    };
  }, [brandOpacity, logoOpacity, logoScale]);

  useEffect(() => {
    if (!introComplete || status === 'loading' || navigatingRef.current) {
      return;
    }

    navigatingRef.current = true;

    const target = status === 'authenticated' ? '/home' : '/onboarding';

    Animated.timing(screenOpacity, {
      toValue: 0,
      duration: 180,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        router.replace(target);
      }
    });
  }, [introComplete, router, screenOpacity, status]);

  return (
    <Animated.View style={[styles.container, { opacity: screenOpacity }]}>
      <Animated.View
        style={[
          styles.logoWrapper,
          { opacity: logoOpacity, transform: [{ scale: logoScale }] },
        ]}
      >
        <Image
          source={require('../../assets/images/spendlensAI_logo.png')}
          style={styles.logo}
          resizeMode="cover"
          accessibilityLabel="SpendLens AI logo"
        />
      </Animated.View>

      <Animated.Text
        allowFontScaling={false}
        style={[
          styles.brand,
          {
            opacity: brandOpacity,
            fontSize: Math.round(26 * fontScale),
            lineHeight: Math.round(34 * fontScale),
          },
        ]}
      >
        SpendLens AI
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    paddingHorizontal: 24,
  },
  logoWrapper: {
    shadowColor: colors.deepNavy,
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  logo: {
    width: 124,
    height: 124,
    borderRadius: 28,
  },
  brand: {
    marginTop: 20,
    fontFamily: fonts.heading,
    fontSize: 26,
    lineHeight: 34,
    color: colors.deepNavy,
    letterSpacing: -0.25,
  },
});
