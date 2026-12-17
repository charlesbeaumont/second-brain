import { useEffect, useRef, useState } from 'react'
import { Check, Sparkles } from 'lucide-react'
import { styled, useClient } from '@based'
import { ENTITY_TYPES, type EntityType } from '../../packages/core/entities.js'
import {
  rankEntities,
  type EntitySummary,
  type EntityTag,
} from '../../packages/core/brain-view.js'
import { chipTone, ENTITY_TYPE_LABELS } from './Chip.js'
import type { MruTagMap } from './mru-store.js'

const suggestionCache = new Map<string, EntityTag[]>()

export type ChipPopoverProps = {
  sourceTag: EntityTag | null
  snippetId?: number
  snippetBody?: string
  currentTags: EntityTag[]
  allEntities: EntitySummary[]
  mruTags: MruTagMap
  onMove: (
    from: EntityTag,
    to: { type: EntityType; id?: number; name?: string },
  ) => void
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
  onMove,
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
    const mru = (e: EntitySummary) => mruTags[`${e.type}:${e.id}`] ?? 0
    if (sourceTag === null) {
      return [...allEntities]
        .filter((e) => !e.archivedAt || attached.has(`${e.type}:${e.id}`))
        .sort((a, b) => {
          const aChecked = attached.has(`${a.type}:${a.id}`) ? 1 : 0
          const bChecked = attached.has(`${b.type}:${b.id}`) ? 1 : 0
          if (aChecked !== bChecked) return bChecked - aChecked
          const mruDiff = mru(b) - mru(a)
          if (mruDiff !== 0) return mruDiff
          return b.count - a.count || a.name.localeCompare(b.name)
        })
        .map((e) => `${e.type}:${e.id}`)
    }
    return [...allEntities]
      .filter(
        (e) =>
          !e.archivedAt &&
          !(e.type === sourceTag.type && e.id === sourceTag.id),
      )
      .sort((a, b) => {
        const mruDiff = mru(b) - mru(a)
        if (mruDiff !== 0) return mruDiff
        const sameTypeDiff =
          (a.type === sourceTag.type ? 0 : 1) -
          (b.type === sourceTag.type ? 0 : 1)
        if (sameTypeDiff !== 0) return sameTypeDiff
        return b.count - a.count || a.name.localeCompare(b.name)
      })
      .map((e) => `${e.type}:${e.id}`)
  })

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (sourceTag !== null || !snippetBody) return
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
  }, [client, sourceTag, snippetBody])

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        onClose()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [onClose])

  const attachedByKey = new Map<string, EntityTag>()
  for (const tag of currentTags) attachedByKey.set(`${tag.type}:${tag.id}`, tag)

  const trimmed = query.trim()
  const exactMatch = allEntities.some(
    (e) =>
      e.name.toLowerCase() === trimmed.toLowerCase() ||
      e.slug === trimmed.toLowerCase(),
  )

  const isChecklistMode = sourceTag === null

  let candidates: EntitySummary[]
  if (trimmed) {
    const ranked = rankEntities(allEntities, query)
    candidates = isChecklistMode
      ? ranked
      : ranked.filter(
          (entity) =>
            !(entity.type === sourceTag.type && entity.id === sourceTag.id),
        )
  } else {
    const orderRank = new Map<string, number>()
    for (let i = 0; i < initialOrderKeys.length; i++) {
      orderRank.set(initialOrderKeys[i]!, i)
    }
    const pool = isChecklistMode
      ? allEntities
      : allEntities.filter(
          (entity) =>
            !(entity.type === sourceTag.type && entity.id === sourceTag.id),
        )
    candidates = [...pool].sort((a, b) => {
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

  const commitMove = (entity: EntitySummary) => {
    if (!sourceTag) return
    onMove(sourceTag, { type: entity.type, id: entity.id, name: entity.name })
    onClose()
  }

  const commitCreate = (mode: 'move' | 'add') => {
    if (!trimmed) return
    if (mode === 'move' && sourceTag) {
      onMove(sourceTag, { type: createType, name: trimmed })
      onClose()
      return
    }
    onAdd({ type: createType, name: trimmed })
    setQuery('')
    setSelectedIndex(0)
    setArrowNavigated(false)
    if (sourceTag) onClose()
    else inputRef.current?.focus()
  }

  const commitSelection = () => {
    const picked = visible[clampedIndex]
    if (isChecklistMode) {
      if (picked) toggleChecklistEntity(picked)
      else if (trimmed) commitCreate('add')
    } else {
      if (picked) commitMove(picked)
      else if (trimmed) commitCreate('move')
    }
  }

  const visibleSuggestions =
    isChecklistMode && !trimmed
      ? suggestions.filter((s) => !attachedByKey.has(`${s.type}:${s.id}`))
      : []

  return (
    <div
      ref={rootRef}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        } else if (e.key === 'ArrowDown') {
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
        } else if (e.key === 'Tab' && isChecklistMode) {
          if (visible[clampedIndex] || trimmed) {
            e.preventDefault()
            commitSelection()
          }
        } else if (e.key === ' ' && arrowNavigated && visible[clampedIndex]) {
          e.preventDefault()
          commitSelection()
        }
      }}
      style={{
        position: 'absolute',
        right: 10,
        top: 36,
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
        placeholder={
          sourceTag ? `Move ${sourceTag.name}…` : 'Filter or add label…'
        }
        style={{
          width: '100%',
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
          maxHeight: 260,
          overflowY: 'auto',
          padding: '4px 0px',
        }}
      >
        {visible.map((entity, idx) => {
          const tone = chipTone(entity.type)
          const key = `${entity.type}:${entity.id}`
          const checked = attachedByKey.has(key)

          if (isChecklistMode) {
            return (
              <styled.button
                key={key}
                type="button"
                data-chip-option-index={idx}
                aria-pressed={checked}
                onMouseEnter={() => setSelectedIndex(idx)}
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
                    idx === clampedIndex
                      ? 'var(--surface-hover)'
                      : 'transparent',
                  color: 'var(--fg)',
                  fontSize: 12,
                  textAlign: 'left',
                  cursor: 'pointer',
                  '&:hover': { background: 'var(--surface-hover)' },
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
                <span
                  style={{
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: tone.bg,
                    color: tone.fg,
                    fontSize: 10,
                    fontWeight: 500,
                    flexShrink: 0,
                  }}
                >
                  {ENTITY_TYPE_LABELS[entity.type]}
                </span>
              </styled.button>
            )
          }

          return (
            <div
              key={key}
              data-chip-option-index={idx}
              onMouseEnter={() => setSelectedIndex(idx)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '6px 10px',
                fontSize: 12,
                background:
                  idx === clampedIndex ? 'var(--surface-hover)' : 'transparent',
              }}
            >
              <styled.button
                type="button"
                onClick={() => commitMove(entity)}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'transparent',
                  border: 'none',
                  textAlign: 'left',
                  padding: '2px 0px',
                  fontSize: 12,
                  color: 'var(--fg)',
                  cursor: 'pointer',
                  minWidth: 0,
                  '&:hover': { color: 'var(--accent)' },
                }}
              >
                <span style={{ color: 'var(--fg-dim)', fontSize: 11 }}>
                  Move to
                </span>
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontWeight: 500,
                  }}
                >
                  {entity.name}
                </span>
                <span
                  style={{
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: tone.bg,
                    color: tone.fg,
                    fontSize: 10,
                    fontWeight: 500,
                  }}
                >
                  {ENTITY_TYPE_LABELS[entity.type]}
                </span>
              </styled.button>
              {!checked && (
                <styled.button
                  type="button"
                  onClick={() => {
                    onAdd({
                      type: entity.type,
                      id: entity.id,
                      name: entity.name,
                    })
                    onClose()
                  }}
                  style={{
                    padding: '2px 6px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: 'var(--bg)',
                    color: 'var(--fg-secondary)',
                    fontSize: 11,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    '&:hover': {
                      background: 'var(--surface-active)',
                      color: 'var(--fg)',
                    },
                  }}
                >
                  + Add
                </styled.button>
              )}
            </div>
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
              onClick={() => commitCreate(sourceTag ? 'move' : 'add')}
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
              {sourceTag
                ? `Move to new ${createType}: "${trimmed}"`
                : `+ Create ${createType}: "${trimmed}"`}
            </styled.button>
          </div>
        )}
      </div>

      {isChecklistMode ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 10px',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg)',
            fontSize: 11,
            color: 'var(--fg-dim)',
          }}
        >
          <span>Enter toggle · Esc done</span>
          <styled.button
            type="button"
            onClick={onClose}
            style={{
              padding: '2px 7px',
              borderRadius: 5,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--fg-secondary)',
              fontSize: 11,
              cursor: 'pointer',
              '&:hover': {
                background: 'var(--surface-hover)',
                color: 'var(--fg)',
              },
            }}
          >
            Done
          </styled.button>
        </div>
      ) : (
        <div style={{ borderTop: '1px solid var(--border)' }}>
          <styled.button
            type="button"
            onClick={() => {
              onRemove(sourceTag)
              onClose()
            }}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '7px 12px',
              border: 'none',
              background: 'transparent',
              fontSize: 12,
              textAlign: 'left',
              color: 'var(--danger)',
              cursor: 'pointer',
              '&:hover': { background: 'var(--danger-bg)' },
            }}
          >
            <span>Remove {sourceTag.name}</span>
          </styled.button>
          <styled.button
            type="button"
            onClick={() => {
              onFilter(sourceTag)
              onClose()
            }}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '7px 12px',
              border: 'none',
              background: 'transparent',
              fontSize: 12,
              textAlign: 'left',
              color: 'var(--fg-secondary)',
              cursor: 'pointer',
              '&:hover': {
                background: 'var(--surface-hover)',
                color: 'var(--fg)',
              },
            }}
          >
            <span>Filter {sourceTag.name}</span>
            <span>&gt;</span>
          </styled.button>
        </div>
      )}
    </div>
  )
}
