import React, { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import './FindInChatBar.css';

interface FindInChatBarProps {
  query: string;
  totalMatches: number;
  currentMatchIndex: number;
  onChangeQuery: (q: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

export const FindInChatBar: React.FC<FindInChatBarProps> = ({
  query,
  totalMatches,
  currentMatchIndex,
  onChangeQuery,
  onPrev,
  onNext,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) onPrev();
      else onNext();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div className="hawx-find-bar" role="search" aria-label="Find in chat">
      <Search size={15} className="hawx-find-icon" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onChangeQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Find in conversation..."
        className="hawx-find-input"
      />
      <span className="hawx-find-count">
        {query.trim()
          ? totalMatches > 0
            ? `${currentMatchIndex + 1} / ${totalMatches}`
            : '0 / 0'
          : ''}
      </span>
      <button
        type="button"
        className="hawx-find-nav-btn"
        onClick={onPrev}
        disabled={totalMatches === 0}
        title="Previous match (Shift+Enter)"
      >
        <ChevronUp size={16} />
      </button>
      <button
        type="button"
        className="hawx-find-nav-btn"
        onClick={onNext}
        disabled={totalMatches === 0}
        title="Next match (Enter)"
      >
        <ChevronDown size={16} />
      </button>
      <button
        type="button"
        className="hawx-find-nav-btn"
        onClick={onClose}
        title="Close search (Esc)"
      >
        <X size={16} />
      </button>
    </div>
  );
};
