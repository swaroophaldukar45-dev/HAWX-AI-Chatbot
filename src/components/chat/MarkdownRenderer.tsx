import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Check, Copy } from 'lucide-react';
import './MarkdownRenderer.css';

interface MarkdownRendererProps {
  content: string;
  highlightQuery?: string;
  isActiveSearchMatch?: boolean;
}

function extractTextFromChildren(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromChildren).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractTextFromChildren(node.props.children);
  }
  return '';
}

function highlightTextNode(
  text: string,
  query: string,
  isActive: boolean
): React.ReactNode {
  if (!query.trim()) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;

  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className={`hawx-find-mark ${isActive ? 'hawx-find-mark-active' : ''}`}
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

const CodeBlock: React.FC<{
  className?: string;
  children?: React.ReactNode;
}> = ({ className, children }) => {
  const [copied, setCopied] = useState(false);
  const langMatch = /language-(\w+)/.exec(className || '');
  const language = langMatch ? langMatch[1] : 'text';
  const codeText = extractTextFromChildren(children).replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="hawx-code-block">
      <div className="hawx-code-header">
        <span className="hawx-code-lang">{language}</span>
        <button
          type="button"
          className="hawx-code-copy-btn"
          onClick={handleCopy}
          title="Copy code snippet"
        >
          {copied ? (
            <>
              <Check size={13} />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={13} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre>
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  highlightQuery = '',
  isActiveSearchMatch = false,
}) => {
  const wrapChildren = (children: React.ReactNode): React.ReactNode => {
    if (!highlightQuery.trim()) return children;
    return React.Children.map(children, (child) => {
      if (typeof child === 'string') {
        return highlightTextNode(child, highlightQuery, isActiveSearchMatch);
      }
      return child;
    });
  };

  return (
    <div className="hawx-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          pre({ children }) {
            const childArray = React.Children.toArray(children);
            const codeChild = childArray[0];
            if (React.isValidElement<{ className?: string; children?: React.ReactNode }>(codeChild)) {
              return (
                <CodeBlock className={codeChild.props.className}>
                  {codeChild.props.children}
                </CodeBlock>
              );
            }
            return <pre>{children}</pre>;
          },
          code({ className, children, ...props }) {
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
          a({ href, children, ...props }) {
            return (
              <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
                {children}
              </a>
            );
          },
          p({ children }) {
            return <p>{wrapChildren(children)}</p>;
          },
          li({ children }) {
            return <li>{wrapChildren(children)}</li>;
          },
          td({ children }) {
            return <td>{wrapChildren(children)}</td>;
          },
          th({ children }) {
            return <th>{wrapChildren(children)}</th>;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
