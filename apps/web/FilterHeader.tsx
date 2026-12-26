import { useState, type RefObject } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { styled } from '@based'
import {
  CLUSTER_MODES,
  parseSearchInput,
  rankEntities,
  stripTrailingTagToken,
  type ClusterMode,
  type EntitySummary,
  type EntityTag,
} from '../../packages/core/brain-view.js'
import { chipTone, ENTITY_TYPE_LABELS } from './Chip.js'
import { pointerMoved } from './use-dismiss.js'

const MODE_META: Record<ClusterMode, { key: string; label: string }> = {
  inbox: { key: '1', label: 'Inbox' },
  date: { key: '2', label: 'Date' },
  person: { key: '3', label: 'People' },
  project: { key: '4', label: 'Projects' },
  topic: { key: '5', label: 'Topics' },
  thread: { key: '6', label: 'Threads' },
  logbook: { key: '7', label: 'Logbook' },
}

const subtleButtonStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  height: 26,
  padding: '0px 9px',
  borderRadius: 7,
  border: '1px solid var(--border)',
  background: 'var(--bg)',
  color: 'var(--fg-secondary)',
  fontSize: 12,
  lineHeight: 1,
  whiteSpace: 'nowrap',
  flexShrink: 0,
  cursor: 'pointer',
  '&:hover': {
    background: 'var(--surface-hover)',
    color: 'var(--fg)',
  },
} as const

export type SearchBarProps = {
  inputRef: RefObject<HTMLInputElement | null>
  rawQuery: string
  pinnedTags: EntityTag[]
  allEntities: EntitySummary[]
  onQueryChange: (next: string) => void
  onPinTag: (tag: EntityTag) => void
  onUnpinTag: (tag: EntityTag) => void
  onClearAll: () => void
  onSubmitTopDirectory?: () => void
}

export const SearchBar = ({
  inputRef,
  rawQuery,
  pinnedTags,
  allEntities,
  onQueryChange,
  onPinTag,
  onUnpinTag,
  onClearAll,
  onSubmitTopDirectory,
}: SearchBarProps) => {
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(0)
  const parsed = parseSearchInput(rawQuery)
  const pinnedKeys = new Set(pinnedTags.map((t) => `${t.type}:${t.id}`))

  const tagSuggestions = parsed.isTagActive
    ? rankEntities(allEntities, parsed.tagQuery)
        .filter((e) => !pinnedKeys.has(`${e.type}:${e.id}`))
        .slice(0, 6)
    : []

  const clampedSuggestionIndex =
    tagSuggestions.length === 0
      ? 0
      : Math.min(selectedSuggestionIndex, tagSuggestions.length - 1)

  return (
    <div style={{ position: 'relative' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 7,
          minHeight: 42,
          padding: '6px 12px',
          borderRadius: 10,
          background: 'var(--surface)',
          border: '1px solid var(--border)',
        }}
      >
        <Search
          size={14}
          strokeWidth={1.75}
          style={{ color: 'var(--fg-dim)', flexShrink: 0 }}
        />

        {pinnedTags.map((tag) => {
          const tone = chipTone(tag.type)
          return (
            <styled.button
              key={`${tag.type}:${tag.id}`}
              type="button"
              onClick={() => onUnpinTag(tag)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                height: 24,
                padding: '0px 8px',
                borderRadius: 999,
                border: 'none',
                background: tone.bg,
                color: tone.fg,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                '&:hover': { filter: 'brightness(0.95)' },
              }}
            >
              <span>{tag.name}</span>
              <X size={11} strokeWidth={2} />
            </styled.button>
          )
        })}

        <input
          ref={inputRef}
          value={rawQuery}
          onChange={(e) => {
            onQueryChange(e.target.value)
            setSelectedSuggestionIndex(0)
          }}
          placeholder="Search snippets, or # to filter by tag..."
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !rawQuery && pinnedTags.length > 0) {
              const last = pinnedTags[pinnedTags.length - 1]
              if (last) onUnpinTag(last)
            } else if (
              e.key === 'ArrowDown' &&
              parsed.isTagActive &&
              tagSuggestions.length > 0
            ) {
              e.preventDefault()
              setSelectedSuggestionIndex(
                (clampedSuggestionIndex + 1) % tagSuggestions.length,
              )
            } else if (
              e.key === 'ArrowUp' &&
              parsed.isTagActive &&
              tagSuggestions.length > 0
            ) {
              e.preventDefault()
              setSelectedSuggestionIndex(
                (clampedSuggestionIndex - 1 + tagSuggestions.length) %
                  tagSuggestions.length,
              )
            } else if (
              (e.key === 'Enter' || e.key === 'Tab') &&
              parsed.isTagActive &&
              tagSuggestions[clampedSuggestionIndex]
            ) {
              e.preventDefault()
              const chosen = tagSuggestions[clampedSuggestionIndex]
              onPinTag({
                id: chosen.id,
                type: chosen.type,
                name: chosen.name,
                slug: chosen.slug,
              })
              onQueryChange(stripTrailingTagToken(rawQuery))
              setSelectedSuggestionIndex(0)
            } else if (
              e.key === 'Enter' &&
              !parsed.isTagActive &&
              onSubmitTopDirectory
            ) {
              e.preventDefault()
              onSubmitTopDirectory()
            } else if (e.key === 'Escape') {
              e.stopPropagation()
              if (rawQuery) onQueryChange('')
              else if (pinnedTags.length > 0) onClearAll()
              inputRef.current?.blur()
            }
          }}
          style={{
            flex: 1,
            minWidth: 140,
            height: 28,
            border: 'none',
            background: 'transparent',
            color: 'var(--fg)',
            fontSize: 14,
            lineHeight: 1.4,
            outline: 'none',
            padding: 0,
          }}
        />

        {(rawQuery || pinnedTags.length > 0) && (
          <styled.button
            type="button"
            onClick={onClearAll}
            style={subtleButtonStyle}
          >
            Clear
          </styled.button>
        )}
      </div>

      {parsed.isTagActive && (
        <div
          data-tag-list
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '100%',
            marginTop: 4,
            background: 'var(--surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: 10,
            boxShadow: 'var(--shadow-popover)',
            zIndex: 35,
            overflow: 'hidden',
          }}
        >
          {tagSuggestions.length === 0 ? (
            <div
              style={{
                padding: '10px 12px',
                fontSize: 12,
                color: 'var(--fg-dim)',
              }}
            >
              No matching tags for &quot;#{parsed.tagQuery}&quot;
            </div>
          ) : (
            tagSuggestions.map((entity, idx) => {
              const tone = chipTone(entity.type)
              const selected = idx === clampedSuggestionIndex
              return (
                <styled.button
                  key={`${entity.type}:${entity.id}`}
                  type="button"
                  data-selected={selected || undefined}
                  onMouseMove={(e) => {
                    if (pointerMoved(e)) setSelectedSuggestionIndex(idx)
                  }}
                  onClick={() => {
                    onPinTag({
                      id: entity.id,
                      type: entity.type,
                      name: entity.name,
                      slug: entity.slug,
                    })
                    onQueryChange(stripTrailingTagToken(rawQuery))
                    setSelectedSuggestionIndex(0)
                    inputRef.current?.focus()
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '7px 12px',
                    border: 'none',
                    background: selected
                      ? 'var(--surface-hover)'
                      : 'transparent',
                    color: 'var(--fg)',
                    fontSize: 13,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span style={{ fontWeight: 500 }}>{entity.name}</span>
                    <span
                      style={{
                        padding: '1px 7px',
                        borderRadius: 999,
                        background: tone.bg,
                        color: tone.fg,
                        fontSize: 11,
                        fontWeight: 500,
                      }}
                    >
                      {ENTITY_TYPE_LABELS[entity.type]}
                    </span>
                  </span>
                  <span style={{ color: 'var(--fg-dim)', fontSize: 11 }}>
                    {selected ? 'Enter to pin · ' : ''}
                    {entity.count}
                  </span>
                </styled.button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

export type ClusterTabsProps = {
  clusterMode: ClusterMode
  openThreadCount: number
  inboxCount: number
  onSelectMode: (mode: ClusterMode) => void
  onOpenCapture: () => void
}

export const ClusterTabs = ({
  clusterMode,
  openThreadCount,
  inboxCount,
  onSelectMode,
  onOpenCapture,
}: ClusterTabsProps) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 10,
      paddingBottom: 10,
      borderBottom: '1px solid var(--border)',
      flexWrap: 'nowrap',
    }}
  >
    <div
      className="no-scrollbar"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        flexWrap: 'nowrap',
        overflowX: 'auto',
        minWidth: 0,
        flex: 1,
        scrollbarWidth: 'none',
      }}
    >
      {CLUSTER_MODES.map((mode) => {
        const meta = MODE_META[mode]
        const badge =
          mode === 'thread' && openThreadCount > 0
            ? openThreadCount
            : mode === 'inbox' && inboxCount > 0
              ? inboxCount
              : null
        const active = clusterMode === mode
        return (
          <styled.button
            key={mode}
            type="button"
            tabIndex={-1}
            onClick={() => onSelectMode(mode)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 9px',
              borderRadius: 7,
              border: 'none',
              background: active ? 'var(--surface-active)' : 'transparent',
              color: active ? 'var(--fg)' : 'var(--fg-secondary)',
              fontSize: 13,
              fontWeight: 500,
              whiteSpace: 'nowrap',
              flexShrink: 0,
              cursor: 'pointer',
              '&:hover': {
                background: active
                  ? 'var(--surface-active)'
                  : 'var(--surface-hover)',
                color: 'var(--fg)',
              },
            }}
          >
            <span style={{ color: 'var(--fg-dim)', fontSize: 11 }}>
              {meta.key}
            </span>
            <span>{meta.label}</span>
            {badge !== null && (
              <span style={{ color: 'var(--fg-dim)', fontSize: 11 }}>
                ({badge})
              </span>
            )}
          </styled.button>
        )
      })}
    </div>

    <styled.button
      type="button"
      tabIndex={-1}
      onClick={onOpenCapture}
      style={subtleButtonStyle}
    >
      <Plus size={13} strokeWidth={2} />
      <span>New</span>
      <span style={{ color: 'var(--fg-dim)', fontSize: 11 }}>c</span>
    </styled.button>
  </div>
)
