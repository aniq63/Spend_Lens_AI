import { invalidateAssistantCaches } from '@/services/cacheKeys';
import { buildQuery, type AuthedRequest } from '@/services/types';
import type {
  AssistantChatResponse,
  AssistantMessage,
  Conversation,
  ConversationHistoryResponse,
} from '@/types/assistant';

const PREFIX = '/api/v1';

const CHAT_TIMEOUT_MS = 90_000;

export interface ConversationsQuery {
  limit?: number;
  offset?: number;
}

export function buildConversationsQuery(query: ConversationsQuery = {}): string {
  return buildQuery({ limit: query.limit, offset: query.offset });
}

export const assistantApi = {
  async listConversations(
    request: AuthedRequest,
    query: ConversationsQuery = {}
  ): Promise<Conversation[]> {
    const search = buildConversationsQuery(query);
    return request<Conversation[]>(`${PREFIX}/assistant/conversations${search}`);
  },

  async createConversation(
    request: AuthedRequest,
    title?: string
  ): Promise<Conversation> {
    const conversation = await request<Conversation>(
      `${PREFIX}/assistant/conversations`,
      { method: 'POST', body: { title: title ?? null } }
    );
    invalidateAssistantCaches();
    return conversation;
  },

  getConversation(
    request: AuthedRequest,
    id: string
  ): Promise<ConversationHistoryResponse> {
    return request<ConversationHistoryResponse>(
      `${PREFIX}/assistant/conversations/${id}`
    );
  },

  async sendMessage(
    request: AuthedRequest,
    conversationId: string,
    content: string
  ): Promise<AssistantChatResponse> {
    const response = await request<AssistantChatResponse>(
      `${PREFIX}/assistant/conversations/${conversationId}/messages`,
      {
        method: 'POST',
        body: { content },
        timeoutMs: CHAT_TIMEOUT_MS,
      }
    );
    invalidateAssistantCaches(conversationId);
    return response;
  },

  async removeConversation(
    request: AuthedRequest,
    id: string
  ): Promise<void> {
    await request<null>(`${PREFIX}/assistant/conversations/${id}`, {
      method: 'DELETE',
    });
    invalidateAssistantCaches(id);
  },
};

export type { AssistantMessage };
