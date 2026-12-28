'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface CustomSelectOption {
  value: string;
  label: string;
  triggerLabel?: string;
  sublabel?: string;
  badge?: string;
  rightTag?: string;
  searchText?: string;
}

interface CustomSelectProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  searchable?: boolean;
  pill?: boolean;
  minHeight?: number;
  align?: 'left' | 'right';
  menuWidthClass?: string;
}

export function CustomSelect({
  id,
  ariaLabel,
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  searchable,
  pill = false,
  minHeight,
  align = 'left',
  menuWidthClass,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || options[0] || null,
    [options, value]
  );

  const showSearch = searchable ?? options.length >= 6;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      `${o.label} ${o.sublabel || ''} ${o.badge || ''} ${o.rightTag || ''} ${o.searchText || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const idx = filtered.findIndex((o) => o.value === value);
    setActiveIdx(idx >= 0 ? idx : 0);
  }, [open, filtered, value]);

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;
    const width = Math.max(rect.width, 200);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const left =
      align === 'right'
        ? Math.max(8, Math.min(maxLeft, rect.right - width))
        : Math.max(8, Math.min(maxLeft, rect.left));

    setMenuStyle({
      position: 'fixed',
      left,
      width: menuWidthClass ? undefined : rect.width,
      minWidth: menuWidthClass ? width : undefined,
      zIndex: 600,
      ...(openUpward
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
      borderColor: 'var(--color-rule)',
      boxShadow: '0 14px 36px rgba(15, 23, 42, 0.14)',
    });
  }, [align, menuWidthClass]);

  useEffect(() => {
    if (!open) {
      setMenuStyle(null);
      return;
    }
    updateMenuPosition();
    const raf = window.requestAnimationFrame(() => {
      updateMenuPosition();
      if (showSearch) searchRef.current?.focus();
    });
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onViewportChange = () => updateMenuPosition();
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, showSearch, updateMenuPosition]);

  function choose(nextVal: string) {
    onChange(nextVal);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (!filtered.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIdx];
      if (target) choose(target.value);
    }
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setQuery('');
        }}
        className={`flex w-full items-center justify-between border bg-white text-left transition-[border-color,box-shadow,background-color] duration-150 hover:border-[#cbd5e1] cursor-pointer ${
          pill ? 'gap-2.5 rounded-full pl-2 pr-3 py-1.5' : 'gap-3 rounded-xl px-3.5 py-2.5'
        }`}
        style={{
          minHeight: minHeight ?? (pill ? 40 : 44),
          borderColor: open ? 'var(--color-ink)' : 'var(--color-rule-2)',
          boxShadow: open ? '0 0 0 3px rgba(36, 43, 56, 0.08)' : undefined,
        }}
      >
        <div className={`flex min-w-0 flex-1 items-center ${pill ? 'gap-2' : 'gap-3'}`}>
          {selected?.badge ? (
            <span
              className={`flex shrink-0 items-center justify-center border font-semibold tracking-[0.03em] ${
                pill
                  ? 'h-7 min-w-7 rounded-full px-1.5 text-[10px]'
                  : 'h-8 min-w-10 rounded-lg px-2 text-[10px]'
              }`}
              style={{
                background: 'var(--color-paper)',
                borderColor: 'var(--color-rule)',
                color: 'var(--color-ink)',
              }}
            >
              {selected.badge}
            </span>
          ) : null}

          <div className="min-w-0 flex-1">
            <div
              className={`truncate ${pill ? 'text-[13px] font-semibold' : 'text-sm font-medium'}`}
              style={{ color: selected ? 'var(--color-ink)' : 'var(--color-muted)' }}
            >
              {selected ? (selected.triggerLabel ?? selected.label) : placeholder}
            </div>
            {selected?.sublabel && !(pill && selected.triggerLabel) ? (
              <div className="truncate text-xs" style={{ color: 'var(--color-muted)' }}>
                {selected.sublabel}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {selected?.rightTag ? (
            <span
              className="rounded-md border px-2 py-0.5 text-[11px] font-semibold"
              style={{
                background: 'var(--color-paper)',
                borderColor: 'var(--color-rule)',
                color: 'var(--color-ink-2)',
              }}
            >
              {selected.rightTag}
            </span>
          ) : null}
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
            style={{ color: 'var(--color-muted)' }}
          />
        </div>
      </button>

      {open && menuStyle && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              role="listbox"
              aria-label={ariaLabel || placeholder}
              onKeyDown={handleKeyDown}
              className={`overflow-hidden rounded-2xl border bg-white ${menuWidthClass || ''}`}
              style={menuStyle}
            >
          {showSearch ? (
            <div
              className="flex items-center gap-2 border-b px-3.5 py-2.5"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-muted)' }} />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search…"
                className="w-full min-w-0 bg-transparent text-xs outline-none focus:outline-none"
                style={{ color: 'var(--color-ink)' }}
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear filter"
                  className="cursor-pointer"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="max-h-[256px] overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs" style={{ color: 'var(--color-muted)' }}>
                No matching option
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === activeIdx;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => choose(opt.value)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer"
                    style={{
                      background:
                        isSelected || isHighlighted ? 'var(--color-paper-2)' : 'transparent',
                    }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      {opt.badge ? (
                        <span
                          className="flex h-7 min-w-10 shrink-0 items-center justify-center rounded-lg border px-1.5 text-[10px] font-semibold tracking-[0.03em]"
                          style={{
                            background: 'var(--color-cotton)',
                            borderColor: 'var(--color-rule)',
                            color: 'var(--color-ink)',
                          }}
                        >
                          {opt.badge}
                        </span>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-[13px]"
                          style={{
                            color: 'var(--color-ink)',
                            fontWeight: isSelected ? 600 : 500,
                          }}
                        >
                          {opt.label}
                        </div>
                        {opt.sublabel ? (
                          <div className="truncate text-[11.5px]" style={{ color: 'var(--color-muted)' }}>
                            {opt.sublabel}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {opt.rightTag ? (
                        <span
                          className="text-[11px] font-medium"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          {opt.rightTag}
                        </span>
                      ) : null}
                      {isSelected ? (
                        <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-ink)' }} />
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>,
            document.body
          )
        : null}
    </div>
  );
}
