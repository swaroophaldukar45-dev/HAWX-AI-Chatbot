import React, { useEffect, useRef } from 'react';
import {
  AudioLines,
  Camera,
  FileSpreadsheet,
  FileText,
  Mic,
  MicOff,
  Paperclip,
  Presentation,
  Send,
  Square,
  X,
} from 'lucide-react';
import type { AttachmentItem } from '../../types/chat';
import './ChatInput.css';

export const ACCEPTED_FILE_EXTENSIONS =
  '.pdf,.doc,.docx,.txt,.csv,.xlsx,.xls,.ppt,.pptx,.jpg,.jpeg,.png,.webp';

interface ChatInputProps {
  value: string;
  onChange: (val: string) => void;
  attachments: AttachmentItem[];
  onRemoveAttachment: (id: string) => void;
  onSelectFiles: (files: FileList) => void;
  onOpenCamera: () => void;
  onSend: () => void;
  onStopGeneration: () => void;
  isGenerating: boolean;
  isUploading: boolean;
  isVoiceTyping: boolean;
  onToggleVoiceTyping: () => void;
  onStartVoiceMode: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  value,
  onChange,
  attachments,
  onRemoveAttachment,
  onSelectFiles,
  onOpenCamera,
  onSend,
  onStopGeneration,
  isGenerating,
  isUploading,
  isVoiceTyping,
  onToggleVoiceTyping,
  onStartVoiceMode,
  fileInputRef,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !isGenerating && !isUploading;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) onSend();
    }
  };

  return (
    <div className="hawx-input-wrapper">
      {attachments.length > 0 && (
        <div className="hawx-attachment-strip">
          {attachments.map((att) => {
            const Icon =
              att.kind === 'spreadsheet'
                ? FileSpreadsheet
                : att.kind === 'presentation'
                  ? Presentation
                  : FileText;
            return (
              <div key={att.id} className="hawx-attachment-preview">
                {att.kind === 'image' && att.previewUrl ? (
                  <img src={att.previewUrl} alt={att.name} className="hawx-attachment-thumb" />
                ) : (
                  <div className="hawx-attachment-icon">
                    <Icon size={18} />
                  </div>
                )}
                <div className="hawx-attachment-meta">
                  <span className="hawx-attachment-name" title={att.name}>
                    {att.name}
                  </span>
                  <span className="hawx-attachment-size">
                    {att.extension.toUpperCase()} • {formatSize(att.size)}
                  </span>
                </div>
                <button
                  type="button"
                  className="hawx-attachment-remove"
                  onClick={() => onRemoveAttachment(att.id)}
                  title="Remove attachment"
                  aria-label={`Remove ${att.name}`}
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {isVoiceTyping && (
        <div className="hawx-voice-typing-banner">
          <span className="hawx-voice-pulse-dot" />
          <span>Listening for voice typing... Speak clearly, then edit or send.</span>
          <button
            type="button"
            className="hawx-voice-stop-pill"
            onClick={onToggleVoiceTyping}
          >
            Stop Recording
          </button>
        </div>
      )}

      <div className="hawx-input-box">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_FILE_EXTENSIONS}
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onSelectFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        <div className="hawx-input-left-actions">
          <button
            type="button"
            className="hawx-icon-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading || isGenerating}
            title="Attach files (PDF, DOCX, XLSX, CSV, PPTX, TXT, Images)"
            aria-label="Attach files"
          >
            <Paperclip size={18} />
          </button>

          <button
            type="button"
            className="hawx-icon-btn"
            onClick={onOpenCamera}
            disabled={isUploading || isGenerating}
            title="Capture photo with camera"
            aria-label="Open camera"
          >
            <Camera size={18} />
          </button>

          <button
            type="button"
            className={`hawx-icon-btn ${isVoiceTyping ? 'hawx-icon-btn-recording' : ''}`}
            onClick={onToggleVoiceTyping}
            disabled={isGenerating}
            title={isVoiceTyping ? 'Stop voice typing' : 'Voice typing (speech-to-text)'}
            aria-label="Voice typing"
          >
            {isVoiceTyping ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
        </div>

        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask HAWX anything..."
          className="hawx-textarea"
          aria-label="Ask HAWX anything"
        />

        <div className="hawx-input-right-actions">
          <button
            type="button"
            className="hawx-start-voice-btn"
            onClick={onStartVoiceMode}
            title="Start continuous two-way voice conversation with HAWX"
          >
            <AudioLines size={16} />
            <span>Start Voice</span>
          </button>

          {isGenerating ? (
            <button
              type="button"
              className="hawx-send-btn hawx-stop-btn"
              onClick={onStopGeneration}
              title="Stop generating response"
              aria-label="Stop generation"
            >
              <Square size={15} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              className="hawx-send-btn"
              onClick={onSend}
              disabled={!canSend}
              title="Send message (Enter)"
              aria-label="Send message"
            >
              <Send size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="hawx-input-footnote">
        <span>
          {isUploading
            ? 'Processing uploaded files...'
            : 'HAWX uses Groq (or optional Gemini) with live web search grounding for current information.'}
        </span>
      </div>
    </div>
  );
};
