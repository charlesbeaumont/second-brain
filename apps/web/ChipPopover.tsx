import { useEffect, useRef, useState } from 'react'
import { Check, Sparkles } from 'lucide-react'
import { styled, useClient } from '@based'
import { ENTITY_TYPES, type EntityType } from '../../packages/core/entities.js'
import {
  rankEntities,
  type EntitySummary,
  type EntityTag,
} from '../../packages/core/brain-view.js'
import { chipTone, ENTITY_TYPE_LABELS, TypeLabel } from './Chip.js'
import type { MruTagMap } from './mru-store.js'
import { pointerMoved, useDismiss } from './use-dismiss.js'
import { usePlacement } from './use-placement.js'

const suggestionCache = new Map<string, EntityTag[]>()

export type ChipPopoverProps = {
  sourceTag: EntityTag | null
  snippetId?: number
  snippetBody?: string
  currentTags: EntityTag[]
  allEntities: EntitySummary[]
  mruTags: MruTagMap
  onAdd: (to: { type: EntityType; id?: number; name?: string }) => void
  onRemove: (tag: EntityTag) => void
  onFilter: (tag: EntityTag) => void
  onClose: () => void
}

export const ChipPopover = ({
  sourceTag,
  snippetId,
  snippetBody,
  currentTags,
  allEntities,
  mruTags,
  onAdd,
  onRemove,
  onFilter,
  onClose,
}: ChipPopoverProps) => {
  const client = useClient()
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [suggestions, setSuggestions] = useState<EntityTag[]>(() =>
    snippetBody ? (suggestionCache.get(snippetBody) ?? []) : [],
  )
  const [arrowNavigated, setArrowNavigated] = useState(false)
  const [createType, setCreateType] = useState<EntityType>(
    sourceTag?.type ?? 'project',
  )
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // Freeze initial empty-query ordering on mount so toggling checkboxes never
  // jumps or re-sorts the list while the popover is open.
  const [initialOrderKeys] = useState<string[]>(() => {
    const attached = new Set(currentTags.map((t) => `${t.type}:${t.id}`))
    const sourceKey = sourceTag && `${sourceTag.type}:${sourceTag.id}`
    const rank = (key: string) =>
      key === sourceKey ? 2 : attached.has(key) ? 1 : 0
    return allEntities
      .map((entity) => ({ entity, key: `${entity.type}:${entity.id}` }))
      .filter(({ entity, key }) => !entity.archivedAt || attached.has(key))
      .sort(
        (a, b) =>
          rank(b.key) - rank(a.key) ||
          (mruTags[b.key] ?? 0) - (mruTags[a.key] ?? 0) ||
          b.entity.count - a.entity.count ||
          a.entity.name.localeCompare(b.entity.name),
      )
      .map(({ key }) => key)
  })

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!snippetBody) return
    const cleanBody = snippetBody.trim()
    if (cleanBody.length < 4) return
    const cached = suggestionCache.get(snippetBody)
    if (cached) {
      setSuggestions(cached)
      return
    }
    let cancelled = false
    void client
      .call('suggest-tags', {
        ...(snippetId ? { snippetId } : {}),
        body: cleanBody,
        excludeKeys: currentTags.map((t) => `${t.type}:${t.slug}`),
      })
      .then((res) => {
        if (cancelled) return
        if (res.enabled) {
          suggestionCache.set(snippetBody, res.suggestions)
          setSuggestions(res.suggestions)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [client, snippetBody])

  useDismiss(rootRef, onClose)
  const placement = usePlacement(rootRef)

  const attachedByKey = new Map<string, EntityTag>()
  for (const tag of currentTags) attachedByKey.set(`${tag.type}:${tag.id}`, tag)

  const trimmed = query.trim()
  const exactMatch = allEntities.some(
    (e) =>
      e.name.toLowerCase() === trimmed.toLowerCase() ||
      e.slug === trimmed.toLowerCase(),
  )

  let candidates: EntitySummary[]
  if (trimmed) {
    candidates = rankEntities(allEntities, query)
  } else {
    const orderRank = new Map(initialOrderKeys.map((key, i) => [key, i]))
    candidates = [...allEntities].sort((a, b) => {
      const ra = orderRank.get(`${a.type}:${a.id}`) ?? Number.MAX_SAFE_INTEGER
      const rb = orderRank.get(`${b.type}:${b.id}`) ?? Number.MAX_SAFE_INTEGER
      return ra - rb || a.name.localeCompare(b.name)
    })
  }

  const visible = candidates.slice(0, 16)
  const clampedIndex =
    visible.length > 0 ? Math.min(selectedIndex, visible.length - 1) : 0

  const scrollOptionIntoView = (nextIdx: number) => {
    const list = listRef.current
    if (!list) return
    const el = list.querySelector(`[data-chip-option-index="${nextIdx}"]`)
    if (!(el instanceof HTMLElement)) return
    const listRect = list.getBoundingClientRect()
    const elRect = el.getBoundingClientRect()
    if (elRect.top < listRect.top) {
      list.scrollTop = Math.max(
        0,
        list.scrollTop + (elRect.top - listRect.top) - 4,
      )
    } else if (elRect.bottom > listRect.bottom) {
      list.scrollTop += elRect.bottom - listRect.bottom + 4
    }
  }

  const toggleChecklistEntity = (entity: EntitySummary) => {
    const key = `${entity.type}:${entity.id}`
    const existing = attachedByKey.get(key)
    if (existing) onRemove(existing)
    else onAdd({ type: entity.type, id: entity.id, name: entity.name })
    if (trimmed) {
      setQuery('')
      setSelectedIndex(0)
      setArrowNavigated(false)
    }
    inputRef.current?.focus()
  }

  const commitCreate = () => {
    if (!trimmed) return
    onAdd({ type: createType, name: trimmed })
    setQuery('')
    setSelectedIndex(0)
    setArrowNavigated(false)
    inputRef.current?.focus()
  }

  const commitSelection = () => {
    const picked = visible[clampedIndex]
    if (picked) toggleChecklistEntity(picked)
    else commitCreate()
  }

  const visibleSuggestions = !trimmed
    ? suggestions.filter((s) => !attachedByKey.has(`${s.type}:${s.id}`))
    : []

  return (
    <div
      ref={rootRef}
      data-label-popover
      onMouseDown={(e) => {
        if (e.target !== inputRef.current) e.preventDefault()
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          const next = Math.min(
            clampedIndex + 1,
            Math.max(visible.length - 1, 0),
          )
          setSelectedIndex(next)
          setArrowNavigated(true)
          scrollOptionIntoView(next)
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          const prev = Math.max(clampedIndex - 1, 0)
          setSelectedIndex(prev)
          setArrowNavigated(true)
          scrollOptionIntoView(prev)
        } else if (e.key === 'Enter') {
          e.preventDefault()
          commitSelection()
        } else if (e.key === 'Tab') {
          if (visible[clampedIndex] || trimmed) {
            e.preventDefault()
            commitSelection()
          }
        } else if (
          e.key === ' ' &&
          (arrowNavigated || !trimmed) &&
          visible[clampedIndex]
        ) {
          e.preventDefault()
          commitSelection()
        }
      }}
      style={{
        position: 'absolute',
        right: 10,
        ...placement,
        display: 'flex',
        flexDirection: 'column',
        width: 280,
        background: 'var(--surface)',
        border: '1px solid var(--border-strong)',
        borderRadius: 10,
        boxShadow: 'var(--shadow-popover)',
        zIndex: 40,
        overflow: 'hidden',
      }}
    >
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setSelectedIndex(0)
          setArrowNavigated(false)
        }}
        placeholder="Filter or add label…"
        style={{
          width: '100%',
          flexShrink: 0,
          padding: '9px 12px',
          border: 'none',
          borderBottom: '1px solid var(--border)',
          background: 'transparent',
          color: 'var(--fg)',
          fontSize: 13,
          outline: 'none',
        }}
      />

      {visibleSuggestions.length > 0 && (
        <div
          data-suggested-tags
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            flexShrink: 0,
            gap: 5,
            padding: '6px 10px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg)',
          }}
        >
          <Sparkles
            size={11}
            strokeWidth={1.9}
            style={{ color: 'var(--fg-dim)', flexShrink: 0 }}
          />
          {visibleSuggestions.map((tag) => {
            const tone = chipTone(tag.type)
            return (
              <styled.button
                key={`sug:${tag.type}:${tag.id}`}
                type="button"
                onClick={() => {
                  onAdd({ type: tag.type, id: tag.id, name: tag.name })
                  inputRef.current?.focus()
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  padding: '2px 7px',
                  borderRadius: 999,
                  border: '1px dashed var(--border-strong)',
                  background: tone.bg,
                  color: tone.fg,
                  fontSize: 11,
                  fontWeight: 500,
                  cursor: 'pointer',
                  '&:hover': { filter: 'brightness(0.95)' },
                }}
              >
                <span>+ {tag.name}</span>
              </styled.button>
            )
          })}
        </div>
      )}

      <div
        ref={listRef}
        style={{
          position: 'relative',
          flex: '1 1 auto',
          minHeight: 0,
          maxHeight: 260,
          overflowY: 'auto',
          padding: '4px 0px',
        }}
      >
        {visible.map((entity, idx) => {
          const key = `${entity.type}:${entity.id}`
          const checked = attachedByKey.has(key)

          return (
            <styled.button
              key={key}
              type="button"
              data-chip-option-index={idx}
              aria-pressed={checked}
              onMouseMove={(e) => {
                if (pointerMoved(e)) setSelectedIndex(idx)
              }}
              onClick={() => toggleChecklistEntity(entity)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '6px 10px',
                border: 'none',
                background:
                  idx === clampedIndex ? 'var(--surface-hover)' : 'transparent',
                color: 'var(--fg)',
                fontSize: 12,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <span
                  style={{
                    width: 15,
                    height: 15,
                    borderRadius: 4,
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: checked
                      ? '1.5px solid var(--accent)'
                      : '1.5px solid var(--border-strong)',
                    background: checked ? 'var(--accent)' : 'transparent',
                    color: 'var(--accent-fg)',
                  }}
                >
                  {checked && <Check size={10} strokeWidth={2.5} />}
                </span>
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontWeight: checked ? 600 : 400,
                  }}
                >
                  {entity.name}
                </span>
              </span>
              <TypeLabel type={entity.type} />
            </styled.button>
          )
        })}

        {trimmed && !exactMatch && (
          <div
            style={{
              padding: '6px 10px',
              borderTop:
                visible.length > 0 ? '1px solid var(--border)' : 'none',
            }}
          >
            <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
              {ENTITY_TYPES.map((type) => (
                <styled.button
                  key={type}
                  type="button"
                  onClick={() => setCreateType(type)}
                  style={{
                    padding: '2px 6px',
                    borderRadius: 6,
                    border:
                      createType === type
                        ? '1px solid var(--accent)'
                        : '1px solid var(--border)',
                    background:
                      createType === type ? 'var(--accent-bg)' : 'var(--bg)',
                    color:
                      createType === type
                        ? 'var(--accent)'
                        : 'var(--fg-secondary)',
                    fontSize: 11,
                    cursor: 'pointer',
                    '&:hover': {
                      background: 'var(--surface-active)',
                      color: 'var(--fg)',
                    },
                  }}
                >
                  {ENTITY_TYPE_LABELS[type]}
                </styled.button>
              ))}
            </div>
            <styled.button
              type="button"
              onClick={commitCreate}
              style={{
                width: '100%',
                padding: '5px 8px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--fg)',
                fontSize: 11,
                textAlign: 'left',
                cursor: 'pointer',
                '&:hover': { background: 'var(--surface-active)' },
              }}
            >
              {`+ Create ${createType}: "${trimmed}"`}
            </styled.button>
          </div>
        )}
      </div>

      <div
        style={{
          flexShrink: 0,
          marginTop: 'auto',
          borderTop: '1px solid var(--border)',
          background: 'var(--bg)',
        }}
      >
        {sourceTag && (
          <styled.button
            type="button"
            onClick={() => {
              onFilter(sourceTag)
              onClose()
            }}
            style={{
              display: 'block',
              width: '100%',
              padding: '7px 10px 3px',
              border: 'none',
              background: 'transparent',
              color: 'var(--fg-secondary)',
              fontSize: 12,
              textAlign: 'left',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              '&:hover': { color: 'var(--fg)' },
            }}
          >
            Filter by {sourceTag.name}
          </styled.button>
        )}
        <div
          style={{
            padding: '6px 10px',
            fontSize: 11,
            color: 'var(--fg-dim)',
          }}
        >
          Enter or Space toggle · Escape done
        </div>
      </div>
    </div>
  )
}
