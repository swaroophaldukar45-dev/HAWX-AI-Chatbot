import React from 'react';
import {
  BookOpen,
  Code2,
  FileSearch,
  FolderGit2,
  Image as ImageIcon,
  Newspaper,
} from 'lucide-react';
import type { OrbState, ThemeMode } from '../../types/chat';
import { HawxOrb } from '../orb/HawxOrb';
import './WelcomeScreen.css';

interface WelcomeScreenProps {
  orbState: OrbState;
  theme: ThemeMode;
  temporaryMode: boolean;
  onSelectSuggestion: (prompt: string, action?: 'attach-doc' | 'attach-image' | 'send') => void;
}

const SUGGESTIONS: Array<{
  id: string;
  title: string;
  subtitle: string;
  prompt: string;
  icon: React.ComponentType<{ size?: number }>;
  action: 'attach-doc' | 'attach-image' | 'send';
}> = [
  {
    id: 'concept',
    title: 'Explain a difficult concept.',
    subtitle: 'Break down quantum computing, neural networks, or economics clearly.',
    prompt: 'Explain how quantum entanglement works in simple, intuitive terms with real-world analogies.',
    icon: BookOpen,
    action: 'send',
  },
  {
    id: 'python',
    title: 'Help me write Python code.',
    subtitle: 'Generate clean, documented Python scripts, algorithms, or APIs.',
    prompt: 'Help me write Python code for an async web scraper with rate limiting and clean CSV export.',
    icon: Code2,
    action: 'send',
  },
  {
    id: 'document',
    title: 'Analyze a document.',
    subtitle: 'Upload PDF, DOCX, XLSX, PPTX, CSV, or TXT files for deep insights.',
    prompt: 'Please summarize this document, highlight the key takeaways, and list any action items.',
    icon: FileSearch,
    action: 'attach-doc',
  },
  {
    id: 'news',
    title: 'Find the latest technology news.',
    subtitle: 'Search live web sources with verified dates and clickable citations.',
    prompt: 'Find the latest technology news and major AI announcements from this week with verified sources.',
    icon: Newspaper,
    action: 'send',
  },
  {
    id: 'project',
    title: 'Help me build a software project.',
    subtitle: 'Architect full-stack apps, websites, APIs, and project roadmaps.',
    prompt: 'Help me build a full-stack task management web application with React, TypeScript, and Node.js.',
    icon: FolderGit2,
    action: 'send',
  },
  {
    id: 'image',
    title: 'Analyze an image.',
    subtitle: 'Upload a photo or use your camera for visual understanding and OCR.',
    prompt: 'Analyze this image in detail, describe what you see, and extract any visible text.',
    icon: ImageIcon,
    action: 'attach-image',
  },
];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  orbState,
  theme,
  temporaryMode,
  onSelectSuggestion,
}) => {
  return (
    <div className="hawx-welcome">
      <div className="hawx-welcome-hero">
        <div className="hawx-welcome-orb-wrap">
          <HawxOrb state={orbState} size="lg" theme={theme} />
        </div>

        <div className="hawx-welcome-brand-pill">
          <span className="hawx-brand-dot" />
          <span>HAWX AI ASSISTANT</span>
          {temporaryMode && <span className="hawx-temp-badge">Temporary Chat</span>}
        </div>

        <h1 className="hawx-welcome-title">
          Hello! I&apos;m HAWX. How can I help you today?
        </h1>

        <p className="hawx-welcome-desc">
          Your general-purpose multimodal AI assistant for reasoning, coding, live web-grounded
          information, document &amp; image analysis, and natural voice conversations.
        </p>
      </div>

      <div className="hawx-suggestions-grid">
        {SUGGESTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="hawx-suggestion-card"
              onClick={() => onSelectSuggestion(item.prompt, item.action)}
            >
              <div className="hawx-suggestion-icon">
                <Icon size={18} />
              </div>
              <div className="hawx-suggestion-content">
                <div className="hawx-suggestion-title">{item.title}</div>
                <div className="hawx-suggestion-subtitle">{item.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
