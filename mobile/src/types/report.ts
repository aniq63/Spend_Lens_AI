import type { Money } from '@/types/common';

export interface ReportHighlight {
  type: string;
  title: string;
  category?: string;
  amount?: number;
  currency?: string;
  percentage_change?: number;
  direction?: string;
}

export interface ReportCategoryBreakdownItem {
  category_id: string | null;
  category_name: string;
  amount: number;
}

export interface ReportCurrencyBreakdown {
  total: number;
  receipt_count: number;
}

export interface ReportMetrics {
  currency: string;
  total_spending: number;
  previous_month_spending: number;
  percentage_change: number | null;
  receipt_count: number;
  previous_month_receipt_count: number;
  biggest_expense: number;
  daily_average: number;
  calendar_days_elapsed: number;
  category_breakdown: ReportCategoryBreakdownItem[];
  currency_breakdown: Record<string, ReportCurrencyBreakdown>;
}

export interface MonthlyReport {
  id: string;
  year: number;
  month: number;
  period_start: string;
  period_end: string;
  total_spending: Money;
  previous_month_spending: Money | null;
  percentage_change: Money | null;
  top_category_id: string | null;
  top_category_amount: Money | null;
  transaction_count: number;
  biggest_expense: Money;
  daily_average: Money;
  ai_summary: string | null;
  metrics: ReportMetrics;
  highlights: ReportHighlight[];
  status: string;
  generated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonthlyReportGenerateResponse {
  message: string;
  report: MonthlyReport;
}
