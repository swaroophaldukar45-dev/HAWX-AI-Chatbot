import React, { useEffect, useState } from 'react';
import { Globe, Moon, Settings as SettingsIcon, Sun, Trash2, Volume2, X } from 'lucide-react';
import type { AppSettings, ServerHealth } from '../../types/chat';
import { SUPPORTED_LANGUAGES, getSpeechCodeForLanguage } from '../../utils/languages';
import { getAvailableVoices, speakText, stopSpeaking } from '../../services/ttsService';
import '../common/Modal.css';
import './SettingsModal.css';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  conversationCount: number;
  serverHealth: ServerHealth | null;
  onUpdateSettings: (next: AppSettings) => void;
  onRequestClearAllChats: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  conversationCount,
  serverHealth,
  onUpdateSettings,
  onRequestClearAllChats,
  onClose,
}) => {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    const load = () => setVoices(getAvailableVoices());
    load();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = load;
    }
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTestVoice = () => {
    speakText({
      text: "Hello! I'm HAWX. How can I help you today?",
      lang: getSpeechCodeForLanguage(settings.language, settings.speechLang),
      voiceURI: settings.ttsVoiceURI,
      rate: settings.ttsRate,
    });
  };

  return (
    <div className="hawx-modal-overlay" onClick={onClose}>
      <div className="hawx-modal-card lg" onClick={(e) => e.stopPropagation()}>
        <div className="hawx-modal-header">
          <h3 className="hawx-modal-title">
            <SettingsIcon size={18} />
            <span>HAWX Settings</span>
          </h3>
          <button type="button" className="hawx-modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="hawx-modal-body">
          {/* Appearance */}
          <div className="hawx-setting-group">
            <div className="hawx-setting-label">
              <strong>Appearance</strong>
              <span>Choose between Dark Mode and Light Mode</span>
            </div>
            <div className="hawx-theme-toggle-group">
              <button
                type="button"
                className={`hawx-theme-pill ${settings.theme === 'dark' ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ ...settings, theme: 'dark' })}
              >
                <Moon size={15} />
                <span>Dark Mode</span>
              </button>
              <button
                type="button"
                className={`hawx-theme-pill ${settings.theme === 'light' ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ ...settings, theme: 'light' })}
              >
                <Sun size={15} />
                <span>Light Mode</span>
              </button>
            </div>
          </div>

          {/* AI Provider Selection */}
          <div className="hawx-setting-group">
            <div className="hawx-setting-label">
              <strong>AI Provider</strong>
              <span>
                Groq is primary when GROQ_API_KEY is configured; Gemini API key is optional
              </span>
            </div>
            <select
              className="hawx-select"
              value={settings.provider}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  provider: e.target.value as AppSettings['provider'],
                })
              }
            >
              <option value="auto">
                Auto (Prefer Groq{serverHealth?.geminiConfigured ? ', Gemini fallback' : ''})
              </option>
              <option value="groq">
                Groq ({serverHealth?.groqConfigured ? serverHealth.groqModel : 'key not set'})
              </option>
              <option value="gemini">
                Gemini Optional (
                {serverHealth?.geminiConfigured ? serverHealth.geminiModel : 'key not set'})
              </option>
            </select>
          </div>

          {/* Language Preferences */}
          <div className="hawx-setting-group">
            <div className="hawx-setting-label">
              <strong>Language &amp; Multilingual Speech</strong>
              <span>Sets HAWX response language and voice recognition locale</span>
            </div>
            <select
              className="hawx-select"
              value={settings.language}
              onChange={(e) => {
                const langId = e.target.value;
                onUpdateSettings({
                  ...settings,
                  language: langId,
                  speechLang: getSpeechCodeForLanguage(langId, settings.speechLang),
                });
              }}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label} — {l.nativeName}
                </option>
              ))}
            </select>
          </div>

          {/* Live Web Search Grounding */}
          <div className="hawx-setting-group row">
            <div className="hawx-setting-label">
              <strong>
                <Globe size={14} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                Real-Time Web Search Grounding
              </strong>
              <span>Automatically search current web sources for news, dates, and live facts</span>
            </div>
            <input
              type="checkbox"
              className="hawx-switch"
              checked={settings.webSearchEnabled}
              onChange={(e) =>
                onUpdateSettings({ ...settings, webSearchEnabled: e.target.checked })
              }
            />
          </div>

          {/* Voice Playback Settings */}
          <div className="hawx-setting-group">
            <div className="hawx-setting-label">
              <strong>
                <Volume2 size={14} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                Voice &amp; Playback Preferences
              </strong>
              <span>Customize HAWX text-to-speech voice and speaking speed</span>
            </div>

            <div className="hawx-voice-settings-grid">
              <select
                className="hawx-select"
                value={settings.ttsVoiceURI}
                onChange={(e) => onUpdateSettings({ ...settings, ttsVoiceURI: e.target.value })}
              >
                <option value="">Automatic Best Natural Voice</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>

              <div className="hawx-rate-row">
                <label htmlFor="hawx-rate-slider">Speed: {settings.ttsRate.toFixed(1)}x</label>
                <input
                  id="hawx-rate-slider"
                  type="range"
                  min={0.7}
                  max={1.5}
                  step={0.1}
                  value={settings.ttsRate}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, ttsRate: Number(e.target.value) })
                  }
                />
                <button type="button" className="hawx-btn-secondary" onClick={handleTestVoice}>
                  Test Voice
                </button>
                <button type="button" className="hawx-btn-secondary" onClick={stopSpeaking}>
                  Stop
                </button>
              </div>
            </div>
          </div>

          {/* Chat History Management */}
          <div className="hawx-setting-group row">
            <div className="hawx-setting-label">
              <strong>Chat History Management</strong>
              <span>{conversationCount} saved local conversation(s) stored in this browser</span>
            </div>
            <button
              type="button"
              className="hawx-btn-danger"
              disabled={conversationCount === 0}
              onClick={onRequestClearAllChats}
            >
              <Trash2 size={14} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
              Clear All Chats
            </button>
          </div>

          {/* App Information */}
          <div className="hawx-setting-info-box">
            <div>
              <strong>HAWX AI Assistant</strong> • v1.0.0
            </div>
            <div>
              Backend Status:{' '}
              {serverHealth
                ? serverHealth.aiConfigured
                  ? `Connected • Active: ${serverHealth.activeProvider.toUpperCase()} (${serverHealth.model}) | Groq: ${
                      serverHealth.groqConfigured ? 'Configured' : 'Not set'
                    } | Gemini (Optional): ${
                      serverHealth.geminiConfigured ? 'Configured' : 'Not set'
                    }`
                  : 'Connected — Add GROQ_API_KEY (or optional GEMINI_API_KEY) to .env'
                : 'Server unreachable'}
            </div>
            <div className="hawx-privacy-note">
              Privacy note: Temporary Chats are never saved to browser storage (localStorage),
              Chat History, Saved Chats, or Projects. However, messages sent to HAWX are still
              transmitted to the backend and active AI provider (Groq or Gemini) to generate
              responses.
            </div>
          </div>
        </div>

        <div className="hawx-modal-footer">
          <button type="button" className="hawx-btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
