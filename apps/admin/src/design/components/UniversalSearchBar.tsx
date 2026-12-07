import { useRef, useState } from 'react';
import type { AdminSortOrder, SearchMeta } from '@muslimtube/shared';
import { Button } from './Button';
import { Icon } from './Icon';

export interface QuickFilterOption {
  label: string;
  token: string;
}

export function CopyCodeChip({
  label,
  value,
  onCopied,
}: {
  label: string;
  value: string;
  onCopied?: (label: string) => void;
}) {
  if (!value) return null;
  const shortVal = value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
  return (
    <button
      type="button"
      title={`${label}: ${value} (click to copy)`}
      onClick={() => {
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          void navigator.clipboard.writeText(value).then(() => onCopied?.(label)).catch(() => {});
        }
      }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '1px 7px',
        borderRadius: '999px',
        border: '1px solid var(--stroke)',
        background: 'var(--surface-tint)',
        fontSize: '11px',
        color: 'var(--text-dim)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        cursor: 'pointer',
      }}
    >
      <span style={{ fontWeight: 700 }}>{label}:</span>
      <span>{shortVal}</span>
    </button>
  );
}

interface UniversalSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  sortOrder: AdminSortOrder;
  onSortOrderChange: (dir: AdminSortOrder) => void;
  placeholder?: string;
  localCount: number;
  loadedCount: number;
  quickFilters?: QuickFilterOption[];
  supportsDeepSearch?: boolean;
  searching?: boolean;
  digging?: boolean;
  activeServerQuery?: string;
  searchMeta?: SearchMeta | null;
  onDeepSearch?: () => void;
  onDigDeeper?: () => void;
  onClearSearch?: () => void;
}

const PREFIX_TIPS: Array<{ prefix: string; hint: string }> = [
  { prefix: 'uid:', hint: 'Author / User / Actor UID' },
  { prefix: 'id:', hint: 'Post / Reel / Report / Log ID' },
  { prefix: 'yt:', hint: 'YouTube Shorts link or ID' },
  { prefix: 'email:', hint: 'Google email' },
  { prefix: 'name:', hint: 'Nickname, Google name, title' },
  { prefix: 'type:', hint: 'photo, text, post, reel' },
  { prefix: 'status:', hint: 'approved, hidden, pinned, suspended' },
  { prefix: 'after:', hint: 'YYYY-MM-DD (from date)' },
  { prefix: 'before:', hint: 'YYYY-MM-DD (until date)' },
];

function toggleFilterToken(current: string, token: string): string {
  const parts = current
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const exists = parts.some((p) => p.toLowerCase() === token.toLowerCase());
  if (exists) {
    return parts.filter((p) => p.toLowerCase() !== token.toLowerCase()).join(' ');
  }
  return [...parts, token].join(' ');
}

export function UniversalSearchBar({
  value,
  onChange,
  sortOrder,
  onSortOrderChange,
  placeholder = 'Search UID, ID, email, name, keyword, YouTube link, or uid: yt: after:',
  localCount,
  loadedCount,
  quickFilters = [],
  supportsDeepSearch = false,
  searching = false,
  digging = false,
  activeServerQuery = '',
  searchMeta = null,
  onDeepSearch,
  onDigDeeper,
  onClearSearch,
}: UniversalSearchBarProps) {
  const [showTips, setShowTips] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = value.trim();
  const isShowingServerResults = Boolean(activeServerQuery && searchMeta?.deep);

  const handleInsertPrefix = (prefix: string) => {
    const base = value.trimEnd();
    const next = base ? `${base} ${prefix}` : prefix;
    onChange(next);
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  const handleClear = () => {
    onChange('');
    onClearSearch?.();
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '12px 14px',
        borderRadius: '16px',
        background: 'var(--surface-tint)',
        border: '1px solid var(--stroke)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            position: 'relative',
            flex: '1 1 280px',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              position: 'absolute',
              insetInlineStart: '12px',
              display: 'inline-flex',
              color: 'var(--text-dim)',
              pointerEvents: 'none',
            }}
          >
            <Icon name="search" size={16} />
          </span>
          <input
            ref={inputRef}
            className="adm-input"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && supportsDeepSearch && trimmed && onDeepSearch) {
                e.preventDefault();
                onDeepSearch();
              }
            }}
            placeholder={placeholder}
            aria-label={placeholder}
            style={{
              paddingInlineStart: '36px',
              paddingInlineEnd: value ? '36px' : '12px',
              minHeight: '40px',
              background: 'var(--surface-strong)',
            }}
          />
          {value ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search"
              style={{
                position: 'absolute',
                insetInlineEnd: '8px',
                width: '24px',
                height: '24px',
                borderRadius: '999px',
                border: 'none',
                background: 'var(--emerald-soft)',
                color: 'var(--emerald-deep)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Icon name="close" size={13} />
            </button>
          ) : null}
        </div>

        {/* Date sort direction toggle */}
        <div className="adm-tab-strip" role="group" aria-label="Sort by date">
          <button
            type="button"
            className={`adm-tab-btn ${sortOrder === 'desc' ? 'adm-tab-btn--active' : ''}`}
            onClick={() => onSortOrderChange('desc')}
          >
            Newest first
          </button>
          <button
            type="button"
            className={`adm-tab-btn ${sortOrder === 'asc' ? 'adm-tab-btn--active' : ''}`}
            onClick={() => onSortOrderChange('asc')}
          >
            Oldest first
          </button>
        </div>

        {supportsDeepSearch && onDeepSearch ? (
          <Button
            size="sm"
            variant="primary"
            disabled={!trimmed}
            loading={searching}
            onClick={onDeepSearch}
          >
            <Icon name="search" size={14} />
            Search DB
          </Button>
        ) : null}

        {supportsDeepSearch &&
        isShowingServerResults &&
        searchMeta?.nextDeepCursor !== null &&
        searchMeta?.nextDeepCursor !== undefined &&
        onDigDeeper ? (
          <Button
            size="sm"
            variant="secondary"
            loading={digging}
            onClick={onDigDeeper}
          >
            Dig deeper (+60)
          </Button>
        ) : null}

        <button
          type="button"
          className={`adm-tab-btn ${showTips ? 'adm-tab-btn--active' : ''}`}
          onClick={() => setShowTips((v) => !v)}
          title="Show search powers & filters"
          style={{
            border: '1px solid var(--stroke)',
            background: showTips ? 'var(--emerald-soft)' : 'var(--surface-strong)',
          }}
        >
          Search powers
        </button>
      </div>

      {/* Quick filters + live read-cost & match summary */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        {quickFilters.length > 0 ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-dim)' }}>
              Filters:
            </span>
            {quickFilters.map((qf) => {
              const active = trimmed
                .toLowerCase()
                .split(/\s+/)
                .includes(qf.token.toLowerCase());
              return (
                <button
                  key={qf.token}
                  type="button"
                  onClick={() => onChange(toggleFilterToken(value, qf.token))}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '999px',
                    border: active ? '1px solid var(--emerald)' : '1px solid var(--stroke)',
                    background: active ? 'var(--emerald-soft)' : 'var(--surface-strong)',
                    color: active ? 'var(--emerald-deep)' : 'var(--text-dim)',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {qf.label}
                </button>
              );
            })}
          </div>
        ) : (
          <span />
        )}

        <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>
          {isShowingServerResults ? (
            <span>
              Database search ({activeServerQuery}):{' '}
              <strong style={{ color: 'var(--ink)' }}>{localCount}</strong> shown · scanned{' '}
              {searchMeta?.scannedCount ?? 0}
              {searchMeta?.exactHits ? ` · ${searchMeta.exactHits} exact ID/UID hit` : ''}
              {searchMeta?.nextDeepCursor === null ? ' · Reached end' : ''}
            </span>
          ) : trimmed ? (
            <span>
              Matched <strong style={{ color: 'var(--ink)' }}>{localCount}</strong> of{' '}
              {loadedCount} loaded (0 extra reads)
              {supportsDeepSearch ? ' · Press Enter or click Search DB to scan database' : ''}
            </span>
          ) : (
            <span>
              Showing {loadedCount} item{loadedCount === 1 ? '' : 's'} ({sortOrder === 'asc' ? 'oldest first' : 'newest first'})
            </span>
          )}
        </div>
      </div>

      {showTips ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
            paddingTop: '6px',
            borderTop: '1px dashed var(--stroke)',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--emerald-deep)' }}>
            Click a prefix to insert:
          </span>
          {PREFIX_TIPS.map((tip) => (
            <button
              key={tip.prefix}
              type="button"
              onClick={() => handleInsertPrefix(tip.prefix)}
              style={{
                padding: '4px 9px',
                borderRadius: '10px',
                border: '1px solid var(--stroke)',
                background: 'var(--surface-strong)',
                fontSize: '11.5px',
                color: 'var(--ink)',
                cursor: 'pointer',
              }}
              title={tip.hint}
            >
              <code style={{ color: 'var(--emerald-deep)', fontWeight: 700 }}>{tip.prefix}</code>{' '}
              <span style={{ color: 'var(--text-dim)' }}>{tip.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
