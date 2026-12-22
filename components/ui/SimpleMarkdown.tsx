import React from 'react';

function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={`${keyPrefix}-${idx}`}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={`${keyPrefix}-${idx}`}
          className="font-mono-data text-[12px] px-1.5 py-0.5 rounded-[4px]"
          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
  });
}

export function SimpleMarkdown({ text }: { text: string }) {
  const lines = String(text || '').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushList = (keyIdx: number) => {
    if (!listItems.length) return;
    const Tag = listOrdered ? 'ol' : 'ul';
    blocks.push(
      <Tag key={`list-${keyIdx}`} className={listOrdered ? 'list-decimal' : 'list-disc'}>
        {listItems.map((item, i) => (
          <li key={`li-${keyIdx}-${i}`}>{renderInline(item, `li-${keyIdx}-${i}`)}</li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  lines.forEach((raw, idx) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      if (listItems.length && listOrdered) flushList(idx);
      listOrdered = false;
      listItems.push(trimmed.replace(/^[-*]\s+/, ''));
      return;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      if (listItems.length && !listOrdered) flushList(idx);
      listOrdered = true;
      listItems.push(trimmed.replace(/^\d+\.\s+/, ''));
      return;
    }
    flushList(idx);
    blocks.push(<p key={`p-${idx}`}>{renderInline(trimmed, `p-${idx}`)}</p>);
  });

  flushList(lines.length + 1);
  return <div className="nehra-prose text-[13.5px]" style={{ color: 'var(--ink-primary)' }}>{blocks}</div>;
}
