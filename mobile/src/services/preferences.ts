import type { ApiRequestOptions } from '@/services/api';
import { invalidatePreferenceCaches } from '@/services/cacheKeys';
import type {
  Category,
  CategorySelectionResponse,
  Currency,
  CurrencyPreferenceResponse,
  CurrencyPreferenceValue,
} from '@/types/preferences';

export type AuthedRequest = <T>(
  path: string,
  options?: ApiRequestOptions
) => Promise<T>;

const PREFIX = '/api/v1';

export const preferencesApi = {
  getCurrencies(request: AuthedRequest): Promise<Currency[]> {
    return request<Currency[]>(`${PREFIX}/currency/`);
  },

  getCurrencyPreference(
    request: AuthedRequest
  ): Promise<CurrencyPreferenceValue> {
    return request<CurrencyPreferenceValue>(`${PREFIX}/currency/preference`);
  },

  getCategories(request: AuthedRequest): Promise<Category[]> {
    return request<Category[]>(`${PREFIX}/categories/`);
  },

  async updateCurrency(
    request: AuthedRequest,
    currencyCode: string
  ): Promise<CurrencyPreferenceResponse> {
    const response = await request<CurrencyPreferenceResponse>(
      `${PREFIX}/currency/preference`,
      {
        method: 'PUT',
        body: { currency_code: currencyCode },
      }
    );
    invalidatePreferenceCaches();
    return response;
  },

  async saveCategorySelection(
    request: AuthedRequest,
    categoryIds: string[]
  ): Promise<CategorySelectionResponse> {
    const response = await request<CategorySelectionResponse>(
      `${PREFIX}/categories/selection`,
      {
        method: 'PUT',
        body: { category_ids: categoryIds },
      }
    );
    invalidatePreferenceCaches();
    return response;
  },
};
