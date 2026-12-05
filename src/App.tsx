import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  FolderGit2,
  Menu,
  Moon,
  MoreVertical,
  PanelLeftOpen,
  Pin,
  PinOff,
  Search,
  Share2,
  ShieldAlert,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import type {
  AppSettings,
  AttachmentItem,
  ChatMessage,
  Conversation,
  OrbState,
  ServerHealth,
} from './types/chat';
import {
  clearAllStoredConversations,
  loadConversations,
  loadSettings,
  saveConversations,
  saveSettings,
} from './services/storageService';
import {
  classifyConversationAsProject,
  fetchServerHealth,
  streamChatWithHawx,
  uploadFilesToServer,
} from './services/apiService';
import { speakText, stopSpeaking } from './services/ttsService';
import { getSpeechCodeForLanguage } from './utils/languages';
import { detectProjectLocally, generateConversationTitle } from './utils/projectDetector';
import { Sidebar } from './components/sidebar/Sidebar';
import { WelcomeScreen } from './components/chat/WelcomeScreen';
import { MessageBubble } from './components/chat/MessageBubble';
import { ChatInput } from './components/chat/ChatInput';
import { FindInChatBar } from './components/chat/FindInChatBar';
import { HawxOrb } from './components/orb/HawxOrb';
import { VoiceModeOverlay } from './components/voice/VoiceModeOverlay';
import { CameraModal } from './components/camera/CameraModal';
import { ShareModal } from './components/share/ShareModal';
import { SettingsModal } from './components/settings/SettingsModal';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { SharedConversationView } from './components/share/SharedConversationView';
import './App.css';

function createEmptyConversation(messages: ChatMessage[] = []): Conversation {
  const now = Date.now();
  const firstUser = messages.find((m) => m.role === 'user');
  const title = firstUser
    ? generateConversationTitle(
        firstUser.content,
        firstUser.attachments?.map((a) => a.name)
      )
    : 'New Chat';

  return {
    id: uuidv4(),
    title,
    messages,
    createdAt: now,
    updatedAt: now,
    pinned: false,
    saved: false,
    isProject: detectProjectLocally(messages),
  };
}

export function App() {
  // Handle /share/:id route cleanly
  const [shareRouteId, setShareRouteId] = useState<string | null>(() => {
    const match = window.location.pathname.match(/^\/share\/([a-zA-Z0-9_-]+)$/);
    return match ? match[1] : null;
  });

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);

  // Temporary chat lives strictly in memory (never written to localStorage)
  const [temporaryMode, setTemporaryMode] = useState(false);
  const [tempMessages, setTempMessages] = useState<ChatMessage[]>([]);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 860 : true
  );
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);

  const [inputText, setInputText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Voice typing & TTS state
  const [isVoiceTyping, setIsVoiceTyping] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);

  // Modals & menus
  const [cameraOpen, setCameraOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [clearAllConfirmOpen, setClearAllConfirmOpen] = useState(false);

  // Find in chat
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findIndex, setFindIndex] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const voiceTypingRecRef = useRef<any>(null);

  // Keep DOM theme synced
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    saveSettings(settings);
  }, [settings]);

  // Persist non-temporary conversations
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  // Check backend health
  useEffect(() => {
    fetchServerHealth()
      .then((h) => setServerHealth(h))
      .catch(() => setServerHealth(null));
  }, []);

  const activeConversation = useMemo(
    () =>
      temporaryMode
        ? null
        : conversations.find((c) => c.id === activeConversationId) ?? null,
    [temporaryMode, conversations, activeConversationId]
  );

  const currentMessages = temporaryMode
    ? tempMessages
    : activeConversation?.messages ?? [];

  // Auto-scroll to bottom when messages update
  useEffect(() => {
    if (!findOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [currentMessages.length, streamingMessageId, findOpen]);

  // Find-in-chat matching message IDs
  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [];
    return currentMessages
      .filter((m) => m.content.toLowerCase().includes(q))
      .map((m) => m.id);
  }, [currentMessages, findQuery]);

  useEffect(() => {
    setFindIndex(0);
  }, [findQuery, activeConversationId, temporaryMode]);

  useEffect(() => {
    if (!findOpen || findMatches.length === 0) return;
    const targetId = findMatches[findIndex];
    if (targetId) {
      document
        .getElementById(`hawx-msg-${targetId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [findOpen, findMatches, findIndex]);

  const activeOrbState: OrbState = useMemo(() => {
    if (isGenerating) return 'thinking';
    if (isVoiceTyping) return 'listening';
    if (speakingMessageId) return 'speaking';
    return 'idle';
  }, [isGenerating, isVoiceTyping, speakingMessageId]);

  const handleStopGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsGenerating(false);
    setStreamingMessageId(null);
  }, []);

  const handleNewChat = useCallback(() => {
    handleStopGeneration();
    stopSpeaking();
    setSpeakingMessageId(null);
    setTemporaryMode(false);
    setTempMessages([]);
    setActiveConversationId(null);
    setPendingAttachments([]);
    setErrorBanner(null);
    setFindOpen(false);
    setFindQuery('');
  }, [handleStopGeneration]);

  const handleStartTemporaryChat = useCallback(() => {
    handleStopGeneration();
    stopSpeaking();
    setSpeakingMessageId(null);
    setTemporaryMode(true);
    setTempMessages([]);
    setActiveConversationId(null);
    setPendingAttachments([]);
    setErrorBanner(null);
    setFindOpen(false);
  }, [handleStopGeneration]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      handleStopGeneration();
      stopSpeaking();
      setSpeakingMessageId(null);
      setTemporaryMode(false);
      setTempMessages([]);
      setActiveConversationId(id);
      setPendingAttachments([]);
      setErrorBanner(null);
      setFindOpen(false);
      setFindQuery('');
      if (window.innerWidth <= 860) {
        setSidebarOpen(false);
      }
    },
    [handleStopGeneration]
  );

  const handleFilesSelected = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setErrorBanner(null);
    setIsUploading(true);
    try {
      const processed = await uploadFilesToServer(files);
      setPendingAttachments((prev) => [...prev, ...processed]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to upload file(s).');
    } finally {
      setIsUploading(false);
    }
  }, []);

  const runAssistantTurn = useCallback(
    async (params: {
      historyBeforeAssistant: ChatMessage[];
      targetConvId: string | null;
      isTemp: boolean;
      voiceMode?: boolean;
      externalSignal?: AbortSignal;
    }): Promise<string> => {
      const assistantMsgId = uuidv4();
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
      };

      const appendPlaceholder = (msgs: ChatMessage[]) => [...msgs, assistantPlaceholder];

      if (params.isTemp) {
        setTempMessages(appendPlaceholder(params.historyBeforeAssistant));
      } else if (params.targetConvId) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === params.targetConvId
              ? {
                  ...c,
                  messages: appendPlaceholder(params.historyBeforeAssistant),
                  updatedAt: Date.now(),
                }
              : c
          )
        );
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (params.externalSignal) {
        params.externalSignal.addEventListener('abort', () => controller.abort(), {
          once: true,
        });
      }

      setIsGenerating(true);
      setStreamingMessageId(assistantMsgId);
      setErrorBanner(null);

      let latestText = '';
      let latestGrounding: ChatMessage['grounding'];

      const updateAssistantMsg = (patch: Partial<ChatMessage>) => {
        if (params.isTemp) {
          setTempMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, ...patch } : m))
          );
        } else if (params.targetConvId) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === params.targetConvId
                ? {
                    ...c,
                    updatedAt: Date.now(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, ...patch } : m
                    ),
                  }
                : c
            )
          );
        }
      };

      try {
        const result = await streamChatWithHawx({
          messages: params.historyBeforeAssistant,
          language: settings.language,
          temporary: params.isTemp,
          voiceMode: params.voiceMode,
          enableWebSearch: settings.webSearchEnabled,
          provider: settings.provider,
          signal: controller.signal,
          onChunk: (delta) => {
            latestText += delta;
            updateAssistantMsg({ content: latestText });
          },
          onGrounding: (g) => {
            latestGrounding = g;
            updateAssistantMsg({ grounding: g });
          },
        });

        const finalText = result.fullText || latestText;
        updateAssistantMsg({
          content: finalText || 'No response was returned by Gemini.',
          grounding: result.grounding.searched ? result.grounding : latestGrounding,
        });

        // Smart project auto-detection for persistent conversations
        if (!params.isTemp && params.targetConvId) {
          const updatedMsgs: ChatMessage[] = [
            ...params.historyBeforeAssistant,
            {
              ...assistantPlaceholder,
              content: finalText,
            },
          ];
          const localProject = detectProjectLocally(updatedMsgs);
          if (localProject) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === params.targetConvId && !c.projectManualOverride
                  ? { ...c, isProject: true }
                  : c
              )
            );
          } else if (updatedMsgs.length <= 4) {
            classifyConversationAsProject(updatedMsgs, settings.provider).then((isProj) => {
              if (!isProj) return;
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === params.targetConvId && !c.projectManualOverride
                    ? { ...c, isProject: true }
                    : c
                )
              );
            });
          }
        }

        return finalText;
      } catch (err) {
        if (controller.signal.aborted) {
          if (!latestText) {
            updateAssistantMsg({ content: '_Generation stopped._' });
          }
          return latestText;
        }
        const msg = err instanceof Error ? err.message : 'Failed to communicate with HAWX.';
        updateAssistantMsg({
          content: `**Error:** ${msg}`,
          isError: true,
        });
        setErrorBanner(msg);
        throw err;
      } finally {
        setIsGenerating(false);
        setStreamingMessageId(null);
        abortControllerRef.current = null;
      }
    },
    [settings.language, settings.provider, settings.webSearchEnabled]
  );

  const sendMessage = useCallback(
    async (overrideText?: string, overrideAttachments?: AttachmentItem[]) => {
      const text = (overrideText ?? inputText).trim();
      const atts = overrideAttachments ?? pendingAttachments;
      if ((!text && atts.length === 0) || isGenerating || isUploading) return;

      if (isVoiceTyping) {
        try {
          voiceTypingRecRef.current?.stop();
        } catch {
          // ignore
        }
        setIsVoiceTyping(false);
      }

      const userMsg: ChatMessage = {
        id: uuidv4(),
        role: 'user',
        content: text || (atts.length > 0 ? 'Please analyze the attached file(s).' : ''),
        timestamp: Date.now(),
        attachments: atts.length > 0 ? atts : undefined,
      };

      if (!overrideText) setInputText('');
      if (!overrideAttachments) setPendingAttachments([]);

      if (temporaryMode) {
        const nextHistory = [...tempMessages, userMsg];
        setTempMessages(nextHistory);
        await runAssistantTurn({
          historyBeforeAssistant: nextHistory,
          targetConvId: null,
          isTemp: true,
        }).catch(() => {});
        return;
      }

      let targetId = activeConversationId;
      let nextHistory: ChatMessage[] = [];

      if (!targetId) {
        const created = createEmptyConversation([userMsg]);
        targetId = created.id;
        nextHistory = created.messages;
        setConversations((prev) => [created, ...prev]);
        setActiveConversationId(targetId);
      } else {
        const existing = conversations.find((c) => c.id === targetId);
        nextHistory = [...(existing?.messages ?? []), userMsg];
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetId
              ? {
                  ...c,
                  title:
                    c.messages.length === 0
                      ? generateConversationTitle(
                          userMsg.content,
                          userMsg.attachments?.map((a) => a.name)
                        )
                      : c.title,
                  messages: nextHistory,
                  updatedAt: Date.now(),
                }
              : c
          )
        );
      }

      await runAssistantTurn({
        historyBeforeAssistant: nextHistory,
        targetConvId: targetId,
        isTemp: false,
      }).catch(() => {});
    },
    [
      activeConversationId,
      conversations,
      inputText,
      isGenerating,
      isUploading,
      isVoiceTyping,
      pendingAttachments,
      runAssistantTurn,
      tempMessages,
      temporaryMode,
    ]
  );

  const handleRegenerate = useCallback(async () => {
    if (isGenerating || currentMessages.length === 0) return;
    const last = currentMessages[currentMessages.length - 1];
    const historyWithoutLast =
      last.role === 'assistant' ? currentMessages.slice(0, -1) : currentMessages;
    if (historyWithoutLast.length === 0) return;

    await runAssistantTurn({
      historyBeforeAssistant: historyWithoutLast,
      targetConvId: activeConversationId,
      isTemp: temporaryMode,
    }).catch(() => {});
  }, [activeConversationId, currentMessages, isGenerating, runAssistantTurn, temporaryMode]);

  const handleVoiceTurnFromOverlay = useCallback(
    async (transcript: string, signal: AbortSignal): Promise<string> => {
      const userMsg: ChatMessage = {
        id: uuidv4(),
        role: 'user',
        content: transcript,
        timestamp: Date.now(),
      };

      if (temporaryMode) {
        const nextHistory = [...tempMessages, userMsg];
        setTempMessages(nextHistory);
        return runAssistantTurn({
          historyBeforeAssistant: nextHistory,
          targetConvId: null,
          isTemp: true,
          voiceMode: true,
          externalSignal: signal,
        });
      }

      let targetId = activeConversationId;
      let nextHistory: ChatMessage[] = [];
      if (!targetId) {
        const created = createEmptyConversation([userMsg]);
        targetId = created.id;
        nextHistory = created.messages;
        setConversations((prev) => [created, ...prev]);
        setActiveConversationId(targetId);
      } else {
        const existing = conversations.find((c) => c.id === targetId);
        nextHistory = [...(existing?.messages ?? []), userMsg];
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetId
              ? {
                  ...c,
                  title:
                    c.messages.length === 0
                      ? generateConversationTitle(userMsg.content)
                      : c.title,
                  messages: nextHistory,
                  updatedAt: Date.now(),
                }
              : c
          )
        );
      }

      return runAssistantTurn({
        historyBeforeAssistant: nextHistory,
        targetConvId: targetId,
        isTemp: false,
        voiceMode: true,
        externalSignal: signal,
      });
    },
    [activeConversationId, conversations, runAssistantTurn, tempMessages, temporaryMode]
  );

  // Normal Microphone Voice Typing (speech-to-text into editable input box)
  const handleToggleVoiceTyping = useCallback(() => {
    if (isVoiceTyping) {
      try {
        voiceTypingRecRef.current?.stop();
      } catch {
        // ignore
      }
      setIsVoiceTyping(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorBanner(
        'Voice typing (Web SpeechRecognition API) is not supported in this browser. Try Chrome, Edge, or Safari.'
      );
      return;
    }

    setErrorBanner(null);
    const rec = new SpeechRec();
    rec.lang = getSpeechCodeForLanguage(settings.language, settings.speechLang);
    rec.interimResults = true;
    rec.continuous = true;

    const baseInput = inputText ? `${inputText.trimEnd()} ` : '';
    let finalized = '';

    rec.onstart = () => setIsVoiceTyping(true);
    rec.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const txt = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) {
          finalized += `${txt} `;
        } else {
          interim += txt;
        }
      }
      setInputText((baseInput + finalized + interim).trimStart());
    };
    rec.onerror = (event: any) => {
      setIsVoiceTyping(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setErrorBanner(
          'Microphone access was denied. Please enable microphone permission to use voice typing.'
        );
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setErrorBanner(`Voice typing error: ${event.error}`);
      }
    };
    rec.onend = () => {
      setIsVoiceTyping(false);
    };

    voiceTypingRecRef.current = rec;
    try {
      rec.start();
    } catch {
      setIsVoiceTyping(false);
      setErrorBanner('Could not start voice typing. Please check microphone permissions.');
    }
  }, [inputText, isVoiceTyping, settings.language, settings.speechLang]);

  const handleToggleSpeakMessage = useCallback(
    (msg: ChatMessage) => {
      if (speakingMessageId === msg.id) {
        stopSpeaking();
        setSpeakingMessageId(null);
        return;
      }

      setSpeakingMessageId(msg.id);
      speakText({
        text: msg.content,
        lang: getSpeechCodeForLanguage(settings.language, settings.speechLang),
        voiceURI: settings.ttsVoiceURI,
        rate: settings.ttsRate,
        onEnd: () => setSpeakingMessageId(null),
        onError: (errMsg) => {
          setSpeakingMessageId(null);
          setErrorBanner(errMsg);
        },
      });
    },
    [settings.language, settings.speechLang, settings.ttsRate, settings.ttsVoiceURI, speakingMessageId]
  );

  // Conversation status toggles
  const handleTogglePin = useCallback((id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
    );
  }, []);

  const handleToggleSave = useCallback((id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, saved: !c.saved } : c))
    );
  }, []);

  const handleToggleProject = useCallback((id: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, isProject: !c.isProject, projectManualOverride: true }
          : c
      )
    );
  }, []);

  const handleConfirmDelete = useCallback(() => {
    if (!deleteTarget) return;
    const deletedId = deleteTarget.id;
    setConversations((prev) => prev.filter((c) => c.id !== deletedId));
    if (activeConversationId === deletedId) {
      setActiveConversationId(null);
      setFindOpen(false);
    }
    setDeleteTarget(null);
  }, [activeConversationId, deleteTarget]);

  const handleConfirmClearAllChats = useCallback(() => {
    clearAllStoredConversations();
    setConversations([]);
    setActiveConversationId(null);
    setClearAllConfirmOpen(false);
  }, []);

  const handleSelectSuggestion = useCallback(
    (prompt: string, action?: 'attach-doc' | 'attach-image' | 'send') => {
      if (action === 'attach-doc' || action === 'attach-image') {
        setInputText(prompt);
        fileInputRef.current?.click();
        return;
      }
      sendMessage(prompt, []);
    },
    [sendMessage]
  );

  // Drag & drop files directly onto chat workspace
  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleFilesSelected(e.dataTransfer.files);
      }
    },
    [handleFilesSelected]
  );

  if (shareRouteId) {
    return (
      <SharedConversationView
        shareId={shareRouteId}
        theme={settings.theme}
        onGoHome={() => {
          window.history.pushState({}, '', '/');
          setShareRouteId(null);
        }}
      />
    );
  }

  const lastAssistantId = [...currentMessages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <div
      className="hawx-shell"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      onClick={() => headerMenuOpen && setHeaderMenuOpen(false)}
    >
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        temporaryMode={temporaryMode}
        serverHealth={serverHealth}
        onNewChat={handleNewChat}
        onStartTemporaryChat={handleStartTemporaryChat}
        onSelectConversation={handleSelectConversation}
        onTogglePin={handleTogglePin}
        onToggleSave={handleToggleSave}
        onToggleProject={handleToggleProject}
        onRequestDelete={(conv) => setDeleteTarget(conv)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="hawx-main">
        {/* Top App Bar */}
        <header className="hawx-header">
          <div className="hawx-header-left">
            {!sidebarOpen && (
              <button
                type="button"
                className="hawx-header-icon-btn"
                onClick={() => setSidebarOpen(true)}
                title="Open sidebar"
                aria-label="Open sidebar"
              >
                <PanelLeftOpen size={19} className="desktop-only-icon" />
                <Menu size={19} className="mobile-only-icon" />
              </button>
            )}

            {currentMessages.length > 0 && (
              <div className="hawx-header-orb-title">
                <HawxOrb state={activeOrbState} size="xs" theme={settings.theme} />
                <div className="hawx-header-title-stack">
                  <span className="hawx-header-chat-title">
                    {temporaryMode
                      ? 'Temporary Chat'
                      : activeConversation?.title || 'HAWX Chat'}
                  </span>
                  <div className="hawx-header-badges">
                    {temporaryMode && (
                      <span className="hawx-badge warn">
                        <ShieldAlert size={11} /> Not saved locally
                      </span>
                    )}
                    {activeConversation?.pinned && (
                      <span className="hawx-badge">
                        <Pin size={11} /> Pinned
                      </span>
                    )}
                    {activeConversation?.saved && (
                      <span className="hawx-badge">
                        <Bookmark size={11} /> Saved
                      </span>
                    )}
                    {activeConversation?.isProject && (
                      <span className="hawx-badge">
                        <FolderGit2 size={11} /> Project
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {currentMessages.length === 0 && (
              <div className="hawx-header-brand-text">
                <span>HAWX</span>
                {temporaryMode && (
                  <span className="hawx-badge warn">
                    <ShieldAlert size={11} /> Temporary Chat
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="hawx-header-right">
            <button
              type="button"
              className={`hawx-header-pill-btn ${temporaryMode ? 'active-warn' : ''}`}
              onClick={temporaryMode ? handleNewChat : handleStartTemporaryChat}
              title={
                temporaryMode
                  ? 'Exit Temporary Chat'
                  : 'Switch to Temporary Chat (messages are not persisted locally)'
              }
            >
              <ShieldAlert size={15} />
              <span className="hawx-hide-sm">
                {temporaryMode ? 'Exit Temp' : 'Temp Chat'}
              </span>
            </button>

            <button
              type="button"
              className="hawx-header-icon-btn"
              onClick={() =>
                setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))
              }
              title={`Switch to ${settings.theme === 'dark' ? 'Light' : 'Dark'} Mode`}
              aria-label="Toggle theme"
            >
              {settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {currentMessages.length > 0 && (
              <>
                <button
                  type="button"
                  className={`hawx-header-icon-btn ${findOpen ? 'active' : ''}`}
                  onClick={() => setFindOpen((v) => !v)}
                  title="Find in chat"
                  aria-label="Find in chat"
                >
                  <Search size={18} />
                </button>

                <button
                  type="button"
                  className="hawx-header-icon-btn"
                  onClick={() => setShareOpen(true)}
                  title="Share conversation"
                  aria-label="Share conversation"
                >
                  <Share2 size={18} />
                </button>

                <div
                  className="hawx-header-menu-wrap"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="hawx-header-icon-btn"
                    onClick={() => setHeaderMenuOpen((v) => !v)}
                    title="Conversation actions"
                    aria-label="Conversation menu"
                  >
                    <MoreVertical size={18} />
                  </button>

                  {headerMenuOpen && (
                    <div className="hawx-header-dropdown">
                      <button
                        type="button"
                        onClick={() => {
                          setFindOpen(true);
                          setHeaderMenuOpen(false);
                        }}
                      >
                        <Search size={14} />
                        <span>Find in Chat</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShareOpen(true);
                          setHeaderMenuOpen(false);
                        }}
                      >
                        <Share2 size={14} />
                        <span>Share Chat</span>
                      </button>

                      {!temporaryMode && activeConversation && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              handleTogglePin(activeConversation.id);
                              setHeaderMenuOpen(false);
                            }}
                          >
                            {activeConversation.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                            <span>{activeConversation.pinned ? 'Unpin Chat' : 'Pin Chat'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              handleToggleSave(activeConversation.id);
                              setHeaderMenuOpen(false);
                            }}
                          >
                            {activeConversation.saved ? (
                              <BookmarkCheck size={14} />
                            ) : (
                              <Bookmark size={14} />
                            )}
                            <span>
                              {activeConversation.saved ? 'Remove from Saved' : 'Save Chat'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              handleToggleProject(activeConversation.id);
                              setHeaderMenuOpen(false);
                            }}
                          >
                            <FolderGit2 size={14} />
                            <span>
                              {activeConversation.isProject
                                ? 'Remove from Projects'
                                : 'Mark as Project'}
                            </span>
                          </button>

                          <div className="hawx-dropdown-divider" />

                          <button
                            type="button"
                            className="danger"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setDeleteTarget(activeConversation);
                            }}
                          >
                            <Trash2 size={14} />
                            <span>Delete Chat</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </header>

        {/* Find in Chat Search Bar */}
        {findOpen && (
          <FindInChatBar
            query={findQuery}
            totalMatches={findMatches.length}
            currentMatchIndex={findIndex}
            onChangeQuery={setFindQuery}
            onPrev={() =>
              setFindIndex((i) => (findMatches.length ? (i - 1 + findMatches.length) % findMatches.length : 0))
            }
            onNext={() =>
              setFindIndex((i) => (findMatches.length ? (i + 1) % findMatches.length : 0))
            }
            onClose={() => {
              setFindOpen(false);
              setFindQuery('');
            }}
          />
        )}

        {/* Temporary Chat Privacy Info Banner */}
        {temporaryMode && (
          <div className="hawx-temp-banner">
            <ShieldAlert size={15} />
            <span>
              <strong>Temporary Chat:</strong> Not saved to Chat History, Saved Chats, Projects, or
              browser storage. Messages are still processed by Google Gemini to reply.
            </span>
          </div>
        )}

        {/* Error Toast / Banner */}
        {errorBanner && (
          <div className="hawx-error-banner" role="alert">
            <span>{errorBanner}</span>
            <button type="button" onClick={() => setErrorBanner(null)} aria-label="Dismiss error">
              <X size={15} />
            </button>
          </div>
        )}

        {/* Chat Viewport or Welcome Screen */}
        <div className="hawx-chat-scroll">
          {currentMessages.length === 0 ? (
            <WelcomeScreen
              orbState={activeOrbState}
              theme={settings.theme}
              temporaryMode={temporaryMode}
              onSelectSuggestion={handleSelectSuggestion}
            />
          ) : (
            <div className="hawx-messages-list">
              {currentMessages.map((msg) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isStreaming={msg.id === streamingMessageId}
                  isLatestAssistant={msg.id === lastAssistantId}
                  isSpeakingThisMessage={speakingMessageId === msg.id}
                  findQuery={findOpen ? findQuery : ''}
                  isActiveFindMatch={
                    findOpen && findMatches.length > 0 && findMatches[findIndex] === msg.id
                  }
                  onCopy={(txt) => navigator.clipboard?.writeText(txt).catch(() => {})}
                  onRegenerate={handleRegenerate}
                  onToggleSpeak={handleToggleSpeakMessage}
                />
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Input Area */}
        <ChatInput
          value={inputText}
          onChange={setInputText}
          attachments={pendingAttachments}
          onRemoveAttachment={(id) =>
            setPendingAttachments((prev) => prev.filter((a) => a.id !== id))
          }
          onSelectFiles={handleFilesSelected}
          onOpenCamera={() => setCameraOpen(true)}
          onSend={() => sendMessage()}
          onStopGeneration={handleStopGeneration}
          isGenerating={isGenerating}
          isUploading={isUploading}
          isVoiceTyping={isVoiceTyping}
          onToggleVoiceTyping={handleToggleVoiceTyping}
          onStartVoiceMode={() => {
            stopSpeaking();
            setSpeakingMessageId(null);
            setVoiceModeOpen(true);
          }}
          fileInputRef={fileInputRef}
        />
      </main>

      {/* Dedicated Full Voice Conversation Overlay */}
      <VoiceModeOverlay
        isOpen={voiceModeOpen}
        settings={settings}
        onSendVoiceTurn={handleVoiceTurnFromOverlay}
        onExit={() => setVoiceModeOpen(false)}
      />

      {/* Camera Capture Modal */}
      <CameraModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptureFile={(file) => handleFilesSelected([file])}
      />

      {/* Share Chat Modal */}
      <ShareModal
        isOpen={shareOpen}
        title={temporaryMode ? 'Temporary Chat' : activeConversation?.title || 'HAWX Conversation'}
        messages={currentMessages}
        temporaryMode={temporaryMode}
        onClose={() => setShareOpen(false)}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        settings={settings}
        conversationCount={conversations.length}
        serverHealth={serverHealth}
        onUpdateSettings={setSettings}
        onRequestClearAllChats={() => setClearAllConfirmOpen(true)}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Delete Chat Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Conversation?"
        description={`Are you sure you want to permanently delete "${
          deleteTarget?.title || 'this conversation'
        }"? It will be removed from Chat History, Saved Chats, Projects, and Pinned Chats.`}
        confirmLabel="Delete Chat"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Clear All Chats Confirmation */}
      <ConfirmDialog
        isOpen={clearAllConfirmOpen}
        title="Clear All Conversations?"
        description="This will permanently delete every saved conversation from Chat History, Saved Chats, Projects, and Pinned Chats in this browser."
        confirmLabel="Clear All Chats"
        onConfirm={handleConfirmClearAllChats}
        onCancel={() => setClearAllConfirmOpen(false)}
      />
    </div>
  );
}

export default App;
