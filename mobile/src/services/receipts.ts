import { File } from 'expo-file-system';

import { invalidateTransactionCaches } from '@/services/cacheKeys';
import type { AuthedRequest } from '@/services/types';
import type {
  PickedReceiptImage,
  ReceiptConfirmRequest,
  ReceiptSavedResponse,
  ReceiptScanResponse,
} from '@/types/receipt';

const PREFIX = '/api/v1';

const SCAN_TIMEOUT_MS = 120_000;
const SAVE_TIMEOUT_MS = 45_000;

export const receiptsApi = {
  scan(
    request: AuthedRequest,
    image: PickedReceiptImage
  ): Promise<ReceiptScanResponse> {
    const file = new File(image.uri);
    const formData = new FormData();
    // Expo SDK 58's fetch rejects React Native { uri, name, type } parts;
    // it reads multipart files from parts exposing bytes().
    formData.append(
      'file',
      {
        name: image.fileName,
        type: image.mimeType,
        bytes: () => file.bytes(),
      } as unknown as Blob
    );

    return request<ReceiptScanResponse>(`${PREFIX}/receipts/scan`, {
      method: 'POST',
      formData,
      timeoutMs: SCAN_TIMEOUT_MS,
    });
  },

  async confirm(
    request: AuthedRequest,
    payload: ReceiptConfirmRequest
  ): Promise<ReceiptSavedResponse> {
    const response = await request<ReceiptSavedResponse>(
      `${PREFIX}/receipts/confirm`,
      { method: 'POST', body: payload, timeoutMs: SAVE_TIMEOUT_MS }
    );
    invalidateTransactionCaches();
    return response;
  },

  async createManual(
    request: AuthedRequest,
    payload: ReceiptConfirmRequest
  ): Promise<ReceiptSavedResponse> {
    const response = await request<ReceiptSavedResponse>(
      `${PREFIX}/receipts/manual`,
      { method: 'POST', body: payload, timeoutMs: SAVE_TIMEOUT_MS }
    );
    invalidateTransactionCaches();
    return response;
  },
};
