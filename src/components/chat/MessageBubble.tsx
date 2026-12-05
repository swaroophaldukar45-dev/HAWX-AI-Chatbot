import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Presentation,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AttachmentItem, ChatMessage } from '../../types/chat';
import { MarkdownRenderer } from './MarkdownRenderer';
import './MessageBubble.css';

interface MessageBubbleProps {
  message: ChatMessage;
  isStreaming?: boolean;
  isLatestAssistant?: boolean;
  isSpeakingThisMessage?: boolean;
  findQuery?: string;
  isActiveFindMatch?: boolean;
  onCopy: (content: string) => void;
  onRegenerate?: () => void;
  onToggleSpeak?: (message: ChatMessage) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTimestamp(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function highlightPlainText(text: string, query: string, isActive: boolean): React.ReactNode {
  if (!query.trim()) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className={`hawx-find-mark ${isActive ? 'hawx-find-mark-active' : ''}`}>
        {part}
      </mark>
    ) : (
      part
    )
  );
}

const AttachmentChip: React.FC<{ att: AttachmentItem }> = ({ att }) => {
  if (att.kind === 'image' && att.previewUrl) {
    return (
      <div className="hawx-msg-image-card">
        <img src={att.previewUrl} alt={att.name} className="hawx-msg-image-preview" />
        <div className="hawx-msg-image-meta">
          <span>{att.name}</span>
          <span>{formatFileSize(att.size)}</span>
        </div>
      </div>
    );
  }

  const Icon =
    att.kind === 'spreadsheet'
      ? FileSpreadsheet
      : att.kind === 'presentation'
        ? Presentation
        : FileText;

  return (
    <div className="hawx-msg-file-chip">
      <Icon size={16} />
      <div className="hawx-msg-file-info">
        <span className="hawx-msg-file-name">{att.name}</span>
        <span className="hawx-msg-file-meta">
          {att.extension.toUpperCase()} • {formatFileSize(att.size)}
        </span>
      </div>
    </div>
  );
};

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isStreaming = false,
  isLatestAssistant = false,
  isSpeakingThisMessage = false,
  findQuery = '',
  isActiveFindMatch = false,
  onCopy,
  onRegenerate,
  onToggleSpeak,
}) => {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = () => {
    onCopy(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      id={`hawx-msg-${message.id}`}
      className={`hawx-msg-row ${isUser ? 'hawx-msg-row-user' : 'hawx-msg-row-assistant'} ${
        isActiveFindMatch ? 'hawx-msg-row-highlight' : ''
      }`}
    >
      {!isUser && (
        <div className="hawx-msg-avatar" aria-hidden="true">
          <div className={`hawx-mini-orb ${isStreaming ? 'hawx-mini-orb-thinking' : ''}`}>
            <svg viewBox="0 0 64 64" className="hawx-mini-orb-svg">
              <defs>
                <linearGradient id="miniHawkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#67e8f9" />
                  <stop offset="50%" stopColor="#818cf8" />
                  <stop offset="100%" stopColor="#f472b6" />
                </linearGradient>
              </defs>
              <path
                d="M32 11 C35 12 36 16 38 18 C45 16 52 12 58 10 L53 17 L56 20 L50 24 L53 27 L46 30 L48 33 L41 35 C38 36 36 38 35 41 L38 50 L34 48 L33 55 L32 52 L31 55 L30 48 L26 50 L29 41 C28 38 26 36 23 35 L16 33 L18 30 L11 27 L14 24 L8 20 L11 17 L6 10 C12 12 19 16 26 18 C28 16 29 12 32 11 Z"
                fill="url(#miniHawkGrad)"
              />
            </svg>
          </div>
        </div>
      )}

      <div className={`hawx-msg-bubble ${isUser ? 'hawx-bubble-user' : 'hawx-bubble-assistant'} ${message.isError ? 'hawx-bubble-error' : ''}`}>
        {message.attachments && message.attachments.length > 0 && (
          <div className="hawx-msg-attachments">
            {message.attachments.map((att) => (
              <AttachmentChip key={att.id} att={att} />
            ))}
          </div>
        )}

        {isUser ? (
          <div className="hawx-user-text">
            {highlightPlainText(message.content, findQuery, isActiveFindMatch)}
          </div>
        ) : message.content ? (
          <MarkdownRenderer
            content={message.content}
            highlightQuery={findQuery}
            isActiveSearchMatch={isActiveFindMatch}
          />
        ) : isStreaming ? (
          <div className="hawx-thinking-dots" aria-label="HAWX is thinking">
            <span />
            <span />
            <span />
            <span className="hawx-thinking-label">HAWX is thinking...</span>
          </div>
        ) : null}

        {/* Real-time Web Search Grounding Citations */}
        {!isUser && message.grounding && message.grounding.searched && (
          <div className="hawx-grounding-box">
            <div className="hawx-grounding-header">
              <Globe size={13} />
              <span>Live Web Search Grounded</span>
              {message.grounding.webSearchQueries.length > 0 && (
                <span className="hawx-grounding-query">
                  • {message.grounding.webSearchQueries.slice(0, 2).join(' · ')}
                </span>
              )}
            </div>
            {message.grounding.sources.length > 0 && (
              <div className="hawx-grounding-sources">
                {message.grounding.sources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hawx-source-pill"
                    title={src.url}
                  >
                    <span className="hawx-source-domain">{src.domain}</span>
                    <span className="hawx-source-title">{src.title}</span>
                    <ExternalLink size={11} />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="hawx-msg-footer">
          <span className="hawx-msg-time">{formatTimestamp(message.timestamp)}</span>

          {!isUser && !isStreaming && message.content && (
            <div className="hawx-msg-actions">
              <button
                type="button"
                className="hawx-msg-action-btn"
                onClick={handleCopy}
                title="Copy response"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>

              {onToggleSpeak && (
                <button
                  type="button"
                  className={`hawx-msg-action-btn ${isSpeakingThisMessage ? 'active' : ''}`}
                  onClick={() => onToggleSpeak(message)}
                  title={isSpeakingThisMessage ? 'Stop reading aloud' : 'Read response aloud'}
                >
                  {isSpeakingThisMessage ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  <span>{isSpeakingThisMessage ? 'Stop' : 'Speak'}</span>
                </button>
              )}

              {isLatestAssistant && onRegenerate && (
                <button
                  type="button"
                  className="hawx-msg-action-btn"
                  onClick={onRegenerate}
                  title="Regenerate response"
                >
                  <RefreshCw size={14} />
                  <span>Regenerate</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
