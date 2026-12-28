import React, { useCallback, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type TextInputInstance,
} from 'react-native';
import { Text } from '@/components/AppText';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandHeader } from '@/components/BrandHeader';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { PasswordField } from '@/components/PasswordField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { getApiErrorMessage } from '@/services/api';
import {
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validatePassword,
} from '@/utils/validation';

type AuthMode = 'signup' | 'signin';

interface AuthScreenProps {
  mode: AuthMode;
}

interface FieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export function AuthScreen({ mode }: AuthScreenProps) {
  const isSignUp = mode === 'signup';
  const router = useRouter();
  const { signIn, signUp } = useAuth();
  const params = useLocalSearchParams<{ email?: string; notice?: string }>();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(
    typeof params.email === 'string' ? params.email : ''
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    typeof params.notice === 'string' ? params.notice : null
  );
  const [submitting, setSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmPasswordRef = useRef<TextInputInstance>(null);

  const handleSwitchMode = useCallback(() => {
    if (submitting) {
      return;
    }

    router.replace(isSignUp ? '/sign-in' : '/sign-up');
  }, [isSignUp, router, submitting]);

  const clearFieldError = useCallback((key: keyof FieldErrors) => {
    setErrors((current) => {
      if (!current[key]) {
        return current;
      }

      return { ...current, [key]: undefined };
    });
  }, []);

  const validate = useCallback((): boolean => {
    const nextErrors: FieldErrors = {};

    if (isSignUp) {
      const nameError = validateFullName(fullName);
      if (nameError) {
        nextErrors.fullName = nameError;
      }
    }

    const emailError = validateEmail(email);
    if (emailError) {
      nextErrors.email = emailError;
    }

    const passwordError = validatePassword(password, isSignUp);
    if (passwordError) {
      nextErrors.password = passwordError;
    }

    if (isSignUp) {
      const confirmError = validateConfirmPassword(password, confirmPassword);
      if (confirmError) {
        nextErrors.confirmPassword = confirmError;
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }, [confirmPassword, email, fullName, isSignUp, password]);

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current || submitting) {
      return;
    }

    setFormError(null);
    setNotice(null);

    if (!validate()) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      if (isSignUp) {
        const result = await signUp(fullName, email, password);

        if (result.requiresEmailConfirmation) {
          router.replace({
            pathname: '/sign-in',
            params: {
              email: email.trim().toLowerCase(),
              notice: result.message,
            },
          });
          return;
        }

        router.replace('/preferences');
      } else {
        await signIn(email, password);
        router.replace('/dashboard');
      }
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [email, fullName, isSignUp, password, router, signIn, signUp, submitting, validate]);

  const handleForgotPassword = useCallback(() => {
    Alert.alert(
      'Reset your password',
      'Password reset is not available in the app yet. Please reset your password through your Supabase account.',
    );
  }, []);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <BrandHeader showBack />

          <View style={styles.main}>
            <View style={styles.tabs} accessibilityRole="tablist">
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: isSignUp }}
                onPress={() => {
                  if (!isSignUp) {
                    handleSwitchMode();
                  }
                }}
                style={[styles.tab, isSignUp && styles.tabActive]}
              >
                <Text style={[styles.tabText, isSignUp && styles.tabTextActive]}>
                  Sign Up
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: !isSignUp }}
                onPress={() => {
                  if (isSignUp) {
                    handleSwitchMode();
                  }
                }}
                style={[styles.tab, !isSignUp && styles.tabActive]}
              >
                <Text style={[styles.tabText, !isSignUp && styles.tabTextActive]}>
                  Sign In
                </Text>
              </Pressable>
            </View>

            <View style={styles.headingBlock}>
              <Text style={styles.heading}>
                {isSignUp ? 'Create your account' : 'Welcome back'}
              </Text>
              <Text style={styles.subheading}>
                {isSignUp
                  ? 'Start tracking receipts and smart restock alerts.'
                  : 'Sign in to access your receipts and budgets.'}
              </Text>
            </View>

            {notice || formError ? (
              <View style={styles.bannerGroup}>
                {notice ? <ErrorBanner variant="success" message={notice} /> : null}
                {formError ? <ErrorBanner variant="error" message={formError} /> : null}
              </View>
            ) : null}

            <View style={styles.form}>
              {isSignUp ? (
                <FormField
                  label="Full name"
                  value={fullName}
                  onChangeText={(value) => {
                    setFullName(value);
                    clearFieldError('fullName');
                    setFormError(null);
                  }}
                  error={errors.fullName}
                  placeholder="Enter your full name"
                  iconName="person-outline"
                  autoCapitalize="words"
                  autoCorrect={false}
                  autoComplete="name"
                  textContentType="name"
                  returnKeyType="next"
                  onSubmitEditing={() => emailRef.current?.focus()}
                  editable={!submitting}
                />
              ) : null}

              <FormField
                inputRef={emailRef}
                label="Email address"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  clearFieldError('email');
                  setFormError(null);
                }}
                error={errors.email}
                placeholder="you@example.com"
                iconName="mail-outline"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
                editable={!submitting}
              />

              <PasswordField
                inputRef={passwordRef}
                label="Password"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  clearFieldError('password');
                  setFormError(null);
                }}
                error={errors.password}
                placeholder={isSignUp ? 'At least 8 characters' : 'Enter your password'}
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                textContentType={isSignUp ? 'newPassword' : 'password'}
                returnKeyType={isSignUp ? 'next' : 'done'}
                onSubmitEditing={() => {
                  if (isSignUp) {
                    confirmPasswordRef.current?.focus();
                  } else {
                    void handleSubmit();
                  }
                }}
                editable={!submitting}
                labelAccessory={
                  !isSignUp ? (
                    <Pressable
                      accessibilityRole="link"
                      onPress={handleForgotPassword}
                      hitSlop={8}
                    >
                      <Text style={styles.forgotLink}>Forgot password?</Text>
                    </Pressable>
                  ) : undefined
                }
              />

              {isSignUp ? (
                <PasswordField
                  inputRef={confirmPasswordRef}
                  label="Confirm password"
                  value={confirmPassword}
                  onChangeText={(value) => {
                    setConfirmPassword(value);
                    clearFieldError('confirmPassword');
                    setFormError(null);
                  }}
                  error={errors.confirmPassword}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleSubmit();
                  }}
                  editable={!submitting}
                />
              ) : null}
            </View>
          </View>

          <View style={styles.footer}>
            <PrimaryButton
              label={isSignUp ? 'Create Account' : 'Sign In'}
              onPress={() => {
                void handleSubmit();
              }}
              loading={submitting}
              disabled={submitting}
            />

            <View style={styles.hintRow}>
              <Text style={styles.hintText}>
                {isSignUp
                  ? 'Already have an account? '
                  : "Don't have an account? "}
              </Text>
              <Pressable
                accessibilityRole="link"
                onPress={handleSwitchMode}
                hitSlop={8}
                disabled={submitting}
              >
                <Text style={styles.hintLink}>
                  {isSignUp ? 'Sign in' : 'Sign up'}
                </Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  main: {
    flexGrow: 1,
    paddingTop: 16,
  },
  tabs: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.softBlueGrey,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: colors.deepNavy,
  },
  tabText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.white,
  },
  headingBlock: {
    marginTop: 16,
    gap: 4,
  },
  heading: {
    fontFamily: fonts.heading,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.25,
    color: colors.deepNavy,
  },
  subheading: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  bannerGroup: {
    marginTop: 14,
    gap: 8,
  },
  form: {
    marginTop: 16,
    gap: 14,
  },
  forgotLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.deepNavy,
    textDecorationLine: 'underline',
  },
  footer: {
    marginTop: 24,
    gap: 12,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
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
