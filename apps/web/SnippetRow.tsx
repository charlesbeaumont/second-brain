import {
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { Check } from 'lucide-react'
import { styled } from '@based'
import {
  formatDay,
  getSnippetTags,
  type EntitySummary,
  type EntityTag,
  type SnippetView,
} from '../../packages/core/brain-view.js'
import type { EntityType, SnippetKind } from '../../packages/core/entities.js'
import { parseInlineMarkdown } from '../../packages/core/markdown.js'
import { ChipButton } from './Chip.js'
import { ChipPopover } from './ChipPopover.js'
import { KindPopover } from './KindPopover.js'
import type { MruTagMap } from './mru-store.js'

const getClickCharOffset = (
  container: HTMLElement,
  clientX: number,
  clientY: number,
): number | null => {
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null
    caretPositionFromPoint?: (
      x: number,
      y: number,
    ) => { offsetNode: Node; offset: number } | null
  }
  let targetNode: Node | null = null
  let targetOffset = 0

  if (typeof doc.caretRangeFromPoint === 'function') {
    const range = doc.caretRangeFromPoint(clientX, clientY)
    if (range) {
      targetNode = range.startContainer
      targetOffset = range.startOffset
    }
  } else if (typeof doc.caretPositionFromPoint === 'function') {
    const pos = doc.caretPositionFromPoint(clientX, clientY)
    if (pos) {
      targetNode = pos.offsetNode
      targetOffset = pos.offset
    }
  }

  if (!targetNode || !container.contains(targetNode)) return null
  try {
    const pre = document.createRange()
    pre.selectNodeContents(container)
    pre.setEnd(targetNode, targetOffset)
    return pre.toString().length
  } catch {
    return null
  }
}

const highlightText = (text: string, query: string): ReactNode => {
  const needle = query.trim()
  if (!needle) return text
  const lowerText = text.toLowerCase()
  const lowerNeedle = needle.toLowerCase()
  const parts: ReactNode[] = []
  let cursor = 0
  let matchIndex = lowerText.indexOf(lowerNeedle, cursor)
  let key = 0

  while (matchIndex !== -1) {
    if (matchIndex > cursor) parts.push(text.slice(cursor, matchIndex))
    parts.push(
      <span
        key={key++}
        style={{
          background: 'var(--mark-bg)',
          color: 'var(--mark-fg)',
          borderRadius: 4,
          padding: '0px 2px',
        }}
      >
        {text.slice(matchIndex, matchIndex + needle.length)}
      </span>,
    )
    cursor = matchIndex + needle.length
    matchIndex = lowerText.indexOf(lowerNeedle, cursor)
  }

  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}

const renderMarkdownBody = (text: string, query: string): ReactNode => {
  const tokens = parseInlineMarkdown(text)
  return tokens.map((token, idx) => {
    if (token.type === 'text') {
      return <span key={idx}>{highlightText(token.text, query)}</span>
    }
    if (token.type === 'link') {
      return (
        <a
          key={idx}
          href={token.url}
          target="_blank"
          rel="noopener noreferrer"
          title={token.url}
          onClick={(e) => e.stopPropagation()}
          style={{
            color: 'var(--accent)',
            textDecoration: 'underline',
            textUnderlineOffset: 2,
            overflowWrap: 'anywhere',
          }}
        >
          {highlightText(token.label, query)}
        </a>
      )
    }
    if (token.type === 'bold') {
      return (
        <strong key={idx} style={{ fontWeight: 600 }}>
          {highlightText(token.text, query)}
        </strong>
      )
    }
    if (token.type === 'italic') {
      return <em key={idx}>{highlightText(token.text, query)}</em>
    }
    if (token.type === 'strike') {
      return (
        <span
          key={idx}
          style={{ textDecoration: 'line-through', color: 'var(--fg-dim)' }}
        >
          {highlightText(token.text, query)}
        </span>
      )
    }
    return (
      <code
        key={idx}
        style={{
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 12,
          padding: '1px 5px',
          borderRadius: 4,
          background: 'var(--surface-active)',
        }}
      >
        {highlightText(token.text, query)}
      </code>
    )
  })
}

export type ActivePopover =
  | { kind: 'chip'; snippetId: number; tag: EntityTag | null }
  | { kind: 'meta'; snippetId: number }
  | null

export type SnippetRowProps = {
  snippet: SnippetView
  focused: boolean
  today: number
  startsDay: boolean
  leaving?: boolean
  scrollMarginTop: number
  findQuery: string
  semanticScore?: number
  hiddenClusterEntity?: { type: EntityType; id: number }
  allEntities: EntitySummary[]
  mruTags: MruTagMap
  activePopover: ActivePopover
  onFocus: () => void
  onPointerMove: (x: number, y: number) => void
  onOpenChipPopover: (tag: EntityTag | null) => void
  onOpenMetaPopover: () => void
  onClosePopover: () => void
  onToggleThread: () => void
  onEditBody: (body: string) => void
  onMoveTag: (
    from: EntityTag,
    to: { type: EntityType; id?: number; name?: string },
  ) => void
  onAddTag: (to: { type: EntityType; id?: number; name?: string }) => void
  onRemoveTag: (tag: EntityTag) => void
  onFilterTag: (tag: EntityTag) => void
  onChangeKind: (kind: SnippetKind) => void
  onToggleArchive: () => void
  onDelete: () => void
}

export const SnippetRow = ({
  snippet,
  focused,
  today,
  startsDay,
  leaving = false,
  scrollMarginTop,
  findQuery,
  semanticScore,
  hiddenClusterEntity,
  allEntities,
  mruTags,
  activePopover,
  onFocus,
  onPointerMove,
  onOpenChipPopover,
  onOpenMetaPopover,
  onClosePopover,
  onToggleThread,
  onEditBody,
  onMoveTag,
  onAddTag,
  onRemoveTag,
  onFilterTag,
  onChangeKind,
  onToggleArchive,
  onDelete,
}: SnippetRowProps) => {
  const [editing, setEditing] = useState(false)
  const [draftBody, setDraftBody] = useState(snippet.body)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const initialCaretRef = useRef<number | null>(null)

  const allTags = getSnippetTags(snippet)
  const visibleTags = hiddenClusterEntity
    ? allTags.filter(
        (tag) =>
          !(
            tag.type === hiddenClusterEntity.type &&
            tag.id === hiddenClusterEntity.id
          ),
      )
    : allTags

  const isThread = snippet.kind === 'thread'
  const isResolved = isThread && snippet.status === 'resolved'
  const chipPopoverOpen =
    activePopover?.kind === 'chip' && activePopover.snippetId === snippet.id
  const metaPopoverOpen =
    activePopover?.kind === 'meta' && activePopover.snippetId === snippet.id

  // Fading the row itself would trap its popovers in a faded stacking context
  const fade = (on: boolean) => ({
    opacity: on ? 0.56 : 1,
    transition: 'opacity 140ms ease',
  })

  const resizeTextarea = (el: HTMLTextAreaElement) => {
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }

  useLayoutEffect(() => {
    if (!editing) return
    const el = textareaRef.current
    if (!el) return
    resizeTextarea(el)
    el.focus()
    const pos = Math.min(
      initialCaretRef.current ?? el.value.length,
      el.value.length,
    )
    el.setSelectionRange(pos, pos)
    initialCaretRef.current = null
  }, [editing])

  const startInlineEdit = (e: MouseEvent<HTMLDivElement>) => {
    if (window.getSelection()?.toString()) return
    onFocus()
    const offset = getClickCharOffset(e.currentTarget, e.clientX, e.clientY)
    initialCaretRef.current = offset
    setDraftBody(snippet.body)
    setEditing(true)
  }

  const saveEdit = () => {
    setEditing(false)
    if (draftBody.trim() && draftBody !== snippet.body) {
      onEditBody(draftBody)
    } else {
      setDraftBody(snippet.body)
    }
  }

  return (
    <styled.div
      data-snippet-id={snippet.id}
      data-leaving={leaving ? 'true' : undefined}
      onClick={onFocus}
      onMouseMove={(e) => onPointerMove(e.clientX, e.clientY)}
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        columnGap: 12,
        '@media (max-width: 640px)': { flexWrap: 'wrap' },
        padding: '8px 10px',
        margin: '0px',
        borderRadius: 6,
        scrollMarginTop,
        scrollMarginBottom: 64,
        background: focused ? 'var(--surface-hover)' : 'transparent',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
          flex: 1,
          minWidth: 0,
          ...fade(leaving && !isResolved),
        }}
      >
        {isThread ? (
          <styled.button
            type="button"
            tabIndex={-1}
            title={isResolved ? 'Reopen thread' : 'Resolve thread'}
            aria-label={isResolved ? 'Reopen thread' : 'Resolve thread'}
            onClick={(e) => {
              e.stopPropagation()
              if (e.altKey) onOpenMetaPopover()
              else onToggleThread()
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onOpenMetaPopover()
            }}
            style={{
              width: 16,
              height: 21,
              flexShrink: 0,
              border: 'none',
              background: 'transparent',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              padding: 0,
              '&:hover': { opacity: 0.75 },
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: isResolved ? 'transparent' : 'var(--accent)',
                border: isResolved
                  ? '1.5px solid var(--fg-dim)'
                  : '1.5px solid var(--accent)',
              }}
            />
          </styled.button>
        ) : snippet.kind === 'decision' ? (
          <styled.button
            type="button"
            tabIndex={-1}
            title="Decision · click to change kind"
            aria-label="Decision"
            data-kind-glyph="decision"
            onClick={(e) => {
              e.stopPropagation()
              onOpenMetaPopover()
            }}
            style={{
              width: 16,
              height: 21,
              flexShrink: 0,
              border: 'none',
              background: 'transparent',
              color: 'var(--chip-decision-fg)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              padding: 0,
              '&:hover': { opacity: 0.75 },
            }}
          >
            <Check size={12} strokeWidth={2.4} />
          </styled.button>
        ) : (
          <styled.button
            type="button"
            tabIndex={-1}
            title="Change kind (t)"
            aria-label="Change kind"
            data-kind-glyph="thought"
            onClick={(e) => {
              e.stopPropagation()
              onOpenMetaPopover()
            }}
            style={{
              width: 16,
              height: 21,
              flexShrink: 0,
              border: 'none',
              background: 'transparent',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              padding: 0,
              opacity: focused ? 0.45 : 0,
              transition: 'opacity 120ms ease',
              '&:hover': { opacity: 0.85 },
            }}
          >
            <span
              style={{
                width: 3.5,
                height: 3.5,
                borderRadius: 999,
                background: 'var(--fg-dim)',
              }}
            />
          </styled.button>
        )}

        {editing ? (
          <textarea
            ref={textareaRef}
            rows={1}
            value={draftBody}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              setDraftBody(e.target.value)
              resizeTextarea(e.target)
            }}
            onBlur={saveEdit}
            onKeyDown={(e) => {
              if (
                (e.metaKey || e.ctrlKey) &&
                (e.key === 'Backspace' || e.key === 'Delete')
              ) {
                e.preventDefault()
                e.stopPropagation()
                setDraftBody(snippet.body)
                setEditing(false)
                onDelete()
              } else if (e.key === 'Escape') {
                e.stopPropagation()
                setDraftBody(snippet.body)
                setEditing(false)
              } else if (
                e.key === 'Enter' &&
                (e.metaKey || e.ctrlKey || !e.shiftKey)
              ) {
                e.preventDefault()
                saveEdit()
              }
            }}
            style={{
              flex: 1,
              minWidth: 0,
              width: '100%',
              display: 'block',
              padding: 0,
              margin: 0,
              border: 'none',
              borderRadius: 0,
              background: 'transparent',
              color: isResolved ? 'var(--fg-dim)' : 'var(--fg)',
              caretColor: 'var(--accent)',
              font: 'inherit',
              fontSize: 'inherit',
              lineHeight: 'inherit',
              letterSpacing: 'inherit',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              resize: 'none',
              overflow: 'hidden',
              outline: 'none',
            }}
          />
        ) : (
          <div
            data-snippet-body
            onClick={(e) => {
              e.stopPropagation()
              startInlineEdit(e)
            }}
            style={{
              flex: 1,
              minWidth: 0,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              cursor: 'text',
              color: isResolved ? 'var(--fg-dim)' : 'var(--fg)',
            }}
          >
            {renderMarkdownBody(snippet.body, findQuery)}
          </div>
        )}
      </div>

      <styled.div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          flexWrap: 'wrap',
          columnGap: 2,
          flexShrink: 0,
          maxWidth: '45%',
          marginLeft: 'auto',
          '@media (max-width: 640px)': {
            order: 1,
            width: '100%',
            maxWidth: '100%',
            justifyContent: 'flex-start',
            margin: '0px',
            paddingLeft: 20,
          },
        }}
      >
        {typeof semanticScore === 'number' && (
          <span
            style={{
              padding: '2px 7px',
              borderRadius: 999,
              background: 'var(--accent-bg)',
              color: 'var(--accent)',
              fontSize: 11,
              fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            {Math.round(semanticScore * 100)}% match
          </span>
        )}

        {visibleTags.map((tag) => (
          <ChipButton
            key={`${tag.type}:${tag.id}`}
            type={tag.type}
            bright={focused}
            onClick={(e) => {
              e.stopPropagation()
              if (e.altKey) onFilterTag(tag)
              else onOpenChipPopover(tag)
            }}
            style={fade(leaving)}
          >
            {tag.name}
          </ChipButton>
        ))}
      </styled.div>

      <span
        data-snippet-date
        title={
          snippet.createdAt
            ? new Date(snippet.createdAt).toLocaleString()
            : undefined
        }
        style={{
          width: 64,
          flexShrink: 0,
          textAlign: 'right',
          fontSize: 11,
          lineHeight: '21px',
          color: 'var(--fg-dim)',
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
        }}
      >
        {startsDay || focused ? formatDay(snippet.createdAt, today) : ''}
      </span>

      {chipPopoverOpen && (
        <ChipPopover
          sourceTag={activePopover.tag}
          snippetId={snippet.id}
          snippetBody={snippet.body}
          currentTags={allTags}
          allEntities={allEntities}
          mruTags={mruTags}
          onMove={onMoveTag}
          onAdd={onAddTag}
          onRemove={onRemoveTag}
          onFilter={onFilterTag}
          onClose={onClosePopover}
        />
      )}

      {metaPopoverOpen && (
        <KindPopover
          kind={snippet.kind}
          status={snippet.status}
          archived={Boolean(snippet.archivedAt)}
          onChangeKind={onChangeKind}
          onToggleThread={onToggleThread}
          onToggleArchive={onToggleArchive}
          onDelete={onDelete}
          onClose={onClosePopover}
        />
      )}
    </styled.div>
  )
}
