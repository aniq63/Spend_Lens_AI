import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Text } from '@/components/AppText';
import { TextInput } from '@/components/AppTextInput';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';

import { ErrorBanner } from '@/components/ErrorBanner';
import { IconButton } from '@/components/IconButton';
import { LoadingState } from '@/components/LoadingState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, fonts, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAuthGuard } from '@/hooks/useAuthGuard';
import { getApiErrorMessage } from '@/services/api';
import { assistantApi } from '@/services/assistant';
import type { AssistantMessage, Conversation } from '@/types/assistant';
import { formatRelativeTime } from '@/utils/format';

const CONVERSATION_LIMIT = 30;
const MESSAGE_MAX_LENGTH = 10000;

const SUGGESTIONS: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
}[] = [
  { label: 'Top merchant this month?', icon: 'sparkles' },
  { label: 'Compare food vs last month?' },
  { label: 'How much did I spend this month?' },
];

type ViewMode = 'list' | 'chat';

function conversationTitle(conversation: Conversation): string {
  const title = conversation.title?.trim();
  return title ? title : 'New conversation';
}

function FormattedMessageText({ content }: { content: string }) {
  const segments = useMemo(
    () =>
      content
        .split(/(\*\*[^*]+\*\*)/g)
        .filter((segment) => segment.length > 0),
    [content]
  );

  return (
    <Text style={styles.assistantText} selectable>
      {segments.map((segment, index) => {
        const boldMatch = /^\*\*([^*]+)\*\*$/.exec(segment);

        if (boldMatch) {
          return (
            <Text key={`bold-${index}`} style={styles.messageStrong}>
              {boldMatch[1]}
            </Text>
          );
        }

        return <React.Fragment key={`text-${index}`}>{segment}</React.Fragment>;
      })}
    </Text>
  );
}

function MessageBubble({ message }: { message: AssistantMessage }) {
  if (message.role === 'user') {
    return (
      <View style={styles.userRow}>
        <View style={styles.userBubble}>
          <Text style={styles.userText} selectable>
            {message.content}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.assistantRow}>
      <View style={styles.assistantAvatar}>
        <Ionicons name="sparkles" size={18} color={colors.textPrimary} />
      </View>
      <View style={styles.assistantBubble}>
        <FormattedMessageText content={message.content} />
      </View>
    </View>
  );
}

function TypingBubble() {
  return (
    <View
      style={styles.assistantRow}
      accessibilityLabel="SpendLens AI is thinking"
    >
      <View style={styles.assistantAvatar}>
        <Ionicons name="sparkles" size={18} color={colors.textPrimary} />
      </View>
      <View style={[styles.assistantBubble, styles.typingBubble]}>
        <ActivityIndicator size="small" color={colors.deepNavy} />
        <Text style={styles.typingText}>Thinking…</Text>
      </View>
    </View>
  );
}

export default function AssistantScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const status = useAuthGuard();
  const { authedRequest } = useAuth();
  const authenticated = status === 'authenticated';

  const [view, setView] = useState<ViewMode>('list');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listRefreshing, setListRefreshing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [inputFocused, setInputFocused] = useState(false);

  const conversationsLoadedRef = useRef(false);
  const listRequestIdRef = useRef(0);
  const historyRequestIdRef = useRef(0);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const loadConversations = useCallback(
    async (variant: 'initial' | 'pull' | 'silent') => {
      if (!authenticated) {
        return;
      }

      const requestId = ++listRequestIdRef.current;

      if (variant === 'initial') {
        setListLoading(true);
      }

      if (variant === 'pull') {
        setListRefreshing(true);
      }

      if (variant !== 'silent') {
        setListError(null);
      }

      try {
        const data = await assistantApi.listConversations(authedRequest, {
          limit: CONVERSATION_LIMIT,
        });

        if (requestId !== listRequestIdRef.current) {
          return;
        }

        setConversations(data);
        setListError(null);
        conversationsLoadedRef.current = true;
      } catch (error) {
        if (requestId !== listRequestIdRef.current) {
          return;
        }

        if (variant !== 'silent') {
          setListError(getApiErrorMessage(error));
        }
      } finally {
        if (requestId === listRequestIdRef.current) {
          setListLoading(false);
          setListRefreshing(false);
        }
      }
    },
    [authenticated, authedRequest]
  );

  useFocusEffect(
    useCallback(() => {
      if (!authenticated) {
        return undefined;
      }

      setListRefreshing(false);
      void loadConversations(
        conversationsLoadedRef.current ? 'silent' : 'initial'
      );

      return () => {
        listRequestIdRef.current += 1;
      };
    }, [authenticated, loadConversations])
  );

  const loadHistory = useCallback(
    async (conversationId: string) => {
      const requestId = ++historyRequestIdRef.current;

      setHistoryLoading(true);
      setHistoryError(null);

      try {
        const data = await assistantApi.getConversation(
          authedRequest,
          conversationId
        );

        if (requestId !== historyRequestIdRef.current) {
          return;
        }

        setMessages(data.messages);
        setHistoryError(null);
      } catch (error) {
        if (requestId !== historyRequestIdRef.current) {
          return;
        }

        setHistoryError(getApiErrorMessage(error));
      } finally {
        if (requestId === historyRequestIdRef.current) {
          setHistoryLoading(false);
        }
      }
    },
    [authedRequest]
  );

  const handleChatBack = useCallback(() => {
    if (sending) {
      Alert.alert(
        'Reply in progress',
        'Please wait for SpendLens AI to finish replying before leaving this chat.'
      );
      return;
    }

    setSendError(null);
    setView('list');
    void loadConversations('silent');
  }, [loadConversations, sending]);

  const handleHeaderBack = useCallback(() => {
    if (view === 'chat') {
      handleChatBack();
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  }, [handleChatBack, router, view]);

  useEffect(() => {
    if (view !== 'chat') {
      return undefined;
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        handleChatBack();
        return true;
      }
    );

    return () => subscription.remove();
  }, [handleChatBack, view]);

  const startNewChat = useCallback(() => {
    if (sending) {
      return;
    }

    historyRequestIdRef.current += 1;
    setActiveConversationId(null);
    setMessages([]);
    setHistoryLoading(false);
    setHistoryError(null);
    setSendError(null);
    setInput('');
    setView('chat');
  }, [sending]);

  const openConversation = useCallback(
    (conversation: Conversation) => {
      if (sending) {
        return;
      }

      setActiveConversationId(conversation.id);
      setMessages([]);
      setHistoryError(null);
      setSendError(null);
      setInput('');
      setView('chat');
      void loadHistory(conversation.id);
    },
    [loadHistory, sending]
  );

  const handleListRefresh = useCallback(() => {
    if (listLoading) {
      return;
    }

    void loadConversations('pull');
  }, [listLoading, loadConversations]);

  const handleRetryList = useCallback(() => {
    setListError(null);
    void loadConversations('initial');
  }, [loadConversations]);

  const performDelete = useCallback(
    async (conversation: Conversation) => {
      const id = conversation.id;

      setDeletingId(id);
      setListError(null);

      try {
        await assistantApi.removeConversation(authedRequest, id);
        setConversations((previous) =>
          previous.filter((entry) => entry.id !== id)
        );

        if (activeConversationId === id) {
          historyRequestIdRef.current += 1;
          setActiveConversationId(null);
          setMessages([]);
          setHistoryLoading(false);
          setHistoryError(null);
        }
      } catch (error) {
        setListError(getApiErrorMessage(error));
      } finally {
        setDeletingId(null);
      }
    },
    [activeConversationId, authedRequest]
  );

  const confirmDelete = useCallback(
    (conversation: Conversation) => {
      if (deletingId) {
        return;
      }

      const title = conversationTitle(conversation);

      Alert.alert(
        'Delete conversation',
        `Delete "${title}" and its messages? This cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              void performDelete(conversation);
            },
          },
        ]
      );
    },
    [deletingId, performDelete]
  );

  const historyBlocked = activeConversationId !== null && historyError !== null;
  const composerDisabled = sending || historyLoading || historyBlocked;

  const submitMessage = useCallback(
    async (rawContent: string) => {
      const content = rawContent.trim();

      if (!content || sending || historyLoading) {
        return;
      }

      if (activeConversationId !== null && historyError !== null) {
        return;
      }

      const optimisticId = `local-user-${Date.now()}`;
      const optimisticMessage: AssistantMessage = {
        id: optimisticId,
        conversation_id: activeConversationId ?? '',
        role: 'user',
        content,
        created_at: new Date().toISOString(),
      };

      setSendError(null);
      setSending(true);
      setMessages((previous) => [...previous, optimisticMessage]);

      let conversationId = activeConversationId;

      try {
        if (!conversationId) {
          const created = await assistantApi.createConversation(authedRequest);
          conversationId = created.id;
          setActiveConversationId(created.id);
        }

        const response = await assistantApi.sendMessage(
          authedRequest,
          conversationId,
          content
        );

        setMessages((previous) => [
          ...previous.filter((message) => message.id !== optimisticId),
          response.user_message,
          response.assistant_message,
        ]);
        setHistoryError(null);
      } catch (error) {
        setMessages((previous) =>
          previous.filter((message) => message.id !== optimisticId)
        );
        setInput((current) => (current.length === 0 ? content : current));
        setSendError(getApiErrorMessage(error));
      } finally {
        setSending(false);
        void loadConversations('silent');
      }
    },
    [
      activeConversationId,
      authedRequest,
      historyError,
      historyLoading,
      loadConversations,
      sending,
    ]
  );

  const handleComposerSend = useCallback(() => {
    if (composerDisabled) {
      return;
    }

    const content = input.trim();

    if (!content) {
      return;
    }

    setInput('');
    void submitMessage(content);
  }, [composerDisabled, input, submitMessage]);

  const handleChipPress = useCallback(
    (prompt: string) => {
      if (composerDisabled) {
        return;
      }

      void submitMessage(prompt);
    },
    [composerDisabled, submitMessage]
  );

  const canSubmit = !composerDisabled && input.trim().length > 0;

  const inputPlaceholder = historyBlocked
    ? 'Retry loading this conversation above'
    : historyLoading
      ? 'Loading conversation…'
      : sending
        ? 'Waiting for SpendLens AI…'
        : 'Ask about your spending...';

  const renderConversationItem = ({ item }: { item: Conversation }) => {
    const title = conversationTitle(item);
    const relativeTime = formatRelativeTime(item.updated_at);
    const deleting = deletingId === item.id;

    return (
      <View style={styles.conversationCard}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open conversation ${title}`}
          accessibilityState={{ disabled: deleting }}
          disabled={deleting}
          onPress={() => openConversation(item)}
          style={({ pressed }) => [
            styles.conversationMain,
            pressed && !deleting && styles.pressed,
          ]}
        >
          <View style={styles.conversationIcon}>
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={20}
              color={colors.deepNavy}
            />
          </View>
          <View style={styles.conversationText}>
            <Text style={styles.conversationTitle} numberOfLines={1}>
              {title}
            </Text>
            {relativeTime ? (
              <Text style={styles.conversationMeta} numberOfLines={1}>
                {relativeTime}
              </Text>
            ) : null}
          </View>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>

        <IconButton
          icon={deleting ? 'hourglass-outline' : 'trash-outline'}
          accessibilityLabel={`Delete conversation ${title}`}
          onPress={() => confirmDelete(item)}
          size={40}
          iconSize={18}
          backgroundColor="transparent"
          iconColor={colors.error}
          disabled={deletingId !== null}
        />
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <IconButton
          icon="arrow-back"
          accessibilityLabel={
            view === 'chat' ? 'Back to conversations' : 'Go back'
          }
          onPress={handleHeaderBack}
        />

        <View style={styles.headerTitleWrap}>
          <View style={styles.headerBadge}>
            <Ionicons name="sparkles" size={16} color={colors.textPrimary} />
          </View>
          <Text style={styles.headerTitle} numberOfLines={1}>
            SpendLens AI
          </Text>
        </View>

        {view === 'list' ? (
          <IconButton
            icon="add"
            accessibilityLabel="Start a new conversation"
            onPress={startNewChat}
          />
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      {view === 'list' ? (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.id}
          renderItem={renderConversationItem}
          style={styles.flex}
          contentContainerStyle={[
            styles.listContent,
            conversations.length === 0 && styles.listContentGrow,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={listRefreshing}
              onRefresh={handleListRefresh}
              colors={[colors.deepNavy]}
              tintColor={colors.deepNavy}
            />
          }
          ListHeaderComponent={
            listError || conversations.length > 0 ? (
              <View style={styles.listHeader}>
                {listError ? (
                  <View style={styles.errorBlock}>
                    <ErrorBanner variant="error" message={listError} />
                    {conversations.length === 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={handleRetryList}
                        style={({ pressed }) => [
                          styles.retryButton,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.retryLabel}>Retry</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {conversations.length > 0 ? (
                  <Text style={styles.sectionLabel}>
                    {conversations.length === 1
                      ? '1 conversation'
                      : `${conversations.length} conversations`}
                  </Text>
                ) : null}
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            listLoading ? (
              <LoadingState message="Loading conversations…" />
            ) : !listError ? (
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Ionicons
                    name="chatbubbles-outline"
                    size={28}
                    color={colors.deepNavy}
                  />
                </View>
                <Text style={styles.emptyTitle}>No conversations yet</Text>
                <Text style={styles.emptyMessage}>
                  Ask SpendLens AI about your spending. Answers are based on
                  your saved receipts, categories, and monthly totals.
                </Text>
                <View style={styles.emptyAction}>
                  <PrimaryButton
                    label="Start a Conversation"
                    onPress={startNewChat}
                  />
                </View>
              </View>
            ) : undefined
          }
        />
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={[
              styles.threadContent,
              messages.length === 0 && !historyLoading && !historyError
                ? styles.threadContentCentered
                : null,
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onContentSizeChange={() => {
              if (messages.length > 0 || sending) {
                scrollRef.current?.scrollToEnd({ animated: true });
              }
            }}
          >
            {historyLoading && messages.length === 0 ? (
              <LoadingState message="Loading conversation…" />
            ) : null}

            {!historyLoading && historyError ? (
              <View style={styles.threadError}>
                <ErrorBanner variant="error" message={historyError} />
                {activeConversationId ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      void loadHistory(activeConversationId);
                    }}
                    style={({ pressed }) => [
                      styles.retryButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.retryLabel}>Retry</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {!historyLoading &&
            !historyError &&
            messages.length === 0 &&
            !sending ? (
              <View style={styles.welcome}>
                <View style={styles.welcomeIcon}>
                  <Ionicons
                    name="sparkles"
                    size={26}
                    color={colors.textPrimary}
                  />
                </View>
                <Text style={styles.welcomeTitle}>Ask about your spending</Text>
                <Text style={styles.welcomeMessage}>
                  I use your saved receipts, categories, and monthly totals to
                  answer questions about your money.
                </Text>
              </View>
            ) : null}

            {!historyLoading && !historyError ? (
              <>
                {messages.map((message) => (
                  <MessageBubble key={message.id} message={message} />
                ))}
                {sending ? <TypingBubble /> : null}
              </>
            ) : null}
          </ScrollView>

          <View
            style={[
              styles.dock,
              { paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            {sendError ? (
              <ErrorBanner variant="error" message={sendError} />
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.suggestions}
            >
              {SUGGESTIONS.map((suggestion) => (
                <Pressable
                  key={suggestion.label}
                  accessibilityRole="button"
                  accessibilityLabel={suggestion.label}
                  accessibilityState={{ disabled: composerDisabled }}
                  disabled={composerDisabled}
                  onPress={() => handleChipPress(suggestion.label)}
                  style={({ pressed }) => [
                    styles.chip,
                    composerDisabled && styles.chipDisabled,
                    pressed && !composerDisabled && styles.pressed,
                  ]}
                >
                  {suggestion.icon ? (
                    <Ionicons
                      name={suggestion.icon}
                      size={14}
                      color={colors.deepNavy}
                    />
                  ) : null}
                  <Text style={styles.chipText}>{suggestion.label}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.composerRow}>
              <TextInput
                value={input}
                onChangeText={setInput}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                placeholder={inputPlaceholder}
                placeholderTextColor={colors.outlineStrong}
                style={[
                  styles.input,
                  inputFocused && styles.inputFocused,
                  composerDisabled && styles.inputDisabled,
                ]}
                editable={!composerDisabled}
                returnKeyType="send"
                onSubmitEditing={handleComposerSend}
                maxLength={MESSAGE_MAX_LENGTH}
                accessibilityLabel="Message SpendLens AI"
                autoCorrect
                autoCapitalize="sentences"
                underlineColorAndroid="transparent"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send message"
                accessibilityState={{ disabled: !canSubmit, busy: sending }}
                disabled={!canSubmit}
                onPress={handleComposerSend}
                style={({ pressed }) => [
                  styles.sendButton,
                  pressed && canSubmit && styles.sendButtonPressed,
                  !canSubmit && styles.sendButtonDisabled,
                ]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Ionicons name="send" size={18} color={colors.white} />
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  headerTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  headerBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.warmGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 24,
    color: colors.deepNavy,
  },
  headerSpacer: {
    width: 40,
    height: 40,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 10,
  },
  listContentGrow: {
    flexGrow: 1,
  },
  listHeader: {
    gap: 8,
  },
  sectionLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.textSecondary,
  },
  errorBlock: {
    gap: 8,
  },
  retryButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  retryLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.deepNavy,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 32,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.softBlueGrey,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: {
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 24,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptyMessage: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyAction: {
    alignSelf: 'stretch',
    marginTop: 8,
  },
  conversationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: radius.lg,
    backgroundColor: colors.softBlueGrey,
  },
  conversationMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  conversationIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  conversationText: {
    flex: 1,
    gap: 2,
  },
  conversationTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textPrimary,
  },
  conversationMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.1,
    color: colors.textSecondary,
  },
  threadContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 20,
    gap: 16,
  },
  threadContentCentered: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  threadError: {
    gap: 10,
  },
  welcome: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  welcomeIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.warmGold,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  welcomeTitle: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: -0.15,
    color: colors.deepNavy,
    textAlign: 'center',
  },
  welcomeMessage: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  userRow: {
    alignItems: 'flex-end',
  },
  userBubble: {
    maxWidth: '80%',
    borderRadius: radius.lg,
    borderBottomRightRadius: radius.sm,
    backgroundColor: colors.deepNavy,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  userText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.white,
  },
  assistantRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  assistantAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.warmGold,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  assistantBubble: {
    flex: 1,
    borderRadius: radius.lg,
    borderTopLeftRadius: radius.sm,
    backgroundColor: colors.softBlueGrey,
    padding: 16,
  },
  assistantText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  messageStrong: {
    fontFamily: fonts.bodySemiBold,
    color: colors.deepNavy,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  typingText: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  dock: {
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 10,
  },
  suggestions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
    paddingBottom: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlueGrey,
  },
  chipDisabled: {
    opacity: 0.5,
  },
  chipText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: colors.deepNavy,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.softBlueGrey,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  inputFocused: {
    borderColor: colors.deepNavy,
    backgroundColor: colors.white,
  },
  inputDisabled: {
    opacity: 0.65,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.deepNavy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonPressed: {
    backgroundColor: colors.deepNavyPressed,
  },
  sendButtonDisabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.7,
  },
});
