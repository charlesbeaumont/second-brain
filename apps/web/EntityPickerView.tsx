import { styled } from '@based'
import {
  formatDay,
  type DirectoryItem,
  type EntityTag,
} from '../../packages/core/brain-view.js'
import type { EntityType } from '../../packages/core/entities.js'

const PLURAL_LABEL: Record<EntityType, string> = {
  person: 'People',
  project: 'Projects',
  topic: 'Topics',
}

export type EntityPickerViewProps = {
  type: EntityType
  today: number
  emptyLabel: string | null
  items: DirectoryItem[]
  focusedIndex: number
  onSelect: (tag: EntityTag) => void
  onHoverIndex: (index: number, x: number, y: number) => void
  onShowAll: () => void
}

type Entry = { item: DirectoryItem; idx: number }

export const EntityPickerView = ({
  type,
  today,
  emptyLabel,
  items,
  focusedIndex,
  onSelect,
  onHoverIndex,
  onShowAll,
}: EntityPickerViewProps) => {
  const indexed: Entry[] = items.map((item, idx) => ({ item, idx }))
  const active = indexed.filter((e) => !e.item.archivedAt)
  const archived = indexed.filter((e) => Boolean(e.item.archivedAt))
  const isPersonal = (e: Entry) => e.item.scope === 'personal'
  // Search results are ranked across scopes, and the arrow keys follow that order
  const hasScopeSplit =
    type !== 'person' &&
    active.some(isPersonal) &&
    !active.some(
      (e, i) => i > 0 && isPersonal(active[i - 1]!) && !isPersonal(e),
    )

  const sections = [
    ...(hasScopeSplit
      ? [
          {
            key: 'work',
            title: 'Work',
            entries: active.filter((e) => !isPersonal(e)),
          },
          {
            key: 'personal',
            title: 'Personal',
            entries: active.filter(isPersonal),
          },
        ]
      : [{ key: 'active', title: 'Active', entries: active }]),
    { key: 'archived', title: 'Archived', entries: archived },
  ].filter((section) => section.entries.length > 0)

  const renderRow = ({ item, idx }: Entry) => (
    <styled.button
      key={item.id}
      type="button"
      tabIndex={-1}
      data-directory-index={idx}
      data-entity-archived={item.archivedAt ? 'true' : undefined}
      aria-current={idx === focusedIndex}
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
        width: '100%',
        display: 'flex',
        alignItems: 'baseline',
        gap: 12,
        padding: '8px 10px',
        border: 'none',
        borderRadius: 6,
        background:
          idx === focusedIndex ? 'var(--surface-hover)' : 'transparent',
        color: 'var(--fg)',
        fontSize: 13,
        textAlign: 'left',
        cursor: 'pointer',
        opacity: item.archivedAt ? 0.62 : 1,
      }}
    >
      <span
        style={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        <span data-entity-name>{item.name}</span>
        {item.role && (
          <span style={{ marginLeft: 8, color: 'var(--fg-dim)', fontSize: 12 }}>
            {item.role}
          </span>
        )}
      </span>
      {item.openThreadCount > 0 && (
        <span
          title={`${item.openThreadCount} open thread${item.openThreadCount === 1 ? '' : 's'}`}
          style={{ flexShrink: 0, color: 'var(--accent)', fontSize: 11 }}
        >
          {item.openThreadCount} open
        </span>
      )}
      <span
        title={`${item.count} snippet${item.count === 1 ? '' : 's'}`}
        style={{
          flexShrink: 0,
          width: 28,
          textAlign: 'right',
          color: 'var(--fg-secondary)',
          fontSize: 11,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {item.count > 0 ? item.count : ''}
      </span>
      <span
        style={{
          flexShrink: 0,
          width: 68,
          textAlign: 'right',
          color: 'var(--fg-dim)',
          fontSize: 11,
        }}
      >
        {item.latestAt > 0 ? formatDay(item.latestAt, today) : ''}
      </span>
    </styled.button>
  )

  if (sections.length === 0) {
    return (
      <div
        style={{
          padding: '46px 0px 32px',
          textAlign: 'center',
          color: 'var(--fg-dim)',
          fontSize: 13,
        }}
      >
        {emptyLabel ?? `No ${PLURAL_LABEL[type].toLowerCase()} yet.`}
      </div>
    )
  }

  return (
    <div style={{ paddingTop: 10 }}>
      {sections.map((section, index) => (
        <div
          key={section.key}
          data-entity-section={section.key}
          style={{ marginTop: index > 0 ? 20 : 0 }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 24,
              marginBottom: 4,
              fontSize: 12,
              color: 'var(--fg-secondary)',
            }}
          >
            <span style={{ fontWeight: 500 }}>
              {section.title}
              <span
                style={{
                  marginLeft: 6,
                  color: 'var(--fg-dim)',
                  fontWeight: 400,
                }}
              >
                {section.entries.length}
              </span>
            </span>
            {index === 0 && (
              <styled.button
                type="button"
                tabIndex={-1}
                onClick={onShowAll}
                style={{
                  padding: '3px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--fg-dim)',
                  fontSize: 11,
                  cursor: 'pointer',
                  '&:hover': {
                    background: 'var(--surface-hover)',
                    color: 'var(--fg)',
                  },
                }}
              >
                Show all snippets
              </styled.button>
            )}
          </div>
          {section.entries.map(renderRow)}
        </div>
      ))}
    </div>
  )
}
