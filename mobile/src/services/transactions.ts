import { invalidateTransactionCaches } from '@/services/cacheKeys';
import { buildQuery, type AuthedRequest } from '@/services/types';
import type {
  TransactionDeleteResponse,
  TransactionDetail,
  TransactionListParams,
  TransactionListResponse,
  TransactionUpdate,
} from '@/types/transaction';

const PREFIX = '/api/v1';

export function buildTransactionsQuery(params: TransactionListParams = {}): string {
  return buildQuery({
    page: params.page,
    page_size: params.page_size,
    search: params.search,
    start_date: params.start_date,
    end_date: params.end_date,
    category_id: params.category_id,
    merchant_id: params.merchant_id,
    min_amount: params.min_amount,
    max_amount: params.max_amount,
    currency_code: params.currency_code,
    sort_by: params.sort_by,
  });
}

export const transactionsApi = {
  list(
    request: AuthedRequest,
    params: TransactionListParams = {}
  ): Promise<TransactionListResponse> {
    const search = buildTransactionsQuery(params);
    return request<TransactionListResponse>(`${PREFIX}/transactions/${search}`);
  },

  get(request: AuthedRequest, id: string): Promise<TransactionDetail> {
    return request<TransactionDetail>(`${PREFIX}/transactions/${id}`);
  },

  async update(
    request: AuthedRequest,
    id: string,
    payload: TransactionUpdate
  ): Promise<TransactionDetail> {
    const updated = await request<TransactionDetail>(
      `${PREFIX}/transactions/${id}`,
      { method: 'PATCH', body: payload }
    );
    invalidateTransactionCaches();
    return updated;
  },

  async remove(
    request: AuthedRequest,
    id: string
  ): Promise<TransactionDeleteResponse> {
    const response = await request<TransactionDeleteResponse>(
      `${PREFIX}/transactions/${id}`,
      { method: 'DELETE' }
    );
    invalidateTransactionCaches();
    return response;
  },
};
