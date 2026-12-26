'use client';

import React from 'react';

function renderInlineBold(line: string, keyPrefix: string): React.ReactNode[] {
  const normalized = line.replace(/^(\s*)[-*]\s+/, '$1• ');
  const parts = normalized.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2).replace(/`([^`]+)`/g, '$1');
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-extrabold">
          {inner}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="font-mono font-semibold tracking-tight"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

function isTableSeparator(line: string): boolean {
  return /^\|?[\s:|-]+\|[\s:|-]+\|?$/.test(line.trim());
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/**
 * 輕量安全 Markdown 訊息渲染器（支援 **粗體**、精簡比較表格與分行），
 * 不使用 dangerouslySetInnerHTML，完全防止 XSS。
 */
export default function FormattedRagMessage({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = parseTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-1.5 overflow-x-auto rounded-xl border border-[#E2D9CF]"
        >
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead className="bg-[#F5EDE4] text-[#2B2D42]">
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={`h-${hIdx}`}
                    className="px-2.5 py-1.5 font-extrabold border-b border-[#E2D9CF] whitespace-nowrap"
                  >
                    {renderInlineBold(h, `th-${i}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE6DD] bg-white">
              {rows.map((r, rIdx) => (
                <tr key={`r-${rIdx}`}>
                  {headers.map((_, cIdx) => (
                    <td
                      key={`c-${rIdx}-${cIdx}`}
                      className="px-2.5 py-1.5 tabular-nums break-words"
                    >
                      {renderInlineBold(r[cIdx] ?? '', `td-${i}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
    } else {
      blocks.push(
        <p key={`ln-${i}`} className="leading-relaxed break-words">
          {renderInlineBold(line, `p-${i}`)}
        </p>
      );
    }
    i += 1;
  }

  return <div className={`space-y-1 ${className}`}>{blocks}</div>;
}
