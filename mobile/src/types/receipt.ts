export interface ParsedReceiptItem {
  raw_name: string;
  normalized_name: string;
  quantity: number | null;
  unit: string | null;
  unit_price: number | null;
  line_total: number | null;
  category: string;
}

export interface ParsedReceipt {
  merchant_name: string | null;
  receipt_date: string | null;
  currency_code: string | null;
  subtotal: number | null;
  discount: number | null;
  tax: number | null;
  total: number | null;
  receipt_category: string | null;
  items: ParsedReceiptItem[];
  notes: string[];
}

export interface ReceiptScanResponse {
  extracted_text: string;
  ocr_confidence: number | null;
  processing_time_ms: number | null;
  parsed_data: ParsedReceipt;
  warnings: string[];
}

export interface ReceiptConfirmItem {
  raw_name: string;
  normalized_name: string;
  quantity: number;
  unit: string | null;
  unit_price: number | null;
  line_total: number;
  category_name: string;
}

export interface ReceiptConfirmRequest {
  merchant_name: string | null;
  receipt_date: string;
  receipt_category: string | null;
  payment_method: string | null;
  subtotal: number | null;
  discount: number;
  tax: number;
  total: number;
  currency_code: string;
  items: ReceiptConfirmItem[];
  ocr_text: string | null;
  ocr_confidence: number | null;
  source: 'ocr' | 'manual';
}

export interface ReceiptSavedResponse {
  id: string;
  message: string;
  source: string;
  processing_state: string;
  item_count: number;
}

export interface PickedReceiptImage {
  uri: string;
  fileName: string;
  mimeType: string;
  fileSize?: number | null;
}

export interface ReceiptDraft {
  source: 'ocr' | 'manual';
  imageUri: string;
  fileName: string;
  mimeType: string;
  extractedText: string;
  ocrConfidence: number | null;
  processingTimeMs: number | null;
  parsed: ParsedReceipt;
  warnings: string[];
}
