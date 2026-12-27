import { buildQuery, type AuthedRequest } from '@/services/types';
import type { AnalyticsResponse } from '@/types/analytics';

const PREFIX = '/api/v1';

export interface AnalyticsQuery {
  year?: number;
  month?: number;
  currency_code?: string;
  merchant_limit?: number;
}

export function buildAnalyticsQuery(query: AnalyticsQuery = {}): string {
  return buildQuery({
    year: query.year,
    month: query.month,
    currency_code: query.currency_code,
    merchant_limit: query.merchant_limit,
  });
}

export const analyticsApi = {
  getAnalytics(
    request: AuthedRequest,
    query: AnalyticsQuery = {}
  ): Promise<AnalyticsResponse> {
    const search = buildAnalyticsQuery(query);
    return request<AnalyticsResponse>(`${PREFIX}/analytics/${search}`);
  },
};
