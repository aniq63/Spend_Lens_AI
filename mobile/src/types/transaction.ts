import type { Money } from '@/types/common';

export type TransactionSort = 'newest' | 'oldest' | 'highest' | 'lowest';

export interface TransactionListParams {
  page?: number;
  page_size?: number;
  search?: string;
  start_date?: string;
  end_date?: string;
  category_id?: string;
  merchant_id?: string;
  min_amount?: number;
  max_amount?: number;
  currency_code?: string;
  sort_by?: TransactionSort;
}

export interface TransactionListItem {
  id: string;
  merchant_id: string | null;
  merchant_name: string | null;
  merchant_visits: number | null;
  description: string | null;
  category_id: string | null;
  category_name: string | null;
  receipt_date: string;
  total: Money;
  currency_code: string;
  source: string;
  processing_state: string;
  created_at: string;
}

export interface TransactionListResponse {
  items: TransactionListItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface TransactionItem {
  id: string;
  product_id: string | null;
  category_id: string | null;
  category_name: string | null;
  raw_name: string;
  normalized_name: string;
  quantity: Money;
  unit: string | null;
  unit_price: Money | null;
  line_total: Money;
}

export interface TransactionDetail {
  id: string;
  merchant_id: string | null;
  merchant_name: string | null;
  merchant_visits: number | null;
  category_id: string | null;
  category_name: string | null;
  description: string | null;
  receipt_date: string;
  subtotal: Money | null;
  discount: Money;
  tax: Money;
  total: Money;
  currency_code: string;
  source: string;
  processing_state: string;
  ocr_confidence: Money | null;
  ocr_text: string | null;
  notes: string | null;
  reviewed_at: string | null;
  items: TransactionItem[];
  created_at: string;
  updated_at: string;
}

export interface TransactionItemUpdate {
  id?: string;
  raw_name?: string;
  normalized_name?: string;
  quantity?: number;
  unit?: string | null;
  unit_price?: number | null;
  line_total?: number;
  category_id?: string | null;
  product_id?: string | null;
}

export interface TransactionUpdate {
  merchant_id?: string | null;
  merchant_name?: string | null;
  category_id?: string | null;
  description?: string | null;
  receipt_date?: string;
  subtotal?: number | null;
  discount?: number;
  tax?: number;
  total?: number;
  currency_code?: string;
  notes?: string | null;
  items?: TransactionItemUpdate[];
  delete_item_ids?: string[];
}

export interface TransactionDeleteResponse {
  message: string;
  transaction_id: string;
}
