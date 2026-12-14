'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Bot, FileText, Loader2, Send, Sparkles, Trash2, X } from 'lucide-react';
import { BatchesService, AiService, Batch, AIChatResponse } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

const PENDING_POLL_INTERVAL_MS = 2000;

const extractErrorMessage = (error: unknown): string => {
  if (typeof error !== 'object' || error === null) return String(error);
  const record = error as Record<string, unknown>;
  const body = record.body as Record<string, unknown> | undefined;
  if (body && typeof body.message === 'string') return body.message;
  if (typeof record.message === 'string') return record.message;
  return 'Contentkosh AI could not answer right now';
};

const getErrorStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) return undefined;
  const status = (error as Record<string, unknown>).status;
  return typeof status === 'number' ? status : undefined;
};

// The agent's `source` is the uploaded document's file name; fall back to the extracted title.
const getSourceLabel = (chat: AIChatResponse): string | null => {
  const name = chat.source?.source || chat.source?.title;
  if (!name) return null;
  return chat.source?.page ? `${name}, page ${chat.source.page}` : name;
};

export default function ContentkoshAiPage() {
  const { user, business, isAuthenticated, isLoading, isInitialized } = useAuthStore();
  const router = useRouter();
  const [batches, setBatches] = useState<Batch[]>([]);
  // Chats are persisted by the backend (question first, answer later), so they survive refreshes and tab switches.
  const [chats, setChats] = useState<AIChatResponse[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadingChats, setLoadingChats] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const pendingChatId = chats.find((chat) => chat.status === 'PENDING')?.id;
  const sending = submitting || pendingChatId !== undefined;

  useEffect(() => {
    if (isInitialized && business?.ckAgentEnabled === false) {
      router.replace(business.slug ? `/${business.slug}/dashboard` : '/dashboard');
    }
  }, [business?.ckAgentEnabled, business?.slug, isInitialized, router]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chats, sending]);

  // Load batches on mount
  useEffect(() => {
    const loadBatches = async () => {
      if (!isAuthenticated || !business?.id || business.ckAgentEnabled === false) return;
      try {
        setLoading(true);
        setError(null);
        const response = await BatchesService.getApiBatchesAll();
        setBatches((response.data ?? []) as Batch[]);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setLoading(false);
      }
    };

    loadBatches();
  }, [business?.ckAgentEnabled, business?.id, isAuthenticated]);

  const loadChats = useCallback(async () => {
    if (!isAuthenticated || !business?.id || business.ckAgentEnabled === false) return;

    try {
      const response = await AiService.getChats({
        businessId: business.id,
        limit: 50,
        offset: 0,
      });
      // API returns newest-first (for pagination); reverse to chronological order for display.
      setChats([...(response.data?.data ?? [])].reverse());
    } catch (err) {
      console.error('Failed to load chat history:', err);
      // Don't show error to user, just clear messages
      setChats([]);
    }
  }, [business?.ckAgentEnabled, business?.id, isAuthenticated]);

  // Load chat history on mount (includes a question still waiting for its answer)
  useEffect(() => {
    const loadInitialChats = async () => {
      setLoadingChats(true);
      await loadChats();
      setLoadingChats(false);
    };

    loadInitialChats();
  }, [loadChats]);

  // Poll the pending chat until the backend stores its answer.
  useEffect(() => {
    if (pendingChatId === undefined || !business?.id) return;
    const businessId = business.id;
    let polling = false;

    const pollPendingChat = async () => {
      if (polling) return;
      polling = true;
      try {
        const response = await AiService.getChat({ businessId, chatId: pendingChatId });
        const updated = response.data;
        if (updated && updated.status !== 'PENDING') {
          setChats((current) => current.map((chat) => (chat.id === updated.id ? updated : chat)));
        }
      } catch (err) {
        if (getErrorStatus(err) === 404) {
          setChats((current) => current.filter((chat) => chat.id !== pendingChatId));
        } else {
          console.error('Failed to check Contentkosh AI answer:', err);
        }
      } finally {
        polling = false;
      }
    };

    // Background tabs throttle timers, so check right away when the student comes back.
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void pollPendingChat();
    };

    const intervalId = window.setInterval(() => void pollPendingChat(), PENDING_POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [pendingChatId, business?.id]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedQuery = query.trim();
    if (!trimmedQuery || !business?.id || sending) return;

    setQuery('');
    setSubmitting(true);
    setError(null);

    try {
      const response = await AiService.queryKnowledgeBase({
        businessId: business.id,
        requestBody: {
          query: trimmedQuery,
        },
      });
      const pendingChat = response.data;
      if (pendingChat) {
        setChats((current) => [...current, pendingChat]);
      }
    } catch (err) {
      setQuery(trimmedQuery);
      setError(extractErrorMessage(err));
      // A question may already be in flight (e.g. sent from another tab); resync so it shows up.
      await loadChats();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (pendingChatId === undefined || !business?.id) return;

    try {
      await AiService.deleteChat({
        businessId: business.id,
        chatId: pendingChatId,
      });
      setChats((current) => current.filter((chat) => chat.id !== pendingChatId));
    } catch (err) {
      console.error('Failed to cancel question:', err);
      setError('Failed to cancel the question');
    }
  };

  const handleDeleteChat = async (chatId: number) => {
    if (!business?.id) return;

    try {
      await AiService.deleteChat({
        businessId: business.id,
        chatId,
      });

      // Remove both user and assistant messages for this chat from local state
      setChats((current) => current.filter((chat) => chat.id !== chatId));
    } catch (err) {
      console.error('Failed to delete chat:', err);
      setError('Failed to delete chat message');
    }
  };

  if (isInitialized && business?.ckAgentEnabled === false) return null;

  if (isLoading || !isInitialized || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (!isAuthenticated || !user) return null;

  const hasCourses = batches.length > 0;

  return (
    // 8rem = sticky top bar (4rem) + main vertical padding (4rem); keeps the composer pinned while only messages scroll.
    <div className="mx-auto flex h-[calc(100dvh-8rem)] min-h-0 w-full max-w-4xl flex-col overflow-hidden">
      <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 pb-3">
        <div className="rounded-xl border border-cyan-100 bg-cyan-50 p-2 text-cyan-700">
          <Bot className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">Contentkosh AI</h1>
          <p className="truncate text-xs text-slate-600 sm:text-sm">Ask questions from your enrolled course content.</p>
        </div>
      </header>

      {!hasCourses ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center">
          <div>
            <Sparkles className="mx-auto h-9 w-9 text-slate-400" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">No enrolled courses found</h2>
            <p className="mt-1 text-sm text-slate-500">Enroll in an active batch to use Contentkosh AI.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-1 py-5 sm:px-3">
            {loadingChats ? (
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-cyan-600" />
              </div>
            ) : chats.length === 0 ? (
              <div className="flex h-full items-center justify-center text-center">
                <div>
                  <Sparkles className="mx-auto h-9 w-9 text-cyan-600" />
                  <h2 className="mt-3 text-base font-semibold text-slate-900">Start with a question</h2>
                  <p className="mt-1 max-w-md text-sm text-slate-500">
                    Ask about uploaded PDF content from your enrolled courses.
                  </p>
                </div>
              </div>
            ) : (
              chats.map((chat) => (
                <div key={chat.id} className="space-y-5">
                  <article className="group flex items-center justify-end gap-2">
                    {chat.status !== 'PENDING' ? (
                      <button
                        onClick={() => handleDeleteChat(chat.id)}
                        className="shrink-0 text-slate-400 opacity-0 transition hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100"
                        title="Delete this chat"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                    <div className="max-w-[85%] rounded-3xl bg-slate-100 px-4 py-2.5 text-sm text-slate-900 sm:max-w-[75%]">
                      <p className="whitespace-pre-wrap break-words leading-6">{chat.userMessage}</p>
                    </div>
                  </article>

                  <article className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0 rounded-full border border-cyan-100 bg-cyan-50 p-1.5 text-cyan-700">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 text-sm text-slate-800">
                      {chat.status === 'PENDING' ? (
                        <div className="inline-flex items-center gap-2 py-1.5 text-slate-500">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Thinking...
                        </div>
                      ) : chat.status === 'FAILED' ? (
                        <div className="inline-flex max-w-full items-start gap-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-red-700">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <p className="whitespace-pre-wrap leading-6">
                            {chat.errorMessage || 'Contentkosh AI could not answer right now'}
                          </p>
                        </div>
                      ) : (
                        <>
                          <p className="whitespace-pre-wrap break-words leading-6">
                            {chat.assistantResponse || 'No answer was returned.'}
                          </p>
                          {getSourceLabel(chat) ? (
                            <p className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600">
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{getSourceLabel(chat)}</span>
                            </p>
                          ) : null}
                        </>
                      )}
                    </div>
                  </article>
                </div>
              ))
            )}

            {submitting ? (
              <div className="flex items-center gap-2 pl-10 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Sending...
              </div>
            ) : null}
            <div ref={messagesEndRef} />
          </div>

          {error ? (
            <div className="shrink-0 rounded-xl border border-red-100 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>
          ) : null}

          <form onSubmit={handleSubmit} className="shrink-0 bg-white pt-3">
            <div className="flex items-end gap-2 rounded-3xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-cyan-500">
              <Textarea
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Ask a question..."
                maxLength={1000}
                rows={1}
                className="max-h-40 min-h-10 flex-1 resize-none border-0 bg-transparent px-3 py-2 shadow-none focus-visible:ring-0"
                disabled={sending}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              {pendingChatId !== undefined ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCancel}
                  className="h-10 shrink-0 rounded-full border-slate-300 px-3 text-slate-700 hover:bg-slate-100"
                  title="Cancel question"
                >
                  <X className="h-4 w-4" />
                </Button>
              ) : null}
              <Button
                type="submit"
                disabled={sending || !query.trim()}
                className="h-10 w-10 shrink-0 rounded-full bg-cyan-600 p-0 text-white hover:bg-cyan-700"
                title="Send"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
