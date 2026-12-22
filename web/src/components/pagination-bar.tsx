'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  compact?: boolean;
  label?: string;
}

export function PaginationBar({
  page,
  pageSize,
  totalItems,
  onPageChange,
  compact = false,
  label = 'items',
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems === 0 || totalPages <= 1) return null;

  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  return (
    <nav
      aria-label={`Pagination for ${label}`}
      className={`flex flex-wrap items-center justify-between gap-2 border-t ${
        compact ? 'px-3 py-2 text-xs' : 'mt-4 pt-3.5 text-xs'
      }`}
      style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
    >
      <span className="fig">
        {start}–{end} of {totalItems} {label}
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Previous page"
          className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:bg-[#f2f4f7] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          style={{
            background: 'var(--color-cotton)',
            borderColor: 'var(--color-rule-2)',
            color: 'var(--color-ink)',
          }}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>

        <span className="fig px-2 font-medium" style={{ color: 'var(--color-ink-2)' }}>
          {safePage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Next page"
          className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:bg-[#f2f4f7] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          style={{
            background: 'var(--color-cotton)',
            borderColor: 'var(--color-rule-2)',
            color: 'var(--color-ink)',
          }}
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </nav>
  );
}
