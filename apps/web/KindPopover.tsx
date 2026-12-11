import { useEffect, useRef } from 'react'
import { styled } from '@based'
import type { SnippetKind, ThreadStatus } from '../../packages/core/entities.js'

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

const menuItemStyle = {
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '6px 8px',
  border: 'none',
  borderRadius: 6,
  background: 'transparent',
  color: 'var(--fg)',
  fontSize: 12,
  cursor: 'pointer',
  '&:hover': { background: 'var(--surface-hover)' },
} as const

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

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        onClose()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [onClose])

  return (
    <div
      ref={rootRef}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        right: 0,
        top: '100%',
        marginTop: 6,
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
          fontSize: 10,
          fontWeight: 600,
          color: 'var(--fg-dim)',
          padding: '2px 8px 4px',
          textTransform: 'uppercase',
        }}
      >
        Kind
      </div>
      {(['thought', 'decision', 'thread'] as const).map((option) => (
        <styled.button
          key={option}
          type="button"
          onClick={() => {
            onChangeKind(option)
            onClose()
          }}
          style={{
            ...menuItemStyle,
            background: kind === option ? 'var(--accent-bg)' : 'transparent',
            color: kind === option ? 'var(--accent)' : 'var(--fg)',
            fontWeight: kind === option ? 600 : 400,
          }}
        >
          <span style={{ textTransform: 'capitalize' }}>
            {option === 'thread' ? 'Thread (on radar)' : option}
          </span>
          {kind === option && <span>active</span>}
        </styled.button>
      ))}

      {kind === 'thread' && (
        <div
          style={{
            marginTop: 6,
            paddingTop: 6,
            borderTop: '1px solid var(--border)',
          }}
        >
          <styled.button
            type="button"
            onClick={() => {
              onToggleThread()
              onClose()
            }}
            style={menuItemStyle}
          >
            <span>
              {status === 'resolved' ? 'Put back on radar' : 'Resolve thread'}
            </span>
          </styled.button>
        </div>
      )}

      <div
        style={{
          marginTop: 6,
          paddingTop: 6,
          borderTop: '1px solid var(--border)',
        }}
      >
        <styled.button
          type="button"
          onClick={() => {
            onToggleArchive()
            onClose()
          }}
          style={menuItemStyle}
        >
          <span>{archived ? 'Restore' : 'Archive'}</span>
          <span style={{ color: 'var(--fg-dim)', fontSize: 11 }}>
            {archived ? 'a' : '⌘⌫'}
          </span>
        </styled.button>
        {archived && (
          <styled.button
            type="button"
            onClick={() => {
              onDelete()
              onClose()
            }}
            style={{ ...menuItemStyle, color: 'var(--danger)' }}
          >
            <span>Delete permanently</span>
            <span style={{ color: 'var(--fg-dim)', fontSize: 11 }}>⌘⌫</span>
          </styled.button>
        )}
      </div>
    </div>
  )
}
