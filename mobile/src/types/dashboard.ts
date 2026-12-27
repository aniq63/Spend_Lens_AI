export interface DashboardUser {
  full_name: string | null;
  preferred_currency_code: string;
}

export interface DashboardSpending {
  current_month: number;
  previous_month: number;
  percentage_change: number;
  currency_code: string;
  receipt_count: number;
}

export interface DashboardCategory {
  category_id: string | null;
  category_name: string;
  amount: number;
  percentage: number;
}

export interface DashboardRecentTransaction {
  id: string;
  merchant_id: string | null;
  merchant_name: string | null;
  merchant_visits: number | null;
  description: string | null;
  receipt_date: string;
  total: number;
  currency_code: string;
  category_name: string | null;
}

export interface DashboardResponse {
  user: DashboardUser;
  spending: DashboardSpending;
  categories: DashboardCategory[];
  recent_transactions: DashboardRecentTransaction[];
}
