import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { X } from 'lucide-react'
import { styled } from '@based'
import {
  rankEntities,
  type EntitySummary,
  type EntityTag,
} from '../../packages/core/brain-view.js'
import {
  SNIPPET_KINDS,
  type EntityType,
  type SnippetKind,
} from '../../packages/core/entities.js'
import {
  clearCaptureDraft,
  loadCaptureDraft,
  saveCaptureDraft,
} from './capture-draft.js'
import { ChipButton, TypeLabel } from './Chip.js'
import { pointerMoved } from './use-dismiss.js'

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

// Starting with a digit is left alone, so "ticket #12" stays text
const HASH_LABEL = /(?:^|\s)#([^\s#\d][^\s#]*)?$/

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
  const [caret, setCaret] = useState(body.length)
  const [dismissedHash, setDismissedHash] = useState<number | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const nextCaretRef = useRef<number | null>(null)

  useEffect(() => {
    const el = textareaRef.current
    el?.focus()
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [])

  useEffect(() => {
    saveCaptureDraft({ body, kind, tags })
  }, [body, kind, tags])

  useLayoutEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
    if (nextCaretRef.current === null) return
    el.focus()
    el.setSelectionRange(nextCaretRef.current, nextCaretRef.current)
    nextCaretRef.current = null
  }, [body])

  const hashMatch = tagQuery ? null : HASH_LABEL.exec(body.slice(0, caret))
  const hashQuery = hashMatch?.[1] ?? ''
  const hashStart = hashMatch ? caret - hashQuery.length - 1 : null
  const hashOpen = hashStart !== null && hashStart !== dismissedHash

  const query = tagQuery.trim() || hashQuery
  const selectedKeys = new Set(tags.map((t) => t.key))
  const suggestions =
    query || hashOpen
      ? rankEntities(allEntities, query)
          .filter(
            (e) => !e.archivedAt && !selectedKeys.has(`${e.type}:${e.id}`),
          )
          .sort((a, b) => (query ? 0 : b.count - a.count))
          .slice(0, 5)
      : []
  const listOpen =
    (Boolean(tagQuery.trim()) || hashOpen) && suggestions.length > 0
  const activeIndex = picked ?? (query ? 0 : -1)

  const addLabel = (entity: EntitySummary) => {
    setTags((prev) => [
      ...prev,
      {
        key: `${entity.type}:${entity.id}`,
        type: entity.type,
        id: entity.id,
        name: entity.name,
      },
    ])
    setPicked(null)
    if (tagQuery) {
      setTagQuery('')
      return
    }
    if (hashStart === null) return
    const after = body.slice(caret)
    setBody(
      body.slice(0, hashStart) +
        (after.startsWith(' ') ? after.slice(1) : after),
    )
    setCaret(hashStart)
    nextCaretRef.current = hashStart
  }

  const submit = () => {
    if (!body.trim()) return
    clearCaptureDraft()
    onSubmit({ body: body.trimEnd(), kind, tags })
    onClose()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const inField =
      e.target === textareaRef.current || e.target instanceof HTMLInputElement
    if (e.key === 'Escape') {
      e.stopPropagation()
      if (tagQuery) setTagQuery('')
      else if (listOpen) setDismissedHash(hashStart)
      else onClose()
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      submit()
    } else if (
      listOpen &&
      inField &&
      (e.key === 'ArrowDown' || e.key === 'ArrowUp')
    ) {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setPicked(
        Math.max(0, Math.min(activeIndex + step, suggestions.length - 1)),
      )
    } else if (
      listOpen &&
      inField &&
      (e.key === 'Enter' || e.key === 'Tab') &&
      !e.shiftKey &&
      suggestions[activeIndex]
    ) {
      e.preventDefault()
      addLabel(suggestions[activeIndex])
    } else if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      e.target === textareaRef.current
    ) {
      e.preventDefault()
      submit()
    }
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
        role="dialog"
        aria-label="New"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => {
          const field =
            e.target === textareaRef.current ||
            e.target instanceof HTMLInputElement
          if (!field) e.preventDefault()
        }}
        onKeyDown={onKeyDown}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 620,
          background: 'var(--surface)',
          border: '1px solid var(--border-strong)',
          borderRadius: 10,
          boxShadow: 'var(--shadow-popover)',
          padding: '16px 16px 10px',
        }}
      >
        <textarea
          ref={textareaRef}
          value={body}
          onChange={(e) => {
            setBody(e.target.value)
            setCaret(e.target.selectionStart ?? e.target.value.length)
            setPicked(null)
            setDismissedHash((at) =>
              at !== null && e.target.value[at] === '#' ? at : null,
            )
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          placeholder="Write it down…"
          style={{
            display: 'block',
            width: '100%',
            minHeight: 44,
            maxHeight: '45vh',
            overflowY: 'auto',
            resize: 'none',
            padding: 0,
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
            gap: 2,
            marginTop: 12,
            marginLeft: -6,
          }}
        >
          {SNIPPET_KINDS.map((option) => (
            <styled.button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => setKind(option)}
              style={{
                padding: '2px 6px',
                border: 'none',
                borderRadius: 6,
                background: 'transparent',
                color: kind === option ? 'var(--fg)' : 'var(--fg-dim)',
                fontSize: 12,
                fontWeight: kind === option ? 500 : 400,
                textTransform: 'capitalize',
                cursor: 'pointer',
                '&:hover': { color: 'var(--fg)' },
              }}
            >
              {option}
            </styled.button>
          ))}

          <span style={{ width: 12 }} />

          {tags.map((tag) => (
            <ChipButton
              key={tag.key}
              type={tag.type}
              bright
              title={`Remove ${tag.name}`}
              onClick={() =>
                setTags((prev) => prev.filter((t) => t.key !== tag.key))
              }
            >
              {tag.name}
              <X size={10} strokeWidth={2} />
            </ChipButton>
          ))}
          <styled.input
            value={tagQuery}
            onChange={(e) => {
              setTagQuery(e.target.value)
              setPicked(null)
            }}
            placeholder="# Label"
            style={{
              flex: 1,
              minWidth: 80,
              border: 'none',
              background: 'transparent',
              color: 'var(--fg)',
              fontSize: 12,
              outline: 'none',
              padding: '2px 6px',
            }}
          />

          <styled.button
            type="button"
            title="Capture (↵)"
            disabled={!body.trim()}
            onClick={submit}
            style={{
              marginLeft: 'auto',
              padding: '2px 6px',
              border: 'none',
              borderRadius: 6,
              background: 'transparent',
              color: body.trim() ? 'var(--accent)' : 'var(--fg-dim)',
              fontSize: 12,
              fontWeight: 500,
              cursor: body.trim() ? 'pointer' : 'default',
              '&:hover': { background: 'var(--surface-hover)' },
            }}
          >
            Capture
          </styled.button>
        </div>

        {listOpen && (
          <div
            data-capture-labels
            style={{
              position: 'absolute',
              left: 10,
              top: '100%',
              marginTop: 4,
              width: 280,
              background: 'var(--surface)',
              border: '1px solid var(--border-strong)',
              borderRadius: 10,
              boxShadow: 'var(--shadow-popover)',
              zIndex: 30,
              padding: '4px 0px',
            }}
          >
            {suggestions.map((entity, idx) => (
              <styled.button
                key={`${entity.type}:${entity.id}`}
                type="button"
                aria-current={idx === activeIndex}
                onMouseMove={(e) => {
                  if (pointerMoved(e)) setPicked(idx)
                }}
                onClick={() => addLabel(entity)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '6px 10px',
                  border: 'none',
                  background:
                    idx === activeIndex
                      ? 'var(--surface-hover)'
                      : 'transparent',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {entity.name}
                </span>
                <TypeLabel type={entity.type} />
              </styled.button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
