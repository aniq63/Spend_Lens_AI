import type { Money } from '@/types/common';

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  GBP: '£',
  PKR: 'Rs ',
  EUR: '€',
};

export const CURRENCY_CODES = ['USD', 'GBP', 'PKR', 'EUR'] as const;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function toNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

export function getCurrencySymbol(currencyCode: string): string {
  return CURRENCY_SYMBOLS[currencyCode?.toUpperCase()] ?? `${currencyCode} `;
}

function groupDigits(value: number, decimals: number): string {
  const fixed = Math.abs(value).toFixed(decimals);
  const [integerPart, decimalPart] = fixed.split('.');
  const grouped = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimalPart ? `${grouped}.${decimalPart}` : grouped;
}

interface FormatMoneyOptions {
  decimals?: number;
  compactWhole?: boolean;
  signed?: boolean;
  negative?: boolean;
}

export function formatMoney(
  value: Money | null | undefined,
  currencyCode: string,
  options: FormatMoneyOptions = {}
): string {
  const { decimals = 2, compactWhole = false, signed = false, negative = false } = options;
  const amount = toNumber(value);
  const rounded = Number(amount.toFixed(decimals));
  const effectiveDecimals = compactWhole && Number.isInteger(rounded) ? 0 : decimals;
  const symbol = getCurrencySymbol(currencyCode);
  const body = groupDigits(amount, effectiveDecimals);

  let sign = '';

  if (amount < 0) {
    sign = '-';
  } else if (negative && rounded !== 0) {
    sign = '-';
  } else if (signed && rounded > 0) {
    sign = '+';
  }

  return `${sign}${symbol}${body}`;
}

export function formatCompactMoney(
  value: Money | null | undefined,
  currencyCode: string
): string {
  const amount = toNumber(value);
  const abs = Math.abs(amount);
  const symbol = getCurrencySymbol(currencyCode);
  const sign = amount < 0 ? '-' : '';

  if (abs >= 1_000_000) {
    const scaled = abs / 1_000_000;
    const text =
      scaled >= 100 ? `${Math.round(scaled)}` : scaled.toFixed(1).replace(/\.0$/, '');
    return `${sign}${symbol}${text}M`;
  }

  if (abs >= 100_000) {
    const scaled = abs / 1_000;
    const text =
      scaled >= 100 ? `${Math.round(scaled)}` : scaled.toFixed(1).replace(/\.0$/, '');
    return `${sign}${symbol}${text}K`;
  }

  return formatMoney(Math.round(amount), currencyCode, {
    decimals: 0,
    compactWhole: true,
  });
}

export function formatNumber(
  value: Money | null | undefined,
  decimals = 2
): string {
  const amount = toNumber(value);
  const sign = amount < 0 ? '-' : '';
  return `${sign}${groupDigits(amount, decimals)}`;
}

export function formatPercentage(
  value: Money | null | undefined,
  options: { signed?: boolean; decimals?: number } = {}
): string {
  if (value === null || value === undefined) {
    return '—';
  }

  const { signed = true, decimals = 1 } = options;
  const amount = toNumber(value);
  const sign = signed && amount > 0 ? '+' : '';
  return `${sign}${amount.toFixed(decimals)}%`;
}

export function getMonthName(month: number): string {
  return MONTH_NAMES[Math.min(Math.max(month, 1), 12) - 1] ?? '';
}

export function getMonthShort(month: number): string {
  return MONTH_SHORT[Math.min(Math.max(month, 1), 12) - 1] ?? '';
}

export function parseDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');

  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function isValidIsoDate(value: string): boolean {
  const trimmed = value.trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return false;
  }

  const parsed = parseDateOnly(trimmed);
  return toIsoDate(parsed) === trimmed;
}

export function formatDateShort(value: string): string {
  const date = parseDateOnly(value);
  return `${getMonthShort(date.getMonth() + 1)} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatDateNumeric(value: string): string {
  const date = parseDateOnly(value);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${month}/${day}/${date.getFullYear()}`;
}

export function formatMonthYear(year: number, month: number): string {
  return `${getMonthName(month)} ${year}`;
}

export function formatMonthShort(year: number, month: number): string {
  return `${getMonthShort(month)} ${year}`;
}

export function formatPeriodShort(period: { year: number; month: number }): string {
  return `${MONTH_SHORT[Math.min(Math.max(period.month, 1), 12) - 1]} ${period.year}`;
}

export function formatHeaderDate(date: Date = new Date()): string {
  return `${WEEKDAY_NAMES[date.getDay()]}, ${MONTH_SHORT[date.getMonth()]} ${date.getDate()}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatReceiptGroupLabel(value: string, now: Date = new Date()): string {
  const date = parseDateOnly(value);
  const target = startOfDay(date);
  const today = startOfDay(now);
  const diffDays = Math.round(
    (today.getTime() - target.getTime()) / (24 * 60 * 60 * 1000)
  );
  const label = `${MONTH_SHORT[date.getMonth()]} ${date.getDate()}`;

  if (diffDays === 0) {
    return `Today, ${label}`;
  }

  if (diffDays === 1) {
    return `Yesterday, ${label}`;
  }

  if (date.getFullYear() !== now.getFullYear()) {
    return `${label}, ${date.getFullYear()}`;
  }

  return label;
}

export function formatRelativeTime(value: string, now: Date = new Date()): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const diffMs = Math.max(0, now.getTime() - date.getTime());
  const minutes = Math.floor(diffMs / 60000);

  if (minutes < 1) {
    return 'Just now';
  }

  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);

  if (hours < 24) {
    return `${hours}h ago`;
  }

  const target = startOfDay(date);
  const today = startOfDay(now);
  const diffDays = Math.round(
    (today.getTime() - target.getTime()) / (24 * 60 * 60 * 1000)
  );

  if (diffDays === 1) {
    return 'Yesterday';
  }

  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }

  const label = `${MONTH_SHORT[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === now.getFullYear()
    ? label
    : `${label}, ${date.getFullYear()}`;
}

export function getGreeting(date: Date = new Date()): string {
  const hour = date.getHours();

  if (hour < 12) {
    return 'Good morning';
  }

  if (hour < 17) {
    return 'Good afternoon';
  }

  return 'Good evening';
}

export function getInitials(name: string | null | undefined, fallback = '?'): string {
  const trimmed = name?.trim();

  if (!trimmed) {
    return fallback;
  }

  const parts = trimmed.split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return fallback;
  }

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatCount(value: number, singular: string, plural?: string): string {
  return `${value} ${value === 1 ? singular : (plural ?? `${singular}s`)}`;
}

export function getPreviousMonth(year: number, month: number): { year: number; month: number } {
  if (month <= 1) {
    return { year: year - 1, month: 12 };
  }

  return { year, month: month - 1 };
}

export function getNextMonth(year: number, month: number): { year: number; month: number } {
  if (month >= 12) {
    return { year: year + 1, month: 1 };
  }

  return { year, month: month + 1 };
}

export function canGoToNextMonth(year: number, month: number, now: Date = new Date()): boolean {
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year < currentYear || (year === currentYear && month < currentMonth);
}

export function getCurrentPeriod(now: Date = new Date()): { year: number; month: number } {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function monthDateRange(year: number, month: number): { start_date: string; end_date: string } {
  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);
  return {
    start_date: toIsoDate(firstDay),
    end_date: toIsoDate(lastDay),
  };
}

export function daysAgoIso(days: number, now: Date = new Date()): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  return toIsoDate(date);
}
