import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { styled } from '@based'
import {
  rankEntities,
  type EntitySummary,
  type EntityTag,
} from '../../packages/core/brain-view.js'
import type { EntityType, SnippetKind } from '../../packages/core/entities.js'
import {
  clearCaptureDraft,
  loadCaptureDraft,
  saveCaptureDraft,
} from './capture-draft.js'
import { chipTone, ENTITY_TYPE_LABELS } from './Chip.js'

export type DraftTag = {
  key: string
  type: EntityType
  id?: number
  name: string
}

export type CapturePopoverProps = {
  initialTags: EntityTag[]
  allEntities: EntitySummary[]
  onSubmit: (draft: {
    body: string
    kind: SnippetKind
    tags: DraftTag[]
  }) => void
  onClose: () => void
}

const pillStyle = {
  padding: '4px 10px',
  borderRadius: 999,
  border: '1px solid var(--border)',
  background: 'transparent',
  color: 'var(--fg-secondary)',
  fontSize: 12,
  cursor: 'pointer',
  '&:hover': { background: 'var(--surface-hover)', color: 'var(--fg)' },
} as const

export const CapturePopover = ({
  initialTags,
  allEntities,
  onSubmit,
  onClose,
}: CapturePopoverProps) => {
  const [draft] = useState(loadCaptureDraft)
  const [body, setBody] = useState(draft?.body ?? '')
  const [kind, setKind] = useState<SnippetKind>(draft?.kind ?? 'thought')
  const [tagQuery, setTagQuery] = useState('')
  const [tags, setTags] = useState<DraftTag[]>(
    () =>
      draft?.tags ??
      initialTags.map((tag) => ({
        key: `${tag.type}:${tag.id}`,
        type: tag.type,
        id: tag.id,
        name: tag.name,
      })),
  )
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = textareaRef.current
    el?.focus()
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [])

  useEffect(() => {
    saveCaptureDraft({ body, kind, tags })
  }, [body, kind, tags])

  const selectedKeys = new Set(tags.map((t) => t.key))
  const suggestions = tagQuery.trim()
    ? rankEntities(allEntities, tagQuery)
        .filter((e) => !selectedKeys.has(`${e.type}:${e.id}`))
        .slice(0, 5)
    : []

  const submit = () => {
    if (!body.trim()) return
    clearCaptureDraft()
    onSubmit({ body, kind, tags })
    onClose()
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.35)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '84px 16px 24px',
        zIndex: 60,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            if (tagQuery) setTagQuery('')
            else onClose()
          }
        }}
        style={{
          width: '100%',
          maxWidth: 620,
          background: 'var(--surface)',
          border: '1px solid var(--border-strong)',
          borderRadius: 12,
          boxShadow: 'var(--shadow-popover)',
          padding: 16,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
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
            New capture
          </span>
          <styled.button
            type="button"
            aria-label="Close capture"
            onClick={onClose}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 4,
              border: 'none',
              borderRadius: 6,
              background: 'transparent',
              color: 'var(--fg-dim)',
              cursor: 'pointer',
              '&:hover': {
                background: 'var(--surface-hover)',
                color: 'var(--fg)',
              },
            }}
          >
            <X size={14} strokeWidth={1.75} />
          </styled.button>
        </div>

        <textarea
          ref={textareaRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Capture verbatim thought, decision, or active thread..."
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
              e.preventDefault()
              submit()
            }
          }}
          style={{
            width: '100%',
            minHeight: 84,
            resize: 'vertical',
            border: 'none',
            background: 'transparent',
            color: 'var(--fg)',
            fontSize: 14,
            lineHeight: 1.55,
            outline: 'none',
          }}
        />

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
            paddingTop: 10,
            borderTop: '1px solid var(--border)',
          }}
        >
          {(['thought', 'decision', 'thread'] as const).map((option) => (
            <styled.button
              key={option}
              type="button"
              onClick={() => setKind(option)}
              style={{
                ...pillStyle,
                textTransform: 'capitalize',
                background:
                  kind === option ? 'var(--accent-bg)' : 'transparent',
                border:
                  kind === option
                    ? '1px solid var(--accent)'
                    : '1px solid var(--border)',
                color:
                  kind === option ? 'var(--accent)' : 'var(--fg-secondary)',
                fontWeight: kind === option ? 500 : 400,
              }}
            >
              {option}
            </styled.button>
          ))}

          <div style={{ position: 'relative', flex: 1, minWidth: 160 }}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 4,
              }}
            >
              {tags.map((tag) => {
                const tone = chipTone(tag.type)
                return (
                  <styled.button
                    key={tag.key}
                    type="button"
                    onClick={() =>
                      setTags((prev) => prev.filter((t) => t.key !== tag.key))
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 7px',
                      borderRadius: 999,
                      border: 'none',
                      background: tone.bg,
                      color: tone.fg,
                      fontSize: 11,
                      fontWeight: 500,
                      cursor: 'pointer',
                      '&:hover': { filter: 'brightness(0.95)' },
                    }}
                  >
                    <span>{tag.name}</span>
                    <X size={10} strokeWidth={2} />
                  </styled.button>
                )
              })}
              <input
                value={tagQuery}
                onChange={(e) => setTagQuery(e.target.value)}
                placeholder={
                  tags.length === 0 ? '+ Add label (empty = Inbox)' : '+ Label'
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && suggestions[0]) {
                    e.preventDefault()
                    const pick = suggestions[0]
                    setTags((prev) => [
                      ...prev,
                      {
                        key: `${pick.type}:${pick.id}`,
                        type: pick.type,
                        id: pick.id,
                        name: pick.name,
                      },
                    ])
                    setTagQuery('')
                  }
                }}
                style={{
                  flex: 1,
                  minWidth: 110,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--fg)',
                  fontSize: 12,
                  outline: 'none',
                  padding: '3px 4px',
                }}
              />
            </div>

            {suggestions.length > 0 && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: '100%',
                  marginTop: 4,
                  width: 240,
                  background: 'var(--surface)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 8,
                  boxShadow: 'var(--shadow-popover)',
                  zIndex: 30,
                  padding: 4,
                }}
              >
                {suggestions.map((entity) => {
                  const tone = chipTone(entity.type)
                  return (
                    <styled.button
                      key={`${entity.type}:${entity.id}`}
                      type="button"
                      onClick={() => {
                        setTags((prev) => [
                          ...prev,
                          {
                            key: `${entity.type}:${entity.id}`,
                            type: entity.type,
                            id: entity.id,
                            name: entity.name,
                          },
                        ])
                        setTagQuery('')
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '5px 8px',
                        border: 'none',
                        borderRadius: 6,
                        background: 'transparent',
                        fontSize: 12,
                        cursor: 'pointer',
                        '&:hover': { background: 'var(--surface-hover)' },
                      }}
                    >
                      <span>{entity.name}</span>
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: 999,
                          background: tone.bg,
                          color: tone.fg,
                          fontSize: 10,
                        }}
                      >
                        {ENTITY_TYPE_LABELS[entity.type]}
                      </span>
                    </styled.button>
                  )
                })}
              </div>
            )}
          </div>

          <styled.button
            type="button"
            onClick={submit}
            style={{
              padding: '6px 14px',
              borderRadius: 7,
              border: 'none',
              background: 'var(--accent)',
              color: 'var(--accent-fg)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              '&:hover': { background: 'var(--accent-hover)' },
            }}
          >
            Capture
          </styled.button>
        </div>
      </div>
    </div>
  )
}
