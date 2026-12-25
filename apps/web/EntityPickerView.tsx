import type { RefObject } from 'react'
import { styled } from '@based'
import type {
  DirectoryItem,
  EntityTag,
} from '../../packages/core/brain-view.js'
import type { EntityType } from '../../packages/core/entities.js'
import { chipTone } from './Chip.js'

const PLURAL_LABEL: Record<EntityType, string> = {
  person: 'People',
  project: 'Projects',
  topic: 'Topics',
}

const formatShortDate = (ts: number): string => {
  if (!ts) return ''
  const d = new Date(ts)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  const base = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return sameYear ? base : `${base} '${String(d.getFullYear()).slice(-2)}`
}

export type EntityPickerViewProps = {
  type: EntityType
  emptyLabel: string | null
  items: DirectoryItem[]
  focusedIndex: number
  gridRef: RefObject<HTMLDivElement | null>
  showExpandedAll: boolean
  onSelect: (tag: EntityTag) => void
  onHoverIndex: (index: number, x: number, y: number) => void
  onToggleExpandedAll: () => void
}

export const EntityPickerView = ({
  type,
  emptyLabel,
  items,
  focusedIndex,
  gridRef,
  showExpandedAll,
  onSelect,
  onHoverIndex,
  onToggleExpandedAll,
}: EntityPickerViewProps) => {
  const tone = chipTone(type)
  const indexed = items.map((item, idx) => ({ item, idx }))
  const activeEntries = indexed.filter((e) => !e.item.archivedAt)
  const archivedEntries = indexed.filter((e) => Boolean(e.item.archivedAt))

  const hasScopeSplit =
    (type === 'project' || type === 'topic') &&
    activeEntries.some((e) => e.item.scope === 'personal')
  const workEntries = hasScopeSplit
    ? activeEntries.filter((e) => (e.item.scope ?? 'work') !== 'personal')
    : activeEntries
  const personalEntries = hasScopeSplit
    ? activeEntries.filter((e) => e.item.scope === 'personal')
    : []

  const renderCard = ({ item, idx }: { item: DirectoryItem; idx: number }) => {
    const isFocused = idx === focusedIndex
    const isArchived = Boolean(item.archivedAt)
    return (
      <styled.button
        key={item.id}
        type="button"
        tabIndex={-1}
        data-directory-index={idx}
        data-entity-archived={isArchived ? 'true' : undefined}
        onMouseMove={(e) => onHoverIndex(idx, e.clientX, e.clientY)}
        onClick={() =>
          onSelect({
            id: item.id,
            type: item.type,
            name: item.name,
            slug: item.slug,
          })
        }
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '10px 12px',
          borderRadius: 9,
          border: isFocused
            ? '1px solid var(--accent)'
            : '1px solid var(--border)',
          background: isFocused ? 'var(--surface-hover)' : 'var(--surface)',
          color: 'var(--fg)',
          textAlign: 'left',
          cursor: 'pointer',
          scrollMarginTop: 140,
          scrollMarginBottom: 64,
          outline: 'none',
          opacity: isArchived ? 0.62 : 1,
          '&:hover': {
            background: 'var(--surface-hover)',
            border: isFocused
              ? '1px solid var(--accent)'
              : '1px solid var(--border-strong)',
          },
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 500,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {item.name}
          </div>
          {(item.role ||
            (!hasScopeSplit &&
              (item.type === 'project' || item.type === 'topic') &&
              item.scope === 'personal') ||
            item.latestAt > 0) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
                color: 'var(--fg-dim)',
                marginTop: 2,
                overflow: 'hidden',
                whiteSpace: 'nowrap',
              }}
            >
              {(item.role ||
                (!hasScopeSplit &&
                  (item.type === 'project' || item.type === 'topic') &&
                  item.scope === 'personal')) && (
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {item.role ?? 'Personal'}
                </span>
              )}
              {item.latestAt > 0 && (
                <span
                  style={{
                    fontSize: 10.5,
                    opacity: 0.78,
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {item.role ||
                  (!hasScopeSplit &&
                    (item.type === 'project' || item.type === 'topic') &&
                    item.scope === 'personal')
                    ? `· ${formatShortDate(item.latestAt)}`
                    : formatShortDate(item.latestAt)}
                </span>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
          }}
        >
          {item.openThreadCount > 0 && (
            <span
              title={`${item.openThreadCount} open thread${item.openThreadCount === 1 ? '' : 's'}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                color: 'var(--accent)',
                fontWeight: 500,
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 999,
                  background: 'var(--accent)',
                }}
              />
              {item.openThreadCount}
            </span>
          )}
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
            {item.count}
          </span>
        </div>
      </styled.button>
    )
  }

  const gridStyle = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
    gap: 8,
  } as const

  const sectionHeaderStyle = {
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 0.6,
    textTransform: 'uppercase' as const,
    color: 'var(--fg-dim)',
    margin: '16px 0px 8px',
  }

  return (
    <div style={{ paddingTop: 14 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: 0.6,
            textTransform: 'uppercase',
            color: 'var(--fg-secondary)',
          }}
        >
          {PLURAL_LABEL[type]} ({activeEntries.length})
        </span>
        <styled.button
          type="button"
          tabIndex={-1}
          onClick={onToggleExpandedAll}
          style={{
            padding: '3px 8px',
            borderRadius: 6,
            border: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--fg-secondary)',
            fontSize: 11,
            cursor: 'pointer',
            '&:hover': {
              background: 'var(--surface-hover)',
              color: 'var(--fg)',
            },
          }}
        >
          {showExpandedAll ? 'Pick one' : 'Show all snippets'}
        </styled.button>
      </div>

      {items.length === 0 ? (
        <div
          style={{
            padding: '32px 0px',
            textAlign: 'center',
            color: 'var(--fg-dim)',
            fontSize: 13,
          }}
        >
          {emptyLabel ?? `No ${PLURAL_LABEL[type].toLowerCase()} yet.`}
        </div>
      ) : (
        <>
          {hasScopeSplit ? (
            <>
              {workEntries.length > 0 && (
                <div data-entity-section="work">
                  <div style={{ ...sectionHeaderStyle, marginTop: 4 }}>
                    Work ({workEntries.length})
                  </div>
                  <div ref={gridRef} style={gridStyle}>
                    {workEntries.map(renderCard)}
                  </div>
                </div>
              )}
              {personalEntries.length > 0 && (
                <div data-entity-section="personal">
                  <div
                    style={{
                      ...sectionHeaderStyle,
                      marginTop: workEntries.length > 0 ? 18 : 4,
                    }}
                  >
                    Personal ({personalEntries.length})
                  </div>
                  <div
                    ref={workEntries.length === 0 ? gridRef : undefined}
                    style={gridStyle}
                  >
                    {personalEntries.map(renderCard)}
                  </div>
                </div>
              )}
            </>
          ) : (
            activeEntries.length > 0 && (
              <div ref={gridRef} style={gridStyle}>
                {activeEntries.map(renderCard)}
              </div>
            )
          )}

          {archivedEntries.length > 0 && (
            <div data-entity-section="archived">
              <div style={sectionHeaderStyle}>
                Archived ({archivedEntries.length})
              </div>
              <div
                ref={activeEntries.length === 0 ? gridRef : undefined}
                style={gridStyle}
              >
                {archivedEntries.map(renderCard)}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
