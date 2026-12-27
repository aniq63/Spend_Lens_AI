import { invalidateReportCaches } from '@/services/cacheKeys';
import { buildQuery, type AuthedRequest } from '@/services/types';
import type {
  MonthlyReport,
  MonthlyReportGenerateResponse,
} from '@/types/report';

const PREFIX = '/api/v1';

const GENERATE_TIMEOUT_MS = 120_000;
const GET_REPORT_TIMEOUT_MS = 120_000;

export interface ReportsQuery {
  limit?: number;
  offset?: number;
}

export function buildReportsQuery(query: ReportsQuery = {}): string {
  return buildQuery({ limit: query.limit, offset: query.offset });
}

export const reportsApi = {
  list(
    request: AuthedRequest,
    query: ReportsQuery = {}
  ): Promise<MonthlyReport[]> {
    const search = buildReportsQuery(query);
    return request<MonthlyReport[]>(`${PREFIX}/reports/${search}`);
  },

  get(
    request: AuthedRequest,
    year: number,
    month: number
  ): Promise<MonthlyReport> {
    return request<MonthlyReport>(`${PREFIX}/reports/${year}/${month}`, {
      timeoutMs: GET_REPORT_TIMEOUT_MS,
    });
  },

  async generate(
    request: AuthedRequest,
    year: number,
    month: number
  ): Promise<MonthlyReportGenerateResponse> {
    const response = await request<MonthlyReportGenerateResponse>(
      `${PREFIX}/reports/${year}/${month}/generate`,
      { method: 'POST', timeoutMs: GENERATE_TIMEOUT_MS }
    );
    invalidateReportCaches();
    return response;
  },
};
