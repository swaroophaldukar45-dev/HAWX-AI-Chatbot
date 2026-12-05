import React, { useEffect, useState } from 'react';
import { ArrowLeft, Globe } from 'lucide-react';
import { fetchSharedConversation } from '../../services/apiService';
import { MarkdownRenderer } from '../chat/MarkdownRenderer';
import { HawxOrb } from '../orb/HawxOrb';
import type { ThemeMode } from '../../types/chat';

interface SharedConversationViewProps {
  shareId: string;
  theme: ThemeMode;
  onGoHome: () => void;
}

export const SharedConversationView: React.FC<SharedConversationViewProps> = ({
  shareId,
  theme,
  onGoHome,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<Awaited<ReturnType<typeof fetchSharedConversation>> | null>(
    null
  );

  useEffect(() => {
    setLoading(true);
    fetchSharedConversation(shareId)
      .then((data) => {
        setRecord(data);
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load shared conversation.');
      })
      .finally(() => setLoading(false));
  }, [shareId]);

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '1.5rem 1rem 3rem' }}>
      <div style={{ maxWidth: 820, margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '1.5rem',
            paddingBottom: '1rem',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <HawxOrb size="sm" theme={theme} state="idle" />
            <div>
              <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                {record?.title || 'HAWX Shared Conversation'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {record
                  ? `Shared on ${new Date(record.createdAt).toLocaleString()}`
                  : 'Shared HAWX Snapshot'}
              </div>
            </div>
          </div>

          <button type="button" className="hawx-btn-primary" onClick={onGoHome}>
            <ArrowLeft size={15} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />
            Open HAWX
          </button>
        </div>

        {loading && <p style={{ color: 'var(--text-secondary)' }}>Loading shared conversation...</p>}
        {error && (
          <div
            style={{
              padding: '1rem',
              borderRadius: 12,
              background: 'rgba(244,63,94,0.12)',
              border: '1px solid rgba(244,63,94,0.35)',
            }}
          >
            {error}
          </div>
        )}

        {record && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {record.messages.map((m, i) => (
              <div
                key={i}
                style={{
                  padding: '0.95rem 1.15rem',
                  borderRadius: 16,
                  background: m.role === 'user' ? 'var(--bg-badge)' : 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    marginBottom: '0.45rem',
                    color: m.role === 'user' ? 'var(--accent-cyan)' : 'var(--accent-violet)',
                  }}
                >
                  {m.role === 'user' ? 'USER' : 'HAWX'}
                </div>
                <MarkdownRenderer content={m.content} />
                {m.sources && m.sources.length > 0 && (
                  <div style={{ marginTop: '0.65rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {m.sources.map((s) => (
                      <a
                        key={s.url}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hawx-source-pill"
                      >
                        <Globe size={11} />
                        <span>{s.domain}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
