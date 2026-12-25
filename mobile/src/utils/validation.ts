const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateFullName(value: string): string | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return 'Please enter your full name.';
  }

  if (trimmed.length < 2) {
    return 'Full name must be at least 2 characters.';
  }

  if (trimmed.length > 150) {
    return 'Full name must be 150 characters or fewer.';
  }

  return null;
}

export function validateEmail(value: string): string | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return 'Please enter your email address.';
  }

  if (trimmed.length < 5 || trimmed.length > 255) {
    return 'Please enter a valid email address.';
  }

  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'Please enter a valid email address.';
  }

  return null;
}

export function validatePassword(
  value: string,
  requireMinLength: boolean
): string | null {
  if (!value) {
    return 'Please enter your password.';
  }

  if (requireMinLength && value.length < 8) {
    return 'Password must be at least 8 characters.';
  }

  return null;
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string
): string | null {
  if (!confirmPassword) {
    return 'Please confirm your password.';
  }

  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }

  return null;
}
