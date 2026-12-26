import { useEffect, useRef, useState } from 'react'
import { styled } from '@based'
import {
  SNIPPET_KINDS,
  type SnippetKind,
  type ThreadStatus,
} from '../../packages/core/entities.js'
import { pointerMoved, useDismiss } from './use-dismiss.js'
import { usePlacement } from './use-placement.js'

export type KindPopoverProps = {
  kind: SnippetKind
  status: ThreadStatus
  archived: boolean
  onChangeKind: (kind: SnippetKind) => void
  onToggleThread: () => void
  onToggleArchive: () => void
  onDelete: () => void
  onClose: () => void
}

type MenuItem = {
  label: string
  hint?: string
  current?: boolean
  danger?: boolean
  startsGroup?: boolean
  run: () => void
}

const KIND_LABELS: Record<SnippetKind, string> = {
  thought: 'Thought',
  decision: 'Decision',
  thread: 'Thread (on radar)',
}

export const KindPopover = ({
  kind,
  status,
  archived,
  onChangeKind,
  onToggleThread,
  onToggleArchive,
  onDelete,
  onClose,
}: KindPopoverProps) => {
  const rootRef = useRef<HTMLDivElement>(null)
  const [activeIndex, setActiveIndex] = useState(SNIPPET_KINDS.indexOf(kind))

  useDismiss(rootRef, onClose)
  const placement = usePlacement(rootRef)

  const items: MenuItem[] = [
    ...SNIPPET_KINDS.map((option) => ({
      label: KIND_LABELS[option],
      hint: option === kind ? 'active' : undefined,
      current: option === kind,
      run: () => {
        if (option !== kind) onChangeKind(option)
      },
    })),
    ...(kind === 'thread'
      ? [
          {
            label:
              status === 'resolved' ? 'Put back on radar' : 'Resolve thread',
            hint: 'r',
            startsGroup: true,
            run: onToggleThread,
          },
        ]
      : []),
    {
      label: archived ? 'Restore' : 'Archive',
      hint: 'a',
      startsGroup: true,
      run: onToggleArchive,
    },
    ...(archived
      ? [
          {
            label: 'Delete permanently',
            hint: '⌘⌫',
            danger: true,
            run: onDelete,
          },
        ]
      : []),
  ]

  const choose = (item: MenuItem | undefined) => {
    item?.run()
    onClose()
  }

  // Caught on the way down, so the list behind the menu does not move too
  const onKeyRef = useRef<(event: KeyboardEvent) => void>(() => {})
  onKeyRef.current = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const typing = event.target instanceof HTMLInputElement
    const down = event.key === 'ArrowDown' || (event.key === 'j' && !typing)
    const up = event.key === 'ArrowUp' || (event.key === 'k' && !typing)
    const pick = event.key === 'Enter' || (event.key === ' ' && !typing)
    if (!down && !up && !pick) return
    event.preventDefault()
    event.stopPropagation()
    if (pick) {
      if (!event.repeat) choose(items[activeIndex])
      return
    }
    const next = Math.max(
      0,
      Math.min(activeIndex + (down ? 1 : -1), items.length - 1),
    )
    setActiveIndex(next)
    rootRef.current
      ?.querySelectorAll('button')
      [next]?.scrollIntoView({ block: 'nearest' })
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => onKeyRef.current(event)
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <div
      ref={rootRef}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        right: 10,
        ...placement,
        overflowY: 'auto',
        width: 210,
        background: 'var(--surface)',
        border: '1px solid var(--border-strong)',
        borderRadius: 10,
        boxShadow: 'var(--shadow-popover)',
        zIndex: 40,
        padding: 6,
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--fg-dim)',
          padding: '2px 8px 4px',
        }}
      >
        Kind
      </div>
      {items.map((item, idx) => (
        <div
          key={item.label}
          style={
            item.startsGroup
              ? {
                  marginTop: 6,
                  paddingTop: 6,
                  borderTop: '1px solid var(--border)',
                }
              : undefined
          }
        >
          <styled.button
            type="button"
            tabIndex={-1}
            aria-current={idx === activeIndex}
            onMouseMove={(e) => {
              if (pointerMoved(e)) setActiveIndex(idx)
            }}
            onClick={() => choose(item)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 8px',
              border: 'none',
              borderRadius: 6,
              background:
                idx === activeIndex ? 'var(--surface-hover)' : 'transparent',
              color: item.danger
                ? 'var(--danger)'
                : item.current
                  ? 'var(--accent)'
                  : 'var(--fg)',
              fontSize: 12,
              fontWeight: item.current ? 600 : 400,
              cursor: 'pointer',
            }}
          >
            <span>{item.label}</span>
            {item.hint && (
              <span
                style={{
                  color: item.current ? 'inherit' : 'var(--fg-dim)',
                  fontSize: 11,
                }}
              >
                {item.hint}
              </span>
            )}
          </styled.button>
        </div>
      ))}
    </div>
  )
}
