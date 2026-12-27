import type { AuthedRequest } from '@/services/types';
import type { DashboardResponse } from '@/types/dashboard';

const PREFIX = '/api/v1';

export const dashboardApi = {
  getDashboard(request: AuthedRequest): Promise<DashboardResponse> {
    return request<DashboardResponse>(`${PREFIX}/dashboard/`);
  },
};
