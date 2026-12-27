export interface Conversation {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}

export interface AssistantMessage {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  metadata_?: Record<string, unknown> | null;
  created_at: string;
}

export interface ConversationHistoryResponse {
  conversation: Conversation;
  messages: AssistantMessage[];
}

export interface AssistantChatResponse {
  conversation_id: string;
  user_message: AssistantMessage;
  assistant_message: AssistantMessage;
}
