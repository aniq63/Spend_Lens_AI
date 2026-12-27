import { CURRENCY_CODES, todayIso } from '@/utils/format';
import type {
  ParsedReceipt,
  ParsedReceiptItem,
  PickedReceiptImage,
  ReceiptDraft,
  ReceiptScanResponse,
} from '@/types/receipt';

export const SUPPORTED_RECEIPT_CURRENCIES: readonly string[] = CURRENCY_CODES;

export const ALLOWED_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

function normalizeMimeType(mimeType?: string | null, fileName?: string | null): string {
  const lowerMime = (mimeType ?? '').trim().toLowerCase();

  if ((ALLOWED_RECEIPT_MIME_TYPES as readonly string[]).includes(lowerMime)) {
    return lowerMime;
  }

  const lowerName = (fileName ?? '').toLowerCase();

  if (lowerName.endsWith('.png')) {
    return 'image/png';
  }

  if (lowerName.endsWith('.webp')) {
    return 'image/webp';
  }

  return 'image/jpeg';
}

function ensureExtension(fileName: string, mimeType: string): string {
  const lower = fileName.toLowerCase();

  if (/\.(jpe?g|png|webp)$/.test(lower)) {
    return fileName;
  }

  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  return `${fileName || 'receipt'}.${extension}`;
}

export function buildPickedReceiptImage(input: {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
}): PickedReceiptImage {
  const mimeType = normalizeMimeType(input.mimeType, input.fileName);
  const rawName = input.fileName?.trim() || `receipt-${Date.now()}`;
  const fileName = ensureExtension(rawName, mimeType);

  return {
    uri: input.uri,
    fileName,
    mimeType,
    fileSize: input.fileSize ?? null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toNullableNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function toNullableString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }

  return null;
}

function normalizeParsedItem(value: unknown): ParsedReceiptItem | null {
  if (!isRecord(value)) {
    return null;
  }

  const rawName = toNullableString(value.raw_name) ?? toNullableString(value.normalized_name);

  if (!rawName) {
    return null;
  }

  const normalizedName = toNullableString(value.normalized_name) ?? rawName;

  return {
    raw_name: rawName,
    normalized_name: normalizedName,
    quantity: toNullableNumber(value.quantity),
    unit: toNullableString(value.unit),
    unit_price: toNullableNumber(value.unit_price),
    line_total: toNullableNumber(value.line_total),
    category: toNullableString(value.category) ?? 'Other',
  };
}

export function normalizeParsedReceipt(value: unknown): ParsedReceipt {
  const record = isRecord(value) ? value : {};
  const rawItems = Array.isArray(record.items) ? record.items : [];
  const items = rawItems
    .map(normalizeParsedItem)
    .filter((item): item is ParsedReceiptItem => item !== null);
  const notes = Array.isArray(record.notes)
    ? record.notes.filter((note): note is string => typeof note === 'string')
    : [];

  return {
    merchant_name: toNullableString(record.merchant_name),
    receipt_date: toNullableString(record.receipt_date),
    currency_code: toNullableString(record.currency_code),
    subtotal: toNullableNumber(record.subtotal),
    discount: toNullableNumber(record.discount),
    tax: toNullableNumber(record.tax),
    total: toNullableNumber(record.total),
    receipt_category: toNullableString(record.receipt_category),
    items,
    notes,
  };
}

export function createDraftFromScan(
  response: ReceiptScanResponse,
  image: PickedReceiptImage
): ReceiptDraft {
  return {
    source: 'ocr',
    imageUri: image.uri,
    fileName: image.fileName,
    mimeType: image.mimeType,
    extractedText: response.extracted_text ?? '',
    ocrConfidence:
      response.ocr_confidence === null || response.ocr_confidence === undefined
        ? null
        : toNullableNumber(response.ocr_confidence),
    processingTimeMs: response.processing_time_ms ?? null,
    parsed: normalizeParsedReceipt(response.parsed_data),
    warnings: Array.isArray(response.warnings) ? response.warnings : [],
  };
}

export function createManualDraft(): ReceiptDraft {
  return {
    source: 'manual',
    imageUri: '',
    fileName: '',
    mimeType: '',
    extractedText: '',
    ocrConfidence: null,
    processingTimeMs: null,
    parsed: {
      merchant_name: null,
      receipt_date: todayIso(),
      currency_code: null,
      subtotal: null,
      discount: null,
      tax: null,
      total: null,
      receipt_category: null,
      items: [],
      notes: [],
    },
    warnings: [],
  };
}

export function resolveDraftCurrency(
  parsedCurrency: string | null | undefined,
  preferredCurrency: string | null | undefined
): string {
  const parsed = (parsedCurrency ?? '').trim().toUpperCase();

  if (SUPPORTED_RECEIPT_CURRENCIES.includes(parsed)) {
    return parsed;
  }

  const preferred = (preferredCurrency ?? '').trim().toUpperCase();

  if (SUPPORTED_RECEIPT_CURRENCIES.includes(preferred)) {
    return preferred;
  }

  return 'USD';
}

export function getConfidenceLabel(confidence: number | null): {
  label: string;
  tone: 'success' | 'warning' | 'error';
} {
  if (confidence === null) {
    return { label: 'Needs review', tone: 'warning' };
  }

  const rounded = Math.round(confidence);

  if (rounded >= 80) {
    return { label: `${rounded}% Match`, tone: 'success' };
  }

  if (rounded >= 50) {
    return { label: `${rounded}% Match`, tone: 'warning' };
  }

  return { label: `${rounded}% Match`, tone: 'error' };
}
