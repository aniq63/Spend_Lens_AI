import type { ApiRequestOptions } from '@/services/api';
import type {
  Category,
  CategorySelectionResponse,
  Currency,
  CurrencyPreferenceResponse,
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

  getCategories(request: AuthedRequest): Promise<Category[]> {
    return request<Category[]>(`${PREFIX}/categories/`);
  },

  updateCurrency(
    request: AuthedRequest,
    currencyCode: string
  ): Promise<CurrencyPreferenceResponse> {
    return request<CurrencyPreferenceResponse>(`${PREFIX}/currency/preference`, {
      method: 'PUT',
      body: { currency_code: currencyCode },
    });
  },

  saveCategorySelection(
    request: AuthedRequest,
    categoryIds: string[]
  ): Promise<CategorySelectionResponse> {
    return request<CategorySelectionResponse>(`${PREFIX}/categories/selection`, {
      method: 'PUT',
      body: { category_ids: categoryIds },
    });
  },
};
