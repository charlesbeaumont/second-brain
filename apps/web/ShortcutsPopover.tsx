import { useEffect } from 'react'
import { X } from 'lucide-react'
import { styled } from '@based'

export type ShortcutsPopoverProps = {
  onClose: () => void
}

const SHORTCUTS: ReadonlyArray<{ keys: string; label: string }> = [
  { keys: '1 – 7', label: 'Switch view' },
  { keys: '/  or  ⌘F', label: 'Focus search' },
  { keys: '#tag', label: 'Filter by tag' },
  { keys: 'c', label: 'New capture' },
  { keys: 'm', label: 'Settings' },
  { keys: '?', label: 'Shortcuts' },
  { keys: '↑ ↓ ← → / j k', label: 'Navigate' },
  { keys: 'l', label: 'Edit labels' },
  { keys: 't', label: 'Change kind' },
  { keys: 'r', label: 'Resolve thread' },
  { keys: 'a', label: 'Archive / restore' },
  { keys: '⌘⌫', label: 'Archive / delete' },
  { keys: '⌘Z', label: 'Undo' },
  { keys: 'Esc', label: 'Close / clear' },
]

export const ShortcutsPopover = ({ onClose }: ShortcutsPopoverProps) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        zIndex: 60,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
        style={{
          width: '100%',
          maxWidth: 380,
          background: 'var(--surface)',
          border: '1px solid var(--border-strong)',
          borderRadius: 12,
          boxShadow: 'var(--shadow-popover)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 0.6,
              textTransform: 'uppercase',
              color: 'var(--fg-secondary)',
            }}
          >
            Shortcuts
          </span>
          <styled.button
            type="button"
            aria-label="Close shortcuts"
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

        <div
          style={{
            padding: '10px 16px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {SHORTCUTS.map((row) => (
            <div
              key={row.keys}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                fontSize: 13,
              }}
            >
              <span style={{ color: 'var(--fg-secondary)' }}>{row.label}</span>
              <span
                style={{
                  padding: '2px 7px',
                  borderRadius: 6,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  color: 'var(--fg)',
                  fontSize: 11,
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}
              >
                {row.keys}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
