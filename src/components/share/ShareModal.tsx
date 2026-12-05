import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Link as LinkIcon,
  Mail,
  MessageCircle,
  Send,
  Share2,
  X,
} from 'lucide-react';
import type { ChatMessage } from '../../types/chat';
import { createShareLink } from '../../services/apiService';
import '../common/Modal.css';
import './ShareModal.css';

interface ShareModalProps {
  isOpen: boolean;
  title: string;
  messages: ChatMessage[];
  temporaryMode: boolean;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  title,
  messages,
  temporaryMode,
  onClose,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(messages.map((m) => m.id)));
  const [mode, setMode] = useState<'all' | 'selected'>('all');
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareUrlError, setShareUrlError] = useState<string | null>(null);
  const [isCreatingLink, setIsCreatingLink] = useState(false);

  const messagesToShare = useMemo(() => {
    if (mode === 'all') return messages;
    return messages.filter((m) => selectedIds.has(m.id));
  }, [messages, mode, selectedIds]);

  const formattedText = useMemo(() => {
    const header = `HAWX Conversation: ${title}\n${'='.repeat(32)}\n\n`;
    const body = messagesToShare
      .map((m) => `${m.role === 'user' ? 'You' : 'HAWX'}:\n${m.content}`)
      .join('\n\n---\n\n');
    return `${header}${body}`;
  }, [title, messagesToShare]);

  if (!isOpen) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl ? `${shareUrl}\n\n${formattedText}` : formattedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleNativeShare = async () => {
    if (!navigator.share) return;
    try {
      await navigator.share({
        title: `HAWX — ${title}`,
        text: formattedText,
        url: shareUrl || undefined,
      });
    } catch {
      // user cancelled share sheet
    }
  };

  const handleGenerateLink = async () => {
    if (messagesToShare.length === 0) return;
    setIsCreatingLink(true);
    setShareUrlError(null);
    try {
      const result = await createShareLink({
        title,
        messages: messagesToShare.map((m) => ({
          role: m.role,
          content: m.content,
          timestamp: m.timestamp,
          sources: m.grounding?.sources,
        })),
      });
      setShareUrl(result.fullUrl);
    } catch (err) {
      setShareUrlError(err instanceof Error ? err.message : 'Failed to create share link.');
    } finally {
      setIsCreatingLink(false);
    }
  };

  const sharePayload = shareUrl ? `${title}\n${shareUrl}\n\n${formattedText}` : formattedText;
  const encodedPayload = encodeURIComponent(sharePayload.slice(0, 3500));
  const encodedSubject = encodeURIComponent(`HAWX Chat: ${title}`);

  const whatsappUrl = `https://wa.me/?text=${encodedPayload}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(
    shareUrl || window.location.origin
  )}&text=${encodeURIComponent(formattedText.slice(0, 2000))}`;
  const gmailUrl = `https://mail.google.com/mail/?view=cm&su=${encodedSubject}&body=${encodedPayload}`;
  const smsUrl = `sms:?body=${encodedPayload}`;

  return (
    <div className="hawx-modal-overlay" onClick={onClose}>
      <div className="hawx-modal-card lg" onClick={(e) => e.stopPropagation()}>
        <div className="hawx-modal-header">
          <h3 className="hawx-modal-title">
            <Share2 size={18} />
            <span>Share Conversation</span>
          </h3>
          <button type="button" className="hawx-modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="hawx-modal-body">
          <div className="hawx-share-mode-tabs">
            <button
              type="button"
              className={`hawx-share-tab ${mode === 'all' ? 'active' : ''}`}
              onClick={() => setMode('all')}
            >
              Complete Conversation ({messages.length})
            </button>
            <button
              type="button"
              className={`hawx-share-tab ${mode === 'selected' ? 'active' : ''}`}
              onClick={() => setMode('selected')}
            >
              Select Messages ({selectedIds.size})
            </button>
          </div>

          {mode === 'selected' && (
            <div className="hawx-share-message-picker">
              {messages.map((m) => (
                <label key={m.id} className="hawx-share-msg-check">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(m.id)}
                    onChange={() => toggleId(m.id)}
                  />
                  <span>
                    <strong>{m.role === 'user' ? 'You' : 'HAWX'}:</strong>{' '}
                    {m.content.slice(0, 110)}
                    {m.content.length > 110 ? '...' : ''}
                  </span>
                </label>
              ))}
            </div>
          )}

          {/* Backend-backed Real Share Link */}
          <div className="hawx-share-link-box">
            {temporaryMode ? (
              <p className="hawx-share-temp-note">
                Shareable server links are disabled in Temporary Chat mode to avoid storing temporary
                messages on the backend. You can still copy or share text directly below.
              </p>
            ) : (
              <>
                <div className="hawx-share-link-row">
                  <button
                    type="button"
                    className="hawx-btn-secondary"
                    onClick={handleGenerateLink}
                    disabled={isCreatingLink || messagesToShare.length === 0}
                  >
                    <LinkIcon size={14} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
                    {isCreatingLink ? 'Generating Link...' : 'Create Shareable URL'}
                  </button>
                  {shareUrl && (
                    <input
                      type="text"
                      readOnly
                      value={shareUrl}
                      className="hawx-share-url-input"
                      onClick={(e) => e.currentTarget.select()}
                    />
                  )}
                </div>
                {shareUrlError && <div className="hawx-share-error">{shareUrlError}</div>}
              </>
            )}
          </div>

          {/* App Targets */}
          <div className="hawx-share-targets">
            <button
              type="button"
              className="hawx-share-target-btn"
              onClick={handleCopy}
              disabled={messagesToShare.length === 0}
            >
              {copied ? <Check size={17} /> : <Copy size={17} />}
              <span>{copied ? 'Copied!' : 'Copy Text'}</span>
            </button>

            {'share' in navigator && (
              <button
                type="button"
                className="hawx-share-target-btn"
                onClick={handleNativeShare}
                disabled={messagesToShare.length === 0}
              >
                <Share2 size={17} />
                <span>Share Sheet</span>
              </button>
            )}

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hawx-share-target-btn"
            >
              <MessageCircle size={17} />
              <span>WhatsApp</span>
            </a>

            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hawx-share-target-btn"
            >
              <Send size={17} />
              <span>Telegram</span>
            </a>

            <a
              href={gmailUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hawx-share-target-btn"
            >
              <Mail size={17} />
              <span>Gmail</span>
            </a>

            <a href={smsUrl} className="hawx-share-target-btn">
              <MessageCircle size={17} />
              <span>Messages</span>
            </a>
          </div>
        </div>

        <div className="hawx-modal-footer">
          <button type="button" className="hawx-btn-secondary" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
