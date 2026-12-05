import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  FolderGit2,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation, ServerHealth } from '../../types/chat';
import './Sidebar.css';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  temporaryMode: boolean;
  serverHealth: ServerHealth | null;
  onNewChat: () => void;
  onStartTemporaryChat: () => void;
  onSelectConversation: (id: string) => void;
  onTogglePin: (id: string) => void;
  onToggleSave: (id: string) => void;
  onToggleProject: (id: string) => void;
  onRequestDelete: (conv: Conversation) => void;
  onOpenSettings: () => void;
}

interface ConversationItemProps {
  conv: Conversation;
  isActive: boolean;
  snippet?: string;
  sectionContext: 'history' | 'saved' | 'projects' | 'search';
  openMenuId: string | null;
  setOpenMenuId: (id: string | null) => void;
  onSelect: (id: string) => void;
  onTogglePin: (id: string) => void;
  onToggleSave: (id: string) => void;
  onToggleProject: (id: string) => void;
  onRequestDelete: (conv: Conversation) => void;
}

const ConversationRow: React.FC<ConversationItemProps> = ({
  conv,
  isActive,
  snippet,
  sectionContext,
  openMenuId,
  setOpenMenuId,
  onSelect,
  onTogglePin,
  onToggleSave,
  onToggleProject,
  onRequestDelete,
}) => {
  const menuKey = `${sectionContext}-${conv.id}`;
  const isMenuOpen = openMenuId === menuKey;

  return (
    <div className={`hawx-nav-item-wrap ${isActive ? 'active' : ''}`}>
      <button
        type="button"
        className="hawx-nav-item-btn"
        onClick={() => {
          setOpenMenuId(null);
          onSelect(conv.id);
        }}
        title={conv.title}
      >
        <span className="hawx-nav-item-icon">
          {conv.pinned ? (
            <Pin size={14} className="hawx-pin-icon" />
          ) : sectionContext === 'projects' ? (
            <FolderGit2 size={14} />
          ) : sectionContext === 'saved' ? (
            <Bookmark size={14} />
          ) : (
            <MessageSquare size={14} />
          )}
        </span>
        <span className="hawx-nav-item-text">
          <span className="hawx-nav-item-title">{conv.title}</span>
          {snippet && <span className="hawx-nav-item-snippet">{snippet}</span>}
        </span>
      </button>

      <button
        type="button"
        className="hawx-nav-dots-btn"
        onClick={(e) => {
          e.stopPropagation();
          setOpenMenuId(isMenuOpen ? null : menuKey);
        }}
        aria-label={`Options for ${conv.title}`}
        title="Conversation options"
      >
        <MoreHorizontal size={15} />
      </button>

      {isMenuOpen && (
        <div
          className="hawx-row-dropdown"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              onTogglePin(conv.id);
              setOpenMenuId(null);
            }}
          >
            {conv.pinned ? <PinOff size={14} /> : <Pin size={14} />}
            <span>{conv.pinned ? 'Unpin chat' : 'Pin chat'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleSave(conv.id);
              setOpenMenuId(null);
            }}
          >
            {conv.saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
            <span>{conv.saved ? 'Remove from Saved' : 'Save chat'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleProject(conv.id);
              setOpenMenuId(null);
            }}
          >
            <FolderGit2 size={14} />
            <span>{conv.isProject ? 'Remove from Projects' : 'Mark as Project'}</span>
          </button>

          <div className="hawx-dropdown-divider" />

          <button
            type="button"
            className="danger"
            onClick={() => {
              setOpenMenuId(null);
              onRequestDelete(conv);
            }}
          >
            <Trash2 size={14} />
            <span>Delete chat</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  conversations,
  activeConversationId,
  temporaryMode,
  serverHealth,
  onNewChat,
  onStartTemporaryChat,
  onSelectConversation,
  onTogglePin,
  onToggleSave,
  onToggleProject,
  onRequestDelete,
  onOpenSettings,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Chat History: Pinned chats always at top, then chronological newest first
  const historyList = useMemo(() => {
    const pinned = conversations
      .filter((c) => c.pinned)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const unpinned = conversations
      .filter((c) => !c.pinned)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return [...pinned, ...unpinned];
  }, [conversations]);

  // Separate Saved Chats section (unique entries)
  const savedList = useMemo(
    () =>
      conversations
        .filter((c) => c.saved)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [conversations]
  );

  // Separate Projects section
  const projectList = useMemo(
    () =>
      conversations
        .filter((c) => c.isProject)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [conversations]
  );

  // Search Chats across title, user messages, and HAWX responses
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ conv: Conversation; snippet: string }> = [];
    for (const conv of conversations) {
      if (conv.title.toLowerCase().includes(q)) {
        results.push({ conv, snippet: 'Matched in title' });
        continue;
      }
      const matchedMsg = conv.messages.find((m) =>
        m.content.toLowerCase().includes(q)
      );
      if (matchedMsg) {
        const idx = matchedMsg.content.toLowerCase().indexOf(q);
        const start = Math.max(0, idx - 22);
        const excerpt = matchedMsg.content.slice(start, idx + 48).replace(/\n/g, ' ');
        results.push({
          conv,
          snippet: `${matchedMsg.role === 'user' ? 'You' : 'HAWX'}: ...${excerpt}...`,
        });
      }
    }
    return results.sort((a, b) => b.conv.updatedAt - a.conv.updatedAt);
  }, [conversations, searchQuery]);

  return (
    <>
      {isOpen && <div className="hawx-sidebar-backdrop" onClick={onClose} />}
      <aside
        className={`hawx-sidebar ${isOpen ? 'open' : 'collapsed'}`}
        onClick={() => openMenuId && setOpenMenuId(null)}
        aria-label="HAWX Navigation Sidebar"
      >
        {/* Top Branding & Collapse */}
        <div className="hawx-sidebar-top">
          <div className="hawx-sidebar-brand">
            <div className="hawx-sidebar-logo" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="24" height="24">
                <defs>
                  <linearGradient id="sideHawkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#67e8f9" />
                    <stop offset="50%" stopColor="#818cf8" />
                    <stop offset="100%" stopColor="#f472b6" />
                  </linearGradient>
                </defs>
                <circle cx="32" cy="32" r="30" fill="rgba(103,232,249,0.12)" stroke="url(#sideHawkGrad)" strokeWidth="2.5" />
                <path
                  d="M32 13 C35 14 36 18 38 20 C45 18 51 14 56 12 L52 19 L55 21 L49 25 L52 28 L45 31 L47 34 L40 36 L38 49 L34 47 L32 53 L30 47 L26 49 L24 36 L17 34 L19 31 L12 28 L15 25 L9 21 L12 19 L8 12 C13 14 19 18 26 20 C28 18 29 14 32 13 Z"
                  fill="url(#sideHawkGrad)"
                />
              </svg>
            </div>
            <span className="hawx-sidebar-name">HAWX</span>
          </div>
          <button
            type="button"
            className="hawx-sidebar-close-btn"
            onClick={onClose}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose size={18} />
          </button>
        </div>

        {/* Section 1: New Chat & Temporary Chat */}
        <div className="hawx-sidebar-actions">
          <button type="button" className="hawx-new-chat-btn" onClick={onNewChat}>
            <Plus size={16} />
            <span>New Chat</span>
          </button>
          <button
            type="button"
            className={`hawx-temp-chat-btn ${temporaryMode ? 'active' : ''}`}
            onClick={onStartTemporaryChat}
            title="Start a Temporary Chat (not saved to local history)"
          >
            <ShieldAlert size={16} />
          </button>
        </div>

        {/* Section 2: Search Chats */}
        <div className="hawx-sidebar-search">
          <Search size={14} className="hawx-search-icon" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Chats..."
            className="hawx-search-input"
            aria-label="Search Chats"
          />
          {searchQuery && (
            <button
              type="button"
              className="hawx-search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Scrollable Separate Navigation Sections */}
        <div className="hawx-sidebar-scroll">
          {searchQuery.trim() ? (
            <section className="hawx-nav-section">
              <div className="hawx-nav-section-header">
                <span>Search Results ({searchResults.length})</span>
              </div>
              {searchResults.length === 0 ? (
                <div className="hawx-nav-empty">No matching conversations found.</div>
              ) : (
                searchResults.map(({ conv, snippet }) => (
                  <ConversationRow
                    key={`search-${conv.id}`}
                    conv={conv}
                    snippet={snippet}
                    isActive={!temporaryMode && activeConversationId === conv.id}
                    sectionContext="search"
                    openMenuId={openMenuId}
                    setOpenMenuId={setOpenMenuId}
                    onSelect={onSelectConversation}
                    onTogglePin={onTogglePin}
                    onToggleSave={onToggleSave}
                    onToggleProject={onToggleProject}
                    onRequestDelete={onRequestDelete}
                  />
                ))
              )}
            </section>
          ) : (
            <>
              {/* Section 3: Chat History */}
              <section className="hawx-nav-section">
                <div className="hawx-nav-section-header">
                  <span>Chat History</span>
                  <span className="hawx-section-count">{historyList.length}</span>
                </div>
                {historyList.length === 0 ? (
                  <div className="hawx-nav-empty">No chats yet. Ask HAWX anything!</div>
                ) : (
                  historyList.map((conv) => (
                    <ConversationRow
                      key={`history-${conv.id}`}
                      conv={conv}
                      isActive={!temporaryMode && activeConversationId === conv.id}
                      sectionContext="history"
                      openMenuId={openMenuId}
                      setOpenMenuId={setOpenMenuId}
                      onSelect={onSelectConversation}
                      onTogglePin={onTogglePin}
                      onToggleSave={onToggleSave}
                      onToggleProject={onToggleProject}
                      onRequestDelete={onRequestDelete}
                    />
                  ))
                )}
              </section>

              {/* Section 4: Saved Chats */}
              <section className="hawx-nav-section">
                <div className="hawx-nav-section-header">
                  <span>Saved Chats</span>
                  <span className="hawx-section-count">{savedList.length}</span>
                </div>
                {savedList.length === 0 ? (
                  <div className="hawx-nav-empty">
                    Bookmark any conversation from its menu to keep it here.
                  </div>
                ) : (
                  savedList.map((conv) => (
                    <ConversationRow
                      key={`saved-${conv.id}`}
                      conv={conv}
                      isActive={!temporaryMode && activeConversationId === conv.id}
                      sectionContext="saved"
                      openMenuId={openMenuId}
                      setOpenMenuId={setOpenMenuId}
                      onSelect={onSelectConversation}
                      onTogglePin={onTogglePin}
                      onToggleSave={onToggleSave}
                      onToggleProject={onToggleProject}
                      onRequestDelete={onRequestDelete}
                    />
                  ))
                )}
              </section>

              {/* Section 5: Projects */}
              <section className="hawx-nav-section">
                <div className="hawx-nav-section-header">
                  <span>Projects</span>
                  <span className="hawx-section-count">{projectList.length}</span>
                </div>
                {projectList.length === 0 ? (
                  <div className="hawx-nav-empty">
                    Software, web, and app build conversations appear here.
                  </div>
                ) : (
                  projectList.map((conv) => (
                    <ConversationRow
                      key={`projects-${conv.id}`}
                      conv={conv}
                      isActive={!temporaryMode && activeConversationId === conv.id}
                      sectionContext="projects"
                      openMenuId={openMenuId}
                      setOpenMenuId={setOpenMenuId}
                      onSelect={onSelectConversation}
                      onTogglePin={onTogglePin}
                      onToggleSave={onToggleSave}
                      onToggleProject={onToggleProject}
                      onRequestDelete={onRequestDelete}
                    />
                  ))
                )}
              </section>
            </>
          )}
        </div>

        {/* Section 6: Settings & Status */}
        <div className="hawx-sidebar-footer">
          <div className="hawx-api-status">
            <span
              className={`hawx-status-dot ${
                serverHealth?.aiConfigured ? 'online' : 'warn'
              }`}
            />
            <span>
              {serverHealth
                ? serverHealth.aiConfigured
                  ? `${serverHealth.activeProvider === 'groq' ? 'Groq' : 'Gemini'} Ready (${serverHealth.model})`
                  : 'AI API Key Missing'
                : 'Connecting to server...'}
            </span>
          </div>

          <button
            type="button"
            className="hawx-settings-nav-btn"
            onClick={onOpenSettings}
          >
            <Settings size={17} />
            <span>Settings</span>
          </button>
        </div>
      </aside>
    </>
  );
};
