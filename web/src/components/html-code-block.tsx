'use client';

import type { ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * Pure React HTML syntax highlighter (zero `dangerouslySetInnerHTML`).
 * Vibrant high-contrast dark editor palette:
 * - Tag names (`script`, `button`): rose (`#f472b6`)
 * - Attributes (`src`, `data-*`): sky (`#38bdf8`)
 * - String values: emerald (`#34d399`), numeric values: amber (`#fbbf24`), URLs: violet (`#c084fc`)
 * - Punctuation (`<`, `>`, `=`, `/`): muted slate (`#7d8590`)
 */
function renderAttributes(attrChunk: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const attrRe = /(\s+)([a-zA-Z_:][\w:.-]*)(?:(=)("([^"]*)"|'([^']*)'))?/g;
  let last = 0;
  let k = 0;
  let m: RegExpExecArray | null;

  while ((m = attrRe.exec(attrChunk)) !== null) {
    if (m.index > last) {
      nodes.push(
        <span key={`${keyPrefix}-r-${k++}`} className="text-[#e6edf3]">
          {attrChunk.slice(last, m.index)}
        </span>
      );
    }
    const [, space, name, eq, fullVal, dqVal, sqVal] = m;
    nodes.push(<span key={`${keyPrefix}-s-${k++}`}>{space}</span>);
    nodes.push(
      <span key={`${keyPrefix}-n-${k++}`} className="text-[#38bdf8]">
        {name}
      </span>
    );
    if (eq && fullVal) {
      const inner = dqVal ?? sqVal ?? '';
      const isNum = /^\d+(\.\d+)?$/.test(inner);
      const isUrl = /^https?:\/\//i.test(inner);
      nodes.push(
        <span key={`${keyPrefix}-e-${k++}`} className="text-[#7d8590]">
          {eq}
        </span>
      );
      nodes.push(
        <span
          key={`${keyPrefix}-v-${k++}`}
          className={
            isUrl ? 'text-[#c084fc]' : isNum ? 'text-[#fbbf24]' : 'text-[#34d399]'
          }
        >
          {fullVal}
        </span>
      );
    }
    last = m.index + m[0].length;
  }

  if (last < attrChunk.length) {
    nodes.push(
      <span key={`${keyPrefix}-tail`} className="text-[#e6edf3]">
        {attrChunk.slice(last)}
      </span>
    );
  }
  return nodes;
}

function tokenizeHtmlLine(
  line: string,
  lineIdx: number,
  inOpenTag: boolean
): { nodes: ReactNode[]; nextInOpenTag: boolean } {
  const nodes: ReactNode[] = [];
  let k = 0;

  if (inOpenTag) {
    const closeIdx = line.indexOf('>');
    if (closeIdx === -1) {
      return {
        nodes: renderAttributes(line, `${lineIdx}-ma`),
        nextInOpenTag: true,
      };
    }
    const before = line.slice(0, closeIdx);
    const after = line.slice(closeIdx + 1);
    if (before) {
      nodes.push(...renderAttributes(before, `${lineIdx}-mb`));
    }
    nodes.push(
      <span key={`${lineIdx}-gt`} className="text-[#7d8590]">
        &gt;
      </span>
    );
    if (after) {
      const tail = tokenizeHtmlLine(after, lineIdx + 1000, false);
      nodes.push(...tail.nodes);
      return { nodes, nextInOpenTag: tail.nextInOpenTag };
    }
    return { nodes, nextInOpenTag: false };
  }

  const tagRe = /(<\/?)([a-zA-Z][\w-]*)([^>]*)(>)?/g;
  let last = 0;
  let stillOpen = false;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(line)) !== null) {
    if (m.index > last) {
      nodes.push(
        <span key={`${lineIdx}-txt-${k++}`} className="text-[#f1f5f9]">
          {line.slice(last, m.index)}
        </span>
      );
    }
    const [, openBracket, tagName, attrs, closeBracket] = m;
    nodes.push(
      <span key={`${lineIdx}-ob-${k++}`} className="text-[#7d8590]">
        {openBracket}
      </span>
    );
    nodes.push(
      <span key={`${lineIdx}-tn-${k++}`} className="text-[#f472b6]">
        {tagName}
      </span>
    );
    if (attrs) {
      nodes.push(...renderAttributes(attrs, `${lineIdx}-at-${k++}`));
    }
    if (closeBracket) {
      nodes.push(
        <span key={`${lineIdx}-cb-${k++}`} className="text-[#7d8590]">
          {closeBracket}
        </span>
      );
    } else {
      stillOpen = true;
    }
    last = m.index + m[0].length;
  }

  if (last < line.length) {
    nodes.push(
      <span key={`${lineIdx}-end`} className="text-[#f1f5f9]">
        {line.slice(last)}
      </span>
    );
  }

  return { nodes, nextInOpenTag: stillOpen };
}

export function HtmlCodeBlock({
  code,
  filename = 'checkout.html',
  langLabel = 'HTML',
  subtitle,
  onCopy,
  copied = false,
}: {
  code: string;
  filename?: string;
  langLabel?: string;
  subtitle?: string;
  onCopy?: () => void;
  copied?: boolean;
}) {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let openTag = false;
  const renderedLines = lines.map((line, idx) => {
    const res = tokenizeHtmlLine(line, idx, openTag);
    openTag = res.nextInOpenTag;
    return res.nodes;
  });

  return (
    <div className="overflow-hidden rounded-2xl border border-[#242c3b] bg-[#111622] shadow-[0_8px_24px_rgba(15,23,42,0.14)]">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#171d2c] px-4 py-2.5 text-[11px] font-mono">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f56]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#ffbd2e]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#27c93f]" />
          </span>
          <span className="text-[#94a3b8] truncate">{filename}</span>
          {subtitle ? (
            <span className="hidden sm:inline text-[#64748b] truncate">· {subtitle}</span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded-full bg-[#38bdf8]/15 px-2 py-0.5 text-[10px] font-semibold text-[#38bdf8]">
            {langLabel}
          </span>
          {onCopy ? (
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-0.5 font-sans text-[11px] font-medium text-[#f1f5f9] hover:bg-white/[0.16] transition-colors cursor-pointer"
            >
              {copied ? (
                <Check className="h-3 w-3 text-[#34d399]" />
              ) : (
                <Copy className="h-3 w-3 text-[#94a3b8]" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          ) : null}
        </div>
      </div>

      <pre className="overflow-x-auto px-4 py-4 text-[12.5px] font-mono leading-relaxed">
        <code>
          {renderedLines.map((nodes, idx) => (
            <div key={idx} className="flex">
              <span
                aria-hidden="true"
                className="w-7 shrink-0 select-none pr-3 text-right text-[#4b5568] tabular-nums"
              >
                {idx + 1}
              </span>
              <span className="whitespace-pre">{nodes}</span>
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}
