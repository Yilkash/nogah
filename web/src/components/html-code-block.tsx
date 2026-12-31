'use client';

import type { ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * Pure React HTML syntax highlighter (zero `dangerouslySetInnerHTML`).
 * Clean warm-obsidian architectural palette with high-contrast tokens.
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
        <span key={`${keyPrefix}-r-${k++}`} className="text-[#f1f0ec]">
          {attrChunk.slice(last, m.index)}
        </span>
      );
    }
    const [, space, name, eq, fullVal, dqVal, sqVal] = m;
    nodes.push(<span key={`${keyPrefix}-s-${k++}`}>{space}</span>);
    nodes.push(
      <span key={`${keyPrefix}-n-${k++}`} className="text-[#9fd3c7]">
        {name}
      </span>
    );
    if (eq && fullVal) {
      const inner = dqVal ?? sqVal ?? '';
      const isNum = /^\d+(\.\d+)?$/.test(inner);
      const isUrl = /^https?:\/\//i.test(inner);
      nodes.push(
        <span key={`${keyPrefix}-e-${k++}`} className="text-[#8b93a0]">
          {eq}
        </span>
      );
      nodes.push(
        <span
          key={`${keyPrefix}-v-${k++}`}
          className={
            isUrl ? 'text-[#e9c88c]' : isNum ? 'text-[#f2b880]' : 'text-[#c4e8d8]'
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
      <span key={`${keyPrefix}-tail`} className="text-[#f1f0ec]">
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
      <span key={`${lineIdx}-gt`} className="text-[#8b93a0]">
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
        <span key={`${lineIdx}-txt-${k++}`} className="text-[#f7f6f2]">
          {line.slice(last, m.index)}
        </span>
      );
    }
    const [, openBracket, tagName, attrs, closeBracket] = m;
    nodes.push(
      <span key={`${lineIdx}-ob-${k++}`} className="text-[#8b93a0]">
        {openBracket}
      </span>
    );
    nodes.push(
      <span key={`${lineIdx}-tn-${k++}`} className="text-[#ffffff] font-medium">
        {tagName}
      </span>
    );
    if (attrs) {
      nodes.push(...renderAttributes(attrs, `${lineIdx}-at-${k++}`));
    }
    if (closeBracket) {
      nodes.push(
        <span key={`${lineIdx}-cb-${k++}`} className="text-[#8b93a0]">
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
      <span key={`${lineIdx}-end`} className="text-[#f7f6f2]">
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
    <div className="overflow-hidden rounded-2xl border border-[#2a2e36] bg-[#141619]">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#1a1d22] px-4 py-3 text-xs font-mono">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="truncate text-[#e6e3dc]">{filename}</span>
          {subtitle ? (
            <span className="hidden truncate text-[#a6adb8] sm:inline">· {subtitle}</span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <span className="text-[#a6adb8]">{langLabel}</span>
          {onCopy ? (
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/[0.16] bg-white/[0.07] px-3 py-1 font-sans text-xs font-medium text-[#f7f6f2] transition-colors hover:bg-white/[0.14] cursor-pointer"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#a8dfc9]" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#cbd1da]" />
              )}
              <span>{copied ? 'Copied' : 'Copy snippet'}</span>
            </button>
          ) : null}
        </div>
      </div>

      <pre className="overflow-x-auto px-4 py-5 text-[13px] font-mono leading-relaxed">
        <code>
          {renderedLines.map((nodes, idx) => (
            <div key={idx} className="flex">
              <span
                aria-hidden="true"
                className="w-7 shrink-0 select-none pr-3 text-right text-[#6b7280] tabular-nums"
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
