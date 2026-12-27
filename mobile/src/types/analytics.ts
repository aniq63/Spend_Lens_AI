import type { Money } from '@/types/common';

export interface AnalyticsPeriod {
  year: number;
  month: number;
  start_date: string;
  end_date: string;
  currency_code: string;
}

export interface MonthComparison {
  category_name: string | null;
  current_amount: Money;
  previous_amount: Money;
  percentage_change: Money | null;
  direction: string;
  message: string;
}

export interface CategoryBreakdownItem {
  category_id: string | null;
  category_name: string;
  amount: Money;
  percentage: Money;
}

export interface CategoryBreakdown {
  total_spending: Money;
  categories: CategoryBreakdownItem[];
}

export interface MonthlyTrendItem {
  year: number;
  month: number;
  label: string;
  total_spending: Money;
}

export interface SpendingTrend {
  months: MonthlyTrendItem[];
  average_monthly_spending: Money;
  total_spending: Money;
}

export interface TopMerchant {
  merchant_id: string;
  merchant_name: string;
  visits: number;
  all_time_visits: number;
  total_spending: Money;
  average_spending: Money;
}

export interface AnalyticsResponse {
  period: AnalyticsPeriod;
  month_comparison: MonthComparison;
  category_breakdown: CategoryBreakdown;
  spending_trend: SpendingTrend;
  top_merchants: TopMerchant[];
}
